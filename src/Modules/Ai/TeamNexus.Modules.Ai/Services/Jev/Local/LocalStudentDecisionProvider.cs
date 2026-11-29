using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Logging;

namespace TeamNexus.Modules.Ai.Services.Jev.Local;

/// <summary>
/// Self-hosted <see cref="IJevDecisionProvider"/> backed by <see cref="ILocalStudentInferenceEngine"/>
/// (Giai đoạn 15.6). Serves closed-set Auto-Triage and tabular Observer Risk locally at $0 API cost,
/// producing typed <see cref="JevDecisionResponse"/> payloads that pass <see cref="JevDecisionValidator"/>.
/// </summary>
public sealed class LocalStudentDecisionProvider : IJevDecisionProvider
{
    private readonly ILocalStudentInferenceEngine _engine;
    private readonly ILogger<LocalStudentDecisionProvider> _logger;

    public LocalStudentDecisionProvider(
        ILocalStudentInferenceEngine engine,
        ILogger<LocalStudentDecisionProvider> logger)
    {
        _engine = engine;
        _logger = logger;
    }

    /// <summary>
    /// Eligibility Gate: true only when the request matches a task family the local student was trained for
    /// AND every offered label belongs to the student's known vocabulary (custom workspace taxonomies or
    /// dynamic tasks like Smart Assignee return <c>false</c> so Cascade passes them straight to Jev Cloud).
    /// </summary>
    public bool CanHandle(JevDecisionRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);

