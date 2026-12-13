using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;

namespace TeamNexus.Modules.Ai.Endpoints;

/// <summary>
/// Nhánh giao thức MCP tại <c>POST /mcp</c> (Giai đoạn 16.1 §6.1).
/// <para>
/// <b>Sub-phase 16.1 chỉ dựng "vỏ" của nhánh này.</b> Host Streamable HTTP thật
/// (<c>ModelContextProtocol.AspNetCore</c>, <c>options.Stateless = true</c>) thuộc Sub-phase 16.2. Ở đây
/// endpoint trả <c>501</c> để:
/// <list type="bullet">
///   <item>toàn bộ chuỗi guardrail (401/403/413/429/503) có một đích thật để kiểm thử end-to-end,</item>
///   <item>16.2 chỉ phải thay <b>một</b> handler bằng <c>endpoints.MapMcp("/mcp")</c> mà không đụng
///   <c>Program.cs</c> hay metadata rate limiter.</item>
/// </list>
/// </para>
/// </summary>
public static class McpProtocolEndpoints
{
    /// <summary>Tên policy rate limiter theo từng token, khai báo trong <c>AiModule</c>.</summary>
    public const string RateLimitPolicyName = "McpPerToken";

    /// <summary>
    /// Cửa sổ hạn mức của <c>/mcp</c>. Là hằng để cả policy lẫn fallback <c>Retry-After</c> dùng chung một
    /// con số — nếu hai nơi khai báo riêng, header sẽ hứa một thời điểm mà bộ đếm không tôn trọng.
    /// </summary>
    public static readonly TimeSpan RateLimitWindow = TimeSpan.FromMinutes(1);

    public static IEndpointRouteBuilder MapMcpProtocolEndpoints(this IEndpointRouteBuilder endpoints)
    {
        // Stateless Streamable HTTP: chỉ POST là bắt buộc. Không cookie, không CSRF filter, không
        // .RequireAuthorization() — xác thực do McpBearerAuthMiddleware đảm nhiệm trước cả endpoint.
        endpoints
            .MapPost("/mcp", HandleAsync)
            .WithTags("McpProtocol")
            .RequireRateLimiting(RateLimitPolicyName);

        return endpoints;
    }

    private static IResult HandleAsync()
        => Results.Json(
            new
            {
                error = "MCP host chưa được kích hoạt trên build này (Sub-phase 16.2 triển khai giao thức Streamable HTTP).",
                errorCode = "NotImplemented",
            },
            statusCode: StatusCodes.Status501NotImplemented);
}
