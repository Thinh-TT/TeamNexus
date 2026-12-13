using System.ComponentModel;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using ModelContextProtocol;
using ModelContextProtocol.Server;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.DTOs.Mcp;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp.Tools;

/// <summary>
/// Nhóm A — Read &amp; Semantic RAG (Giai đoạn 16.2 §4.2): 5 tool chỉ đọc, yêu cầu scope <c>read</c>.
/// <para>
/// Mỗi method chỉ làm 3 việc: kiểm tra scope, gọi <see cref="McpWorkspaceReader"/>, serialize. Mọi thứ còn
/// lại (phân quyền live role, chống IDOR, sanitize PII, lỗi có cấu trúc, ghi nhật ký) nằm ở tầng hạ tầng —
/// đúng nguyên tắc "một tool mới không được phép quên guardrail".
/// </para>
/// <para>
/// Class là <c>static</c> có chủ đích: SDK từng không hỗ trợ constructor-DI cho class
/// <c>[McpServerToolType]</c> (issue #234), nên mọi dependency được resolve qua <b>method parameter</b> —
/// cơ chế đã được SDK tài liệu hoá ("any parameter that can be satisfied by the IServiceProvider ...
/// will be resolved from the IServiceProvider rather than from the argument collection").
/// </para>
/// </summary>
[McpServerToolType]
public static class McpWorkspaceReadTools
{
    [McpServerTool(Name = "list_boards")]
    [Description(
        "Liệt kê tất cả bảng Kanban trong không gian làm việc kèm số thẻ, danh sách cột và các cờ "
        + "isDone/isInReview/isClarification. Dùng để biết tên bảng trước khi gọi get_board_overview.")]
    public static Task<string> ListBoards(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken)
        => McpToolRunner.RunAsync(context, "list_boards", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var boards = await reader.ReadBoardsAsync(context.WorkspaceId!.Value, ct);
            return McpJson.Serialize(boards);
        });

    [McpServerTool(Name = "get_board_overview")]
    [Description(
        "Tóm tắt cấu trúc một bảng theo từng cột, số thẻ quá hạn/ưu tiên cao/khẩn cấp và danh sách thẻ tóm gọn "
        + "(TN-123, tiêu đề, cột, ưu tiên, hạn chót, người phụ trách). Tối đa 50 thẻ.")]
    public static Task<string> GetBoardOverview(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Tên bảng (ví dụ 'Sprint 1') hoặc GUID của bảng.")] string boardRef)
        => McpToolRunner.RunAsync(context, "get_board_overview", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var overview = await reader.ReadBoardOverviewAsync(context.WorkspaceId!.Value, boardRef, ct);
            return McpJson.Serialize(overview);
        });

    [McpServerTool(Name = "search_tasks")]
    [Description(
        "Tìm kiếm & lọc thẻ xuyên bảng trong không gian làm việc. Hỗ trợ tìm thẳng theo mã TN-123. "
        + "Trả tối đa 25 thẻ tóm gọn.")]
    public static Task<string> SearchTasks(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Từ khóa tìm trong tiêu đề/mô tả, hoặc mã thẻ dạng TN-123.")] string? query = null,
        [Description("Giới hạn trong một bảng (tên bảng hoặc GUID). Bỏ trống = mọi bảng.")] string? boardRef = null,
        [Description("Mức ưu tiên: Low, Medium, High hoặc Urgent.")] string? priority = null,
        [Description("false = chỉ lấy thẻ CHƯA xong; true/bỏ trống = không lọc theo trạng thái hoàn thành.")] bool? isCompleted = null,
        [Description("true = chỉ lấy thẻ quá hạn (chưa xong và quá hạn chót).")] bool? overdueOnly = null,
        [Description("Số thẻ tối đa (1..25, mặc định 10).")] int limit = 10)
        => McpToolRunner.RunAsync(context, "search_tasks", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var result = await reader.SearchTasksAsync(
                context.WorkspaceId!.Value,
                context.ActorUserId!.Value,
                query,
                boardRef,
                priority,
                isCompleted,
                overdueOnly,
                limit,
                ct);

            return McpJson.Serialize(result);
        });

    [McpServerTool(Name = "get_task_detail")]
    [Description(
        "Đọc chi tiết một thẻ: mô tả Markdown, nhãn, hạn chót, người phụ trách, tối đa 15 bình luận gần nhất "
        + "(đã lọc email) và liên kết GitHub PR/Issue.")]
    public static Task<string> GetTaskDetail(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Mã thẻ TN-123 hoặc GUID của thẻ.")] string taskRef)
        => McpToolRunner.RunAsync(context, "get_task_detail", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var detail = await reader.ReadTaskDetailAsync(context.WorkspaceId!.Value, taskRef, ct);
            return McpJson.Serialize(detail);
        });

    [McpServerTool(Name = "search_workspace_knowledge")]
    [Description(
        "Truy vấn ngữ nghĩa (pgvector) kho tri thức của không gian làm việc: tài liệu kiến trúc, quy ước, spec. "
        + "Trả tối đa 8 đoạn tri thức gần nhất kèm tên tài liệu nguồn.")]
    public static Task<string> SearchWorkspaceKnowledge(
        McpInvocationContext context,
        McpWorkspaceReader reader,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Câu hỏi hoặc nội dung cần tra cứu trong kho tri thức.")] string query,
        [Description("Số đoạn tri thức tối đa (1..8, mặc định 5).")] int topK = 5)
        => McpToolRunner.RunAsync(context, "search_workspace_knowledge", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Read);

            var result = await reader.SearchKnowledgeAsync(context.WorkspaceId!.Value, query, topK, ct);
            return McpJson.Serialize(result);
        });
}

