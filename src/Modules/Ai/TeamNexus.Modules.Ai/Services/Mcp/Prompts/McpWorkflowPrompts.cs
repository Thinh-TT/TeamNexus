using System.ComponentModel;
using Microsoft.Extensions.AI;
using ModelContextProtocol;
using ModelContextProtocol.Server;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Modules.Board.Services;

namespace TeamNexus.Modules.Ai.Services.Mcp.Prompts;

/// <summary>
/// 3 MCP Prompt templates (Giai đoạn 16.2 §4.4): workflow hướng dẫn External AI Client đi qua đúng chuỗi
/// tool — RAG trước, System-1 triage sau, và <b>mọi thay đổi phải là đề xuất chờ Quản lý duyệt</b>.
/// <para>
/// <b>Builder tách khỏi attribute method</b> để Pure test kiểm chứng nội dung mà không cần DI/HTTP: một
/// prompt là văn bản, không phải endpoint. Attribute method chỉ kiểm tra scope rồi trả message.
/// </para>
/// <para>
/// Prompt tuyệt đối không chứa email thành viên hay bí mật tích hợp; tham số do client gửi lên được cắt gọn
/// để một chuỗi dài không thể làm phình context của model.
/// </para>
/// </summary>
[McpServerPromptType]
public static class McpWorkflowPrompts
{
    public const string SprintHealthAuditName = "sprint_health_audit";

    public const string TriageAndPlanTaskName = "triage_and_plan_task";

    public const string InvestigateTaskWithRagName = "investigate_task_with_rag";

    [McpServerPrompt(Name = SprintHealthAuditName)]
    [Description("Quy trình kiểm tra sức khỏe sprint: đọc summary/bảng, tìm thẻ quá hạn, đối chiếu kho tri thức.")]
    public static IEnumerable<ChatMessage> SprintHealthAudit(
        McpInvocationContext context,
        [Description("Tên bảng cần kiểm tra (bỏ trống = toàn bộ không gian làm việc).")] string? boardRef = null)
        => Guard(context, () => BuildSprintHealthAudit(boardRef));

    [McpServerPrompt(Name = TriageAndPlanTaskName)]
    [Description("Quy trình phân loại System-1 và tách một mục tiêu thành 3–6 sub-task có tiêu chí nghiệm thu.")]
    public static IEnumerable<ChatMessage> TriageAndPlanTask(
        McpInvocationContext context,
        [Description("Tên bảng sẽ nhận các sub-task.")] string boardRef,
        [Description("Mục tiêu tính năng cần phân rã.")] string featureGoal)
        => Guard(context, () => BuildTriageAndPlan(boardRef, featureGoal));

    [McpServerPrompt(Name = InvestigateTaskWithRagName)]
    [Description("Quy trình điều tra một thẻ: chi tiết thẻ → kho tri thức → bình luận kỹ thuật đề xuất.")]
    public static IEnumerable<ChatMessage> InvestigateTaskWithRag(
        McpInvocationContext context,
        [Description("Mã thẻ dạng TN-123.")] string taskRef)
        => Guard(context, () => BuildInvestigateTask(taskRef));

    // ---- pure builders (Pure test target) -----------------------------------

    public static IReadOnlyList<ChatMessage> BuildSprintHealthAudit(string? boardRef)
    {
        var board = McpPayloadSanitizer.Text(boardRef, 120);

        var scope = board is null
            ? "toàn bộ không gian làm việc"
            : $"bảng '{board}'";

        return
        [
            new ChatMessage(ChatRole.User,
                "Bạn là trợ lý điều hành dự án của TeamNexus. Hãy kiểm tra sức khỏe sprint cho " + scope + ".\n"
                + "Thực hiện tuần tự:\n"
                + "1) Đọc resource `teamnexus://workspace/summary` để lấy Project Health Score và số liệu tổng.\n"
                + "2) Đọc resource `teamnexus://workspace/boards` (hoặc gọi tool `list_boards`) để biết cột và cờ isDone.\n"
                + (board is null
                    ? "3) Gọi tool `get_board_overview` cho từng bảng cần xem.\n"
                    : $"3) Gọi tool `get_board_overview` với boardRef = \"{board}\".\n")
                + "4) Gọi tool `search_tasks` với overdueOnly = true để liệt kê thẻ quá hạn.\n"
                + "5) Gọi tool `search_workspace_knowledge` để đối chiếu quy ước/spec liên quan nếu cần.\n"
                + "Sau đó lập báo cáo ngắn gồm: điểm nghẽn chính, thẻ rủi ro nhất, và các hành động đề xuất.\n"
                + "Mọi thay đổi dữ liệu phải gửi qua tool đề xuất (propose_*), sẽ ở trạng thái Pending và CHỈ "
                + "được áp dụng sau khi Quản lý phê duyệt trên Web UI. Không tự bịa mã TN hoặc email thành viên."),
        ];
    }

