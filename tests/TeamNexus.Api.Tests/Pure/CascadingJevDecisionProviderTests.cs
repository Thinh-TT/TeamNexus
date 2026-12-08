using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Modules.Ai.Services.Jev.Local;
using TeamNexus.Modules.Board.Services;

namespace TeamNexus.Api.Tests.Pure;

/// <summary>
/// Pure unit tests verifying Giai đoạn 15.6 Model Cascading, Eligibility Gate, LocalOnly,
/// cloud-error fallback, validator compatibility, and fail-soft ONNX loading.
/// </summary>
public sealed class CascadingJevDecisionProviderTests
{
    private static readonly IReadOnlyList<TaxonomyEntry> DefaultDomains =
        TaxonomyDefaults.Domains.Select(d => new TaxonomyEntry(d.Key, d.Label)).ToList();

    private static readonly IReadOnlyList<TaxonomyEntry> DefaultWorkTypes =
        TaxonomyDefaults.WorkTypes.Select(w => new TaxonomyEntry(w.Key, w.Label)).ToList();

    [Fact]
    public async Task Cascade_WhenLocalConfidenceMeetsThreshold_ShortCircuitsAtZeroCloudCalls()
    {
        var cloud = new CountingCloudProvider();
        var cascade = BuildCascade(
            new HeuristicPrototypeStudentEngine(),
            cloud,
            new JevOptions { ProviderMode = JevProviderModes.Cascade, CascadeConfidenceThreshold = 0.85 });

        var service = BuildDecisionService(cascade);

        // Rich Database + Bug + Urgent task → prototype student is highly confident (>= 0.85).
        var result = await service.TriageTaskAsync(new TaskTriageContext(
            "Fix lỗi SQL migration bị deadlock và timeout trên PostgreSQL production",
            "Lỗi query index database gây 500 trên PostgreSQL khi chạy EF Core migration.",
            DefaultDomains,
            DefaultWorkTypes));

        Assert.Equal(0, cloud.CallCount);
        Assert.Equal(ConfidenceRouting.DirectAssign, result.RoutingAdvice);
        Assert.Equal("Database", result.SuggestedDomain);
        Assert.Equal("Bug", result.SuggestedWorkType);
        Assert.Equal(JevDecisionSources.CascadeLocal, result.DecisionSource);
        Assert.Equal(HeuristicPrototypeStudentEngine.PrototypeTriageModel, result.ProviderModel);
        Assert.NotNull(result.Usage);
        Assert.Equal(0d, result.Usage.CostUsd);
    }

    [Fact]
    public async Task Cascade_WhenLocalConfidenceBelowThreshold_EscalatesToCloudProvider()
    {
        var cloud = new CountingCloudProvider();
        var cascade = BuildCascade(
            new HeuristicPrototypeStudentEngine(),
            cloud,
            new JevOptions { ProviderMode = JevProviderModes.Cascade, CascadeConfidenceThreshold = 0.85 });

        var service = BuildDecisionService(cascade);

        // Deliberately vague task → local confidence stays low (< 0.85) ⇒ must escalate to Cloud.
        var result = await service.TriageTaskAsync(new TaskTriageContext(
            "Trao đổi thêm kế hoạch công việc tuần tới",
            "Họp nhanh với các nhóm liên quan.",
            DefaultDomains,
            DefaultWorkTypes));

        Assert.Equal(1, cloud.CallCount);
        Assert.Equal(JevDecisionSources.CascadeCloud, result.DecisionSource);
    }

    [Fact]
    public async Task Cascade_WhenCloudFailsDuringEscalation_FallsBackGracefullyToLocalVerdict()
    {
        var failingCloud = new CountingCloudProvider(throwOnCall: true);
        var cascade = BuildCascade(
            new HeuristicPrototypeStudentEngine(),
            failingCloud,
            new JevOptions
            {
                ProviderMode = JevProviderModes.Cascade,
                CascadeConfidenceThreshold = 0.95, // force escalation even on moderately confident task
                FallbackToLocalOnCloudError = true,
            });

        var service = BuildDecisionService(cascade);

        var result = await service.TriageTaskAsync(new TaskTriageContext(
            "Cập nhật tài liệu hướng dẫn API",
            "Bổ sung ví dụ cho endpoint mới.",
            DefaultDomains,
            DefaultWorkTypes));

        Assert.Equal(1, failingCloud.CallCount);
        Assert.Equal(JevDecisionSources.CascadeLocalFallback, result.DecisionSource);
        Assert.NotNull(result.Usage);
        Assert.Equal(0d, result.Usage.CostUsd);
    }

