using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.AgentChat;

/// <summary>
/// Clean, PII-free portfolio queries for the Global scope of Unified AI Agent Chat (Phase 17).
/// Strictly scoped to workspaces where <c>userId</c> holds an active membership.
/// </summary>
public sealed class GlobalPortfolioReader
{
    public const int MaxWorkspaces = 30;
    public const int MaxCrossWorkspaceTasks = 25;
    public const int MaxPendingApprovals = 25;

    private readonly TeamNexusDbContext _db;
    private readonly IDashboardService _dashboards;
    private readonly TimeProvider _clock;

    public GlobalPortfolioReader(
        TeamNexusDbContext db,
        IDashboardService dashboards,
        TimeProvider clock)
    {
        _db = db;
        _dashboards = dashboards;
        _clock = clock;
    }

    public async Task<GlobalWorkspacesPortfolioDto> ListMyWorkspacesAsync(
        Guid userId,
        CancellationToken ct = default)
    {
        var memberships = await (
                from member in _db.WorkspaceMembers.AsNoTracking()
                join ws in _db.Workspaces.AsNoTracking() on member.WorkspaceId equals ws.Id
                where member.UserId == userId
                orderby ws.Name
                select new
                {
                    ws.Id,
                    ws.Name,
                    ws.Description,
                    member.Role,
                })
            .Take(MaxWorkspaces)
            .ToListAsync(ct);

        if (memberships.Count == 0)
        {
            return new GlobalWorkspacesPortfolioDto(0, []);
        }

        var items = new List<GlobalWorkspaceSummaryItemDto>(memberships.Count);
        foreach (var item in memberships)
        {
            var dashboard = await _dashboards.GetAsync(item.Id, userId, ct: ct);

            items.Add(new GlobalWorkspaceSummaryItemDto(
                McpPayloadSanitizer.Title(item.Name) ?? "(không tên)",
                McpPayloadSanitizer.Text(item.Description, 200),
                item.Role.ToString(),
                dashboard.Boards.Count,
                dashboard.Summary.TotalTasks,
                dashboard.Summary.DoneTasks,
                dashboard.Summary.OpenTasks,
                dashboard.Summary.OverdueTasks,
                dashboard.Health?.Score ?? 100,
                dashboard.Health?.Band ?? "Tốt"));
        }

        return new GlobalWorkspacesPortfolioDto(items.Count, items);
    }

    public async Task<GlobalCrossWorkspaceTasksDto> GetMyCrossWorkspaceTasksAsync(
        Guid userId,
        bool? overdueOnly,
        int? dueWithinDays,
        string? priority,
        int limit,
        CancellationToken ct = default)
    {
        var now = _clock.GetUtcNow();
        var effectiveLimit = Math.Clamp(limit, 1, MaxCrossWorkspaceTasks);

        var workspaceIds = await _db.WorkspaceMembers
            .AsNoTracking()
            .Where(m => m.UserId == userId)
            .Select(m => m.WorkspaceId)
            .ToListAsync(ct);

        if (workspaceIds.Count == 0)
        {
            return new GlobalCrossWorkspaceTasksDto(0, []);
        }

        TaskPriority? parsedPriority = null;
        if (!string.IsNullOrWhiteSpace(priority)
            && Enum.TryParse<TaskPriority>(priority.Trim(), ignoreCase: true, out var prio))
        {
            parsedPriority = prio;
        }

        var query = _db.Tasks
            .AsNoTracking()
            .Where(t => t.AssigneeId == userId
                        && t.Board != null
                        && workspaceIds.Contains(t.Board.WorkspaceId)
                        && (t.Column == null || !t.Column.IsDone)
                        && t.CompletedAt == null);

        if (overdueOnly == true)
        {
            query = query.Where(t => t.DueDate != null && t.DueDate < now);
        }
        else if (dueWithinDays is > 0 and <= 90)
        {
            var until = now.AddDays(dueWithinDays.Value);
            query = query.Where(t => t.DueDate != null && t.DueDate <= until);
        }

        if (parsedPriority.HasValue)
        {
            query = query.Where(t => t.Priority == parsedPriority.Value);
        }

        var rows = await query
            .OrderBy(t => t.DueDate == null)
            .ThenBy(t => t.DueDate)
            .ThenByDescending(t => t.Priority)
            .ThenByDescending(t => t.UpdatedAt)
            .Take(effectiveLimit)
            .Select(t => new
            {
                t.TaskNumber,
                t.Title,
                WorkspaceName = t.Board!.Workspace!.Name,
                BoardName = t.Board!.Name,
                ColumnName = t.Column!.Name,
                t.Priority,
                t.DueDate,
            })
            .ToListAsync(ct);

        var items = rows
            .Select(r => new GlobalTaskItemDto(
                $"TN-{r.TaskNumber}",
                McpPayloadSanitizer.Title(r.Title) ?? "(không tiêu đề)",
                McpPayloadSanitizer.Title(r.WorkspaceName) ?? "(không tên)",
                McpPayloadSanitizer.Title(r.BoardName) ?? "(không tên)",
                McpPayloadSanitizer.Title(r.ColumnName) ?? "(không rõ cột)",
                r.Priority?.ToString(),
                r.DueDate,
                r.DueDate.HasValue && r.DueDate.Value < now))
            .ToList();

        return new GlobalCrossWorkspaceTasksDto(items.Count, items);
    }

