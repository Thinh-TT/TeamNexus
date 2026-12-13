using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Persistence.Data;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Dọn <c>mcp_audit_logs</c> cũ hơn <c>Mcp:AuditRetentionDays</c> (mặc định 90 ngày) — Giai đoạn 16.1 §3.4.
/// <para>
/// <b>Vì sao phải có retention:</b> đây là bảng ghi mỗi lượt gọi từ bên ngoài, tăng tuyến tính theo lưu
/// lượng; không có cửa sổ thì database free-tier sẽ đầy bằng những dòng không ai đọc lại.
/// </para>
/// <para>
/// <b>Vì sao là scoped runner chứ không phải toàn bộ logic nằm trong <c>BackgroundService</c>:</b> cùng lý do
/// <c>AgentChatRetentionRunner</c> — test gọi thẳng <see cref="PurgeExpiredAsync"/> với mốc thời gian tự
/// chọn, không phải <c>sleep</c> chờ timer.
/// </para>
/// <para>
/// <b>Theo lô, luôn luôn:</b> một <c>DELETE</c> không giới hạn trên bảng lớn sẽ khóa bảng trong suốt thời
/// gian chạy. Mỗi lượt xóa tối đa <see cref="BatchSize"/> dòng cũ nhất, dừng ngay khi lô trả về ít hơn.
/// </para>
/// </summary>
public sealed class McpAuditRetentionRunner
{
    /// <summary>Số dòng mỗi lô — đủ lớn để dọn nhanh, đủ nhỏ để không giữ khóa bảng lâu.</summary>
    public const int BatchSize = 5_000;

    private readonly TeamNexusDbContext _db;
    private readonly McpOptions _options;
    private readonly ILogger<McpAuditRetentionRunner> _logger;

    public McpAuditRetentionRunner(
        TeamNexusDbContext db,
        IOptions<McpOptions> options,
        ILogger<McpAuditRetentionRunner> logger)
    {
        _db = db;
        _options = options.Value;
        _logger = logger;
    }

    /// <summary>
    /// Xóa mọi bản ghi cũ hơn cửa sổ lưu trữ và trả về số dòng đã xóa. <paramref name="now"/> là tham số
    /// (không đọc đồng hồ bên trong) để test có thể "dịch thời gian" thay vì chờ.
    /// </summary>
    public async Task<int> PurgeExpiredAsync(DateTimeOffset? now = null, CancellationToken ct = default)
    {
        var effective = _options.Effective;
        var cutoff = (now ?? DateTimeOffset.UtcNow).AddDays(-effective.AuditRetentionDays);

        var deletedTotal = 0;

        while (!ct.IsCancellationRequested)
        {
            // Select-then-delete by id rather than a bulk `ExecuteDelete` with a limit: the provider has no
            // portable "delete with limit", and taking the ids first keeps the batch exactly bounded (the
            // AgentChatRetentionRunner precedent).
            var ids = await _db.McpAuditLogs
                .AsNoTracking()
                .Where(a => a.CreatedAt < cutoff)
                .OrderBy(a => a.CreatedAt)
                .ThenBy(a => a.Id)
                .Take(BatchSize)
                .Select(a => a.Id)
                .ToListAsync(ct);

            if (ids.Count == 0)
            {
                break;
            }

            var deleted = await _db.McpAuditLogs
                .Where(a => ids.Contains(a.Id))
                .ExecuteDeleteAsync(ct);

            deletedTotal += deleted;

            if (ids.Count < BatchSize)
            {
                break;
            }
        }

        if (deletedTotal > 0)
        {
            _logger.LogInformation(
                "MCP audit retention đã xóa {Count} bản ghi cũ hơn {Cutoff} (RetentionDays={Days}).",
                deletedTotal,
                cutoff,
                effective.AuditRetentionDays);
        }

        return deletedTotal;
    }
}
