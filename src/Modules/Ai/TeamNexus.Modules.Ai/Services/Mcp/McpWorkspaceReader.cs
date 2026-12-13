using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using ModelContextProtocol;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.DTOs.Mcp;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Modules.Ai.Services.Knowledge;
using TeamNexus.Modules.Board.DTOs;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Tầng đọc dùng chung cho MCP Tools **và** MCP Resources (Giai đoạn 16.2).
/// <para>
/// <b>Vì sao tách khỏi tool:</b> tool và resource trả cùng một sự thật dưới hai hình thức (JSON tool result
/// và JSON resource). Nếu mỗi bên tự viết truy vấn, chúng sẽ lệch nhau ở lần sửa đầu tiên — và người dùng
/// sẽ thấy hai câu trả lời khác nhau cho cùng một câu hỏi tuỳ kênh. Toàn bộ logic đọc nằm ở đây; tool/resource
/// chỉ kiểm tra scope rồi serialise.
/// </para>
/// <para>
/// <b>Bất biến:</b> mọi truy vấn đều scoped bằng <c>workspaceId</c> của token; mọi văn bản rời khỏi đây đi
/// qua <see cref="McpPayloadSanitizer"/>. Không method nào ghi dữ liệu.
/// </para>
/// </summary>
public sealed class McpWorkspaceReader
{
    /// <summary>Trần số thẻ trả về trong một board overview (§4.2).</summary>
    public const int MaxOverviewTasks = 50;

    /// <summary>Trần số bình luận gần nhất của một thẻ (§4.2).</summary>
    public const int MaxDetailComments = 15;

    /// <summary>Trần số tài liệu tri thức liệt kê trong resource.</summary>
    public const int MaxKnowledgeDocuments = 50;

    /// <summary>Trần số đề xuất Pending trong resource.</summary>
    public const int MaxPendingActions = 20;

    private readonly TeamNexusDbContext _db;
    private readonly McpEntityResolver _resolver;
    private readonly ITaskSearchService _search;
    private readonly IEmbeddingProvider _embeddings;
    private readonly IWorkspaceKnowledgeStore _knowledge;
    private readonly IDashboardService _dashboards;
    private readonly JevOptions _jev;
    private readonly TimeProvider _clock;

    public McpWorkspaceReader(
        TeamNexusDbContext db,
        McpEntityResolver resolver,
        ITaskSearchService search,
        IEmbeddingProvider embeddings,
        IWorkspaceKnowledgeStore knowledge,
        IDashboardService dashboards,
        IOptions<JevOptions> jev,
        TimeProvider clock)
    {
        _db = db;
        _resolver = resolver;
        _search = search;
        _embeddings = embeddings;
        _knowledge = knowledge;
        _dashboards = dashboards;
        _jev = jev.Value;
        _clock = clock;
    }

    // ---- boards ------------------------------------------------------------

