using System.Text.Json.Serialization;

namespace TeamNexus.Modules.Ai.Services.Jev.Local;

/// <summary>
/// Calibration metadata loaded from <c>calibration.json</c> alongside a distilled ONNX student model
/// (Giai đoạn 15.6). Separates post-hoc temperature scaling and label ordering from C# code so retraining
/// a model only swaps files on disk without recompiling the backend.
/// </summary>
public sealed class LocalModelCalibrationConfig
{
    public string ModelVersion { get; set; } = "local-onnx-v1";

    /// <summary>Tokenizer family for text models: <c>wordpiece</c> or <c>sentencepiece</c>.</summary>
    public string TokenizerType { get; set; } = "wordpiece";

    /// <summary>Relative filename of the tokenizer vocabulary inside the model directory.</summary>
    public string TokenizerFile { get; set; } = "vocab.txt";

    /// <summary>Maximum sequence length padded/truncated before ONNX inference.</summary>
    public int MaxSequenceLength { get; set; } = 128;

    /// <summary>
    /// Optional model-required prompt prefix (e.g. <c>"query: "</c> for <c>intfloat/multilingual-e5-small</c> v2).
    /// Defaults to empty so v1 artifacts remain backward-compatible.
    /// </summary>
    public string InputPrefix { get; set; } = string.Empty;

    /// <summary>
    /// Separator inserted between task title and description (v1 default: <c>" — "</c>; v2: <c>"\n"</c>).
    /// </summary>
    public string InputSeparator { get; set; } = " — ";

    /// <summary>
    /// When <c>true</c>, guarantees <see cref="BosTokenId"/> and <see cref="EosTokenId"/> wrap the encoded token
    /// sequence to match HuggingFace <c>AutoTokenizer</c> parity (XLM-R / multilingual-e5).
    /// </summary>
    public bool AddBosEosTokens { get; set; }

    /// <summary>Beginning-of-sequence token id (<c>&lt;s&gt;</c> = 0 for XLM-R / multilingual-e5).</summary>
    public int BosTokenId { get; set; }

    /// <summary>End-of-sequence token id (<c>&lt;/s&gt;</c> = 2 for XLM-R / multilingual-e5).</summary>
    public int EosTokenId { get; set; } = 2;

    public List<string> DomainLabels { get; set; } = [];

    public List<string> WorkTypeLabels { get; set; } = [];

    public List<string> PriorityLabels { get; set; } = [];

    public List<string> SeverityLabels { get; set; } = [];

    /// <summary>Per-head post-hoc temperature scaling parameters (<c>T &gt; 0</c>). Defaults to 1.0 when omitted.</summary>
    public Dictionary<string, double> Temperatures { get; set; } = new(StringComparer.OrdinalIgnoreCase);

    [JsonIgnore]
    public int EffectiveMaxSequenceLength => Math.Clamp(MaxSequenceLength, 16, 512);

    /// <summary>
    /// Formats task title and optional description using this artifact's exact training contract
    /// (<see cref="InputPrefix"/> + title + <see cref="InputSeparator"/> + description).
    /// </summary>
    public string FormatTriageInput(string title, string? description)
    {
        var cleanTitle = (title ?? string.Empty).Trim();
        var cleanDesc = string.IsNullOrWhiteSpace(description) ? string.Empty : description.Trim();
        var separator = string.IsNullOrEmpty(InputSeparator) ? "\n" : InputSeparator;

        var body = string.IsNullOrEmpty(cleanDesc)
            ? cleanTitle
            : string.IsNullOrEmpty(cleanTitle)
                ? cleanDesc
                : $"{cleanTitle}{separator}{cleanDesc}";

        return string.IsNullOrEmpty(InputPrefix) ? body : $"{InputPrefix}{body}";
    }

    /// <summary>Returns a safe, finite, strictly positive temperature for the given head.</summary>
    public double GetTemperature(string headName)
    {
        if (Temperatures.TryGetValue(headName, out var value)
            && double.IsFinite(value)
            && value > 0d)
        {
            return Math.Clamp(value, 0.05, 20.0);
        }

        return 1.0;
    }
}

/// <summary>
/// Pure post-hoc probability calibration and score-mapping math for local student models (Giai đoạn 15.6).
/// Every method is stateless and side-effect free so calibration behaviour is verifiable with exact unit tests.
/// </summary>
public static class LocalModelCalibration
{
    private const double MinTemperature = 0.05;
    private const double MaxTemperature = 20.0;

