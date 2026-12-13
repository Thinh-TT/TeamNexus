using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>Tham chiếu thẻ đã phân giải — mang đủ dữ liệu cho tool/resource, không mang GUID thừa.</summary>
public sealed record McpTaskRef(Guid Id, long TaskNumber, Guid BoardId, string Title);

/// <summary>Tham chiếu bảng đã phân giải.</summary>
public sealed record McpBoardRef(Guid Id, string Name);

/// <summary>Tham chiếu cột đã phân giải (+ cờ cột đích để client biết trước khi đề xuất chuyển thẻ).</summary>
public sealed record McpColumnRef(Guid Id, string Name, bool IsDone);

/// <summary>Tham chiếu thành viên đã phân giải. Không bao giờ chứa email.</summary>
public sealed record McpMemberRef(
    Guid UserId,
    string DisplayName,
    string? PersonaKey,
    MemberType MemberType,
    string PrimaryRole);

/// <summary>Kết quả parse THUẦN của một tham chiếu thẻ (không chạm DB) — đơn vị kiểm thử của resolver.</summary>
public readonly record struct McpTaskReference(Guid? Id, long? TaskNumber);

/// <summary>
/// Chiến lược định danh thân thiện của MCP (Giai đoạn 16.2 §4.1): ưu tiên <c>TN-123</c> và tên Bảng/Cột,
/// fallback GUID, và <b>luôn khóa chặt theo workspace của token</b> — mọi tham chiếu từ workspace khác đều
/// trả cùng một lỗi "không tìm thấy" (chống cross-tenant IDOR).
/// </summary>
public sealed partial class McpEntityResolver
{
    /// <summary>Định dạng thẻ DUY NHẤT được chấp nhận: <c>TN-123</c> (không phân biệt hoa/thường).</summary>
    [GeneratedRegex(@"^TN-(\d{1,10})$", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex TaskKeyRegex();

    private readonly TeamNexusDbContext _db;

    public McpEntityResolver(TeamNexusDbContext db) => _db = db;

    /// <summary>
    /// Parse <c>TN-42</c>/<c>tn-42</c> hoặc GUID. Hàm thuần: không DB, dùng được trong Pure test.
    /// <c>#42</c> bị từ chối có chủ đích — trong nội dung GitHub nó là số issue, không phải mã thẻ.
    /// </summary>
    public static bool TryParseTaskReference(string? raw, out McpTaskReference reference)
    {
        reference = default;

        var trimmed = raw?.Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return false;
        }

        if (Guid.TryParse(trimmed, out var id))
        {
            reference = new McpTaskReference(id, null);
            return true;
        }

        var match = TaskKeyRegex().Match(trimmed);
        if (match.Success
            && long.TryParse(match.Groups[1].Value, out var number)
            && number > 0)
        {
            reference = new McpTaskReference(null, number);
            return true;
        }

        return false;
    }

    public async Task<McpTaskRef> ResolveTaskAsync(Guid workspaceId, string taskRef, CancellationToken ct = default)
    {
        if (!TryParseTaskReference(taskRef, out var reference))
        {
            throw new McpException(
                $"Tham chiếu thẻ '{taskRef}' không hợp lệ. Dùng mã dạng TN-123 (ví dụ TN-42) hoặc GUID của thẻ.");
        }

        var query = _db.Tasks
            .AsNoTracking()
            .Where(task => task.Board != null && task.Board.WorkspaceId == workspaceId);

        query = reference.Id is { } taskId
            ? query.Where(task => task.Id == taskId)
            : query.Where(task => task.TaskNumber == reference.TaskNumber);

        // `TaskNumber` chỉ unique trong workspace; điều kiện workspace ở trên là thứ bảo đảm điều đó.
        var resolved = await query
            .Select(task => new McpTaskRef(task.Id, task.TaskNumber, task.BoardId, task.Title))
            .FirstOrDefaultAsync(ct);

        return resolved
            ?? throw new McpException(
                $"Không tìm thấy thẻ '{taskRef}' trong không gian làm việc này. "
                + "Dùng mã TN-123 lấy từ list_boards/get_board_overview.");
    }

    public async Task<McpBoardRef> ResolveBoardAsync(Guid workspaceId, string boardRef, CancellationToken ct = default)
    {
        var trimmed = RequireText(boardRef, "boardRef", "tên bảng (ví dụ 'Sprint 1')");

        if (Guid.TryParse(trimmed, out var boardId))
        {
            var byId = await _db.Boards
                .AsNoTracking()
                .Where(board => board.Id == boardId && board.WorkspaceId == workspaceId)
                .Select(board => new McpBoardRef(board.Id, board.Name))
                .FirstOrDefaultAsync(ct);

            if (byId is not null)
            {
                return byId;
            }
        }

        var normalized = trimmed.ToLowerInvariant();

        var matches = await _db.Boards
            .AsNoTracking()
            .Where(board => board.WorkspaceId == workspaceId && board.Name.ToLower() == normalized)
            .Select(board => new McpBoardRef(board.Id, board.Name))
            .Take(2)
            .ToListAsync(ct);

        if (matches.Count == 1)
        {
            return matches[0];
        }

        if (matches.Count > 1)
        {
            throw new McpException(
                $"Có nhiều bảng cùng tên '{trimmed}' trong không gian làm việc này. Hãy dùng GUID của bảng.");
        }

        var available = await _db.Boards
            .AsNoTracking()
            .Where(board => board.WorkspaceId == workspaceId)
            .OrderBy(board => board.Name)
            .Select(board => board.Name)
            .Take(20)
            .ToListAsync(ct);

        throw new McpException(
            available.Count == 0
                ? $"Không tìm thấy bảng '{trimmed}'. Không gian làm việc này chưa có bảng nào."
                : $"Không tìm thấy bảng '{trimmed}'. Bảng hiện có: {string.Join(", ", available)}.");
    }

    public async Task<McpColumnRef> ResolveColumnAsync(
        Guid boardId, string columnRef, CancellationToken ct = default)
    {
        var trimmed = RequireText(columnRef, "columnRef", "tên cột (ví dụ 'Đang làm')");

        if (Guid.TryParse(trimmed, out var columnId))
        {
            var byId = await _db.BoardColumns
                .AsNoTracking()
                .Where(column => column.Id == columnId && column.BoardId == boardId)
                .Select(column => new McpColumnRef(column.Id, column.Name, column.IsDone))
                .FirstOrDefaultAsync(ct);

            if (byId is not null)
            {
                return byId;
            }
        }

        var normalized = trimmed.ToLowerInvariant();

        var matches = await _db.BoardColumns
            .AsNoTracking()
            .Where(column => column.BoardId == boardId && column.Name.ToLower() == normalized)
            .Select(column => new McpColumnRef(column.Id, column.Name, column.IsDone))
            .Take(2)
            .ToListAsync(ct);

        if (matches.Count == 1)
        {
            return matches[0];
        }

        if (matches.Count > 1)
        {
            throw new McpException(
                $"Có nhiều cột cùng tên '{trimmed}' trong bảng này. Hãy dùng GUID của cột.");
        }

        var available = await _db.BoardColumns
            .AsNoTracking()
            .Where(column => column.BoardId == boardId)
            .OrderBy(column => column.Position)
            .Select(column => column.Name)
            .Take(30)
            .ToListAsync(ct);

        throw new McpException(
            available.Count == 0
                ? $"Không tìm thấy cột '{trimmed}'. Bảng này chưa có cột nào."
                : $"Không tìm thấy cột '{trimmed}'. Cột hiện có: {string.Join(", ", available)}.");
    }

    /// <summary>
    /// Phân giải thành viên theo <c>persona_key</c>, GUID hoặc display name chính xác.
    /// <b>Không bao giờ theo email</b> — email không phải định danh trong giao diện MCP.
    /// </summary>
    public async Task<McpMemberRef> ResolveMemberAsync(
        Guid workspaceId, string assigneeRef, CancellationToken ct = default)
    {
        var trimmed = RequireText(assigneeRef, "assigneeRef", "persona key (tech_lead, qa_security, …) hoặc tên hiển thị");

        var persona = PersonaCatalog.Canonical(trimmed);
        if (persona is not null)
        {
            var agent = await (
                    from member in _db.WorkspaceMembers.AsNoTracking()
                    join user in _db.Users.AsNoTracking() on member.UserId equals user.Id
                    where member.WorkspaceId == workspaceId
                          && member.MemberType == MemberType.AiAgent
                          && member.PersonaKey == persona
                    select new McpMemberRef(user.Id, user.DisplayName, member.PersonaKey, member.MemberType, member.PrimaryRole))
                .FirstOrDefaultAsync(ct);

            if (agent is not null)
            {
                return agent;
            }
        }

        if (Guid.TryParse(trimmed, out var userId))
        {
            var byId = await LoadMemberAsync(workspaceId, member => member.UserId == userId, ct);
            if (byId is not null)
            {
                return byId;
            }
        }

        var normalizedName = trimmed.ToLowerInvariant();

        var byName = await (
                from member in _db.WorkspaceMembers.AsNoTracking()
                join user in _db.Users.AsNoTracking() on member.UserId equals user.Id
                where member.WorkspaceId == workspaceId && user.DisplayName.ToLower() == normalizedName
                select new McpMemberRef(user.Id, user.DisplayName, member.PersonaKey, member.MemberType, member.PrimaryRole))
            .Take(2)
            .ToListAsync(ct);

        if (byName.Count == 1)
        {
            return byName[0];
        }

        if (byName.Count > 1)
        {
            throw new McpException(
                $"Có nhiều thành viên cùng tên '{trimmed}'. Hãy dùng persona key hoặc GUID thành viên.");
        }

        var available = await (
                from member in _db.WorkspaceMembers.AsNoTracking()
                join user in _db.Users.AsNoTracking() on member.UserId equals user.Id
                where member.WorkspaceId == workspaceId
                select user.DisplayName)
            .OrderBy(name => name)
            .Take(30)
            .ToListAsync(ct);

        throw new McpException(
            available.Count == 0
                ? $"Không tìm thấy thành viên '{trimmed}'. Không gian làm việc chưa có thành viên nào."
                : $"Không tìm thấy thành viên '{trimmed}'. Thành viên hiện có: {string.Join(", ", available)}.");
    }

    private async Task<McpMemberRef?> LoadMemberAsync(
        Guid workspaceId,
        System.Linq.Expressions.Expression<Func<WorkspaceMember, bool>> predicate,
        CancellationToken ct)
        => await (
                from member in _db.WorkspaceMembers.AsNoTracking().Where(predicate)
                join user in _db.Users.AsNoTracking() on member.UserId equals user.Id
                where member.WorkspaceId == workspaceId
                select new McpMemberRef(user.Id, user.DisplayName, member.PersonaKey, member.MemberType, member.PrimaryRole))
            .FirstOrDefaultAsync(ct);

    private static string RequireText(string? value, string parameterName, string expected)
    {
        var trimmed = value?.Trim();

        return string.IsNullOrEmpty(trimmed)
            ? throw new McpException($"Thiếu {parameterName}: cần {expected}.")
            : trimmed;
    }
}
