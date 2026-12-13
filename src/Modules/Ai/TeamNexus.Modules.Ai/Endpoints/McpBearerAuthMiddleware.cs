using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Endpoints;

/// <summary>
/// Nhánh HTTP riêng của <c>/mcp</c> (Giai đoạn 16.1 §2.2): xác thực Bearer token, kiểm tra quyền hiện
/// hành, giới hạn body <c>128 KB</c> và ghi nhật ký kiểm toán cho mọi lượt gọi.
/// <para>
/// <b>Vì sao là middleware chứ không phải endpoint filter:</b> các chốt chặn (503/401/403/413) phải chạy
/// <b>trước</b> cả việc bind JSON-RPC body lẫn rate limiter, và nhật ký phải đo được độ trễ của toàn bộ lượt
/// gọi kể cả khi rate limiter từ chối. Middleware bao ngoài là nơi duy nhất làm được cả hai.
/// </para>
/// <para>
/// <b>Không đọc cookie.</b> Chỉ header <c>Authorization: Bearer tnx_mcp_…</c>; chi tiết ở
/// <see cref="McpAuthValidator"/>.
/// </para>
/// </summary>
public sealed class McpBearerAuthMiddleware
{
    private readonly RequestDelegate _next;
    private readonly ILogger<McpBearerAuthMiddleware> _logger;

    public McpBearerAuthMiddleware(
        RequestDelegate next,
        ILogger<McpBearerAuthMiddleware> logger)
    {
        _next = next;
        _logger = logger;
    }

    public async Task InvokeAsync(
        HttpContext http,
        McpAuthValidator validator,
        McpInvocationContext invocation,
        McpAuditWriter auditWriter,
        IOptions<McpOptions> optionsAccessor,
        TimeProvider clock)
    {
        var options = optionsAccessor.Value;

        // 1. Công tắc toàn cục: tắt MCP không được phép chạm database hay LLM.
        if (!options.Enabled)
        {
            await WriteProblemAsync(
                http,
                StatusCodes.Status503ServiceUnavailable,
                "MCP server đang tạm tắt trên hệ thống này.");
            return;
        }

        var maxBodyBytes = options.Effective.MaxRequestBodyBytes;

        // Bảo vệ ở tầng Kestrel cho body chunked (không có Content-Length) — phải đặt trước khi body được
        // đọc, và feature có thể null trên một số test server.
        var sizeFeature = http.Features.Get<IHttpMaxRequestBodySizeFeature>();
        if (sizeFeature is { IsReadOnly: false })
        {
            sizeFeature.MaxRequestBodySize = maxBodyBytes;
        }

        var started = clock.GetTimestamp();
        var clientName = McpAuthValidator.ResolveClientName(http.Request);

        // 2. Xác thực + Live Membership & Role check.
        var authResult = await validator.ValidateAsync(http.Request, http.RequestAborted);

        if (authResult.Failure != McpAuthFailure.None)
        {
            await HandleAuthFailureAsync(
                http, invocation, auditWriter, clock, started, clientName, authResult);
            return;
        }

        var token = authResult.Token!;
        invocation.Populate(token, authResult.ActorRole, clientName);

        // 3. Giới hạn body — kiểm tra SAU khi biết token để nhật ký quy được lượt gọi cho đúng người dùng.
        //    ContentLength có thể là NULL (body chunked, ví dụ JSON content không tính được độ dài trước),
        //    nên giới hạn phải được áp bằng cách đọc có chặn chứ không chỉ so một con số header.
        var bodyResult = await EnforceBodyLimitAsync(http.Request, maxBodyBytes, http.RequestAborted);

        if (bodyResult != McpBodyLimitResult.Ok)
        {
            invocation.LastErrorCode = bodyResult == McpBodyLimitResult.TooLarge
                ? "PayloadTooLarge"
                : "InvalidRequest";

            await WriteProblemAsync(
                http,
                bodyResult == McpBodyLimitResult.TooLarge
                    ? StatusCodes.Status413PayloadTooLarge
                    : StatusCodes.Status400BadRequest,
                bodyResult == McpBodyLimitResult.TooLarge
                    ? $"Payload vượt quá giới hạn {maxBodyBytes} byte (128 KB)."
                    : "Không đọc được payload MCP (body bị hỏng).");

            await RecordAuditAsync(
                clock, started, invocation, auditWriter, McpAuditStatus.InvalidRequest,
                bodyResult == McpBodyLimitResult.TooLarge
                    ? StatusCodes.Status413PayloadTooLarge
                    : StatusCodes.Status400BadRequest);
            return;
        }

        // 4. Chạy endpoint MCP (hoặc rate limiter, khi bị từ chối với 429).
        try
        {
            await _next(http);
        }
        catch (Exception ex)
        {
            invocation.LastErrorCode ??= ex is OperationCanceledException
                ? "RequestAborted"
                : "UnhandledException";

            await RecordAuditAsync(
                clock, started, invocation, auditWriter, McpAuditStatus.Failed,
                StatusCodes.Status500InternalServerError);

            _logger.LogWarning(ex, "Lượt gọi MCP thất bại (token {TokenId}).", invocation.TokenId);
            throw;
        }

        // 5. Ghi nhật ký theo mã trạng thái cuối cùng — 429 do rate limiter set cũng đi qua đây.
        //    Giai đoạn 16.2: lỗi tool trong MCP trả HTTP 200 + IsError, nên trạng thái NGHIỆP VỤ do tầng
        //    tool set (OutcomeStatus) được ưu tiên; nếu không có thì mới suy ra từ HTTP status.
        var statusCode = http.Response.StatusCode;
        var finalStatus = invocation.OutcomeStatus ?? MapStatus(statusCode);
        invocation.LastErrorCode ??= DeriveErrorCode(finalStatus, statusCode);

        await RecordAuditAsync(clock, started, invocation, auditWriter, finalStatus, statusCode);
    }

