using System.ComponentModel;
using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ModelContextProtocol;
using ModelContextProtocol.Server;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.DTOs.Mcp;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp.Tools;

/// <summary>
/// Nhóm C — 5 Strict Accountability Propose Tools (Giai đoạn 16.3 §4.2).
/// <para>
/// <b>Zero Direct Write là bất biến, không phải khuyến nghị.</b> Mỗi method chỉ gọi
/// <see cref="IAiActionService.RequestCreateSubtasksAsync"/> hoặc một `Request*` tương đương: hệ quả duy nhất
/// là MỘT dòng <c>ai_action_logs</c> ở trạng thái <c>Pending</c>. Không task/comment/document/label nào được
/// ghi ở bước này — việc ghi chỉ xảy ra khi con người bấm Phê duyệt trên Web UI (và có thể Hoàn tác 100%).
/// </para>
/// <para>
/// <b>Vì sao tool tự kiểm tra trước khi gọi service:</b> service là gateway chung của mọi nguồn (chat, agent,
/// Smart Setup). Ở đây kiểm tra sớm để (a) lỗi trả về là tiếng Việt đúng ngữ cảnh MCP, (b) không tạo bản ghi
/// Pending cho input chắc chắn sẽ fail lúc duyệt (VD: comment 4001 ký tự vượt cột), và (c) trần đề xuất MCP
/// được áp trước khi ghi.
/// </para>
/// </summary>
[McpServerToolType]
public static class McpAccountabilityTools
{
    public const int MaxSubtasks = 10;

    public const int MaxSubtaskTitleLength = 200;

    public const int MaxSubtaskDescriptionLength = 2_000;

    public const int MaxLabelNameLength = 80;

    public const int MaxCommentLength = 4_000;

    public const int MaxKnowledgeTitleLength = 300;

    public const int MaxKnowledgeContentLength = 400_000;

    private const string ReviewHint =
        "Đề xuất đang ở trạng thái Pending — Quản lý mở TeamNexus → Lịch sử AI để Phê duyệt hoặc Hoàn tác. "
        + "Token MCP không có quyền tự duyệt.";

    // ---- 1) subtasks --------------------------------------------------------

    [McpServerTool(Name = "propose_create_subtasks")]
    [Description(
        "ĐỀ XUẤT tạo 1–10 thẻ con trong một bảng (ghi nhận Pending, chưa tạo gì). Quản lý phải phê duyệt trên "
        + "Web UI; sau đó có thể Hoàn tác 100%. Dùng cho việc phân rã một mục tiêu đã được triage.")]
    public static Task<string> ProposeCreateSubtasks(
        McpInvocationContext context,
        McpEntityResolver resolver,
        IAiActionService actions,
        TeamNexusDbContext db,
        IOptions<McpOptions> mcpOptions,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Tên bảng (hoặc GUID) sẽ nhận các thẻ con.")] string boardRef,
        [Description("Danh sách 1–10 thẻ con cần đề xuất.")] IReadOnlyList<McpSubtaskProposalInput> tasks,
        [Description("Lý do ngắn gọn (1–500 ký tự) để Quản lý hiểu vì sao nên duyệt.")] string rationale,
        [Description("Tóm tắt tuỳ chọn của cả đề xuất (hiển thị cùng hàng chờ duyệt).")] string? summary = null)
        => McpToolRunner.RunAsync(context, "propose_create_subtasks", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Propose);
            context.EnsureManagerRole();

            var reason = McpBasisBuilder.ValidateRationale(rationale);

            if (tasks is null || tasks.Count == 0)
            {
                throw new McpException("Phải đề xuất ít nhất 1 thẻ con.");
            }

            if (tasks.Count > MaxSubtasks)
            {
                throw new McpException($"Tối đa {MaxSubtasks} thẻ con trong một đề xuất (nhận {tasks.Count}).");
            }

            var board = await resolver.ResolveBoardAsync(context.WorkspaceId!.Value, boardRef, ct);

