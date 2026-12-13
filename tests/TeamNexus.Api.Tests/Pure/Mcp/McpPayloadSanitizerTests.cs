using TeamNexus.Modules.Ai.Services.Mcp;

namespace TeamNexus.Api.Tests.Pure.Mcp;

/// <summary>
/// Giai đoạn 16.2 §T16.2.2 — <see cref="McpPayloadSanitizer"/>: zero PII/secret và cắt gọn có biên.
/// <para>
/// Đây là lớp phòng thủ cuối cùng trước khi dữ liệu nội bộ đi vào context window của một model bên thứ ba.
/// Một email lọt qua sanitizer là một sự cố riêng tư, không phải một lỗi hiển thị.
/// </para>
/// </summary>
public sealed class McpPayloadSanitizerTests
{
    [Theory]
    [InlineData("Liên hệ an.nguyen@example.test để biết thêm.", "an.nguyen@example.test")]
    [InlineData("EMAIL: NGUYEN.AN+dev@sub.example.co.uk", "NGUYEN.AN+dev@sub.example.co.uk")]
    [InlineData("github-bot@system.teamnexus.invalid", "github-bot@system.teamnexus.invalid")]
    public void Text_RedactsEveryEmailShape(string input, string rawEmail)
    {
        var sanitized = McpPayloadSanitizer.Text(input, 1_000);

        Assert.NotNull(sanitized);
        Assert.DoesNotContain(rawEmail, sanitized, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("***@***", sanitized, StringComparison.Ordinal);
    }

    [Fact]
    public void Text_RedactsMcpTokensAndBearerHeaders()
    {
        var sanitized = McpPayloadSanitizer.Text(
            "Dùng tnx_mcp_7f3a9c12_secret và header Bearer abc.def-123 để gọi.", 1_000);

        Assert.NotNull(sanitized);
        Assert.DoesNotContain("secret", sanitized, StringComparison.Ordinal);
        Assert.DoesNotContain("abc.def-123", sanitized, StringComparison.Ordinal);
        Assert.Contains("tnx_mcp_***", sanitized, StringComparison.Ordinal);
        Assert.Contains("Bearer ***", sanitized, StringComparison.Ordinal);
    }

    [Fact]
    public void Text_TruncatesToTheExactLimitIncludingTheEllipsis()
    {
        var sanitized = McpPayloadSanitizer.Text(new string('a', 50), 10);

        Assert.NotNull(sanitized);
        Assert.Equal(10, sanitized.Length);
        Assert.EndsWith("…", sanitized, StringComparison.Ordinal);
    }

    [Fact]
    public void Text_LeavesTextAtOrBelowTheLimitUntouched()
    {
        Assert.Equal("xin chào", McpPayloadSanitizer.Text("xin chào", 9));
        Assert.Equal("xin chào", McpPayloadSanitizer.Text("xin chào", 100));
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("\n\t")]
    public void Text_ReturnsNullForBlankInput(string? input)
        => Assert.Null(McpPayloadSanitizer.Text(input, 100));

    [Theory]
    [InlineData(0)]
    [InlineData(-5)]
    public void Text_ReturnsNullForANonPositiveLimit(int maxChars)
        => Assert.Null(McpPayloadSanitizer.Text("nội dung", maxChars));

    [Fact]
    public void Text_IsIdempotent()
    {
        const string input = "Gửi cho an.nguyen@example.test kèm tnx_mcp_abc123 và Bearer tok-1.";

        var once = McpPayloadSanitizer.Text(input, 1_000);
        var twice = McpPayloadSanitizer.Text(once, 1_000);

        Assert.Equal(once, twice);
    }

    [Fact]
    public void Text_KeepsVietnameseDiacritics()
    {
        const string input = "Thẻ đang chờ Quản lý phê duyệt — ưu tiên khẩn cấp.";

        Assert.Equal(input, McpPayloadSanitizer.Text(input, 1_000));
    }

    [Fact]
    public void Texts_DropsBlanksAndSanitizesEachEntry()
    {
        var values = McpPayloadSanitizer.Texts(
            ["backend", null, "  ", "an.nguyen@example.test", "kiến trúc"], 100);

        Assert.Equal(3, values.Count);
        Assert.DoesNotContain(values, value => value.Contains("an.nguyen@example.test", StringComparison.Ordinal));
    }

    [Fact]
    public void TypedLimits_MatchTheDocumentedBudgets()
    {
        Assert.Equal(4_000, McpPayloadSanitizer.DescriptionMax);
        Assert.Equal(800, McpPayloadSanitizer.CommentMax);
        Assert.Equal(1_500, McpPayloadSanitizer.ChunkMax);
        Assert.Equal(200, McpPayloadSanitizer.TitleMax);

        Assert.Equal(800, McpPayloadSanitizer.Comment(new string('x', 5_000))!.Length);
        Assert.Equal(1_500, McpPayloadSanitizer.Chunk(new string('x', 5_000))!.Length);
        Assert.Equal(200, McpPayloadSanitizer.Title(new string('x', 5_000))!.Length);
    }
}
