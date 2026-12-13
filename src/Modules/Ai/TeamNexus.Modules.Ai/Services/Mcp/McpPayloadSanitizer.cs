using System.Text.RegularExpressions;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Làm sạch và cắt gọn mọi văn bản rời khỏi TeamNexus qua MCP (Giai đoạn 16.2 §T16.2.2).
/// <para>
/// <b>Zero PII / zero secret:</b> địa chỉ email thành viên và chuỗi trông giống API token phải bị triệt
/// tiêu ở mọi đường ra — mô tả thẻ, bình luận, chunk tri thức, gợi ý. Một AI client bên ngoài (và LLM đứng
/// sau nó) không phải nơi để email nội bộ hay token rơi vào.
/// </para>
/// <para>
/// <b>Cắt gọn có chủ đích:</b> MCP tool trả về thẳng vào context window của model, nên mỗi trường có trần
/// riêng. Cắt bằng <c>…</c> thay vì cắt cụt im lặng để model biết nội dung còn tiếp.
/// </para>
/// </summary>
public static partial class McpPayloadSanitizer
{
    /// <summary>Trần mô tả thẻ — bằng giới hạn suy nghĩ hợp lý, không phải giới hạn cột (2000).</summary>
    public const int DescriptionMax = 4_000;

    /// <summary>Trần một bình luận khi đưa vào ngữ cảnh.</summary>
    public const int CommentMax = 800;

    /// <summary>Trần một chunk RAG.</summary>
    public const int ChunkMax = 1_500;

    /// <summary>Trần tiêu đề thẻ/bảng/tài liệu.</summary>
    public const int TitleMax = 200;

    private const string EmailMask = "***@***";

    private const string TokenMask = "tnx_mcp_***";

    /// <summary>Email thông thường — cũng khớp địa chỉ hệ thống dạng <c>github-bot@system.x.invalid</c>.</summary>
    [GeneratedRegex(@"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", RegexOptions.CultureInvariant)]
    private static partial Regex EmailRegex();

    /// <summary>Token MCP của chính TeamNexus (tiền tố nhận diện tĩnh).</summary>
    [GeneratedRegex(@"tnx_mcp_[A-Za-z0-9_\-]+", RegexOptions.CultureInvariant)]
    private static partial Regex McpTokenRegex();

    /// <summary>Header Authorization lỡ nằm trong văn bản (VD: bị dán vào mô tả thẻ).</summary>
    [GeneratedRegex(@"Bearer\s+[A-Za-z0-9._\-]+", RegexOptions.CultureInvariant | RegexOptions.IgnoreCase)]
    private static partial Regex BearerRegex();

    /// <summary>
    /// Làm sạch + cắt gọn. Trả <c>null</c> cho chuỗi rỗng (field null không được tuần tự hoá) và giữ nguyên
    /// dấu tiếng Việt. Idempotent: gọi lại không làm thay đổi kết quả.
    /// </summary>
    public static string? Text(string? value, int maxChars)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        if (maxChars < 1)
        {
            return null;
        }

        var cleaned = EmailRegex().Replace(value.Trim(), EmailMask);
        cleaned = McpTokenRegex().Replace(cleaned, TokenMask);
        cleaned = BearerRegex().Replace(cleaned, "Bearer ***");

        if (cleaned.Length <= maxChars)
        {
            return cleaned;
        }

        // Cắt đúng maxChars TÍNH CẢ dấu "…" — client dùng độ dài này để ước lượng context.
        return cleaned[..(maxChars - 1)] + "…";
    }

    public static string? Title(string? value) => Text(value, TitleMax);

    public static string? Description(string? value) => Text(value, DescriptionMax);

    public static string? Comment(string? value) => Text(value, CommentMax);

    public static string? Chunk(string? value) => Text(value, ChunkMax);

    /// <summary>Làm sạch một danh sách (VD: kỹ năng, tên nhãn) và bỏ phần tử null.</summary>
    public static IReadOnlyList<string> Texts(IEnumerable<string?> values, int maxChars)
        => values
            .Select(value => Text(value, maxChars))
            .Where(value => value is not null)
            .Select(value => value!)
            .ToList();
}
