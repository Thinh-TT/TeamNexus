using Microsoft.Extensions.AI;
using TeamNexus.Modules.Ai.Services.Mcp.Prompts;

namespace TeamNexus.Api.Tests.Pure.Mcp;

/// <summary>
/// Giai đoạn 16.2 §4.4 — 3 MCP Prompt builder. Kiểm chứng nội dung hướng dẫn mà không cần DI/HTTP: một
/// prompt là văn bản, và thứ duy nhất đáng test là nó dẫn client đi đúng chuỗi tool và không mang PII.
/// </summary>
public sealed class McpWorkflowPromptsTests
{
    [Fact]
    public void SprintHealthAudit_GuidesThroughSummaryAndOverdueSearch()
    {
        var messages = McpWorkflowPrompts.BuildSprintHealthAudit("Sprint 1");

        var text = TextOf(messages);

        Assert.Contains("teamnexus://workspace/summary", text, StringComparison.Ordinal);
        Assert.Contains("get_board_overview", text, StringComparison.Ordinal);
        Assert.Contains("search_tasks", text, StringComparison.Ordinal);
        Assert.Contains("overdueOnly", text, StringComparison.Ordinal);
        Assert.Contains("search_workspace_knowledge", text, StringComparison.Ordinal);
        Assert.Contains("Sprint 1", text, StringComparison.Ordinal);
        Assert.Contains("Pending", text, StringComparison.Ordinal);
        Assert.Contains("Quản lý phê duyệt", text, StringComparison.Ordinal);
    }

    [Fact]
    public void SprintHealthAudit_WithoutABoard_ScopesToTheWholeWorkspace()
    {
        var text = TextOf(McpWorkflowPrompts.BuildSprintHealthAudit(null));

        Assert.Contains("toàn bộ không gian làm việc", text, StringComparison.Ordinal);
    }

    [Fact]
    public void TriageAndPlanTask_GuidesThroughRagTriageAndASingleProposal()
    {
        var text = TextOf(McpWorkflowPrompts.BuildTriageAndPlan("Sprint 1", "Thêm màn hình báo cáo"));

        Assert.Contains("search_workspace_knowledge", text, StringComparison.Ordinal);
        Assert.Contains("triage_task_draft", text, StringComparison.Ordinal);
        Assert.Contains("propose_create_subtasks", text, StringComparison.Ordinal);
        Assert.Contains("DUY NHẤT MỘT đề xuất", text, StringComparison.Ordinal);
        Assert.Contains("Thêm màn hình báo cáo", text, StringComparison.Ordinal);
    }

    [Fact]
    public void InvestigateTaskWithRag_GuidesThroughDetailRagAndCommentProposal()
    {
        var text = TextOf(McpWorkflowPrompts.BuildInvestigateTask("TN-42"));

        Assert.Contains("get_task_detail", text, StringComparison.Ordinal);
        Assert.Contains("search_workspace_knowledge", text, StringComparison.Ordinal);
        Assert.Contains("propose_task_comment", text, StringComparison.Ordinal);
        Assert.Contains("TN-42", text, StringComparison.Ordinal);
    }

    [Theory]
    [InlineData("Sprint 1", "Liên hệ an.nguyen@example.test để lấy spec.")]
    [InlineData("Sprint 1", "Dùng tnx_mcp_7f3a9c12_secret để test.")]
    public void Builders_NeverEmitEmailsOrTokens(string board, string goal)
    {
        var text = TextOf(McpWorkflowPrompts.BuildTriageAndPlan(board, goal));

        Assert.DoesNotContain("@example.test", text, StringComparison.Ordinal);
        Assert.DoesNotContain("tnx_mcp_7f3a9c12_secret", text, StringComparison.Ordinal);
    }

    [Fact]
    public void Builders_TruncateHostileLongArguments()
    {
        var text = TextOf(McpWorkflowPrompts.BuildTriageAndPlan(new string('x', 500), new string('y', 5_000)));

        // Không có tham số nào được phép biến prompt thành một payload khổng lồ.
        Assert.True(text.Length < 8_000, $"Prompt dài bất thường: {text.Length} ký tự.");
        Assert.Contains("…", text, StringComparison.Ordinal);
    }

    private static string TextOf(IReadOnlyList<ChatMessage> messages)
    {
        Assert.NotEmpty(messages);

        return string.Join(
            "\n",
            messages.Select(message => message.Text).Where(text => !string.IsNullOrEmpty(text)));
    }
}
