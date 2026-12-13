using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.Net.Http.Headers;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>Lý do một lượt gọi <c>/mcp</c> bị từ chối trước khi vào xử lý nghiệp vụ.</summary>
public enum McpAuthFailure
{
    None,
    Disabled,
    MissingToken,
    InvalidToken,
    Revoked,
    Expired,

    /// <summary>Chủ token không còn là thành viên con người của workspace (hoặc workspace đã bị xóa mềm).</summary>
    ActorNoLongerMember,

    /// <summary>Chủ token đã bị hạ vai trò thấp hơn mức mà các scope đã cấp yêu cầu.</summary>
    ActorRoleDowngraded,
}

/// <summary>
/// Kết quả xác thực Bearer token. Khi <see cref="Token"/> khác <c>null</c>, middleware **vẫn** ghi được
/// nhật ký <c>Denied</c> (schema yêu cầu <c>workspace_id</c> + <c>actor_user_id</c>, lấy từ token).
/// </summary>
public sealed record McpAuthResult(
    WorkspaceMcpToken? Token,
    WorkspaceRole? ActorRole,
    McpAuthFailure Failure)
{
    public bool Succeeded => Failure == McpAuthFailure.None;

    public static McpAuthResult Fail(McpAuthFailure failure, WorkspaceMcpToken? token = null)
        => new(token, null, failure);

    public static McpAuthResult Ok(WorkspaceMcpToken token, WorkspaceRole actorRole)
        => new(token, actorRole, McpAuthFailure.None);
}

/// <summary>
/// Xác thực và phân quyền cho endpoint <c>/mcp</c> (Giai đoạn 16.1 §3.2).
/// <para>
/// <b>Ba điều kiện phải đồng thời đúng:</b>
/// <list type="number">
///   <item>Token hợp lệ: đúng định dạng, tồn tại theo hash, chưa thu hồi, chưa hết hạn, <c>Mcp:Enabled = true</c>.</item>
///   <item>Đủ scope (kiểm tra ở từng tool qua <see cref="McpInvocationContext.EnsureScope"/>).</item>
///   <item><b>Live Effective Role:</b> chủ token vẫn là thành viên con người của workspace và vai trò hiện
///   hành còn đủ cho các scope đã cấp.</item>
/// </list>
/// </para>
/// <para>
/// <b>Tuyệt đối không đọc cookie.</b> Chỉ header <c>Authorization: Bearer</c> được xét: cookie của trình
/// duyệt do <c>JwtBearer</c> đọc cho <c>/api/*</c>, và nếu nhánh MCP chấp nhận nó thì CSRF lại trở thành
/// một lỗ hổng thật trên một endpoint không có CSRF filter.
/// </para>
/// </summary>
public sealed class McpAuthValidator
{
    private const string BearerScheme = "Bearer ";

    private readonly TeamNexusDbContext _db;
    private readonly McpOptions _options;
    private readonly TimeProvider _clock;
    private readonly ILogger<McpAuthValidator> _logger;

    public McpAuthValidator(
        TeamNexusDbContext db,
        IOptions<McpOptions> options,
        TimeProvider clock,
        ILogger<McpAuthValidator> logger)
    {
        _db = db;
        _options = options.Value;
        _clock = clock;
        _logger = logger;
    }

