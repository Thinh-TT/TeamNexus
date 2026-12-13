using System.Globalization;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;
using TeamNexus.Modules.Ai.DTOs.Mcp;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Quản trị MCP Token của một workspace + truy vấn Nhật ký MCP (Giai đoạn 16.1 §6.2). Mọi thao tác đều
/// gọi <see cref="IWorkspaceAccess.RequireManagerAsync"/> trước: người ngoài workspace nhận <c>404</c>
/// (không lộ sự tồn tại của workspace), member thường nhận <c>403</c>.
/// </summary>
public interface IWorkspaceMcpTokenService
{
    Task<McpTokenListResponse> ListAsync(Guid workspaceId, Guid userId, CancellationToken ct = default);

    /// <summary>
    /// Tạo token mới. Đây là <b>nơi duy nhất</b> trả về <c>plainToken</c>; sau lần này chỉ còn hash.
    /// </summary>
    Task<CreateMcpTokenResponse> CreateAsync(
        Guid workspaceId, CreateMcpTokenRequest request, Guid userId, CancellationToken ct = default);

    Task<McpTokenResponse> RevokeAsync(
        Guid workspaceId, Guid tokenId, Guid userId, CancellationToken ct = default);

    /// <summary>Xóa bản ghi token khỏi danh sách (chỉ khi đã thu hồi hoặc đã hết hạn).</summary>
    Task DeleteAsync(Guid workspaceId, Guid tokenId, Guid userId, CancellationToken ct = default);

    Task<McpAuditPageResponse> ListAuditLogsAsync(
        Guid workspaceId,
        Guid userId,
        int? take,
        string? cursor,
        string? status,
        Guid? tokenId,
        CancellationToken ct = default);
}

public sealed class WorkspaceMcpTokenService : IWorkspaceMcpTokenService
{
    /// <summary>Tối đa số token còn hiệu lực mỗi workspace — chặn spam token vô hạn từ một tài khoản.</summary>
    public const int MaxActiveTokensPerWorkspace = 20;

    public const int MinNameLength = 2;

    public const int MaxNameLength = 100;

    public const int MinExpiresInDays = 1;

    public const int MaxExpiresInDays = 365;

    public const int DefaultAuditTake = 30;

    public const int MaxAuditTake = 100;

    /// <summary>Ký tự phân tách hai thành phần cursor; không bao giờ xuất hiện trong ISO-8601.</summary>
    private const char CursorSeparator = '|';

    private readonly TeamNexusDbContext _db;
    private readonly IWorkspaceAccess _access;
    private readonly McpOptions _options;
    private readonly TimeProvider _clock;

    public WorkspaceMcpTokenService(
        TeamNexusDbContext db,
        IWorkspaceAccess access,
        IOptions<McpOptions> options,
        TimeProvider clock)
    {
        _db = db;
        _access = access;
        _options = options.Value;
        _clock = clock;
    }

    public async Task<McpTokenListResponse> ListAsync(
        Guid workspaceId,
        Guid userId,
        CancellationToken ct = default)
    {
        await _access.RequireManagerAsync(workspaceId, userId, ct);

        var now = _clock.GetUtcNow();

        var rows = await _db.WorkspaceMcpTokens
            .AsNoTracking()
            .Where(t => t.WorkspaceId == workspaceId)
            .LeftJoin(
                _db.Users,
                t => t.CreatedByUserId,
                u => (Guid?)u.Id,
                (t, u) => new { Token = t, CreatedByName = u == null ? null : u.DisplayName })
            .OrderByDescending(x => x.Token.CreatedAt)
            .ThenByDescending(x => x.Token.Id)
            .ToListAsync(ct);

        var tokens = rows
            .Select(x => ToResponse(x.Token, x.CreatedByName ?? "Không rõ", now))
            .ToList();

        return new McpTokenListResponse(_options.PublicEndpointUrl, _options.Enabled, tokens);
    }

