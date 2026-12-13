using System.Runtime.CompilerServices;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.AgentChat;

public interface IUnifiedAgentChatService
{
    string ModelName { get; }

    Task<UnifiedChatBootstrapResponse> GetBootstrapAsync(
        string scopeType,
        Guid? workspaceId,
        Guid? boardId,
        int attachedTaskCount,
        Guid userId,
        CancellationToken ct = default);

    Task<IReadOnlyList<AgentConversationSummaryResponse>> ListConversationsAsync(
        string? scopeType,
        Guid? workspaceId,
        Guid? boardId,
        int take,
        Guid userId,
        CancellationToken ct = default);

    Task<AgentConversationSummaryResponse> CreateConversationAsync(
        CreateConversationRequest request,
        Guid userId,
        CancellationToken ct = default);

    Task<IReadOnlyList<AgentTurnResponse>> GetTurnsAsync(
        Guid conversationId,
        int take,
        Guid userId,
        CancellationToken ct = default);

    Task<AgentConversationSummaryResponse> RenameConversationAsync(
        Guid conversationId,
        string title,
        Guid userId,
        CancellationToken ct = default);

    Task DeleteConversationAsync(
        Guid conversationId,
        Guid userId,
        CancellationToken ct = default);

    Task<AiActionLogResponse> SaveCommentAsync(
        UnifiedSaveCommentRequest request,
        Guid userId,
        CancellationToken ct = default);

    Task<UnifiedPreparedStream> PrepareStreamAsync(
        UnifiedChatStreamRequest request,
        Guid userId,
        CancellationToken ct = default);

    IAsyncEnumerable<string> StreamPreparedAsync(
        UnifiedPreparedStream prepared,
        CancellationToken ct = default);
}

public sealed record UnifiedPreparedStream(
    Guid ConversationId,
    bool IsNewConversation,
    AgentChatScopeType ScopeType,
    Guid? WorkspaceId,
    Guid? BoardId,
    Guid UserId,
    string PersonaKey,
    string UserMessage,
    IReadOnlyList<AgentChatAttachmentResponse> Attachments,
    string SystemPrompt,
    IReadOnlyList<AiChatMessage> HistoryMessages,
    IReadOnlyList<AiToolDefinition> Tools,
    double Temperature,
    int MaxOutputTokens);

public sealed class UnifiedAgentChatService : IUnifiedAgentChatService
{
    public const int DefaultConversationTake = 20;
    public const int MaxConversationTake = 50;
    public const int DefaultTurnTake = 60;
    public const int MaxTurnTake = 150;
    public const int MaxConversationTitleLength = 120;

    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly TeamNexusDbContext _db;
    private readonly IWorkspaceAccess _access;
    private readonly IAiToolStreamingProvider _provider;
    private readonly UnifiedChatToolExecutor _executor;
    private readonly IAiActionService _actions;
    private readonly AgentChatOptions _options;
    private readonly DeepSeekOptions _aiOptions;
    private readonly ILogger<UnifiedAgentChatService> _logger;

    public UnifiedAgentChatService(
        TeamNexusDbContext db,
        IWorkspaceAccess access,
        IAiToolStreamingProvider provider,
        UnifiedChatToolExecutor executor,
        IAiActionService actions,
        IOptions<AgentChatOptions> options,
        IOptions<DeepSeekOptions> aiOptions,
        ILogger<UnifiedAgentChatService> logger)
    {
        _db = db;
        _access = access;
        _provider = provider;
        _executor = executor;
        _actions = actions;
        _options = options.Value;
        _aiOptions = aiOptions.Value;
        _logger = logger;
    }

    private AgentChatEffectiveOptions Effective => _options.Effective;

    public string ModelName => _aiOptions.HasApiKey ? _aiOptions.Model : _provider.GetType().Name;

    // =====================================================================
    // Bootstrap & Conversation CRUD
    // =====================================================================

