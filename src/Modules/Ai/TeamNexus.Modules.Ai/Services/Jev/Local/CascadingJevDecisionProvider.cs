using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace TeamNexus.Modules.Ai.Services.Jev.Local;

/// <summary>
/// Cost-optimizing <see cref="IJevDecisionProvider"/> decorator implementing <b>Model Cascading</b>
/// (Giai đoạn 15.6):
/// <list type="number">
///   <item>
///     <b>Eligibility Gate:</b> Checks whether <see cref="LocalStudentDecisionProvider"/> supports the
///     requested decision family and taxonomy. Dynamic tasks (Smart Assignee, Recovery Plan, Acceptance
///     Validation) and workspaces with custom labels pass straight through to the remote Jev provider.
///   </item>
///   <item>
///     <b>Local Fast-Path ($0):</b> Runs the self-hosted student model on CPU. When calibrated confidence
///     meets or exceeds <see cref="JevEffectiveOptions.CascadeConfidenceThreshold"/> (default <c>0.85</c>),
///     returns immediately with zero cloud tokens spent (<c>Cascade:Local</c>).
///   </item>
///   <item>
///     <b>Cloud Escalation &amp; Safe Fallback:</b> Ambiguous or low-confidence cases escalate to Jev 1.13
///     (<c>Cascade:Cloud</c>). If the cloud provider fails and
///     <see cref="JevOptions.FallbackToLocalOnCloudError"/> is enabled, the pre-computed local verdict is
///     returned gracefully (<c>Cascade:LocalFallback</c>) instead of degrading the UX.
///   </item>
/// </list>
/// </summary>
public sealed class CascadingJevDecisionProvider : IJevDecisionProvider
{
    private readonly LocalStudentDecisionProvider _local;
    private readonly IJevDecisionProvider _cloud;
    private readonly JevOptions _options;
    private readonly ILogger<CascadingJevDecisionProvider> _logger;

    public CascadingJevDecisionProvider(
        LocalStudentDecisionProvider local,
        IJevDecisionProvider cloud,
        IOptions<JevOptions> options,
        ILogger<CascadingJevDecisionProvider> logger)
    {
        _local = local;
        _cloud = cloud;
        _options = options.Value;
        _logger = logger;
    }

    public async Task<JevDecisionResponse> DecideAsync(JevDecisionRequest request, CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        if (!_local.CanHandle(request))
        {
            _logger.LogDebug("Jev Cascade: yêu cầu không thuộc phạm vi Local Student → pass-through lên Jev Cloud.");
            return await _cloud.DecideAsync(request, ct);
        }

        JevDecisionResponse localResponse;
        try
        {
            localResponse = await _local.DecideAsync(request, ct);
        }
        catch (JevDecisionException ex)
        {
            _logger.LogWarning(ex, "Jev Cascade: suy luận Local Student gặp lỗi → chuyển tiếp sang Jev Cloud.");
            var escalated = await _cloud.DecideAsync(request, ct);
            return WithProviderTag(escalated, JevDecisionSources.CascadeCloudProviderTag);
        }

        var effective = _options.Effective;
        var localConfidence = ExtractRoutingConfidence(request, localResponse, effective.CascadeUseMultiHeadGate);
        var threshold = effective.CascadeConfidenceThreshold;

        if (localConfidence >= threshold)
        {
            _logger.LogInformation(
                "Jev Cascade: chốt tại Local Student (model={Model}, gate={Gate}, confidence={Confidence:0.00} >= {Threshold:0.00}) — tiết kiệm 1 lượt gọi Cloud ($0).",
                localResponse.Model,
                effective.CascadeUseMultiHeadGate ? "multi-head" : "single-head",
                localConfidence,
                threshold);

            return WithProviderTag(localResponse, JevDecisionSources.CascadeLocalProviderTag);
        }

        _logger.LogInformation(
            "Jev Cascade: độ tự tin Local ({Confidence:0.00}, gate={Gate}) < ngưỡng ({Threshold:0.00}) → escalate lên Jev Cloud.",
            localConfidence,
            effective.CascadeUseMultiHeadGate ? "multi-head" : "single-head",
            threshold);

        try
        {
            var cloudResponse = await _cloud.DecideAsync(request, ct);
            return WithProviderTag(cloudResponse, JevDecisionSources.CascadeCloudProviderTag);
        }
        catch (JevDecisionException ex) when (_options.FallbackToLocalOnCloudError)
        {
            _logger.LogWarning(
                ex,
                "Jev Cascade: Jev Cloud tạm không khả dụng sau khi escalate → sử dụng kết quả Local dự phòng (confidence={Confidence:0.00}).",
                localConfidence);

            return WithProviderTag(localResponse, JevDecisionSources.CascadeLocalFallbackProviderTag);
        }
    }

    private static double ExtractRoutingConfidence(
        JevDecisionRequest request,
        JevDecisionResponse response,
        bool useMultiHeadGate)
    {
        var primaryQuestionId = LocalStudentDecisionProvider.PrimaryRoutingQuestionId(request);
        if (primaryQuestionId is null)
        {
            return 0d;
        }

        var answers = JevDecisionValidator.NormalizeAnswers(response);
        var primaryConfidence = ReadConfidence(answers, primaryQuestionId);

        if (!useMultiHeadGate
            || !string.Equals(primaryQuestionId, JevDecisionService.DomainQuestion, StringComparison.OrdinalIgnoreCase))
        {
            return primaryConfidence;
        }

        var hasWorkTypeQuestion = request.Questions.Any(q =>
            string.Equals(q.Id, JevDecisionService.WorkTypeQuestion, StringComparison.OrdinalIgnoreCase));

        if (!hasWorkTypeQuestion)
        {
            return primaryConfidence;
        }

        var workTypeConfidence = ReadConfidence(answers, JevDecisionService.WorkTypeQuestion);
        return Math.Min(primaryConfidence, workTypeConfidence);
    }

    private static double ReadConfidence(IReadOnlyDictionary<string, JevAnswer> answers, string questionId)
    {
        if (!answers.TryGetValue(questionId, out var answer) || answer.Confidence is not { } confidence)
        {
            return 0d;
        }

        return double.IsFinite(confidence) ? Math.Clamp(confidence, 0d, 1d) : 0d;
    }

    private static JevDecisionResponse WithProviderTag(JevDecisionResponse response, string providerTag)
        => response with { Provider = providerTag };
}
