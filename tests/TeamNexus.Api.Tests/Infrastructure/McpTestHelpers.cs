using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace TeamNexus.Api.Tests.Infrastructure;

/// <summary>
/// Helpers dùng chung cho hai suite MCP của Giai đoạn 16.1.
/// <para>
/// <b>Vì sao cần một file riêng:</b> cả hai suite đều phải "tạo token qua API quản trị rồi gọi <c>/mcp</c>
/// bằng Bearer". Chép đôi đoạn đó sẽ khiến contract của <c>201 Created</c> (<c>plainToken</c> nằm trong
/// <c>body.plainToken</c>, không nằm trong <c>body.token</c>) bị lệch nhau ngay lần sửa DTO đầu tiên.
/// </para>
/// </summary>
internal static class McpTestHelpers
{
    /// <summary>Toàn bộ 4 scope — dùng khi test không quan tâm tới scope cụ thể.</summary>
    public static readonly string[] AllScopes = ["read", "triage", "propose", "execute_agent"];

    /// <summary>Payload JSON-RPC hợp lệ tối thiểu (đủ để vượt qua bước bind của host ở 16.2).</summary>
    public static readonly object MinimalJsonRpcPayload = new
    {
        jsonrpc = "2.0",
        id = 1,
        method = "tools/list",
    };

    public static string Base(Guid workspaceId) => $"/api/workspaces/{workspaceId}/integrations/mcp";

    /// <summary>Kết quả của một lần tạo token: đủ dữ liệu để vừa gọi <c>/mcp</c> vừa assert trên DB/API.</summary>
    internal sealed record CreatedToken(Guid Id, string Name, string PlainToken, string TokenPrefix);

    /// <summary>
    /// Tạo một token MCP qua API quản trị (đường công khai duy nhất sinh token) và trả về cả plaintext.
    /// Assert <c>201</c> ngay tại đây: mọi test gọi helper này đều giả định token đã được tạo thành công.
    /// </summary>
    public static async Task<CreatedToken> CreateTokenAsync(
        TestHttpClient managerClient,
        Guid workspaceId,
        string name = "Cursor — Dev Backend",
        string[]? scopes = null,
        int? expiresInDays = null)
    {
        var response = await managerClient.PostJsonAsync(
            $"{Base(workspaceId)}/tokens",
            new { name, allowedScopes = scopes ?? AllScopes, expiresInDays });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);

        var body = await response.Content.ReadFromJsonAsync<JsonElement>();
        var token = body.GetProperty("token");

        return new CreatedToken(
            token.GetProperty("id").GetGuid(),
            token.GetProperty("name").GetString()!,
            body.GetProperty("plainToken").GetString()!,
            token.GetProperty("tokenPrefix").GetString()!);
    }

    /// <summary>
    /// Gọi <c>POST /mcp</c> bằng <see cref="HttpClient"/> thô: nhánh MCP không có CSRF filter nên không cần
    /// antiforgery header, và việc đi vòng <c>TestHttpClient.SendAsync</c> chính là điều cần chứng minh.
    /// </summary>
    public static Task<HttpResponseMessage> PostMcpAsync(
        TestHttpClient client,
        object? payload = null)
        => client.Http.PostAsJsonAsync("/mcp", payload ?? MinimalJsonRpcPayload);
}
