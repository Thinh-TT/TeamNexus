using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Dữ liệu của một dòng <c>mcp_audit_logs</c>. Một record thay cho 11 tham số rời — để mọi điểm gọi buộc
/// phải nêu rõ nguồn của từng trường (đặc biệt <c>AiActionLogId</c>, trường liên kết sang Lớp Giải trình).
/// </summary>
public sealed record McpAuditEntry(
    Guid WorkspaceId,
    Guid? TokenId,
    string TokenName,
    Guid ActorUserId,
    string RpcMethod,
    string? TargetName,
    string? ClientName,
    McpAuditStatus Status,
    string? ErrorCode,
    int LatencyMs,
    Guid? AiActionLogId);

/// <summary>
/// Ghi nhật ký lượt gọi MCP theo kiểu <b>fail-soft</b> (Giai đoạn 16.1 §3.3/§3.4).
/// <para>
/// <b>Vì sao try/catch nuốt toàn bộ:</b> kiểm toán là mục tiêu phụ của một request; một ràng buộc DB, một
/// migration chưa chạy hay một connection pool cạn đều không được phép biến một lượt gọi MCP hợp lệ thành
/// lỗi đối với AI client. Lỗi được ghi warning để vẫn có dấu vết vận hành.
/// </para>
/// <para>
/// <b>Không lưu</b> tham số thô, plaintext token hay PII — chỉ các trường metadata đã khai báo.
/// </para>
/// </summary>
public sealed class McpAuditWriter
{
    private readonly TeamNexusDbContext _db;
    private readonly TimeProvider _clock;
    private readonly ILogger<McpAuditWriter> _logger;

    public McpAuditWriter(
        TeamNexusDbContext db,
        TimeProvider clock,
        ILogger<McpAuditWriter> logger)
    {
        _db = db;
        _clock = clock;
        _logger = logger;
    }

    public async Task TryRecordAsync(McpAuditEntry entry, CancellationToken ct = default)
    {
        try
        {
            _db.McpAuditLogs.Add(new McpAuditLog
            {
                WorkspaceId = entry.WorkspaceId,
                TokenId = entry.TokenId,
                TokenNameSnapshot = Truncate(entry.TokenName, 100) ?? "Không rõ",
                ActorUserId = entry.ActorUserId,
                RpcMethod = Truncate(entry.RpcMethod, 64) ?? "http",
                TargetName = Truncate(entry.TargetName, 128),
                ClientName = Truncate(entry.ClientName, 100),
                Status = entry.Status,
                ErrorCode = Truncate(entry.ErrorCode, 64),
                LatencyMs = Math.Max(0, entry.LatencyMs),
                AiActionLogId = entry.AiActionLogId,
                CreatedAt = _clock.GetUtcNow(),
            });

            await _db.SaveChangesAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "Không ghi được nhật ký MCP cho workspace {WorkspaceId} (token {TokenId}); lượt gọi không bị ảnh hưởng.",
                entry.WorkspaceId,
                entry.TokenId);
        }
    }

    /// <summary>
    /// Cắt chuỗi về đúng giới hạn cột. Không dựa vào việc "giá trị này luôn ngắn" — PostgreSQL sẽ ném
    /// <c>22001</c> và biến một lượt gọi thành lỗi chỉ vì một User-Agent dài bất thường.
    /// </summary>
    private static string? Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var trimmed = value.Trim();

        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }
}
