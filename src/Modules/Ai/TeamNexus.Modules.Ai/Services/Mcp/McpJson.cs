using System.Text.Json;
using System.Text.Json.Serialization;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Cấu hình JSON duy nhất cho mọi phản hồi MCP (Giai đoạn 16.2).
/// <para>
/// <b>Vì sao tool trả `string` JSON thay vì POCO:</b> SDK tự serialize object trả về bằng
/// <c>JsonSerializerOptions</c> riêng của nó, nên hợp đồng wire sẽ phụ thuộc phiên bản SDK. Tự serialize
/// giữ wire ổn định qua các bản nâng cấp, và — quan trọng hơn — bảo đảm mọi field đi ra đều đã qua DTO
/// tường minh (không thể vô tình lộ một navigation/`UserId` mới thêm sau này).
/// </para>
/// </summary>
public static class McpJson
{
    /// <summary>camelCase + bỏ field null (payload gọn cho context window của AI client).</summary>
    public static readonly JsonSerializerOptions Options = new(JsonSerializerDefaults.Web)
    {
        DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    };

    public static string Serialize<T>(T value) => JsonSerializer.Serialize(value, Options);
}
