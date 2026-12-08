using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using Microsoft.ML.OnnxRuntime;
using Microsoft.ML.OnnxRuntime.Tensors;
using Microsoft.ML.Tokenizers;
using TeamNexus.Modules.Board.Services;

namespace TeamNexus.Modules.Ai.Services.Jev.Local;

/// <summary>
/// In-process CPU ONNX inference engine for the two distilled TeamNexus System-1 student models
/// (Giai đoạn 15.6):
/// <list type="bullet">
///   <item><c>{LocalModelsDir}/triage/triage-student.onnx</c> — Multilingual Transformer multi-head classifier.</item>
///   <item><c>{LocalModelsDir}/observer/observer-risk-student.onnx</c> — Tabular LightGBM/MLP 15-feature classifier.</item>
/// </list>
/// <para>
/// Designed for low-RAM containers (Render 512 MB): sessions use single-threaded CPU execution with memory
/// patterns disabled, load lazily only when a local or cascade mode is enabled, and fail-soft with clear
/// diagnostic logs when artifacts have not been placed on disk yet. When <c>AllowPrototypeHeuristicModel</c>
/// is explicitly enabled and an ONNX file is absent, it delegates to <see cref="HeuristicPrototypeStudentEngine"/>
/// while stamping the honest <c>local-prototype-heuristic-*</c> identifier.
/// </para>
/// </summary>
public sealed class OnnxLocalStudentInferenceEngine : ILocalStudentInferenceEngine, IDisposable
{
    private const string TriageSubdirectory = "triage";
    private const string TriageOnnxFileName = "triage-student.onnx";
    private const string ObserverSubdirectory = "observer";
    private const string ObserverOnnxFileName = "observer-risk-student.onnx";
    private const string CalibrationFileName = "calibration.json";

    private static readonly JsonSerializerOptions CalibrationJsonOptions = new(JsonSerializerDefaults.Web);

    private readonly JevOptions _options;
    private readonly ILogger<OnnxLocalStudentInferenceEngine> _logger;
    private readonly HeuristicPrototypeStudentEngine? _prototypeFallback;

    private readonly object _triageInitLock = new();
    private readonly object _observerInitLock = new();

    private bool _triageInitialized;
    private InferenceSession? _triageSession;
    private Tokenizer? _triageTokenizer;
    private LocalModelCalibrationConfig? _triageCalibration;
    private HashSet<string> _supportedDomains = new(TaxonomyDefaults.Domains.Select(d => d.Key), StringComparer.OrdinalIgnoreCase);
    private HashSet<string> _supportedWorkTypes = new(TaxonomyDefaults.WorkTypes.Select(w => w.Key), StringComparer.OrdinalIgnoreCase);

    private bool _observerInitialized;
    private InferenceSession? _observerSession;
    private LocalModelCalibrationConfig? _observerCalibration;

    private bool _disposed;

    public OnnxLocalStudentInferenceEngine(
        IOptions<JevOptions> options,
        ILogger<OnnxLocalStudentInferenceEngine> logger)
    {
        ArgumentNullException.ThrowIfNull(options);
        ArgumentNullException.ThrowIfNull(logger);

        _options = options.Value;
        _logger = logger;

        if (_options.AllowPrototypeHeuristicModel)
        {
            _prototypeFallback = new HeuristicPrototypeStudentEngine();
        }
    }

    public bool IsTriageAvailable
    {
        get
        {
            if (!_options.EnableLocalTriage)
            {
                return false;
            }

            EnsureTriageInitialized();
            return (_triageSession is not null && _triageTokenizer is not null && _triageCalibration is not null)
                   || _prototypeFallback is not null;
        }
    }

    public bool IsObserverAvailable
    {
        get
        {
            if (!_options.EnableLocalObserver)
            {
                return false;
            }

            EnsureObserverInitialized();
            return (_observerSession is not null && _observerCalibration is not null)
                   || _prototypeFallback is not null;
        }
    }

    public IReadOnlySet<string> SupportedDomainKeys
    {
        get
        {
            EnsureTriageInitialized();
            return _supportedDomains;
        }
    }

    public IReadOnlySet<string> SupportedWorkTypeKeys
    {
        get
        {
            EnsureTriageInitialized();
            return _supportedWorkTypes;
        }
    }

    public string TriageModelName
    {
        get
        {
            if (!_options.EnableLocalTriage)
            {
                return "disabled";
            }

            EnsureTriageInitialized();
            if (_triageSession is not null && _triageCalibration is not null)
            {
                return _triageCalibration.ModelVersion;
            }

            return _prototypeFallback?.TriageModelName ?? "unavailable";
        }
    }

