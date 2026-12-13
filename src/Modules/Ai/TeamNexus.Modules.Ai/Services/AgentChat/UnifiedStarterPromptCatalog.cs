using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.AgentChat;

/// <summary>
/// Context-aware starter prompts displayed on the Rovo-style welcome grid and `/` slash menu (Phase 17).
/// Aligned with the MCP workflow prompts (<c>sprint_health_audit</c>, <c>triage_and_plan_task</c>,
/// <c>investigate_task_with_rag</c>) and adapted cleanly per scope.
/// </summary>
public static class UnifiedStarterPromptCatalog
{
    public static IReadOnlyList<StarterPromptDto> ForScope(
        AgentChatScopeType scopeType,
        string? workspaceName,
        string? boardName,
        int attachedTaskCount)
        => scopeType switch
        {
            AgentChatScopeType.Global =>
            [
                new(
                    "global-workspaces-summary",
                    "Tóm tắt các workspace của tôi",
                    "Tổng hợp tiến độ, thẻ mở, thẻ quá hạn và điểm sức khỏe từng không gian.",
                    "Hãy tóm tắt ngắn gọn tình trạng hiện tại của tất cả không gian làm việc tôi đang tham gia, chỉ ra workspace nào cần chú ý nhất.",
                    "Tổng quan",
                    RequiresInput: false,
                    Placeholder: null),
                new(
                    "global-my-overdue-tasks",
                    "Việc quá hạn & ưu tiên hôm nay",
                    "Rà soát các thẻ được giao cho tôi xuyên mọi workspace.",
                    "Liệt kê các công việc đang giao cho tôi xuyên các workspace, ưu tiên thẻ quá hạn hoặc sắp đến hạn, và gợi ý thứ tự xử lý hôm nay.",
                    "Cá nhân",
                    RequiresInput: false,
                    Placeholder: null),
                new(
                    "global-pending-approvals",
                    "Đề xuất AI đang chờ duyệt",
                    "Kiểm tra các hành động AI Pending cần bạn phê duyệt.",
                    "Kiểm tra danh sách đề xuất AI đang ở trạng thái Pending chờ tôi phê duyệt ở các workspace tôi quản lý.",
                    "Giải trình",
                    RequiresInput: false,
                    Placeholder: null),
                new(
                    "global-drilldown-workspace",
                    "Hỏi sâu về một workspace",
                    "Tra cứu nhanh bảng, thẻ hoặc kho tri thức của một workspace bất kỳ.",
                    "Hãy kiểm tra chi tiết tình hình dự án trong workspace: ",
                    "Tra cứu",
                    RequiresInput: true,
                    Placeholder: "Nhập tên workspace bạn muốn xem..."),
            ],

            AgentChatScopeType.Workspace =>
            [
                new(
                    "ws-sprint-health-audit",
                    "Kiểm tra sức khỏe Sprint & điểm nghẽn",
                    "Đối chiếu Health Score, các bảng và thẻ quá hạn trong workspace.",
                    $"Thực hiện kiểm tra sức khỏe tổng thể workspace '{workspaceName ?? "hiện tại"}': đọc summary, kiểm tra các bảng, liệt kê thẻ quá hạn/rủi ro cao và đề xuất hành động cải thiện.",
                    "Giám sát",
                    RequiresInput: false,
                    Placeholder: null),
                new(
                    "ws-rag-search",
                    "Tra cứu Kho tri thức dự án (RAG)",
                    "Hỏi đáp dựa trên tài liệu kiến trúc, spec đã nhúng pgvector.",
                    "Tra cứu trong kho tri thức của workspace về chủ đề: ",
                    "Tri thức",
                    RequiresInput: true,
                    Placeholder: "Nhập câu hỏi kiến trúc, API, quy chuẩn..."),
                new(
                    "ws-triage-and-plan",
                    "Phân loại & tách việc cho tính năng mới",
                    "Chạy Hybrid AI (ONNX/Jev) để triage và đề xuất danh sách thẻ con.",
                    "Hãy dùng Hybrid AI phân loại và tách mục tiêu sau thành 3–5 thẻ công việc trên bảng phù hợp (tạo đề xuất chờ duyệt): ",
                    "Lập kế hoạch",
                    RequiresInput: true,
                    Placeholder: "Mô tả tính năng hoặc mục tiêu cần phân rã..."),
                new(
                    "ws-overdue-and-assignees",
                    "Thẻ quá hạn & gợi ý người phụ trách",
                    "Tìm thẻ trễ hạn xuyên bảng và xếp hạng thành viên phù hợp.",
                    "Tìm các thẻ quá hạn hoặc ưu tiên cao chưa xong trong workspace và gợi ý người phụ trách phù hợp cho từng thẻ nổi bật.",
                    "Điều phối",
                    RequiresInput: false,
                    Placeholder: null),
            ],

            AgentChatScopeType.Board when attachedTaskCount > 0 =>
            [
                new(
                    "board-investigate-attached-rag",
                    "Điều tra thẻ đang gắn kèm RAG",
                    "Đọc chi tiết thẻ, GitHub PR/Issue liên kết và đối chiếu kho tri thức.",
                    "Hãy đọc chi tiết các thẻ tôi đang đính kèm (kèm liên kết GitHub và bình luận), tra cứu kho tri thức liên quan rồi đề xuất hướng xử lý hoặc bình luận kỹ thuật.",
                    "Phân tích",
                    RequiresInput: false,
                    Placeholder: null),
                new(
                    "board-suggest-assignee",
                    "Gợi ý người phụ trách phù hợp nhất",
                    "Dùng Hybrid AI (System-1) đánh giá kỹ năng & khối lượng WIP.",
                    "Hãy phân tích kỹ năng và khối lượng WIP hiện tại để gợi ý người phụ trách phù hợp nhất cho các thẻ tôi đang đính kèm.",
                    "Điều phối",
                    RequiresInput: false,
                    Placeholder: null),
                new(
                    "board-split-subtasks",
                    "Tách thẻ đang gắn thành các subtask",
                    "Phân rã thành 3–5 thẻ con rõ tiêu chí nghiệm thu qua Lớp Giải trình.",
                    $"Dựa trên các thẻ đang đính kèm ở bảng '{boardName ?? "hiện tại"}', hãy đề xuất tách thành 3–5 thẻ con cụ thể (dùng propose_create_subtasks chờ Quản lý duyệt).",
                    "Lập kế hoạch",
                    RequiresInput: false,
                    Placeholder: null),
                new(
                    "board-propose-update-move",
                    "Đề xuất cập nhật hoặc chuyển cột",
                    "Chỉnh hạn chót, độ ưu tiên hoặc chuyển cột chờ duyệt inline.",
                    "Hãy rà soát các thẻ đang đính kèm và đề xuất cập nhật độ ưu tiên/hạn chót hoặc chuyển sang cột tiếp theo nếu phù hợp (qua propose_*).",
                    "Hành động",
                    RequiresInput: false,
                    Placeholder: null),
            ],

            _ =>
            [
                new(
                    "board-overview-progress",
                    "Tóm tắt tiến độ bảng hiện tại",
                    "Thống kê số thẻ theo cột, thẻ quá hạn và điểm nghẽn nổi bật.",
                    $"Hãy tóm tắt nhanh tình hình bảng '{boardName ?? "hiện tại"}': số lượng thẻ mỗi cột, thẻ ưu tiên cao/quá hạn và việc cần ưu tiên ngay.",
                    "Tổng quan",
                    RequiresInput: false,
                    Placeholder: null),
                new(
                    "board-health-risks",
                    "Rà soát thẻ trễ hạn & đề xuất điều chỉnh",
                    "Tìm thẻ rủi ro trễ hạn trên bảng và đề xuất phương án xử lý.",
                    $"Kiểm tra các thẻ chưa xong hoặc quá hạn trên bảng '{boardName ?? "hiện tại"}', đối chiếu với kho tri thức (nếu có) và đề xuất hướng xử lý.",
                    "Giám sát",
                    RequiresInput: false,
                    Placeholder: null),
                new(
                    "board-plan-new-feature",
                    "Phân rã tính năng mới trên bảng này",
                    "Dùng System-1 triage + đề xuất danh sách thẻ mới chờ Quản lý duyệt.",
                    $"Trên bảng '{boardName ?? "hiện tại"}', hãy chạy triage và đề xuất tạo 3–5 thẻ công việc cho mục tiêu: ",
                    "Lập kế hoạch",
                    RequiresInput: true,
                    Placeholder: "Nhập mô tả tính năng cần thêm vào bảng..."),
                new(
                    "board-rag-check",
                    "Đối chiếu quy chuẩn với Kho tri thức",
                    "Truy vấn tài liệu kiến trúc liên quan tới các thẻ trên bảng.",
                    "Tra cứu kho tri thức của workspace để kiểm tra quy chuẩn cho chủ đề: ",
                    "Tri thức",
                    RequiresInput: true,
                    Placeholder: "Nhập quy chuẩn hoặc phần hệ thống cần tra cứu..."),
            ],
        };
}
