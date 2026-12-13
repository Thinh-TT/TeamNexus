namespace TeamNexus.Modules.Ai.DTOs.Mcp;

/// <summary>
/// Một dòng Nhật ký MCP (Giai đoạn 16.1 §6.2). Chỉ chứa metadata của lượt gọi: tên token (snapshot),
/// actor, method/target, client, trạng thái, mã lỗi, độ trễ và liên kết tới đề xuất <c>Pending</c> nếu có.
/// Tuyệt đối không chứa tham số thô hay secret.
/// </summary>
public sealed record McpAuditLogResponse(
    Guid Id,
    DateTimeOffset CreatedAt,
    Guid? TokenId,
    string TokenName,
    Guid ActorUserId,
    string ActorDisplayName,
    string RpcMethod,
    string? TargetName,
    string? ClientName,
    string Status,
    string? ErrorCode,
    int LatencyMs,
    Guid? AiActionLogId,
    string? AiActionStatus);

/// <summary>
/// Một trang Nhật ký MCP. <see cref="NextCursor"/> là keyset cursor đục với client
/// (<c>"{createdAt:O}|{id:D}"</c> — cùng định dạng <c>WorkspaceActivityService</c>).
/// </summary>
public sealed record McpAuditPageResponse(
    IReadOnlyList<McpAuditLogResponse> Items,
    string? NextCursor,
    bool HasMore);