    public async Task<GlobalPendingApprovalsResult> GetMyPendingApprovalsAsync(
        Guid userId,
        int limit,
        CancellationToken ct = default)
    {
        var effectiveLimit = Math.Clamp(limit, 1, MaxPendingApprovals);

        var managedWorkspaces = await (
                from member in _db.WorkspaceMembers.AsNoTracking()
                join ws in _db.Workspaces.AsNoTracking() on member.WorkspaceId equals ws.Id
                where member.UserId == userId
                      && (member.Role == WorkspaceRole.Admin || member.Role == WorkspaceRole.Manager)
                select new { ws.Id, ws.Name })
            .ToDictionaryAsync(w => w.Id, w => w.Name, ct);

        if (managedWorkspaces.Count == 0)
        {
            return new GlobalPendingApprovalsResult(0, [], []);
        }

        var managedWsIds = managedWorkspaces.Keys.ToList();

        var boardMap = await _db.Boards
            .AsNoTracking()
            .Where(b => managedWsIds.Contains(b.WorkspaceId))
            .Select(b => new { b.Id, b.WorkspaceId, b.Name })
            .ToDictionaryAsync(b => b.Id, ct);

        var managedBoardIds = boardMap.Keys.ToList();

        var logs = await _db.AiActionLogs
            .AsNoTracking()
            .Where(log => log.Status == AiActionStatus.Pending
                          && ((log.EntityType == AiEntityTypes.Workspace
                               && log.EntityId != null
                               && managedWsIds.Contains(log.EntityId.Value))
                              || (log.EntityType == AiEntityTypes.Board
                                  && log.EntityId != null
                                  && managedBoardIds.Contains(log.EntityId.Value))
                              || (log.EntityType == AiEntityTypes.Task
                                  && log.EntityId != null
                                  && _db.Tasks.Any(t => t.Id == log.EntityId
                                                        && managedBoardIds.Contains(t.BoardId)))))
            .OrderByDescending(log => log.CreatedAt)
            .Take(effectiveLimit)
            .ToListAsync(ct);

        if (logs.Count == 0)
        {
            return new GlobalPendingApprovalsResult(0, [], []);
        }

        var taskIds = logs
            .Where(l => l.EntityType == AiEntityTypes.Task && l.EntityId.HasValue)
            .Select(l => l.EntityId!.Value)
            .Distinct()
            .ToList();

        var taskLookup = taskIds.Count == 0
            ? new Dictionary<Guid, (long TaskNumber, Guid BoardId)>()
            : (await _db.Tasks
                    .AsNoTracking()
                    .Where(t => taskIds.Contains(t.Id))
                    .Select(t => new { t.Id, t.TaskNumber, t.BoardId })
                    .ToListAsync(ct))
                .ToDictionary(t => t.Id, t => (t.TaskNumber, t.BoardId));

        var summaries = new List<GlobalPendingApprovalItemDto>(logs.Count);
        var cards = new List<AgentInlineActionCardDto>(logs.Count);

        foreach (var log in logs)
        {
            Guid workspaceId = Guid.Empty;
            string? boardName = null;
            string? taskKey = null;

            if (log.EntityType == AiEntityTypes.Workspace && log.EntityId.HasValue)
            {
                workspaceId = log.EntityId.Value;
            }
            else if (log.EntityType == AiEntityTypes.Board && log.EntityId.HasValue
                     && boardMap.TryGetValue(log.EntityId.Value, out var boardInfo))
            {
                workspaceId = boardInfo.WorkspaceId;
                boardName = McpPayloadSanitizer.Title(boardInfo.Name);
            }
            else if (log.EntityType == AiEntityTypes.Task && log.EntityId.HasValue
                     && taskLookup.TryGetValue(log.EntityId.Value, out var taskInfo))
            {
                taskKey = $"TN-{taskInfo.TaskNumber}";
                if (boardMap.TryGetValue(taskInfo.BoardId, out var taskBoard))
                {
                    workspaceId = taskBoard.WorkspaceId;
                    boardName = McpPayloadSanitizer.Title(taskBoard.Name);
                }
            }

            if (workspaceId == Guid.Empty)
            {
                continue;
            }

            var wsName = McpPayloadSanitizer.Title(managedWorkspaces.GetValueOrDefault(workspaceId)) ?? "Workspace";
            var summary = ExtractSummary(log) ?? $"{log.Action} ({wsName})";

            summaries.Add(new GlobalPendingApprovalItemDto(
                log.Id,
                log.Action,
                wsName,
                boardName,
                taskKey,
                summary,
                log.CreatedAt));

            cards.Add(new AgentInlineActionCardDto(
                log.Id,
                log.Action,
                log.Status.ToString(),
                log.EntityType,
                workspaceId,
                taskKey,
                boardName,
                summary,
                CanApprove: true,
                DecidedByName: null,
                DecidedAt: null,
                Preview: ParsePreview(log.AfterSnapshot)));
        }

        return new GlobalPendingApprovalsResult(summaries.Count, summaries, cards);
    }