    public string ObserverModelName
    {
        get
        {
            if (!_options.EnableLocalObserver)
            {
                return "disabled";
            }

            EnsureObserverInitialized();
            if (_observerSession is not null && _observerCalibration is not null)
            {
                return _observerCalibration.ModelVersion;
            }

            return _prototypeFallback?.ObserverModelName ?? "unavailable";
        }
    }

    public LocalTriagePrediction? PredictTriage(string title, string? description)
    {
        if (!_options.EnableLocalTriage || _disposed)
        {
            return null;
        }

        EnsureTriageInitialized();

        if (_triageSession is null || _triageTokenizer is null || _triageCalibration is null)
        {
            return _prototypeFallback?.PredictTriage(title, description);
        }

        try
        {
            var combined = _triageCalibration.FormatTriageInput(title, description);

            var maxLen = _triageCalibration.EffectiveMaxSequenceLength;
            var encodedIds = _triageTokenizer.EncodeToIds(combined, maxLen, out _, out _);
            var tokenSequence = BuildTokenSequence(
                encodedIds,
                maxLen,
                _triageCalibration.AddBosEosTokens,
                _triageCalibration.BosTokenId,
                _triageCalibration.EosTokenId);

            var seqLen = tokenSequence.Length;
            var inputIds = new DenseTensor<long>([1, seqLen]);
            var attentionMask = new DenseTensor<long>([1, seqLen]);

            for (var i = 0; i < seqLen; i++)
            {
                inputIds[0, i] = tokenSequence[i];
                attentionMask[0, i] = 1L;
            }

            var inputs = new List<NamedOnnxValue>(2)
            {
                NamedOnnxValue.CreateFromTensor("input_ids", inputIds),
                NamedOnnxValue.CreateFromTensor("attention_mask", attentionMask),
            };

            // Some BERT-derived ONNX graphs also accept token_type_ids; supply zeros when declared.
            if (_triageSession.InputMetadata.ContainsKey("token_type_ids"))
            {
                inputs.Add(NamedOnnxValue.CreateFromTensor("token_type_ids", new DenseTensor<long>([1, seqLen])));
            }

            using var outputs = _triageSession.Run(inputs);
            var byName = outputs.ToDictionary(o => o.Name, StringComparer.OrdinalIgnoreCase);

            var domainLogits = ReadFloatVector(byName, "domain_logits");
            var workTypeLogits = ReadFloatVector(byName, "work_type_logits");
            var priorityLogits = ReadFloatVector(byName, "priority_logits");
            var securityLogits = ReadFloatVector(byName, "security_logit");

            if (domainLogits.Length == 0 || workTypeLogits.Length == 0 || priorityLogits.Length == 0)
            {
                _logger.LogWarning("ONNX triage model trả về thiếu tensor đầu ra hợp lệ; bỏ qua kết quả cục bộ.");
                return _prototypeFallback?.PredictTriage(title, description);
            }

            var domainProbs = LocalModelCalibration.SoftmaxWithTemperature(
                domainLogits, _triageCalibration.GetTemperature(JevDecisionService.DomainQuestion));
            var workTypeProbs = LocalModelCalibration.SoftmaxWithTemperature(
                workTypeLogits, _triageCalibration.GetTemperature(JevDecisionService.WorkTypeQuestion));
            var priorityProbs = LocalModelCalibration.SoftmaxWithTemperature(
                priorityLogits, _triageCalibration.GetTemperature(JevDecisionService.PriorityQuestion));

            var securityLogit = securityLogits.Length > 0 ? securityLogits[0] : -2.0f;
            var securityProb = LocalModelCalibration.SigmoidWithTemperature(
                securityLogit, _triageCalibration.GetTemperature(JevDecisionService.SecurityQuestion));

            return new LocalTriagePrediction(
                MapLabels(_triageCalibration.DomainLabels, domainProbs),
                MapLabels(_triageCalibration.WorkTypeLabels, workTypeProbs),
                priorityProbs,
                securityProb,
                _triageCalibration.ModelVersion,
                JevDecisionSources.LocalOnnxProviderTag);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            _logger.LogWarning(ex, "Lỗi suy luận ONNX cho Auto-Triage; chuyển sang suy giảm an toàn.");
            return _prototypeFallback?.PredictTriage(title, description);
        }
    }

