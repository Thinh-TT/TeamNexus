using Microsoft.ML.Tokenizers;
using TeamNexus.Modules.Ai.Services.Jev.Local;

namespace TeamNexus.Api.Tests.Pure;

/// <summary>
/// Pure unit tests for Giai đoạn 15.6 mathematical primitives: Temperature Scaling calibration,
/// expected ordinal score projection, and 15-feature deterministic extraction for Observer Risk.
/// </summary>
public sealed class LocalCalibrationAndFeatureTests
{
    [Fact]
    public void SoftmaxWithTemperature_SumsToOne_AndPreservesArgMax()
    {
        float[] logits = [0.2f, 2.5f, -0.4f, 0.8f];

        var pDefault = LocalModelCalibration.SoftmaxWithTemperature(logits, temperature: 1.0);
        var pHot = LocalModelCalibration.SoftmaxWithTemperature(logits, temperature: 2.0);
        var pCold = LocalModelCalibration.SoftmaxWithTemperature(logits, temperature: 0.5);

        Assert.Equal(4, pDefault.Length);
        Assert.InRange(pDefault.Sum(), 0.99999, 1.00001);
        Assert.InRange(pHot.Sum(), 0.99999, 1.00001);
        Assert.InRange(pCold.Sum(), 0.99999, 1.00001);

        // Temperature scaling must never change the winning class — only calibrate confidence.
        Assert.Equal(1, LocalModelCalibration.ArgMax(pDefault).BestIndex);
        Assert.Equal(1, LocalModelCalibration.ArgMax(pHot).BestIndex);
        Assert.Equal(1, LocalModelCalibration.ArgMax(pCold).BestIndex);

        // Higher temperature softens overconfident peaks; lower temperature sharpens them.
        Assert.True(pHot[1] < pDefault[1]);
        Assert.True(pCold[1] > pDefault[1]);
    }

    [Fact]
    public void SoftmaxWithTemperature_HandlesExtremeLogitsAndNonFiniteTemperatureSafely()
    {
        float[] extreme = [1000f, 999f, -1000f];

        var probs = LocalModelCalibration.SoftmaxWithTemperature(extreme, temperature: double.NaN);

        Assert.All(probs, p => Assert.True(double.IsFinite(p) && p is >= 0d and <= 1d));
        Assert.InRange(probs.Sum(), 0.99999, 1.00001);
        Assert.Equal(0, LocalModelCalibration.ArgMax(probs).BestIndex);
    }

    [Fact]
    public void SigmoidWithTemperature_MatchesBoundaryAndCalibratesMonotonically()
    {
        Assert.Equal(0.5, LocalModelCalibration.SigmoidWithTemperature(0f, 1.0));
        Assert.Equal(0.5, LocalModelCalibration.SigmoidWithTemperature(float.NaN, 1.0));

        var pNormal = LocalModelCalibration.SigmoidWithTemperature(2.0f, 1.0);
        var pSoftened = LocalModelCalibration.SigmoidWithTemperature(2.0f, 2.0);

        Assert.True(pNormal > 0.85);
        Assert.True(pSoftened > 0.5 && pSoftened < pNormal);
    }

    [Fact]
    public void ComputeExpectedScore_ReturnsProbabilityWeightedOrdinalPosition()
    {
        double[] probs = [0.0, 0.1, 0.7, 0.2]; // 0*0 + 1*0.1 + 2*0.7 + 3*0.2 = 2.1

        var score = LocalModelCalibration.ComputeExpectedScore(probs);

        Assert.Equal(2.1, score, precision: 5);
    }

    [Fact]
    public void ObserverFeatureExtractor_ExtractsAll15FeaturesDeterministically()
    {
        var stateJson = """
        {
          "workspace": "Core Platform",
          "boardCount": 3,
          "openTasks": 20,
          "overdueTasks": 4,
          "stalledTasks": 2,
          "atRiskTasks": 5,
          "overloadedMembers": 1,
          "signals": [
            { "type": "OverdueTask", "detectedSeverity": "Critical", "weight": 40, "summary": "x", "taskCount": 4, "userCount": 2 },
            { "type": "AtRiskDeadline", "detectedSeverity": "High", "weight": 20, "summary": "y", "taskCount": 5, "userCount": 2 },
            { "type": "StalledTask", "detectedSeverity": "Medium", "weight": 10, "summary": "z", "taskCount": 2, "userCount": 1 }
          ]
        }
        """;

        var ok = ObserverFeatureExtractor.TryExtract(stateJson, out var f);

        Assert.True(ok);
        Assert.Equal(ObserverFeatureExtractor.FeatureCount, f.Length);
        Assert.Equal(3f, f[0]);    // boardCount
        Assert.Equal(20f, f[1]);   // openTasks
        Assert.Equal(4f, f[2]);    // overdueTasks
        Assert.Equal(2f, f[3]);    // stalledTasks
        Assert.Equal(5f, f[4]);    // atRiskTasks
        Assert.Equal(1f, f[5]);    // overloadedMembers
        Assert.Equal(0.2f, f[6], precision: 4);  // overdueRatio = 4/20
        Assert.Equal(0.1f, f[7], precision: 4);  // stalledRatio = 2/20
        Assert.Equal(0.25f, f[8], precision: 4); // atRiskRatio = 5/20
        Assert.Equal(3f, f[9]);    // signalCount
        Assert.Equal(70f, f[10]);  // totalSignalWeight
        Assert.Equal(40f, f[11]);  // maxSignalWeight
        Assert.Equal(1f, f[12]);   // criticalCount
        Assert.Equal(1f, f[13]);   // highCount
        Assert.Equal(1f, f[14]);   // mediumCount
    }

