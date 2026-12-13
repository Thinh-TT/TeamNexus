using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using TeamNexus.Api.Tests.Infrastructure;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Api.Tests.Integration;

/// <summary>
/// Phase 17 Integration Tests: verifies Multi-Scope (Global / Workspace / Board) Rovo-style AI Agent Chat,
/// real PostgreSQL persistence (<c>agent_chat_conversations</c>, <c>agent_chat_turns</c>), 19-tool execution,
/// Accountability inline approval + Undo hydration, per-user conversation privacy, RBAC, and retention pruning.
/// </summary>
public sealed class Phase17UnifiedAgentChatTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _database;

    public Phase17UnifiedAgentChatTests(DatabaseFixture database)
    {
        _database = database;
    }

    [Fact]
    public async Task GlobalScope_BootstrapAndStream_ListsWorkspacesAndPersistsMultiTurnConversation()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var user = await scenario.CreateUserAsync("Trưởng nhóm Global");
        var ws1 = await scenario.CreateWorkspaceAsync(user, "Workspace Alpha");
        var ws2 = await scenario.CreateWorkspaceAsync(user, "Workspace Beta");
        var (board1, todo1, _) = await scenario.CreateBoardAsync(ws1, "Sprint Alpha");
        await scenario.CreateTaskAsync(board1, todo1, user, "Task 1", assigneeId: user.Id, taskNumber: 1);

        using var client = await scenario.AsUserAsync(user);

        var bootRes = await client.GetAsync("/api/agent-chat/bootstrap?scopeType=Global");
        Assert.Equal(HttpStatusCode.OK, bootRes.StatusCode);
        var boot = await bootRes.Content.ReadFromJsonAsync<UnifiedChatBootstrapResponse>();
        Assert.NotNull(boot);
        Assert.Equal("Global", boot!.ScopeType);
        Assert.Equal(4, boot.StarterPrompts.Count);
        Assert.True(boot.CanApproveInScope);

        // Stream Global question -> FakeAiProvider calls list_my_workspaces
        var frames = await StreamAsync(client, new
        {
            scopeType = "Global",
            message = "Tóm tắt các workspace của tôi",
        });

        var meta = SingleEvent(frames, "meta").Data;
        var conversationId = meta.GetProperty("conversationId").GetGuid();
        Assert.True(meta.GetProperty("isNewConversation").GetBoolean());

        Assert.Contains(frames, f => f.Event == "tool_start" && f.Data.GetProperty("name").GetString() == "list_my_workspaces");
        Assert.Contains(frames, f => f.Event == "tool_result" && f.Data.GetProperty("name").GetString() == "list_my_workspaces");
        Assert.Contains(frames, f => f.Event == "delta");
        Assert.Equal("done", frames[^1].Event);

        // Verify persisted conversation & turns survive reload
        var turns = await client.GetJsonAsync<List<AgentTurnResponse>>(
            $"/api/agent-chat/conversations/{conversationId}/turns");
        Assert.NotNull(turns);
        Assert.Equal(2, turns!.Count);
        Assert.Equal("user", turns[0].Role);
        Assert.Equal("assistant", turns[1].Role);
        Assert.Single(turns[1].ToolTrace);
        Assert.Equal("list_my_workspaces", turns[1].ToolTrace[0].Name);

        // Second message reuses same conversation
        var frames2 = await StreamAsync(client, new
        {
            conversationId,
            scopeType = "Global",
            message = "FAKE:UCHAT_MY_TASKS việc quá hạn của tôi",
        });
        Assert.Contains(frames2, f => f.Event == "tool_result" && f.Data.GetProperty("name").GetString() == "get_my_cross_workspace_tasks");
        Assert.False(SingleEvent(frames2, "meta").Data.GetProperty("isNewConversation").GetBoolean());

        var turnsAfter = await client.GetJsonAsync<List<AgentTurnResponse>>(
            $"/api/agent-chat/conversations/{conversationId}/turns");
        Assert.Equal(4, turnsAfter!.Count);
    }

    [Fact]
    public async Task WorkspaceScope_RagAndTriageTools_EmitToolTraceAndDecisionSource()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var user = await scenario.CreateUserAsync("Admin WS");
        var ws = await scenario.CreateWorkspaceAsync(user, "Workspace RAG");
        var (board, _, _) = await scenario.CreateBoardAsync(ws, "Sprint 1");

        using var client = await scenario.AsUserAsync(user);

        // Workspace RAG tool
        var ragFrames = await StreamAsync(client, new
        {
            scopeType = "Workspace",
            workspaceId = ws.Id,
            message = "FAKE:UCHAT_RAG quy chuẩn API của dự án",
        });

        Assert.Contains(ragFrames, f => f.Event == "tool_result" && f.Data.GetProperty("name").GetString() == "search_workspace_knowledge");

        // Workspace Triage tool (Hybrid AI System-1)
        var triageFrames = await StreamAsync(client, new
        {
            scopeType = "Workspace",
            workspaceId = ws.Id,
            message = "FAKE:UCHAT_TRIAGE phân loại thẻ nháp",
        });

        var triageResult = triageFrames.Single(
            f => f.Event == "tool_result" && f.Data.GetProperty("name").GetString() == "triage_task_draft");
        Assert.False(triageResult.Data.GetProperty("isError").GetBoolean());
        Assert.False(string.IsNullOrWhiteSpace(triageResult.Data.GetProperty("decisionSource").GetString()));
    }

    [Fact]
    public async Task BoardScope_ProposeMove_CreatesPendingInlineActionCard_ApproveAndUndoHydrateLive()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var manager = await scenario.CreateUserAsync("Manager Board");
        var ws = await scenario.CreateWorkspaceAsync(manager, "Workspace Board");
        var (board, todo, done) = await scenario.CreateBoardAsync(ws, "Sprint 1");
        var task = await scenario.CreateTaskAsync(board, todo, manager, "Hoàn thiện tính năng A", taskNumber: 42);

        using var client = await scenario.AsUserAsync(manager);

        var frames = await StreamAsync(client, new
        {
            scopeType = "Board",
            workspaceId = ws.Id,
            boardId = board.Id,
            attachedTaskIds = new[] { new { taskId = task.Id } },
            message = "FAKE:UCHAT_PROPOSE_MOVE chuyển TN-42 sang cột Done",
        });

        var convId = SingleEvent(frames, "meta").Data.GetProperty("conversationId").GetGuid();
        var cardFrame = SingleEvent(frames, "action_card").Data;
        var actionLogId = cardFrame.GetProperty("actionLogId").GetGuid();

        Assert.Equal("Pending", cardFrame.GetProperty("status").GetString());
        Assert.True(cardFrame.GetProperty("canApprove").GetBoolean());
        Assert.Equal("TN-42", cardFrame.GetProperty("taskKey").GetString());

        // Task must NOT move before Manager approves (Zero Direct Write)
        var taskBeforeApprove = await scenario.FindAsync<BoardTask>(task.Id);
        Assert.Equal(todo.Id, taskBeforeApprove!.ColumnId);

        // Check source badge metadata on AiActionLogResponse
        var logs = await client.GetJsonAsync<List<AiActionLogResponse>>($"/api/workspaces/{ws.Id}/ai-actions");
        var logRow = Assert.Single(logs!, l => l.Id == actionLogId);
        Assert.Equal("agent_chat", logRow.Source);
        Assert.Equal("AI Agent Chat", logRow.SourceLabel);

        // Manager approves inline -> task actually moves to Done
        var approveRes = await client.PostJsonAsync($"/api/ai-actions/{actionLogId}/approve", new { });
        Assert.Equal(HttpStatusCode.OK, approveRes.StatusCode);

        var taskAfterApprove = await scenario.FindAsync<BoardTask>(task.Id);
        Assert.Equal(done.Id, taskAfterApprove!.ColumnId);

        // Reload turns -> ActionCard must hydrate live Status = Approved
        var turnsApproved = await client.GetJsonAsync<List<AgentTurnResponse>>(
            $"/api/agent-chat/conversations/{convId}/turns");
        var cardApproved = Assert.Single(turnsApproved![1].ActionCards);
        Assert.Equal("Approved", cardApproved.Status);

        // Undo -> task moves back to Todo and turns hydrate Status = Undone
        var undoRes = await client.PostJsonAsync($"/api/ai-actions/{actionLogId}/undo", new { });
        Assert.Equal(HttpStatusCode.OK, undoRes.StatusCode);

        var taskAfterUndo = await scenario.FindAsync<BoardTask>(task.Id);
        Assert.Equal(todo.Id, taskAfterUndo!.ColumnId);

        var turnsUndone = await client.GetJsonAsync<List<AgentTurnResponse>>(
            $"/api/agent-chat/conversations/{convId}/turns");
        Assert.Equal("Undone", turnsUndone![1].ActionCards[0].Status);
    }

    [Fact]
    public async Task RbacAndPrivacy_EnforcesMemberBoundariesAndUserConversationIsolation()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var admin = await scenario.CreateUserAsync("Admin");
        var member = await scenario.CreateUserAsync("Member");
        var outsider = await scenario.CreateUserAsync("Outsider");

        var ws = await scenario.CreateWorkspaceAsync(admin, "Private WS", (member, WorkspaceRole.Member));
        var (board, todo, _) = await scenario.CreateBoardAsync(ws, "Sprint Private");
        var task = await scenario.CreateTaskAsync(board, todo, admin, "Task Member", taskNumber: 7);

        // Non-member receives 404 on bootstrap
        using var outsiderClient = await scenario.AsUserAsync(outsider);
        var outsiderBoot = await outsiderClient.GetAsync($"/api/agent-chat/bootstrap?scopeType=Workspace&workspaceId={ws.Id}");
        Assert.Equal(HttpStatusCode.NotFound, outsiderBoot.StatusCode);

        // Member CAN propose move (Pending, canApprove = false)
        using var memberClient = await scenario.AsUserAsync(member);
        var moveFrames = await StreamAsync(memberClient, new
        {
            scopeType = "Board",
            workspaceId = ws.Id,
            boardId = board.Id,
            attachedTaskIds = new[] { new { taskId = task.Id } },
            message = "FAKE:UCHAT_PROPOSE_MOVE chuyển TN-7",
        });

        var convId = SingleEvent(moveFrames, "meta").Data.GetProperty("conversationId").GetGuid();
        var card = SingleEvent(moveFrames, "action_card").Data;
        Assert.False(card.GetProperty("canApprove").GetBoolean());

        // Member CANNOT execute Manager-only propose_create_subtasks -> tool_result returns graceful error
        var subtaskFrames = await StreamAsync(memberClient, new
        {
            conversationId = convId,
            scopeType = "Board",
            workspaceId = ws.Id,
            boardId = board.Id,
            message = "FAKE:UCHAT_PROPOSE_SUBTASKS tách việc",
        });
        var toolErr = subtaskFrames.Single(f => f.Event == "tool_result" && f.Data.GetProperty("name").GetString() == "propose_create_subtasks");
        Assert.True(toolErr.Data.GetProperty("isError").GetBoolean());

        // Admin (same workspace) CANNOT read or delete Member's private conversation -> 404
        using var adminClient = await scenario.AsUserAsync(admin);
        var readOther = await adminClient.GetAsync($"/api/agent-chat/conversations/{convId}/turns");
        Assert.Equal(HttpStatusCode.NotFound, readOther.StatusCode);

        var deleteOther = await adminClient.DeleteAsync($"/api/agent-chat/conversations/{convId}");
        Assert.Equal(HttpStatusCode.NotFound, deleteOther.StatusCode);

        // Member can rename & delete own conversation (re-issue cookie jar for member after admin client call)
        using var memberClientAgain = await scenario.AsUserAsync(member);
        var renameReq = new HttpRequestMessage(HttpMethod.Patch, $"/api/agent-chat/conversations/{convId}")
        {
            Content = JsonContent.Create(new { title = "Phiên đã đổi tên" }),
        };
        var renameRes = await memberClientAgain.SendAsync(renameReq);
        Assert.Equal(HttpStatusCode.OK, renameRes.StatusCode);

        var delRes = await memberClientAgain.DeleteAsync($"/api/agent-chat/conversations/{convId}");
        Assert.Equal(HttpStatusCode.NoContent, delRes.StatusCode);
    }

    [Fact]
    public async Task RetentionRunner_PrunesExpiredUnifiedConversationsAndCascadesTurns()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var user = await scenario.CreateUserAsync("Retention User");

        Guid staleConvId;
        Guid freshConvId;

        await using (var db = scenario.NewDbContext())
        {
            var stale = new AgentChatConversation
            {
                UserId = user.Id,
                ScopeType = AgentChatScopeType.Global,
                Title = "Stale Conv",
                LastMessageAt = DateTimeOffset.UtcNow.AddDays(-120),
            };
            var fresh = new AgentChatConversation
            {
                UserId = user.Id,
                ScopeType = AgentChatScopeType.Global,
                Title = "Fresh Conv",
                LastMessageAt = DateTimeOffset.UtcNow.AddDays(-2),
            };
            db.AgentChatConversations.AddRange(stale, fresh);
            db.AgentChatTurns.AddRange(
                new AgentChatTurn { ConversationId = stale.Id, UserId = user.Id, Role = AgentChatRole.User, Content = "Old Q" },
                new AgentChatTurn { ConversationId = fresh.Id, UserId = user.Id, Role = AgentChatRole.User, Content = "New Q" });
            await db.SaveChangesAsync();
            staleConvId = stale.Id;
            freshConvId = fresh.Id;
        }

        using var scope = scenario.Services.CreateScope();
        var runner = scope.ServiceProvider.GetRequiredService<AgentChatRetentionRunner>();
        var deleted = await runner.RunOnceAsync(DateTimeOffset.UtcNow);

        Assert.True(deleted >= 1);
        Assert.Null(await scenario.FindAsync<AgentChatConversation>(staleConvId));
        Assert.NotNull(await scenario.FindAsync<AgentChatConversation>(freshConvId));
        Assert.Equal(0, await scenario.CountAsync<AgentChatTurn>(t => t.ConversationId == staleConvId));
        Assert.Equal(1, await scenario.CountAsync<AgentChatTurn>(t => t.ConversationId == freshConvId));
    }

    // ---- helpers -----------------------------------------------------------

    private static async Task<List<SseFrame>> StreamAsync(TestHttpClient client, object body)
    {
        var req = new HttpRequestMessage(HttpMethod.Post, "/api/agent-chat/stream")
        {
            Content = JsonContent.Create(body),
        };
        using var res = await client.SendStreamingAsync(req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        Assert.Equal("text/event-stream", res.Content.Headers.ContentType?.MediaType);
        return ParseFrames(await res.Content.ReadAsStringAsync());
    }

    private static SseFrame SingleEvent(IEnumerable<SseFrame> frames, string eventName)
        => Assert.Single(frames, f => string.Equals(f.Event, eventName, StringComparison.Ordinal));

    private static List<SseFrame> ParseFrames(string body)
    {
        var frames = new List<SseFrame>();
        var currentEvent = "message";
        var data = new StringBuilder();

        foreach (var rawLine in body.Split('\n'))
        {
            var line = rawLine.TrimEnd('\r');
            if (line.Length == 0)
            {
                if (data.Length > 0)
                {
                    frames.Add(new SseFrame(currentEvent, JsonDocument.Parse(data.ToString()).RootElement.Clone()));
                    data.Clear();
                }
                currentEvent = "message";
                continue;
            }
            if (line.StartsWith(':')) continue;
            if (line.StartsWith("event:", StringComparison.Ordinal))
            {
                currentEvent = line["event:".Length..].Trim();
                continue;
            }
            if (line.StartsWith("data:", StringComparison.Ordinal))
            {
                if (data.Length > 0) data.Append('\n');
                data.Append(line["data:".Length..].Trim());
            }
        }

        if (data.Length > 0)
        {
            frames.Add(new SseFrame(currentEvent, JsonDocument.Parse(data.ToString()).RootElement.Clone()));
        }
        return frames;
    }

    private sealed record SseFrame(string Event, JsonElement Data);
}