    public LocalObserverPrediction? PredictObserver(ReadOnlySpan<float> features)
    {
        if (!_options.EnableLocalObserver || _disposed || features.Length < ObserverFeatureExtractor.FeatureCount)
        {
            return null;
        }

        EnsureObserverInitialized();

        if (_observerSession is null || _observerCalibration is null)
        {
            return _prototypeFallback?.PredictObserver(features);
        }

        try
        {
            var featureTensor = new DenseTensor<float>([1, ObserverFeatureExtractor.FeatureCount]);
            for (var i = 0; i < ObserverFeatureExtractor.FeatureCount; i++)
            {
                featureTensor[0, i] = float.IsFinite(features[i]) ? features[i] : 0f;
            }

            var inputName = _observerSession.InputMetadata.Keys.FirstOrDefault() ?? "features";
            var inputs = new List<NamedOnnxValue>(1)
            {
                NamedOnnxValue.CreateFromTensor(inputName, featureTensor),
            };

            using var outputs = _observerSession.Run(inputs);
            var byName = outputs.ToDictionary(o => o.Name, StringComparer.OrdinalIgnoreCase);

            var severityLogits = ReadFloatVector(byName, "severity_logits");
            var immediateLogits = ReadFloatVector(byName, "immediate_alert_logit");
            var dominoLogits = ReadFloatVector(byName, "domino_risk_logit");

            if (severityLogits.Length == 0)
            {
                _logger.LogWarning("ONNX observer model trả về thiếu tensor severity_logits; bỏ qua kết quả cục bộ.");
                return _prototypeFallback?.PredictObserver(features);
            }

            var severityProbs = LocalModelCalibration.SoftmaxWithTemperature(
                severityLogits, _observerCalibration.GetTemperature(JevDecisionService.SeverityQuestion));

            var immediateProb = LocalModelCalibration.SigmoidWithTemperature(
                immediateLogits.Length > 0 ? immediateLogits[0] : -1.0f,
                _observerCalibration.GetTemperature(JevDecisionService.ImmediateAlertQuestion));

            var dominoProb = LocalModelCalibration.SigmoidWithTemperature(
                dominoLogits.Length > 0 ? dominoLogits[0] : -1.0f,
                _observerCalibration.GetTemperature(JevDecisionService.DominoRiskQuestion));

            return new LocalObserverPrediction(
                severityProbs,
                immediateProb,
                dominoProb,
                _observerCalibration.ModelVersion,
                JevDecisionSources.LocalOnnxProviderTag);
        }
        catch (Exception ex) when (ex is not OutOfMemoryException)
        {
            _logger.LogWarning(ex, "Lỗi suy luận ONNX cho Observer Risk; chuyển sang suy giảm an toàn.");
            return _prototypeFallback?.PredictObserver(features);
        }
    }

    private void EnsureTriageInitialized()
    {
        if (_triageInitialized || _disposed)
        {
            return;
        }

        lock (_triageInitLock)
        {
            if (_triageInitialized || _disposed)
            {
                return;
            }

            _triageInitialized = true;

            var dir = ResolveSubdirectory(TriageSubdirectory, TriageOnnxFileName);
            var onnxPath = Path.Combine(dir, TriageOnnxFileName);
            var calibrationPath = Path.Combine(dir, CalibrationFileName);

            if (!File.Exists(onnxPath))
            {
                _logger.LogInformation(
                    "Local Triage ONNX chưa có tại '{Path}' (prototypeFallback={Prototype}). "
                    + "Chạy ml-pipeline/ để huấn luyện và đặt file vào thư mục này.",
                    onnxPath,
                    _prototypeFallback is not null);
                return;
            }

            try
            {
                var calibration = LoadCalibration(calibrationPath, defaultModelVersion: "local-onnx-triage-v1");
                if (calibration.DomainLabels.Count == 0)
                {
                    calibration.DomainLabels = [.. TaxonomyDefaults.Domains.Select(d => d.Key)];
                }

                if (calibration.WorkTypeLabels.Count == 0)
                {
                    calibration.WorkTypeLabels = [.. TaxonomyDefaults.WorkTypes.Select(w => w.Key)];
                }

                if (calibration.PriorityLabels.Count == 0)
                {
                    calibration.PriorityLabels = [.. JevDecisionService.PriorityLevels];
                }

                var tokenizerPath = Path.Combine(dir, calibration.TokenizerFile);
                var tokenizer = LoadTokenizer(tokenizerPath, calibration.TokenizerType);
                if (tokenizer is null)
                {
                    _logger.LogWarning(
                        "Không tìm thấy tệp tokenizer '{TokenizerPath}' cho Local Triage ONNX; bỏ qua nạp model.",
                        tokenizerPath);
                    return;
                }

                using var sessionOptions = CreateLowMemorySessionOptions();
                _triageSession = new InferenceSession(onnxPath, sessionOptions);
                _triageTokenizer = tokenizer;
                _triageCalibration = calibration;
                _supportedDomains = new HashSet<string>(calibration.DomainLabels, StringComparer.OrdinalIgnoreCase);
                _supportedWorkTypes = new HashSet<string>(calibration.WorkTypeLabels, StringComparer.OrdinalIgnoreCase);

                _logger.LogInformation(
                    "Đã nạp Local Triage ONNX thành công: model={Model}, domains={Domains}, workTypes={WorkTypes}, maxSeq={MaxSeq}.",
                    calibration.ModelVersion,
                    calibration.DomainLabels.Count,
                    calibration.WorkTypeLabels.Count,
                    calibration.EffectiveMaxSequenceLength);
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                _logger.LogWarning(ex, "Không thể nạp Local Triage ONNX tại '{Path}'; tiếp tục ở chế độ fail-soft.", onnxPath);
                _triageSession?.Dispose();
                _triageSession = null;
                _triageTokenizer = null;
                _triageCalibration = null;
            }
        }
    }