    [Fact]
    public async Task Cascade_PassesCustomWorkspaceTaxonomyStraightThroughToCloud()
    {
        var cloud = new CountingCloudProvider();
        var local = new LocalStudentDecisionProvider(
            new HeuristicPrototypeStudentEngine(),
            NullLogger<LocalStudentDecisionProvider>.Instance);

        var cascade = new CascadingJevDecisionProvider(
            local,
            cloud,
            Options.Create(new JevOptions { ProviderMode = JevProviderModes.Cascade }),
            NullLogger<CascadingJevDecisionProvider>.Instance);

        var service = BuildDecisionService(cascade);

        // Workspace curated a custom label not in TaxonomyDefaults ⇒ Eligibility Gate must pass-through.
        var result = await service.TriageTaskAsync(new TaskTriageContext(
            "Fix SQL PostgreSQL query",
            null,
            [new TaxonomyEntry("Blockchain", "Blockchain")],
            [new TaxonomyEntry("OnlyKind", "Loại duy nhất")]));

        Assert.Equal(1, cloud.CallCount);
        Assert.Equal("Blockchain", result.SuggestedDomain);
        Assert.Equal("OnlyKind", result.SuggestedWorkType);
    }

    [Fact]
    public async Task Cascade_PassesDynamicAssigneeDispatchStraightThroughToCloud()
    {
        var cloud = new CountingCloudProvider();
        var cascade = BuildCascade(
            new HeuristicPrototypeStudentEngine(),
            cloud,
            new JevOptions { ProviderMode = JevProviderModes.Cascade });

        var service = BuildDecisionService(cascade);
        var userId = Guid.NewGuid();

        var result = await service.RecommendAssigneeAsync(new AssigneeDispatchContext(
            "Optimize EF Core query",
            null,
            [new MemberWorkloadContext("cand-1", userId, "Dev A", "Backend Dev", ["csharp"], 1.0, 5, 1, 0, 1)]));

        Assert.Equal(1, cloud.CallCount);
        Assert.Equal(userId, result.RecommendedUserId);
    }

    [Fact]
    public async Task Cascade_HandlesObserverRiskLocallyAtZeroCloudCallsWhenClearlyCritical()
    {
        var cloud = new CountingCloudProvider();
        var cascade = BuildCascade(
            new HeuristicPrototypeStudentEngine(),
            cloud,
            new JevOptions { ProviderMode = JevProviderModes.Cascade, CascadeConfidenceThreshold = 0.85 });

        var service = BuildDecisionService(cascade);

        var result = await service.AssessObserverSignalsAsync(new ObserverRiskContext(
            "Payments Core",
            BoardCount: 2,
            OpenTaskCount: 10,
            OverdueTaskCount: 6,
            StalledTaskCount: 3,
            AtRiskTaskCount: 4,
            OverloadedMemberCount: 2,
            Signals:
            [
                new ObserverSignalContext("OverdueTask", ObserverSeverity.Critical, 40, "6 thẻ quá hạn", 6, 2),
                new ObserverSignalContext("Overload", ObserverSeverity.High, 20, "2 người quá tải", 6, 2),
            ]));

        Assert.Equal(0, cloud.CallCount);
        Assert.Equal(ObserverSeverity.Critical, result.EvaluatedSeverity);
        Assert.True(result.RequireImmediateAlert);
        Assert.Equal(JevDecisionSources.CascadeLocal, result.DecisionSource);
        Assert.Equal(0d, result.Usage?.CostUsd);
    }