    public async Task<UnifiedChatBootstrapResponse> GetBootstrapAsync(
        string scopeType,
        Guid? workspaceId,
        Guid? boardId,
        int attachedTaskCount,
        Guid userId,
        CancellationToken ct = default)
    {
        var resolved = await ValidateAndResolveScopeAsync(scopeType, workspaceId, boardId, userId, ct);
        var recent = await ListConversationsCoreAsync(
            resolved.ScopeType, resolved.WorkspaceId, resolved.BoardId, DefaultConversationTake, userId, ct);

        var scopeLabel = resolved.ScopeType switch
        {
            AgentChatScopeType.Global => "Toàn bộ không gian",
            AgentChatScopeType.Workspace => resolved.WorkspaceName ?? "Không gian làm việc",
            AgentChatScopeType.Board => resolved.BoardName ?? "Bảng Kanban",
            _ => "Không gian làm việc",
        };

        var personas = PersonaCatalog.All
            .Select(p => new UnifiedPersonaOptionDto(p.Key, p.DisplayName))
            .ToList();

        var starterPrompts = UnifiedStarterPromptCatalog.ForScope(
            resolved.ScopeType,
            resolved.WorkspaceName,
            resolved.BoardName,
            Math.Max(0, attachedTaskCount));

        return new UnifiedChatBootstrapResponse(
            _options.Enabled,
            ModelName,
            personas,
            Effective.DefaultPersona,
            resolved.ScopeType.ToString(),
            scopeLabel,
            resolved.WorkspaceId,
            resolved.WorkspaceName,
            resolved.BoardId,
            resolved.BoardName,
            resolved.CanApprove,
            starterPrompts,
            recent);
    }

    public async Task<IReadOnlyList<AgentConversationSummaryResponse>> ListConversationsAsync(
        string? scopeType,
        Guid? workspaceId,
        Guid? boardId,
        int take,
        Guid userId,
        CancellationToken ct = default)
    {
        AgentChatScopeType? parsedScope = null;
        Guid? validatedWs = null;
        Guid? validatedBoard = null;

        if (!string.IsNullOrWhiteSpace(scopeType))
        {
            var resolved = await ValidateAndResolveScopeAsync(scopeType, workspaceId, boardId, userId, ct);
            parsedScope = resolved.ScopeType;
            validatedWs = resolved.WorkspaceId;
            validatedBoard = resolved.BoardId;
        }

        return await ListConversationsCoreAsync(
            parsedScope, validatedWs, validatedBoard, take, userId, ct);
    }

    public async Task<AgentConversationSummaryResponse> CreateConversationAsync(
        CreateConversationRequest request,
        Guid userId,
        CancellationToken ct = default)
    {
        EnsureEnabled();
        var resolved = await ValidateAndResolveScopeAsync(
            request.ScopeType, request.WorkspaceId, request.BoardId, userId, ct);

        var persona = ResolvePersona(request.PersonaKey);
        var title = NormalizeTitle(request.Title, fallback: "Cuộc trò chuyện mới");

        var conv = new AgentChatConversation
        {
            UserId = userId,
            ScopeType = resolved.ScopeType,
            WorkspaceId = resolved.WorkspaceId,
            BoardId = resolved.BoardId,
            Title = title,
            PersonaKey = persona,
            LastMessageAt = DateTimeOffset.UtcNow,
        };

        _db.AgentChatConversations.Add(conv);
        await _db.SaveChangesAsync(ct);

        return ToSummary(conv, turnCount: 0);
    }