    /// <summary>
    /// Computes numerically stable softmax after dividing logits by <paramref name="temperature"/>
    /// (Guo et al., 2017 — Temperature Scaling).
    /// </summary>
    public static double[] SoftmaxWithTemperature(ReadOnlySpan<float> logits, double temperature = 1.0)
    {
        if (logits.Length == 0)
        {
            return [];
        }

        var safeTemp = double.IsFinite(temperature) && temperature > 0d
            ? Math.Clamp(temperature, MinTemperature, MaxTemperature)
            : 1.0;

        var scaled = new double[logits.Length];
        var max = double.NegativeInfinity;

        for (var i = 0; i < logits.Length; i++)
        {
            var raw = float.IsFinite(logits[i]) ? logits[i] : 0d;
            var value = raw / safeTemp;
            scaled[i] = value;

            if (value > max)
            {
                max = value;
            }
        }

        var sum = 0d;
        var probs = new double[logits.Length];

        for (var i = 0; i < scaled.Length; i++)
        {
            var exp = Math.Exp(scaled[i] - max);
            probs[i] = exp;
            sum += exp;
        }

        if (sum <= 0d || !double.IsFinite(sum))
        {
            var uniform = 1d / logits.Length;
            Array.Fill(probs, uniform);
            return probs;
        }

        for (var i = 0; i < probs.Length; i++)
        {
            probs[i] = Math.Round(probs[i] / sum, 6, MidpointRounding.AwayFromZero);
        }

        // Re-balance rounding residual onto the largest element so probabilities sum cleanly to 1.0.
        var maxIdx = 0;
        var roundedSum = 0d;
        for (var i = 0; i < probs.Length; i++)
        {
            roundedSum += probs[i];
            if (probs[i] > probs[maxIdx])
            {
                maxIdx = i;
            }
        }

        var diff = Math.Round(1d - roundedSum, 6, MidpointRounding.AwayFromZero);
        probs[maxIdx] = Math.Clamp(Math.Round(probs[maxIdx] + diff, 6, MidpointRounding.AwayFromZero), 0d, 1d);

        return probs;
    }

    /// <summary>Computes numerically stable binary sigmoid after temperature scaling.</summary>
    public static double SigmoidWithTemperature(float logit, double temperature = 1.0)
    {
        if (!float.IsFinite(logit))
        {
            return 0.5;
        }

        var safeTemp = double.IsFinite(temperature) && temperature > 0d
            ? Math.Clamp(temperature, MinTemperature, MaxTemperature)
            : 1.0;

        var z = logit / safeTemp;
        double prob;

        if (z >= 0d)
        {
            prob = 1d / (1d + Math.Exp(-z));
        }
        else
        {
            var expZ = Math.Exp(z);
            prob = expZ / (1d + expZ);
        }

        return Math.Clamp(Math.Round(prob, 6, MidpointRounding.AwayFromZero), 0d, 1d);
    }

    /// <summary>
    /// Converts a probability distribution over an ordered scale <c>0..(K-1)</c> into a continuous
    /// probability-weighted score expected by <see cref="JevQuestionType.Score"/>.
    /// </summary>
    public static double ComputeExpectedScore(ReadOnlySpan<double> probabilities)
    {
        if (probabilities.Length == 0)
        {
            return 0d;
        }

        var weighted = 0d;
        for (var i = 0; i < probabilities.Length; i++)
        {
            var p = double.IsFinite(probabilities[i]) ? Math.Clamp(probabilities[i], 0d, 1d) : 0d;
            weighted += i * p;
        }

        return Math.Clamp(Math.Round(weighted, 6, MidpointRounding.AwayFromZero), 0d, probabilities.Length - 1);
    }

    /// <summary>Returns the highest probability and its winning index for a distribution.</summary>
    public static (int BestIndex, double BestProbability) ArgMax(ReadOnlySpan<double> probabilities)
    {
        if (probabilities.Length == 0)
        {
            return (-1, 0d);
        }

        var bestIndex = 0;
        var bestProb = probabilities[0];

        for (var i = 1; i < probabilities.Length; i++)
        {
            if (probabilities[i] > bestProb)
            {
                bestProb = probabilities[i];
                bestIndex = i;
            }
        }

        return (bestIndex, Math.Clamp(bestProb, 0d, 1d));
    }
}
