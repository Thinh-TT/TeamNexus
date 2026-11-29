using System.Text.Json;

namespace TeamNexus.Modules.Ai.Services.Jev.Local;

/// <summary>
/// Pure deterministic extractor that maps the JSON <c>state</c> built by
/// <see cref="JevDecisionService.AssessObserverSignalsAsync"/> onto a fixed 15-element numeric vector
/// shared 1-to-1 with the Python training pipeline (<c>ml-pipeline/scripts/03_train_observer_student.py</c>).
/// </summary>
public static class ObserverFeatureExtractor
{
    /// <summary>Fixed input dimension of the Observer Risk tabular ONNX model.</summary>
    public const int FeatureCount = 15;

    /// <summary>Canonical feature names matching the Python training column order.</summary>
    public static IReadOnlyList<string> FeatureNames { get; } =
    [
        "board_count",
        "open_tasks",
        "overdue_tasks",
        "stalled_tasks",
        "at_risk_tasks",
        "overloaded_members",
        "overdue_ratio",
        "stalled_ratio",
        "at_risk_ratio",
        "signal_count",
        "total_signal_weight",
        "max_signal_weight",
        "critical_signal_count",
        "high_signal_count",
        "medium_signal_count",
    ];

    /// <summary>
    /// Extracts the 15 numeric features from serialized Observer state JSON. Never throws on missing
    /// fields or division by zero; returns <c>false</c> only when the payload is not a valid JSON object.
    /// </summary>
    public static bool TryExtract(string? stateJson, out float[] features)
    {
        features = new float[FeatureCount];

        if (string.IsNullOrWhiteSpace(stateJson))
        {
            return false;
        }

        try
        {
            using var document = JsonDocument.Parse(stateJson);
            var root = document.RootElement;

            if (root.ValueKind != JsonValueKind.Object)
            {
                return false;
            }

            var boardCount = ReadNonNegativeInt(root, "boardCount");
            var openTasks = ReadNonNegativeInt(root, "openTasks");
            var overdueTasks = ReadNonNegativeInt(root, "overdueTasks");
            var stalledTasks = ReadNonNegativeInt(root, "stalledTasks");
            var atRiskTasks = ReadNonNegativeInt(root, "atRiskTasks");
            var overloadedMembers = ReadNonNegativeInt(root, "overloadedMembers");

            var denominator = Math.Max(openTasks, 1f);
            var overdueRatio = Math.Clamp(overdueTasks / denominator, 0f, 1f);
            var stalledRatio = Math.Clamp(stalledTasks / denominator, 0f, 1f);
            var atRiskRatio = Math.Clamp(atRiskTasks / denominator, 0f, 1f);

            var signalCount = 0;
            var totalSignalWeight = 0;
            var maxSignalWeight = 0;
            var criticalCount = 0;
            var highCount = 0;
            var mediumCount = 0;

            if (TryGetPropertyIgnoreCase(root, "signals", out var signalsElement)
                && signalsElement.ValueKind == JsonValueKind.Array)
            {
                foreach (var signal in signalsElement.EnumerateArray())
                {
                    if (signal.ValueKind != JsonValueKind.Object)
                    {
                        continue;
                    }

                    signalCount++;

                    var weight = ReadNonNegativeInt(signal, "weight");
                    totalSignalWeight += weight;
                    if (weight > maxSignalWeight)
                    {
                        maxSignalWeight = weight;
                    }

                    if (TryGetPropertyIgnoreCase(signal, "detectedSeverity", out var sevElement)
                        && sevElement.ValueKind == JsonValueKind.String)
                    {
                        var severity = sevElement.GetString();
                        if (string.Equals(severity, "Critical", StringComparison.OrdinalIgnoreCase))
                        {
                            criticalCount++;
                        }
                        else if (string.Equals(severity, "High", StringComparison.OrdinalIgnoreCase))
                        {
                            highCount++;
                        }
                        else if (string.Equals(severity, "Medium", StringComparison.OrdinalIgnoreCase))
                        {
                            mediumCount++;
                        }
                    }
                }
            }

            features[0] = boardCount;
            features[1] = openTasks;
            features[2] = overdueTasks;
            features[3] = stalledTasks;
            features[4] = atRiskTasks;
            features[5] = overloadedMembers;
            features[6] = overdueRatio;
            features[7] = stalledRatio;
            features[8] = atRiskRatio;
            features[9] = signalCount;
            features[10] = totalSignalWeight;
            features[11] = maxSignalWeight;
            features[12] = criticalCount;
            features[13] = highCount;
            features[14] = mediumCount;

            return true;
        }
        catch (JsonException)
        {
            return false;
        }
    }

    private static int ReadNonNegativeInt(JsonElement element, string propertyName)
    {
        if (!TryGetPropertyIgnoreCase(element, propertyName, out var prop))
        {
            return 0;
        }

        if (prop.ValueKind == JsonValueKind.Number && prop.TryGetInt32(out var intVal))
        {
            return Math.Max(0, intVal);
        }

        return 0;
    }

    private static bool TryGetPropertyIgnoreCase(
        JsonElement element,
        string propertyName,
        out JsonElement value)
    {
        if (element.TryGetProperty(propertyName, out value))
        {
            return true;
        }

        foreach (var prop in element.EnumerateObject())
        {
            if (string.Equals(prop.Name, propertyName, StringComparison.OrdinalIgnoreCase))
            {
                value = prop.Value;
                return true;
            }
        }

        value = default;
        return false;
    }
}