    [Fact]
    public async Task LocalStudentDecisionProvider_OutputsPassJevDecisionValidatorForBothTriageAndObserver()
    {
        var local = new LocalStudentDecisionProvider(
            new HeuristicPrototypeStudentEngine(),
            NullLogger<LocalStudentDecisionProvider>.Instance);

        var triageRequest = new JevDecisionRequest(
            [
                new("domain", JevQuestionType.Choice, "Domain",
                    ChoiceCriteria: DefaultDomains.ToDictionary(d => d.Key, d => d.Label)),
                new("workType", JevQuestionType.Choice, "WorkType",
                    ChoiceCriteria: DefaultWorkTypes.ToDictionary(w => w.Key, w => w.Label)),
                new("priority", JevQuestionType.Score, "Priority",
                    ScoreCriteria: [.. JevDecisionService.PriorityLevels]),
                new("needsSecurityReview", JevQuestionType.Noul, "Security"),
            ],
            """{"title":"Thêm xác thực OAuth JWT và kiểm tra phân quyền RBAC","description":"Bảo vệ API backend"}""");

        Assert.True(local.CanHandle(triageRequest));
        var triageResponse = await local.DecideAsync(triageRequest);

        foreach (var q in triageRequest.Questions)
        {
            Assert.True(
                JevDecisionValidator.IsUsable(triageResponse.Answers[q.Id], q),
                $"Expected valid JevAnswer for question '{q.Id}'.");
        }
    }

    [Fact]
    public async Task Cascade_MultiHeadGate_EscalatesWhenDomainIsConfidentButWorkTypeIsUncertain()
    {
        var cloud = new CountingCloudProvider();
        var stubEngine = new FixedConfidenceTriageStubEngine(domainConf: 0.92, workTypeConf: 0.60);
        var cascade = BuildCascade(
            stubEngine,
            cloud,
            new JevOptions
            {
                ProviderMode = JevProviderModes.Cascade,
                CascadeConfidenceThreshold = 0.85,
                CascadeUseMultiHeadGate = true,
            });

        var service = BuildDecisionService(cascade);

        var result = await service.TriageTaskAsync(new TaskTriageContext(
            "Tối ưu endpoint thanh toán",
            "Xem lại luồng xử lý webhook.",
            DefaultDomains,
            DefaultWorkTypes));

        // Domain is 0.92 >= 0.85, but WorkType is 0.60 < 0.85 ⇒ Multi-Head Gate must escalate to Cloud.
        Assert.Equal(1, cloud.CallCount);
        Assert.Equal(JevDecisionSources.CascadeCloud, result.DecisionSource);
    }

    [Fact]
    public async Task Cascade_SingleHeadGate_ShortCircuitsWhenMultiHeadDisabled()
    {
        var cloud = new CountingCloudProvider();
        var stubEngine = new FixedConfidenceTriageStubEngine(domainConf: 0.92, workTypeConf: 0.60);
        var cascade = BuildCascade(
            stubEngine,
            cloud,
            new JevOptions
            {
                ProviderMode = JevProviderModes.Cascade,
                CascadeConfidenceThreshold = 0.85,
                CascadeUseMultiHeadGate = false,
            });

        var service = BuildDecisionService(cascade);

        var result = await service.TriageTaskAsync(new TaskTriageContext(
            "Tối ưu endpoint thanh toán",
            "Xem lại luồng xử lý webhook.",
            DefaultDomains,
            DefaultWorkTypes));

        // Legacy single-head gate only inspects Domain (0.92 >= 0.85) ⇒ short-circuits locally.
        Assert.Equal(0, cloud.CallCount);
        Assert.Equal(JevDecisionSources.CascadeLocal, result.DecisionSource);
        Assert.Equal("Backend", result.SuggestedDomain);
    }