    public async Task<IReadOnlyList<AgentTurnResponse>> GetTurnsAsync(
        Guid conversationId,
        int take,
        Guid userId,
        CancellationToken ct = default)
    {
        var conv = await RequireOwnedConversationAsync(conversationId, userId, ct);
        await VerifyScopeAccessIfAnyAsync(conv, userId, ct);

        var limit = take <= 0 ? DefaultTurnTake : Math.Clamp(take, 1, MaxTurnTake);

        var rows = await _db.AgentChatTurns
            .AsNoTracking()
            .Where(t => t.ConversationId == conversationId)
            .OrderByDescending(t => t.CreatedAt)
            .ThenByDescending(t => t.Role == AgentChatRole.Assistant)
            .ThenByDescending(t => t.Id)
            .Take(limit)
            .ToListAsync(ct);

        rows.Reverse();

        var parsedCardsPerTurn = new Dictionary<Guid, List<AgentInlineActionCardDto>>();
        var allActionLogIds = new HashSet<Guid>();

        foreach (var row in rows)
        {
            var cards = DeserializeList<AgentInlineActionCardDto>(row.ActionCards);
            parsedCardsPerTurn[row.Id] = cards;
            foreach (var card in cards)
            {
                if (card.ActionLogId != Guid.Empty)
                {
                    allActionLogIds.Add(card.ActionLogId);
                }
            }
        }

        // Hydrate live status & approval permission from ai_action_logs
        var liveLogs = new Dictionary<Guid, (string Status, string? DecidedByName, DateTimeOffset? DecidedAt)>();
        var managedWorkspaceIds = new HashSet<Guid>();

        if (allActionLogIds.Count > 0)
        {
            var logs = await _db.AiActionLogs
                .AsNoTracking()
                .Where(l => allActionLogIds.Contains(l.Id))
                .Select(l => new { l.Id, l.Status, l.DecidedByUserId, l.DecidedAt })
                .ToListAsync(ct);

            var deciderIds = logs.Where(l => l.DecidedByUserId.HasValue).Select(l => l.DecidedByUserId!.Value).Distinct().ToList();
            var deciderNames = deciderIds.Count == 0
                ? new Dictionary<Guid, string>()
                : await _db.Users.AsNoTracking().Where(u => deciderIds.Contains(u.Id))
                    .ToDictionaryAsync(u => u.Id, u => u.DisplayName, ct);

            foreach (var log in logs)
            {
                var deciderName = log.DecidedByUserId.HasValue
                    ? deciderNames.GetValueOrDefault(log.DecidedByUserId.Value)
                    : null;
                liveLogs[log.Id] = (log.Status.ToString(), deciderName, log.DecidedAt);
            }

            managedWorkspaceIds = (await _db.WorkspaceMembers
                    .AsNoTracking()
                    .Where(m => m.UserId == userId
                                && (m.Role == WorkspaceRole.Admin || m.Role == WorkspaceRole.Manager))
                    .Select(m => m.WorkspaceId)
                    .ToListAsync(ct))
                .ToHashSet();
        }

        var result = new List<AgentTurnResponse>(rows.Count);
        foreach (var row in rows)
        {
            var attachments = DeserializeList<AgentChatAttachmentResponse>(row.Attachments);
            var toolTrace = DeserializeList<AgentToolTraceItemDto>(row.ToolTrace);
            var rawCards = parsedCardsPerTurn[row.Id];

            var hydratedCards = rawCards.Select(card =>
            {
                var canApprove = managedWorkspaceIds.Contains(card.WorkspaceId);
                if (liveLogs.TryGetValue(card.ActionLogId, out var live))
                {
                    return card with
                    {
                        Status = live.Status,
                        DecidedByName = live.DecidedByName,
                        DecidedAt = live.DecidedAt,
                        CanApprove = canApprove,
                    };
                }
                return card with { CanApprove = canApprove };
            }).ToList();

            var content = row.Role == AgentChatRole.Assistant
                ? AiChatAnswerSanitizer.RedactIdentifiers(row.Content)
                : row.Content;

            result.Add(new AgentTurnResponse(
                row.Id,
                row.Role == AgentChatRole.User ? "user" : "assistant",
                content,
                row.PersonaKey,
                attachments,
                toolTrace,
                hydratedCards,
                row.CreatedAt));
        }

        return result;
    }

    public async Task<AgentConversationSummaryResponse> RenameConversationAsync(
        Guid conversationId,
        string title,
        Guid userId,
        CancellationToken ct = default)
    {
        var conv = await RequireOwnedConversationAsync(conversationId, userId, ct);
        var normalized = NormalizeTitle(title, fallback: string.Empty);
        if (string.IsNullOrEmpty(normalized))
        {
            throw new BadRequestException("Tiêu đề cuộc trò chuyện không được để trống.");
        }

        conv.Title = normalized;
        await _db.SaveChangesAsync(ct);

        var count = await _db.AgentChatTurns.CountAsync(t => t.ConversationId == conv.Id, ct);
        return ToSummary(conv, count);
    }

