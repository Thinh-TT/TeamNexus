using TeamNexus.Modules.Board.Services;

namespace TeamNexus.Modules.Ai.Services.Jev.Local;

/// <summary>
/// Explicit opt-in prototype student engine (<c>Jev:AllowPrototypeHeuristicModel = true</c>) used to
/// exercise the full <c>LocalOnly</c> and <c>Cascade</c> pipeline before real distilled ONNX weights are
/// trained and placed in <c>ml-models/</c> (Giai đoạn 15.6).
/// <para>
/// Academic transparency invariant: it ALWAYS identifies itself as <c>local-prototype-heuristic</c>
/// (<c>LocalPrototype</c>), never pretending to be a trained ONNX neural model. Unambiguous technical tasks
/// score above 0.86 (demonstrating local short-circuiting at $0), while ambiguous titles deliberately score
/// around 0.52–0.68 so the Cascade escalation path to Jev Cloud is clearly observable in demos and tests.
/// </para>
/// </summary>
public sealed class HeuristicPrototypeStudentEngine : ILocalStudentInferenceEngine
{
    public const string PrototypeTriageModel = "local-prototype-heuristic-triage";
    public const string PrototypeObserverModel = "local-prototype-heuristic-observer";

    private static readonly string[] DomainOrder = [.. TaxonomyDefaults.Domains.Select(d => d.Key)];
    private static readonly string[] WorkTypeOrder = [.. TaxonomyDefaults.WorkTypes.Select(w => w.Key)];

    private static readonly HashSet<string> DomainKeySet = new(DomainOrder, StringComparer.OrdinalIgnoreCase);
    private static readonly HashSet<string> WorkTypeKeySet = new(WorkTypeOrder, StringComparer.OrdinalIgnoreCase);