            await McpBasisBuilder.EnsurePendingCapAsync(
                context, db, mcpOptions.Value.Effective.MaxPendingProposalsPerWorkspace, ct);

            Guid? sharedColumnId = null;
            var proposals = new List<SmartSetupTaskProposal>(tasks.Count);

            foreach (var task in tasks)
            {
                if (task is null)
                {
                    throw new McpException("Danh sách thẻ con chứa phần tử rỗng.");
                }

                var title = task.Title?.Trim();
                if (string.IsNullOrEmpty(title) || title.Length > MaxSubtaskTitleLength)
                {
                    throw new McpException($"Tiêu đề thẻ con phải có 1–{MaxSubtaskTitleLength} ký tự (nhận '{task.Title}').");
                }

                if (task.Description is { Length: > MaxSubtaskDescriptionLength })
                {
                    throw new McpException(
                        $"Mô tả thẻ con tối đa {MaxSubtaskDescriptionLength} ký tự (nhận {task.Description.Length}).");
                }

                var priority = NormalizePriority(task.Priority);

                var labels = new List<SmartSetupLabelSuggestion>();
                foreach (var labelName in task.Labels ?? [])
                {
                    var name = labelName?.Trim();
                    if (string.IsNullOrEmpty(name) || name.Length > MaxLabelNameLength)
                    {
                        throw new McpException(
                            $"Tên nhãn phải có 1–{MaxLabelNameLength} ký tự (nhận '{labelName}').");
                    }

                    // Exists = false: applier dùng nhãn có sẵn theo tên, hoặc tạo mới khi được duyệt.
                    labels.Add(new SmartSetupLabelSuggestion(null, name, Exists: false));
                }

                if (!string.IsNullOrWhiteSpace(task.ColumnRef))
                {
                    var column = await resolver.ResolveColumnAsync(board.Id, task.ColumnRef, ct);

                    if (sharedColumnId is null)
                    {
                        sharedColumnId = column.Id;
                    }
                    else if (sharedColumnId != column.Id)
                    {
                        throw new McpException(
                            "Tất cả thẻ con trong một đề xuất phải cùng một cột đích. Hãy gửi columnRef thống nhất hoặc bỏ trống để dùng cột đầu tiên.");
                    }
                }

                // Assignee luôn null: MCP không tự gán người, và việc gán là hành động của con người.
                proposals.Add(new SmartSetupTaskProposal(title, task.Description?.Trim(), priority, labels, null));
            }

            var request = new ConfirmSmartSetupRequest(reason, summary?.Trim(), proposals, sharedColumnId);

            var basis = McpBasisBuilder.Build(context, "propose_create_subtasks", reason, new Dictionary<string, object?>
            {
                ["taskCount"] = proposals.Count,
                ["columnId"] = sharedColumnId,
            });

            var log = await actions.RequestCreateSubtasksAsync(
                board.Id, request, context.ActorUserId!.Value, ct, basis);

            context.LinkedAiActionLogId = log.Id;

