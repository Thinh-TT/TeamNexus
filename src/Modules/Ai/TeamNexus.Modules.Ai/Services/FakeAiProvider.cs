using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Ai.Services.Agent;
using TeamNexus.Modules.Ai.Services.AgentChat;

namespace TeamNexus.Modules.Ai.Services;

/// <summary>
/// Offline stand-in for <see cref="DeepSeekAiProvider"/> (Phase 3 §2.3), registered whenever
/// <c>DeepSeek:ApiKey</c> is empty. It answers <b>three</b> prompt shapes with no network and no cost:
/// <list type="number">
///   <item><b>Smart Setup</b> (Phase 3): a fixed proposal following the §4.1 schema, deliberately
///   spanning the normalization branches (invalid priority → null, a task with two labels, a named
///   matched assignee, a task without assignee). The sample is trimmed by
///   <see cref="DeepSeekOptions.MaxTaskCount"/>.</item>
///   <item><b>AI Observer</b> (Phase 5 §4.3): identified by <see cref="ObserverPrompts.AgentMarker"/>
///   on the first line of the user prompt. It emits a findings payload that reuses the ids parsed
///   out of the summarized prompt, so the sample always passes the server-side validator.</item>
///   <item><b>AI Agent Executor</b> (Phase 7 §4.5, D16): identified by
///   <see cref="AgentMarkers.Executor"/> on the first line of the <i>system</i> prompt. It replays a
///   deterministic tool-call script so the whole loop, the guardrails and both appliers can be
///   verified end-to-end offline at zero token cost. The scenario is selected by a
///   <c>FAKE:*</c> sentinel in the prompt (see <see cref="AgentMarkers"/>).</item>
/// </list>
/// </summary>
public sealed class FakeAiProvider : IAiProvider, IAiToolCallingProvider, IAiStreamingProvider, IAiToolStreamingProvider
{
    /// <summary>Number of sample tasks; <see cref="DeepSeekOptions.MaxTaskCount"/> can trim it further.</summary>
    private const int SampleTaskCount = 3;

    private const string SummaryPlaceholder = "__SUMMARY__";

    private const string TaskPlaceholder = "__TASKS__";

    /// <summary>Markers used to locate the team lead's description inside the composed prompt.</summary>
    private const string DescriptionMarker = "Mô tả công việc của trưởng nhóm:";

    private const string InstructionMarker = "Hãy phân rã mô tả trên";

    /// <summary>How long <c>FAKE:SLOW</c> stalls a round, so a 1s run timeout really fires (group F).</summary>
    private static readonly TimeSpan SlowScenarioDelay = TimeSpan.FromSeconds(3);

    private const string TaskOne = """
        {
          "title": "Thiết kế schema PostgreSQL cho tính năng",
          "description": "Chốt bảng, cột, khóa ngoại và migration EF Core cho tính năng mới.",
          "priority": "High",
          "labels": ["backend", "database"],
          "suggestedAssignee": "Linh"
        }
        """;

    private const string TaskTwo = """
        {
          "title": "Xây API CRUD cho tính năng",
          "description": "Minimal API + service, kiểm tra quyền theo workspace role.",
          "priority": "Medium",
          "labels": ["backend"],
          "suggestedAssignee": null
        }
        """;

    private const string TaskThree = """
        {
          "title": "Viết kiểm thử và tài liệu cho tính năng",
          "description": "Test các luồng chính, cập nhật README module và checklist giai đoạn.",
          "priority": null,
          "labels": ["testing", "docs"],
          "suggestedAssignee": null
        }
        """;

    private const string ProposalTemplate = """
        {
          "summary": "__SUMMARY__",
          "tasks": [
        __TASKS__
          ]
        }
        """;

    private static readonly string[] TaskBlocks = [TaskOne, TaskTwo, TaskThree];

    /// <summary>camelCase JSON for the observer findings payload (Phase 5 §4.3).</summary>
    private static readonly JsonSerializerOptions AiOutputJson = new(JsonSerializerDefaults.Web);

    private readonly DeepSeekOptions _options;
    private readonly ILogger<FakeAiProvider> _logger;

    public FakeAiProvider(IOptions<DeepSeekOptions> options, ILogger<FakeAiProvider> logger)
    {
        _options = options.Value;
        _logger = logger;
    }

    public Task<AiCompletionResult> CompleteAsync(
        AiCompletionRequest request,
        CancellationToken ct = default)
    {
        ct.ThrowIfCancellationRequested();

        // Two shapes share this provider: Smart Setup proposals (Phase 3) and Observer findings
        // (Phase 5 §4.3). The observer prompt starts with ObserverPrompts.AgentMarker.
        if (IsObserverPrompt(request.UserPrompt))
        {
            var findings = BuildObserverFindings(request.UserPrompt);

            _logger.LogDebug(
                "FakeAiProvider: trả findings mẫu cho prompt Observer {Length} ký tự.",
                request.UserPrompt.Length);

            return Task.FromResult(new AiCompletionResult(findings, null, null));
        }

        var taskCount = Math.Clamp(_options.MaxTaskCount, 1, SampleTaskCount);
        var content = BuildProposal(request.UserPrompt, taskCount);

        _logger.LogDebug(
            "FakeAiProvider: trả proposal mẫu ({Tasks} task) cho prompt {Length} ký tự.",
            taskCount,
            request.UserPrompt.Length);

        // No token accounting: this call never touches the network.
        return Task.FromResult(new AiCompletionResult(content, null, null));
    }

