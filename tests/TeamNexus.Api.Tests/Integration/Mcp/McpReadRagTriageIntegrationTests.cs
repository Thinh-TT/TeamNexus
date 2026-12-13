using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Pgvector;
using TeamNexus.Api.Tests.Infrastructure;
using TeamNexus.Modules.Ai.Services.Knowledge;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Persistence.Data.Entities;
using TeamNexus.Shared;

namespace TeamNexus.Api.Tests.Integration.Mcp;

/// <summary>
/// Sub-phase 16.2 — giao thức MCP thật qua <c>POST /mcp</c>: 7 tool read/RAG/triage, 5 resource, 3 prompt,
/// cách ly cross-tenant và ghi nhật ký kiểm toán.
/// <para>
/// <b>Vì sao gọi JSON-RPC thô thay vì dùng MCP client của SDK:</b> hợp đồng cần chứng minh là <b>wire
/// contract</b> (method, result shape, không <c>Mcp-Session-Id</c>) — dùng client sẽ che mất đúng những thứ
/// cần assert, và một lỗi protocol có thể bị client "sửa" hộ. Helper
/// <see cref="McpTestHelpers.CallJsonRpcAsync"/> xử lý cả response JSON lẫn SSE.
/// </para>
/// </summary>
public sealed class McpReadRagTriageIntegrationTests : IClassFixture<DatabaseFixture>
{
    private const string KnowledgeSentence = "TeamNexus dùng PostgreSQL 18 với pgvector cho RAG nội bộ.";

    private readonly DatabaseFixture _database;

    public McpReadRagTriageIntegrationTests(DatabaseFixture database) => _database = database;

    // ---- fixtures -----------------------------------------------------------

    private sealed record Seed(
        ApplicationUser Admin,
        ApplicationUser Member,
        Workspace Workspace,
        Board Board,
        BoardColumn Todo,
        BoardColumn Done,
        BoardTask Task,
        Workspace OtherWorkspace,
        BoardTask OtherTask);

