using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.AspNetCore.Routing;

namespace TeamNexus.Modules.Ai.Endpoints;

/// <summary>
/// Nhánh giao thức MCP tại <c>POST /mcp</c> (Giai đoạn 16.1 §6.1 → 16.2 §T16.2.1).
/// <para>
/// Từ Sub-phase 16.2, endpoint này là host <b>Streamable HTTP stateless</b> thật do
/// <c>ModelContextProtocol.AspNetCore</c> cung cấp (<c>options.Stateless = true</c> trong
/// <c>AiModule</c>): không <c>Mcp-Session-Id</c>, không state trong RAM, mỗi POST là một request độc lập
/// dùng <c>HttpContext.RequestServices</c>.
/// </para>
/// <para>
/// <b>Không</b> đặt <c>.RequireAuthorization()</c> hay CSRF ở đây: xác thực Bearer token + Live Role được
/// cưỡng chế bởi <c>McpBearerAuthMiddleware</c> chạy TRƯỚC endpoint (Program.cs), còn rate limiter dùng
/// metadata gắn tại chỗ này.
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
        // `MapMcp` map các route Streamable HTTP của SDK; ở chế độ stateless chỉ POST được map (GET/DELETE
        // là một phần của session — chính là thứ 16.2 chủ động không có).
        endpoints
            .MapMcp("/mcp")
            .RequireRateLimiting(RateLimitPolicyName);

        return endpoints;
    }
}