    // ---- Agent Executor branch (Phase 7 §4.5, D16) --------------------------

    /// <summary>
    /// Replays a deterministic tool-call script. Nothing here touches the network, and the token
    /// counts are synthetic-but-deterministic <b>on this branch only</b> (Phase 3/5 keep returning
    /// null) — without them <c>Agent:MaxRunTokens</c> could never be exercised in verification.
    /// </summary>
    public async Task<AiChatResult> ChatAsync(AiChatRequest request, CancellationToken ct = default)
    {
        if (!IsAgentPrompt(request.SystemPrompt))
        {
            throw new AiProviderException(
                "FakeAiProvider: prompt không phải của AI Agent Executor (thiếu marker ở system prompt).");
        }

        if (HasSentinel(request, AgentMarkers.FakeSlow))
        {
            await Task.Delay(SlowScenarioDelay, ct);
        }

        // "Turn" = how many tool round-trips already happened. Read from the message history (not
        // from instance state) so the provider stays stateless like the real one.
        var turn = Math.Max(
            request.Messages.Count(m => string.Equals(m.Role, "tool", StringComparison.Ordinal)),
            request.Messages.Count(m => m.ToolCalls is { Count: > 0 }));

        if (HasSentinel(request, AgentMarkers.FakeClarify))
        {
            return ClarificationTurn(request, turn);
        }

        if (HasSentinel(request, AgentMarkers.FakeUnknownTool) && turn == 0)
        {
            return ToolTurn(request, turn,
                new AiToolInvocation("fake-call-1", "BogusTool", """{"whatever":true}"""),
                "Gọi thử một tool không có trong whitelist.");
        }

        if (HasSentinel(request, AgentMarkers.FakeBadArguments) && turn == 0)
        {
            return ToolTurn(request, turn,
                new AiToolInvocation("fake-call-1", "SearchSystemData", "{not valid json"),
                "Gửi arguments hỏng để kiểm tra registry.");
        }

        if (HasSentinel(request, AgentMarkers.FakeAttach))
        {
            return AttachmentTurn(request, turn);
        }

        return DefaultTurn(request, turn);
    }

    /// <summary>Default script: read the board, search the web, then finish with a short comment draft.</summary>
    private static AiChatResult DefaultTurn(AiChatRequest request, int turn) => turn switch
    {
        0 => ToolTurn(request, turn,
            new AiToolInvocation("fake-call-1", "SearchSystemData", """{"scope":"board","limit":10}"""),
            "Đọc dữ liệu board để nắm bối cảnh."),
        1 => ToolTurn(request, turn,
            new AiToolInvocation("fake-call-2", "WebSearch", """{"query":"TeamNexus AI agent executor","maxResults":2}"""),
            "Tìm thêm thông tin tham khảo."),
        _ => ToolTurn(request, turn,
            new AiToolInvocation("fake-call-3", "DraftOutput",
                JsonSerializer.Serialize(new
                {
                    content = "Kết quả chạy thử (FakeAiProvider): agent đã đọc board, tìm kiếm web và soạn xong kết quả ngắn cho task này.",
                    fileName = (string?)null,
                    contentType = (string?)null,
                }, AiOutputJson)),
            "Soạn kết quả và kết thúc."),
    };

    /// <summary>Attachment script: same first two turns, then a draft long enough to become a file.</summary>
    private static AiChatResult AttachmentTurn(AiChatRequest request, int turn) => turn switch
    {
        0 => ToolTurn(request, turn,
            new AiToolInvocation("fake-call-1", "SearchSystemData", """{"scope":"board","limit":10}"""),
            "Đọc dữ liệu board để nắm bối cảnh."),
        1 => ToolTurn(request, turn,
            new AiToolInvocation("fake-call-2", "WebSearch", """{"query":"báo cáo tiến độ","maxResults":2}"""),
            "Tìm thêm thông tin tham khảo."),
        _ => ToolTurn(request, turn,
            new AiToolInvocation("fake-call-3", "DraftOutput",
                JsonSerializer.Serialize(new
                {
                    content = BuildLongDraft(),
                    fileName = "bao-cao-ai.md",
                    contentType = "text/markdown",
                }, AiOutputJson)),
            "Soạn báo cáo dài và kết thúc."),
    };