    public static IReadOnlyList<ChatMessage> BuildTriageAndPlan(string boardRef, string featureGoal)
    {
        var board = McpPayloadSanitizer.Text(boardRef, 120) ?? "(chưa xác định)";
        var goal = McpPayloadSanitizer.Text(featureGoal, 600) ?? "(chưa xác định)";

        return
        [
            new ChatMessage(ChatRole.User,
                $"Bạn là trợ lý phân rã công việc cho bảng '{board}' của TeamNexus.\n"
                + $"Mục tiêu tính năng: {goal}\n"
                + "Thực hiện tuần tự:\n"
                + "1) Gọi tool `search_workspace_knowledge` để lấy bối cảnh kiến trúc/quy ước liên quan.\n"
                + "2) Gọi tool `triage_task_draft` với boardRef, title và description để lấy phân loại System-1 "
                + "(domain, workType, priority, confidence, decisionSource).\n"
                + "3) Dựa trên kết quả, tách mục tiêu thành 3–6 sub-task, mỗi sub-task có tiêu chí nghiệm thu rõ ràng "
                + "và ưu tiên hợp lý.\n"
                + "4) Gửi DUY NHẤT MỘT đề xuất bằng tool `propose_create_subtasks` (kèm rationale). Đề xuất sẽ ở "
                + "trạng thái Pending cho tới khi Quản lý phê duyệt — không được gọi bất kỳ tool ghi trực tiếp nào.\n"
                + "Trình bày lại cho người dùng danh sách sub-task đã đề xuất và nhắc rằng cần Quản lý duyệt."),
        ];
    }

    public static IReadOnlyList<ChatMessage> BuildInvestigateTask(string taskRef)
    {
        var task = McpPayloadSanitizer.Text(taskRef, 60) ?? "(chưa xác định)";

        return
        [
            new ChatMessage(ChatRole.User,
                $"Bạn là kỹ sư điều tra sự cố cho TeamNexus. Hãy phân tích thẻ '{task}'.\n"
                + "Thực hiện tuần tự:\n"
                + "1) Gọi tool `get_task_detail` với taskRef để đọc mô tả, nhãn, bình luận gần nhất và liên kết GitHub.\n"
                + "2) Gọi tool `search_workspace_knowledge` với ngữ cảnh của thẻ để tìm tài liệu kiến trúc/quy ước liên quan.\n"
                + "3) Tổng hợp phân tích: nguyên nhân khả dĩ, hướng khắc phục, rủi ro và bước kiểm chứng.\n"
                + "4) Gửi bình luận kỹ thuật bằng tool `propose_task_comment` (kèm rationale). Bình luận sẽ ở trạng "
                + "thái Pending cho tới khi Quản lý phê duyệt — không tự ghi trực tiếp vào thẻ.\n"
                + "Không suy đoán email hay danh tính ngoài displayName đã có trong dữ liệu."),
        ];
    }

    /// <summary>
    /// Cổng scope + chuyển lỗi domain thành <see cref="McpException"/> để client thấy message sạch. Prompt
    /// không có <c>McpToolRunner</c> (không trả JSON) nhưng vẫn phải đánh dấu trạng thái audit.
    /// </summary>
    private static IReadOnlyList<ChatMessage> Guard(
        McpInvocationContext context,
        Func<IReadOnlyList<ChatMessage>> build)
    {
        try
        {
            context.EnsureScope(McpScopes.Read);
            return build();
        }
        catch (BoardModuleException ex)
        {
            context.Fail(Persistence.Data.Entities.McpAuditStatus.Denied, context.LastErrorCode ?? "Forbidden");
            throw new McpException(ex.Message);
        }
    }
}
