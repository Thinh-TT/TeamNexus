using System.ComponentModel;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ModelContextProtocol;
using ModelContextProtocol.Server;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.DTOs.Mcp;
using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.Agent;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Modules.Ai.Services.Mcp.Tools;

/// <summary>
/// Nhóm D — 2 Async ReAct Agent Execution Tools (Giai đoạn 16.3 §4.2).
/// <para>
/// <b>Bất đồng bộ là bất biến:</b> <c>trigger_agent_run</c> chỉ gọi <c>IAgentRunService.StartAsync</c> (nó chèn
/// dòng <c>Running</c> rồi trả về ngay), không chờ vòng ReAct. Một HTTP proxy của AI IDE không được giữ mở
/// hàng chục giây chỉ để đợi một vòng tool-calling.
/// </para>
/// <para>
/// <b>Tool KHÔNG tự đổi Assignee.</b> Agent chỉ chạy khi thẻ đã được con người gán cho một AI Persona; nếu
/// chưa, tool trả lỗi tiếng Việt hướng dẫn gán trên Web UI — "một click = một hành động" giữ nguyên.
/// </para>
/// </summary>
[McpServerToolType]
public static class McpAgentExecutionTools
{
    /// <summary>Số tool trace tối đa trả về — đủ để chẩn đoán, không làm phình context window.</summary>
    public const int MaxTraceEntries = 20;

    private const string TriggerToolName = "trigger_agent_run";