    /// <summary>Clarification script: the very first turn asks the team lead a question.</summary>
    private static AiChatResult ClarificationTurn(AiChatRequest request, int turn)
    {
        // turn == 0 ⇒ the scripted question. If the caller somehow loops back, answering with a
        // draft keeps the run finite instead of spinning until a guardrail trips.
        if (turn == 0)
        {
            return ToolTurn(request, turn,
                new AiToolInvocation("fake-call-1", "RequestClarification",
                    JsonSerializer.Serialize(new
                    {
                        question = "Task này cần báo cáo theo định dạng nào và phạm vi thời gian nào ạ?",
                        reason = "Thiếu thông tin để soạn kết quả đúng.",
                    }, AiOutputJson)),
                "Thiếu thông tin — hỏi lại trưởng nhóm.");
        }

        return ToolTurn(request, turn,
            new AiToolInvocation("fake-call-2", "DraftOutput",
                JsonSerializer.Serialize(new { content = "Cảm ơn anh/chị, em đã có đủ thông tin." }, AiOutputJson)),
            "Kết thúc sau khi được trả lời.");
    }

    /// <summary>Builds a tool-call turn with the synthetic token accounting described on <see cref="ChatAsync"/>.</summary>
    private static AiChatResult ToolTurn(
        AiChatRequest request, int turn, AiToolInvocation call, string assistantNote)
    {
        var promptChars = request.SystemPrompt.Length
                          + request.Messages.Sum(m => m.Content?.Length ?? 0);
        var completionChars = assistantNote.Length + call.ArgumentsJson.Length;

        return new AiChatResult(
            assistantNote,
            [call],
            Math.Max(1, promptChars / 4),
            Math.Max(1, completionChars / 4),
            "tool_calls");
    }

    /// <summary>Deterministic markdown well above the default 2 000-char attachment threshold.</summary>
    private static string BuildLongDraft()
    {
        var builder = new StringBuilder();
        builder.AppendLine("# Báo cáo do AI Agent soạn (mẫu — FakeAiProvider)");
        builder.AppendLine();
        builder.AppendLine("Nội dung này cố tình dài để `AgentAttachmentFactory.ChooseKind` chọn **attachment**.");
        builder.AppendLine();

        for (var i = 1; i <= 40; i++)
        {
            builder.AppendLine($"## Mục {i}");
            builder.AppendLine(
                "Dòng nội dung mẫu dùng cho verify offline: không gọi mạng, không tốn token, "
                + "kết quả tất định nên so sánh được giữa hai lần chạy.");
            builder.AppendLine();
        }

        return builder.ToString();
    }

    private static bool IsAgentPrompt(string systemPrompt)
        => systemPrompt.TrimStart().StartsWith(AgentMarkers.Executor, StringComparison.Ordinal);