    public async Task DeleteConversationAsync(
        Guid conversationId,
        Guid userId,
        CancellationToken ct = default)
    {
        var conv = await RequireOwnedConversationAsync(conversationId, userId, ct);
        _db.AgentChatConversations.Remove(conv);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<AiActionLogResponse> SaveCommentAsync(
        UnifiedSaveCommentRequest request,
        Guid userId,
        CancellationToken ct = default)
    {
        EnsureEnabled();

        if (request.TaskId == Guid.Empty)
        {
            throw new BadRequestException("Thiếu mã thẻ để lưu bình luận.");
        }

        var content = request.Content?.Trim();
        if (string.IsNullOrEmpty(content))
        {
            throw new BadRequestException("Nội dung bình luận không được để trống.");
        }

        var maxChars = Effective.MaxAnswerChars;
        if (content.Length > maxChars)
        {
            throw new BadRequestException($"Nội dung bình luận tối đa {maxChars} ký tự (nhận {content.Length}).");
        }

        var task = await _db.Tasks
            .AsNoTracking()
            .Where(t => t.Id == request.TaskId)
            .Select(t => new { t.Id, t.BoardId, WorkspaceId = t.Board!.WorkspaceId })
            .FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Không tìm thấy thẻ công việc.");

        await _access.RequireMemberAsync(task.WorkspaceId, userId, ct);

        var afterSnapshot = JsonSerializer.Serialize(new { taskId = task.Id, content }, Json);
        var basis = JsonSerializer.Serialize(new
        {
            source = "agent_chat",
            sourceLabel = "AI Agent Chat",
            toolName = "save_comment",
            taskId = task.Id,
            contentLength = content.Length,
            requestedAt = DateTimeOffset.UtcNow,
        }, Json);

        return await _actions.RequestChatCommentAsync(task.Id, userId, afterSnapshot, basis, ct);
    }

    // =====================================================================
    // Streaming + Tool-Calling Loop
    // =====================================================================

    public async Task<UnifiedPreparedStream> PrepareStreamAsync(
        UnifiedChatStreamRequest request,
        Guid userId,
        CancellationToken ct = default)
    {
        EnsureEnabled();

        var userMessage = request.Message?.Trim();
        if (string.IsNullOrEmpty(userMessage))
        {
            throw new BadRequestException("Tin nhắn không được để trống.");
        }

        var effective = Effective;
        if (userMessage.Length > effective.MaxMessageChars)
        {
            throw new BadRequestException($"Tin nhắn tối đa {effective.MaxMessageChars} ký tự.");
        }

        var resolved = await ValidateAndResolveScopeAsync(
            request.ScopeType, request.WorkspaceId, request.BoardId, userId, ct);

        var personaKey = ResolvePersona(request.Persona);

        AgentChatConversation conv;
        var isNewConversation = false;

        if (request.ConversationId is { } existingId && existingId != Guid.Empty)
        {
            conv = await RequireOwnedConversationAsync(existingId, userId, ct);
            if (conv.ScopeType != resolved.ScopeType
                || conv.WorkspaceId != resolved.WorkspaceId
                || conv.BoardId != resolved.BoardId)
            {
                throw new BadRequestException("Phiên hội thoại không khớp với ngữ cảnh hiện tại.");
            }
            conv.PersonaKey = personaKey;
        }
        else
        {
            conv = new AgentChatConversation
            {
                UserId = userId,
                ScopeType = resolved.ScopeType,
                WorkspaceId = resolved.WorkspaceId,
                BoardId = resolved.BoardId,
                Title = DeriveTitleFromPrompt(userMessage),
                PersonaKey = personaKey,
                LastMessageAt = DateTimeOffset.UtcNow,
            };
            _db.AgentChatConversations.Add(conv);
            await _db.SaveChangesAsync(ct);
            isNewConversation = true;
        }

        // Load attached tasks only in Board scope
        var attachments = new List<AgentChatAttachmentResponse>();
        var promptTasks = new List<UnifiedPromptTaskContext>();
        IReadOnlyList<AgentChatContextColumn>? boardColumns = null;

        if (resolved.ScopeType == AgentChatScopeType.Board && resolved.BoardId.HasValue)
        {
            var cols = await _db.BoardColumns
                .AsNoTracking()
                .Where(c => c.BoardId == resolved.BoardId.Value)
                .OrderBy(c => c.Position)
                .Select(c => new AgentChatContextColumn(c.Id, c.Name, c.IsDone))
                .ToListAsync(ct);
            boardColumns = cols;

            var attachIds = (request.AttachedTaskIds ?? [])
                .Where(a => a is not null && a.TaskId != Guid.Empty)
                .Select(a => a.TaskId)
                .Distinct()
                .ToList();

            if (attachIds.Count > effective.MaxAttachedTasks)
            {
                throw new BadRequestException($"Chỉ được gắn tối đa {effective.MaxAttachedTasks} thẻ.");
            }

            if (attachIds.Count > 0)
            {
                var tasks = await _db.Tasks
                    .AsNoTracking()
                    .Where(t => attachIds.Contains(t.Id) && t.BoardId == resolved.BoardId.Value)
                    .Select(t => new
                    {
                        t.Id,
                        t.TaskNumber,
                        t.Title,
                        ColumnName = t.Column!.Name,
                        t.Priority,
                    })
                    .ToListAsync(ct);

                if (tasks.Count != attachIds.Count)
                {
                    throw new BadRequestException("Có thẻ đính kèm không thuộc bảng này hoặc đã bị xóa.");
                }

                foreach (var t in tasks)
                {
                    attachments.Add(new AgentChatAttachmentResponse(t.Id, t.Title));
                    promptTasks.Add(new UnifiedPromptTaskContext(
                        t.Id,
                        $"TN-{t.TaskNumber}",
                        t.Title,
                        t.ColumnName,
                        t.Priority?.ToString()));
                }
            }
        }

        // Load recent conversation history for LLM replay
        var recentTurns = await _db.AgentChatTurns
            .AsNoTracking()
            .Where(t => t.ConversationId == conv.Id)
            .OrderByDescending(t => t.CreatedAt)
            .ThenByDescending(t => t.Role == AgentChatRole.Assistant)
            .ThenByDescending(t => t.Id)
            .Take(Math.Min(16, effective.MaxHistoryMessages))
            .ToListAsync(ct);
        recentTurns.Reverse();

        var history = new List<AiChatMessage>(recentTurns.Count + 1);
        var charBudget = effective.MaxHistoryChars;
        var usedChars = userMessage.Length;

        foreach (var turn in recentTurns)
        {
            if (usedChars + turn.Content.Length > charBudget)
            {
                break;
            }
            usedChars += turn.Content.Length;
            history.Add(new AiChatMessage(
                turn.Role == AgentChatRole.User ? "user" : "assistant",
                turn.Content));
        }

        history.Add(new AiChatMessage("user", userMessage));

        var systemPrompt = UnifiedAgentChatPrompts.BuildSystemPrompt(
            resolved.ScopeType,
            personaKey,
            resolved.WorkspaceName,
            resolved.BoardName,
            boardColumns,
            promptTasks);

        var tools = UnifiedChatToolCatalog.GetToolsForScope(resolved.ScopeType);

        return new UnifiedPreparedStream(
            conv.Id,
            isNewConversation,
            resolved.ScopeType,
            resolved.WorkspaceId,
            resolved.BoardId,
            userId,
            personaKey,
            userMessage,
            attachments,
            systemPrompt,
            history,
            tools,
            effective.Temperature,
            effective.MaxOutputTokens);
    }

    public async IAsyncEnumerable<string> StreamPreparedAsync(
        UnifiedPreparedStream prepared,
        [EnumeratorCancellation] CancellationToken ct = default)
    {
        ArgumentNullException.ThrowIfNull(prepared);

        var effective = Effective;
        using var turnCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
        turnCts.CancelAfter(TimeSpan.FromSeconds(effective.TurnTimeoutSeconds));
        var token = turnCts.Token;

        yield return Frame("meta", new
        {
            conversationId = prepared.ConversationId,
            isNewConversation = prepared.IsNewConversation,
            scopeType = prepared.ScopeType.ToString(),
            workspaceId = prepared.WorkspaceId,
            boardId = prepared.BoardId,
            persona = prepared.PersonaKey,
            model = ModelName,
        });

        var messages = new List<AiChatMessage>(prepared.HistoryMessages);
        var toolTrace = new List<AgentToolTraceItemDto>();
        var actionCards = new List<AgentInlineActionCardDto>();

        var execContext = new UnifiedChatExecutionContext
        {
            UserId = prepared.UserId,
            ConversationId = prepared.ConversationId,
            ScopeType = prepared.ScopeType,
            LockedWorkspaceId = prepared.WorkspaceId,
            LockedBoardId = prepared.BoardId,
        };

        var answer = new StringBuilder();
        var totalPromptTokens = 0;
        var totalCompletionTokens = 0;
        var hasTokens = false;
        string? streamError = null;
        var totalToolCalls = 0;

        for (var round = 0; round < effective.MaxToolRoundsPerTurn; round++)
        {
            var chatRequest = new AiChatRequest(
                prepared.SystemPrompt,
                messages,
                prepared.Tools,
                prepared.Temperature,
                prepared.MaxOutputTokens);

            var roundText = new StringBuilder();
            IReadOnlyList<AiToolInvocation>? completedCalls = null;

            var enumerator = _provider.StreamChatAsync(chatRequest, token).GetAsyncEnumerator(token);
            try
            {
                while (true)
                {
                    AiToolStreamChunk chunk;
                    try
                    {
                        if (!await enumerator.MoveNextAsync())
                        {
                            break;
                        }
                        chunk = enumerator.Current;
                    }
                    catch (AiProviderException ex)
                    {
                        _logger.LogWarning(ex, "Unified agent chat provider failed for conversation {ConversationId}.", prepared.ConversationId);
                        streamError = ex.Message;
                        break;
                    }
                    catch (OperationCanceledException) when (!ct.IsCancellationRequested && turnCts.IsCancellationRequested)
                    {
                        streamError = $"Phiên xử lý vượt quá giới hạn {effective.TurnTimeoutSeconds}s.";
                        break;
                    }

                    if (chunk.TextDelta is { Length: > 0 } delta)
                    {
                        roundText.Append(delta);
                        answer.Append(delta);
                        yield return AiChatSseWriter.Delta(delta);
                    }

                    if (chunk.Done)
                    {
                        if (chunk.PromptTokens.HasValue)
                        {
                            totalPromptTokens += chunk.PromptTokens.Value;
                            hasTokens = true;
                        }
                        if (chunk.CompletionTokens.HasValue)
                        {
                            totalCompletionTokens += chunk.CompletionTokens.Value;
                            hasTokens = true;
                        }
                        completedCalls = chunk.CompletedToolCalls;
                        break;
                    }
                }
            }
            finally
            {
                await enumerator.DisposeAsync();
            }

            if (streamError is not null)
            {
                yield return AiChatSseWriter.Error(streamError);
                yield break;
            }

            if (completedCalls is null || completedCalls.Count == 0)
            {
                break;
            }

            // Append assistant tool-call message
            messages.Add(new AiChatMessage(
                "assistant",
                roundText.Length > 0 ? roundText.ToString() : null,
                ToolCalls: completedCalls));

            // Execute each tool call and emit live SSE telemetry + inline cards
            foreach (var call in completedCalls)
            {
                if (totalToolCalls >= effective.MaxToolCallsPerTurn)
                {
                    var cappedMsg = JsonSerializer.Serialize(new
                    {
                        error = $"Đã đạt giới hạn {effective.MaxToolCallsPerTurn} công cụ trong một lượt hỏi. Hãy tổng hợp kết quả hiện có."
                    }, Json);
                    messages.Add(new AiChatMessage("tool", cappedMsg, ToolCallId: call.Id, Name: call.Name));
                    continue;
                }

                totalToolCalls++;
                var label = UnifiedChatToolCatalog.GetDisplayLabel(call.Name);

                yield return Frame("tool_start", new
                {
                    callId = call.Id,
                    name = call.Name,
                    label,
                });

                var outcome = await _executor.ExecuteAsync(execContext, call, token);
                toolTrace.Add(outcome.TraceItem);

                yield return Frame("tool_result", outcome.TraceItem);

                if (outcome.ActionCard is not null)
                {
                    actionCards.Add(outcome.ActionCard);
                    yield return Frame("action_card", outcome.ActionCard);
                }

                if (outcome.AgentRunCard is not null)
                {
                    yield return Frame("agent_run", outcome.AgentRunCard);
                }

                messages.Add(new AiChatMessage(
                    "tool",
                    outcome.ResultJson,
                    ToolCallId: call.Id,
                    Name: call.Name));
            }
        }

        var visibleAnswer = AiChatAnswerSanitizer.RedactIdentifiers(answer.ToString().Trim());
        if (string.IsNullOrWhiteSpace(visibleAnswer) && actionCards.Count > 0)
        {
            visibleAnswer = "Đã tạo đề xuất hành động bên dưới. Vui lòng xem xét và phê duyệt khi sẵn sàng.";
            yield return AiChatSseWriter.Delta(visibleAnswer);
        }

        var persistedAssistantTurnId = await PersistTurnPairBestEffortAsync(
            prepared,
            visibleAnswer,
            toolTrace,
            actionCards,
            hasTokens ? totalPromptTokens : null,
            hasTokens ? totalCompletionTokens : null,
            ct);

        yield return Frame("done", new
        {
            conversationId = prepared.ConversationId,
            turnId = persistedAssistantTurnId,
            answer = visibleAnswer,
            promptTokens = hasTokens ? (int?)totalPromptTokens : null,
            completionTokens = hasTokens ? (int?)totalCompletionTokens : null,
            toolTrace,
            actionCards,
        });
    }

    // =====================================================================
    // Private Helpers
    // =====================================================================

    private async Task<Guid?> PersistTurnPairBestEffortAsync(
        UnifiedPreparedStream prepared,
        string assistantAnswer,
        IReadOnlyList<AgentToolTraceItemDto> toolTrace,
        IReadOnlyList<AgentInlineActionCardDto> actionCards,
        int? promptTokens,
        int? completionTokens,
        CancellationToken ct)
    {
        try
        {
            var effective = Effective;
            var userText = Cap(prepared.UserMessage, effective.MaxMessageChars);
            var assistantText = Cap(assistantAnswer, effective.MaxMessageChars);

            var attachmentsJson = prepared.Attachments.Count > 0
                ? JsonSerializer.Serialize(prepared.Attachments, Json)
                : null;
            var traceJson = toolTrace.Count > 0
                ? JsonSerializer.Serialize(toolTrace, Json)
                : null;
            var cardsJson = actionCards.Count > 0
                ? JsonSerializer.Serialize(actionCards, Json)
                : null;

            var userTurn = new AgentChatTurn
            {
                ConversationId = prepared.ConversationId,
                UserId = prepared.UserId,
                Role = AgentChatRole.User,
                Content = userText,
                PersonaKey = prepared.PersonaKey,
                Attachments = attachmentsJson,
            };

            var assistantTurn = new AgentChatTurn
            {
                ConversationId = prepared.ConversationId,
                UserId = null,
                Role = AgentChatRole.Assistant,
                Content = assistantText,
                PersonaKey = prepared.PersonaKey,
                Attachments = attachmentsJson,
                ToolTrace = traceJson,
                ActionCards = cardsJson,
                PromptTokens = promptTokens,
                CompletionTokens = completionTokens,
            };

            _db.AgentChatTurns.AddRange(userTurn, assistantTurn);

            var conv = await _db.AgentChatConversations
                .FirstOrDefaultAsync(c => c.Id == prepared.ConversationId, ct);

            if (conv is not null)
            {
                conv.LastMessageAt = DateTimeOffset.UtcNow;
                if (prepared.IsNewConversation || conv.Title == "Cuộc trò chuyện mới")
                {
                    conv.Title = DeriveTitleFromPrompt(prepared.UserMessage);
                }
            }

            await _db.SaveChangesAsync(ct);
            return assistantTurn.Id;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "Failed to persist unified chat turns for conversation {ConversationId}.",
                prepared.ConversationId);
            return null;
        }
    }

