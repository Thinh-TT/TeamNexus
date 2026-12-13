using System.Text.Json;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.AgentChat;

/// <summary>
/// Unified 19-tool schema catalog for Phase 17 Rovo-style AI Agent Chat:
/// 3 Global portfolio tools + full parity with all 14 Stateless MCP tools + 2 workspace summary/pending helpers.
/// <para>
/// <b>Scope Locking:</b> In <see cref="AgentChatScopeType.Workspace"/> and <see cref="AgentChatScopeType.Board"/>,
/// workspace tools intentionally omit <c>workspaceRef</c> from their schema — the executor binds the locked
/// <c>workspaceId</c> server-side so an LLM can never cross tenant boundaries.
/// </para>
/// </summary>
public static class UnifiedChatToolCatalog
{
    public static IReadOnlyList<AiToolDefinition> GetToolsForScope(AgentChatScopeType scopeType)
    {
        var list = new List<AiToolDefinition>();
        var isGlobal = scopeType == AgentChatScopeType.Global;

        if (isGlobal)
        {
            list.Add(new(
                "list_my_workspaces",
                "Liệt kê tất cả không gian làm việc (workspaces) mà người dùng đang tham gia kèm vai trò, số bảng, thẻ mở, thẻ quá hạn và điểm sức khỏe.",
                Schema(new Dictionary<string, object>())));

            list.Add(new(
                "get_my_cross_workspace_tasks",
                "Tìm danh sách thẻ công việc đang được giao cho người dùng hiện tại xuyên mọi workspace (có thể lọc quá hạn, sắp đến hạn, độ ưu tiên).",
                Schema(new Dictionary<string, object>
                {
                    ["overdueOnly"] = Bool("true = chỉ lấy thẻ quá hạn."),
                    ["dueWithinDays"] = Int("Số ngày sắp đến hạn (1..90)."),
                    ["priority"] = Str("Low, Medium, High hoặc Urgent."),
                    ["limit"] = Int("Số thẻ tối đa (1..25, mặc định 15)."),
                })));

            list.Add(new(
                "get_my_pending_approvals",
                "Liệt kê các đề xuất AI (AiActionLog) đang ở trạng thái Pending chờ người dùng phê duyệt xuyên các workspace có quyền Manager+.",
                Schema(new Dictionary<string, object>
                {
                    ["limit"] = Int("Số đề xuất tối đa (1..25, mặc định 10)."),
                })));
        }

        // ---- Read & Semantic RAG (7 tools) ---------------------------------
        list.Add(new(
            "get_workspace_summary",
            "Đọc tổng quan một workspace: Project Health Score (0–100), số bảng, thẻ mở/xong/quá hạn, AI Personas và chế độ Jev.",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>())));

