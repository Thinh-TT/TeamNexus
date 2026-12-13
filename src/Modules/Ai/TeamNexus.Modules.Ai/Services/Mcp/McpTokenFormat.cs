using System.Buffers.Text;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Sinh, băm và nhận dạng MCP API Token (Giai đoạn 16.1 §3.1).
/// <para>
/// <b>Định dạng:</b> <c>tnx_mcp_&lt;prefix8&gt;_&lt;secret43&gt;</c>
/// <list type="bullet">
///   <item><c>tnx_mcp_</c> — tiền tố tĩnh để các công cụ secret-scanning (GitHub, gitleaks…) tự phát hiện
///   nếu ai đó lỡ commit token.</item>
///   <item><c>&lt;prefix8&gt;</c> — 8 ký tự hex lowercase (4 byte ngẫu nhiên) lưu dạng rõ ở
///   <c>token_prefix</c> để UI nhận diện (<c>tnx_mcp_7f3a9c12••••</c>).</item>
///   <item><c>&lt;secret43&gt;</c> — 32 byte ngẫu nhiên mã hoá Base64Url (256-bit entropy, 43 ký tự
///   không padding).</item>
/// </list>
/// </para>
/// <para>
/// <b>Vì sao chỉ băm một chiều:</b> server không bao giờ cần dựng lại plaintext, nên DB chỉ giữ
/// <c>SHA-256</c> hex. Mã hoá hai chiều (<c>IDataProtectionProvider</c>) sẽ biến key ring thành một bí mật
/// thứ hai có thể giải mã toàn bộ token — đúng thứ mà thiết kế này loại bỏ.
/// </para>
/// </summary>
public static partial class McpTokenFormat
{
    /// <summary>Tiền tố tĩnh nhận diện token TeamNexus MCP.</summary>
    public const string Prefix = "tnx_mcp_";

    /// <summary>Số byte ngẫu nhiên của secret: 32 byte = 256 bit = 43 ký tự Base64Url.</summary>
    public const int SecretBytes = 32;

    /// <summary>Độ dài phần secret sau khi mã hoá Base64Url (không padding).</summary>
    public const int SecretLength = 43;

    /// <summary>Độ dài <c>token_prefix</c> lưu DB: <c>tnx_mcp_</c> + 8 ký tự hex (khớp <c>varchar(24)</c>).</summary>
    public const int StoredPrefixLength = 16;

    /// <summary>
    /// Regex chặt cho toàn bộ token. Kiểm tra hình dạng <b>trước khi</b> chạm database là cách rẻ nhất để
    /// chặn rác từ Internet (một chuỗi 10 KB hay chứa ký tự lạ không được phép sinh ra một truy vấn).
    /// </summary>
    [GeneratedRegex(@"^tnx_mcp_[0-9a-f]{8}_[A-Za-z0-9_-]{43}$", RegexOptions.CultureInvariant)]
    private static partial Regex TokenRegex();

    /// <summary>Một token MCP mới: plaintext (chỉ trả về đúng một lần) và các dạng lưu DB của nó.</summary>
    public sealed record GeneratedToken(string PlainToken, string TokenPrefix, string TokenHash);

    /// <summary>
    /// Sinh token mới bằng CSPRNG. Prefix và secret độc lập nên cùng một prefix vẫn có secret khác nhau;
    /// unique index vẫn nằm trên hash để chống trùng tuyệt đối.
    /// </summary>
    public static GeneratedToken Generate()
    {
        var prefixBytes = RandomNumberGenerator.GetBytes(4);
        var secretBytes = RandomNumberGenerator.GetBytes(SecretBytes);

        var prefix8 = Convert.ToHexStringLower(prefixBytes);
        var secret = Base64Url.EncodeToString(secretBytes);
        var plainToken = Prefix + prefix8 + "_" + secret;

        return new GeneratedToken(
            PlainToken: plainToken,
            TokenPrefix: Prefix + prefix8,
            TokenHash: ComputeSha256Hex(plainToken));
    }

    /// <summary>SHA-256 hex lowercase (64 ký tự) của plaintext token — giá trị duy nhất được lưu DB.</summary>
    public static string ComputeSha256Hex(string plainToken)
    {
        ArgumentNullException.ThrowIfNull(plainToken);

        return Convert.ToHexStringLower(SHA256.HashData(Encoding.UTF8.GetBytes(plainToken)));
    }

    /// <summary>
    /// So sánh hai hash hex bằng <see cref="CryptographicOperations.FixedTimeEquals(ReadOnlySpan<byte>, ReadOnlySpan<byte>)"/>.
    /// <para>
    /// Về mặt lý thuyết, tra cứu theo unique index đã là hằng thời gian (không lộ thông tin qua thời gian
    /// phản hồi), nhưng bước so sánh này vẫn được giữ: nó bảo vệ trường hợp giá trị đến từ nơi khác
    /// (ví dụ một implementation đọc danh sách token rồi tự đối chiếu) và làm bất biến bảo mật hiển nhiên
    /// trong code.
    /// </para>
    /// </summary>
    public static bool FixedTimeEqualsHex(string? hashA, string? hashB)
    {
        if (hashA is null || hashB is null)
        {
            return false;
        }

        var bytesA = Encoding.UTF8.GetBytes(hashA);
        var bytesB = Encoding.UTF8.GetBytes(hashB);

        return CryptographicOperations.FixedTimeEquals(bytesA, bytesB);
    }

    /// <summary>
    /// Nhận dạng hình dạng token. Trả <c>false</c> (không ném) cho mọi input không khớp — đây là bộ lọc
    /// sớm trên đường xác thực, không phải validator của dữ liệu người dùng.
    /// </summary>
    public static bool TryParseTokenFormat(string? rawToken, out string tokenPrefix)
    {
        tokenPrefix = string.Empty;

        if (string.IsNullOrEmpty(rawToken) || rawToken.Length > 128 || !TokenRegex().IsMatch(rawToken))
        {
            return false;
        }

        tokenPrefix = rawToken[..StoredPrefixLength];
        return true;
    }
}