    private static async Task HandleAuthFailureAsync(
        HttpContext http,
        McpInvocationContext invocation,
        McpAuditWriter auditWriter,
        TimeProvider clock,
        long started,
        string? clientName,
        McpAuthResult authResult)
    {
        switch (authResult.Failure)
        {
            case McpAuthFailure.Disabled:
                await WriteProblemAsync(
                    http,
                    StatusCodes.Status503ServiceUnavailable,
                    "MCP server đang tạm tắt trên hệ thống này.");
                return;

            case McpAuthFailure.MissingToken:
            case McpAuthFailure.InvalidToken:
            case McpAuthFailure.Revoked:
            case McpAuthFailure.Expired:
                // Không ghi được bản ghi kiểm toán: schema yêu cầu workspace_id + actor_user_id NOT NULL,
                // và một token không hợp lệ thì không có chủ để quy trách nhiệm.
                await WriteProblemAsync(
                    http,
                    StatusCodes.Status401Unauthorized,
                    authResult.Failure switch
                    {
                        McpAuthFailure.MissingToken => "Thiếu header Authorization: Bearer <MCP token>.",
                        McpAuthFailure.Revoked => "Token MCP đã bị thu hồi.",
                        McpAuthFailure.Expired => "Token MCP đã hết hạn.",
                        _ => "Token MCP không hợp lệ.",
                    });
                return;

            case McpAuthFailure.ActorNoLongerMember when authResult.Token is not null:
            case McpAuthFailure.ActorRoleDowngraded when authResult.Token is not null:
                var token = authResult.Token!;
                invocation.Populate(token, actorRole: null, clientName);
                invocation.LastErrorCode = authResult.Failure == McpAuthFailure.ActorNoLongerMember
                    ? "ActorNoLongerMember"
                    : "ActorRoleDowngraded";

                await WriteProblemAsync(
                    http,
                    StatusCodes.Status403Forbidden,
                    authResult.Failure == McpAuthFailure.ActorNoLongerMember
                        ? "Chủ sở hữu token không còn là thành viên của không gian làm việc này."
                        : "Vai trò hiện tại của chủ sở hữu token không còn đủ cho các quyền đã cấp cho token.");

                await RecordAuditAsync(
                    clock, started, invocation, auditWriter, McpAuditStatus.Denied,
                    StatusCodes.Status403Forbidden);
                return;

            default:
                await WriteProblemAsync(
                    http,
                    StatusCodes.Status401Unauthorized,
                    "Token MCP không hợp lệ.");
                return;
        }
    }

    /// <summary>
    /// Ghi một bản ghi <c>mcp_audit_logs</c> cho lượt gọi hiện tại. Luôn dùng <see cref="CancellationToken.None"/>
    /// vì lần ghi này diễn ra <b>sau</b> khi response kết thúc — token của request có thể đã bị hủy và làm
    /// mất đúng bản ghi cần lưu nhất.
    /// </summary>
    private static Task RecordAuditAsync(
        TimeProvider clock,
        long started,
        McpInvocationContext invocation,
        McpAuditWriter auditWriter,
        McpAuditStatus status,
        int statusCode = 0)
    {
        if (!invocation.IsAuthenticated)
        {
            return Task.CompletedTask;
        }

        var latencyMs = (int)Math.Min(
            int.MaxValue,
            Math.Max(0, Math.Round(clock.GetElapsedTime(started).TotalMilliseconds)));

        var entry = new McpAuditEntry(
            WorkspaceId: invocation.WorkspaceId!.Value,
            TokenId: invocation.TokenId,
            TokenName: invocation.TokenName ?? "Không rõ",
            ActorUserId: invocation.ActorUserId!.Value,
            RpcMethod: invocation.RpcMethod,
            TargetName: invocation.TargetName,
            ClientName: invocation.ClientName,
            Status: status,
            ErrorCode: invocation.LastErrorCode ?? DeriveErrorCode(status, statusCode),
            LatencyMs: latencyMs,
            AiActionLogId: invocation.LinkedAiActionLogId);

        return auditWriter.TryRecordAsync(entry, CancellationToken.None);
    }