    [Fact]
    public void OnnxEngine_WhenModelFilesMissing_FailsSoftWithoutThrowing()
    {
        var missingDir = Path.Combine(Path.GetTempPath(), "teamnexus-nonexistent-models-" + Guid.NewGuid().ToString("N"));
        using var engine = new OnnxLocalStudentInferenceEngine(
            Options.Create(new JevOptions
            {
                LocalModelsDir = missingDir,
                AllowPrototypeHeuristicModel = false,
            }),
            NullLogger<OnnxLocalStudentInferenceEngine>.Instance);

        Assert.False(engine.IsTriageAvailable);
        Assert.False(engine.IsObserverAvailable);
        Assert.Null(engine.PredictTriage("Fix SQL query", null));
        Assert.Null(engine.PredictObserver(new float[ObserverFeatureExtractor.FeatureCount]));
    }

    private static CascadingJevDecisionProvider BuildCascade(
        ILocalStudentInferenceEngine engine,
        IJevDecisionProvider cloud,
        JevOptions options)
    {
        var local = new LocalStudentDecisionProvider(engine, NullLogger<LocalStudentDecisionProvider>.Instance);
        return new CascadingJevDecisionProvider(
            local,
            cloud,
            Options.Create(options),
            NullLogger<CascadingJevDecisionProvider>.Instance);
    }

    private static JevDecisionService BuildDecisionService(IJevDecisionProvider provider)
        => new(
            provider,
            Options.Create(new JevOptions { Enabled = true }),
            TimeProvider.System,
            NullLogger<JevDecisionService>.Instance);

    private sealed class CountingCloudProvider : IJevDecisionProvider
    {
        private readonly FakeJevDecisionProvider _fake = new(NullLogger<FakeJevDecisionProvider>.Instance);
        private readonly bool _throwOnCall;

        public CountingCloudProvider(bool throwOnCall = false)
        {
            _throwOnCall = throwOnCall;
        }

        public int CallCount { get; private set; }

        public Task<JevDecisionResponse> DecideAsync(JevDecisionRequest request, CancellationToken ct = default)
        {
            CallCount++;

            if (_throwOnCall)
            {
                throw new JevDecisionException("Simulated cloud timeout / 502.");
            }

            return _fake.DecideAsync(request, ct);
        }
    }

    private sealed class FixedConfidenceTriageStubEngine : ILocalStudentInferenceEngine
    {
        private readonly double _domainConf;
        private readonly double _workTypeConf;

        public FixedConfidenceTriageStubEngine(double domainConf, double workTypeConf)
        {
            _domainConf = domainConf;
            _workTypeConf = workTypeConf;
        }

        public bool IsTriageAvailable => true;
        public bool IsObserverAvailable => false;
        public IReadOnlySet<string> SupportedDomainKeys { get; } =
            new HashSet<string>(TaxonomyDefaults.Domains.Select(d => d.Key), StringComparer.OrdinalIgnoreCase);
        public IReadOnlySet<string> SupportedWorkTypeKeys { get; } =
            new HashSet<string>(TaxonomyDefaults.WorkTypes.Select(w => w.Key), StringComparer.OrdinalIgnoreCase);
        public string TriageModelName => "stub-triage-v2";
        public string ObserverModelName => "unavailable";

        public LocalTriagePrediction? PredictTriage(string title, string? description)
        {
            var domains = TaxonomyDefaults.Domains.Select(d => d.Key).ToList();
            var workTypes = TaxonomyDefaults.WorkTypes.Select(w => w.Key).ToList();

            var domainProbs = BuildDist(domains, "Backend", _domainConf);
            var workTypeProbs = BuildDist(workTypes, "Refactor", _workTypeConf);

            return new LocalTriagePrediction(
                domainProbs,
                workTypeProbs,
                [0.05, 0.70, 0.20, 0.05],
                0.20,
                TriageModelName,
                "LocalOnnx");
        }

        public LocalObserverPrediction? PredictObserver(ReadOnlySpan<float> features) => null;

        private static Dictionary<string, double> BuildDist(List<string> keys, string winner, double winnerProb)
        {
            var rest = (1d - winnerProb) / Math.Max(1, keys.Count - 1);
            return keys.ToDictionary(k => k, k => string.Equals(k, winner, StringComparison.Ordinal) ? winnerProb : rest);
        }
    }
}
