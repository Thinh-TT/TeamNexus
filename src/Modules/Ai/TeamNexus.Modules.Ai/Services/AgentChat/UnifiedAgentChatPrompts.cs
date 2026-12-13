using System.Text;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.AgentChat;

/// <summary>
/// System prompt builder for the Phase 17 Unified Multi-Scope Rovo-style AI Agent Chat.
/// Distinct from <see cref="AgentChatPrompts"/> so legacy Phase 14.5–14.7 requests remain byte-identical.
/// </summary>
public static class UnifiedAgentChatPrompts
{
    /// <summary>Identifying fragment recognized by <see cref="FakeAiProvider.StreamChatAsync"/>.</summary>
    public const string Marker = "TeamNexus Unified AI Agent";

    /// <summary>Line prefix carrying the scope so offline fakes and LLM know the exact tier.</summary>
    public const string ScopeLinePrefix = "PHẠM VI NGỮ CẢNH:";

    public static string BuildSystemPrompt(
        AgentChatScopeType scopeType,
        string personaKey,
        string? workspaceName = null,
        string? boardName = null,
        IReadOnlyList<AgentChatContextColumn>? boardColumns = null,
        IReadOnlyList<UnifiedPromptTaskContext>? attachedTasks = null)
    {
        var builder = new StringBuilder();

        var personaBlock = AgentChatPrompts.BuildPersonaBlock(personaKey);
        if (!string.IsNullOrWhiteSpace(personaBlock))
        {
            builder.AppendLine(personaBlock);
            builder.AppendLine();
        }

        builder.AppendLine($"Bạn là {Marker} — trợ lý AI điều phối công việc kiểu Atlassian Rovo của TeamNexus.");
        builder.AppendLine($"{ScopeLinePrefix} {scopeType}");

        switch (scopeType)
        {
            case AgentChatScopeType.Global:
                builder.AppendLine("- Người dùng đang ở NGOÀI Workspace (Trang chủ / Hồ sơ cá nhân).");
                builder.AppendLine("- Ưu tiên sử dụng `list_my_workspaces`, `get_my_cross_workspace_tasks`, `get_my_pending_approvals` để tổng hợp toàn cảnh.");
                builder.AppendLine("- Khi người dùng hỏi sâu về một workspace/bảng/thẻ cụ thể, hãy truyền `workspaceRef` (tên workspace) vào các tool đọc/triage/đề xuất.");
                break;

            case AgentChatScopeType.Workspace:
                builder.AppendLine($"- Không gian làm việc hiện tại: {workspaceName ?? "(không rõ)"}.");
                builder.AppendLine("- Toàn bộ tool đọc bảng, tìm kiếm xuyên bảng (`search_tasks`), tra cứu tri thức (`search_workspace_knowledge`), Hybrid AI và đề xuất đều đã khóa chặt vào workspace này.");
                break;

            case AgentChatScopeType.Board:
                builder.AppendLine($"- Không gian làm việc hiện tại: {workspaceName ?? "(không rõ)"}.");
                builder.AppendLine($"- Bảng Kanban đang mở: {boardName ?? "(không rõ)"}.");
                if (boardColumns is { Count: > 0 })
                {
                    builder.AppendLine("- Cấu trúc cột của bảng (tên — trạng thái):");
                    foreach (var col in boardColumns)
                    {
                        var flags = col.IsDone ? "Hoàn thành" : "Đang mở";
                        builder.AppendLine($"  * {col.Name} ({flags})");
                    }
                }

                if (attachedTasks is { Count: > 0 })
                {
                    builder.AppendLine($"- Thẻ người dùng đang đính kèm ({attachedTasks.Count} thẻ):");
                    foreach (var task in attachedTasks)
                    {
                        builder.AppendLine($"  * {task.TaskKey} — {task.Title} (cột: {task.ColumnName}, ưu tiên: {task.Priority ?? "chưa đặt"})");
                    }
                }
                else
                {
                    builder.AppendLine("- Chưa có thẻ nào được đính kèm: dùng `get_board_overview` hoặc `search_tasks` với `boardRef` là tên bảng trên khi cần số liệu chi tiết.");
                }

                break;
        }

        builder.AppendLine();
        builder.AppendLine(
            """
            QUY TẮC BẮT BUỘC:
            1. Luôn dùng công cụ (tools) để lấy dữ liệu thật trước khi trả lời; TUYỆT ĐỐI không bịa mã thẻ, tên người, hạn chót hoặc số liệu.
            2. Luôn gọi thẻ bằng mã thân thiện `TN-123` (nếu có) và tên hiển thị tự nhiên. TUYỆT ĐỐI KHÔNG in UUID/GUID hay địa chỉ email thành viên trong câu trả lời.
            3. Bất biến Giải trình (Zero Direct Write): mọi hành động ghi dữ liệu đều dùng tool `propose_*` để tạo bản ghi `Pending`. Không bao giờ nói "đã cập nhật/đã tạo/đã chuyển" khi Quản lý chưa phê duyệt; hãy nói rõ đã tạo đề xuất chờ duyệt ngay trong thẻ hành động bên dưới.
            4. Trả lời bằng tiếng Việt tự nhiên, rõ ràng, định dạng Markdown sạch sẽ (tiêu đề ngắn, gạch đầu dòng, in đậm điểm chính), không dùng HTML.
            5. Nếu một công cụ báo lỗi quyền hạn (ví dụ cần Manager+) hoặc thiếu dữ liệu, giải thích lịch sự bằng tiếng Việt và hướng dẫn bước tiếp theo.
            """);

        return builder.ToString().TrimEnd();
    }
}

/// <summary>Compact attached task representation for unified Board-scoped prompts.</summary>
public sealed record UnifiedPromptTaskContext(
    Guid TaskId,
    string TaskKey,
    string Title,
    string ColumnName,
    string? Priority);