    private async Task<IReadOnlyList<AgentConversationSummaryResponse>> ListConversationsCoreAsync(
        AgentChatScopeType? scopeType,
        Guid? workspaceId,
        Guid? boardId,
        int take,
        Guid userId,
        CancellationToken ct)
    {
        var limit = take <= 0 ? DefaultConversationTake : Math.Clamp(take, 1, MaxConversationTake);

        var query = _db.AgentChatConversations
            .AsNoTracking()
            .Where(c => c.UserId == userId);

        if (scopeType.HasValue)
        {
            query = query.Where(c => c.ScopeType == scopeType.Value);
            if (scopeType.Value == AgentChatScopeType.Workspace && workspaceId.HasValue)
            {
                query = query.Where(c => c.WorkspaceId == workspaceId.Value);
            }
            else if (scopeType.Value == AgentChatScopeType.Board && boardId.HasValue)
            {
                query = query.Where(c => c.BoardId == boardId.Value);
            }
        }

        var conversations = await query
            .OrderByDescending(c => c.LastMessageAt)
            .ThenByDescending(c => c.Id)
            .Take(limit)
            .ToListAsync(ct);

        if (conversations.Count == 0)
        {
            return [];
        }

        var ids = conversations.Select(c => c.Id).ToList();
        var counts = await _db.AgentChatTurns
            .AsNoTracking()
            .Where(t => ids.Contains(t.ConversationId))
            .GroupBy(t => t.ConversationId)
            .Select(g => new { ConversationId = g.Key, Count = g.Count() })
            .ToDictionaryAsync(x => x.ConversationId, x => x.Count, ct);

        return conversations
            .Select(c => ToSummary(c, counts.GetValueOrDefault(c.Id)))
            .ToList();
    }