    [Fact]
    public void ObserverFeatureExtractor_HandlesZeroOpenTasksAndMalformedJsonSafely()
    {
        Assert.False(ObserverFeatureExtractor.TryExtract("{not json", out _));
        Assert.False(ObserverFeatureExtractor.TryExtract("[]", out _));

        var ok = ObserverFeatureExtractor.TryExtract("""{"openTasks": 0, "overdueTasks": 0}""", out var f);
        Assert.True(ok);
        Assert.All(f, v => Assert.True(float.IsFinite(v) && v >= 0f));
    }

    [Theory]
    [InlineData(null, JevProviderModes.Cloud)]
    [InlineData("", JevProviderModes.Cloud)]
    [InlineData("unknown", JevProviderModes.Cloud)]
    [InlineData("localonly", JevProviderModes.LocalOnly)]
    [InlineData("CASCADE", JevProviderModes.Cascade)]
    public void ProviderModeNormalize_HandlesCaseAndInvalidValuesSafely(string? raw, string expected)
    {
        Assert.Equal(expected, JevProviderModes.Normalize(raw));
    }

    [Fact]
    public void FormatTriageInput_RespectsV1DefaultsAndV2PrefixNewlineContract()
    {
        var v1 = new LocalModelCalibrationConfig();
        Assert.Equal("Fix SQL deadlock — Query timeout", v1.FormatTriageInput("  Fix SQL deadlock ", " Query timeout "));
        Assert.Equal("Fix SQL deadlock", v1.FormatTriageInput("Fix SQL deadlock", null));

        var v2 = new LocalModelCalibrationConfig
        {
            InputPrefix = "query: ",
            InputSeparator = "\n",
            AddBosEosTokens = true,
        };
        Assert.Equal("query: Fix SQL deadlock\nQuery timeout", v2.FormatTriageInput("Fix SQL deadlock", "Query timeout"));
        Assert.Equal("query: Fix SQL deadlock", v2.FormatTriageInput("Fix SQL deadlock", "   "));
    }

    [Fact]
    public void BuildTokenSequence_WrapsBosEosCleanlyWithoutDuplicationAndRespectsMaxLength()
    {
        // Raw tokens without BOS/EOS → wrapped as [0, ..., 2]
        var wrapped = OnnxLocalStudentInferenceEngine.BuildTokenSequence([41, 52, 63], maxLength: 10, addBosEos: true);
        Assert.Equal([0L, 41L, 52L, 63L, 2L], wrapped);

        // Already wrapped tokens → no duplicate BOS/EOS
        var dedup = OnnxLocalStudentInferenceEngine.BuildTokenSequence([0, 41, 52, 2], maxLength: 10, addBosEos: true);
        Assert.Equal([0L, 41L, 52L, 2L], dedup);

        // Truncated to maxLength while preserving trailing EOS
        var truncated = OnnxLocalStudentInferenceEngine.BuildTokenSequence([11, 22, 33, 44, 55], maxLength: 5, addBosEos: true);
        Assert.Equal([0L, 11L, 22L, 33L, 2L], truncated);

        // Legacy v1 mode (addBosEos = false) leaves raw ids untouched
        var legacy = OnnxLocalStudentInferenceEngine.BuildTokenSequence([41, 52, 63], maxLength: 2, addBosEos: false);
        Assert.Equal([41L, 52L], legacy);
    }

    [Fact]
    public void SentencePieceTokenizer_WithBosEosWrapper_ProducesValidXlmRSequence_WhenArtifactExists()
    {
        var cursor = new DirectoryInfo(AppContext.BaseDirectory);
        string? tokenizerPath = null;
        while (cursor is not null)
        {
            var candidate = Path.Combine(cursor.FullName, "ml-models", "triage", "tokenizer.json");
            if (File.Exists(candidate))
            {
                tokenizerPath = candidate;
                break;
            }

            cursor = cursor.Parent;
        }

        if (tokenizerPath is null)
        {
            return;
        }

        using var stream = File.OpenRead(tokenizerPath);
        var tokenizer = SentencePieceTokenizer.CreateFromTokenizerJson(stream);

        var v2 = new LocalModelCalibrationConfig
        {
            InputPrefix = "query: ",
            InputSeparator = "\n",
            AddBosEosTokens = true,
            MaxSequenceLength = 128,
        };

        var formatted = v2.FormatTriageInput("Fix lỗi SQL deadlock", "Truy vấn PostgreSQL timeout trên production");
        var encoded = tokenizer.EncodeToIds(formatted, v2.EffectiveMaxSequenceLength, out _, out _);
        var sequence = OnnxLocalStudentInferenceEngine.BuildTokenSequence(
            encoded,
            v2.EffectiveMaxSequenceLength,
            v2.AddBosEosTokens,
            v2.BosTokenId,
            v2.EosTokenId);

        Assert.True(sequence.Length >= 5);
        Assert.Equal(0L, sequence[0]);   // <s>
        Assert.Equal(2L, sequence[^1]);  // </s>
        Assert.NotEqual(0L, sequence[1]);
        Assert.NotEqual(2L, sequence[^2]);
    }
}