/// <summary>
/// Nhóm B — Hybrid AI System-1 &amp; ONNX Cascade (Giai đoạn 16.2 §4.2): 2 tool suy luận chỉ đọc, yêu cầu
/// scope <c>triage</c>. Không tool nào ghi dữ liệu.
/// </summary>
[McpServerToolType]
public static class McpHybridAiTools
{
    [McpServerTool(Name = "triage_task_draft")]
    [Description(
        "Phân loại một thẻ NHÁP (chưa tồn tại) bằng tầng Hybrid AI System-1 (ONNX Cascade + Jev): domain, "
        + "workType, priority, cờ cần review bảo mật, confidence, routingAdvice và decisionSource. "
        + "Không ghi dữ liệu — muốn tạo thẻ hãy dùng tool đề xuất (propose_create_subtasks).")]
    public static Task<string> TriageTaskDraft(
        McpInvocationContext context,
        McpEntityResolver resolver,
        ITaskTriageService triage,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Tên bảng (hoặc GUID) quyết định bộ từ vựng domain/workType của workspace.")] string boardRef,
        [Description("Tiêu đề thẻ nháp (1..200 ký tự).")] string title,
        [Description("Mô tả thẻ nháp (tối đa 4000 ký tự).")] string? description = null)
        => McpToolRunner.RunAsync(context, "triage_task_draft", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Triage);

            var trimmedTitle = title?.Trim();
            if (string.IsNullOrEmpty(trimmedTitle) || trimmedTitle.Length > 200)
            {
                throw new McpException("Tiêu đề thẻ phải có 1..200 ký tự.");
            }

            if (description is { Length: > 4000 })
            {
                throw new McpException("Mô tả thẻ tối đa 4000 ký tự.");
            }

            var board = await resolver.ResolveBoardAsync(context.WorkspaceId!.Value, boardRef, ct);

            var response = await triage.TriageAsync(
                board.Id,
                new TaskTriageRequest(trimmedTitle, description),
                context.ActorUserId!.Value,
                ct);

            return McpJson.Serialize(McpTriageResultDto.From(board.Name, trimmedTitle, response));
        });

    [McpServerTool(Name = "suggest_task_assignees")]
    [Description(
        "Xếp hạng thành viên phù hợp nhất cho một thẻ dựa trên kỹ năng, khối lượng WIP và capacity. "
        + "Trả displayName + vai trò + độ tin cậy — KHÔNG BAO GIỜ trả email.")]
    public static Task<string> SuggestTaskAssignees(
        McpInvocationContext context,
        McpEntityResolver resolver,
        ITaskTriageService triage,
        TeamNexusDbContext db,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Mã thẻ TN-123 hoặc GUID của thẻ cần gợi ý người phụ trách.")] string taskRef)
        => McpToolRunner.RunAsync(context, "suggest_task_assignees", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Triage);

            var workspaceId = context.WorkspaceId!.Value;
            var task = await resolver.ResolveTaskAsync(workspaceId, taskRef, ct);

            var response = await triage.SuggestAssigneesAsync(
                task.BoardId, task.Id, context.ActorUserId!.Value, ct);

            var candidateIds = response.Candidates.Select(candidate => candidate.UserId).ToList();
            var profiles = await db.WorkspaceMembers
                .AsNoTracking()
                .Where(member => member.WorkspaceId == workspaceId && candidateIds.Contains(member.UserId))
                .Select(member => new { member.UserId, member.PrimaryRole, member.MemberType })
                .ToDictionaryAsync(member => member.UserId, ct);

            var recommended = response.RecommendedUserId is { } recommendedId
                ? response.Candidates.FirstOrDefault(candidate => candidate.UserId == recommendedId)?.DisplayName
                : null;

            var dto = new McpAssigneeSuggestionDto(
                $"TN-{task.TaskNumber}",
                McpPayloadSanitizer.Text(recommended, 120),
                response.ConfidenceScore,
                response.RoutingAdvice,
                response.Candidates
                    .Select(candidate => new McpAssigneeCandidateDto(
                        McpPayloadSanitizer.Text(candidate.DisplayName, 120) ?? "Không rõ",
                        profiles.TryGetValue(candidate.UserId, out var profile)
                            ? McpPayloadSanitizer.Title(profile.PrimaryRole)
                            : null,
                        profiles.TryGetValue(candidate.UserId, out var profileType)
                            ? profileType.MemberType.ToString()
                            : MemberType.Human.ToString(),
                        candidate.Probability,
                        McpPayloadSanitizer.Text(candidate.Reason, 300)))
                    .ToList(),
                response.Degraded,
                response.Model,
                response.LatencyMs);

            return McpJson.Serialize(dto);
        });
}