    private async Task<ResolvedScopeInfo> ValidateAndResolveScopeAsync(
        string? rawScopeType,
        Guid? workspaceId,
        Guid? boardId,
        Guid userId,
        CancellationToken ct)
    {
        if (!Enum.TryParse<AgentChatScopeType>(rawScopeType?.Trim(), ignoreCase: true, out var scope))
        {
            throw new BadRequestException("ScopeType không hợp lệ. Chỉ nhận Global, Workspace hoặc Board.");
        }

        if (scope == AgentChatScopeType.Global)
        {
            if (workspaceId.HasValue || boardId.HasValue)
            {
                throw new BadRequestException("Phạm vi Global không đi kèm workspaceId hoặc boardId.");
            }

            var isAnyManager = await _db.WorkspaceMembers
                .AsNoTracking()
                .AnyAsync(m => m.UserId == userId
                               && (m.Role == WorkspaceRole.Admin || m.Role == WorkspaceRole.Manager), ct);

            return new ResolvedScopeInfo(scope, null, null, null, null, isAnyManager);
        }

        if (scope == AgentChatScopeType.Workspace)
        {
            if (!workspaceId.HasValue || workspaceId.Value == Guid.Empty)
            {
                throw new BadRequestException("Phạm vi Workspace yêu cầu workspaceId.");
            }
            if (boardId.HasValue)
            {
                throw new BadRequestException("Phạm vi Workspace không nhận boardId.");
            }

            var membership = await _access.RequireMemberAsync(workspaceId.Value, userId, ct);
            var wsName = await _db.Workspaces
                .AsNoTracking()
                .Where(w => w.Id == workspaceId.Value)
                .Select(w => w.Name)
                .FirstOrDefaultAsync(ct) ?? throw new NotFoundException("Không tìm thấy không gian làm việc.");

            return new ResolvedScopeInfo(
                scope,
                workspaceId.Value,
                wsName,
                null,
                null,
                IWorkspaceAccess.IsAtLeast(membership.Role, WorkspaceRole.Manager));
        }

        // Scope == Board
        if (!boardId.HasValue || boardId.Value == Guid.Empty)
        {
            throw new BadRequestException("Phạm vi Board yêu cầu boardId.");
        }

        var board = await _db.Boards
            .AsNoTracking()
            .Where(b => b.Id == boardId.Value)
            .Select(b => new { b.Id, b.Name, b.WorkspaceId, WorkspaceName = b.Workspace!.Name })
            .FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("Không tìm thấy bảng Kanban.");

        if (workspaceId.HasValue && workspaceId.Value != board.WorkspaceId)
        {
            throw new NotFoundException("Bảng không thuộc không gian làm việc này.");
        }

        var boardMembership = await _access.RequireMemberAsync(board.WorkspaceId, userId, ct);

        return new ResolvedScopeInfo(
            scope,
            board.WorkspaceId,
            board.WorkspaceName,
            board.Id,
            board.Name,
            IWorkspaceAccess.IsAtLeast(boardMembership.Role, WorkspaceRole.Manager));
    }

