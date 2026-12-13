using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using ModelContextProtocol;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Dựng và đọc <c>basis_json</c> của một đề xuất MCP (Giai đoạn 16.3 §T16.3.1).
/// <para>
/// <b>Vì sao cần một chuẩn riêng:</b> Lớp Giải trình hiển thị badge <c>[MCP]</c> bằng cách đọc basis, và
/// trần số đề xuất MCP đang chờ duyệt cũng đếm theo basis. Nếu mỗi tool tự ghép JSON thì hai thứ đó sẽ lệch
/// nhau ngay lần sửa đầu tiên — một tool ghi <c>source</c>, tool khác quên, và đề xuất "tàng hình" khỏi
/// hàng chờ hoặc vượt trần mà không ai thấy.
/// </para>
/// <para>
/// <b>Không chứa bí mật:</b> chỉ <c>tokenPrefix</c> (16 ký tự nhận diện) — không bao giờ plaintext token hay
/// hash. <c>rationale</c> là lý do con người/AI đọc được, tối đa 500 ký tự.
/// </para>
/// </summary>
public static class McpBasisBuilder
{
    /// <summary>Trần lý do đề xuất — đủ để giải thích, đủ ngắn để hiển thị trên một dòng UI.</summary>
    public const int MaxRationaleLength = 500;

    /// <summary>Giá trị <c>basis.source</c> đánh dấu đề xuất đến từ AI client bên ngoài.</summary>
    public const string McpSource = "mcp";

    /// <summary>
    /// JSON chuẩn hoá của một đề xuất MCP. <paramref name="extra"/> cho phép thêm ngữ cảnh riêng của tool
    /// (VD: <c>descriptionExcerpt</c>) mà không phá vòng lặp merge ở <c>AiActionService.MergeBasis</c>.
    /// </summary>
    public static string Build(
        McpInvocationContext context,
        string toolName,
        string rationale,
        IReadOnlyDictionary<string, object?>? extra = null)
    {
        ArgumentNullException.ThrowIfNull(context);
        ArgumentException.ThrowIfNullOrWhiteSpace(toolName);

        var payload = new Dictionary<string, object?>(StringComparer.Ordinal)
        {
            ["source"] = McpSource,
            ["tokenId"] = context.TokenId,
            ["tokenName"] = context.TokenName,
            ["tokenPrefix"] = context.TokenPrefix,
            ["toolName"] = toolName.Trim(),
            ["clientName"] = context.ClientName,
            ["rationale"] = rationale,
        };

        if (extra is not null)
        {
            foreach (var pair in extra)
            {
                payload[pair.Key] = pair.Value;
            }
        }

        return JsonSerializer.Serialize(payload, McpJson.Options);
    }

    /// <summary>
    /// Bắt buộc <c>rationale</c> không rỗng và ≤ <see cref="MaxRationaleLength"/>; trả bản đã trim.
    /// <para>
    /// Đây là trường duy nhất buộc AI client giải thích <b>vì sao</b> nên duyệt — thiếu nó, hàng chờ của
    /// Quản lý chỉ còn một thay đổi dữ liệu không kèm lý do, và bước phê duyệt biến thành bấm nút mù.
    /// </para>
    /// </summary>
    public static string ValidateRationale(string? rationale)
    {
        var trimmed = rationale?.Trim();

        if (string.IsNullOrEmpty(trimmed))
        {
            throw new McpException(
                "Thiếu 'rationale': hãy nêu lý do ngắn gọn (1–500 ký tự) để Quản lý hiểu vì sao nên duyệt đề xuất này.");
        }

        if (trimmed.Length > MaxRationaleLength)
        {
            throw new McpException(
                $"'rationale' tối đa {MaxRationaleLength} ký tự (nhận {trimmed.Length} ký tự).");
        }

        return trimmed;
    }

    /// <summary>True khi basis chứa <c>"source": "mcp"</c> (case-insensitive). Basis cũ/hỏng ⇒ false, không ném.</summary>
    public static bool IsMcpSourced(string? basisJson)
    {
        if (string.IsNullOrWhiteSpace(basisJson))
        {
            return false;
        }

        try
        {
            using var document = JsonDocument.Parse(basisJson);
            if (document.RootElement.ValueKind != JsonValueKind.Object)
            {
                return false;
            }

            foreach (var property in document.RootElement.EnumerateObject())
            {
                if (string.Equals(property.Name, "source", StringComparison.OrdinalIgnoreCase)
                    && property.Value.ValueKind == JsonValueKind.String
                    && string.Equals(property.Value.GetString(), McpSource, StringComparison.OrdinalIgnoreCase))
                {
                    return true;
                }
            }
        }
        catch (JsonException)
        {
            return false;
        }

        return false;
    }

    /// <summary>
    /// Trần số đề xuất MCP đang <c>Pending</c> đồng thời trong một workspace
    /// (<c>Mcp:MaxPendingProposalsPerWorkspace</c>, mặc định 25).
    /// <para>
    /// <b>Vì sao đếm cả 3 loại entity:</b> <c>ai_action_logs</c> không có cột workspace, nên "đề xuất của
    /// workspace này" phải phủ: Board (entity_id = boardId), Task (entity_id = taskId thuộc board của
    /// workspace) và Workspace (entity_id = workspaceId). Bỏ nhánh Task sẽ khiến đề xuất bình luận/cập nhật
    /// thẻ — loại phổ biến nhất — không bao giờ bị đếm.
    /// </para>
    /// <b>Vì sao parse basis trong bộ nhớ:</b> tránh phụ thuộc bản dịch <c>jsonb @&gt;</c> cho một cột map
    /// dạng string; số bản ghi Pending trong một workspace bị chặn tự nhiên bởi con người duyệt, nên chi phí
    /// là chấp nhận được và hành vi là tất định trên mọi provider.
    /// </para>
    /// </summary>
    public static async Task EnsurePendingCapAsync(
        McpInvocationContext context,
        TeamNexusDbContext db,
        int maxPendingProposals,
        CancellationToken ct = default)
    {
        var boardIds = await db.Boards
            .AsNoTracking()
            .Where(board => board.WorkspaceId == context.WorkspaceId)
            .Select(board => board.Id)
            .ToListAsync(ct);

        var pendingBasis = await db.AiActionLogs
            .AsNoTracking()
            .Where(log => log.Status == AiActionStatus.Pending
                          && ((log.EntityType == AiEntityTypes.Board
                               && log.EntityId != null
                               && boardIds.Contains(log.EntityId.Value))
                              || (log.EntityType == AiEntityTypes.Workspace
                                  && log.EntityId == context.WorkspaceId)
                              || (log.EntityType == AiEntityTypes.Task
                                  && log.EntityId != null
                                  && db.Tasks.Any(task => task.Id == log.EntityId
                                                          && boardIds.Contains(task.BoardId)))))
            .Select(log => log.Basis)
            .ToListAsync(ct);

        var mcpPending = pendingBasis.Count(IsMcpSourced);

        if (mcpPending >= maxPendingProposals)
        {
            context.Fail(McpAuditStatus.InvalidRequest, "ProposalCapReached");
            throw new McpException(
                $"Không gian làm việc đang có {mcpPending}/{maxPendingProposals} đề xuất MCP chờ Quản lý duyệt. "
                + "Hãy nhờ Quản lý phê duyệt hoặc từ chối bớt các đề xuất đang tồn đọng trước khi gửi thêm.");
        }
    }
}
