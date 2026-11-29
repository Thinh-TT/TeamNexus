namespace TeamNexus.Modules.Ai.Services.Jev.Local;

/// <summary>
/// Execution modes for <see cref="IJevDecisionProvider"/> (Giai đoạn 15.6).
/// </summary>
public static class JevProviderModes
{
    /// <summary>Default mode: calls Jev 1.13 via OpenRouter (or FakeJevDecisionProvider when ApiKey is empty).</summary>
    public const string Cloud = "Cloud";

    /// <summary>Zero-cost mode: runs eligible tasks (Auto-Triage &amp; Observer Risk) strictly on the local student model.</summary>
    public const string LocalOnly = "LocalOnly";

    /// <summary>Cost-optimized hybrid mode: runs local student first; escalates to Jev Cloud when confidence &lt; threshold.</summary>
    public const string Cascade = "Cascade";

    /// <summary>Normalizes any configured string to one of the three known modes, defaulting to <see cref="Cloud"/>.</summary>
    public static string Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return Cloud;
        }

        var trimmed = value.Trim();

        if (string.Equals(trimmed, LocalOnly, StringComparison.OrdinalIgnoreCase))
        {
            return LocalOnly;
        }

        if (string.Equals(trimmed, Cascade, StringComparison.OrdinalIgnoreCase))
        {
            return Cascade;
        }

        return Cloud;
    }
}

/// <summary>
/// Stable decision-source labels exposed in API responses and UI badges so users and operators can see
/// whether a suggestion came from the self-hosted student model ($0) or escalated to Jev Cloud.
/// </summary>
public static class JevDecisionSources
{
    public const string Cloud = "cloud";
    public const string Local = "local";
    public const string CascadeLocal = "cascade-local";
    public const string CascadeCloud = "cascade-cloud";
    public const string CascadeLocalFallback = "cascade-local-fallback";
    public const string Fake = "fake";

    // Internal provider tags stamped onto JevDecisionResponse.Provider by the decorators.
    internal const string LocalOnnxProviderTag = "LocalOnnx";
    internal const string LocalPrototypeProviderTag = "LocalPrototype";
    internal const string CascadeLocalProviderTag = "Cascade:Local";
    internal const string CascadeCloudProviderTag = "Cascade:Cloud";
    internal const string CascadeLocalFallbackProviderTag = "Cascade:LocalFallback";

    /// <summary>Maps a <see cref="JevDecisionResponse.Provider"/> tag onto a stable API source label.</summary>
    public static string? FromProvider(string? provider)
    {
        if (string.IsNullOrWhiteSpace(provider))
        {
            return null;
        }

        if (string.Equals(provider, CascadeLocalProviderTag, StringComparison.OrdinalIgnoreCase))
        {
            return CascadeLocal;
        }

        if (string.Equals(provider, CascadeCloudProviderTag, StringComparison.OrdinalIgnoreCase))
        {
            return CascadeCloud;
        }

        if (string.Equals(provider, CascadeLocalFallbackProviderTag, StringComparison.OrdinalIgnoreCase))
        {
            return CascadeLocalFallback;
        }

        if (string.Equals(provider, LocalOnnxProviderTag, StringComparison.OrdinalIgnoreCase)
            || string.Equals(provider, LocalPrototypeProviderTag, StringComparison.OrdinalIgnoreCase))
        {
            return Local;
        }

        if (string.Equals(provider, "FakeProvider", StringComparison.OrdinalIgnoreCase))
        {
            return Fake;
        }

        return Cloud;
    }
}