    private async Task<AgentChatConversation> RequireOwnedConversationAsync(
        Guid conversationId,
        Guid userId,
        CancellationToken ct)
    {
        var conv = await _db.AgentChatConversations
            .FirstOrDefaultAsync(c => c.Id == conversationId && c.UserId == userId, ct);

        return conv ?? throw new NotFoundException("Không tìm thấy cuộc trò chuyện.");
    }

    private async Task VerifyScopeAccessIfAnyAsync(
        AgentChatConversation conv,
        Guid userId,
        CancellationToken ct)
    {
        if (conv.ScopeType == AgentChatScopeType.Workspace && conv.WorkspaceId.HasValue)
        {
            await _access.RequireMemberAsync(conv.WorkspaceId.Value, userId, ct);
        }
        else if (conv.ScopeType == AgentChatScopeType.Board && conv.BoardId.HasValue)
        {
            var boardWs = await _db.Boards
                .AsNoTracking()
                .Where(b => b.Id == conv.BoardId.Value)
                .Select(b => (Guid?)b.WorkspaceId)
                .FirstOrDefaultAsync(ct)
                ?? throw new NotFoundException("Bảng của cuộc trò chuyện này không còn tồn tại.");

            await _access.RequireMemberAsync(boardWs, userId, ct);
        }
    }