    /// <summary>
    /// Sentinel lookup over the system prompt and the USER messages only.
    /// <para>
    /// <b>Tool results are deliberately excluded.</b> They carry live workspace data (task titles,
    /// comments) written by humans, so scanning them let any task whose title happened to contain a
    /// sentinel hijack the scenario of an unrelated run — observed in the §4 harness, where
    /// <c>SearchSystemData</c> returned every harness task's title and flipped a normal run into the
    /// clarification branch. The sentinel must describe the task being executed, and the composed user
    /// message is exactly that.
    /// </para>
    /// </summary>
    private static bool HasSentinel(AiChatRequest request, string sentinel)
    {
        if (request.SystemPrompt.Contains(sentinel, StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        foreach (var message in request.Messages)
        {
            if (string.Equals(message.Role, "user", StringComparison.Ordinal)
                && message.Content is { } content
                && content.Contains(sentinel, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }

        return false;
    }

    // ---- AI Task Chat branch (Phase 14 §2.1) --------------------------------

    /// <summary>
    /// Offline streaming answer for the AI Task Chat (Phase 14). Yields the sample answer in several
    /// chunks with a real <see cref="Task.Yield"/> between them, so the SSE pipeline, the client's
    /// incremental rendering and the "answer = concatenation of deltas" contract are all exercised
    /// end-to-end with no network and no cost.
    /// <para>
    /// The text echoes the task's title when the caller included it in the prompt, which makes a manual
    /// smoke test obviously about the task in front of you rather than boilerplate.
    /// </para>
    /// </summary>
    public async IAsyncEnumerable<AiStreamChunk> StreamAsync(
        AiStreamRequest request,
        [System.Runtime.CompilerServices.EnumeratorCancellation] CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(request);

        // Two chat branches, distinguished by their markers. They must stay separate: an offline test that
        // asked the task chat a board question would otherwise get a task-shaped answer, and the whole
        // proposal path would be verified against the wrong prompt.
        var isBoardChat = request.SystemPrompt.Contains(AgentChatPrompts.Marker, StringComparison.Ordinal);

        if (!isBoardChat && !request.SystemPrompt.Contains(AiChatPrompts.Marker, StringComparison.Ordinal))
        {
            throw new AiProviderException(
                "FakeAiProvider: prompt không phải của chat (thiếu marker ở system prompt).");
        }

        var answer = isBoardChat
            ? BuildAgentChatAnswer(request.SystemPrompt)
            : BuildChatAnswer(request.SystemPrompt);
        var chunks = SplitIntoChunks(answer, ChunkSizeCharacters);

        for (var i = 0; i < chunks.Count; i++)
        {
            ct.ThrowIfCancellationRequested();

            // A real await between chunks: without it the whole answer would reach the client in one
            // TCP segment and every "incremental rendering" assertion would pass vacuously.
            await Task.Yield();

            var isLast = i == chunks.Count - 1;

            yield return new AiStreamChunk(
                chunks[i],
                isLast ? EstimateTokens(request) : null,
                isLast ? Math.Max(1, answer.Length / 4) : null,
                Done: isLast);
        }

        if (chunks.Count == 0)
        {
            yield return new AiStreamChunk(null, EstimateTokens(request), 0, Done: true);
        }
    }

    // ---- Phase 17: Unified Agent Chat streaming + tool-calling -------------

    public async IAsyncEnumerable<AiToolStreamChunk> StreamChatAsync(
        AiChatRequest request,
        [EnumeratorCancellation] CancellationToken ct = default)
    {
        if (!request.SystemPrompt.Contains(UnifiedAgentChatPrompts.Marker, StringComparison.Ordinal))
        {
            throw new AiProviderException(
                "FakeAiProvider: prompt không phải của Unified AI Agent Chat (thiếu marker ở system prompt).");
        }

        var toolCount = request.Messages.Count(m => string.Equals(m.Role, "tool", StringComparison.Ordinal));
        var lastUserText = request.Messages
            .LastOrDefault(m => string.Equals(m.Role, "user", StringComparison.Ordinal))?.Content
            ?? string.Empty;

        var promptTokens = Math.Max(1, (request.SystemPrompt.Length + request.Messages.Sum(m => m.Content?.Length ?? 0)) / 4);

        if (toolCount == 0 && request.Tools.Count > 0)
        {
            var calls = BuildUnifiedToolCalls(request.SystemPrompt, lastUserText);
            if (calls.Count > 0)
            {
                await Task.Yield();
                yield return new AiToolStreamChunk(
                    TextDelta: null,
                    CompletedToolCalls: calls,
                    PromptTokens: promptTokens,
                    CompletionTokens: 32,
                    FinishReason: "tool_calls",
                    Done: true);
                yield break;
            }
        }

        var answer = BuildUnifiedAnswer(request.SystemPrompt, lastUserText, request.Messages);
        var chunks = SplitIntoChunks(answer, ChunkSizeCharacters);

        for (var i = 0; i < chunks.Count; i++)
        {
            ct.ThrowIfCancellationRequested();
            await Task.Yield();

            var isLast = i == chunks.Count - 1;
            yield return new AiToolStreamChunk(
                TextDelta: chunks[i],
                CompletedToolCalls: null,
                PromptTokens: isLast ? promptTokens : null,
                CompletionTokens: isLast ? Math.Max(1, answer.Length / 4) : null,
                FinishReason: isLast ? "stop" : null,
                Done: isLast);
        }

        if (chunks.Count == 0)
        {
            yield return new AiToolStreamChunk(null, null, promptTokens, 0, "stop", Done: true);
        }
    }

    private static List<AiToolInvocation> BuildUnifiedToolCalls(string systemPrompt, string userText)
    {
        var scope = ExtractUnifiedScope(systemPrompt);
        var boardName = ExtractLineValue(systemPrompt, "- Bảng Kanban đang mở:") ?? "Sprint 1";

        if (userText.Contains("FAKE:UCHAT_PROPOSE_MOVE", StringComparison.Ordinal))
        {
            var taskKey = ExtractFirstTaskKey(userText) ?? ExtractFirstTaskKey(systemPrompt) ?? "TN-1";
            var targetCol = ExtractColumnTarget(systemPrompt, userText) ?? "Done";
            return
            [
                new AiToolInvocation(
                    "call_uchat_move_1",
                    "propose_move_task",
                    JsonSerializer.Serialize(new
                    {
                        taskRef = taskKey,
                        targetColumnRef = targetCol,
                        rationale = "Đề xuất chuyển cột theo yêu cầu người dùng (FakeAiProvider)."
                    }))
            ];
        }

        if (userText.Contains("FAKE:UCHAT_PROPOSE_SUBTASKS", StringComparison.Ordinal))
        {
            return
            [
                new AiToolInvocation(
                    "call_uchat_subtasks_1",
                    "propose_create_subtasks",
                    JsonSerializer.Serialize(new
                    {
                        boardRef = boardName,
                        summary = "Phân rã công việc mẫu từ AI Agent Chat",
                        rationale = "Tạo 2 thẻ con thử nghiệm chờ Quản lý phê duyệt.",
                        tasks = new[]
                        {
                            new { title = "Thiết kế API endpoint", priority = "High" },
                            new { title = "Viết unit test xác thực", priority = "Medium" }
                        }
                    }))
            ];
        }

        if (userText.Contains("FAKE:UCHAT_RAG", StringComparison.Ordinal))
        {
            return
            [
                new AiToolInvocation(
                    "call_uchat_rag_1",
                    "search_workspace_knowledge",
                    JsonSerializer.Serialize(new { query = userText, topK = 3 }))
            ];
        }

        if (userText.Contains("FAKE:UCHAT_TRIAGE", StringComparison.Ordinal))
        {
            return
            [
                new AiToolInvocation(
                    "call_uchat_triage_1",
                    "triage_task_draft",
                    JsonSerializer.Serialize(new
                    {
                        boardRef = boardName,
                        title = "Sửa lỗi xác thực JWT khi làm mới token",
                        description = "Phân loại mức độ ưu tiên và domain cho thẻ nháp."
                    }))
            ];
        }

        if (userText.Contains("FAKE:UCHAT_AGENT_RUN", StringComparison.Ordinal))
        {
            var taskKey = ExtractFirstTaskKey(userText) ?? ExtractFirstTaskKey(systemPrompt) ?? "TN-1";
            return
            [
                new AiToolInvocation(
                    "call_uchat_agent_1",
                    "trigger_agent_run",
                    JsonSerializer.Serialize(new { taskRef = taskKey }))
            ];
        }

        if (userText.Contains("FAKE:UCHAT_MY_TASKS", StringComparison.Ordinal))
        {
            return
            [
                new AiToolInvocation("call_uchat_mytasks_1", "get_my_cross_workspace_tasks", "{}")
            ];
        }

        if (userText.Contains("FAKE:UCHAT_PENDING", StringComparison.Ordinal))
        {
            return
            [
                new AiToolInvocation("call_uchat_pending_1", "get_my_pending_approvals", "{}")
            ];
        }

        if (userText.Contains("FAKE:UCHAT_MULTI_TOOL", StringComparison.Ordinal))
        {
            if (string.Equals(scope, "Global", StringComparison.OrdinalIgnoreCase))
            {
                return
                [
                    new AiToolInvocation("call_uchat_m1", "list_my_workspaces", "{}"),
                    new AiToolInvocation("call_uchat_m2", "get_my_pending_approvals", "{}")
                ];
            }

            return
            [
                new AiToolInvocation(
                    "call_uchat_m1",
                    "get_board_overview",
                    JsonSerializer.Serialize(new { boardRef = boardName })),
                new AiToolInvocation(
                    "call_uchat_m2",
                    "search_workspace_knowledge",
                    JsonSerializer.Serialize(new { query = "kiến trúc", topK = 3 }))
            ];
        }

        if (string.Equals(scope, "Global", StringComparison.OrdinalIgnoreCase))
        {
            return [new AiToolInvocation("call_uchat_global_1", "list_my_workspaces", "{}")];
        }

        if (string.Equals(scope, "Board", StringComparison.OrdinalIgnoreCase))
        {
            return
            [
                new AiToolInvocation(
                    "call_uchat_board_1",
                    "get_board_overview",
                    JsonSerializer.Serialize(new { boardRef = boardName }))
            ];
        }

        return [new AiToolInvocation("call_uchat_ws_1", "get_workspace_summary", "{}")];
    }

    private static string BuildUnifiedAnswer(
        string systemPrompt,
        string lastUserText,
        IReadOnlyList<AiChatMessage> messages)
    {
        var scope = ExtractUnifiedScope(systemPrompt);
        var lastTool = messages.LastOrDefault(m => string.Equals(m.Role, "tool", StringComparison.Ordinal));
        var toolSnippet = lastTool?.Content is { Length: > 0 } content
            ? (content.Length <= 280 ? content : content[..280] + "…")
            : null;

        var scopeLabel = scope switch
        {
            "Global" => "Toàn bộ không gian làm việc",
            "Board" => $"Bảng {ExtractLineValue(systemPrompt, "- Bảng Kanban đang mở:") ?? "hiện tại"}",
            _ => $"Không gian {ExtractLineValue(systemPrompt, "- Không gian làm việc hiện tại:") ?? "hiện tại"}",
        };

        var sb = new StringBuilder();
        sb.AppendLine($"### Tóm tắt từ Trợ lý AI ({scopeLabel})");
        sb.AppendLine();

        if (!string.IsNullOrWhiteSpace(lastUserText))
        {
            sb.AppendLine($"- **Yêu cầu:** {Truncate(lastUserText.Trim(), 120)}");
        }

        if (lastTool?.Name is { Length: > 0 } toolName)
        {
            sb.AppendLine($"- **Công cụ đã thực thi:** `{toolName}`");
        }

        if (toolSnippet is not null && toolSnippet.Contains("Pending", StringComparison.OrdinalIgnoreCase)
            && (lastTool?.Name?.StartsWith("propose_", StringComparison.Ordinal) ?? false))
        {
            sb.AppendLine("- **Trạng thái Giải trình:** Đã tạo đề xuất `Pending` hiển thị ngay trong thẻ hành động bên dưới để Quản lý Phê duyệt hoặc Từ chối (dữ liệu chưa thay đổi cho tới khi được duyệt).");
        }
        else
        {
            sb.AppendLine("- **Ghi chú:** Đây là câu trả lời mẫu offline từ `FakeAiProvider` (chưa cấu hình `DeepSeek:ApiKey`).");
        }

        return sb.ToString().TrimEnd();
    }

    private static string ExtractUnifiedScope(string systemPrompt)
        => ExtractLineValue(systemPrompt, UnifiedAgentChatPrompts.ScopeLinePrefix) ?? "Workspace";

    private static string? ExtractLineValue(string text, string prefix)
    {
        var index = text.IndexOf(prefix, StringComparison.Ordinal);
        if (index < 0)
        {
            return null;
        }

        var start = index + prefix.Length;
        var end = text.IndexOf('\n', start);
        var value = (end < 0 ? text[start..] : text[start..end]).Trim().TrimEnd('.');
        return value.Length == 0 ? null : value;
    }

    private static string? ExtractFirstTaskKey(string text)
    {
        var match = Regex.Match(text, @"\bTN-(\d{1,10})\b", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);
        return match.Success ? $"TN-{match.Groups[1].Value}" : null;
    }

    private static string? ExtractColumnTarget(string systemPrompt, string userText)
    {
        const string marker = "- Cấu trúc cột của bảng";
        var idx = systemPrompt.IndexOf(marker, StringComparison.Ordinal);
        if (idx < 0)
        {
            return null;
        }

        var columns = new List<string>();
        foreach (var raw in systemPrompt[idx..].Split('\n').Skip(1))
        {
            var trimmed = raw.Trim();
            if (!trimmed.StartsWith("* ", StringComparison.Ordinal))
            {
                break;
            }

            var withoutBullet = trimmed[2..];
            var parenIdx = withoutBullet.LastIndexOf(" (", StringComparison.Ordinal);
            var colName = (parenIdx > 0 ? withoutBullet[..parenIdx] : withoutBullet).Trim();
            if (!string.IsNullOrEmpty(colName))
            {
                columns.Add(colName);
            }
        }

        if (columns.Count == 0)
        {
            return null;
        }

        var explicitlyRequested = columns
            .OrderByDescending(c => c.Length)
            .FirstOrDefault(c => userText.Contains(c, StringComparison.OrdinalIgnoreCase));

        return explicitlyRequested ?? columns[^1];
    }

    /// <summary>
    /// Board-chat sample answer (Phase 14.5 §B). It carries a <b>real, submittable proposal</b> built from
    /// the ids the context block actually contained — the same "reuse what the server sent" trick the
    /// Observer's fake uses, and the reason the entire offline flow (stream → parse → submit → Pending →
    /// approve → the task really moves) can be verified at zero token cost.
    /// <para>
    /// When the prompt has no column to move to, or no attached task to move, the answer degrades to plain
    /// text <b>without</b> a JSON block — so the "no proposal available" rendering is exercised too rather
    /// than being unreachable in the fake.
    /// </para>
    /// </summary>
    private static string BuildAgentChatAnswer(string systemPrompt)
    {
        var header = "Đây là câu trả lời mẫu (FakeAiProvider) cho AI Agent Chat cấp board. "
                     + "Nội dung được chia thành nhiều khung nhỏ để kiểm tra luồng SSE và KHÔNG gọi mạng nên không tốn token.";

        var taskId = FirstAttachedTaskId(systemPrompt);
        var targetColumn = FirstNonDoneColumnId(systemPrompt);

        if (taskId is null || targetColumn is null)
        {
            return header + " Hiện chưa có đủ thẻ đang gắn và cột đích nên không có đề xuất nào được tạo.";
        }

        var columnName = ColumnNameOf(systemPrompt, targetColumn.Value) ?? targetColumn.Value.ToString();

        return header
               + $"\n\nĐề xuất: chuyển thẻ đang gắn sang cột \"{columnName}\" để tiếp tục xử lý."
               + "\n\n```json"
               + "\n{"
               + "\n  \"proposal\": {"
               + "\n    \"kind\": \"MoveTaskToColumn\","
               + "\n    \"summary\": \"Chuyển thẻ sang cột tiếp theo trong luồng công việc.\","
               + "\n    \"payload\": {"
               + $"\n      \"taskId\": \"{taskId.Value}\","
               + $"\n      \"columnId\": \"{targetColumn.Value}\""
               + "\n    }"
               + "\n  }"
               + "\n}"
               + "\n```";
    }

    /// <summary>
    /// First attached task id in the context block. The prompt lists attached tasks as
    /// <c>* [{taskId}] {title}</c>, so the bracket pair is the marker — and it is written by
    /// <see cref="AgentChatPrompts.BuildContextBlock"/>, so the two cannot drift.
    /// </summary>
    private static Guid? FirstAttachedTaskId(string systemPrompt)
    {
        const string marker = "- Thẻ đang gắn";
        var start = systemPrompt.IndexOf(marker, StringComparison.Ordinal);

        if (start < 0)
        {
            return null;
        }

        var open = systemPrompt.IndexOf('[', start);
        if (open < 0)
        {
            return null;
        }

        var close = systemPrompt.IndexOf(']', open);
        if (close < 0)
        {
            return null;
        }

        return Guid.TryParse(systemPrompt[(open + 1)..close].Trim(), out var taskId) ? taskId : null;
    }

    /// <summary>
    /// First column that is not the done column. The prompt writes <c>* {id} — {name} — {có|không}</c>,
    /// so the third segment is the flag — and moving a card INTO done is a poor default sample.
    /// </summary>
    private static Guid? FirstNonDoneColumnId(string systemPrompt)
    {
        const string marker = "- Cột (theo thứ tự, id — tên — hoàn thành?):";
        var start = systemPrompt.IndexOf(marker, StringComparison.Ordinal);

        if (start < 0)
        {
            return null;
        }

        foreach (var rawLine in systemPrompt[start..].Split('\n').Skip(1))
        {
            var line = rawLine.Trim();

            if (!line.StartsWith("* ", StringComparison.Ordinal))
            {
                break;
            }

            var parts = line[2..].Split('—', StringSplitOptions.TrimEntries);
            if (parts.Length < 3 || !Guid.TryParse(parts[0], out var columnId))
            {
                continue;
            }

            if (!string.Equals(parts[2], "có", StringComparison.Ordinal))
            {
                return columnId;
            }
        }

        return null;
    }

    /// <summary>Display name of a column, for a sample answer that reads like a sentence.</summary>
    private static string? ColumnNameOf(string systemPrompt, Guid columnId)
    {
        var needle = columnId.ToString();
        var index = systemPrompt.IndexOf(needle, StringComparison.OrdinalIgnoreCase);

        if (index < 0)
        {
            return null;
        }

        var lineEnd = systemPrompt.IndexOf('\n', index);
        var line = (lineEnd < 0 ? systemPrompt[index..] : systemPrompt[index..lineEnd]).Trim();
        var parts = line.Split('—', StringSplitOptions.TrimEntries);

        return parts.Length >= 2 ? parts[1] : null;
    }

    /// <summary>Characters per streamed chunk. Small on purpose: more frames = a better pipeline test.</summary>
    private const int ChunkSizeCharacters = 24;

    /// <summary>Vietnamese sample answer, mentioning the task title when the prompt carried one.</summary>
    private static string BuildChatAnswer(string systemPrompt)
    {
        var title = ExtractTaskTitle(systemPrompt);

        return $"Đây là câu trả lời mẫu (FakeAiProvider) cho {title}. "
               + "Nội dung này được chia thành nhiều khung nhỏ để kiểm tra luồng SSE, "
               + "và KHÔNG gọi mạng nên không tốn token. "
               + "Khi đã cấu hình DeepSeek:ApiKey, câu trả lời thật sẽ thay thế nội dung này.";
    }

    /// <summary>
    /// Pulls the task title out of the composed system prompt. The marker is written on its own line as
    /// <c>marker: value</c>, and the value is what comes after the first colon — a task title may
    /// legitimately contain a newline-free colon ("Báo cáo: tuần 12"), so splitting at the FIRST colon
    /// after the marker is what keeps the echo honest.
    /// </summary>
    private static string ExtractTaskTitle(string systemPrompt)
    {
        var start = systemPrompt.IndexOf(AiChatPrompts.TaskTitleMarker, StringComparison.Ordinal);
        if (start < 0)
        {
            return "task này";
        }

        start += AiChatPrompts.TaskTitleMarker.Length;
        var end = systemPrompt.IndexOf('\n', start);
        var line = (end < 0 ? systemPrompt[start..] : systemPrompt[start..end]).Trim();

        var colon = line.IndexOf(':', StringComparison.Ordinal);
        var title = colon >= 0 ? line[(colon + 1)..].Trim() : line;

        return title.Length == 0 ? "task này" : title;
    }

    /// <summary>Splits text into fixed-size pieces without breaking surrogate pairs.</summary>
    private static List<string> SplitIntoChunks(string value, int size)
    {
        var chunks = new List<string>();

        for (var index = 0; index < value.Length; index += size)
        {
            var length = Math.Min(size, value.Length - index);

            // Never split a surrogate pair (an emoji in a task title would otherwise arrive as two
            // lone halves and render as garbage on the client).
            if (index + length < value.Length && char.IsHighSurrogate(value[index + length - 1]))
            {
                length--;
            }

            if (length > 0)
            {
                chunks.Add(value.Substring(index, length));
            }
        }

        return chunks;
    }

    /// <summary>Synthetic-but-deterministic prompt tokens (this branch never touches the network).</summary>
    private static int EstimateTokens(AiStreamRequest request)
        => Math.Max(1, (request.SystemPrompt.Length + request.Messages.Sum(m => m.Content?.Length ?? 0)) / 4);

    // ---- Observer branch (Phase 5 §4.3) ------------------------------------

    private static bool IsObserverPrompt(string userPrompt)
        => userPrompt.TrimStart().StartsWith(ObserverPrompts.AgentMarker, StringComparison.Ordinal);

    /// <summary>
    /// Builds a sample findings payload that <b>reuses the ids the server actually sent</b>
    /// (parsed straight out of the summarized prompt), so the response always survives
    /// <see cref="ObserverFindingValidator"/> without the harness knowing the fixture.
    /// Unparsable/empty payloads yield a well-formed empty result rather than an exception.
    /// </summary>
    private string BuildObserverFindings(string userPrompt)
    {
        Guid? firstTaskId = null;
        Guid? firstUserId = null;
        var type = NotificationTypes.OverdueTask;
        var severity = ObserverSeverity.High;

        try
        {
            var markerIndex = userPrompt.IndexOf(ObserverPrompts.AgentMarker, StringComparison.Ordinal);

            // The marker sits on its own line (`marker "\n" payload`), so the slice must be
            // TrimStart-ed: JsonDocument.Parse rejects a leading newline. Getting this wrong made
            // the fake silently answer "no findings" and masked the whole pipeline in verification.
            var json = (markerIndex < 0 ? userPrompt : userPrompt[(markerIndex + ObserverPrompts.AgentMarker.Length)..])
                .TrimStart();

            using var document = JsonDocument.Parse(json);
            if (document.RootElement.TryGetProperty("signals", out var signals)
                && signals.ValueKind == JsonValueKind.Array
                && signals.GetArrayLength() > 0)
            {
                var first = signals[0];

                if (first.TryGetProperty("type", out var typeElement) && typeElement.ValueKind == JsonValueKind.String)
                {
                    type = NotificationTypes.Canonical(typeElement.GetString()) ?? type;
                }

                if (first.TryGetProperty("severity", out var severityElement)
                    && severityElement.ValueKind == JsonValueKind.String
                    && NotificationSeverities.IsKnown(severityElement.GetString()))
                {
                    severity = NotificationSeverities.All[NotificationSeverities.Rank(severityElement.GetString())];
                }

                if (first.TryGetProperty("evidence", out var evidence))
                {
                    firstTaskId = FirstId(evidence, "taskIds");
                    firstUserId = FirstId(evidence, "userIds");
                }
            }
        }
        catch (JsonException ex)
        {
            // Malformed payload (i.e. a prompt produced outside ObserverSummarizer): emit an
            // empty but valid document so the caller's parse path stays exercised. Logged because
            // this branch used to hide a marker/payload bug behind a silent "no findings".
            _logger.LogWarning(
                ex,
                "FakeAiProvider: không parse được payload Observer ({Length} ký tự) — trả về findings rỗng.",
                userPrompt.Length);
            return """{"findings":[]}""";
        }

        var findings = new List<object>
        {
            new
            {
                type,
                severity,
                title = "Cảnh báo tiến độ (mẫu — FakeAiProvider)",
                message = $"Tín hiệu {type} ở mức {severity}. Đây là dữ liệu mẫu vì chưa cấu hình DeepSeek:ApiKey.",
                taskIds = firstTaskId.HasValue ? new[] { firstTaskId.Value } : [],
                userIds = firstUserId.HasValue ? new[] { firstUserId.Value } : [],
            },
        };

        return JsonSerializer.Serialize(new { findings }, AiOutputJson);
    }

    private static Guid? FirstId(JsonElement parent, string propertyName)
    {
        if (!parent.TryGetProperty(propertyName, out var array) || array.ValueKind != JsonValueKind.Array)
        {
            return null;
        }

        foreach (var item in array.EnumerateArray())
        {
            if (item.ValueKind == JsonValueKind.String && Guid.TryParse(item.GetString(), out var id))
            {
                return id;
            }
        }

        return null;
    }

    /// <summary>
    /// Builds the sample proposal. The <c>summary</c> echoes a short preview of the team lead's
    /// description (not the whole prompt, which also carries board/member context) so a developer
    /// can see which request produced it. The preview is escaped with
    /// <see cref="JsonEncodedText"/> — the result is always valid JSON regardless of input.
    /// </summary>
    private static string BuildProposal(string userPrompt, int taskCount)
    {
        var description = ExtractDescription(userPrompt);
        var preview = Truncate(description, 60);
        var summary = preview.Length == 0
            ? $"Đề xuất mẫu (FakeAiProvider) — không có mô tả. {taskCount} sub-task."
            : $"Đề xuất mẫu (FakeAiProvider) cho mô tả {description.Length} ký tự: {preview}";

        var escapedSummary = JsonEncodedText.Encode(summary, JavaScriptEncoder.Default).ToString();
        var tasks = string.Join(",\n", TaskBlocks.Take(taskCount).Select(block => "    " + block));

        return ProposalTemplate
            .Replace(SummaryPlaceholder, escapedSummary, StringComparison.Ordinal)
            .Replace(TaskPlaceholder, tasks, StringComparison.Ordinal);
    }

    /// <summary>
    /// Pulls the description out of the composed user prompt (SmartSetupPrompts puts it after
    /// <c>"Mô tả công việc của trưởng nhóm:"</c>). Falls back to the whole prompt when the marker
    /// is absent, e.g. when a Phase 5 Observer prompt reuses this provider.
    /// </summary>
    private static string ExtractDescription(string userPrompt)
    {
        var marker = userPrompt.IndexOf(DescriptionMarker, StringComparison.Ordinal);
        if (marker < 0)
        {
            return userPrompt.Trim();
        }

        var start = marker + DescriptionMarker.Length;
        var end = userPrompt.IndexOf(InstructionMarker, start, StringComparison.Ordinal);
        var slice = end < 0 ? userPrompt[start..] : userPrompt[start..end];

        return slice.Trim();
    }

    private static string Truncate(string value, int limit)
        => value.Length <= limit ? value : value[..limit] + "…";
}