    [McpServerTool(Name = TriggerToolName)]
    [Description(
        "KÍCH HOẠT một lượt chạy ReAct Agent bất đồng bộ cho thẻ đã gán AI Persona. Trả NGAY runId + trạng thái "
        + "Running (không chờ Agent chạy xong); dùng get_agent_run_status để theo dõi. "
        + "Không tự đổi người phụ trách và không tự duyệt kết quả của Agent.")]
    public static Task<string> TriggerAgentRun(
        McpInvocationContext context,
        McpEntityResolver resolver,
        IAgentRunService runs,
        TeamNexusDbContext db,
        IOptions<McpOptions> mcpOptions,
        IOptions<AgentOptions> agentOptions,
        TimeProvider clock,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("Mã thẻ TN-123 (hoặc GUID) đã được gán cho AI Agent Persona.")] string taskRef,
        [Description("Tuỳ chọn: GUID của run trước đang chờ làm rõ, khi chạy lại sau khi con người trả lời.")] string? previousRunId = null)
        => McpToolRunner.RunAsync(context, TriggerToolName, loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.ExecuteAgent);
            context.EnsureManagerRole();

            var task = await resolver.ResolveTaskAsync(context.WorkspaceId!.Value, taskRef, ct);
            var workspaceId = context.WorkspaceId!.Value;

            // Pre-check persona: `StartAsync` cũng kiểm tra, nhưng thông điệp của nó bằng tiếng Anh và không
            // cho biết Persona nào đang phụ trách — hai thứ mà một AI client cần để tự sửa.
            var assigneeId = await db.Tasks
                .AsNoTracking()
                .Where(row => row.Id == task.Id)
                .Select(row => row.AssigneeId)
                .FirstAsync(ct);

            WorkspaceMember? membership = null;
            if (assigneeId is { } agentCandidate)
            {
                membership = await db.WorkspaceMembers
                    .AsNoTracking()
                    .FirstOrDefaultAsync(
                        member => member.WorkspaceId == workspaceId
                                  && member.UserId == agentCandidate
                                  && member.MemberType == MemberType.AiAgent,
                        ct);
            }

            if (membership is null)
            {
                context.Fail(McpAuditStatus.InvalidRequest, "AgentNotAssigned");
                throw new McpException(
                    $"Thẻ TN-{task.TaskNumber} chưa được gán cho AI Agent Persona nên không thể chạy Agent. "
                    + "Hãy mở thẻ trên TeamNexus và gán người phụ trách là một AI Persona (Tech Lead, QA & Security, …), "
                    + "rồi gọi lại tool này. Tool không tự đổi người phụ trách.");
            }

            Guid? previousId = null;
            if (!string.IsNullOrWhiteSpace(previousRunId))
            {
                if (!Guid.TryParse(previousRunId.Trim(), out var parsedPrevious))
                {
                    throw new McpException(
                        $"'previousRunId' không phải GUID hợp lệ: '{previousRunId}'. Bỏ trống nếu đây là lượt chạy mới.");
                }

                previousId = parsedPrevious;
            }

            await EnsureAgentQuotaAsync(
                context, db, clock, mcpOptions.Value.Effective.AgentTriggerPerHour, ct);

            var run = await runs.StartAsync(task.Id, context.ActorUserId!.Value, previousId, ct);
            var persona = membership.PersonaKey ?? PersonaCatalog.GeneralKey;

            var effective = agentOptions.Value.Effective;

            return McpJson.Serialize(new McpAgentRunStartedDto(
                run.Id,
                $"TN-{task.TaskNumber}",
                persona,
                run.Status,
                new McpAgentGuardrailsDto(
                    effective.MaxToolCalls,
                    effective.RunTimeoutSeconds,
                    effective.MaxRunTokens)));
        });

    [McpServerTool(Name = "get_agent_run_status")]
    [Description(
        "Đọc trạng thái một lượt chạy Agent theo runId: Running/AwaitingClarification/AwaitingApproval/Completed/Failed, "
        + "số tool/LLM call, token, tool trace đã lọc PII và đề xuất Pending mà Agent đã tạo (nếu có).")]
    public static Task<string> GetAgentRunStatus(
        McpInvocationContext context,
        IAgentRunService runs,
        TeamNexusDbContext db,
        ILoggerFactory loggerFactory,
        CancellationToken cancellationToken,
        [Description("GUID của lượt chạy Agent do trigger_agent_run trả về.")] string runId)
        => McpToolRunner.RunAsync(context, "get_agent_run_status", loggerFactory, cancellationToken, async ct =>
        {
            context.EnsureScope(McpScopes.ExecuteAgent);

            if (!Guid.TryParse(runId?.Trim(), out var id))
            {
                throw new McpException($"'runId' không phải GUID hợp lệ: '{runId}'.");
            }

            // Cross-tenant guard: run thuộc workspace khác phải giống hệt "không tồn tại".
            var runWorkspace = await db.AgentRuns
                .AsNoTracking()
                .Where(run => run.Id == id)
                .Select(run => (Guid?)run.WorkspaceId)
                .FirstOrDefaultAsync(ct);

            if (runWorkspace is null || runWorkspace != context.WorkspaceId)
            {
                throw new McpException($"Không tìm thấy lượt chạy Agent '{id}' trong không gian làm việc này.");
            }

            var detail = await runs.GetAsync(id, context.ActorUserId!.Value, ct);

            var taskNumber = await db.Tasks
                .IgnoreQueryFilters()
                .AsNoTracking()
                .Where(task => task.Id == detail.Run.TaskId)
                .Select(task => (long?)task.TaskNumber)
                .FirstOrDefaultAsync(ct);

            var pendingActionLogIds = new List<Guid>();
            if (detail.Run.AiActionLogId is { } actionLogId)
            {
                var isPending = await db.AiActionLogs
                    .AsNoTracking()
                    .AnyAsync(log => log.Id == actionLogId && log.Status == AiActionStatus.Pending, ct);

                if (isPending)
                {
                    pendingActionLogIds.Add(actionLogId);
                }
            }

            var trace = detail.ToolCallTrace
                .TakeLast(MaxTraceEntries)
                .Select(entry => new McpAgentToolTraceDto(
                    McpPayloadSanitizer.Text(entry.Name, 64) ?? "tool",
                    McpPayloadSanitizer.Text(entry.ResultSummary, 300),
                    entry.IsError,
                    entry.DurationMs))
                .ToList();

            return McpJson.Serialize(new McpAgentRunStatusDto(
                detail.Run.Id,
                $"TN-{taskNumber ?? 0}",
                detail.Run.Status,
                detail.Run.StopReason,
                detail.Run.ToolCallCount,
                detail.Run.LlmCallCount,
                detail.Run.TotalTokens,
                trace,
                McpPayloadSanitizer.Text(detail.Run.ClarificationQuestion, 500),
                McpPayloadSanitizer.Text(detail.Run.Error, 300),
                detail.Run.AiActionLogId,
                pendingActionLogIds,
                detail.Run.TraceTruncated,
                detail.Run.StartedAt,
                detail.Run.FinishedAt));
        });

    /// <summary>
    /// Hạn mức <c>trigger_agent_run</c> mỗi giờ trên một workspace (<c>Mcp:AgentTriggerPerHour</c>).
    /// <para>
    /// Đếm trên <c>mcp_audit_logs</c> (đã có index keyset theo workspace + created_at) với
    /// <c>status = Succeeded</c>: chỉ lượt chạy THẬT SỰ được kích hoạt mới tính, các lần bị từ chối (chưa gán
    /// persona, sai GUID…) không ăn hạn mức của người khác.
    /// </para>
    /// <b>Fail-open:</b> nếu audit ghi lỗi (fail-soft) thì bộ đếm thiếu và ngưỡng có thể bị vượt — chấp nhận
    /// có chủ đích, vì biến một lỗi hạ tầng thành chặn nghiệp vụ còn tệ hơn.
    /// </summary>
    private static async Task EnsureAgentQuotaAsync(
        McpInvocationContext context,
        TeamNexusDbContext db,
        TimeProvider clock,
        int maxPerHour,
        CancellationToken ct)
    {
        var since = clock.GetUtcNow().AddHours(-1);

        var used = await db.McpAuditLogs
            .AsNoTracking()
            .CountAsync(
                row => row.WorkspaceId == context.WorkspaceId
                       && row.TargetName == TriggerToolName
                       && row.Status == McpAuditStatus.Succeeded
                       && row.CreatedAt >= since,
                ct);

        if (used >= maxPerHour)
        {
            context.Fail(McpAuditStatus.InvalidRequest, "AgentQuotaExceeded");
            throw new McpException(
                $"Đã dùng {used}/{maxPerHour} lượt kích hoạt Agent trong 1 giờ qua cho không gian làm việc này. "
                + "Hãy chờ hạn mức được làm mới hoặc nhờ Quản lý chạy Agent trực tiếp trên Web UI.");
        }
    }
}