        list.Add(new(
            "list_boards",
            "Liệt kê tất cả bảng Kanban trong workspace kèm số thẻ, danh sách cột và cờ isDone/isInReview/isClarification.",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>())));

        list.Add(new(
            "get_board_overview",
            "Tóm tắt chi tiết một bảng Kanban theo từng cột, số thẻ quá hạn/ưu tiên cao/khẩn cấp và danh sách tối đa 50 thẻ (mã TN-123).",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["boardRef"] = Str("Tên bảng (ví dụ 'Sprint 1') hoặc GUID của bảng."),
            }, required: ["boardRef"])));

        list.Add(new(
            "search_tasks",
            "Tìm kiếm & lọc thẻ xuyên bảng trong workspace (hỗ trợ tìm thẳng theo mã TN-123, từ khóa, bảng, độ ưu tiên, quá hạn).",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["query"] = Str("Từ khóa tiêu đề/mô tả hoặc mã thẻ TN-123."),
                ["boardRef"] = Str("Tên bảng hoặc GUID (bỏ trống = mọi bảng)."),
                ["priority"] = Str("Low, Medium, High hoặc Urgent."),
                ["isCompleted"] = Bool("false = chỉ lấy thẻ chưa xong; true/bỏ trống = không lọc trạng thái hoàn thành."),
                ["overdueOnly"] = Bool("true = chỉ lấy thẻ quá hạn."),
                ["limit"] = Int("Số thẻ tối đa (1..25, mặc định 10)."),
            })));

        list.Add(new(
            "get_task_detail",
            "Đọc chi tiết đầy đủ của một thẻ TN-123: mô tả Markdown, nhãn, hạn chót, người phụ trách, tối đa 15 bình luận gần nhất và liên kết GitHub PR/Issue.",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["taskRef"] = Str("Mã thẻ dạng TN-123 hoặc GUID."),
            }, required: ["taskRef"])));

        list.Add(new(
            "search_workspace_knowledge",
            "Truy vấn ngữ nghĩa (pgvector RAG) trong Kho tri thức của workspace: tài liệu kiến trúc, quy ước, đặc tả.",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["query"] = Str("Câu hỏi hoặc nội dung cần tra cứu trong kho tri thức."),
                ["topK"] = Int("Số đoạn tri thức tối đa (1..8, mặc định 5)."),
            }, required: ["query"])));

        list.Add(new(
            "list_pending_actions",
            "Xem tối đa 20 đề xuất AI đang ở trạng thái Pending trong workspace để tránh tạo trùng lặp.",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>())));

        // ---- Hybrid AI System-1 & ONNX Cascade (2 tools) -------------------
        list.Add(new(
            "triage_task_draft",
            "Phân loại một thẻ NHÁP bằng Hybrid AI System-1 (ONNX Cascade + Jev): domain, workType, priority, cờ review bảo mật, độ tin cậy và decisionSource.",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["boardRef"] = Str("Tên bảng hoặc GUID."),
                ["title"] = Str("Tiêu đề thẻ nháp (1..200 ký tự)."),
                ["description"] = Str("Mô tả thẻ nháp (tối đa 4000 ký tự)."),
            }, required: ["boardRef", "title"])));

        list.Add(new(
            "suggest_task_assignees",
            "Xếp hạng thành viên phù hợp nhất cho thẻ TN-123 dựa trên kỹ năng, WIP hiện tại và capacity.",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["taskRef"] = Str("Mã thẻ TN-123 hoặc GUID."),
            }, required: ["taskRef"])));

        // ---- Strict Accountability Proposals (5 tools) ---------------------
        list.Add(new(
            "propose_create_subtasks",
            "ĐỀ XUẤT tạo 1–10 thẻ con trên bảng (tạo bản ghi Pending trong Lớp Giải trình, cần Manager+ duyệt). Chưa ghi thẳng vào bảng.",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["boardRef"] = Str("Tên bảng hoặc GUID nhận các thẻ con."),
                ["summary"] = Str("Tóm tắt ngắn cho cả đề xuất."),
                ["rationale"] = Str("Lý do ngắn gọn (1–500 ký tự) để Quản lý xem xét duyệt."),
                ["tasks"] = new Dictionary<string, object>
                {
                    ["type"] = "array",
                    ["description"] = "Danh sách 1–10 thẻ con cần đề xuất.",
                    ["items"] = new Dictionary<string, object>
                    {
                        ["type"] = "object",
                        ["properties"] = new Dictionary<string, object>
                        {
                            ["title"] = Str("Tiêu đề thẻ con (1..200 ký tự)."),
                            ["description"] = Str("Mô tả chi tiết và tiêu chí nghiệm thu."),
                            ["priority"] = Str("Low, Medium, High hoặc Urgent."),
                            ["labels"] = new Dictionary<string, object>
                            {
                                ["type"] = "array",
                                ["items"] = Str("Tên nhãn."),
                            },
                            ["columnRef"] = Str("Tên cột đích (tuỳ chọn, phải thống nhất giữa các thẻ)."),
                        },
                        ["required"] = new[] { "title" },
                    },
                },
            }, required: ["boardRef", "tasks", "rationale"])));

        list.Add(new(
            "propose_update_task",
            "ĐỀ XUẤT cập nhật tiêu đề/mô tả/ưu tiên/hạn chót của thẻ TN-123 (tạo bản ghi Pending trong Lớp Giải trình).",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["taskRef"] = Str("Mã thẻ TN-123 hoặc GUID."),
                ["rationale"] = Str("Lý do ngắn gọn (1–500 ký tự)."),
                ["title"] = Str("Tiêu đề mới (bỏ qua = giữ nguyên)."),
                ["description"] = Str("Mô tả mới (gửi chuỗi rỗng = xóa; bỏ qua = giữ nguyên)."),
                ["priority"] = Str("Low, Medium, High hoặc Urgent."),
                ["dueDate"] = Str("Hạn chót dạng ISO-8601 (VD: 2026-12-31T17:00:00+07:00)."),
            }, required: ["taskRef", "rationale"])));

        list.Add(new(
            "propose_move_task",
            "ĐỀ XUẤT chuyển thẻ TN-123 sang cột khác trong cùng bảng (tạo bản ghi Pending trong Lớp Giải trình).",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["taskRef"] = Str("Mã thẻ TN-123 hoặc GUID."),
                ["targetColumnRef"] = Str("Tên cột đích trong cùng bảng."),
                ["rationale"] = Str("Lý do ngắn gọn (1–500 ký tự)."),
            }, required: ["taskRef", "targetColumnRef", "rationale"])));

        list.Add(new(
            "propose_task_comment",
            "ĐỀ XUẤT đăng bình luận Markdown lên thẻ TN-123 (tạo bản ghi Pending trong Lớp Giải trình).",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["taskRef"] = Str("Mã thẻ TN-123 hoặc GUID."),
                ["contentMarkdown"] = Str("Nội dung bình luận Markdown (1..4000 ký tự)."),
                ["rationale"] = Str("Lý do ngắn gọn (1–500 ký tự)."),
            }, required: ["taskRef", "contentMarkdown", "rationale"])));

        list.Add(new(
            "propose_knowledge_document",
            "ĐỀ XUẤT thêm tài liệu mới vào Kho tri thức RAG của workspace (tạo bản ghi Pending, cần Manager+ duyệt).",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["title"] = Str("Tiêu đề tài liệu (1..300 ký tự)."),
                ["contentMarkdown"] = Str("Nội dung Markdown của tài liệu."),
                ["rationale"] = Str("Lý do ngắn gọn (1–500 ký tự)."),
            }, required: ["title", "contentMarkdown", "rationale"])));

        // ---- Async ReAct Agent Execution (2 tools) -------------------------
        list.Add(new(
            "trigger_agent_run",
            "Kích hoạt lượt chạy ReAct Agent Executor bất đồng bộ cho thẻ TN-123 đã gán cho một AI Persona (chỉ Manager+).",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["taskRef"] = Str("Mã thẻ TN-123 hoặc GUID đã gán AI Persona."),
                ["previousRunId"] = Str("GUID lượt chạy trước đang chờ làm rõ (nếu chạy lại)."),
            }, required: ["taskRef"])));

        list.Add(new(
            "get_agent_run_status",
            "Đọc trạng thái lượt chạy ReAct Agent Executor theo runId.",
            SchemaWithOptionalWorkspace(isGlobal, new Dictionary<string, object>
            {
                ["runId"] = Str("GUID lượt chạy Agent."),
            }, required: ["runId"])));

        return list;
    }

    public static string GetDisplayLabel(string toolName) => toolName switch
    {
        "list_my_workspaces" => "Tổng hợp danh sách Workspace",
        "get_my_cross_workspace_tasks" => "Tìm công việc cá nhân xuyên dự án",
        "get_my_pending_approvals" => "Kiểm tra đề xuất chờ phê duyệt",
        "get_workspace_summary" => "Đọc sức khỏe không gian làm việc",
        "list_boards" => "Liệt kê các bảng Kanban",
        "get_board_overview" => "Phân tích tổng quan bảng Kanban",
        "search_tasks" => "Tìm kiếm thẻ công việc",
        "get_task_detail" => "Đọc chi tiết thẻ & GitHub links",
        "search_workspace_knowledge" => "Tra cứu Kho tri thức (pgvector RAG)",
        "list_pending_actions" => "Xem hàng chờ Giải trình",
        "triage_task_draft" => "Phân loại Hybrid AI (System-1)",
        "suggest_task_assignees" => "Gợi ý người phụ trách phù hợp",
        "propose_create_subtasks" => "Đề xuất tạo các thẻ con",
        "propose_update_task" => "Đề xuất cập nhật thông tin thẻ",
        "propose_move_task" => "Đề xuất di chuyển thẻ sang cột khác",
        "propose_task_comment" => "Đề xuất thêm bình luận kỹ thuật",
        "propose_knowledge_document" => "Đề xuất nạp tài liệu Kho tri thức",
        "trigger_agent_run" => "Kích hoạt ReAct Agent Executor",
        "get_agent_run_status" => "Kiểm tra tiến độ ReAct Agent",
        _ => toolName,
    };

    private static string SchemaWithOptionalWorkspace(
        bool includeWorkspaceRef,
        Dictionary<string, object> properties,
        IReadOnlyList<string>? required = null)
    {
        var finalProps = new Dictionary<string, object>(properties);
        var finalRequired = required is null ? new List<string>() : new List<string>(required);

        if (includeWorkspaceRef)
        {
            finalProps["workspaceRef"] = Str("Tên workspace hoặc GUID của workspace cần truy vấn.");
            if (!finalRequired.Contains("workspaceRef", StringComparer.Ordinal))
            {
                finalRequired.Add("workspaceRef");
            }
        }

        return Schema(finalProps, finalRequired.Count > 0 ? finalRequired : null);
    }

    private static string Schema(
        Dictionary<string, object> properties,
        IReadOnlyList<string>? required = null)
    {
        var obj = new Dictionary<string, object>
        {
            ["type"] = "object",
            ["properties"] = properties,
        };

        if (required is { Count: > 0 })
        {
            obj["required"] = required;
        }

        return JsonSerializer.Serialize(obj);
    }

    private static Dictionary<string, object> Str(string description) => new()
    {
        ["type"] = "string",
        ["description"] = description,
    };

    private static Dictionary<string, object> Bool(string description) => new()
    {
        ["type"] = "boolean",
        ["description"] = description,
    };

    private static Dictionary<string, object> Int(string description) => new()
    {
        ["type"] = "integer",
        ["description"] = description,
    };
}