    private void EnsureObserverInitialized()
    {
        if (_observerInitialized || _disposed)
        {
            return;
        }

        lock (_observerInitLock)
        {
            if (_observerInitialized || _disposed)
            {
                return;
            }

            _observerInitialized = true;

            var dir = ResolveSubdirectory(ObserverSubdirectory, ObserverOnnxFileName);
            var onnxPath = Path.Combine(dir, ObserverOnnxFileName);
            var calibrationPath = Path.Combine(dir, CalibrationFileName);

            if (!File.Exists(onnxPath))
            {
                _logger.LogInformation(
                    "Local Observer ONNX chưa có tại '{Path}' (prototypeFallback={Prototype}).",
                    onnxPath,
                    _prototypeFallback is not null);
                return;
            }

            try
            {
                var calibration = LoadCalibration(calibrationPath, defaultModelVersion: "local-onnx-observer-v1");
                if (calibration.SeverityLabels.Count == 0)
                {
                    calibration.SeverityLabels = [.. ObserverSeverity.All];
                }

                using var sessionOptions = CreateLowMemorySessionOptions();
                _observerSession = new InferenceSession(onnxPath, sessionOptions);
                _observerCalibration = calibration;

                _logger.LogInformation(
                    "Đã nạp Local Observer ONNX thành công: model={Model}.",
                    calibration.ModelVersion);
            }
            catch (Exception ex) when (ex is not OutOfMemoryException)
            {
                _logger.LogWarning(ex, "Không thể nạp Local Observer ONNX tại '{Path}'; tiếp tục ở chế độ fail-soft.", onnxPath);
                _observerSession?.Dispose();
                _observerSession = null;
                _observerCalibration = null;
            }
        }
    }

    private string ResolveSubdirectory(string subDirectory, string expectedModelFileName)
    {
        var configured = string.IsNullOrWhiteSpace(_options.LocalModelsDir)
            ? "ml-models"
            : _options.LocalModelsDir.Trim();

        if (Path.IsPathRooted(configured))
        {
            return Path.Combine(configured, subDirectory);
        }

        // Probe in deterministic priority order:
        // 1. AppContext.BaseDirectory (published / container layout: /app/ml-models)
        // 2. Working directory & ancestors up to repo root (dotnet run from repo root or src/TeamNexus.Api)
        // 3. Ancestors of AppContext.BaseDirectory up to repo root (bin/Debug/net10.0 -> repo root)
        var candidates = EnumerateRelativeProbeRoots(AppContext.BaseDirectory, Directory.GetCurrentDirectory());
        foreach (var root in candidates)
        {
            var candidateDir = Path.Combine(root, configured, subDirectory);
            if (File.Exists(Path.Combine(candidateDir, expectedModelFileName)))
            {
                return candidateDir;
            }
        }

        return Path.Combine(AppContext.BaseDirectory, configured, subDirectory);
    }

    internal static IReadOnlyList<string> EnumerateRelativeProbeRoots(string baseDirectory, string currentDirectory)
    {
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var roots = new List<string>();

        void AddRoot(string? path)
        {
            if (string.IsNullOrWhiteSpace(path))
            {
                return;
            }

            var full = Path.GetFullPath(path);
            if (seen.Add(full))
            {
                roots.Add(full);
            }
        }

        void AddWithAncestors(string? startDirectory)
        {
            if (string.IsNullOrWhiteSpace(startDirectory) || !Directory.Exists(startDirectory))
            {
                return;
            }

            var cursor = new DirectoryInfo(startDirectory);
            for (var depth = 0; cursor is not null && depth < 8; depth++)
            {
                AddRoot(cursor.FullName);

                // Stop walking once we reach the repository root so we never escape the project tree.
                if (File.Exists(Path.Combine(cursor.FullName, "TeamNexus.sln")))
                {
                    break;
                }

                cursor = cursor.Parent;
            }
        }

        AddRoot(baseDirectory);
        AddWithAncestors(currentDirectory);
        AddWithAncestors(baseDirectory);

        return roots;
    }