            return McpJson.Serialize(new McpProposalResult(
                log.Id,
                log.Status,
                log.Action,
                TaskKey: null,
                Board: board.Name,
                Summary: $"Đã ghi nhận đề xuất tạo {proposals.Count} thẻ con trên bảng '{board.Name}' — chưa tạo thẻ nào.",
                ReviewHint: ReviewHint));
        });

    // ---- 2) update task -----------------------------------------------------

    [McpServerTool(Name = "propose_update_task")]
    [Description(
        "ĐỀ XUẤT đổi tiêu đề/mô tả/ưu tiên/hạn chót của một thẻ (ghi nhận Pending, chưa sửa gì). "
        + "Bỏ trống một trường = giữ nguyên trường đó; gửi description rỗng = xoá mô tả.")]
    public static Task<string> ProposeUpdateTask(
        McpInvocationContext context,
        McpEntityResolver resolver,
        IAiActionService actions,
        TeamNexusDbContext db,
        IOptions<McpOptions> mcpOptions,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Mã thẻ TN-123 (hoặc GUID) cần cập nhật.")] string taskRef,
        [Description("Lý do ngắn gọn (1–500 ký tự) cho đề xuất.")] string rationale,
        [Description("Tiêu đề mới (1–200 ký tự); bỏ trống = giữ nguyên.")] string? title = null,
        [Description("Mô tả mới; gửi chuỗi rỗng để xoá; bỏ trống = giữ nguyên.")] string? description = null,
        [Description("Mức ưu tiên mới: Low, Medium, High, Urgent; bỏ trống = giữ nguyên.")] string? priority = null,
        [Description("Hạn chót mới dạng ISO-8601 (VD 2026-12-31T17:00:00+07:00); bỏ trống = giữ nguyên.")] string? dueDate = null)
        => McpToolRunner.RunAsync(context, "propose_update_task", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Propose);

            var reason = McpBasisBuilder.ValidateRationale(rationale);

            if (title is null && description is null && priority is null && dueDate is null)
            {
                throw new McpException(
                    "Đề xuất cập nhật phải có ít nhất một trường: title, description, priority hoặc dueDate.");
            }

            var task = await resolver.ResolveTaskAsync(context.WorkspaceId!.Value, taskRef, ct);

            await McpBasisBuilder.EnsurePendingCapAsync(
                context, db, mcpOptions.Value.Effective.MaxPendingProposalsPerWorkspace, ct);

            var snapshot = new Dictionary<string, object?>(StringComparer.Ordinal)
            {
                ["taskId"] = task.Id,
            };

            if (title is not null)
            {
                var trimmedTitle = title.Trim();
                if (trimmedTitle.Length is < 1 or > 200)
                {
                    throw new McpException("Tiêu đề thẻ phải có 1–200 ký tự.");
                }

                snapshot["title"] = trimmedTitle;
            }

            if (description is not null)
            {
                if (description.Length > 2_000)
                {
                    throw new McpException("Mô tả thẻ tối đa 2000 ký tự.");
                }

                // Chuỗi rỗng là tín hiệu XOÁ mô tả (TaskService.TrimToNull biến "" thành null).
                snapshot["description"] = description.Trim();
            }

            if (priority is not null)
            {
                snapshot["priority"] = NormalizePriority(priority);
            }

            if (dueDate is not null)
            {
                if (!DateTimeOffset.TryParse(
                        dueDate,
                        CultureInfo.InvariantCulture,
                        DateTimeStyles.RoundtripKind,
                        out var parsedDue))
                {
                    throw new McpException(
                        $"Hạn chót '{dueDate}' không phải ISO-8601 hợp lệ (VD: 2026-12-31T17:00:00+07:00).");
                }

                snapshot["dueDate"] = parsedDue.ToUniversalTime();
            }

            var afterSnapshot = JsonSerializer.Serialize(snapshot, McpJson.Options);
            var basis = McpBasisBuilder.Build(context, "propose_update_task", reason);

            var log = await actions.RequestUpdateTaskFieldsAsync(
                task.BoardId, task.Id, afterSnapshot, basis, context.ActorUserId!.Value, ct);

            context.LinkedAiActionLogId = log.Id;

            return McpJson.Serialize(new McpProposalResult(
                log.Id,
                log.Status,
                log.Action,
                $"TN-{task.TaskNumber}",
                Board: null,
                Summary: $"Đã ghi nhận đề xuất cập nhật thẻ TN-{task.TaskNumber} — chưa thay đổi dữ liệu.",
                ReviewHint: ReviewHint));
        });

    // ---- 3) move task -------------------------------------------------------

    [McpServerTool(Name = "propose_move_task")]
    [Description(
        "ĐỀ XUẤT chuyển một thẻ sang cột khác trong CÙNG bảng (ghi nhận Pending, chưa di chuyển). "
        + "Quản lý phê duyệt rồi có thể Hoàn tác về đúng cột cũ.")]
    public static Task<string> ProposeMoveTask(
        McpInvocationContext context,
        McpEntityResolver resolver,
        IAiActionService actions,
        TeamNexusDbContext db,
        IOptions<McpOptions> mcpOptions,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Mã thẻ TN-123 (hoặc GUID) cần di chuyển.")] string taskRef,
        [Description("Tên cột đích (hoặc GUID của cột) trong cùng bảng.")] string targetColumnRef,
        [Description("Lý do ngắn gọn (1–500 ký tự) cho đề xuất.")] string rationale)
        => McpToolRunner.RunAsync(context, "propose_move_task", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Propose);

            var reason = McpBasisBuilder.ValidateRationale(rationale);
            var task = await resolver.ResolveTaskAsync(context.WorkspaceId!.Value, taskRef, ct);
            var target = await resolver.ResolveColumnAsync(task.BoardId, targetColumnRef, ct);

            await McpBasisBuilder.EnsurePendingCapAsync(
                context, db, mcpOptions.Value.Effective.MaxPendingProposalsPerWorkspace, ct);

            var afterSnapshot = JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["taskId"] = task.Id,
                ["columnId"] = target.Id,
            }, McpJson.Options);

            var basis = McpBasisBuilder.Build(context, "propose_move_task", reason, new Dictionary<string, object?>
            {
                ["targetColumnName"] = target.Name,
                ["targetColumnIsDone"] = target.IsDone,
            });

            var log = await actions.RequestMoveTaskAsync(
                task.BoardId, task.Id, afterSnapshot, basis, context.ActorUserId!.Value, ct);

            context.LinkedAiActionLogId = log.Id;

            return McpJson.Serialize(new McpProposalResult(
                log.Id,
                log.Status,
                log.Action,
                $"TN-{task.TaskNumber}",
                Board: null,
                Summary: $"Đã ghi nhận đề xuất chuyển TN-{task.TaskNumber} sang cột '{target.Name}' — chưa di chuyển.",
                ReviewHint: ReviewHint));
        });

    // ---- 4) comment ---------------------------------------------------------

    [McpServerTool(Name = "propose_task_comment")]
    [Description(
        "ĐỀ XUẤT thêm bình luận vào một thẻ (ghi nhận Pending, chưa đăng). Nội dung do chính chủ token viết khi "
        + "được duyệt — phù hợp cho báo cáo điều tra kỹ thuật/đề xuất kiểm chứng.")]
    public static Task<string> ProposeTaskComment(
        McpInvocationContext context,
        McpEntityResolver resolver,
        IAiActionService actions,
        TeamNexusDbContext db,
        IOptions<McpOptions> mcpOptions,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Mã thẻ TN-123 (hoặc GUID) sẽ nhận bình luận.")] string taskRef,
        [Description("Nội dung bình luận Markdown (1–4000 ký tự).")] string contentMarkdown,
        [Description("Lý do ngắn gọn (1–500 ký tự) cho đề xuất.")] string rationale)
        => McpToolRunner.RunAsync(context, "propose_task_comment", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Propose);

            var reason = McpBasisBuilder.ValidateRationale(rationale);

            var content = contentMarkdown?.Trim();
            if (string.IsNullOrEmpty(content) || content.Length > MaxCommentLength)
            {
                throw new McpException($"Nội dung bình luận phải có 1–{MaxCommentLength} ký tự.");
            }

            var task = await resolver.ResolveTaskAsync(context.WorkspaceId!.Value, taskRef, ct);

            await McpBasisBuilder.EnsurePendingCapAsync(
                context, db, mcpOptions.Value.Effective.MaxPendingProposalsPerWorkspace, ct);

            var afterSnapshot = JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["taskId"] = task.Id,
                ["content"] = content,
            }, McpJson.Options);

            var basis = McpBasisBuilder.Build(context, "propose_task_comment", reason, new Dictionary<string, object?>
            {
                ["contentLength"] = content.Length,
            });

            var log = await actions.RequestChatCommentAsync(
                task.Id, context.ActorUserId!.Value, afterSnapshot, basis, ct);

            context.LinkedAiActionLogId = log.Id;

            return McpJson.Serialize(new McpProposalResult(
                log.Id,
                log.Status,
                log.Action,
                $"TN-{task.TaskNumber}",
                Board: null,
                Summary: $"Đã ghi nhận đề xuất bình luận cho TN-{task.TaskNumber} — chưa đăng.",
                ReviewHint: ReviewHint));
        });

    // ---- 5) knowledge document ---------------------------------------------

    [McpServerTool(Name = "propose_knowledge_document")]
    [Description(
        "ĐỀ XUẤT thêm một tài liệu vào kho tri thức RAG của workspace (ghi nhận Pending, chưa ghi tài liệu). "
        + "Khi được duyệt, tài liệu được chia đoạn và chờ nhúng embedding.")]
    public static Task<string> ProposeKnowledgeDocument(
        McpInvocationContext context,
        IAiActionService actions,
        TeamNexusDbContext db,
        IOptions<McpOptions> mcpOptions,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Tiêu đề tài liệu (1–300 ký tự).")] string title,
        [Description("Toàn bộ nội dung tài liệu (1–400000 ký tự).")] string contentMarkdown,
        [Description("Lý do ngắn gọn (1–500 ký tự) cho đề xuất.")] string rationale)
        => McpToolRunner.RunAsync(context, "propose_knowledge_document", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.Propose);
            context.EnsureManagerRole();

            var reason = McpBasisBuilder.ValidateRationale(rationale);

            var trimmedTitle = title?.Trim();
            if (string.IsNullOrEmpty(trimmedTitle) || trimmedTitle.Length > MaxKnowledgeTitleLength)
            {
                throw new McpException($"Tiêu đề tài liệu phải có 1–{MaxKnowledgeTitleLength} ký tự.");
            }

            var content = contentMarkdown;
            if (string.IsNullOrWhiteSpace(content) || content.Length > MaxKnowledgeContentLength)
            {
                throw new McpException(
                    $"Nội dung tài liệu phải có 1–{MaxKnowledgeContentLength} ký tự.");
            }

            await McpBasisBuilder.EnsurePendingCapAsync(
                context, db, mcpOptions.Value.Effective.MaxPendingProposalsPerWorkspace, ct);

            var afterSnapshot = JsonSerializer.Serialize(new Dictionary<string, object?>
            {
                ["title"] = trimmedTitle,
                ["content"] = content,
            }, McpJson.Options);

            var basis = McpBasisBuilder.Build(context, "propose_knowledge_document", reason, new Dictionary<string, object?>
            {
                ["titleLength"] = trimmedTitle.Length,
                ["contentLength"] = content.Length,
            });

            var log = await actions.RequestCreateKnowledgeDocumentAsync(
                context.WorkspaceId!.Value, context.ActorUserId!.Value, afterSnapshot, basis, ct);

            context.LinkedAiActionLogId = log.Id;

            return McpJson.Serialize(new McpProposalResult(
                log.Id,
                log.Status,
                log.Action,
                TaskKey: null,
                Board: null,
                Summary: $"Đã ghi nhận đề xuất thêm tài liệu '{trimmedTitle}' vào kho tri thức — chưa ghi tài liệu.",
                ReviewHint: ReviewHint));
        });

    // ---- helpers ------------------------------------------------------------

    /// <summary>Chuẩn hoá priority sang tên enum canonical; null/rỗng ⇒ null (giữ nguyên giá trị hiện tại).</summary>
    private static string? NormalizePriority(string? priority)
    {
        if (string.IsNullOrWhiteSpace(priority))
        {
            return null;
        }

        var trimmed = priority.Trim();

        foreach (var candidate in Enum.GetValues<TaskPriority>())
        {
            if (string.Equals(candidate.ToString(), trimmed, StringComparison.OrdinalIgnoreCase))
            {
                return candidate.ToString();
            }
        }

        throw new McpException(
            $"Mức ưu tiên '{priority}' không hợp lệ. Giá trị hợp lệ: Low, Medium, High, Urgent.");
    }
}
