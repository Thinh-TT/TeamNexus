using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp;

/// <summary>
/// Bối cảnh của một lượt gọi <c>/mcp</c> đã xác thực (Giai đoạn 16.1 §3.2), sống theo scoped của request.
/// <para>
/// <b>Vì sao cần một object scoped thay vì nhét mọi thứ vào <c>HttpContext.Items</c>:</b> các MCP tool ở
/// Sub-phase 16.2/16.3 được SDK resolve từ <c>HttpContext.RequestServices</c>, nên chúng cần một
/// dependency có kiểu để biết "ai đang gọi, workspace nào, token nào, scope nào" — <c>Items</c> chỉ là
/// <c>object</c> và mọi điểm đọc phải tự cast.
/// </para>
/// <para>
/// <b>Chỉ là dữ liệu của request hiện tại.</b> Không có token plaintext, không có cache; middleware nạp
/// sau khi xác thực và dọn cùng scope.
/// </para>
/// </summary>
public sealed class McpInvocationContext
{
    public Guid? WorkspaceId { get; private set; }

    public Guid? TokenId { get; private set; }

    public string? TokenName { get; private set; }

    public string? TokenPrefix { get; private set; }

    public Guid? ActorUserId { get; private set; }

    /// <summary>Vai trò workspace <b>thực tế</b> tại thời điểm gọi (Live Role Check), không phải vai trò lúc tạo token.</summary>
    public WorkspaceRole? ActorWorkspaceRole { get; private set; }

    public IReadOnlyList<string> AllowedScopes { get; private set; } = [];

    /// <summary>Đọc từ <c>X-MCP-Client-Name</c> / <c>User-Agent</c>, tối đa 100 ký tự.</summary>
    public string? ClientName { get; private set; }

    /// <summary>
    /// JSON-RPC method thật (<c>tools/call</c>, <c>resources/read</c>, …). Ở 16.1 nhật ký ghi <c>http</c>
    /// vì host MCP chưa được kích hoạt; 16.2 sẽ nạp giá trị thật vào đây.
    /// </summary>
    public string RpcMethod { get; set; } = "http";

    /// <summary>Tên tool / URI resource / tên prompt — dùng cho cột <c>target_name</c> và phân tích sau này.</summary>
    public string? TargetName { get; set; }

    /// <summary>Đề xuất <c>Pending</c> mà tool vừa tạo (16.3) — nối lượt gọi vào Lớp Giải trình.</summary>
    public Guid? LinkedAiActionLogId { get; set; }

    /// <summary>Mã lỗi ngắn gọn do tool/middleware set để nhật ký ghi được lý do thất bại.</summary>
    public string? LastErrorCode { get; set; }

    /// <summary>
    /// Kết quả nghiệp vụ của lượt gọi, do tầng tool set qua <see cref="McpToolRunner"/> (Giai đoạn 16.2).
    /// <para>
    /// <b>Vì sao cần:</b> lỗi tool trong MCP KHÔNG phải lỗi HTTP — server trả <c>200 OK</c> kèm
    /// <c>CallToolResult.IsError = true</c>. Nếu không có trường này, nhật ký sẽ ghi "Succeeded" cho một
    /// lượt gọi bị từ chối và bảng Audit Logs trên Web UI sẽ nói dối. Middleware dùng
    /// <c>OutcomeStatus ?? MapStatus(http)</c>.
    /// </para>
    /// </summary>
    public McpAuditStatus? OutcomeStatus { get; set; }

    /// <summary>Đánh dấu lượt gọi thất bại kèm mã lỗi ngắn — gọi trước khi ném <c>McpException</c>.</summary>
    public void Fail(McpAuditStatus status, string errorCode)
    {
        OutcomeStatus = status;
        LastErrorCode = errorCode;
    }

    public bool IsAuthenticated => TokenId.HasValue && WorkspaceId.HasValue && ActorUserId.HasValue;

    /// <summary>Nạp bối cảnh sau khi <c>McpAuthValidator</c> xác thực thành công (hoặc đủ để ghi nhật ký).</summary>
    public void Populate(WorkspaceMcpToken token, WorkspaceRole? actorRole, string? clientName)
    {
        WorkspaceId = token.WorkspaceId;
        TokenId = token.Id;
        TokenName = token.Name;
        TokenPrefix = token.TokenPrefix;
        ActorUserId = token.CreatedByUserId;
        ActorWorkspaceRole = actorRole;
        AllowedScopes = token.AllowedScopes;
        ClientName = clientName;
    }

    public bool HasScope(string scope) => AllowedScopes.Contains(scope, StringComparer.Ordinal);

    /// <summary>
    /// Cổng scope cho từng tool: thiếu scope ⇒ 403 <c>ScopeDenied</c>. 16.2/16.3 gọi hàm này trước khi
    /// chạm dữ liệu nghiệp vụ.
    /// </summary>
    public void EnsureScope(string requiredScope)
    {
        if (HasScope(requiredScope))
        {
            return;
        }

        LastErrorCode = "ScopeDenied";
        throw new ForbiddenException(
            $"Token MCP không có quyền '{requiredScope}'. Hãy tạo token mới có đủ quyền cần thiết.");
    }

    /// <summary>
    /// Cổng vai trò cho tool đòi <c>Manager+</c> (đề xuất subtask/tài liệu, chạy ReAct Agent): kiểm tra
    /// vai trò <b>hiện hành</b> của chủ token, không phải vai trò lúc tạo.
    /// </summary>
    public void EnsureWorkspaceRole(WorkspaceRole requiredRole)
    {
        var actual = ActorWorkspaceRole ?? WorkspaceRole.Member;

        if (IWorkspaceAccess.IsAtLeast(actual, requiredRole))
        {
            return;
        }

        LastErrorCode = "InsufficientRole";
        throw new ForbiddenException(
            $"Hành động này cần vai trò {requiredRole} trở lên trong không gian làm việc.");
    }

    /// <summary>Đường tắt của <see cref="EnsureWorkspaceRole"/> cho các tool chỉ Manager/Admin được dùng.</summary>
    public void EnsureManagerRole() => EnsureWorkspaceRole(WorkspaceRole.Manager);
}
