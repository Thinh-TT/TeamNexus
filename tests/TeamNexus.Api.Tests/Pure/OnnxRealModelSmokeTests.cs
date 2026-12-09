using System.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Modules.Ai.Services.Jev.Local;
using TeamNexus.Modules.Board.Services;

namespace TeamNexus.Api.Tests.Pure;

/// <summary>
/// Real ONNX end-to-end verification tests for Giai đoạn 15.6.
/// When trained artifacts exist under <c>ml-models/</c> at the repo root (local dev / post-Colab),
/// this suite loads BOTH real ONNX models in-process via <see cref="OnnxLocalStudentInferenceEngine"/>,
/// asserts <see cref="JevDecisionValidator.IsUsable"/> across all typed outputs, and checks CPU latency.
/// On clean CI checkouts where large `.onnx` binaries are git-ignored, the test verifies graceful no-op.
/// </summary>
public sealed class OnnxRealModelSmokeTests
{
    private static string? FindRepoMlModelsDir()
    {
        var cursor = new DirectoryInfo(AppContext.BaseDirectory);
        while (cursor is not null)
        {
            var candidate = Path.Combine(cursor.FullName, "ml-models");
            if (File.Exists(Path.Combine(candidate, "triage", "triage-student.onnx"))
                && File.Exists(Path.Combine(candidate, "observer", "observer-risk-student.onnx")))
            {
                return candidate;
            }

            cursor = cursor.Parent;
        }

        return null;
    }

