using System.Text.Json;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.AgentChat;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Api.Tests.Pure.UnifiedAgentChat;

/// <summary>
/// Track 17.2 Pure tests: verifies 19-tool catalog scope locking, starter prompts,
/// unified prompt contract, and <see cref="AiActionService"/> <c>agent_chat</c> source extraction.
/// </summary>
public sealed class UnifiedChatCatalogAndPromptsTests
{
    [Fact]
    public void ToolCatalog_GlobalIncludes19ToolsWithWorkspaceRef_WhileWorkspaceAndBoardLockItOut()
    {
        var globalTools = UnifiedChatToolCatalog.GetToolsForScope(AgentChatScopeType.Global);
        var workspaceTools = UnifiedChatToolCatalog.GetToolsForScope(AgentChatScopeType.Workspace);
        var boardTools = UnifiedChatToolCatalog.GetToolsForScope(AgentChatScopeType.Board);

        Assert.Equal(19, globalTools.Count);
        Assert.Equal(16, workspaceTools.Count);
        Assert.Equal(16, boardTools.Count);

        // Global tools present only in Global
        Assert.Contains(globalTools, t => t.Name == "list_my_workspaces");
        Assert.Contains(globalTools, t => t.Name == "get_my_cross_workspace_tasks");
        Assert.Contains(globalTools, t => t.Name == "get_my_pending_approvals");
        Assert.DoesNotContain(workspaceTools, t => t.Name == "list_my_workspaces");
        Assert.DoesNotContain(boardTools, t => t.Name == "list_my_workspaces");

        // All schemas must parse cleanly and lock `workspaceRef` in Workspace/Board scopes
        foreach (var tool in globalTools)
        {
            using var doc = JsonDocument.Parse(tool.ParametersJsonSchema);
            Assert.Equal(JsonValueKind.Object, doc.RootElement.GetProperty("properties").ValueKind);
        }

        var globalBoardOverview = globalTools.Single(t => t.Name == "get_board_overview");
        var wsBoardOverview = workspaceTools.Single(t => t.Name == "get_board_overview");

        Assert.Contains("workspaceRef", globalBoardOverview.ParametersJsonSchema, StringComparison.Ordinal);
        Assert.DoesNotContain("workspaceRef", wsBoardOverview.ParametersJsonSchema, StringComparison.Ordinal);
    }

    [Fact]
    public void StarterPromptCatalog_Provides4TailoredPromptsPerContext()
    {
        var global = UnifiedStarterPromptCatalog.ForScope(AgentChatScopeType.Global, null, null, 0);
        var workspace = UnifiedStarterPromptCatalog.ForScope(AgentChatScopeType.Workspace, "Team A", null, 0);
        var boardEmpty = UnifiedStarterPromptCatalog.ForScope(AgentChatScopeType.Board, "Team A", "Sprint 1", 0);
        var boardAttached = UnifiedStarterPromptCatalog.ForScope(AgentChatScopeType.Board, "Team A", "Sprint 1", 2);

        Assert.Equal(4, global.Count);
        Assert.Equal(4, workspace.Count);
        Assert.Equal(4, boardEmpty.Count);
        Assert.Equal(4, boardAttached.Count);

        Assert.Contains(workspace, p => p.Prompt.Contains("Team A", StringComparison.Ordinal));
        Assert.Contains(boardEmpty, p => p.Prompt.Contains("Sprint 1", StringComparison.Ordinal));
        Assert.Contains(boardAttached, p => p.Id == "board-investigate-attached-rag");
    }

    [Fact]
    public void UnifiedPrompts_IncludeMarkerScopeAndZeroGuidRules()
    {
        var prompt = UnifiedAgentChatPrompts.BuildSystemPrompt(
            AgentChatScopeType.Board,
            "tech_lead",
            "Alpha WS",
            "Sprint 1",
            [new AgentChatContextColumn(Guid.NewGuid(), "Todo", false)],
            [new UnifiedPromptTaskContext(Guid.NewGuid(), "TN-12", "Fix Auth", "Todo", "High")]);

        Assert.Contains(UnifiedAgentChatPrompts.Marker, prompt, StringComparison.Ordinal);
        Assert.Contains($"{UnifiedAgentChatPrompts.ScopeLinePrefix} Board", prompt, StringComparison.Ordinal);
        Assert.Contains("AI Tech Lead", prompt, StringComparison.Ordinal);
        Assert.Contains("TN-12", prompt, StringComparison.Ordinal);
        Assert.Contains("TUYỆT ĐỐI KHÔNG in UUID/GUID", prompt, StringComparison.Ordinal);
    }

    [Fact]
    public void AiActionService_BuildResponse_ExtractsAgentChatAndMcpSourcesSafely()
    {
        var agentChatLog = new AiActionLog
        {
            Id = Guid.NewGuid(),
            Action = AiActionTypes.MoveTaskToColumn,
            EntityType = AiEntityTypes.Task,
            EntityId = Guid.NewGuid(),
            Status = AiActionStatus.Pending,
            RequestedByUserId = Guid.NewGuid(),
            Basis = """{"source":"agent_chat","sourceLabel":"AI Agent Chat","toolName":"propose_move_task"}""",
            AfterSnapshot = "{}",
        };

        var mcpLog = new AiActionLog
        {
            Id = Guid.NewGuid(),
            Action = AiActionTypes.MoveTaskToColumn,
            EntityType = AiEntityTypes.Task,
            EntityId = Guid.NewGuid(),
            Status = AiActionStatus.Pending,
            RequestedByUserId = Guid.NewGuid(),
            Basis = """{"source":"mcp","tokenName":"Cursor IDE"}""",
            AfterSnapshot = "{}",
        };

        var chatRes = AiActionService.BuildResponse(agentChatLog, "User A");
        var mcpRes = AiActionService.BuildResponse(mcpLog, "User A");

        Assert.Equal("agent_chat", chatRes.Source);
        Assert.Equal("AI Agent Chat", chatRes.SourceLabel);
        Assert.Equal("mcp", mcpRes.Source);
        Assert.Equal("Cursor IDE", mcpRes.SourceLabel);
    }
}