    public async Task<CreateMcpTokenResponse> CreateAsync(
        Guid workspaceId,
        CreateMcpTokenRequest request,
        Guid userId,
        CancellationToken ct = default)
    {
        var membership = await _access.RequireManagerAsync(workspaceId, userId, ct);

        var creator = await _db.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.DisplayName, u.IsSystem })
            .FirstOrDefaultAsync(ct);

        // Chỉ NGƯỜI THẬT được giữ token MCP. Một AI Agent Persona (member_type = 'ai_agent') hay tài khoản
        // hệ thống (GitHub Bot) không được đại diện cho con người trong Lớp Giải trình.
        if (creator is null || creator.IsSystem || membership.MemberType != MemberType.Human)
        {
            throw new ForbiddenException(
                "Chỉ thành viên con người có vai trò Manager/Admin mới được tạo token MCP.");
        }

        var name = NormalizeName(request.Name);
        var scopes = McpScopes.NormalizeAndValidate(request.AllowedScopes);
        var expiresAt = NormalizeExpiresAt(request.ExpiresInDays);

        var now = _clock.GetUtcNow();

        var activeCount = await _db.WorkspaceMcpTokens
            .AsNoTracking()
            .CountAsync(
                t => t.WorkspaceId == workspaceId
                     && t.RevokedAt == null
                     && (t.ExpiresAt == null || t.ExpiresAt > now),
                ct);

        if (activeCount >= MaxActiveTokensPerWorkspace)
        {
            throw new BadRequestException(
                $"Mỗi không gian làm việc chỉ được giữ tối đa {MaxActiveTokensPerWorkspace} token MCP còn hiệu lực. "
                + "Hãy thu hồi token không còn dùng trước khi tạo thêm.");
        }

        var generated = McpTokenFormat.Generate();

        var entity = new WorkspaceMcpToken
        {
            WorkspaceId = workspaceId,
            CreatedByUserId = userId,
            Name = name,
            TokenPrefix = generated.TokenPrefix,
            TokenHash = generated.TokenHash,
            AllowedScopes = scopes.ToList(),
            ExpiresAt = expiresAt,
            CreatedAt = now,
            UpdatedAt = now,
        };

        _db.WorkspaceMcpTokens.Add(entity);
        await _db.SaveChangesAsync(ct);

        return new CreateMcpTokenResponse(
            ToResponse(entity, creator.DisplayName, now),
            PlainToken: generated.PlainToken,
            EndpointUrl: _options.PublicEndpointUrl);
    }

    public async Task<McpTokenResponse> RevokeAsync(
        Guid workspaceId,
        Guid tokenId,
        Guid userId,
        CancellationToken ct = default)
    {
        await _access.RequireManagerAsync(workspaceId, userId, ct);

        var token = await FindTokenAsync(workspaceId, tokenId, ct);

        if (token.RevokedAt is not null)
        {
            throw new ConflictException("Token MCP này đã bị thu hồi trước đó.");
        }

        var now = _clock.GetUtcNow();
        token.RevokedAt = now;
        token.RevokedByUserId = userId;
        token.UpdatedAt = now;

        await _db.SaveChangesAsync(ct);

        var createdByName = await _db.Users
            .AsNoTracking()
            .Where(u => u.Id == token.CreatedByUserId)
            .Select(u => u.DisplayName)
            .FirstOrDefaultAsync(ct);

        return ToResponse(token, createdByName ?? "Không rõ", now);
    }

    public async Task DeleteAsync(
        Guid workspaceId,
        Guid tokenId,
        Guid userId,
        CancellationToken ct = default)
    {
        await _access.RequireManagerAsync(workspaceId, userId, ct);

        var token = await FindTokenAsync(workspaceId, tokenId, ct);
        var now = _clock.GetUtcNow();

        // Xóa một token đang chạy production sẽ âm thầm làm gãy AI client của người khác. Yêu cầu thu hồi
        // trước (hoặc chờ hết hạn) biến hành động nguy hiểm thành hai bước có chủ đích.
        var isExpired = token.ExpiresAt is not null && token.ExpiresAt <= now;

        if (token.RevokedAt is null && !isExpired)
        {
            throw new ConflictException(
                "Token MCP đang còn hiệu lực. Hãy thu hồi token trước khi xóa khỏi danh sách.");
        }

        _db.WorkspaceMcpTokens.Remove(token);
        await _db.SaveChangesAsync(ct);
    }

    public async Task<McpAuditPageResponse> ListAuditLogsAsync(
        Guid workspaceId,
        Guid userId,
        int? take,
        string? cursor,
        string? status,
        Guid? tokenId,
        CancellationToken ct = default)
    {
        await _access.RequireManagerAsync(workspaceId, userId, ct);

        var pageSize = ClampTake(take);
        var parsedCursor = ParseCursor(cursor);
        var parsedStatus = ParseStatus(status);

        var query = _db.McpAuditLogs
            .AsNoTracking()
            .Where(a => a.WorkspaceId == workspaceId);

        if (parsedStatus is { } statusFilter)
        {
            query = query.Where(a => a.Status == statusFilter);
        }

        if (tokenId.HasValue)
        {
            query = query.Where(a => a.TokenId == tokenId.Value);
        }

        if (parsedCursor is { } c)
        {
            // Strictly older than the cursor; the id tiebreaker keeps rows sharing a created_at from being
            // skipped or repeated (one request can write several rows in the same millisecond).
            query = query.Where(a =>
                a.CreatedAt < c.CreatedAt
                || (a.CreatedAt == c.CreatedAt && a.Id < c.Id));
        }

        // Actor display name + trạng thái đề xuất liên kết: cả hai FK đều không khai báo navigation
        // property (cùng lý do với ActivityLog), nên LEFT JOIN tường minh thay cho Include().
        var rows = await query
            .LeftJoin(
                _db.Users,
                a => a.ActorUserId,
                u => (Guid?)u.Id,
                (a, u) => new { Audit = a, ActorName = u == null ? null : u.DisplayName })
            .LeftJoin(
                _db.AiActionLogs,
                x => x.Audit.AiActionLogId,
                l => (Guid?)l.Id,
                (x, l) => new
                {
                    x.Audit,
                    x.ActorName,
                    ActionStatus = l == null ? (AiActionStatus?)null : l.Status,
                })
            .OrderByDescending(x => x.Audit.CreatedAt)
            .ThenByDescending(x => x.Audit.Id)
            .Take(pageSize + 1)   // one extra row answers HasMore without a COUNT
            .ToListAsync(ct);

        var hasMore = rows.Count > pageSize;
        var page = hasMore ? rows.Take(pageSize).ToList() : rows;

        var items = page
            .Select(x => new McpAuditLogResponse(
                x.Audit.Id,
                x.Audit.CreatedAt,
                x.Audit.TokenId,
                x.Audit.TokenNameSnapshot,
                x.Audit.ActorUserId,
                x.ActorName ?? "Không rõ",
                x.Audit.RpcMethod,
                x.Audit.TargetName,
                x.Audit.ClientName,
                x.Audit.Status.ToString(),
                x.Audit.ErrorCode,
                x.Audit.LatencyMs,
                x.Audit.AiActionLogId,
                x.ActionStatus?.ToString()))
            .ToList();

        return new McpAuditPageResponse(
            items,
            hasMore && page.Count > 0
                ? FormatCursor(page[^1].Audit.CreatedAt, page[^1].Audit.Id)
                : null,
            hasMore);
    }

    // ---- helpers ----------------------------------------------------------

    private async Task<WorkspaceMcpToken> FindTokenAsync(Guid workspaceId, Guid tokenId, CancellationToken ct)
        => await _db.WorkspaceMcpTokens
               .FirstOrDefaultAsync(t => t.Id == tokenId && t.WorkspaceId == workspaceId, ct)
           ?? throw new NotFoundException("Không tìm thấy token MCP trong không gian làm việc này.");

    private static string NormalizeName(string? name)
    {
        var trimmed = name?.Trim();

        if (string.IsNullOrWhiteSpace(trimmed) || trimmed.Length < MinNameLength)
        {
            throw new BadRequestException($"Tên token MCP phải có ít nhất {MinNameLength} ký tự.");
        }

        if (trimmed.Length > MaxNameLength)
        {
            throw new BadRequestException($"Tên token MCP không được vượt quá {MaxNameLength} ký tự.");
        }

        return trimmed;
    }

    /// <summary>
    /// <c>null</c> = không hết hạn. Luôn quy về UTC: cột là <c>timestamptz</c> và Npgsql ném lỗi với
    /// <see cref="DateTimeOffset"/> có offset khác 0.
    /// </summary>
    private DateTimeOffset? NormalizeExpiresAt(int? expiresInDays)
    {
        if (expiresInDays is null)
        {
            return null;
        }

        if (expiresInDays is < MinExpiresInDays or > MaxExpiresInDays)
        {
            throw new BadRequestException(
                $"Thời hạn token MCP phải nằm trong {MinExpiresInDays}..{MaxExpiresInDays} ngày.");
        }

        return _clock.GetUtcNow().AddDays(expiresInDays.Value);
    }

    private static McpTokenResponse ToResponse(WorkspaceMcpToken token, string createdByName, DateTimeOffset now)
    {
        var status = token.RevokedAt is not null
            ? "Revoked"
            : token.ExpiresAt is not null && token.ExpiresAt <= now
                ? "Expired"
                : "Active";

        return new McpTokenResponse(
            token.Id,
            token.Name,
            token.TokenPrefix,
            token.AllowedScopes,
            token.CreatedByUserId,
            createdByName,
            token.ExpiresAt,
            token.LastUsedAt,
            token.RevokedAt,
            status,
            token.CreatedAt);
    }

    /// <summary>
    /// Clamp <c>take</c> về <c>1..100</c> (mặc định 30). Giá trị ngoài biên bị clamp chứ không trả 400:
    /// đây là knob hiển thị của UI, không phải input cần báo lỗi.
    /// </summary>
    private static int ClampTake(int? take) => take switch
    {
        null => DefaultAuditTake,
        <= 0 => 1,
        > MaxAuditTake => MaxAuditTake,
        _ => take.Value,
    };

    private static McpAuditStatus? ParseStatus(string? status)
    {
        if (string.IsNullOrWhiteSpace(status))
        {
            return null;
        }

        // Chấp nhận mọi kiểu hoa/thường nhưng chỉ 5 giá trị canonical; giá trị lạ là 400 thay vì
        // âm thầm trả một trang rỗng (kiểu thất bại khó chẩn đoán nhất của một bộ lọc).
        foreach (var candidate in Enum.GetValues<McpAuditStatus>())
        {
            if (string.Equals(candidate.ToString(), status.Trim(), StringComparison.OrdinalIgnoreCase))
            {
                return candidate;
            }
        }

        throw new BadRequestException(
            $"Trạng thái nhật ký MCP '{status}' không hợp lệ. Giá trị hợp lệ: "
            + string.Join(", ", Enum.GetNames<McpAuditStatus>()) + ".");
    }

    private static string FormatCursor(DateTimeOffset createdAt, Guid id)
        => $"{createdAt:O}{CursorSeparator}{id:D}";

    /// <summary>Cursor hỏng là 400 với thông điệp rõ ràng — không bao giờ 500 và không lặng lẽ quay về trang đầu.</summary>
    private static (DateTimeOffset CreatedAt, Guid Id)? ParseCursor(string? cursor)
    {
        if (string.IsNullOrWhiteSpace(cursor))
        {
            return null;
        }

        var separator = cursor.IndexOf(CursorSeparator);
        if (separator <= 0 || separator == cursor.Length - 1)
        {
            throw new BadRequestException("Cursor không hợp lệ: cần dạng '<ISO-8601 timestamp>|<guid>'.");
        }

        var timestamp = cursor[..separator];
        var id = cursor[(separator + 1)..];

        if (!DateTimeOffset.TryParse(
                timestamp,
                CultureInfo.InvariantCulture,
                DateTimeStyles.RoundtripKind,
                out var createdAt)
            || !Guid.TryParse(id, out var entryId))
        {
            throw new BadRequestException("Cursor không hợp lệ: cần dạng '<ISO-8601 timestamp>|<guid>'.");
        }

        return (createdAt, entryId);
    }
}