    public async Task<McpAuthResult> ValidateAsync(HttpRequest request, CancellationToken ct = default)
    {
        if (!_options.Enabled)
        {
            return McpAuthResult.Fail(McpAuthFailure.Disabled);
        }

        var rawToken = ReadBearerToken(request);
        if (rawToken is null)
        {
            return McpAuthResult.Fail(McpAuthFailure.MissingToken);
        }

        // Chặn sớm rác từ Internet: hình dạng sai thì không cần một truy vấn database nào.
        if (!McpTokenFormat.TryParseTokenFormat(rawToken, out _))
        {
            return McpAuthResult.Fail(McpAuthFailure.InvalidToken);
        }

        var hash = McpTokenFormat.ComputeSha256Hex(rawToken);

        var token = await _db.WorkspaceMcpTokens
            .AsNoTracking()
            .FirstOrDefaultAsync(t => t.TokenHash == hash, ct);

        if (token is null || !McpTokenFormat.FixedTimeEqualsHex(token.TokenHash, hash))
        {
            return McpAuthResult.Fail(McpAuthFailure.InvalidToken);
        }

        if (token.RevokedAt is not null)
        {
            return McpAuthResult.Fail(McpAuthFailure.Revoked, token);
        }

        var now = _clock.GetUtcNow();

        if (token.ExpiresAt is not null && token.ExpiresAt <= now)
        {
            return McpAuthResult.Fail(McpAuthFailure.Expired, token);
        }

        // Live Membership & Role: quyền của chủ token được xét lại ở MỖI request, nên một người bị xóa
        // khỏi workspace (hoặc bị hạ vai trò) làm token mất hiệu lực ngay mà không cần thu hồi thủ công.
        // Query filter của WorkspaceMember ẩn luôn membership của workspace đã xóa mềm ⇒ cũng rơi vào 403
        // (đúng đặc tả §3.2 thay vì 401 khó hiểu).
        var membership = await (
                from member in _db.WorkspaceMembers.AsNoTracking()
                join user in _db.Users.AsNoTracking() on member.UserId equals user.Id
                where member.WorkspaceId == token.WorkspaceId
                      && member.UserId == token.CreatedByUserId
                      && !user.IsSystem
                      && member.MemberType == MemberType.Human
                select new { member.Role })
            .FirstOrDefaultAsync(ct);

        if (membership is null)
        {
            return McpAuthResult.Fail(McpAuthFailure.ActorNoLongerMember, token);
        }

        if (!McpScopes.IsSatisfiedBy(membership.Role, token.AllowedScopes))
        {
            return McpAuthResult.Fail(McpAuthFailure.ActorRoleDowngraded, token);
        }

        await UpdateLastUsedAsync(token, now, ct);

        return McpAuthResult.Ok(token, membership.Role);
    }

    /// <summary>
    /// Tên client cho cột <c>client_name</c>: ưu tiên header của MCP client, fallback <c>User-Agent</c>,
    /// cắt gọn 100 ký tự đúng bằng độ dài cột.
    /// </summary>
    public static string? ResolveClientName(HttpRequest request)
    {
        var explicitName = request.Headers["X-MCP-Client-Name"].ToString().Trim();
        var candidate = string.IsNullOrWhiteSpace(explicitName)
            ? request.Headers[HeaderNames.UserAgent].ToString()
            : explicitName;

        if (string.IsNullOrWhiteSpace(candidate))
        {
            return null;
        }

        candidate = candidate.Trim();

        return candidate.Length <= 100 ? candidate : candidate[..100];
    }

    /// <summary>
    /// Cập nhật <c>last_used_at</c> theo kiểu throttled, <b>fail-soft</b>: đây là write bảo trì, một lỗi
    /// database ở đây không được biến một lượt gọi đọc hợp lệ thành 500.
    /// </summary>
    private async Task UpdateLastUsedAsync(WorkspaceMcpToken token, DateTimeOffset now, CancellationToken ct)
    {
        var throttle = TimeSpan.FromSeconds(_options.Effective.LastUsedThrottleSeconds);

        if (token.LastUsedAt is { } lastUsed && now - lastUsed < throttle)
        {
            return;
        }

        var cutoff = now - throttle;

        try
        {
            await _db.WorkspaceMcpTokens
                .Where(t => t.Id == token.Id && (t.LastUsedAt == null || t.LastUsedAt <= cutoff))
                .ExecuteUpdateAsync(s => s.SetProperty(t => t.LastUsedAt, now), ct);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "Không cập nhật được last_used_at cho token MCP {TokenId}; lượt gọi vẫn được xử lý.",
                token.Id);
        }
    }

    /// <summary>
    /// Tách token khỏi header <c>Authorization</c>. Chỉ chấp nhận scheme <c>Bearer</c>; mọi thứ khác
    /// (kể cả một JWT cookie không có header) đều trả <c>null</c> ⇒ 401.
    /// </summary>
    private static string? ReadBearerToken(HttpRequest request)
    {
        var header = request.Headers[HeaderNames.Authorization].ToString();

        if (string.IsNullOrWhiteSpace(header)
            || !header.StartsWith(BearerScheme, StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }

        var token = header[BearerScheme.Length..].Trim();

        return string.IsNullOrEmpty(token) ? null : token;
    }
}
