namespace TeamNexus.Persistence.Data.Entities;

/// <summary>
/// Trạng thái của một lượt gọi MCP (Giai đoạn 16.1 §5.2). Lưu dạng text + CHECK
/// <c>ck_mcp_audit_logs_status</c> — đúng quy ước enum của schema.
/// </summary>
public enum McpAuditStatus
{
    Succeeded,
    Denied,
    InvalidRequest,
    RateLimited,
    Failed,
}

/// <summary>
/// Nhật ký append-only cho mọi lượt gọi endpoint <c>/mcp</c> đã xác thực thành công
/// (Giai đoạn 16.1 §5.2). Table: <c>mcp_audit_logs</c>.
/// <para>
/// <b>Append-only, không soft delete, không query filter.</b> Đây là lịch sử kiểm toán: nó phải còn đọc
/// được kể cả khi token đã bị xóa (nhờ <c>token_id = NULL</c> + <see cref="TokenNameSnapshot"/>). Dung
/// lượng được kiểm soát bằng <c>McpAuditRetentionRunner</c> (mặc định 90 ngày).
/// </para>
/// <para>
/// <b>Tuyệt đối không lưu</b> plaintext token, tham số thô của tool hay PII đầy đủ. Chỉ ghi các cột dưới
/// đây; <c>target_name</c> là tên tool/resource/prompt, không phải payload.
/// </para>
/// <para>
/// <b>Ghi nhận fail-soft:</b> <c>McpAuditWriter</c> bọc toàn bộ trong try/catch — một lỗi ghi nhật ký
/// không bao giờ được biến một lượt gọi MCP hợp lệ thành lỗi.
/// </para>
/// </summary>
public class McpAuditLog
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid WorkspaceId { get; set; }

    /// <summary><c>NULL</c> khi token đã bị xóa khỏi danh sách (FK <c>ON DELETE SET NULL</c>).</summary>
    public Guid? TokenId { get; set; }

    /// <summary>Bản sao tên token tại thời điểm gọi, giữ nguyên kể cả khi token đã bị xóa.</summary>
    public string TokenNameSnapshot { get; set; } = string.Empty;

    /// <summary>Người sở hữu token (actor chịu trách nhiệm cho lượt gọi).</summary>
    public Guid ActorUserId { get; set; }

    /// <summary>Ví dụ <c>tools/call</c>, <c>resources/read</c>, <c>prompts/get</c>; ở 16.1 là <c>http</c>.</summary>
    public string RpcMethod { get; set; } = string.Empty;

    /// <summary>Tên tool / URI resource / tên prompt, hoặc null khi chưa phân giải được.</summary>
    public string? TargetName { get; set; }

    /// <summary>Trích từ header <c>X-MCP-Client-Name</c> hoặc <c>User-Agent</c> (đã cắt gọn 100 ký tự).</summary>
    public string? ClientName { get; set; }

    public McpAuditStatus Status { get; set; } = McpAuditStatus.Succeeded;

    /// <summary>Mã lỗi ngắn gọn: <c>ScopeDenied</c>, <c>RateLimited</c>, <c>PayloadTooLarge</c>, …</summary>
    public string? ErrorCode { get; set; }

    public int LatencyMs { get; set; }

    /// <summary>Đề xuất <c>Pending</c> mà lượt gọi này sinh ra (nếu có) — liên kết sang Lớp Giải trình.</summary>
    public Guid? AiActionLogId { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
