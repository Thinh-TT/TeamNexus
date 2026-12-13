using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using TeamNexus.Modules.Ai.Services.Mcp;

namespace TeamNexus.Api.Tests.Pure.Mcp;

/// <summary>
/// Giai đoạn 16.1 §3.1 — định dạng, entropy và băm một chiều của MCP API Token.
/// <para>
/// Đây là suite rẻ nhất bảo vệ tính bất biến quan trọng nhất của cả sub-phase: <b>DB không bao giờ chứa
/// plaintext token</b>. Nếu <see cref="McpTokenFormat.Generate"/> trả về một hash không tất định, hoặc
/// token không có đủ entropy, mọi test CRUD phía sau vẫn xanh trong khi bảo mật đã hỏng.
/// </para>
/// </summary>
public sealed class McpTokenFormatTests
{
    /// <summary>Hình dạng chính thức: <c>tnx_mcp_&lt;8 hex lowercase&gt;_&lt;43 Base64Url&gt;</c>.</summary>
    private static readonly Regex CanonicalShape =
        new("^tnx_mcp_[0-9a-f]{8}_[A-Za-z0-9_-]{43}$", RegexOptions.CultureInvariant);

    [Fact]
    public void Generate_ProducesTheDocumentedShape()
    {
        var token = McpTokenFormat.Generate();

        Assert.Matches(CanonicalShape, token.PlainToken);
        Assert.StartsWith("tnx_mcp_", token.PlainToken, StringComparison.Ordinal);

        // 8 tiền tố + 8 hex + '_' + 43 secret.
        Assert.Equal(60, token.PlainToken.Length);

        // prefix lưu DB = "tnx_mcp_" + 8 hex, khớp varchar(24) và là tiền tố thật của plaintext.
        Assert.Equal(16, token.TokenPrefix.Length);
        Assert.StartsWith(token.TokenPrefix, token.PlainToken, StringComparison.Ordinal);

        // Chỉ hash (SHA-256 hex lowercase) mới được lưu.
        Assert.Equal(64, token.TokenHash.Length);
        Assert.Equal(token.TokenHash.ToLowerInvariant(), token.TokenHash);
        Assert.Equal(McpTokenFormat.ComputeSha256Hex(token.PlainToken), token.TokenHash);
        Assert.DoesNotContain(token.PlainToken, token.TokenHash, StringComparison.Ordinal);
    }

    [Fact]
    public void Generate_ProducesDistinctSecretsEveryTime()
    {
        var tokens = Enumerable.Range(0, 50).Select(_ => McpTokenFormat.Generate()).ToList();

        Assert.Equal(50, tokens.Select(t => t.PlainToken).Distinct(StringComparer.Ordinal).Count());
        Assert.Equal(50, tokens.Select(t => t.TokenHash).Distinct(StringComparer.Ordinal).Count());
    }

    [Fact]
    public void ComputeSha256Hex_IsDeterministic()
    {
        const string sample = "tnx_mcp_7f3a9c12_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

        var first = McpTokenFormat.ComputeSha256Hex(sample);
        var second = McpTokenFormat.ComputeSha256Hex(sample);

        Assert.Equal(first, second);

        // So với SHA-256 tính độc lập: giữ đúng hợp đồng "hex lowercase của SHA-256(UTF8(token))".
        var expected = Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(sample)));
        Assert.Equal(expected, first);
    }

    [Fact]
    public void ComputeSha256Hex_MatchesTheWellKnownAbcVector()
    {
        Assert.Equal(
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
            McpTokenFormat.ComputeSha256Hex("abc"));
    }

    [Fact]
    public void ComputeSha256Hex_RejectsNull()
        => Assert.Throws<ArgumentNullException>(() => McpTokenFormat.ComputeSha256Hex(null!));

    [Fact]
    public void FixedTimeEqualsHex_MatchesOnlyIdenticalHashes()
    {
        var hash = McpTokenFormat.Generate().TokenHash;

        Assert.True(McpTokenFormat.FixedTimeEqualsHex(hash, hash));
        Assert.False(McpTokenFormat.FixedTimeEqualsHex(hash, McpTokenFormat.Generate().TokenHash));
        Assert.False(McpTokenFormat.FixedTimeEqualsHex(null, hash));
        Assert.False(McpTokenFormat.FixedTimeEqualsHex(hash, null));
        Assert.False(McpTokenFormat.FixedTimeEqualsHex(hash, hash[..32]));
    }

    [Fact]
    public void TryParseTokenFormat_AcceptsAGeneratedToken()
    {
        var token = McpTokenFormat.Generate();

        Assert.True(McpTokenFormat.TryParseTokenFormat(token.PlainToken, out var prefix));
        Assert.Equal(token.TokenPrefix, prefix);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("tnx_mcp_")]
    [InlineData("bearer tnx_mcp_7f3a9c12_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA")]
    public void TryParseTokenFormat_RejectsMissingOrTruncatedTokens(string? raw)
        => Assert.False(McpTokenFormat.TryParseTokenFormat(raw, out _));

    [Fact]
    public void TryParseTokenFormat_RejectsMalformedSecrets()
    {
        // Built from constants instead of hand-counted literals: a single miscounted 'A' would make the
        // "valid length" cases pass for the wrong reason and silently weaken the whole assertion.
        var secret = new string('A', McpTokenFormat.SecretLength);

        string[] malformed =
        [
            // Sai độ dài secret (42 và 44 thay vì 43).
            "tnx_mcp_7f3a9c12_" + secret[..42],
            "tnx_mcp_7f3a9c12_" + secret + "A",
            // Prefix hex uppercase: token canonical luôn lowercase.
            "tnx_mcp_7F3A9C12_" + secret,
            // Prefix 7 ký tự thay vì 8.
            "tnx_mcp_7f3a9c1_" + secret,
            // Ký tự không thuộc Base64Url (padding '=' và '+', '/'), đúng độ dài 43.
            "tnx_mcp_7f3a9c12_" + secret[..42] + "=",
            "tnx_mcp_7f3a9c12_+" + secret[..42],
            "tnx_mcp_7f3a9c12_/" + secret[..42],
            // Khoảng trắng lẫn vào secret.
            "tnx_mcp_7f3a9c12_" + secret[..21] + " " + secret[..21],
            // Sai scheme tiền tố.
            "tnx_mcp__7f3a9c12_" + secret,
        ];

        foreach (var raw in malformed)
        {
            Assert.False(McpTokenFormat.TryParseTokenFormat(raw, out var prefix), $"'{raw}' phải bị từ chối.");
            Assert.Equal(string.Empty, prefix);
        }
    }

    [Fact]
    public void TryParseTokenFormat_RejectsAnOversizedInputWithoutScanningIt()
    {
        var hostile = "tnx_mcp_7f3a9c12_" + new string('A', 500);

        Assert.False(McpTokenFormat.TryParseTokenFormat(hostile, out var prefix));
        Assert.Equal(string.Empty, prefix);
    }
}