    private static readonly Dictionary<string, string[]> DomainKeywords = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Backend"] = ["api", "endpoint", "controller", "backend", "c#", "csharp", ".net", "dotnet", "jwt", "oauth", "webhook", "service", "signalr", "cors", "server", "middleware", "queue", "outbox"],
        ["Frontend"] = ["react", "frontend", "vite", "typescript", "tsx", "component", "antd", "modal", "drawer", "state", "zustand", "hook", "css", "button", "giao diện", "trình duyệt", "form", "bảng kanban"],
        ["DevOps"] = ["docker", "ci/cd", "github actions", "deploy", "render", "vercel", "nginx", "cloudflare", "pipeline", "container", "env", "kubernetes", "infra", "hạ tầng", "triển khai", "build"],
        ["Database"] = ["sql", "postgres", "postgresql", "migration", "ef core", "index", "query", "schema", "pgvector", "hnsw", "database", "csdl", "bảng", "deadlock", "vacuum", "backup"],
        ["Mobile"] = ["flutter", "dart", "ios", "android", "mobile", "apk", "ipa", "push notification", "di động", "app mobile", "màn hình điện thoại", "gesture"],
        ["UI/UX"] = ["figma", "wireframe", "ui/ux", "design", "typography", "color", "layout", "accessibility", "a11y", "responsive", "spacing", "icon", "thiết kế", "trải nghiệm người dùng", "dark mode"],
        ["QA/Testing"] = ["test", "xunit", "vitest", "e2e", "playwright", "regression", "qa", "kiểm thử", "coverage", "bug report", "load test", "benchmark", "verify", "fixture"],
    };

    private static readonly Dictionary<string, string[]> WorkTypeKeywords = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Bug"] = ["bug", "fix", "lỗi", "crash", "500", "404", "exception", "timeout", "broken", "không hoạt động", "sai", "sửa lỗi", "hỏng", "treo"],
        ["Security"] = ["security", "bảo mật", "xss", "csrf", "ssrf", "sql injection", "hmac", "encrypt", "mã hóa", "xác thực", "phân quyền", "rbac", "token", "secret", "password", "auth", "oauth", "cve"],
        ["Refactor"] = ["refactor", "tái cấu trúc", "clean up", "extract", "simplify", "tối ưu code", "dọn dẹp", "tách module"],
        ["TechDebt"] = ["tech debt", "nợ kỹ thuật", "upgrade", "nâng cấp", "deprecate", "legacy", "dependency", "migration version"],
        ["Documentation"] = ["doc", "docs", "readme", "tài liệu", "hướng dẫn", "swagger", "openapi", "diagram", "báo cáo", "spec"],
        ["Feature"] = ["feature", "tính năng", "thêm", "add", "build", "xây dựng", "implement", "hỗ trợ", "tích hợp", "mới", "create"],
    };

    private static readonly string[] UrgentKeywords = ["urgent", "khẩn", "critical", "production down", "sập", "ngay lập tức", "blocker", "p0", "hotfix", "mất dữ liệu", "lộ khóa", "security breach"];
    private static readonly string[] HighKeywords = ["high", "gấp", "timeout", "crash", "500", "bảo mật", "security", "payment", "thanh toán", "auth", "đăng nhập", "deadlock", "fail"];
    private static readonly string[] LowKeywords = ["typo", "chính tả", "readme", "docs", "tài liệu", "minor", "nhỏ", "cosmetic", "spacing", "màu sắc", "refactor nhỏ"];

    private static readonly string[] SecuritySignalKeywords =
    [
        "auth", "oauth", "jwt", "token", "cookie", "csrf", "xss", "ssrf", "hmac", "secret", "password",
        "mật khẩu", "xác thực", "phân quyền", "rbac", "bảo mật", "security", "encrypt", "mã hóa",
        "payment", "thanh toán", "upload", "file", "webhook", "pii", "email", "dataprotection",
    ];

    public bool IsTriageAvailable => true;

    public bool IsObserverAvailable => true;

    public IReadOnlySet<string> SupportedDomainKeys => DomainKeySet;

    public IReadOnlySet<string> SupportedWorkTypeKeys => WorkTypeKeySet;

    public string TriageModelName => PrototypeTriageModel;

    public string ObserverModelName => PrototypeObserverModel;

    public LocalTriagePrediction? PredictTriage(string title, string? description)
    {
        var text = $"{title} {description}".Trim().ToLowerInvariant();
        if (text.Length == 0)
        {
            return null;
        }

        var domainLogits = ScoreKeywordHeads(text, DomainOrder, DomainKeywords);
        var workTypeLogits = ScoreKeywordHeads(text, WorkTypeOrder, WorkTypeKeywords);
        var priorityLogits = ScorePriorityLogits(text);
        var securityLogit = ScoreSecurityLogit(text);

        var domainProbs = LocalModelCalibration.SoftmaxWithTemperature(domainLogits, temperature: 1.0);
        var workTypeProbs = LocalModelCalibration.SoftmaxWithTemperature(workTypeLogits, temperature: 1.0);
        var priorityProbs = LocalModelCalibration.SoftmaxWithTemperature(priorityLogits, temperature: 1.0);
        var securityProb = LocalModelCalibration.SigmoidWithTemperature(securityLogit, temperature: 1.0);

        return new LocalTriagePrediction(
            ToDistribution(DomainOrder, domainProbs),
            ToDistribution(WorkTypeOrder, workTypeProbs),
            priorityProbs,
            securityProb,
            PrototypeTriageModel,
            JevDecisionSources.LocalPrototypeProviderTag);
    }

    public LocalObserverPrediction? PredictObserver(ReadOnlySpan<float> features)
    {
        if (features.Length < ObserverFeatureExtractor.FeatureCount)
        {
            return null;
        }

        var overdueTasks = features[2];
        var atRiskTasks = features[4];
        var overloadedMembers = features[5];
        var overdueRatio = features[6];
        var totalWeight = features[10];
        var criticalSignals = features[12];
        var highSignals = features[13];

        // Composite severity index aligned with ObserverSignalDetector weights.
        var riskScore = criticalSignals * 4.0f
                        + highSignals * 2.0f
                        + overdueTasks * 1.1f
                        + atRiskTasks * 0.7f
                        + overloadedMembers * 1.4f
                        + overdueRatio * 4.0f
                        + totalWeight * 0.08f;

        // Sharp peak for clearly low or clearly critical states; flatter distribution in the grey zone
        // so Cascade escalates borderline workspace states to Jev Cloud.
        float[] severityLogits = riskScore switch
        {
            >= 9.0f => [-2.5f, -1.5f, 0.4f, 3.6f],
            >= 4.5f => [-1.8f, -0.2f, 2.5f, 0.3f],
            >= 1.5f => [0.2f, 1.3f, 0.5f, -1.5f],
            _ => [3.2f, 0.2f, -1.8f, -3.0f],
        };

        var severityProbs = LocalModelCalibration.SoftmaxWithTemperature(severityLogits, temperature: 1.0);
        var immediateAlertProb = LocalModelCalibration.SigmoidWithTemperature((riskScore - 5.5f) * 0.8f);
        var dominoRiskProb = LocalModelCalibration.SigmoidWithTemperature(
            (overdueRatio * 6.0f + overloadedMembers * 1.2f + criticalSignals * 1.8f) - 3.2f);

        return new LocalObserverPrediction(
            severityProbs,
            immediateAlertProb,
            dominoRiskProb,
            PrototypeObserverModel,
            JevDecisionSources.LocalPrototypeProviderTag);
    }

    private static float[] ScoreKeywordHeads(
        string normalizedText,
        string[] labels,
        Dictionary<string, string[]> keywordMap)
    {
        var logits = new float[labels.Length];
        var totalHits = 0;

        for (var i = 0; i < labels.Length; i++)
        {
            var hits = 0;
            if (keywordMap.TryGetValue(labels[i], out var keywords))
            {
                foreach (var kw in keywords)
                {
                    if (normalizedText.Contains(kw, StringComparison.Ordinal))
                    {
                        hits++;
                    }
                }
            }

            totalHits += hits;
            logits[i] = hits > 0 ? 1.8f + Math.Min(hits, 4) * 1.15f : 0f;
        }

        // No clear domain signal ⇒ keep logits near zero so confidence stays low (~0.14–0.30) and
        // Cascade escalates to Jev Cloud rather than guessing blindly.
        if (totalHits == 0)
        {
            Array.Fill(logits, 0.1f);
        }

        return logits;
    }

    private static float[] ScorePriorityLogits(string normalizedText)
    {
        var urgentHits = CountHits(normalizedText, UrgentKeywords);
        var highHits = CountHits(normalizedText, HighKeywords);
        var lowHits = CountHits(normalizedText, LowKeywords);

        if (urgentHits > 0)
        {
            return [-2.0f, -0.8f, 0.6f, 3.2f + Math.Min(urgentHits, 3) * 0.5f];
        }

        if (highHits > 0)
        {
            return [-1.5f, 0.4f, 2.8f + Math.Min(highHits, 3) * 0.4f, -0.3f];
        }

        if (lowHits > 0)
        {
            return [2.8f + Math.Min(lowHits, 3) * 0.4f, 0.5f, -1.4f, -2.5f];
        }

        return [-0.2f, 1.4f, 0.1f, -1.6f];
    }

    private static float ScoreSecurityLogit(string normalizedText)
    {
        var hits = CountHits(normalizedText, SecuritySignalKeywords);
        return hits > 0 ? 1.2f + Math.Min(hits, 4) * 0.85f : -2.2f;
    }

    private static int CountHits(string text, string[] keywords)
    {
        var hits = 0;
        foreach (var kw in keywords)
        {
            if (text.Contains(kw, StringComparison.Ordinal))
            {
                hits++;
            }
        }

        return hits;
    }

    private static Dictionary<string, double> ToDistribution(string[] labels, double[] probs)
    {
        var result = new Dictionary<string, double>(labels.Length, StringComparer.Ordinal);
        for (var i = 0; i < labels.Length && i < probs.Length; i++)
        {
            result[labels[i]] = probs[i];
        }

        return result;
    }
}
