using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using TeamNexus.Api.Tests.Infrastructure;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Api.Tests.Integration.Mcp;

/// <summary>
/// Sub-phase 16.3 — 5 Strict Accountability Propose Tools (`Pending → Approve → Undo 100%`) và 2 Async ReAct
/// Agent Tools (Giai đoạn 16.3 §2–§4).
/// <para>
/// <b>Điều quan trọng nhất ở suite này:</b> chứng minh <b>Zero Direct Write</b> bằng dữ liệu — sau lời gọi
/// tool, không một bảng nghiệp vụ nào thay đổi; chỉ sau khi Quản lý Approve mới có ghi, và Undo khôi phục
/// đúng trạng thái ban đầu. Đồng thời chứng minh tool Agent không tự đổi Assignee và không vượt hạn mức.
/// </para>
/// </summary>
public sealed class McpAccountabilityAndAgentTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _database;

    public McpAccountabilityAndAgentTests(DatabaseFixture database) => _database = database;

    // ---- fixtures -----------------------------------------------------------

    private sealed record Seed(
        ApplicationUser Admin,
        ApplicationUser Member,
        Workspace Workspace,
        Board Board,
        BoardColumn Todo,
        BoardColumn Done,
        BoardTask Task,
        BoardTask SecondTask,
        BoardTask AgentTask,
        Guid AgentUserId,
        Workspace OtherWorkspace,
        BoardColumn OtherColumn,
        BoardTask OtherTask);

    private static async Task<Seed> SeedAsync(TestScenario scenario)
    {
        var admin = await scenario.CreateUserAsync("Quản lý MCP", "mcp.acc.admin@example.test");
        var member = await scenario.CreateUserAsync("Thành viên MCP", "mcp.acc.member@example.test");
        var workspace = await scenario.CreateWorkspaceAsync(
            admin, "Workspace Accountability", (member, WorkspaceRole.Member));

        var (board, todo, done) = await scenario.CreateBoardAsync(workspace, "Sprint Acc");

        Guid agentUserId;
        await using (var scope = scenario.Services.CreateAsyncScope())
        {
            var agents = scope.ServiceProvider.GetRequiredService<IAiAgentResolver>();
            agentUserId = await agents.EnsurePersonaAgentAsync(workspace.Id, "tech_lead");
        }

        var task = await scenario.CreateTaskAsync(
            board,
            todo,
            admin,
            title: "Thiết kế API MCP",
            assigneeId: member.Id,
            dueDate: DateTimeOffset.UtcNow.AddDays(-3),
            taskNumber: 1,
            description: "Mô tả gốc của thẻ.");

        var secondTask = await scenario.CreateTaskAsync(
            board, todo, admin, title: "Kiểm thử Accountability", taskNumber: 2);

        var agentTask = await scenario.CreateTaskAsync(
            board, todo, admin, title: "Viết tài liệu kiến trúc", assigneeId: agentUserId, taskNumber: 3);

        var other = await scenario.CreateWorkspaceAsync(admin, "Workspace Khác");
        var (otherBoard, otherColumn, _) = await scenario.CreateBoardAsync(other, "Bảng Khác");
        var otherTask = await scenario.CreateTaskAsync(
            otherBoard, otherColumn, admin, title: "Việc của workspace khác", taskNumber: 99);

        await scenario.WithDbContextAsync(async db =>
        {
            var label = new Label
            {
                Id = Guid.NewGuid(),
                WorkspaceId = workspace.Id,
                Name = "backend",
                Color = "#4f46e5",
            };

            db.Labels.Add(label);
            db.TaskLabels.Add(new TaskLabel { TaskId = task.Id, LabelId = label.Id });
            await db.SaveChangesAsync();
        });

        return new Seed(
            admin, member, workspace, board, todo, done, task, secondTask, agentTask, agentUserId,
            other, otherColumn, otherTask);
    }

    /// <summary>Tạo token qua API quản trị (admin) rồi mở kết nối MCP đã initialize.</summary>
    private static async Task<TestHttpClient> OpenAsync(
        TestScenario scenario, Seed seed, string name, string[] scopes)
    {
        using var manager = await scenario.AsUserAsync(seed.Admin);
        var token = await McpTestHelpers.CreateTokenAsync(manager, seed.Workspace.Id, name, scopes);

        var client = scenario.WithBearerToken(token.PlainToken);
        await McpTestHelpers.InitializeAsync(client);

        return client;
    }

    private static async Task<JsonElement> ProposeAsync(
        TestHttpClient client, string tool, object arguments)
    {
        var result = await McpTestHelpers.CallToolAsync(client, tool, arguments);

        Assert.False(
            McpTestHelpers.IsToolError(result),
            $"{tool} trả lỗi: {McpTestHelpers.TextOf(result)}");

        return McpTestHelpers.ParseToolJson(result);
    }

    private static Guid ActionLogId(JsonElement payload) => payload.GetProperty("actionLogId").GetGuid();

    private static Task<HttpResponseMessage> ApproveAsync(TestHttpClient manager, Guid logId)
        => manager.PostJsonAsync($"/api/ai-actions/{logId}/approve", new { });

    private static Task<HttpResponseMessage> UndoAsync(TestHttpClient manager, Guid logId)
        => manager.PostJsonAsync($"/api/ai-actions/{logId}/undo", new { });

    // ---- propose subtasks ---------------------------------------------------

    [Fact]
    public async Task ProposeCreateSubtasks_WritesNothingUntilApproved_AndUndoesCompletely()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        using var manager = await scenario.AsUserAsync(seed.Admin);
        using var client = await OpenAsync(scenario, seed, "Cursor — Dev Backend", McpTestHelpers.AllScopes);

        var tasksBefore = await scenario.CountAsync<BoardTask>();

        var payload = await ProposeAsync(client, "propose_create_subtasks", new
        {
            boardRef = "Sprint Acc",
            tasks = new object[]
            {
                new
                {
                    title = "Thẻ con A",
                    description = "Mô tả A",
                    priority = "High",
                    labels = new[] { "backend" },
                    columnRef = "Todo",
                },
                new { title = "Thẻ con B", labels = new[] { "mới-tinh" }, columnRef = "Todo" },
            },
            rationale = "Phân rã mục tiêu MCP thành hai việc độc lập.",
        });

        var logId = ActionLogId(payload);
        Assert.Equal("Pending", payload.GetProperty("status").GetString());

        // 1) Zero Direct Write: chưa có thẻ nào được tạo.
        Assert.Equal(tasksBefore, await scenario.CountAsync<BoardTask>());

        // 2) Hàng chờ duyệt hiển thị nguồn MCP + tên token.
        var queue = await manager.GetJsonAsync<List<AiActionLogResponse>>(
            $"/api/workspaces/{seed.Workspace.Id}/ai-actions?status=Pending");

        Assert.NotNull(queue);
        var row = queue!.Single(item => item.Id == logId);
        Assert.Equal("mcp", row.Source);
        Assert.Equal("Cursor — Dev Backend", row.SourceLabel);

        // 3) Nhật ký lượt gọi liên kết đúng đề xuất.
        await using (var db = scenario.NewDbContext())
        {
            var audit = await db.McpAuditLogs.SingleAsync(
                entry => entry.TargetName == "propose_create_subtasks");

            Assert.Equal(logId, audit.AiActionLogId);
            Assert.Equal("tools/call", audit.RpcMethod);
            Assert.Equal(McpAuditStatus.Succeeded, audit.Status);
        }

        // 4) Approve mới thực sự ghi: 2 thẻ + nhãn chưa tồn tại được tạo.
        Assert.Equal(HttpStatusCode.OK, (await ApproveAsync(manager, logId)).StatusCode);
        Assert.Equal(tasksBefore + 2, await scenario.CountAsync<BoardTask>());

        await using (var db = scenario.NewDbContext())
        {
            Assert.True(await db.Labels.AnyAsync(
                label => label.WorkspaceId == seed.Workspace.Id && label.Name == "mới-tinh"));

            var created = await db.Tasks
                .AsNoTracking()
                .SingleAsync(task => task.Title == "Thẻ con A");

            Assert.True(created.TaskNumber > 0);
            Assert.Equal(TaskPriority.High, created.Priority);
        }

        // 5) Undo khôi phục 100%: các thẻ vừa tạo biến mất khỏi bảng.
        Assert.Equal(HttpStatusCode.OK, (await UndoAsync(manager, logId)).StatusCode);
        Assert.Equal(tasksBefore, await scenario.CountAsync<BoardTask>());
    }

    [Fact]
    public async Task ProposeCreateSubtasks_WithDifferentTargetColumns_IsRejected()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);
        using var client = await OpenAsync(scenario, seed, "Cursor", McpTestHelpers.AllScopes);

        var result = await McpTestHelpers.CallToolAsync(client, "propose_create_subtasks", new
        {
            boardRef = "Sprint Acc",
            tasks = new object[]
            {
                new { title = "Thẻ A", columnRef = "Todo" },
                new { title = "Thẻ B", columnRef = "Done" },
            },
            rationale = "Thử hai cột khác nhau.",
        });

        Assert.True(McpTestHelpers.IsToolError(result));
        Assert.Contains("cùng một cột", McpTestHelpers.TextOf(result), StringComparison.Ordinal);
        Assert.Equal(0, await scenario.CountAsync<AiActionLog>());
    }

    // ---- propose update / move ---------------------------------------------

    [Fact]
    public async Task ProposeUpdateTask_E2E_NormalizesUtcAndUndoesToTheOriginalFields()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        using var manager = await scenario.AsUserAsync(seed.Admin);
        using var client = await OpenAsync(scenario, seed, "Cursor — Dev Backend", McpTestHelpers.AllScopes);

        DateTimeOffset? originalDue;
        TaskPriority? originalPriority;
        await using (var db = scenario.NewDbContext())
        {
            var row = await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == seed.Task.Id);
            originalDue = row.DueDate;
            originalPriority = row.Priority;
        }

        var payload = await ProposeAsync(client, "propose_update_task", new
        {
            taskRef = "TN-1",
            title = "Thiết kế API MCP v2",
            priority = "Urgent",
            dueDate = "2027-01-15T17:00:00+07:00",
            rationale = "Deadline mới theo kế hoạch quý.",
        });

        var logId = ActionLogId(payload);
        Assert.Equal("TN-1", payload.GetProperty("taskKey").GetString());

        // Chưa ghi: tiêu đề/ưu tiên/hạn vẫn nguyên.
        await using (var db = scenario.NewDbContext())
        {
            var row = await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == seed.Task.Id);
            Assert.Equal("Thiết kế API MCP", row.Title);
            Assert.Equal(originalPriority, row.Priority);
            Assert.Equal(originalDue, row.DueDate);
        }

        Assert.Equal(HttpStatusCode.OK, (await ApproveAsync(manager, logId)).StatusCode);

        await using (var db = scenario.NewDbContext())
        {
            var row = await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == seed.Task.Id);
            Assert.Equal("Thiết kế API MCP v2", row.Title);
            Assert.Equal(TaskPriority.Urgent, row.Priority);

            // +07:00 được chuẩn hoá về UTC trước khi lưu timestamptz.
            Assert.NotNull(row.DueDate);
            Assert.Equal(TimeSpan.Zero, row.DueDate!.Value.Offset);
            Assert.Equal(
                new DateTimeOffset(2027, 1, 15, 10, 0, 0, TimeSpan.Zero),
                row.DueDate.Value.ToUniversalTime());
        }

        Assert.Equal(HttpStatusCode.OK, (await UndoAsync(manager, logId)).StatusCode);

        await using (var db = scenario.NewDbContext())
        {
            var row = await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == seed.Task.Id);
            Assert.Equal("Thiết kế API MCP", row.Title);
            Assert.Equal(originalPriority, row.Priority);
            Assert.Equal(originalDue, row.DueDate);
        }
    }

    [Fact]
    public async Task ProposeMoveTask_E2E_MovesOnApproveAndReturnsOnUndo()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        using var manager = await scenario.AsUserAsync(seed.Admin);
        using var client = await OpenAsync(scenario, seed, "Cursor", McpTestHelpers.AllScopes);

        var payload = await ProposeAsync(client, "propose_move_task", new
        {
            taskRef = "TN-2",
            targetColumnRef = "Done",
            rationale = "Đã kiểm thử xong trên staging.",
        });

        var logId = ActionLogId(payload);

        await using (var db = scenario.NewDbContext())
        {
            Assert.Equal(seed.Todo.Id, (await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == seed.SecondTask.Id)).ColumnId);
        }

        Assert.Equal(HttpStatusCode.OK, (await ApproveAsync(manager, logId)).StatusCode);

        await using (var db = scenario.NewDbContext())
        {
            Assert.Equal(seed.Done.Id, (await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == seed.SecondTask.Id)).ColumnId);
        }

        Assert.Equal(HttpStatusCode.OK, (await UndoAsync(manager, logId)).StatusCode);

        await using (var db = scenario.NewDbContext())
        {
            Assert.Equal(seed.Todo.Id, (await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == seed.SecondTask.Id)).ColumnId);
        }
    }

    // ---- propose comment / knowledge ---------------------------------------

    [Fact]
    public async Task ProposeTaskComment_E2E_AuthorIsTheTokenOwner_AndUndoSoftDeletesTheComment()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        using var manager = await scenario.AsUserAsync(seed.Admin);
        using var client = await OpenAsync(scenario, seed, "Cursor — Review", McpTestHelpers.AllScopes);

        var commentsBefore = await scenario.CountAsync<TaskComment>();

        var payload = await ProposeAsync(client, "propose_task_comment", new
        {
            taskRef = "TN-1",
            contentMarkdown = "**Kết luận điều tra:** nguyên nhân là cache cũ, cần thêm test hồi quy.",
            rationale = "Báo cáo điều tra kỹ thuật cho Quản lý duyệt.",
        });

        var logId = ActionLogId(payload);
        Assert.Equal(commentsBefore, await scenario.CountAsync<TaskComment>());

        Assert.Equal(HttpStatusCode.OK, (await ApproveAsync(manager, logId)).StatusCode);

        await using (var db = scenario.NewDbContext())
        {
            var comment = await db.TaskComments
                .AsNoTracking()
                .SingleAsync(row => row.TaskId == seed.Task.Id
                                    && row.Content.Contains("Kết luận điều tra"));

            Assert.Equal(seed.Admin.Id, comment.AuthorId);
        }

        Assert.Equal(HttpStatusCode.OK, (await UndoAsync(manager, logId)).StatusCode);

        await using (var db = scenario.NewDbContext())
        {
            var comment = await db.TaskComments
                .IgnoreQueryFilters()
                .SingleAsync(row => row.TaskId == seed.Task.Id
                                    && row.Content.Contains("Kết luận điều tra"));

            Assert.NotNull(comment.DeletedAt);
        }
    }

    [Fact]
    public async Task ProposeKnowledgeDocument_E2E_CreatesAPendingDocument_AndUndoIsANoOpForACreation()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        using var manager = await scenario.AsUserAsync(seed.Admin);
        using var client = await OpenAsync(scenario, seed, "Cursor — Docs", McpTestHelpers.AllScopes);

        Assert.Equal(0, await scenario.CountAsync<WorkspaceKnowledgeDocument>());

        var payload = await ProposeAsync(client, "propose_knowledge_document", new
        {
            title = "Quy ước API MCP",
            contentMarkdown = "Mọi tool MCP trả JSON camelCase và dùng mã TN-123 khi tham chiếu thẻ.",
            rationale = "Tài liệu quy ước cho các AI client trong nhóm.",
        });

        var logId = ActionLogId(payload);
        Assert.Equal(0, await scenario.CountAsync<WorkspaceKnowledgeDocument>());

        Assert.Equal(HttpStatusCode.OK, (await ApproveAsync(manager, logId)).StatusCode);

        Guid documentId;
        await using (var db = scenario.NewDbContext())
        {
            var document = await db.WorkspaceKnowledgeDocuments
                .AsNoTracking()
                .SingleAsync(row => row.WorkspaceId == seed.Workspace.Id);

            documentId = document.Id;
            Assert.Equal("Quy ước API MCP", document.Title);
            Assert.Equal(KnowledgeDocumentStatus.Pending, document.Status);
            Assert.True(document.ChunkCount > 0);

            Assert.True(await db.WorkspaceKnowledgeChunks
                .AnyAsync(chunk => chunk.DocumentId == documentId));
        }

        // Hợp đồng CÓ SẴN của Giai đoạn 14.7 (đã có test riêng): Undo một hành động TẠO là no-op, không
        // soft-delete — "không có gì bị xoá thì không đánh dấu đã xoá". Hành động vẫn chuyển sang Undone và
        // tài liệu vẫn ở Pending.
        Assert.Equal(HttpStatusCode.OK, (await UndoAsync(manager, logId)).StatusCode);

        var detail = await manager.GetJsonAsync<AiActionLogDetailResponse>($"/api/ai-actions/{logId}");
        Assert.Equal("Undone", detail!.Status);

        await using (var db = scenario.NewDbContext())
        {
            var document = await db.WorkspaceKnowledgeDocuments
                .IgnoreQueryFilters()
                .AsNoTracking()
                .SingleAsync(row => row.Id == documentId);

            Assert.Equal(KnowledgeDocumentStatus.Pending, document.Status);
        }
    }

    // ---- role gates & guardrails -------------------------------------------

    [Fact]
    public async Task ADowngradedManagerToken_CanProposeTaskEdits_ButNotManagerOnlyProposals()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        using var client = await OpenAsync(scenario, seed, "Cursor — Downgraded", ["read", "propose"]);

        // Token MCP chỉ có thể do Manager+ tạo, nên "token của Member" được tạo ra bằng cách: tạo token với
        // Admin rồi HẠ vai trò người sở hữu xuống Member. Đây chính là Live Role Check của 16.1 — quyền hiện
        // hành mới là thứ tool nhìn thấy, không phải vai trò lúc tạo token.
        await scenario.WithDbContextAsync(async db =>
        {
            var membership = await db.WorkspaceMembers.SingleAsync(
                member => member.WorkspaceId == seed.Workspace.Id && member.UserId == seed.Admin.Id);

            membership.Role = WorkspaceRole.Member;
            await db.SaveChangesAsync();
        });

        // Member+ hợp lệ: cập nhật thẻ.
        var update = await ProposeAsync(client, "propose_update_task", new
        {
            taskRef = "TN-1",
            priority = "Low",
            rationale = "Hạ ưu tiên sau khi thống nhất.",
        });

        Assert.Equal("Pending", update.GetProperty("status").GetString());

        // Manager+ bắt buộc: tạo thẻ con & tài liệu tri thức.
        var subtasks = await McpTestHelpers.CallToolAsync(client, "propose_create_subtasks", new
        {
            boardRef = "Sprint Acc",
            tasks = new object[] { new { title = "Thẻ con" } },
            rationale = "Thử với vai trò Member.",
        });

        Assert.True(McpTestHelpers.IsToolError(subtasks));
        Assert.Contains("Manager", McpTestHelpers.TextOf(subtasks), StringComparison.OrdinalIgnoreCase);

        var knowledge = await McpTestHelpers.CallToolAsync(client, "propose_knowledge_document", new
        {
            title = "Tài liệu",
            contentMarkdown = "Nội dung.",
            rationale = "Thử với vai trò Member.",
        });

        Assert.True(McpTestHelpers.IsToolError(knowledge));
        Assert.Contains("Manager", McpTestHelpers.TextOf(knowledge), StringComparison.OrdinalIgnoreCase);

        await using var db = scenario.NewDbContext();
        var denied = await db.McpAuditLogs.SingleAsync(
            row => row.TargetName == "propose_create_subtasks");

        Assert.Equal(McpAuditStatus.Denied, denied.Status);
        Assert.Equal("InsufficientRole", denied.ErrorCode);
    }

    [Fact]
    public async Task ReadOnlyToken_CannotPropose_AndTheDenialIsAudited()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);
        using var client = await OpenAsync(scenario, seed, "Cursor — Read", ["read"]);

        var result = await McpTestHelpers.CallToolAsync(client, "propose_update_task", new
        {
            taskRef = "TN-1",
            priority = "Low",
            rationale = "Không có quyền propose.",
        });

        Assert.True(McpTestHelpers.IsToolError(result));
        Assert.Contains("propose", McpTestHelpers.TextOf(result), StringComparison.OrdinalIgnoreCase);

        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.SingleAsync(
            row => row.TargetName == "propose_update_task");

        Assert.Equal(McpAuditStatus.Denied, audit.Status);
        Assert.Equal("ScopeDenied", audit.ErrorCode);
        Assert.Equal(0, await db.AiActionLogs.CountAsync());
    }

    [Fact]
    public async Task ProposalCap_BlocksTheTwentySixthMcpProposalOfTheWorkspace()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        await scenario.WithDbContextAsync(async db =>
        {
            for (var index = 0; index < 25; index++)
            {
                db.AiActionLogs.Add(new AiActionLog
                {
                    Id = Guid.NewGuid(),
                    Action = "UpdateTaskFields",
                    EntityType = "Board",
                    EntityId = seed.Board.Id,
                    Basis = "{\"source\":\"mcp\",\"tokenName\":\"seed\"}",
                    Status = AiActionStatus.Pending,
                    RequestedByUserId = seed.Admin.Id,
                });
            }

            await db.SaveChangesAsync();
        });

        using var client = await OpenAsync(scenario, seed, "Cursor", McpTestHelpers.AllScopes);

        var result = await McpTestHelpers.CallToolAsync(client, "propose_update_task", new
        {
            taskRef = "TN-1",
            priority = "Low",
            rationale = "Đề xuất thứ 26.",
        });

        Assert.True(McpTestHelpers.IsToolError(result));
        Assert.Contains("25", McpTestHelpers.TextOf(result), StringComparison.Ordinal);
        Assert.Equal(25, await scenario.CountAsync<AiActionLog>());

        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.SingleAsync(row => row.TargetName == "propose_update_task");
        Assert.Equal("ProposalCapReached", audit.ErrorCode);
    }

    [Theory]
    [InlineData("update-without-fields")]
    [InlineData("empty-rationale")]
    [InlineData("bad-priority")]
    [InlineData("bad-due-date")]
    [InlineData("oversized-comment")]
    [InlineData("oversized-knowledge-title")]
    [InlineData("unknown-task")]
    public async Task ProposeTools_RejectMalformedInputWithAClearMessage(string scenarioKey)
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);
        using var client = await OpenAsync(scenario, seed, "Cursor", McpTestHelpers.AllScopes);

        JsonElement result = scenarioKey switch
        {
            "update-without-fields" => await McpTestHelpers.CallToolAsync(client, "propose_update_task",
                new { taskRef = "TN-1", rationale = "Không có trường nào." }),
            "empty-rationale" => await McpTestHelpers.CallToolAsync(client, "propose_update_task",
                new { taskRef = "TN-1", priority = "Low", rationale = "   " }),
            "bad-priority" => await McpTestHelpers.CallToolAsync(client, "propose_update_task",
                new { taskRef = "TN-1", priority = "Nonsense", rationale = "Thử priority sai." }),
            "bad-due-date" => await McpTestHelpers.CallToolAsync(client, "propose_update_task",
                new { taskRef = "TN-1", dueDate = "31/12/2026", rationale = "Thử ngày sai." }),
            "oversized-comment" => await McpTestHelpers.CallToolAsync(client, "propose_task_comment",
                new { taskRef = "TN-1", contentMarkdown = new string('x', 4_001), rationale = "Bình luận quá dài." }),
            "oversized-knowledge-title" => await McpTestHelpers.CallToolAsync(client, "propose_knowledge_document",
                new { title = new string('x', 301), contentMarkdown = "Nội dung.", rationale = "Tiêu đề quá dài." }),
            _ => await McpTestHelpers.CallToolAsync(client, "propose_update_task",
                new { taskRef = "TN-77", priority = "Low", rationale = "Thẻ không tồn tại." }),
        };

        Assert.True(McpTestHelpers.IsToolError(result));
        Assert.Equal(0, await scenario.CountAsync<AiActionLog>());

        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.SingleAsync(
            row => row.RpcMethod == "tools/call"
                   && row.TargetName != null
                   && row.TargetName.StartsWith("propose_"));

        Assert.Equal(McpAuditStatus.InvalidRequest, audit.Status);
    }

    // ---- async ReAct agent execution ---------------------------------------

    [Fact]
    public async Task TriggerAgentRun_OnATaskWithoutAnAgentPersona_IsRejectedAndNeverReassigns()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);
        using var client = await OpenAsync(scenario, seed, "Cursor — Agent", McpTestHelpers.AllScopes);

        // TN-2 không có assignee.
        var result = await McpTestHelpers.CallToolAsync(client, "trigger_agent_run", new { taskRef = "TN-2" });

        Assert.True(McpTestHelpers.IsToolError(result));
        Assert.Contains("chưa được gán", McpTestHelpers.TextOf(result), StringComparison.Ordinal);
        Assert.Contains("không tự đổi", McpTestHelpers.TextOf(result), StringComparison.OrdinalIgnoreCase);

        await using var db = scenario.NewDbContext();
        Assert.Null((await db.Tasks.AsNoTracking().SingleAsync(t => t.Id == seed.SecondTask.Id)).AssigneeId);
        Assert.Equal(0, await db.AgentRuns.CountAsync());

        var audit = await db.McpAuditLogs.SingleAsync(row => row.TargetName == "trigger_agent_run");
        Assert.Equal("AgentNotAssigned", audit.ErrorCode);
    }

    [Fact]
    public async Task TriggerAgentRun_RequiresTheExecuteAgentScope()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);
        using var client = await OpenAsync(scenario, seed, "Cursor — No Agent", ["read", "propose"]);

        var trigger = await McpTestHelpers.CallToolAsync(client, "trigger_agent_run", new { taskRef = "TN-3" });
        Assert.True(McpTestHelpers.IsToolError(trigger));
        Assert.Contains("execute_agent", McpTestHelpers.TextOf(trigger), StringComparison.Ordinal);

        var status = await McpTestHelpers.CallToolAsync(
            client, "get_agent_run_status", new { runId = Guid.NewGuid().ToString("D") });

        Assert.True(McpTestHelpers.IsToolError(status));
        Assert.Contains("execute_agent", McpTestHelpers.TextOf(status), StringComparison.Ordinal);
    }

    [Fact]
    public async Task TriggerAgentRun_ReturnsImmediatelyAndTheRunIsPollableToATerminalState()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);
        using var client = await OpenAsync(scenario, seed, "Cursor — Agent", McpTestHelpers.AllScopes);

        var started = await ProposeAsync(client, "trigger_agent_run", new { taskRef = "TN-3" });

        Assert.Equal("Running", started.GetProperty("status").GetString());
        Assert.Equal("TN-3", started.GetProperty("taskKey").GetString());
        Assert.Equal("tech_lead", started.GetProperty("personaKey").GetString());
        Assert.True(started.GetProperty("guardrails").GetProperty("maxToolCalls").GetInt32() >= 1);

        var runId = started.GetProperty("runId").GetGuid();
        var terminal = await WaitForTerminalRunAsync(client, runId);

        string[] validStatuses = ["AwaitingClarification", "AwaitingApproval", "Completed", "Failed"];
        Assert.Contains(terminal.GetProperty("status").GetString(), validStatuses);
        Assert.Equal("TN-3", terminal.GetProperty("taskKey").GetString());
        Assert.True(terminal.GetProperty("toolCallCount").GetInt32() >= 1);
        Assert.True(terminal.GetProperty("toolTrace").GetArrayLength() > 0);

        // Audit của lượt kích hoạt phải Succeeded và liên kết tool đúng tên.
        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.SingleAsync(row => row.TargetName == "trigger_agent_run");
        Assert.Equal(McpAuditStatus.Succeeded, audit.Status);
        Assert.Equal("tools/call", audit.RpcMethod);
        Assert.True(await db.AgentRuns.AnyAsync(run => run.Id == runId));
    }

    [Fact]
    public async Task GetAgentRunStatus_ForARunOfAnotherWorkspace_IsRejected()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        var foreignRunId = Guid.NewGuid();
        await scenario.WithDbContextAsync(async db =>
        {
            db.AgentRuns.Add(new AgentRun
            {
                Id = foreignRunId,
                WorkspaceId = seed.OtherWorkspace.Id,
                BoardId = seed.OtherTask.BoardId,
                TaskId = seed.OtherTask.Id,
                AgentUserId = seed.Member.Id,
                TriggeredByUserId = seed.Admin.Id,
                Status = AgentRunStatus.Failed,
                StopReason = AgentStopReason.InternalError,
                ToolCallTrace = "[]",
                StartedAt = DateTimeOffset.UtcNow.AddMinutes(-1),
                FinishedAt = DateTimeOffset.UtcNow,
            });

            await db.SaveChangesAsync();
        });

        using var client = await OpenAsync(scenario, seed, "Cursor — Agent", McpTestHelpers.AllScopes);

        var result = await McpTestHelpers.CallToolAsync(
            client, "get_agent_run_status", new { runId = foreignRunId.ToString("D") });

        Assert.True(McpTestHelpers.IsToolError(result));
        Assert.Contains("Không tìm thấy lượt chạy", McpTestHelpers.TextOf(result), StringComparison.Ordinal);
    }

    [Fact]
    public async Task AgentQuota_BlocksATriggerAfterTenSucceededRunsWithinTheHour()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        await scenario.WithDbContextAsync(async db =>
        {
            for (var index = 0; index < 10; index++)
            {
                db.McpAuditLogs.Add(new McpAuditLog
                {
                    Id = Guid.NewGuid(),
                    WorkspaceId = seed.Workspace.Id,
                    TokenId = null,
                    TokenNameSnapshot = "seed",
                    ActorUserId = seed.Admin.Id,
                    RpcMethod = "tools/call",
                    TargetName = "trigger_agent_run",
                    Status = McpAuditStatus.Succeeded,
                    LatencyMs = 1,
                    CreatedAt = DateTimeOffset.UtcNow.AddMinutes(-5),
                });
            }

            await db.SaveChangesAsync();
        });

        using var client = await OpenAsync(scenario, seed, "Cursor — Agent", McpTestHelpers.AllScopes);

        var result = await McpTestHelpers.CallToolAsync(client, "trigger_agent_run", new { taskRef = "TN-3" });

        Assert.True(McpTestHelpers.IsToolError(result));
        Assert.Contains("10/10", McpTestHelpers.TextOf(result), StringComparison.Ordinal);

        await using var auditDb = scenario.NewDbContext();
        Assert.Equal(0, await auditDb.AgentRuns.CountAsync());

        var audit = await auditDb.McpAuditLogs
            .Where(row => row.TargetName == "trigger_agent_run")
            .OrderByDescending(row => row.CreatedAt)
            .FirstAsync();

        Assert.Equal("AgentQuotaExceeded", audit.ErrorCode);
    }

    // ---- review F1 + F2: task-scoped MCP proposals in history lists & detail source ----

    [Fact]
    public async Task TaskScopedMcpProposals_AppearInBoardAndWorkspaceActionQueues_WithMcpSourceOnDetail()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var seed = await SeedAsync(scenario);

        using var manager = await scenario.AsUserAsync(seed.Admin);
        using var client = await OpenAsync(scenario, seed, "Antigravity — Reviewer", McpTestHelpers.AllScopes);

        var updatePayload = await ProposeAsync(client, "propose_update_task", new
        {
            taskRef = "TN-1",
            priority = "High",
            rationale = "Cập nhật ưu tiên qua MCP.",
        });
        var movePayload = await ProposeAsync(client, "propose_move_task", new
        {
            taskRef = "TN-2",
            targetColumnRef = "Done",
            rationale = "Chuyển cột qua MCP.",
        });
        var commentPayload = await ProposeAsync(client, "propose_task_comment", new
        {
            taskRef = "TN-1",
            contentMarkdown = "Bình luận điều tra từ MCP.",
            rationale = "Gửi nhận xét kỹ thuật qua MCP.",
        });

        var expectedIds = new[]
        {
            ActionLogId(updatePayload),
            ActionLogId(movePayload),
            ActionLogId(commentPayload),
        };

        // F1: cả 3 đề xuất EntityType=Task phải xuất hiện ở cả hàng chờ cấp Workspace lẫn cấp Board.
        var workspaceQueue = await manager.GetJsonAsync<List<AiActionLogResponse>>(
            $"/api/workspaces/{seed.Workspace.Id}/ai-actions?status=Pending");
        Assert.NotNull(workspaceQueue);

        var boardQueue = await manager.GetJsonAsync<List<AiActionLogResponse>>(
            $"/api/boards/{seed.Board.Id}/ai-actions?status=Pending");
        Assert.NotNull(boardQueue);

        foreach (var id in expectedIds)
        {
            var wsItem = Assert.Single(workspaceQueue!, item => item.Id == id);
            Assert.Equal("mcp", wsItem.Source);
            Assert.Equal("Antigravity — Reviewer", wsItem.SourceLabel);

            var boardItem = Assert.Single(boardQueue!, item => item.Id == id);
            Assert.Equal("mcp", boardItem.Source);
            Assert.Equal("Antigravity — Reviewer", boardItem.SourceLabel);

            // F2: GET /api/ai-actions/{id} cũng phải trả Source & SourceLabel để modal trên tab MCP gắn badge [MCP].
            var detail = await manager.GetJsonAsync<AiActionLogDetailResponse>($"/api/ai-actions/{id}");
            Assert.NotNull(detail);
            Assert.Equal("mcp", detail!.Source);
            Assert.Equal("Antigravity — Reviewer", detail.SourceLabel);
        }
    }

    /// <summary>
    /// Poll <c>get_agent_run_status</c> tới khi run rời trạng thái <c>Running</c>. Agent chạy ở scope nền nên
    /// test phải chờ có giới hạn (không sleep vô hạn, không giả định thời điểm hoàn tất).
    /// </summary>
    private static async Task<JsonElement> WaitForTerminalRunAsync(
        TestHttpClient client, Guid runId, int attempts = 80)
    {
        JsonElement payload = default;

        for (var attempt = 0; attempt < attempts; attempt++)
        {
            var result = await McpTestHelpers.CallToolAsync(
                client, "get_agent_run_status", new { runId = runId.ToString("D") });

            Assert.False(
                McpTestHelpers.IsToolError(result),
                $"get_agent_run_status lỗi: {McpTestHelpers.TextOf(result)}");

            payload = McpTestHelpers.ParseToolJson(result);

            if (!string.Equals(payload.GetProperty("status").GetString(), "Running", StringComparison.Ordinal))
            {
                return payload;
            }

            await Task.Delay(250);
        }

        throw new TimeoutException($"Run {runId} vẫn Running sau {attempts} lần poll.");
    }
}