    /// <summary>Kết quả bước kiểm tra kích thước payload.</summary>
    private enum McpBodyLimitResult
    {
        Ok,
        TooLarge,
        Invalid,
    }

    private static McpAuditStatus MapStatus(int statusCode) => statusCode switch
    {
        >= 200 and < 300 => McpAuditStatus.Succeeded,
        StatusCodes.Status401Unauthorized or StatusCodes.Status403Forbidden => McpAuditStatus.Denied,
        StatusCodes.Status400BadRequest or StatusCodes.Status413PayloadTooLarge => McpAuditStatus.InvalidRequest,
        StatusCodes.Status429TooManyRequests => McpAuditStatus.RateLimited,
        _ => McpAuditStatus.Failed,
    };

    private static string? DeriveErrorCode(McpAuditStatus status, int statusCode) => statusCode switch
    {
        StatusCodes.Status501NotImplemented => "NotImplemented",
        StatusCodes.Status503ServiceUnavailable => "McpDisabled",
        StatusCodes.Status429TooManyRequests => "RateLimited",
        StatusCodes.Status413PayloadTooLarge => "PayloadTooLarge",
        StatusCodes.Status401Unauthorized => "Unauthenticated",
        StatusCodes.Status403Forbidden => "Forbidden",
        StatusCodes.Status400BadRequest => "InvalidRequest",
        _ => status == McpAuditStatus.Succeeded ? null : "Failed",
    };

    /// <summary>
    /// Áp giới hạn body của <c>/mcp</c> một cách <b>thật</b>, kể cả khi <c>Content-Length</c> là null.
    /// <para>
    /// <b>Vì sao không chỉ so <c>ContentLength</c>:</b> một body chunked (và <c>JsonContent</c> của
    /// <c>HttpClient</c> đúng là chunked vì nó không tính được độ dài trước) có <c>ContentLength == null</c>,
    /// nên phép so sánh header đơn thuần sẽ để lọt payload lớn đến tận tầng bind JSON. Đọc có chặn, dừng
    /// ngay khi vượt ngưỡng, rồi trả lại body qua <see cref="MemoryStream"/> là cách duy nhất kiểm soát
    /// đúng chi phí bộ nhớ (tối đa <paramref name="maxBytes"/> + 1 buffer).
    /// </para>
    /// </summary>
    private static async Task<McpBodyLimitResult> EnforceBodyLimitAsync(
        HttpRequest request,
        int maxBytes,
        CancellationToken ct)
    {
        if (request.ContentLength is { } contentLength)
        {
            return contentLength > maxBytes ? McpBodyLimitResult.TooLarge : McpBodyLimitResult.Ok;
        }

        if (!request.Body.CanRead)
        {
            return McpBodyLimitResult.Ok;
        }

        var buffer = new MemoryStream(capacity: Math.Min(maxBytes, 16 * 1024));
        var chunk = new byte[16 * 1024];

        try
        {
            int read;
            while ((read = await request.Body.ReadAsync(chunk, ct)) > 0)
            {
                if (buffer.Length + read > maxBytes)
                {
                    return McpBodyLimitResult.TooLarge;
                }

                buffer.Write(chunk, 0, read);
            }
        }
        catch (BadHttpRequestException)
        {
            return McpBodyLimitResult.Invalid;
        }
        catch (IOException)
        {
            return McpBodyLimitResult.Invalid;
        }

        buffer.Position = 0;
        request.Body = buffer;
        request.ContentLength = buffer.Length;

        return McpBodyLimitResult.Ok;
    }

    private static Task WriteProblemAsync(HttpContext http, int statusCode, string message)
    {
        if (http.Response.HasStarted)
        {
            return Task.CompletedTask;
        }

        if (statusCode == StatusCodes.Status401Unauthorized)
        {
            http.Response.Headers["WWW-Authenticate"] = "Bearer";
        }

        return Results.Json(new { error = message }, statusCode: statusCode).ExecuteAsync(http);
    }
}

/// <summary>
/// Đăng ký nhánh pipeline của MCP. Gắn qua <c>UseWhen</c> để <b>không</b> một request <c>/api/*</c> nào phải
/// trả giá cho middleware này, và để nhánh MCP được tách biệt rõ ràng đúng như đặc tả §2.2.
/// </summary>
public static class McpGuardrailExtensions
{
    public static IApplicationBuilder UseMcpGuardrails(this IApplicationBuilder app)
        => app.UseWhen(
            context => context.Request.Path.StartsWithSegments("/mcp"),
            branch => branch.UseMiddleware<McpBearerAuthMiddleware>());
}
