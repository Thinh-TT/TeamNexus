using Microsoft.Extensions.Configuration.EnvironmentVariables;
using Microsoft.Extensions.Configuration.Json;
using Microsoft.Extensions.Configuration.Memory;

namespace TeamNexus.Api.Configuration;

/// <summary>
/// Kết quả nạp file <c>.env</c> ở môi trường Development (không bao giờ ghi lại giá trị biến).
/// </summary>
public sealed record DotEnvLoadResult(bool Loaded, string? FilePath, int KeyCount);

/// <summary>
/// Nạp cấu hình vận hành từ file <c>.env</c> ở thư mục gốc repo cho môi trường <c>Development</c>.
/// <para>
/// Kiến trúc 2 lớp cục bộ của TeamNexus:
/// <list type="bullet">
///   <item><b>Nhóm 1 (Bí mật &amp; Hạ tầng):</b> lưu trong <c>.NET User Secrets</c> (nằm ngoài repo).</item>
///   <item><b>Nhóm 2 (Biến vận hành &amp; Thử nghiệm):</b> lưu trong <c>.env</c> ở thư mục gốc repo.</item>
/// </list>
/// </para>
/// <para>
/// Thứ tự ưu tiên (thấp → cao):
/// <c>appsettings.json</c> &lt; <c>appsettings.Development.json</c> &lt; <c>.env</c> &lt; <c>User Secrets</c>
/// &lt; <c>OS Environment Variables</c> &lt; <c>Command-line args</c>.
/// Nhờ đặt <c>.env</c> trước <c>User Secrets</c> và trước <c>OS Environment Variables</c>:
/// <c>.env</c> không bao giờ ghi đè nhầm secret và luôn nhường quyền cho biến môi trường hệ điều hành / CI / Render.
/// </para>
/// </summary>
public static class DotEnvConfigurationExtensions
{
    /// <summary>
    /// Khóa cấu hình để tắt hẳn nạp <c>.env</c> (được <c>TeamNexusApiFactory</c> đặt là <c>"true"</c>
    /// nhằm cô lập tuyệt đối bộ kiểm thử tích hợp khỏi cấu hình cục bộ của lập trình viên).
    /// </summary>
    public const string DisableSettingKey = "TeamNexus:DisableDotEnv";

    /// <summary>
    /// Nạp file <c>.env</c> ở thư mục gốc repo (cùng cấp <c>TeamNexus.sln</c>) vào <paramref name="configuration"/>
    /// chỉ khi đang chạy <c>Development</c> và không bị tắt qua <see cref="DisableSettingKey"/>.
    /// </summary>
    public static DotEnvLoadResult AddRepoDotEnv(
        this IConfigurationBuilder configuration,
        IHostEnvironment environment)
    {
        ArgumentNullException.ThrowIfNull(configuration);
        ArgumentNullException.ThrowIfNull(environment);

        if (!environment.IsDevelopment())
        {
            return new DotEnvLoadResult(Loaded: false, FilePath: null, KeyCount: 0);
        }

        if (configuration is IConfiguration current
            && string.Equals(current[DisableSettingKey], "true", StringComparison.OrdinalIgnoreCase))
        {
            return new DotEnvLoadResult(Loaded: false, FilePath: null, KeyCount: 0);
        }

        var dotEnvPath = FindRepoDotEnvPath(environment.ContentRootPath)
                         ?? FindRepoDotEnvPath(Directory.GetCurrentDirectory());

        if (dotEnvPath is null || !File.Exists(dotEnvPath))
        {
            return new DotEnvLoadResult(Loaded: false, FilePath: null, KeyCount: 0);
        }

        var entries = DotEnvParser.ParseLines(File.ReadLines(dotEnvPath));
        if (entries.Count == 0)
        {
            return new DotEnvLoadResult(Loaded: true, FilePath: dotEnvPath, KeyCount: 0);
        }

        var source = new MemoryConfigurationSource { InitialData = entries };
        var insertionIndex = FindInsertionIndex(configuration.Sources);
        configuration.Sources.Insert(insertionIndex, source);

        return new DotEnvLoadResult(Loaded: true, FilePath: dotEnvPath, KeyCount: entries.Count);
    }

    /// <summary>
    /// Đi ngược từ <paramref name="startDirectory"/> lên đến gốc repo (<c>TeamNexus.sln</c>) để tìm <c>.env</c>.
    /// Dừng ngay khi gặp <c>TeamNexus.sln</c> để không đọc nhầm <c>.env</c> của thư mục cha bên ngoài dự án.
    /// </summary>
    public static string? FindRepoDotEnvPath(string? startDirectory)
    {
        if (string.IsNullOrWhiteSpace(startDirectory) || !Directory.Exists(startDirectory))
        {
            return null;
        }

        var current = new DirectoryInfo(startDirectory);
        while (current is not null)
        {
            var candidate = Path.Combine(current.FullName, ".env");
            var isRepoRoot = File.Exists(Path.Combine(current.FullName, "TeamNexus.sln"));

            if (File.Exists(candidate))
            {
                return candidate;
            }

            if (isRepoRoot)
            {
                return null;
            }

            current = current.Parent;
        }

        return null;
    }