    public async Task<McpBoardsDto> ReadBoardsAsync(Guid workspaceId, CancellationToken ct = default)
    {
        var boards = await _db.Boards
            .AsNoTracking()
            .Where(board => board.WorkspaceId == workspaceId)
            .OrderBy(board => board.Name)
            .Select(board => new { board.Id, board.Name })
            .ToListAsync(ct);

        var boardIds = boards.Select(board => board.Id).ToList();

        var columns = await _db.BoardColumns
            .AsNoTracking()
            .Where(column => boardIds.Contains(column.BoardId))
            .OrderBy(column => column.Position)
            .Select(column => new
            {
                column.Id,
                column.BoardId,
                column.Name,
                column.IsDone,
                column.IsInReview,
                column.IsClarification,
            })
            .ToListAsync(ct);

        var perColumnCounts = await _db.Tasks
            .AsNoTracking()
            .Where(task => boardIds.Contains(task.BoardId))
            .GroupBy(task => new { task.BoardId, task.ColumnId })
            .Select(group => new { group.Key.BoardId, group.Key.ColumnId, Count = group.Count() })
            .ToListAsync(ct);

        var openCounts = await _db.Tasks
            .AsNoTracking()
            .Where(task => boardIds.Contains(task.BoardId)
                           && (task.Column == null || !task.Column.IsDone)
                           && task.CompletedAt == null)
            .GroupBy(task => task.BoardId)
            .Select(group => new { BoardId = group.Key, Count = group.Count() })
            .ToListAsync(ct);

        var result = boards
            .Select(board =>
            {
                var boardColumns = columns.Where(column => column.BoardId == board.Id).ToList();
                var total = perColumnCounts.Where(x => x.BoardId == board.Id).Sum(x => x.Count);
                var open = openCounts.FirstOrDefault(x => x.BoardId == board.Id)?.Count ?? 0;

                return new McpBoardDto(
                    McpPayloadSanitizer.Title(board.Name) ?? "(không tên)",
                    boardColumns.Count,
                    total,
                    open,
                    boardColumns
                        .Select(column => new McpColumnDto(
                            McpPayloadSanitizer.Title(column.Name) ?? "(không tên)",
                            column.IsDone,
                            column.IsInReview,
                            column.IsClarification,
                            perColumnCounts
                                .FirstOrDefault(x => x.BoardId == board.Id && x.ColumnId == column.Id)?.Count ?? 0))
                        .ToList());
            })
            .ToList();

        return new McpBoardsDto(result);
    }

    public async Task<McpBoardOverviewDto> ReadBoardOverviewAsync(
        Guid workspaceId, string boardRef, CancellationToken ct = default)
    {
        var board = await _resolver.ResolveBoardAsync(workspaceId, boardRef, ct);
        var now = _clock.GetUtcNow();

        var columns = await _db.BoardColumns
            .AsNoTracking()
            .Where(column => column.BoardId == board.Id)
            .OrderBy(column => column.Position)
            .Select(column => new { column.Id, column.Name, column.IsDone, column.IsInReview, column.IsClarification })
            .ToListAsync(ct);

        var tasks = _db.Tasks.AsNoTracking().Where(task => task.BoardId == board.Id);

        var total = await tasks.CountAsync(ct);
        var open = await tasks.CountAsync(
            task => (task.Column == null || !task.Column.IsDone) && task.CompletedAt == null, ct);
        var overdue = await tasks.CountAsync(
            task => (task.Column == null || !task.Column.IsDone)
                    && task.CompletedAt == null
                    && task.DueDate != null
                    && task.DueDate < now, ct);
        var urgent = await tasks.CountAsync(task => task.Priority == TaskPriority.Urgent, ct);
        var high = await tasks.CountAsync(task => task.Priority == TaskPriority.High, ct);

        var perColumnCounts = await tasks
            .GroupBy(task => task.ColumnId)
            .Select(group => new { ColumnId = group.Key, Count = group.Count() })
            .ToListAsync(ct);

        var rows = await tasks
            .OrderBy(task => task.Column!.Position)
            .ThenBy(task => task.Position)
            .Take(MaxOverviewTasks + 1)
            .Select(task => new
            {
                task.TaskNumber,
                task.Title,
                ColumnName = task.Column!.Name,
                ColumnIsDone = task.Column!.IsDone,
                task.Priority,
                task.DueDate,
                AssigneeName = task.Assignee != null ? task.Assignee.DisplayName : null,
                task.UpdatedAt,
            })
            .ToListAsync(ct);

        var truncated = rows.Count > MaxOverviewTasks;
        var summaries = rows
            .Take(MaxOverviewTasks)
            .Select(row => new McpTaskSummaryDto(
                $"TN-{row.TaskNumber}",
                McpPayloadSanitizer.Title(row.Title) ?? "(không tiêu đề)",
                McpPayloadSanitizer.Title(board.Name) ?? "(không tên)",
                McpPayloadSanitizer.Title(row.ColumnName) ?? "(không tên)",
                row.ColumnIsDone,
                row.Priority?.ToString(),
                row.DueDate,
                SanitizeDisplayName(row.AssigneeName),
                IsOverdue(row.ColumnIsDone, row.DueDate, now),
                row.UpdatedAt))
            .ToList();

        return new McpBoardOverviewDto(
            McpPayloadSanitizer.Title(board.Name) ?? "(không tên)",
            columns
                .Select(column => new McpColumnDto(
                    McpPayloadSanitizer.Title(column.Name) ?? "(không tên)",
                    column.IsDone,
                    column.IsInReview,
                    column.IsClarification,
                    perColumnCounts.FirstOrDefault(x => x.ColumnId == column.Id)?.Count ?? 0))
                .ToList(),
            total,
            open,
            overdue,
            urgent,
            high,
            summaries,
            truncated);
    }

