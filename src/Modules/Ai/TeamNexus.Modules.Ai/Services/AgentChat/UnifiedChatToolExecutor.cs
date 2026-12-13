using System.Diagnostics;
using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ModelContextProtocol;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.DTOs.Mcp;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Ai.Services.Agent;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.AgentChat;

/// <summary>
/// Context bound to one streaming turn of Unified AI Agent Chat.
/// </summary>
public sealed class UnifiedChatExecutionContext
{
    public required Guid UserId { get; init; }
    public required Guid ConversationId { get; init; }
    public required AgentChatScopeType ScopeType { get; init; }
    public Guid? LockedWorkspaceId { get; init; }
    public Guid? LockedBoardId { get; init; }
    public int ProposalsCreatedThisTurn { get; set; }
}

public sealed record UnifiedToolExecutionOutcome(
    string ResultJson,
    AgentToolTraceItemDto TraceItem,
    AgentInlineActionCardDto? ActionCard = null,
    AgentRunInlineCardDto? AgentRunCard = null);

/// <summary>
/// Executes any of the 19 tools available to Unified AI Agent Chat (3 Global + 14 MCP-parity + 2 helpers),
/// reusing <see cref="McpWorkspaceReader"/>, <see cref="McpEntityResolver"/>, <see cref="ITaskTriageService"/>,
/// <see cref="IAiActionService"/>, and <see cref="IAgentRunService"/> with strict RBAC and Accountability.
/// </summary>
public sealed class UnifiedChatToolExecutor
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly TeamNexusDbContext _db;
    private readonly IWorkspaceAccess _access;
    private readonly GlobalPortfolioReader _portfolio;
    private readonly McpWorkspaceReader _reader;
    private readonly McpEntityResolver _resolver;
    private readonly ITaskTriageService _triage;
    private readonly IAiActionService _actions;
    private readonly IAgentRunService _runs;
    private readonly AgentChatOptions _chatOptions;
    private readonly AgentOptions _agentOptions;
    private readonly ILogger<UnifiedChatToolExecutor> _logger;

    public UnifiedChatToolExecutor(
        TeamNexusDbContext db,
        IWorkspaceAccess access,
        GlobalPortfolioReader portfolio,
        McpWorkspaceReader reader,
        McpEntityResolver resolver,
        ITaskTriageService triage,
        IAiActionService actions,
        IAgentRunService runs,
        IOptions<AgentChatOptions> chatOptions,
        IOptions<AgentOptions> agentOptions,
        ILogger<UnifiedChatToolExecutor> logger)
    {
        _db = db;
        _access = access;
        _portfolio = portfolio;
        _reader = reader;
        _resolver = resolver;
        _triage = triage;
        _actions = actions;
        _runs = runs;
        _chatOptions = chatOptions.Value;
        _agentOptions = agentOptions.Value;
        _logger = logger;
    }

    public async Task<UnifiedToolExecutionOutcome> ExecuteAsync(
        UnifiedChatExecutionContext ctx,
        AiToolInvocation invocation,
        CancellationToken ct = default)
    {
        var sw = Stopwatch.StartNew();
        var label = UnifiedChatToolCatalog.GetDisplayLabel(invocation.Name);

        JsonElement args;
        try
        {
            args = string.IsNullOrWhiteSpace(invocation.ArgumentsJson)
                ? JsonDocument.Parse("{}").RootElement
                : JsonDocument.Parse(invocation.ArgumentsJson).RootElement;
        }
        catch (JsonException)
        {
            sw.Stop();
            return FailureOutcome(
                invocation,
                label,
                sw.ElapsedMilliseconds,
                "Tham số công cụ không phải JSON hợp lệ.");
        }

        try
        {
            var outcome = invocation.Name switch
            {
                // ---- Global Portfolio (3) ----------------------------------
                "list_my_workspaces" => await ExecListMyWorkspacesAsync(ctx, invocation, label, sw, ct),
                "get_my_cross_workspace_tasks" => await ExecCrossWorkspaceTasksAsync(ctx, invocation, label, args, sw, ct),
                "get_my_pending_approvals" => await ExecMyPendingApprovalsAsync(ctx, invocation, label, args, sw, ct),

                // ---- Workspace & Board Read + RAG (7) ----------------------
                "get_workspace_summary" => await ExecWorkspaceSummaryAsync(ctx, invocation, label, args, sw, ct),
                "list_boards" => await ExecListBoardsAsync(ctx, invocation, label, args, sw, ct),
                "get_board_overview" => await ExecBoardOverviewAsync(ctx, invocation, label, args, sw, ct),
                "search_tasks" => await ExecSearchTasksAsync(ctx, invocation, label, args, sw, ct),
                "get_task_detail" => await ExecTaskDetailAsync(ctx, invocation, label, args, sw, ct),
                "search_workspace_knowledge" => await ExecSearchKnowledgeAsync(ctx, invocation, label, args, sw, ct),
                "list_pending_actions" => await ExecListPendingActionsAsync(ctx, invocation, label, args, sw, ct),

                // ---- Hybrid AI System-1 (2) --------------------------------
                "triage_task_draft" => await ExecTriageTaskDraftAsync(ctx, invocation, label, args, sw, ct),
                "suggest_task_assignees" => await ExecSuggestAssigneesAsync(ctx, invocation, label, args, sw, ct),

                // ---- Accountability Propose (5) ----------------------------
                "propose_create_subtasks" => await ExecProposeCreateSubtasksAsync(ctx, invocation, label, args, sw, ct),
                "propose_update_task" => await ExecProposeUpdateTaskAsync(ctx, invocation, label, args, sw, ct),
                "propose_move_task" => await ExecProposeMoveTaskAsync(ctx, invocation, label, args, sw, ct),
                "propose_task_comment" => await ExecProposeTaskCommentAsync(ctx, invocation, label, args, sw, ct),
                "propose_knowledge_document" => await ExecProposeKnowledgeDocumentAsync(ctx, invocation, label, args, sw, ct),

                // ---- Async ReAct Agent Execution (2) -----------------------
                "trigger_agent_run" => await ExecTriggerAgentRunAsync(ctx, invocation, label, args, sw, ct),
                "get_agent_run_status" => await ExecGetAgentRunStatusAsync(ctx, invocation, label, args, sw, ct),

                _ => FailureOutcome(invocation, label, sw.ElapsedMilliseconds, $"Công cụ '{invocation.Name}' không được hỗ trợ."),
            };

            return CapResult(outcome, _chatOptions.Effective.MaxToolResultChars);
        }
        catch (Exception ex) when (ex is McpException or BoardModuleException)
        {
            sw.Stop();
            return FailureOutcome(invocation, label, sw.ElapsedMilliseconds, ex.Message);
        }
        catch (OperationCanceledException)
        {
            throw;
        }
        catch (Exception ex)
        {
            sw.Stop();
            _logger.LogWarning(ex, "Unified chat tool {ToolName} failed unexpectedly.", invocation.Name);
            return FailureOutcome(
                invocation,
                label,
                sw.ElapsedMilliseconds,
                "Không thể thực thi công cụ do lỗi hệ thống tạm thời.");
        }
    }

    // ---- Global Tools ------------------------------------------------------

    private async Task<UnifiedToolExecutionOutcome> ExecListMyWorkspacesAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, Stopwatch sw, CancellationToken ct)
    {
        var result = await _portfolio.ListMyWorkspacesAsync(ctx.UserId, ct);
        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Tìm thấy {result.Count} không gian làm việc",
            JsonSerializer.Serialize(result, Json));
    }

    private async Task<UnifiedToolExecutionOutcome> ExecCrossWorkspaceTasksAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var overdueOnly = GetBool(args, "overdueOnly");
        var dueWithinDays = GetInt(args, "dueWithinDays");
        var priority = GetString(args, "priority");
        var limit = GetInt(args, "limit") ?? 15;

        var result = await _portfolio.GetMyCrossWorkspaceTasksAsync(
            ctx.UserId, overdueOnly, dueWithinDays, priority, limit, ct);
        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Tìm thấy {result.Count} thẻ được giao",
            JsonSerializer.Serialize(result, Json));
    }

    private async Task<UnifiedToolExecutionOutcome> ExecMyPendingApprovalsAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var limit = GetInt(args, "limit") ?? 10;
        var result = await _portfolio.GetMyPendingApprovalsAsync(ctx.UserId, limit, ct);
        sw.Stop();
        var firstCard = result.ActionCards.FirstOrDefault();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"{result.Count} đề xuất đang chờ duyệt",
            JsonSerializer.Serialize(new { result.Count, result.Items }, Json),
            actionCard: firstCard);
    }

    // ---- Read & RAG Tools --------------------------------------------------

    private async Task<UnifiedToolExecutionOutcome> ExecWorkspaceSummaryAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var summary = await _reader.ReadSummaryAsync(workspaceId, ctx.UserId, ct);
        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Điểm sức khỏe {summary.Health.Score}/100 ({summary.OpenTasks} thẻ mở)",
            JsonSerializer.Serialize(summary, Json));
    }

    private async Task<UnifiedToolExecutionOutcome> ExecListBoardsAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var boards = await _reader.ReadBoardsAsync(workspaceId, ct);
        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"{boards.Boards.Count} bảng Kanban",
            JsonSerializer.Serialize(boards, Json));
    }

    private async Task<UnifiedToolExecutionOutcome> ExecBoardOverviewAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var boardRef = GetString(args, "boardRef");
        if (string.IsNullOrWhiteSpace(boardRef) && ctx.LockedBoardId.HasValue)
        {
            boardRef = ctx.LockedBoardId.Value.ToString();
        }
        if (string.IsNullOrWhiteSpace(boardRef))
        {
            throw new BadRequestException("Thiếu tên bảng (boardRef).");
        }

        var overview = await _reader.ReadBoardOverviewAsync(workspaceId, boardRef, ct);
        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"{overview.Board}: {overview.TotalTasks} thẻ ({overview.OverdueTasks} quá hạn)",
            JsonSerializer.Serialize(overview, Json));
    }

    private async Task<UnifiedToolExecutionOutcome> ExecSearchTasksAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var boardRef = GetString(args, "boardRef");
        if (string.IsNullOrWhiteSpace(boardRef) && ctx.ScopeType == AgentChatScopeType.Board && ctx.LockedBoardId.HasValue)
        {
            boardRef = ctx.LockedBoardId.Value.ToString();
        }

        var result = await _reader.SearchTasksAsync(
            workspaceId,
            ctx.UserId,
            GetString(args, "query"),
            boardRef,
            GetString(args, "priority"),
            GetBool(args, "isCompleted"),
            GetBool(args, "overdueOnly"),
            GetInt(args, "limit") ?? 10,
            ct);

        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Tìm thấy {result.Count} thẻ",
            JsonSerializer.Serialize(result, Json));
    }

    private async Task<UnifiedToolExecutionOutcome> ExecTaskDetailAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var taskRef = RequireArg(args, "taskRef", "mã thẻ TN-123");
        var detail = await _reader.ReadTaskDetailAsync(workspaceId, taskRef, ct);
        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"{detail.TaskKey}: {McpPayloadSanitizer.Text(detail.Title, 60)}",
            JsonSerializer.Serialize(detail, Json));
    }

    private async Task<UnifiedToolExecutionOutcome> ExecSearchKnowledgeAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var query = RequireArg(args, "query", "nội dung cần tra cứu");
        var topK = GetInt(args, "topK") ?? 5;
        var result = await _reader.SearchKnowledgeAsync(workspaceId, query, topK, ct);
        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Tìm thấy {result.Count} đoạn tri thức liên quan",
            JsonSerializer.Serialize(result, Json));
    }

    private async Task<UnifiedToolExecutionOutcome> ExecListPendingActionsAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var pending = await _reader.ReadPendingActionsAsync(workspaceId, ct);
        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"{pending.Count} đề xuất đang chờ duyệt",
            JsonSerializer.Serialize(pending, Json));
    }

    // ---- Hybrid AI System-1 Tools ------------------------------------------

    private async Task<UnifiedToolExecutionOutcome> ExecTriageTaskDraftAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var boardRef = GetString(args, "boardRef");
        if (string.IsNullOrWhiteSpace(boardRef) && ctx.LockedBoardId.HasValue)
        {
            boardRef = ctx.LockedBoardId.Value.ToString();
        }
        if (string.IsNullOrWhiteSpace(boardRef))
        {
            throw new BadRequestException("Thiếu tên bảng (boardRef).");
        }

        var title = RequireArg(args, "title", "tiêu đề thẻ nháp");
        var description = GetString(args, "description");
        var board = await _resolver.ResolveBoardAsync(workspaceId, boardRef, ct);

        var response = await _triage.TriageAsync(
            board.Id,
            new TaskTriageRequest(title, description),
            ctx.UserId,
            ct);

        sw.Stop();
        var dto = McpTriageResultDto.From(board.Name, title, response);
        return SuccessOutcome(
            inv,
            label,
            sw.ElapsedMilliseconds,
            $"{response.RoutingAdvice} ({Math.Round(response.ConfidenceScore * 100)}%)",
            JsonSerializer.Serialize(dto, Json),
            decisionSource: response.DecisionSource);
    }

    private async Task<UnifiedToolExecutionOutcome> ExecSuggestAssigneesAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var taskRef = RequireArg(args, "taskRef", "mã thẻ TN-123");
        var task = await _resolver.ResolveTaskAsync(workspaceId, taskRef, ct);
        var response = await _triage.SuggestAssigneesAsync(task.BoardId, task.Id, ctx.UserId, ct);

        var candidateIds = response.Candidates.Select(c => c.UserId).ToList();
        var profiles = await _db.WorkspaceMembers
            .AsNoTracking()
            .Where(m => m.WorkspaceId == workspaceId && candidateIds.Contains(m.UserId))
            .Select(m => new { m.UserId, m.PrimaryRole, m.MemberType })
            .ToDictionaryAsync(m => m.UserId, ct);

        var recommended = response.RecommendedUserId is { } recId
            ? response.Candidates.FirstOrDefault(c => c.UserId == recId)?.DisplayName
            : null;

        var dto = new McpAssigneeSuggestionDto(
            $"TN-{task.TaskNumber}",
            McpPayloadSanitizer.Text(recommended, 120),
            response.ConfidenceScore,
            response.RoutingAdvice,
            response.Candidates
                .Select(c => new McpAssigneeCandidateDto(
                    McpPayloadSanitizer.Text(c.DisplayName, 120) ?? "Không rõ",
                    profiles.TryGetValue(c.UserId, out var p) ? McpPayloadSanitizer.Title(p.PrimaryRole) : null,
                    profiles.TryGetValue(c.UserId, out var pt) ? pt.MemberType.ToString() : MemberType.Human.ToString(),
                    c.Probability,
                    McpPayloadSanitizer.Text(c.Reason, 300)))
                .ToList(),
            response.Degraded,
            response.Model,
            response.LatencyMs);

        sw.Stop();
        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            recommended is not null ? $"Gợi ý: {recommended}" : $"Xếp hạng {dto.Candidates.Count} ứng viên",
            JsonSerializer.Serialize(dto, Json));
    }

    // ---- Strict Accountability Propose Tools -------------------------------

    private async Task<UnifiedToolExecutionOutcome> ExecProposeCreateSubtasksAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        EnsureProposalBudget(ctx);
        var (workspaceId, membership) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        if (!IWorkspaceAccess.IsAtLeast(membership.Role, WorkspaceRole.Manager))
        {
            throw new ForbiddenException("Đề xuất tạo hàng loạt thẻ con cần vai trò Manager hoặc Admin.");
        }

        var boardRef = GetString(args, "boardRef");
        if (string.IsNullOrWhiteSpace(boardRef) && ctx.LockedBoardId.HasValue)
        {
            boardRef = ctx.LockedBoardId.Value.ToString();
        }
        if (string.IsNullOrWhiteSpace(boardRef))
        {
            throw new BadRequestException("Thiếu tên bảng (boardRef).");
        }

        var rationale = ValidateRationale(GetString(args, "rationale"));
        var summary = GetString(args, "summary") ?? rationale;
        var board = await _resolver.ResolveBoardAsync(workspaceId, boardRef, ct);

        if (!args.TryGetProperty("tasks", out var tasksElem) || tasksElem.ValueKind != JsonValueKind.Array)
        {
            throw new BadRequestException("Thiếu danh sách tasks cần đề xuất.");
        }

        Guid? sharedColumnId = null;
        var proposals = new List<SmartSetupTaskProposal>();

        foreach (var item in tasksElem.EnumerateArray().Take(10))
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            var title = GetString(item, "title")?.Trim();
            if (string.IsNullOrEmpty(title) || title.Length > 200)
            {
                throw new BadRequestException("Mỗi thẻ con cần tiêu đề 1–200 ký tự.");
            }

            var description = GetString(item, "description")?.Trim();
            if (description is { Length: > 2000 }) description = description[..2000];

            var priority = NormalizePriority(GetString(item, "priority"));

            var labels = new List<SmartSetupLabelSuggestion>();
            if (item.TryGetProperty("labels", out var labelsEl) && labelsEl.ValueKind == JsonValueKind.Array)
            {
                foreach (var lbl in labelsEl.EnumerateArray())
                {
                    var lblName = lbl.ValueKind == JsonValueKind.String ? lbl.GetString()?.Trim() : null;
                    if (!string.IsNullOrEmpty(lblName) && lblName.Length <= 80)
                    {
                        labels.Add(new SmartSetupLabelSuggestion(null, lblName, Exists: false));
                    }
                }
            }

            var colRef = GetString(item, "columnRef");
            if (!string.IsNullOrWhiteSpace(colRef))
            {
                var col = await _resolver.ResolveColumnAsync(board.Id, colRef, ct);
                sharedColumnId ??= col.Id;
                if (sharedColumnId != col.Id)
                {
                    throw new BadRequestException("Các thẻ con trong một đề xuất phải cùng một cột đích.");
                }
            }

            proposals.Add(new SmartSetupTaskProposal(title, description, priority, labels, null));
        }

        if (proposals.Count == 0)
        {
            throw new BadRequestException("Danh sách thẻ con không có phần tử hợp lệ.");
        }

        var request = new ConfirmSmartSetupRequest(rationale, summary, proposals, sharedColumnId);
        var basis = BuildBasis(ctx, inv.Name, rationale, new Dictionary<string, object?>
        {
            ["taskCount"] = proposals.Count,
            ["columnId"] = sharedColumnId,
        });

        var log = await _actions.RequestCreateSubtasksAsync(board.Id, request, ctx.UserId, ct, basis);
        ctx.ProposalsCreatedThisTurn++;
        sw.Stop();

        var canApprove = IWorkspaceAccess.IsAtLeast(membership.Role, WorkspaceRole.Manager);
        var previewJson = JsonSerializer.SerializeToElement(new
        {
            boardName = board.Name,
            taskCount = proposals.Count,
            tasks = proposals.Select(t => new { t.Title, t.Priority }),
        }, Json);

        var card = new AgentInlineActionCardDto(
            log.Id,
            log.Action,
            log.Status,
            log.EntityType,
            workspaceId,
            TaskKey: null,
            BoardName: McpPayloadSanitizer.Title(board.Name),
            Summary: $"Đề xuất tạo {proposals.Count} thẻ trên bảng '{board.Name}'",
            CanApprove: canApprove,
            DecidedByName: null,
            DecidedAt: null,
            Preview: previewJson);

        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Đã tạo đề xuất Pending ({proposals.Count} thẻ)",
            JsonSerializer.Serialize(new { actionLogId = log.Id, status = log.Status, summary = card.Summary }, Json),
            actionCard: card);
    }

    private async Task<UnifiedToolExecutionOutcome> ExecProposeUpdateTaskAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        EnsureProposalBudget(ctx);
        var (workspaceId, membership) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var taskRef = RequireArg(args, "taskRef", "mã thẻ TN-123");
        var rationale = ValidateRationale(GetString(args, "rationale"));

        var title = GetString(args, "title");
        var description = GetString(args, "description");
        var priority = GetString(args, "priority");
        var dueDateRaw = GetString(args, "dueDate");

        if (title is null && description is null && priority is null && dueDateRaw is null)
        {
            throw new BadRequestException("Cần ít nhất một trường để cập nhật (title, description, priority hoặc dueDate).");
        }

        var task = await _resolver.ResolveTaskAsync(workspaceId, taskRef, ct);
        var snapshot = new Dictionary<string, object?>(StringComparer.Ordinal) { ["taskId"] = task.Id };

        if (title is not null)
        {
            var t = title.Trim();
            if (t.Length is < 1 or > 200) throw new BadRequestException("Tiêu đề thẻ phải có 1–200 ký tự.");
            snapshot["title"] = t;
        }
        if (description is not null)
        {
            if (description.Length > 2000) throw new BadRequestException("Mô tả thẻ tối đa 2000 ký tự.");
            snapshot["description"] = description.Trim();
        }
        if (priority is not null)
        {
            snapshot["priority"] = NormalizePriority(priority);
        }
        if (dueDateRaw is not null)
        {
            if (!DateTimeOffset.TryParse(dueDateRaw, CultureInfo.InvariantCulture, DateTimeStyles.RoundtripKind, out var parsedDue))
            {
                throw new BadRequestException($"Hạn chót '{dueDateRaw}' không phải ISO-8601 hợp lệ.");
            }
            snapshot["dueDate"] = parsedDue.ToUniversalTime();
        }

        var afterSnapshot = JsonSerializer.Serialize(snapshot, Json);
        var basis = BuildBasis(ctx, inv.Name, rationale);
        var log = await _actions.RequestUpdateTaskFieldsAsync(task.BoardId, task.Id, afterSnapshot, basis, ctx.UserId, ct);

        ctx.ProposalsCreatedThisTurn++;
        sw.Stop();

        var canApprove = IWorkspaceAccess.IsAtLeast(membership.Role, WorkspaceRole.Manager);
        var card = new AgentInlineActionCardDto(
            log.Id,
            log.Action,
            log.Status,
            log.EntityType,
            workspaceId,
            TaskKey: $"TN-{task.TaskNumber}",
            BoardName: null,
            Summary: $"Cập nhật thẻ TN-{task.TaskNumber}: {rationale}",
            CanApprove: canApprove,
            DecidedByName: null,
            DecidedAt: null,
            Preview: JsonSerializer.SerializeToElement(snapshot, Json));

        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Đề xuất cập nhật TN-{task.TaskNumber} (Pending)",
            JsonSerializer.Serialize(new { actionLogId = log.Id, status = log.Status, taskKey = $"TN-{task.TaskNumber}" }, Json),
            actionCard: card);
    }

    private async Task<UnifiedToolExecutionOutcome> ExecProposeMoveTaskAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        EnsureProposalBudget(ctx);
        var (workspaceId, membership) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var taskRef = RequireArg(args, "taskRef", "mã thẻ TN-123");
        var targetColRef = RequireArg(args, "targetColumnRef", "tên cột đích");
        var rationale = ValidateRationale(GetString(args, "rationale"));

        var task = await _resolver.ResolveTaskAsync(workspaceId, taskRef, ct);
        var target = await _resolver.ResolveColumnAsync(task.BoardId, targetColRef, ct);

        var afterSnapshot = JsonSerializer.Serialize(new { taskId = task.Id, columnId = target.Id }, Json);
        var basis = BuildBasis(ctx, inv.Name, rationale, new Dictionary<string, object?>
        {
            ["targetColumnName"] = target.Name,
            ["targetColumnIsDone"] = target.IsDone,
        });

        var log = await _actions.RequestMoveTaskAsync(task.BoardId, task.Id, afterSnapshot, basis, ctx.UserId, ct);
        ctx.ProposalsCreatedThisTurn++;
        sw.Stop();

        var canApprove = IWorkspaceAccess.IsAtLeast(membership.Role, WorkspaceRole.Manager);
        var preview = JsonSerializer.SerializeToElement(new
        {
            taskKey = $"TN-{task.TaskNumber}",
            targetColumnName = target.Name,
            isDone = target.IsDone,
        }, Json);

        var card = new AgentInlineActionCardDto(
            log.Id,
            log.Action,
            log.Status,
            log.EntityType,
            workspaceId,
            TaskKey: $"TN-{task.TaskNumber}",
            BoardName: null,
            Summary: $"Chuyển TN-{task.TaskNumber} sang cột '{target.Name}'",
            CanApprove: canApprove,
            DecidedByName: null,
            DecidedAt: null,
            Preview: preview);

        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Đề xuất chuyển TN-{task.TaskNumber} → '{target.Name}'",
            JsonSerializer.Serialize(new { actionLogId = log.Id, status = log.Status, taskKey = $"TN-{task.TaskNumber}", targetColumn = target.Name }, Json),
            actionCard: card);
    }

    private async Task<UnifiedToolExecutionOutcome> ExecProposeTaskCommentAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        EnsureProposalBudget(ctx);
        var (workspaceId, membership) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var taskRef = RequireArg(args, "taskRef", "mã thẻ TN-123");
        var content = RequireArg(args, "contentMarkdown", "nội dung bình luận").Trim();
        if (content.Length > 2000)
        {
            content = content[..2000];
        }
        var rationale = ValidateRationale(GetString(args, "rationale"));

        var task = await _resolver.ResolveTaskAsync(workspaceId, taskRef, ct);
        var afterSnapshot = JsonSerializer.Serialize(new { taskId = task.Id, content }, Json);
        var basis = BuildBasis(ctx, inv.Name, rationale, new Dictionary<string, object?> { ["contentLength"] = content.Length });

        var log = await _actions.RequestChatCommentAsync(task.Id, ctx.UserId, afterSnapshot, basis, ct);
        ctx.ProposalsCreatedThisTurn++;
        sw.Stop();

        var canApprove = IWorkspaceAccess.IsAtLeast(membership.Role, WorkspaceRole.Manager);
        var preview = JsonSerializer.SerializeToElement(new
        {
            taskKey = $"TN-{task.TaskNumber}",
            excerpt = McpPayloadSanitizer.Text(content, 240),
        }, Json);

        var card = new AgentInlineActionCardDto(
            log.Id,
            log.Action,
            log.Status,
            log.EntityType,
            workspaceId,
            TaskKey: $"TN-{task.TaskNumber}",
            BoardName: null,
            Summary: $"Thêm bình luận cho TN-{task.TaskNumber}",
            CanApprove: canApprove,
            DecidedByName: null,
            DecidedAt: null,
            Preview: preview);

        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Đề xuất bình luận TN-{task.TaskNumber} (Pending)",
            JsonSerializer.Serialize(new { actionLogId = log.Id, status = log.Status, taskKey = $"TN-{task.TaskNumber}" }, Json),
            actionCard: card);
    }

    private async Task<UnifiedToolExecutionOutcome> ExecProposeKnowledgeDocumentAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        EnsureProposalBudget(ctx);
        var (workspaceId, membership) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        if (!IWorkspaceAccess.IsAtLeast(membership.Role, WorkspaceRole.Manager))
        {
            throw new ForbiddenException("Đề xuất nạp tài liệu vào Kho tri thức cần vai trò Manager hoặc Admin.");
        }

        var title = RequireArg(args, "title", "tiêu đề tài liệu").Trim();
        if (title.Length > 300) title = title[..300];
        var content = RequireArg(args, "contentMarkdown", "nội dung tài liệu");
        var rationale = ValidateRationale(GetString(args, "rationale"));

        var afterSnapshot = JsonSerializer.Serialize(new { title, content }, Json);
        var basis = BuildBasis(ctx, inv.Name, rationale, new Dictionary<string, object?>
        {
            ["titleLength"] = title.Length,
            ["contentLength"] = content.Length,
        });

        var log = await _actions.RequestCreateKnowledgeDocumentAsync(workspaceId, ctx.UserId, afterSnapshot, basis, ct);
        ctx.ProposalsCreatedThisTurn++;
        sw.Stop();

        var preview = JsonSerializer.SerializeToElement(new
        {
            title,
            excerpt = McpPayloadSanitizer.Text(content, 240),
        }, Json);

        var card = new AgentInlineActionCardDto(
            log.Id,
            log.Action,
            log.Status,
            log.EntityType,
            workspaceId,
            TaskKey: null,
            BoardName: null,
            Summary: $"Nạp tài liệu '{title}' vào Kho tri thức",
            CanApprove: true,
            DecidedByName: null,
            DecidedAt: null,
            Preview: preview);

        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Đề xuất nạp tài liệu '{McpPayloadSanitizer.Text(title, 40)}'",
            JsonSerializer.Serialize(new { actionLogId = log.Id, status = log.Status, title }, Json),
            actionCard: card);
    }

    // ---- Async ReAct Agent Execution Tools ---------------------------------

    private async Task<UnifiedToolExecutionOutcome> ExecTriggerAgentRunAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, membership) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        if (!IWorkspaceAccess.IsAtLeast(membership.Role, WorkspaceRole.Manager))
        {
            throw new ForbiddenException("Kích hoạt ReAct Agent Executor cần vai trò Manager hoặc Admin.");
        }

        var taskRef = RequireArg(args, "taskRef", "mã thẻ TN-123");
        var task = await _resolver.ResolveTaskAsync(workspaceId, taskRef, ct);

        var assigneeId = await _db.Tasks
            .AsNoTracking()
            .Where(t => t.Id == task.Id)
            .Select(t => t.AssigneeId)
            .FirstAsync(ct);

        var agentMember = assigneeId is { } candidate
            ? await _db.WorkspaceMembers
                .AsNoTracking()
                .FirstOrDefaultAsync(m => m.WorkspaceId == workspaceId && m.UserId == candidate && m.MemberType == MemberType.AiAgent, ct)
            : null;

        if (agentMember is null)
        {
            throw new BadRequestException(
                $"Thẻ TN-{task.TaskNumber} chưa được gán cho AI Agent Persona nên chưa thể chạy ReAct Agent. Hãy gán người phụ trách là một AI Persona trước.");
        }

        Guid? previousId = null;
        var prevRaw = GetString(args, "previousRunId");
        if (!string.IsNullOrWhiteSpace(prevRaw) && Guid.TryParse(prevRaw.Trim(), out var parsedPrev))
        {
            previousId = parsedPrev;
        }

        var run = await _runs.StartAsync(task.Id, ctx.UserId, previousId, ct);
        var persona = agentMember.PersonaKey ?? PersonaCatalog.GeneralKey;
        var effectiveAgent = _agentOptions.Effective;
        sw.Stop();

        var runCard = new AgentRunInlineCardDto(
            run.Id,
            $"TN-{task.TaskNumber}",
            persona,
            run.Status,
            effectiveAgent.MaxToolCalls,
            effectiveAgent.RunTimeoutSeconds,
            effectiveAgent.MaxRunTokens);

        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Đã kích hoạt ReAct Agent cho TN-{task.TaskNumber}",
            JsonSerializer.Serialize(runCard, Json),
            agentRunCard: runCard);
    }

    private async Task<UnifiedToolExecutionOutcome> ExecGetAgentRunStatusAsync(
        UnifiedChatExecutionContext ctx, AiToolInvocation inv, string label, JsonElement args, Stopwatch sw, CancellationToken ct)
    {
        var (workspaceId, _) = await ResolveScopeWorkspaceAsync(ctx, args, ct);
        var runIdRaw = RequireArg(args, "runId", "GUID lượt chạy Agent");
        if (!Guid.TryParse(runIdRaw, out var runId))
        {
            throw new BadRequestException($"runId '{runIdRaw}' không phải GUID hợp lệ.");
        }

        var runWorkspace = await _db.AgentRuns
            .AsNoTracking()
            .Where(r => r.Id == runId)
            .Select(r => (Guid?)r.WorkspaceId)
            .FirstOrDefaultAsync(ct);

        if (runWorkspace is null || runWorkspace != workspaceId)
        {
            throw new NotFoundException($"Không tìm thấy lượt chạy Agent '{runId}'.");
        }

        var detail = await _runs.GetAsync(runId, ctx.UserId, ct);
        sw.Stop();
        var summaryDto = new
        {
            detail.Run.Id,
            detail.Run.Status,
            detail.Run.StopReason,
            detail.Run.ToolCallCount,
            detail.Run.LlmCallCount,
            detail.Run.TotalTokens,
            detail.Run.AiActionLogId,
            detail.Run.ClarificationQuestion,
            detail.Run.Error,
        };

        return SuccessOutcome(
            inv, label, sw.ElapsedMilliseconds,
            $"Trạng thái: {detail.Run.Status}",
            JsonSerializer.Serialize(summaryDto, Json));
    }

    // ---- Helpers -----------------------------------------------------------

    private async Task<(Guid WorkspaceId, WorkspaceMember Membership)> ResolveScopeWorkspaceAsync(
        UnifiedChatExecutionContext ctx,
        JsonElement args,
        CancellationToken ct)
    {
        Guid workspaceId;
        if (ctx.ScopeType == AgentChatScopeType.Global)
        {
            var wsRef = GetString(args, "workspaceRef");
            if (string.IsNullOrWhiteSpace(wsRef))
            {
                throw new BadRequestException(
                    "Bạn đang ở phạm vi toàn hệ thống (Global) — hãy truyền tham số 'workspaceRef' (tên workspace) để truy vấn cụ thể.");
            }
            (workspaceId, _) = await _portfolio.ResolveUserWorkspaceAsync(ctx.UserId, wsRef, ct);
        }
        else
        {
            workspaceId = ctx.LockedWorkspaceId
                ?? throw new BadRequestException("Thiếu ngữ cảnh workspace cho phiên chat này.");
        }

        var membership = await _access.RequireMemberAsync(workspaceId, ctx.UserId, ct);
        return (workspaceId, membership);
    }

    private void EnsureProposalBudget(UnifiedChatExecutionContext ctx)
    {
        var max = _chatOptions.Effective.MaxChatProposalsPerTurn;
        if (ctx.ProposalsCreatedThisTurn >= max)
        {
            throw new BadRequestException(
                $"Mỗi lượt trả lời chỉ tạo tối đa {max} đề xuất chờ duyệt để Quản lý dễ kiểm soát.");
        }
    }

    private static string BuildBasis(
        UnifiedChatExecutionContext ctx,
        string toolName,
        string rationale,
        IReadOnlyDictionary<string, object?>? extra = null)
    {
        var payload = new Dictionary<string, object?>(StringComparer.Ordinal)
        {
            ["source"] = "agent_chat",
            ["sourceLabel"] = "AI Agent Chat",
            ["toolName"] = toolName,
            ["rationale"] = rationale,
            ["conversationId"] = ctx.ConversationId,
            ["scopeType"] = ctx.ScopeType.ToString(),
        };

        if (extra is not null)
        {
            foreach (var pair in extra)
            {
                payload[pair.Key] = pair.Value;
            }
        }

        return JsonSerializer.Serialize(payload, Json);
    }

    private static string ValidateRationale(string? raw)
    {
        var trimmed = raw?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            throw new BadRequestException("Thiếu lý do đề xuất (rationale).");
        }
        return trimmed.Length <= 500 ? trimmed : trimmed[..500];
    }

    private static string? NormalizePriority(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;
        var trimmed = raw.Trim();
        foreach (var candidate in Enum.GetValues<TaskPriority>())
        {
            if (string.Equals(candidate.ToString(), trimmed, StringComparison.OrdinalIgnoreCase))
            {
                return candidate.ToString();
            }
        }
        throw new BadRequestException($"Mức ưu tiên '{raw}' không hợp lệ (chỉ nhận Low, Medium, High, Urgent).");
    }

    private static UnifiedToolExecutionOutcome SuccessOutcome(
        AiToolInvocation inv,
        string label,
        long durationMs,
        string summary,
        string json,
        string? decisionSource = null,
        AgentInlineActionCardDto? actionCard = null,
        AgentRunInlineCardDto? agentRunCard = null)
        => new(
            json,
            new AgentToolTraceItemDto(
                inv.Id,
                inv.Name,
                label,
                "completed",
                summary,
                Math.Max(0, durationMs),
                decisionSource,
                IsError: false),
            actionCard,
            agentRunCard);

    private static UnifiedToolExecutionOutcome FailureOutcome(
        AiToolInvocation inv,
        string label,
        long durationMs,
        string errorMessage)
        => new(
            JsonSerializer.Serialize(new { error = errorMessage }, Json),
            new AgentToolTraceItemDto(
                inv.Id,
                inv.Name,
                label,
                "error",
                McpPayloadSanitizer.Text(errorMessage, 200),
                Math.Max(0, durationMs),
                DecisionSource: null,
                IsError: true));

    private static UnifiedToolExecutionOutcome CapResult(UnifiedToolExecutionOutcome outcome, int maxChars)
    {
        if (outcome.ResultJson.Length <= maxChars)
        {
            return outcome;
        }

        var truncated = outcome.ResultJson[..maxChars] + "...(truncated)";
        return outcome with { ResultJson = truncated };
    }

    private static string RequireArg(JsonElement obj, string name, string description)
    {
        var val = GetString(obj, name);
        if (string.IsNullOrWhiteSpace(val))
        {
            throw new BadRequestException($"Thiếu tham số '{name}' ({description}).");
        }
        return val.Trim();
    }

    private static string? GetString(JsonElement obj, string name)
    {
        if (obj.ValueKind == JsonValueKind.Object && obj.TryGetProperty(name, out var prop))
        {
            if (prop.ValueKind == JsonValueKind.String) return prop.GetString();
            if (prop.ValueKind == JsonValueKind.Null) return null;
        }
        return null;
    }

    private static bool? GetBool(JsonElement obj, string name)
    {
        if (obj.ValueKind == JsonValueKind.Object && obj.TryGetProperty(name, out var prop))
        {
            if (prop.ValueKind == JsonValueKind.True) return true;
            if (prop.ValueKind == JsonValueKind.False) return false;
        }
        return null;
    }

    private static int? GetInt(JsonElement obj, string name)
    {
        if (obj.ValueKind == JsonValueKind.Object
            && obj.TryGetProperty(name, out var prop)
            && prop.ValueKind == JsonValueKind.Number
            && prop.TryGetInt32(out var val))
        {
            return val;
        }
        return null;
    }
}