    /// <summary>
    /// Chọn vị trí chèn <c>.env</c> sao cho ghi đè được <c>appsettings*.json</c>,
    /// nhưng luôn đứng trước <c>User Secrets</c> (<c>secrets.json</c>) và <c>OS Environment Variables</c>.
    /// </summary>
    public static int FindInsertionIndex(IList<IConfigurationSource> sources)
    {
        ArgumentNullException.ThrowIfNull(sources);

        for (var i = 0; i < sources.Count; i++)
        {
            if (sources[i] is JsonConfigurationSource json
                && !string.IsNullOrWhiteSpace(json.Path)
                && string.Equals(Path.GetFileName(json.Path), "secrets.json", StringComparison.OrdinalIgnoreCase))
            {
                return i;
            }
        }

        for (var i = 0; i < sources.Count; i++)
        {
            if (sources[i] is EnvironmentVariablesConfigurationSource env
                && string.IsNullOrEmpty(env.Prefix))
            {
                return i;
            }
        }

        return sources.Count;
    }
}

/// <summary>
/// Bộ phân tích cú pháp <c>.env</c> thuần C# (không phụ thuộc thư viện ngoài),
/// tự chuẩn hóa dấu gạch dưới kép <c>__</c> thành dấu phân tách section <c>:</c> của ASP.NET Core.
/// </summary>
public static class DotEnvParser
{
    public static Dictionary<string, string?> ParseLines(IEnumerable<string> lines)
    {
        ArgumentNullException.ThrowIfNull(lines);

        var result = new Dictionary<string, string?>(StringComparer.OrdinalIgnoreCase);

        foreach (var rawLine in lines)
        {
            if (string.IsNullOrWhiteSpace(rawLine))
            {
                continue;
            }

            var line = rawLine.TrimStart('\uFEFF').Trim();
            if (line.Length == 0 || line[0] == '#')
            {
                continue;
            }

            if (line.StartsWith("export ", StringComparison.Ordinal)
                || line.StartsWith("export\t", StringComparison.Ordinal))
            {
                line = line[6..].TrimStart();
            }

            var equalsIndex = line.IndexOf('=');
            if (equalsIndex <= 0)
            {
                continue;
            }

            var rawKey = line[..equalsIndex].Trim();
            if (rawKey.Length == 0)
            {
                continue;
            }

            var normalizedKey = rawKey.Replace("__", ConfigurationPath.KeyDelimiter, StringComparison.Ordinal);
            var rawValue = line[(equalsIndex + 1)..].TrimStart();
            var parsedValue = ParseValue(rawValue);

            result[normalizedKey] = parsedValue;
        }

        return result;
    }

    private static string ParseValue(string rawValue)
    {
        if (rawValue.Length == 0)
        {
            return string.Empty;
        }

        if (rawValue[0] == '"')
        {
            return ParseDoubleQuoted(rawValue);
        }

        if (rawValue[0] == '\'')
        {
            return ParseSingleQuoted(rawValue);
        }

        // Bỏ comment cuối dòng kiểu `Cascade # chế độ phân tầng` (chỉ khi trước `#` có khoảng trắng).
        for (var i = 1; i < rawValue.Length; i++)
        {
            if (rawValue[i] == '#' && char.IsWhiteSpace(rawValue[i - 1]))
            {
                return rawValue[..i].TrimEnd();
            }
        }

        return rawValue.TrimEnd();
    }

    private static string ParseDoubleQuoted(string rawValue)
    {
        var sb = new System.Text.StringBuilder(rawValue.Length);
        for (var i = 1; i < rawValue.Length; i++)
        {
            var ch = rawValue[i];
            if (ch == '\\' && i + 1 < rawValue.Length)
            {
                var next = rawValue[++i];
                sb.Append(next switch
                {
                    'n' => '\n',
                    'r' => '\r',
                    't' => '\t',
                    '"' => '"',
                    '\\' => '\\',
                    _ => next,
                });
                continue;
            }

            if (ch == '"')
            {
                return sb.ToString();
            }

            sb.Append(ch);
        }

        return sb.ToString();
    }

    private static string ParseSingleQuoted(string rawValue)
    {
        var closingIndex = rawValue.IndexOf('\'', 1);
        return closingIndex >= 1
            ? rawValue[1..closingIndex]
            : rawValue[1..];
    }
}