    // ---- tasks -------------------------------------------------------------

    public async Task<McpTaskSearchResultDto> SearchTasksAsync(
        Guid workspaceId,
        Guid actorUserId,
        string? query,
        string? boardRef,
        string? priority,
        bool? includeCompleted,
        bool? overdueOnly,
        int limit,
        CancellationToken ct = default)
    {
        Guid? boardId = null;
        if (!string.IsNullOrWhiteSpace(boardRef))
        {
            boardId = (await _resolver.ResolveBoardAsync(workspaceId, boardRef.Trim(), ct)).Id;
        }

        var normalizedPriority = NormalizePriority(priority);
        var effectiveLimit = Math.Clamp(limit, 1, 25);
        var now = _clock.GetUtcNow();

        var request = new TaskSearchRequest(
            WorkspaceId: workspaceId,
            Query: string.IsNullOrWhiteSpace(query) ? null : query.Trim(),
            BoardId: boardId,
            AssigneeId: null,
            Unassigned: false,
            LabelIds: [],
            Priority: normalizedPriority ?? string.Empty,
            DueFrom: null,
            DueTo: null,
            Overdue: overdueOnly ?? false,
            // MCP chỉ có một cờ đơn giản: `isCompleted = false` LOẠI thẻ đã xong; true/null giữ nguyên
            // phạm vi mặc định (bao gồm cả thẻ đã xong) để hành vi dễ đoán.
            IncludeDone: includeCompleted ?? true,
            Take: effectiveLimit,
            Cursor: null);

        var page = await _search.SearchAsync(request, actorUserId, ct);

        var tasks = page.Items
            .Select(item => new McpTaskSummaryDto(
                $"TN-{item.Task.TaskNumber}",
                McpPayloadSanitizer.Title(item.Task.Title) ?? "(không tiêu đề)",
                McpPayloadSanitizer.Title(item.BoardName) ?? "(không tên)",
                McpPayloadSanitizer.Title(item.ColumnName) ?? "(không tên)",
                item.IsDoneColumn,
                item.Task.Priority,
                item.Task.DueDate,
                SanitizeDisplayName(item.Task.AssigneeName),
                IsOverdue(item.IsDoneColumn, item.Task.DueDate, now),
                item.Task.UpdatedAt))
            .ToList();

        return new McpTaskSearchResultDto(tasks.Count, page.HasMore, tasks);
    }