    private void EnsureEnabled()
    {
        if (!_options.Enabled)
        {
            throw new AgentChatDisabledException();
        }
    }

    private string ResolvePersona(string? persona)
    {
        if (string.IsNullOrWhiteSpace(persona))
        {
            return Effective.DefaultPersona;
        }

        return PersonaCatalog.Canonical(persona)
            ?? throw new BadRequestException($"Persona '{persona}' không hợp lệ.");
    }

    private static string Frame(string eventName, object payload)
        => AiChatSseWriter.Frame(eventName, JsonSerializer.Serialize(payload, Json));

    private static string DeriveTitleFromPrompt(string prompt)
    {
        var oneLine = prompt.ReplaceLineEndings(" ").Trim();
        if (oneLine.Length <= 64)
        {
            return oneLine;
        }
        return oneLine[..64].TrimEnd() + "…";
    }

    private static string NormalizeTitle(string? raw, string fallback)
    {
        var trimmed = raw?.ReplaceLineEndings(" ").Trim() ?? string.Empty;
        if (trimmed.Length == 0) return fallback;
        return trimmed.Length <= MaxConversationTitleLength ? trimmed : trimmed[..MaxConversationTitleLength];
    }

    private static string Cap(string value, int max)
        => value.Length <= max ? value : value[..max];

    private static AgentConversationSummaryResponse ToSummary(AgentChatConversation c, int turnCount)
        => new(
            c.Id,
            c.ScopeType.ToString(),
            c.WorkspaceId,
            c.BoardId,
            c.Title,
            c.PersonaKey,
            c.LastMessageAt,
            turnCount);

    private static List<T> DeserializeList<T>(string? json)
    {
        if (string.IsNullOrWhiteSpace(json))
        {
            return [];
        }

        try
        {
            return JsonSerializer.Deserialize<List<T>>(json, Json) ?? [];
        }
        catch (JsonException)
        {
            return [];
        }
    }

    private sealed record ResolvedScopeInfo(
        AgentChatScopeType ScopeType,
        Guid? WorkspaceId,
        string? WorkspaceName,
        Guid? BoardId,
        string? BoardName,
        bool CanApprove);
}
