using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Xunit;

namespace TeamNexus.Api.Tests.Infrastructure;

/// <summary>
/// Helpers dùng chung cho hai suite MCP của Giai đoạn 16.1 + 16.2.
/// <para>
/// <b>Vì sao cần một file riêng:</b> cả hai suite đều phải "tạo token qua API quản trị rồi gọi <c>/mcp</c>
/// bằng Bearer". Chép đôi đoạn đó sẽ khiến contract của <c>201 Created</c> (<c>plainToken</c> nằm trong
/// <c>body.plainToken</c>, không nằm trong <c>body.token</c>) bị lệch nhau ngay lần sửa DTO đầu tiên.
/// </para>
/// <para>
/// Từ Giai đoạn 16.2, <c>/mcp</c> trả <b>Streamable HTTP</b>: response của một JSON-RPC request có thể là
/// <c>application/json</c> hoặc <c>text/event-stream</c>. <see cref="ReadJsonRpcAsync"/> xử lý cả hai để test
/// không phụ thuộc vào lựa chọn framing của SDK.
/// </para>
/// </summary>
internal static class McpTestHelpers
{
    /// <summary>Protocol version client tuyên bố; server có thể trả version khác (negotiation).</summary>
    public const string ProtocolVersion = "2025-11-25";

    /// <summary>Toàn bộ 4 scope — dùng khi test không quan tâm tới scope cụ thể.</summary>
    public static readonly string[] AllScopes = ["read", "triage", "propose", "execute_agent"];

    /// <summary>
    /// Payload JSON-RPC hợp lệ tối thiểu: <c>initialize</c>.
    /// <para>
    /// Chọn <c>initialize</c> thay vì <c>tools/list</c> cho các test guardrail vì nó <b>không đụng database
    /// nghiệp vụ và không đòi scope</b> — một test 401/413/429 không nên phụ thuộc vào dữ liệu seed.
    /// </para>
    /// </summary>
    public static readonly object MinimalJsonRpcPayload = InitializePayload(id: 1);

    public static object InitializePayload(int id = 1) => new
    {
        jsonrpc = "2.0",
        id,
        method = "initialize",
        @params = new
        {
            protocolVersion = ProtocolVersion,
            capabilities = new { },
            clientInfo = new { name = "TeamNexus.IntegrationTests", version = "1.0.0" },
        },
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
    /// Header <c>Accept</c> theo spec Streamable HTTP (client phải nhận cả JSON lẫn SSE).
    /// </summary>
    public static Task<HttpResponseMessage> PostMcpAsync(
        TestHttpClient client,
        object? payload = null)
        => PostRawAsync(client, payload ?? MinimalJsonRpcPayload);

    public static Task<HttpResponseMessage> PostRawAsync(TestHttpClient client, object payload)
    {
        var request = new HttpRequestMessage(HttpMethod.Post, "/mcp")
        {
            Content = JsonContent.Create(payload),
        };

        request.Headers.Accept.ParseAdd("application/json");
        request.Headers.Accept.ParseAdd("text/event-stream");

        return client.Http.SendAsync(request);
    }

    /// <summary>
    /// Gửi một JSON-RPC request và trả về envelope đã parse (có <c>result</c> hoặc <c>error</c>).
    /// <para>
    /// Không assert HTTP status ở đây: guardrail tests cần chính status (401/403/413/429/503), còn tests
    /// giao thức cần envelope. Người gọi tự chọn cái mình kiểm tra.
    /// </para>
    /// </summary>
    public static async Task<(HttpStatusCode Status, JsonElement Envelope)> CallJsonRpcAsync(
        TestHttpClient client,
        string method,
        object? parameters = null,
        int id = 1)
    {
        var payload = parameters is null
            ? (object)new { jsonrpc = "2.0", id, method }
            : new { jsonrpc = "2.0", id, method, @params = parameters };

        var response = await PostRawAsync(client, payload);
        var envelope = await ReadJsonRpcAsync(response, id);

        return (response.StatusCode, envelope);
    }

    /// <summary>Bắt tay MCP rồi trả về envelope <c>initialize</c> (không gửi <c>notifications/initialized</c>).</summary>
    public static async Task<JsonElement> InitializeAsync(TestHttpClient client)
    {
        var (status, envelope) = await CallJsonRpcAsync(client, "initialize", new
        {
            protocolVersion = ProtocolVersion,
            capabilities = new { },
            clientInfo = new { name = "TeamNexus.IntegrationTests", version = "1.0.0" },
        });

        Assert.Equal(HttpStatusCode.OK, status);

        return envelope;
    }