    public async Task<(Guid WorkspaceId, string WorkspaceName)> ResolveUserWorkspaceAsync(
        Guid userId,
        string workspaceRef,
        CancellationToken ct = default)
    {
        var trimmed = workspaceRef?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            throw new BadRequestException("Thiếu tên hoặc mã Workspace (workspaceRef).");
        }

        if (Guid.TryParse(trimmed, out var workspaceId))
        {
            var byId = await (
                    from member in _db.WorkspaceMembers.AsNoTracking()
                    join ws in _db.Workspaces.AsNoTracking() on member.WorkspaceId equals ws.Id
                    where member.UserId == userId && ws.Id == workspaceId
                    select new { ws.Id, ws.Name })
                .FirstOrDefaultAsync(ct);

            if (byId is not null)
            {
                return (byId.Id, byId.Name);
            }
        }

        var normalized = trimmed.ToLowerInvariant();
        var matches = await (
                from member in _db.WorkspaceMembers.AsNoTracking()
                join ws in _db.Workspaces.AsNoTracking() on member.WorkspaceId equals ws.Id
                where member.UserId == userId && ws.Name.ToLower() == normalized
                select new { ws.Id, ws.Name })
            .Take(2)
            .ToListAsync(ct);

        if (matches.Count == 1)
        {
            return (matches[0].Id, matches[0].Name);
        }

        if (matches.Count > 1)
        {
            throw new BadRequestException(
                $"Bạn có nhiều không gian làm việc trùng tên '{trimmed}'. Hãy chọn rõ không gian hoặc mở trực tiếp workspace đó.");
        }

        var available = await (
                from member in _db.WorkspaceMembers.AsNoTracking()
                join ws in _db.Workspaces.AsNoTracking() on member.WorkspaceId equals ws.Id
                where member.UserId == userId
                orderby ws.Name
                select ws.Name)
            .Take(15)
            .ToListAsync(ct);

        throw new NotFoundException(
            available.Count == 0
                ? "Bạn chưa tham gia không gian làm việc nào."
                : $"Không tìm thấy workspace '{trimmed}'. Các workspace của bạn: {string.Join(", ", available)}.");
    }

    private static string? ExtractSummary(AiActionLog log)
    {
        if (!string.IsNullOrWhiteSpace(log.Basis))
        {
            try
            {
                using var doc = JsonDocument.Parse(log.Basis);
                if (doc.RootElement.ValueKind == JsonValueKind.Object)
                {
                    if (doc.RootElement.TryGetProperty("rationale", out var r) && r.ValueKind == JsonValueKind.String)
                    {
                        return McpPayloadSanitizer.Text(r.GetString(), 200);
                    }
                    if (doc.RootElement.TryGetProperty("summary", out var s) && s.ValueKind == JsonValueKind.String)
                    {
                        return McpPayloadSanitizer.Text(s.GetString(), 200);
                    }
                }
            }
            catch (JsonException)
            {
            }
        }

        return null;
    }

    private static JsonElement? ParsePreview(string? afterSnapshot)
    {
        if (string.IsNullOrWhiteSpace(afterSnapshot))
        {
            return null;
        }

        try
        {
            using var doc = JsonDocument.Parse(afterSnapshot);
            return doc.RootElement.Clone();
        }
        catch (JsonException)
        {
            return null;
        }
    }
}

public sealed record GlobalWorkspaceSummaryItemDto(
    string WorkspaceName,
    string? Description,
    string MyRole,
    int BoardCount,
    int TotalTasks,
    int DoneTasks,
    int OpenTasks,
    int OverdueTasks,
    int HealthScore,
    string HealthBand);

public sealed record GlobalWorkspacesPortfolioDto(
    int Count,
    IReadOnlyList<GlobalWorkspaceSummaryItemDto> Workspaces);

public sealed record GlobalTaskItemDto(
    string TaskKey,
    string Title,
    string WorkspaceName,
    string BoardName,
    string ColumnName,
    string? Priority,
    DateTimeOffset? DueDate,
    bool IsOverdue);

public sealed record GlobalCrossWorkspaceTasksDto(
    int Count,
    IReadOnlyList<GlobalTaskItemDto> Tasks);

public sealed record GlobalPendingApprovalItemDto(
    Guid ActionLogId,
    string Action,
    string WorkspaceName,
    string? BoardName,
    string? TaskKey,
    string Summary,
    DateTimeOffset CreatedAt);

public sealed record GlobalPendingApprovalsResult(
    int Count,
    IReadOnlyList<GlobalPendingApprovalItemDto> Items,
    IReadOnlyList<AgentInlineActionCardDto> ActionCards);