    public async Task<McpTaskDetailDto> ReadTaskDetailAsync(
        Guid workspaceId, string taskRef, CancellationToken ct = default)
    {
        var reference = await _resolver.ResolveTaskAsync(workspaceId, taskRef, ct);
        var now = _clock.GetUtcNow();

        var task = await _db.Tasks
            .AsNoTracking()
            .Where(row => row.Id == reference.Id)
            .Select(row => new
            {
                row.TaskNumber,
                row.Title,
                row.Description,
                BoardName = row.Board!.Name,
                ColumnName = row.Column!.Name,
                ColumnIsDone = row.Column!.IsDone,
                row.Priority,
                row.DueDate,
                AssigneeName = row.Assignee != null ? row.Assignee.DisplayName : null,
                AssigneeId = row.AssigneeId,
                row.CreatedAt,
                row.UpdatedAt,
                row.CompletedAt,
            })
            .FirstAsync(ct);

        var labels = await _db.TaskLabels
            .AsNoTracking()
            .Where(link => link.TaskId == reference.Id)
            .Join(_db.Labels.AsNoTracking(), link => link.LabelId, label => label.Id,
                (_, label) => new { label.Name, label.Color })
            .ToListAsync(ct);

        var commentCount = await _db.TaskComments
            .AsNoTracking()
            .CountAsync(comment => comment.TaskId == reference.Id, ct);

        var comments = await _db.TaskComments
            .AsNoTracking()
            .Where(comment => comment.TaskId == reference.Id)
            .OrderByDescending(comment => comment.CreatedAt)
            .Take(MaxDetailComments)
            .Select(comment => new
            {
                Author = comment.Author != null ? comment.Author.DisplayName : null,
                comment.Content,
                comment.CreatedAt,
            })
            .ToListAsync(ct);

        var links = await TaskReadHelpers.LoadExternalLinksByTaskAsync(_db, [reference.Id], ct);

        var assigneeMembership = task.AssigneeId is { } assigneeId
            ? await _db.WorkspaceMembers
                .AsNoTracking()
                .Where(member => member.WorkspaceId == workspaceId && member.UserId == assigneeId)
                .Select(member => new { member.PrimaryRole, member.MemberType })
                .FirstOrDefaultAsync(ct)
            : null;

        return new McpTaskDetailDto(
            $"TN-{task.TaskNumber}",
            McpPayloadSanitizer.Title(task.Title) ?? "(không tiêu đề)",
            McpPayloadSanitizer.Description(task.Description),
            McpPayloadSanitizer.Title(task.BoardName) ?? "(không tên)",
            McpPayloadSanitizer.Title(task.ColumnName) ?? "(không tên)",
            task.ColumnIsDone,
            task.Priority?.ToString(),
            task.DueDate,
            SanitizeDisplayName(task.AssigneeName),
            assigneeMembership is null ? null : McpPayloadSanitizer.Title(assigneeMembership.PrimaryRole),
            assigneeMembership?.MemberType == MemberType.AiAgent,
            labels
                .Select(label => new McpLabelDto(
                    McpPayloadSanitizer.Title(label.Name) ?? "(nhãn)",
                    McpPayloadSanitizer.Text(label.Color, 20) ?? string.Empty))
                .ToList(),
            commentCount,
            comments
                .Select(comment => new McpCommentDto(
                    SanitizeDisplayName(comment.Author) ?? "Không rõ",
                    McpPayloadSanitizer.Comment(comment.Content) ?? string.Empty,
                    comment.CreatedAt))
                .ToList(),
            (links.TryGetValue(reference.Id, out var external) ? external : [])
                .Select(link => new McpExternalLinkDto(
                    link.Provider,
                    link.LinkType,
                    McpPayloadSanitizer.Text(link.ExternalId, 120) ?? string.Empty,
                    link.ExternalUrl,
                    McpPayloadSanitizer.Title(link.Title) ?? string.Empty,
                    link.State))
                .ToList(),
            IsOverdue(task.ColumnIsDone, task.DueDate, now),
            task.CreatedAt,
            task.UpdatedAt,
            task.CompletedAt);
    }

    // ---- knowledge ---------------------------------------------------------

    public async Task<McpKnowledgeResultDto> SearchKnowledgeAsync(
        Guid workspaceId, string query, int topK, CancellationToken ct = default)
    {
        var trimmed = query?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            throw new McpException("Thiếu tham số 'query': cần câu hỏi/nội dung cần tra cứu.");
        }

        var effectiveTopK = Math.Clamp(topK, 1, 8);

        // Không có tài liệu Ready ⇒ trả lời "chưa có tri thức" NGAY, không tốn một lần gọi embedding.
        var hasReadyDocuments = await _db.WorkspaceKnowledgeDocuments
            .AsNoTracking()
            .AnyAsync(document => document.WorkspaceId == workspaceId
                                  && document.Status == KnowledgeDocumentStatus.Ready, ct);

        if (!hasReadyDocuments)
        {
            return new McpKnowledgeResultDto(
                McpPayloadSanitizer.Text(trimmed, 500) ?? trimmed,
                0,
                [],
                "Không gian làm việc chưa có tài liệu tri thức nào ở trạng thái Ready (đã nhúng xong). "
                + "Hãy đề xuất Quản lý thêm tài liệu qua công cụ đề xuất tài liệu.");
        }