    [Fact]
    public async Task RealOnnxModels_LoadAndProduceValidatorCompliantDecisions_WhenArtifactsExist()
    {
        var modelsDir = FindRepoMlModelsDir();
        if (modelsDir is null)
        {
            // Clean CI environment without large .onnx binaries: skip real-artifact assertions cleanly.
            return;
        }

        using var engine = new OnnxLocalStudentInferenceEngine(
            Options.Create(new JevOptions
            {
                LocalModelsDir = modelsDir,
                AllowPrototypeHeuristicModel = false,
                EnableLocalTriage = true,
                EnableLocalObserver = true,
            }),
            NullLogger<OnnxLocalStudentInferenceEngine>.Instance);

        Assert.True(engine.IsTriageAvailable, "Expected real triage-student.onnx + tokenizer to load cleanly.");
        Assert.True(engine.IsObserverAvailable, "Expected real observer-risk-student.onnx to load cleanly.");
        Assert.StartsWith("local-onnx-triage-", engine.TriageModelName, StringComparison.Ordinal);
        Assert.StartsWith("local-onnx-observer-", engine.ObserverModelName, StringComparison.Ordinal);

        var localProvider = new LocalStudentDecisionProvider(
            engine,
            NullLogger<LocalStudentDecisionProvider>.Instance);

        var defaultDomains = TaxonomyDefaults.Domains.Select(d => new TaxonomyEntry(d.Key, d.Label)).ToList();
        var defaultWorkTypes = TaxonomyDefaults.WorkTypes.Select(w => new TaxonomyEntry(w.Key, w.Label)).ToList();

        var triageRequest = new JevDecisionRequest(
            [
                new("domain", JevQuestionType.Choice, "Domain",
                    ChoiceCriteria: defaultDomains.ToDictionary(d => d.Key, d => d.Label)),
                new("workType", JevQuestionType.Choice, "WorkType",
                    ChoiceCriteria: defaultWorkTypes.ToDictionary(w => w.Key, w => w.Label)),
                new("priority", JevQuestionType.Score, "Priority",
                    ScoreCriteria: [.. JevDecisionService.PriorityLevels]),
                new("needsSecurityReview", JevQuestionType.Noul, "Security"),
            ],
            """{"title":"Fix lỗi SQL deadlock khi chạy EF Core migration trên PostgreSQL","description":"Truy vấn index bị timeout gây 500 trên production."}""");

        Assert.True(localProvider.CanHandle(triageRequest));

        var sw = Stopwatch.StartNew();
        var triageResponse = await localProvider.DecideAsync(triageRequest);
        sw.Stop();

        Assert.StartsWith("local-onnx-triage-", triageResponse.Model, StringComparison.Ordinal);
        Assert.Equal(0d, triageResponse.Usage.CostUsd);
        Assert.True(sw.ElapsedMilliseconds < 2_000, $"Expected CPU ONNX triage < 2000ms, got {sw.ElapsedMilliseconds}ms.");
        Assert.Equal("Database", triageResponse.Answers["domain"].Choice);
        Assert.Equal("Bug", triageResponse.Answers["workType"].Choice);

        foreach (var q in triageRequest.Questions)
        {
            Assert.True(
                JevDecisionValidator.IsUsable(triageResponse.Answers[q.Id], q),
                $"Real ONNX triage output failed JevDecisionValidator for '{q.Id}'.");
        }

        // Observer Risk real ONNX check (critical workspace vs healthy workspace).
        var criticalObserverReq = new JevDecisionRequest(
            [
                new("severity", JevQuestionType.Score, "Severity", ScoreCriteria: [.. ObserverSeverity.All]),
                new("immediateAlert", JevQuestionType.Noul, "Alert"),
                new("dominoRisk", JevQuestionType.Noul, "Domino"),
            ],
            """{"workspace":"Payments","boardCount":3,"openTasks":12,"overdueTasks":8,"stalledTasks":5,"atRiskTasks":4,"overloadedMembers":3,"signals":[{"type":"OverdueTask","detectedSeverity":"Critical","weight":40},{"type":"Overload","detectedSeverity":"Critical","weight":30}]}""");

        var healthyObserverReq = new JevDecisionRequest(
            criticalObserverReq.Questions,
            """{"workspace":"Healthy","boardCount":2,"openTasks":25,"overdueTasks":0,"stalledTasks":0,"atRiskTasks":0,"overloadedMembers":0,"signals":[{"type":"StalledTask","detectedSeverity":"Low","weight":2}]}""");

        var criticalResp = await localProvider.DecideAsync(criticalObserverReq);
        var healthyResp = await localProvider.DecideAsync(healthyObserverReq);

        Assert.StartsWith("local-onnx-observer-", criticalResp.Model, StringComparison.Ordinal);
        Assert.Equal(0d, criticalResp.Usage.CostUsd);
        foreach (var q in criticalObserverReq.Questions)
        {
            Assert.True(JevDecisionValidator.IsUsable(criticalResp.Answers[q.Id], q));
            Assert.True(JevDecisionValidator.IsUsable(healthyResp.Answers[q.Id], q));
        }

        // Critical state must score strictly higher severity than healthy state.
        Assert.True(criticalResp.Answers["severity"].Score > healthyResp.Answers["severity"].Score);
        Assert.True(criticalResp.Answers["immediateAlert"].Noul > 0.5);
        Assert.True(healthyResp.Answers["immediateAlert"].Noul < 0.5);
    }

    [Fact]
    public void RealOnnxModels_ResolveDefaultRelativeLocalModelsDir_WhenRunningFromBinDirectory()
    {
        if (FindRepoMlModelsDir() is null)
        {
            // Clean CI environment without large .onnx binaries.
            return;
        }

        // Exact default configuration used by TeamNexus.Api when running locally with Jev__ProviderMode=LocalOnly.
        using var engine = new OnnxLocalStudentInferenceEngine(
            Options.Create(new JevOptions
            {
                LocalModelsDir = "ml-models",
                AllowPrototypeHeuristicModel = false,
                EnableLocalTriage = true,
                EnableLocalObserver = true,
            }),
            NullLogger<OnnxLocalStudentInferenceEngine>.Instance);

        Assert.True(engine.IsTriageAvailable, "Expected default relative 'ml-models' to resolve triage-student.onnx from repo root.");
        Assert.True(engine.IsObserverAvailable, "Expected default relative 'ml-models' to resolve observer-risk-student.onnx from repo root.");
        Assert.StartsWith("local-onnx-triage-", engine.TriageModelName, StringComparison.Ordinal);
        Assert.StartsWith("local-onnx-observer-", engine.ObserverModelName, StringComparison.Ordinal);
    }
}