    private static async Task<Seed> SeedAsync(TestScenario scenario, bool withKnowledge = true)
    {
        var admin = await scenario.CreateUserAsync("Quản lý MCP", "mcp.read.admin@example.test");
        var member = await scenario.CreateUserAsync("Thành viên MCP", "mcp.read.member@example.test");
        var workspace = await scenario.CreateWorkspaceAsync(
            admin, "Workspace Read", (member, WorkspaceRole.Member));

        var (board, todo, done) = await scenario.CreateBoardAsync(workspace, "Sprint 1");

        var task = await scenario.CreateTaskAsync(
            board,
            todo,
            admin,
            title: "Thiết kế API MCP",
            assigneeId: member.Id,
            dueDate: DateTimeOffset.UtcNow.AddDays(-2),
            taskNumber: 1,
            description: "Mô tả kỹ thuật của thẻ — liên hệ an.nguyen@example.test khi cần.");

        await scenario.CreateTaskAsync(board, done, admin, title: "Đã hoàn thành", taskNumber: 2);

        // Workspace thứ hai: dùng cho kiểm chứng cross-tenant (TN-99 chỉ tồn tại ở đây).
        var other = await scenario.CreateWorkspaceAsync(admin, "Workspace Khác");
        var (otherBoard, otherTodo, _) = await scenario.CreateBoardAsync(other, "Bảng Bí Mật");
        var otherTask = await scenario.CreateTaskAsync(
            otherBoard, otherTodo, admin, title: "Dữ liệu của workspace khác", taskNumber: 99);

        var personaUser = await scenario.CreateUserAsync("AI Tech Lead", "mcp.read.techlead@example.test");

        Vector? knowledgeVector = null;
        if (withKnowledge)
        {
            await using var scope = scenario.Services.CreateAsyncScope();
            var embeddings = scope.ServiceProvider.GetRequiredService<IEmbeddingProvider>();
            var vectors = await embeddings.EmbedAsync([KnowledgeSentence]);
            knowledgeVector = new Vector(vectors[0].ToArray());
        }

        await scenario.WithDbContextAsync(async db =>
        {
            // Nhãn + gắn nhãn cho thẻ.
            var label = new Label
            {
                Id = Guid.NewGuid(),
                WorkspaceId = workspace.Id,
                Name = "backend",
                Color = "#4f46e5",
            };

            db.Labels.Add(label);
            db.TaskLabels.Add(new TaskLabel { TaskId = task.Id, LabelId = label.Id });

            // Bình luận có email + token MCP — cả hai phải bị sanitizer che.
            db.TaskComments.AddRange(
                new TaskComment
                {
                    Id = Guid.NewGuid(),
                    TaskId = task.Id,
                    AuthorId = admin.Id,
                    Content = "Gửi hợp đồng cho an.nguyen@example.test và dùng tnx_mcp_7f3a9c12_secret để test.",
                    CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-10),
                    UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-10),
                },
                new TaskComment
                {
                    Id = Guid.NewGuid(),
                    TaskId = task.Id,
                    AuthorId = member.Id,
                    Content = "Tôi đang xử lý phần này.",
                    CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-5),
                    UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-5),
                });

            // Liên kết GitHub PR.
            db.TaskExternalLinks.Add(new TaskExternalLink
            {
                Id = Guid.NewGuid(),
                WorkspaceId = workspace.Id,
                TaskId = task.Id,
                Provider = "github",
                LinkType = "pull_request",
                ExternalId = "teamnexus/repo#42",
                ExternalUrl = "https://github.com/teamnexus/repo/pull/42",
                Title = "feat: MCP host",
                State = "open",
            });

            // AI Persona (tech_lead) — để list_boards/summary/suggest thấy đúng member_type.
            db.WorkspaceMembers.Add(new WorkspaceMember
            {
                WorkspaceId = workspace.Id,
                UserId = personaUser.Id,
                Role = WorkspaceRole.Member,
                MemberType = MemberType.AiAgent,
                AiAgentName = "AI Tech Lead",
                PersonaKey = "tech_lead",
                PrimaryRole = "Tech Lead",
                Skills = ["architecture", "code-review"],
            });

            // Một đề xuất Pending để resource ai-actions/pending có dữ liệu.
            db.AiActionLogs.Add(new AiActionLog
            {
                Id = Guid.NewGuid(),
                Action = "UpdateTaskFields",
                EntityType = "Task",
                EntityId = task.Id,
                Basis = "{\"source\":\"mcp\"}",
                Status = AiActionStatus.Pending,
                RequestedByUserId = admin.Id,
                CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-1),
                UpdatedAt = DateTimeOffset.UtcNow.AddMinutes(-1),
            });

            if (knowledgeVector is not null)
            {
                var documentId = Guid.NewGuid();

                db.WorkspaceKnowledgeDocuments.Add(new WorkspaceKnowledgeDocument
                {
                    Id = documentId,
                    WorkspaceId = workspace.Id,
                    Title = "Kiến trúc RAG",
                    Content = KnowledgeSentence,
                    Status = KnowledgeDocumentStatus.Ready,
                    ChunkCount = 1,
                    CreatedByUserId = admin.Id,
                    CreatedAt = DateTimeOffset.UtcNow.AddHours(-1),
                    UpdatedAt = DateTimeOffset.UtcNow.AddHours(-1),
                });

                db.WorkspaceKnowledgeChunks.Add(new WorkspaceKnowledgeChunk
                {
                    Id = Guid.NewGuid(),
                    DocumentId = documentId,
                    WorkspaceId = workspace.Id,
                    ChunkIndex = 0,
                    Content = KnowledgeSentence,
                    Embedding = knowledgeVector,
                    CreatedAt = DateTimeOffset.UtcNow.AddHours(-1),
                    UpdatedAt = DateTimeOffset.UtcNow.AddHours(-1),
                });
            }

            await db.SaveChangesAsync();
        });

        return new Seed(admin, member, workspace, board, todo, done, task, other, otherTask);
    }

    /// <summary>Tạo token qua API quản trị rồi mở kết nối MCP (initialize) với token đó.</summary>
    private static async Task<TestHttpClient> OpenAsync(
        TestScenario scenario, Seed seed, string[]? scopes = null)
    {
        using var manager = await scenario.AsUserAsync(seed.Admin);
        var token = await McpTestHelpers.CreateTokenAsync(
            manager, seed.Workspace.Id, scopes: scopes ?? McpTestHelpers.AllScopes);

        var client = scenario.WithBearerToken(token.PlainToken);
        await McpTestHelpers.InitializeAsync(client);

        return client;
    }

    private static async Task<JsonElement> CallToolAsync(
        TestHttpClient client, string tool, object? arguments = null)
    {
        var (status, envelope) = await McpTestHelpers.CallJsonRpcAsync(
            client, "tools/call", new { name = tool, arguments = arguments ?? new { } });

        Assert.Equal(HttpStatusCode.OK, status);
        return McpTestHelpers.Result(envelope);
    }

    private static async Task<JsonElement> ReadResourceAsync(TestHttpClient client, string uri)
    {
        var (status, envelope) = await McpTestHelpers.CallJsonRpcAsync(
            client, "resources/read", new { uri });

        Assert.Equal(HttpStatusCode.OK, status);
        return McpTestHelpers.Result(envelope);
    }

    private static JsonElement ParseJson(string text)
    {
        using var document = JsonDocument.Parse(text);
        return document.RootElement.Clone();
    }

    private static string ResourceText(JsonElement result)
    {
        Assert.True(result.TryGetProperty("contents", out var contents) && contents.ValueKind == JsonValueKind.Array);

        var block = contents.EnumerateArray().First();
        Assert.Equal("application/json", block.GetProperty("mimeType").GetString());

        return block.GetProperty("text").GetString()!;
    }

    // ---- protocol surface ---------------------------------------------------

    [Fact]
    public async Task Initialize_IsStateless_AndAdvertisesTheServer()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);

        using var manager = await scenario.AsUserAsync(seed.Admin);
        var token = await McpTestHelpers.CreateTokenAsync(manager, seed.Workspace.Id);

        using var client = scenario.WithBearerToken(token.PlainToken);

        var response = await McpTestHelpers.PostMcpAsync(client, McpTestHelpers.InitializePayload());
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);

        // Bất biến của phase: stateless ⇒ KHÔNG có header session.
        Assert.False(response.Headers.Contains("Mcp-Session-Id"));

        var result = McpTestHelpers.Result(await McpTestHelpers.ReadJsonRpcAsync(response));
        Assert.Equal("TeamNexus MCP Server", result.GetProperty("serverInfo").GetProperty("name").GetString());
        Assert.True(result.TryGetProperty("protocolVersion", out _));
    }

    [Fact]
    public async Task ToolsList_ContainsAllFourteenTools()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var (status, envelope) = await McpTestHelpers.CallJsonRpcAsync(client, "tools/list");
        Assert.Equal(HttpStatusCode.OK, status);

        var tools = McpTestHelpers.Result(envelope).GetProperty("tools").EnumerateArray()
            .Select(tool => tool.GetProperty("name").GetString())
            .ToList();

        string[] expected =
        [
            // 16.2 — Nhóm A (read/RAG) + Nhóm B (triage)
            "list_boards",
            "get_board_overview",
            "search_tasks",
            "get_task_detail",
            "search_workspace_knowledge",
            "triage_task_draft",
            "suggest_task_assignees",
            // 16.3 — Nhóm C (propose) + Nhóm D (agent)
            "propose_create_subtasks",
            "propose_update_task",
            "propose_move_task",
            "propose_task_comment",
            "propose_knowledge_document",
            "trigger_agent_run",
            "get_agent_run_status",
        ];

        Assert.Equal(14, tools.Count);
        Assert.All(expected, name => Assert.Contains(name, tools));
    }

    [Fact]
    public async Task ResourcesList_AndTemplates_MakeUpFiveResources()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var (_, directEnvelope) = await McpTestHelpers.CallJsonRpcAsync(client, "resources/list");
        var direct = McpTestHelpers.Result(directEnvelope).GetProperty("resources").EnumerateArray()
            .Select(resource => resource.GetProperty("uri").GetString())
            .ToList();

        Assert.Equal(4, direct.Count);

        var (_, templateEnvelope) = await McpTestHelpers.CallJsonRpcAsync(client, "resources/templates/list");
        var templates = McpTestHelpers.Result(templateEnvelope).GetProperty("resourceTemplates")
            .EnumerateArray()
            .Select(template => template.GetProperty("uriTemplate").GetString())
            .ToList();

        Assert.Single(templates);
        Assert.Contains("teamnexus://workspace/tasks/{taskKey}", templates);

        Assert.Equal(5, direct.Count + templates.Count);
    }

    [Fact]
    public async Task PromptsList_ContainsTheThreeWorkflows()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var (_, envelope) = await McpTestHelpers.CallJsonRpcAsync(client, "prompts/list");
        var prompts = McpTestHelpers.Result(envelope).GetProperty("prompts").EnumerateArray()
            .Select(prompt => prompt.GetProperty("name").GetString())
            .ToList();

        Assert.Equal(3, prompts.Count);
        Assert.Contains("sprint_health_audit", prompts);
        Assert.Contains("triage_and_plan_task", prompts);
        Assert.Contains("investigate_task_with_rag", prompts);

        var (_, promptEnvelope) = await McpTestHelpers.CallJsonRpcAsync(
            client, "prompts/get", new { name = "investigate_task_with_rag", arguments = new { taskRef = "TN-1" } });

        var messages = McpTestHelpers.Result(promptEnvelope).GetProperty("messages").EnumerateArray().ToList();
        Assert.NotEmpty(messages);
        var text = messages[0].GetProperty("content").GetProperty("text").GetString()!;
        Assert.Contains("get_task_detail", text, StringComparison.Ordinal);
        Assert.Contains("propose_task_comment", text, StringComparison.Ordinal);
    }

    // ---- read tools ---------------------------------------------------------

    [Fact]
    public async Task ListBoards_ReportsColumnsCountsAndFlags()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var result = await CallToolAsync(client, "list_boards");
        Assert.False(McpTestHelpers.IsToolError(result));

        var payload = ParseJson(McpTestHelpers.TextOf(result));
        var boards = payload.GetProperty("boards").EnumerateArray().ToList();

        // list_boards bị khóa theo workspace của token ⇒ chỉ thấy bảng của workspace này.
        Assert.Single(boards);

        var sprint = boards.Single(board => board.GetProperty("name").GetString() == "Sprint 1");
        Assert.Equal(2, sprint.GetProperty("columnCount").GetInt32());
        Assert.Equal(2, sprint.GetProperty("taskCount").GetInt32());
        Assert.Equal(1, sprint.GetProperty("openTaskCount").GetInt32());

        var done = sprint.GetProperty("columns").EnumerateArray()
            .Single(column => column.GetProperty("name").GetString() == "Done");
        Assert.True(done.GetProperty("isDone").GetBoolean());

        // Không rò email/token qua bất kỳ tool nào.
        var raw = McpTestHelpers.TextOf(result);
        Assert.DoesNotContain("@example.test", raw, StringComparison.Ordinal);
        Assert.DoesNotContain("tnx_mcp_", raw, StringComparison.Ordinal);
    }

    [Fact]
    public async Task GetBoardOverview_ReportsHealthCountsAndTasks()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var result = await CallToolAsync(client, "get_board_overview", new { boardRef = "sprint 1" });
        Assert.False(McpTestHelpers.IsToolError(result));

        var payload = ParseJson(McpTestHelpers.TextOf(result));

        Assert.Equal("Sprint 1", payload.GetProperty("board").GetString());
        Assert.Equal(2, payload.GetProperty("totalTasks").GetInt32());
        Assert.Equal(1, payload.GetProperty("openTasks").GetInt32());
        Assert.Equal(1, payload.GetProperty("overdueTasks").GetInt32());

        var tasks = payload.GetProperty("tasks").EnumerateArray().ToList();
        Assert.Equal(2, tasks.Count);
        Assert.Contains(tasks, task => task.GetProperty("taskKey").GetString() == "TN-1");
        Assert.Contains(
            tasks,
            task => task.GetProperty("taskKey").GetString() == "TN-1"
                    && task.GetProperty("isOverdue").GetBoolean());
    }

    [Fact]
    public async Task GetBoardOverview_WithAnUnknownBoard_ListsTheAvailableNames()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var result = await CallToolAsync(client, "get_board_overview", new { boardRef = "Không Tồn Tại" });

        Assert.True(McpTestHelpers.IsToolError(result));
        Assert.Contains("Sprint 1", McpTestHelpers.TextOf(result), StringComparison.Ordinal);
    }

    [Fact]
    public async Task SearchTasks_FindsByTaskKey_AndClampsTheLimit()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var byKey = await CallToolAsync(
            client, "search_tasks", new { query = "TN-1", limit = 999 });

        var payload = ParseJson(McpTestHelpers.TextOf(byKey));
        var tasks = payload.GetProperty("tasks").EnumerateArray().ToList();

        Assert.True(tasks.Count <= 25);
        Assert.Contains(tasks, task => task.GetProperty("taskKey").GetString() == "TN-1");

        var overdue = await CallToolAsync(client, "search_tasks", new { overdueOnly = true });
        var overdueTasks = ParseJson(McpTestHelpers.TextOf(overdue)).GetProperty("tasks").EnumerateArray().ToList();

        Assert.Single(overdueTasks);
        Assert.Equal("TN-1", overdueTasks[0].GetProperty("taskKey").GetString());

        var invalidPriority = await CallToolAsync(client, "search_tasks", new { priority = "Nonsense" });
        Assert.True(McpTestHelpers.IsToolError(invalidPriority));
        Assert.Contains("Low", McpTestHelpers.TextOf(invalidPriority), StringComparison.Ordinal);
    }

    [Fact]
    public async Task GetTaskDetail_RedactsEmailAndToken_AndExposesLabelsAndLinks()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var result = await CallToolAsync(client, "get_task_detail", new { taskRef = "tn-1" });
        Assert.False(McpTestHelpers.IsToolError(result));

        var raw = McpTestHelpers.TextOf(result);
        Assert.DoesNotContain("an.nguyen@example.test", raw, StringComparison.Ordinal);
        Assert.DoesNotContain("tnx_mcp_7f3a9c12_secret", raw, StringComparison.Ordinal);
        Assert.Contains("***@***", raw, StringComparison.Ordinal);

        var payload = ParseJson(raw);
        Assert.Equal("TN-1", payload.GetProperty("taskKey").GetString());
        Assert.Equal("Sprint 1", payload.GetProperty("board").GetString());
        Assert.Equal(2, payload.GetProperty("commentCount").GetInt32());
        Assert.Equal(2, payload.GetProperty("recentComments").GetArrayLength());

        Assert.Contains(
            payload.GetProperty("labels").EnumerateArray(),
            label => label.GetProperty("name").GetString() == "backend");

        var link = payload.GetProperty("externalLinks").EnumerateArray().Single();
        Assert.Equal("pull_request", link.GetProperty("linkType").GetString());
        Assert.Equal("https://github.com/teamnexus/repo/pull/42", link.GetProperty("externalUrl").GetString());

        // Không emit GUID nghiệp vụ trong payload chi tiết.
        Assert.DoesNotContain(seed.Task.Id.ToString("D"), raw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(seed.Board.Id.ToString("D"), raw, StringComparison.OrdinalIgnoreCase);
    }

    // ---- RAG ----------------------------------------------------------------

    [Fact]
    public async Task SearchWorkspaceKnowledge_ReturnsTheReadyChunk()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);
        using var client = await OpenAsync(scenario, seed);

        var result = await CallToolAsync(
            client, "search_workspace_knowledge", new { query = KnowledgeSentence, topK = 5 });

        Assert.False(McpTestHelpers.IsToolError(result));

        var payload = ParseJson(McpTestHelpers.TextOf(result));
        Assert.Equal(1, payload.GetProperty("count").GetInt32());

        var chunk = payload.GetProperty("chunks").EnumerateArray().Single();
        Assert.Equal("Kiến trúc RAG", chunk.GetProperty("document").GetString());
        Assert.Equal(KnowledgeSentence, chunk.GetProperty("content").GetString());
    }

    [Fact]
    public async Task SearchWorkspaceKnowledge_WithoutReadyDocuments_ReturnsAFriendlyNotice()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var result = await CallToolAsync(client, "search_workspace_knowledge", new { query = "bất kỳ" });

        Assert.False(McpTestHelpers.IsToolError(result));

        var payload = ParseJson(McpTestHelpers.TextOf(result));
        Assert.Equal(0, payload.GetProperty("count").GetInt32());
        Assert.Contains("Ready", payload.GetProperty("notice").GetString()!, StringComparison.Ordinal);
    }

    // ---- triage & assignee --------------------------------------------------

    [Fact]
    public async Task TriageTaskDraft_ReturnsAValidDecisionSource()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var result = await CallToolAsync(client, "triage_task_draft", new
        {
            boardRef = "Sprint 1",
            title = "Thêm endpoint MCP",
            description = "Triển khai host Streamable HTTP cho AI client.",
        });

        Assert.False(McpTestHelpers.IsToolError(result));

        var payload = ParseJson(McpTestHelpers.TextOf(result));

        string[] validSources = ["cascade-local", "cascade-cloud", "local", "cloud", "fake"];
        var source = payload.GetProperty("decisionSource").GetString();
        Assert.Contains(source, validSources);

        Assert.True(payload.GetProperty("confidence").GetDouble() is >= 0 and <= 1);
        Assert.False(string.IsNullOrWhiteSpace(payload.GetProperty("routingAdvice").GetString()));
    }

    [Fact]
    public async Task TriageWithAReadOnlyToken_IsDenied_AndAudited()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed, scopes: ["read"]);

        var result = await CallToolAsync(client, "triage_task_draft", new
        {
            boardRef = "Sprint 1",
            title = "Không đủ quyền",
        });

        Assert.True(McpTestHelpers.IsToolError(result));
        Assert.Contains("triage", McpTestHelpers.TextOf(result), StringComparison.OrdinalIgnoreCase);

        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.SingleAsync(row => row.TargetName == "triage_task_draft");
        Assert.Equal(McpAuditStatus.Denied, audit.Status);
        Assert.Equal("ScopeDenied", audit.ErrorCode);
        Assert.Equal("tools/call", audit.RpcMethod);
        Assert.Equal("triage_task_draft", audit.TargetName);
    }

    [Fact]
    public async Task SuggestTaskAssignees_ListsCandidatesWithoutEmail()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        var result = await CallToolAsync(client, "suggest_task_assignees", new { taskRef = "TN-1" });
        Assert.False(McpTestHelpers.IsToolError(result));

        var raw = McpTestHelpers.TextOf(result);
        Assert.DoesNotContain("@example.test", raw, StringComparison.Ordinal);

        var payload = ParseJson(raw);
        Assert.Equal("TN-1", payload.GetProperty("taskKey").GetString());

        var candidates = payload.GetProperty("candidates").EnumerateArray().ToList();
        Assert.NotEmpty(candidates);
        Assert.All(candidates, candidate =>
        {
            Assert.False(string.IsNullOrWhiteSpace(candidate.GetProperty("displayName").GetString()));
            Assert.Contains(candidate.GetProperty("memberType").GetString(), new[] { "Human", "AiAgent" });
        });
    }

    // ---- resources ----------------------------------------------------------

    [Fact]
    public async Task Resources_ReturnSummaryBoardsTaskKnowledgeAndPendingActions()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);
        using var client = await OpenAsync(scenario, seed);

        var summary = ParseJson(ResourceText(await ReadResourceAsync(client, "teamnexus://workspace/summary")));
        Assert.Equal("Workspace Read", summary.GetProperty("workspace").GetString());
        Assert.InRange(summary.GetProperty("health").GetProperty("score").GetInt32(), 0, 100);
        Assert.Contains(
            summary.GetProperty("activePersonas").EnumerateArray(),
            persona => persona.GetProperty("key").GetString() == "tech_lead");

        var boards = ParseJson(ResourceText(await ReadResourceAsync(client, "teamnexus://workspace/boards")));
        Assert.Single(boards.GetProperty("boards").EnumerateArray());

        var task = ParseJson(ResourceText(
            await ReadResourceAsync(client, "teamnexus://workspace/tasks/TN-1")));
        Assert.Equal("TN-1", task.GetProperty("taskKey").GetString());

        var knowledge = ParseJson(ResourceText(
            await ReadResourceAsync(client, "teamnexus://workspace/knowledge/documents")));
        Assert.Equal("Ready", knowledge.GetProperty("documents").EnumerateArray().Single()
            .GetProperty("status").GetString());

        var pending = ParseJson(ResourceText(
            await ReadResourceAsync(client, "teamnexus://workspace/ai-actions/pending")));
        var action = pending.GetProperty("items").EnumerateArray().Single();
        Assert.Equal("UpdateTaskFields", action.GetProperty("action").GetString());
        Assert.Equal("TN-1", action.GetProperty("taskKey").GetString());
    }

    // ---- isolation & audit --------------------------------------------------

    [Fact]
    public async Task CrossTenant_ReferencesFromAnotherWorkspace_AreNotFound()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);
        using var client = await OpenAsync(scenario, seed);

        // TN-99 chỉ tồn tại ở workspace B ⇒ token của A phải không thấy.
        var byKey = await CallToolAsync(client, "get_task_detail", new { taskRef = "TN-99" });
        Assert.True(McpTestHelpers.IsToolError(byKey));
        Assert.Contains("TN-99", McpTestHelpers.TextOf(byKey), StringComparison.Ordinal);

        var byGuid = await CallToolAsync(client, "get_task_detail", new { taskRef = seed.OtherTask.Id.ToString("D") });
        Assert.True(McpTestHelpers.IsToolError(byGuid));

        var (resourceStatus, resourceEnvelope) = await McpTestHelpers.CallJsonRpcAsync(
            client, "resources/read", new { uri = "teamnexus://workspace/tasks/TN-99" });

        var leaked = resourceStatus == HttpStatusCode.OK
                     && !resourceEnvelope.TryGetProperty("error", out _);

        Assert.False(leaked, "Resource của workspace khác không được trả dữ liệu.");
    }

    [Fact]
    public async Task EveryCall_IsAudited_WithRpcMethodTargetAndNoPlaintextToken()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario, withKnowledge: false);

        using var manager = await scenario.AsUserAsync(seed.Admin);
        var token = await McpTestHelpers.CreateTokenAsync(manager, seed.Workspace.Id);

        using var client = scenario.WithBearerToken(token.PlainToken);
        await McpTestHelpers.InitializeAsync(client);
        await CallToolAsync(client, "list_boards");
        await ReadResourceAsync(client, "teamnexus://workspace/boards");

        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.OrderBy(row => row.CreatedAt).ToListAsync();

        Assert.Equal(3, audit.Count);
        Assert.Contains(audit, row => row.RpcMethod == "initialize");
        Assert.Contains(audit, row => row.RpcMethod == "tools/call" && row.TargetName == "list_boards");
        Assert.Contains(audit, row => row.RpcMethod == "resources/read"
                                      && row.TargetName == "teamnexus://workspace/boards");
        Assert.All(audit, row => Assert.True(row.LatencyMs >= 0));
        Assert.All(audit, row => Assert.Equal(McpAuditStatus.Succeeded, row.Status));

        // Không dòng nhật ký nào chứa plaintext token.
        Assert.All(audit, row =>
        {
            Assert.NotEqual(token.PlainToken, row.TokenNameSnapshot);
            Assert.DoesNotContain(token.PlainToken, row.ErrorCode ?? string.Empty, StringComparison.Ordinal);
            Assert.DoesNotContain(token.PlainToken, row.TargetName ?? string.Empty, StringComparison.Ordinal);
        });
    }
}