        var vectors = await _embeddings.EmbedAsync([trimmed], ct);
        if (vectors.Count == 0)
        {
            return new McpKnowledgeResultDto(
                McpPayloadSanitizer.Text(trimmed, 500) ?? trimmed,
                0,
                [],
                "Không tạo được vector nhúng cho câu hỏi này. Vui lòng thử lại sau.");
        }

        var chunks = await _knowledge.GetTopChunksAsync(
            workspaceId,
            vectors[0],
            onlyReady: true,
            maxDocuments: effectiveTopK,
            maxChunks: effectiveTopK,
            ct);

        if (chunks.Count == 0)
        {
            return new McpKnowledgeResultDto(
                McpPayloadSanitizer.Text(trimmed, 500) ?? trimmed,
                0,
                [],
                "Không tìm thấy đoạn tri thức nào liên quan tới câu hỏi này.");
        }

        var mapped = chunks
            .Select(chunk => new McpKnowledgeChunkDto(
                McpPayloadSanitizer.Title(chunk.DocumentTitle) ?? "(tài liệu)",
                McpPayloadSanitizer.Chunk(chunk.Content) ?? string.Empty))
            .ToList();

        return new McpKnowledgeResultDto(
            McpPayloadSanitizer.Text(trimmed, 500) ?? trimmed, mapped.Count, mapped, Notice: null);
    }

    // ---- resources ---------------------------------------------------------

    public async Task<McpWorkspaceSummaryResource> ReadSummaryAsync(
        Guid workspaceId, Guid actorUserId, CancellationToken ct = default)
    {
        var dashboard = await _dashboards.GetAsync(workspaceId, actorUserId, ct: ct);

        var personas = await (
                from member in _db.WorkspaceMembers.AsNoTracking()
                join user in _db.Users.AsNoTracking() on member.UserId equals user.Id
                where member.WorkspaceId == workspaceId && member.MemberType == MemberType.AiAgent
                select new { member.PersonaKey, user.DisplayName, member.Skills })
            .ToListAsync(ct);

        var health = dashboard.Health is { } current
            ? new McpHealthDto(current.Score, current.Band, current.Components, current.Reasons)
            : new McpHealthDto(100, "Tốt", new Dictionary<string, double>(), []);

        return new McpWorkspaceSummaryResource(
            McpPayloadSanitizer.Title(dashboard.WorkspaceName) ?? "(không tên)",
            health,
            dashboard.Boards.Count,
            dashboard.Summary.TotalTasks,
            dashboard.Summary.DoneTasks,
            dashboard.Summary.OpenTasks,
            dashboard.Summary.OverdueTasks,
            personas
                .Select(persona => new McpPersonaDto(
                    McpPayloadSanitizer.Text(persona.PersonaKey, 40) ?? PersonaCatalog.GeneralKey,
                    SanitizeDisplayName(persona.DisplayName) ?? "AI Agent",
                    McpPayloadSanitizer.Texts(persona.Skills, 40)))
                .ToList(),
            _jev.EffectiveProviderMode,
            dashboard.UtcNow);
    }

    public async Task<McpKnowledgeDocumentsDto> ReadKnowledgeDocumentsAsync(
        Guid workspaceId, CancellationToken ct = default)
    {
        var rows = await _db.WorkspaceKnowledgeDocuments
            .AsNoTracking()
            .Where(document => document.WorkspaceId == workspaceId
                               && document.Status != KnowledgeDocumentStatus.Deleted)
            .OrderByDescending(document => document.UpdatedAt)
            .Take(MaxKnowledgeDocuments)
            .Select(document => new { document.Title, document.Status, document.ChunkCount, document.UpdatedAt })
            .ToListAsync(ct);

        var documents = rows
            .Select(row => new McpKnowledgeDocumentDto(
                McpPayloadSanitizer.Title(row.Title) ?? "(tài liệu)",
                row.Status.ToString(),
                row.ChunkCount,
                row.UpdatedAt))
            .ToList();

        return new McpKnowledgeDocumentsDto(_jev.RagEnabled, documents);
    }

    public async Task<McpPendingActionsDto> ReadPendingActionsAsync(
        Guid workspaceId, CancellationToken ct = default)
    {
        var boardIds = await _db.Boards
            .AsNoTracking()
            .Where(board => board.WorkspaceId == workspaceId)
            .Select(board => board.Id)
            .ToListAsync(ct);

        var logs = await _db.AiActionLogs
            .AsNoTracking()
            .Where(log => log.Status == AiActionStatus.Pending
                          && ((log.EntityType == AiEntityTypes.Board
                               && log.EntityId != null
                               && boardIds.Contains(log.EntityId.Value))
                              || (log.EntityType == AiEntityTypes.Workspace && log.EntityId == workspaceId)
                              // Đề xuất gắn với một THẺ (PostComment/UpdateTaskFields/…) cũng là đề xuất của
                              // workspace này; bỏ nhánh này sẽ khiến resource báo "không có gì chờ duyệt"
                              // trong khi hàng chờ của Quản lý đang có đề xuất — đúng loại nói dối cần tránh.
                              || (log.EntityType == AiEntityTypes.Task
                                  && log.EntityId != null
                                  && _db.Tasks.Any(task => task.Id == log.EntityId
                                                           && boardIds.Contains(task.BoardId)))))
            .OrderByDescending(log => log.CreatedAt)
            .Take(MaxPendingActions)
            .Select(log => new
            {
                log.Id,
                log.Action,
                log.EntityType,
                log.EntityId,
                log.RequestedByUserId,
                log.CreatedAt,
            })
            .ToListAsync(ct);

        var requesterIds = logs.Select(log => log.RequestedByUserId).Distinct().ToList();
        var requesterNames = await _db.Users
            .AsNoTracking()
            .Where(user => requesterIds.Contains(user.Id))
            .Select(user => new { user.Id, user.DisplayName })
            .ToDictionaryAsync(user => user.Id, user => user.DisplayName, ct);

        var taskIds = logs
            .Where(log => log.EntityType == AiEntityTypes.Task && log.EntityId != null)
            .Select(log => log.EntityId!.Value)
            .Distinct()
            .ToList();

        var taskKeys = new Dictionary<Guid, long>();
        if (taskIds.Count > 0)
        {
            taskKeys = await _db.Tasks
                .AsNoTracking()
                .Where(task => taskIds.Contains(task.Id))
                .Select(task => new { task.Id, task.TaskNumber })
                .ToDictionaryAsync(task => task.Id, task => task.TaskNumber, ct);
        }

        var items = logs
            .Select(log => new McpPendingActionDto(
                log.Id,
                log.Action,
                log.EntityType,
                log.EntityId is { } entityId && taskKeys.TryGetValue(entityId, out var number)
                    ? $"TN-{number}"
                    : null,
                SanitizeDisplayName(requesterNames.GetValueOrDefault(log.RequestedByUserId)) ?? "Không rõ",
                log.CreatedAt))
            .ToList();

        return new McpPendingActionsDto(items.Count, items);
    }

    // ---- helpers -----------------------------------------------------------

    private static bool IsOverdue(bool isInDoneColumn, DateTimeOffset? dueDate, DateTimeOffset now)
        => !isInDoneColumn && dueDate is { } due && due < now;

    /// <summary>Tên hiển thị đi qua sanitizer (dù tên người không phải PII email, vẫn có thể chứa email).</summary>
    private static string? SanitizeDisplayName(string? displayName)
        => McpPayloadSanitizer.Text(displayName, 120);

    private static string? NormalizePriority(string? priority)
    {
        if (string.IsNullOrWhiteSpace(priority))
        {
            return null;
        }

        var trimmed = priority.Trim();

        foreach (var candidate in Enum.GetValues<TaskPriority>())
        {
            if (string.Equals(candidate.ToString(), trimmed, StringComparison.OrdinalIgnoreCase))
            {
                return candidate.ToString();
            }
        }

        throw new McpException(
            $"Mức ưu tiên '{priority}' không hợp lệ. Giá trị hợp lệ: Low, Medium, High, Urgent.");
    }
}