    private static LocalModelCalibrationConfig LoadCalibration(string calibrationPath, string defaultModelVersion)
    {
        if (!File.Exists(calibrationPath))
        {
            return new LocalModelCalibrationConfig { ModelVersion = defaultModelVersion };
        }

        var json = File.ReadAllText(calibrationPath);
        var parsed = JsonSerializer.Deserialize<LocalModelCalibrationConfig>(json, CalibrationJsonOptions);
        return parsed ?? new LocalModelCalibrationConfig { ModelVersion = defaultModelVersion };
    }

    private static Tokenizer? LoadTokenizer(string tokenizerPath, string tokenizerType)
    {
        if (!File.Exists(tokenizerPath))
        {
            return null;
        }

        using var stream = File.OpenRead(tokenizerPath);

        if (string.Equals(tokenizerType, "sentencepiece-json", StringComparison.OrdinalIgnoreCase)
            || tokenizerPath.EndsWith(".json", StringComparison.OrdinalIgnoreCase))
        {
            return SentencePieceTokenizer.CreateFromTokenizerJson(stream);
        }

        if (string.Equals(tokenizerType, "sentencepiece", StringComparison.OrdinalIgnoreCase)
            || tokenizerPath.EndsWith(".model", StringComparison.OrdinalIgnoreCase))
        {
            return SentencePieceTokenizer.Create(stream, addBeginningOfSentence: true, addEndOfSentence: true);
        }

        return BertTokenizer.Create(stream);
    }

    public static long[] BuildTokenSequence(
        IReadOnlyList<int> encodedIds,
        int maxLength,
        bool addBosEos,
        int bosTokenId = 0,
        int eosTokenId = 2)
    {
        var cap = Math.Max(1, maxLength);

        if (!addBosEos)
        {
            if (encodedIds.Count == 0)
            {
                return [0L];
            }

            var len = Math.Min(encodedIds.Count, cap);
            var raw = new long[len];
            for (var i = 0; i < len; i++)
            {
                raw[i] = encodedIds[i];
            }

            return raw;
        }

        if (cap == 1)
        {
            return [bosTokenId];
        }

        if (cap == 2)
        {
            return [bosTokenId, eosTokenId];
        }

        var startIdx = encodedIds.Count > 0 && encodedIds[0] == bosTokenId ? 1 : 0;
        var endIdx = encodedIds.Count > startIdx && encodedIds[^1] == eosTokenId
            ? encodedIds.Count - 1
            : encodedIds.Count;

        var interiorAvailable = Math.Max(0, endIdx - startIdx);
        var interiorTake = Math.Min(interiorAvailable, cap - 2);
        var result = new long[interiorTake + 2];
        result[0] = bosTokenId;
        for (var i = 0; i < interiorTake; i++)
        {
            result[i + 1] = encodedIds[startIdx + i];
        }

        result[^1] = eosTokenId;
        return result;
    }

    private static SessionOptions CreateLowMemorySessionOptions()
        => new()
        {
            IntraOpNumThreads = 1,
            InterOpNumThreads = 1,
            EnableMemoryPattern = false,
            GraphOptimizationLevel = GraphOptimizationLevel.ORT_ENABLE_BASIC,
        };

    private static float[] ReadFloatVector(
        IReadOnlyDictionary<string, DisposableNamedOnnxValue> outputs,
        string name)
    {
        if (!outputs.TryGetValue(name, out var value))
        {
            return [];
        }

        if (value.Value is Tensor<float> tensor)
        {
            return [.. tensor];
        }

        return [];
    }

    private static Dictionary<string, double> MapLabels(IReadOnlyList<string> labels, double[] probabilities)
    {
        var map = new Dictionary<string, double>(labels.Count, StringComparer.Ordinal);
        for (var i = 0; i < labels.Count && i < probabilities.Length; i++)
        {
            map[labels[i]] = probabilities[i];
        }

        return map;
    }

    public void Dispose()
    {
        if (_disposed)
        {
            return;
        }

        _disposed = true;
        _triageSession?.Dispose();
        _observerSession?.Dispose();
    }
}