    /// <summary>
    /// Gọi một tool và trả về <c>CallToolResult</c> (HTTP phải là 200 — lỗi nghiệp vụ nằm ở
    /// <c>isError</c>, không phải ở status HTTP).
    /// </summary>
    public static async Task<JsonElement> CallToolAsync(
        TestHttpClient client, string tool, object? arguments = null)
    {
        var (status, envelope) = await CallJsonRpcAsync(
            client, "tools/call", new { name = tool, arguments = arguments ?? new { } });

        Assert.Equal(HttpStatusCode.OK, status);

        return Result(envelope);
    }

    /// <summary>Đọc một resource và trả về <c>ReadResourceResult</c>.</summary>
    public static async Task<JsonElement> ReadResourceAsync(TestHttpClient client, string uri)
    {
        var (status, envelope) = await CallJsonRpcAsync(client, "resources/read", new { uri });

        Assert.Equal(HttpStatusCode.OK, status);

        return Result(envelope);
    }

    /// <summary>Lấy text của một <c>CallToolResult</c> rồi parse thành JSON (mọi tool của 16.2/16.3 trả JSON).</summary>
    public static JsonElement ParseToolJson(JsonElement toolResult)
    {
        using var document = JsonDocument.Parse(TextOf(toolResult));
        return document.RootElement.Clone();
    }

    /// <summary>
    /// Đọc envelope JSON-RPC của request <paramref name="id"/> từ response, chấp nhận cả JSON thuần và
    /// <c>text/event-stream</c> (Streamable HTTP dùng SSE cho POST response).
    /// </summary>
    public static async Task<JsonElement> ReadJsonRpcAsync(HttpResponseMessage response, int id = 1)
    {
        var body = await response.Content.ReadAsStringAsync();
        var mediaType = response.Content.Headers.ContentType?.MediaType;

        if (mediaType is not null && mediaType.Contains("event-stream", StringComparison.OrdinalIgnoreCase))
        {
            foreach (var rawLine in body.Split('\n'))
            {
                var line = rawLine.TrimEnd('\r').Trim();
                if (!line.StartsWith("data:", StringComparison.Ordinal))
                {
                    continue;
                }

                var json = line["data:".Length..].Trim();
                if (json.Length == 0)
                {
                    continue;
                }

                var candidate = ParseOrNull(json);
                if (candidate is { } element && MatchesId(element, id))
                {
                    return element;
                }
            }

            throw new Xunit.Sdk.XunitException(
                $"Không tìm thấy JSON-RPC response id={id} trong SSE body: {body}");
        }

        if (string.IsNullOrWhiteSpace(body))
        {
            throw new Xunit.Sdk.XunitException(
                $"Response rỗng (HTTP {(int)response.StatusCode}) — expected a JSON-RPC envelope.");
        }

        using var document = JsonDocument.Parse(body);
        return document.RootElement.Clone();
    }

    /// <summary>Nhận xét nhanh <c>result</c> của một envelope (ném nếu envelope là <c>error</c>).</summary>
    public static JsonElement Result(JsonElement envelope)
    {
        if (envelope.TryGetProperty("error", out var error))
        {
            throw new Xunit.Sdk.XunitException(
                "JSON-RPC trả error: " + JsonSerializer.Serialize(error));
        }

        Assert.True(envelope.TryGetProperty("result", out var result), "Envelope thiếu 'result'.");
        return result;
    }

    /// <summary>Nội dung text của một <c>CallToolResult</c> (SDK đặt JSON của tool trong TextContent).</summary>
    public static string TextOf(JsonElement toolResult)
    {
        Assert.True(
            toolResult.TryGetProperty("content", out var content) && content.ValueKind == JsonValueKind.Array,
            "CallToolResult thiếu mảng 'content'.");

        var texts = content
            .EnumerateArray()
            .Where(block => block.TryGetProperty("type", out var type) && type.GetString() == "text")
            .Select(block => block.GetProperty("text").GetString())
            .Where(text => !string.IsNullOrEmpty(text))
            .ToList();

        Assert.NotEmpty(texts);
        return string.Join("\n", texts);
    }

    /// <summary>True khi <c>CallToolResult.IsError = true</c> (tool báo lỗi nghiệp vụ).</summary>
    public static bool IsToolError(JsonElement toolResult)
        => toolResult.TryGetProperty("isError", out var isError)
           && isError.ValueKind == JsonValueKind.True;

    private static bool MatchesId(JsonElement envelope, int id)
        => envelope.TryGetProperty("id", out var value)
           && value.ValueKind == JsonValueKind.Number
           && value.TryGetInt32(out var parsed)
           && parsed == id;

    private static JsonElement? ParseOrNull(string json)
    {
        try
        {
            using var document = JsonDocument.Parse(json);
            return document.RootElement.Clone();
        }
        catch (JsonException)
        {
            return null;
        }
    }
}
