namespace TeamNexus.Persistence.Data.Entities;

/// <summary>
/// Workspace-scoped API token used to authenticate the stateless MCP endpoint (<c>POST /mcp</c>,
/// Giai đoạn 16.1 §3.1). Table: <c>workspace_mcp_tokens</c>.
/// <para>
/// <b>Chỉ lưu hash một chiều.</b> Chuỗi <c>plainToken</c> (<c>tnx_mcp_&lt;prefix8&gt;_&lt;secret43&gt;</c>)
/// chỉ xuất hiện đúng một lần trong phản hồi <c>201 Created</c>; database chỉ giữ
/// <see cref="TokenHash"/> = SHA-256 hex (64 ký tự) và <see cref="TokenPrefix"/> để nhận diện trên UI.
/// Không có mã hoá hai chiều (<c>IDataProtectionProvider</c>) ở đây là cố ý: máy chủ không bao giờ cần
/// giải mã lại token, nên một khoá bị lộ sẽ không thể dựng lại được plaintext.
/// </para>
/// <para>
/// <b>Không khai báo navigation property</b> tới <see cref="Workspace"/> / <see cref="ApplicationUser"/>
/// (cùng lý do như <see cref="WorkspaceWebhookEndpoint"/>): <c>Workspace</c> có global query filter
/// <c>deleted_at == null</c>, và một navigation bắt buộc không có filter tương ứng sẽ sinh cảnh báo
/// <c>EF10622</c> — phá cổng build <c>0 Warning</c>. Việc ẩn token của workspace đã xóa mềm được xử lý ở
/// tầng service (Live Workspace Membership check trả <c>403</c>).
/// </para>
/// </summary>
public class WorkspaceMcpToken : IAuditableEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid WorkspaceId { get; set; }

    /// <summary>Người sở hữu token; quyền thực tế của người này được kiểm tra lại ở mỗi request.</summary>
    public Guid CreatedByUserId { get; set; }

    /// <summary>Tên gợi nhớ do quản lý đặt, ví dụ <c>"Cursor — Dev Backend"</c> (varchar 100).</summary>
    public string Name { get; set; } = string.Empty;

    /// <summary>
    /// Phần nhìn thấy được của token: <c>tnx_mcp_&lt;prefix8&gt;</c> (16 ký tự) — dùng để hiển thị
    /// <c>tnx_mcp_7f3a9c12••••••••</c> trên Web UI mà không lộ secret.
    /// </summary>
    public string TokenPrefix { get; set; } = string.Empty;

    /// <summary>
    /// SHA-256 hex (64 ký tự, lowercase) của plaintext token. Unique index
    /// <c>uq_workspace_mcp_tokens_hash</c> biến việc xác thực thành một tra cứu điểm O(log n).
    /// </summary>
    public string TokenHash { get; set; } = string.Empty;

    /// <summary>
    /// Các scope được cấp (jsonb array), giá trị thuộc <c>["read","triage","propose","execute_agent"]</c>.
    /// Map thẳng từ <c>List&lt;string&gt;</c> sang <c>jsonb</c> — cùng tiền lệ <c>WorkspaceMember.Skills</c>.
    /// </summary>
    public List<string> AllowedScopes { get; set; } = [];

    /// <summary><c>NULL</c> = không hết hạn. Luôn lưu UTC (<c>timestamptz</c>).</summary>
    public DateTimeOffset? ExpiresAt { get; set; }

    /// <summary>Cập nhật theo kiểu throttled (tối đa 1 lần mỗi <c>Mcp:LastUsedThrottleSeconds</c>).</summary>
    public DateTimeOffset? LastUsedAt { get; set; }

    /// <summary><c>NOT NULL</c> = đã bị thu hồi tức thời; mọi request mang token này trả <c>401</c>.</summary>
    public DateTimeOffset? RevokedAt { get; set; }

    public Guid? RevokedByUserId { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
