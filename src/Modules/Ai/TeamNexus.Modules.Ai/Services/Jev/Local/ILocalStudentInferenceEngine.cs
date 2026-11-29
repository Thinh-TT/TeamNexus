namespace TeamNexus.Modules.Ai.Services.Jev.Local;

/// <summary>
/// Calibrated probability outputs of the local Auto-Triage student model.
/// </summary>
public sealed record LocalTriagePrediction(
    IReadOnlyDictionary<string, double> DomainProbabilities,
    IReadOnlyDictionary<string, double> WorkTypeProbabilities,
    IReadOnlyList<double> PriorityProbabilities,
    double NeedsSecurityReviewProbability,
    string ModelName,
    string ProviderTag);

/// <summary>
/// Calibrated probability outputs of the local Observer Risk student model.
/// </summary>
public sealed record LocalObserverPrediction(
    IReadOnlyList<double> SeverityProbabilities,
    double ImmediateAlertProbability,
    double DominoRiskProbability,
    string ModelName,
    string ProviderTag);

/// <summary>
/// Abstraction over the in-process student inference runtime (ONNX Runtime in production or
/// deterministic prototype/test doubles in development and unit tests).
/// </summary>
public interface ILocalStudentInferenceEngine
{
    /// <summary>True when the local Auto-Triage model can score requests.</summary>
    bool IsTriageAvailable { get; }

    /// <summary>True when the local Observer Risk model can score requests.</summary>
    bool IsObserverAvailable { get; }

    /// <summary>Labels the triage student was trained on (used by the eligibility gate).</summary>
    IReadOnlySet<string> SupportedDomainKeys { get; }

    /// <summary>Work-type labels the triage student was trained on (used by the eligibility gate).</summary>
    IReadOnlySet<string> SupportedWorkTypeKeys { get; }

    /// <summary>Human-readable model identifier logged at startup.</summary>
    string TriageModelName { get; }

    /// <summary>Human-readable model identifier logged at startup.</summary>
    string ObserverModelName { get; }

    /// <summary>Runs one calibrated Auto-Triage inference on CPU, returning <c>null</c> if unavailable.</summary>
    LocalTriagePrediction? PredictTriage(string title, string? description);

    /// <summary>Runs one calibrated Observer Risk inference on CPU, returning <c>null</c> if unavailable.</summary>
    LocalObserverPrediction? PredictObserver(ReadOnlySpan<float> features);
}