        return IsEligibleTriageRequest(request) || IsEligibleObserverRequest(request);
    }

    /// <summary>
    /// Identifies the primary routing question id for confidence comparison inside
    /// <see cref="CascadingJevDecisionProvider"/> (<c>domain</c> for Triage, <c>severity</c> for Observer).
    /// </summary>
    internal static string? PrimaryRoutingQuestionId(JevDecisionRequest request)
    {
        var ids = request.Questions.Select(q => q.Id).ToHashSet(StringComparer.OrdinalIgnoreCase);

        if (ids.Contains(JevDecisionService.DomainQuestion))
        {
            return JevDecisionService.DomainQuestion;
        }

        if (ids.Contains(JevDecisionService.SeverityQuestion))
        {
            return JevDecisionService.SeverityQuestion;
        }

        return null;
    }

    public Task<JevDecisionResponse> DecideAsync(JevDecisionRequest request, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);
        ct.ThrowIfCancellationRequested();

        if (IsEligibleTriageRequest(request))
        {
            return Task.FromResult(RunTriage(request));
        }

        if (IsEligibleObserverRequest(request))
        {
            return Task.FromResult(RunObserver(request));
        }

        throw new JevDecisionException(
            "LocalStudentDecisionProvider không hỗ trợ loại câu hỏi hoặc từ điển tuỳ chỉnh này.");
    }

    private bool IsEligibleTriageRequest(JevDecisionRequest request)
    {
        if (!_engine.IsTriageAvailable || request.Questions.Count != 4)
        {
            return false;
        }

        var byId = request.Questions.ToDictionary(q => q.Id, StringComparer.OrdinalIgnoreCase);

        if (!byId.TryGetValue(JevDecisionService.DomainQuestion, out var domainQ)
            || !byId.TryGetValue(JevDecisionService.WorkTypeQuestion, out var workTypeQ)
            || !byId.TryGetValue(JevDecisionService.PriorityQuestion, out var priorityQ)
            || !byId.TryGetValue(JevDecisionService.SecurityQuestion, out _))
        {
            return false;
        }

        var domainKeys = domainQ.ChoiceCriteria?.Keys.ToList() ?? [];
        var workTypeKeys = workTypeQ.ChoiceCriteria?.Keys.ToList() ?? [];
        var priorityLevels = priorityQ.ScoreCriteria ?? [];

        if (domainKeys.Count == 0 || workTypeKeys.Count == 0 || priorityLevels.Count != JevDecisionService.PriorityLevels.Count)
        {
            return false;
        }

        // Strict closed-set guard: if a workspace curated custom labels outside the distilled vocabulary,
        // decline so Cascade routes to Jev Cloud rather than ignoring the user's custom dictionary.
        var knownDomains = _engine.SupportedDomainKeys;
        var knownWorkTypes = _engine.SupportedWorkTypeKeys;

        return domainKeys.All(key => knownDomains.Contains(key))
               && workTypeKeys.All(key => knownWorkTypes.Contains(key));
    }

    private bool IsEligibleObserverRequest(JevDecisionRequest request)
    {
        if (!_engine.IsObserverAvailable || request.Questions.Count != 3)
        {
            return false;
        }

        var byId = request.Questions.ToDictionary(q => q.Id, StringComparer.OrdinalIgnoreCase);

        if (!byId.TryGetValue(JevDecisionService.SeverityQuestion, out var severityQ)
            || !byId.TryGetValue(JevDecisionService.ImmediateAlertQuestion, out _)
            || !byId.TryGetValue(JevDecisionService.DominoRiskQuestion, out _))
        {
            return false;
        }

        var levels = severityQ.ScoreCriteria ?? [];
        return levels.Count == ObserverSeverity.All.Count;
    }

    private JevDecisionResponse RunTriage(JevDecisionRequest request)
    {
        var (title, description) = ParseTaskState(request.StateJson);
        var prediction = _engine.PredictTriage(title, description)
            ?? throw new JevDecisionException("Local student engine không thể suy luận cho yêu cầu triage này.");

        var byId = request.Questions.ToDictionary(q => q.Id, StringComparer.OrdinalIgnoreCase);
        var domainCriteria = byId[JevDecisionService.DomainQuestion].ChoiceCriteria!;
        var workTypeCriteria = byId[JevDecisionService.WorkTypeQuestion].ChoiceCriteria!;
        var priorityLevels = byId[JevDecisionService.PriorityQuestion].ScoreCriteria!;

        var answers = new Dictionary<string, JevAnswer>(4, StringComparer.Ordinal)
        {
            [JevDecisionService.DomainQuestion] = BuildChoiceAnswer(prediction.DomainProbabilities, domainCriteria.Keys),
            [JevDecisionService.WorkTypeQuestion] = BuildChoiceAnswer(prediction.WorkTypeProbabilities, workTypeCriteria.Keys),
            [JevDecisionService.PriorityQuestion] = BuildScoreAnswer(prediction.PriorityProbabilities, priorityLevels),
            [JevDecisionService.SecurityQuestion] = BuildNoulAnswer(prediction.NeedsSecurityReviewProbability),
        };

        _logger.LogDebug(
            "LocalStudentDecisionProvider triage: model={Model}, domain={Domain} ({Confidence:0.00}).",
            prediction.ModelName,
            answers[JevDecisionService.DomainQuestion].Choice,
            answers[JevDecisionService.DomainQuestion].Confidence);

        return new JevDecisionResponse(
            answers,
            prediction.ModelName,
            prediction.ProviderTag,
            new JevUsage(InputTokens: 0, OutputTokens: 0, CostUsd: 0d));
    }

    private JevDecisionResponse RunObserver(JevDecisionRequest request)
    {
        if (!ObserverFeatureExtractor.TryExtract(request.StateJson, out var features))
        {
            throw new JevDecisionException("Không thể trích xuất 15 đặc trưng Observer từ state JSON.");
        }

        var prediction = _engine.PredictObserver(features)
            ?? throw new JevDecisionException("Local student engine không thể suy luận cho yêu cầu Observer này.");

        var byId = request.Questions.ToDictionary(q => q.Id, StringComparer.OrdinalIgnoreCase);
        var severityLevels = byId[JevDecisionService.SeverityQuestion].ScoreCriteria!;

        var answers = new Dictionary<string, JevAnswer>(3, StringComparer.Ordinal)
        {
            [JevDecisionService.SeverityQuestion] = BuildScoreAnswer(prediction.SeverityProbabilities, severityLevels),
            [JevDecisionService.ImmediateAlertQuestion] = BuildNoulAnswer(prediction.ImmediateAlertProbability),
            [JevDecisionService.DominoRiskQuestion] = BuildNoulAnswer(prediction.DominoRiskProbability),
        };

        _logger.LogDebug(
            "LocalStudentDecisionProvider observer: model={Model}, severityScore={Score:0.00} ({Confidence:0.00}).",
            prediction.ModelName,
            answers[JevDecisionService.SeverityQuestion].Score,
            answers[JevDecisionService.SeverityQuestion].Confidence);

        return new JevDecisionResponse(
            answers,
            prediction.ModelName,
            prediction.ProviderTag,
            new JevUsage(InputTokens: 0, OutputTokens: 0, CostUsd: 0d));
    }

    /// <summary>
    /// Restricts and renormalizes the model's distribution strictly to the caller's offered keys so
    /// <see cref="JevDecisionValidator"/> always receives a clean, unit-sum distribution with zero unknown labels.
    /// </summary>
    private static JevAnswer BuildChoiceAnswer(
        IReadOnlyDictionary<string, double> rawProbabilities,
        IEnumerable<string> offeredKeys)
    {
        var keys = offeredKeys.ToList();
        var filtered = new Dictionary<string, double>(keys.Count, StringComparer.Ordinal);
        var lookup = new Dictionary<string, double>(rawProbabilities, StringComparer.OrdinalIgnoreCase);

        var sum = 0d;
        foreach (var key in keys)
        {
            var value = lookup.TryGetValue(key, out var p) && double.IsFinite(p) ? Math.Max(0d, p) : 0d;
            filtered[key] = value;
            sum += value;
        }

        if (sum <= 0d)
        {
            var uniform = 1d / Math.Max(1, keys.Count);
            foreach (var key in keys)
            {
                filtered[key] = Math.Round(uniform, 6, MidpointRounding.AwayFromZero);
            }
        }
        else
        {
            foreach (var key in keys)
            {
                filtered[key] = Math.Round(filtered[key] / sum, 6, MidpointRounding.AwayFromZero);
            }
        }

        var bestKey = keys[0];
        var bestProb = -1d;
        var roundedSum = 0d;

        foreach (var key in keys)
        {
            var p = filtered[key];
            roundedSum += p;
            if (p > bestProb)
            {
                bestProb = p;
                bestKey = key;
            }
        }

        var residual = Math.Round(1d - roundedSum, 6, MidpointRounding.AwayFromZero);
        filtered[bestKey] = Math.Clamp(Math.Round(filtered[bestKey] + residual, 6, MidpointRounding.AwayFromZero), 0d, 1d);
        bestProb = filtered[bestKey];

        return new JevAnswer(
            JevQuestionType.Choice,
            Noul: null,
            Choice: bestKey,
            Score: null,
            Probabilities: filtered,
            Confidence: bestProb,
            Legend: new Dictionary<string, string>(StringComparer.Ordinal));
    }

    private static JevAnswer BuildScoreAnswer(
        IReadOnlyList<double> rawProbabilities,
        IReadOnlyList<string> levels)
    {
        var count = levels.Count;
        var probs = new double[count];
        var sum = 0d;

        for (var i = 0; i < count; i++)
        {
            var value = i < rawProbabilities.Count && double.IsFinite(rawProbabilities[i])
                ? Math.Max(0d, rawProbabilities[i])
                : 0d;
            probs[i] = value;
            sum += value;
        }

        if (sum <= 0d)
        {
            Array.Fill(probs, 1d / count);
        }
        else
        {
            for (var i = 0; i < count; i++)
            {
                probs[i] = Math.Round(probs[i] / sum, 6, MidpointRounding.AwayFromZero);
            }
        }

        var (bestIdx, _) = LocalModelCalibration.ArgMax(probs);
        var roundedSum = probs.Sum();
        probs[bestIdx] = Math.Clamp(Math.Round(probs[bestIdx] + (1d - roundedSum), 6, MidpointRounding.AwayFromZero), 0d, 1d);

        var probDict = new Dictionary<string, double>(count, StringComparer.Ordinal);
        var legend = new Dictionary<string, string>(count, StringComparer.Ordinal);

        for (var i = 0; i < count; i++)
        {
            var key = i.ToString(CultureInfo.InvariantCulture);
            probDict[key] = probs[i];
            legend[key] = levels[i];
        }

        var expectedScore = LocalModelCalibration.ComputeExpectedScore(probs);

        return new JevAnswer(
            JevQuestionType.Score,
            Noul: null,
            Choice: null,
            Score: expectedScore,
            Probabilities: probDict,
            Confidence: probs[bestIdx],
            Legend: legend);
    }

    private static JevAnswer BuildNoulAnswer(double probability)
    {
        var clamped = double.IsFinite(probability)
            ? Math.Clamp(Math.Round(probability, 6, MidpointRounding.AwayFromZero), 0d, 1d)
            : 0.5;

        return new JevAnswer(
            JevQuestionType.Noul,
            Noul: clamped,
            Choice: null,
            Score: null,
            Probabilities: new Dictionary<string, double>(StringComparer.Ordinal),
            Confidence: null,
            Legend: new Dictionary<string, string>(StringComparer.Ordinal));
    }

    private static (string Title, string? Description) ParseTaskState(string? stateJson)
    {
        if (string.IsNullOrWhiteSpace(stateJson))
        {
            return (string.Empty, null);
        }

        try
        {
            using var doc = JsonDocument.Parse(stateJson);
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return (stateJson, null);
            }

            var title = root.TryGetProperty("title", out var t) && t.ValueKind == JsonValueKind.String
                ? t.GetString() ?? string.Empty
                : string.Empty;
            var description = root.TryGetProperty("description", out var d) && d.ValueKind == JsonValueKind.String
                ? d.GetString()
                : null;

            return (title, description);
        }
        catch (JsonException)
        {
            return (stateJson, null);
        }
    }
}
