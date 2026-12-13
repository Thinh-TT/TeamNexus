using System.Data;
using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TeamNexus.Api.Tests.Infrastructure;
using TeamNexus.Modules.Ai.DTOs.Mcp;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Persistence.Data;
using TeamNexus.Persistence.Data.Entities;
using TeamNexus.Shared;

namespace TeamNexus.Api.Tests.Integration.Mcp;

/// <summary>
/// Sub-phase 16.1 — quản trị MCP Token (CRUD, thu hồi, xóa, phân quyền Manager+) và trang Nhật ký MCP
/// (keyset + bộ lọc). Đây là nửa "cookie + CSRF" của giao diện MCP, đối lập hoàn toàn với nhánh
/// <c>/mcp</c> (Bearer, không CSRF) mà <c>McpAuthAndGuardrailsTests</c> kiểm chứng.
/// </summary>
public sealed class WorkspaceMcpTokensApiTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _database;

    public WorkspaceMcpTokensApiTests(DatabaseFixture database) => _database = database;

    private static string Base(Guid workspaceId) => McpTestHelpers.Base(workspaceId);

    private static async Task<(ApplicationUser Admin, ApplicationUser Member, Workspace Workspace)> SeedAsync(
        TestScenario scenario)
    {
        var admin = await scenario.CreateUserAsync("Quản lý", "mcp.admin@example.test");
        var member = await scenario.CreateUserAsync("Thành viên", "mcp.member@example.test");
        var workspace = await scenario.CreateWorkspaceAsync(
            admin, "Workspace MCP", (member, WorkspaceRole.Member));

        return (admin, member, workspace);
    }

    // ---- create / list ------------------------------------------------------

    [Fact]
    public async Task Create_ReturnsThePlainTokenExactlyOnce_AndNeverExposesItAgain()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);

        var created = await McpTestHelpers.CreateTokenAsync(manager, workspace.Id);

        Assert.StartsWith("tnx_mcp_", created.PlainToken, StringComparison.Ordinal);
        Assert.Equal(created.PlainToken[..McpTokenFormat.StoredPrefixLength], created.TokenPrefix);

        // DB chỉ giữ hash một chiều + prefix nhận diện.
        await using var db = scenario.NewDbContext();
        var row = await db.WorkspaceMcpTokens.SingleAsync();

        Assert.Equal(McpTokenFormat.ComputeSha256Hex(created.PlainToken), row.TokenHash);
        Assert.Equal(64, row.TokenHash.Length);
        Assert.Equal(McpTestHelpers.AllScopes, row.AllowedScopes);
        Assert.Equal(admin.Id, row.CreatedByUserId);
        Assert.Equal(workspace.Id, row.WorkspaceId);
        Assert.Null(row.ExpiresAt);
        Assert.Null(row.RevokedAt);
        Assert.Null(row.LastUsedAt);

        // Danh sách công khai: có prefix + metadata, tuyệt đối không có plaintext/hash.
        var listResponse = await manager.GetAsync($"{Base(workspace.Id)}/tokens");
        Assert.Equal(HttpStatusCode.OK, listResponse.StatusCode);

        var rawList = await listResponse.Content.ReadAsStringAsync();
        Assert.DoesNotContain(created.PlainToken, rawList, StringComparison.Ordinal);
        Assert.DoesNotContain(row.TokenHash, rawList, StringComparison.Ordinal);
        Assert.Contains(created.TokenPrefix, rawList, StringComparison.Ordinal);
        Assert.Contains("endpointUrl", rawList, StringComparison.Ordinal);
        Assert.Contains("https://api.teamnexus.cloud/mcp", rawList, StringComparison.Ordinal);
        Assert.Contains("\"enabled\":true", rawList, StringComparison.Ordinal);
        Assert.Contains("\"status\":\"Active\"", rawList, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Create_PersistsAnUtcExpiryAndACreatedByName()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);

        var created = await McpTestHelpers.CreateTokenAsync(manager, workspace.Id, expiresInDays: 30);

        await using var db = scenario.NewDbContext();
        var row = await db.WorkspaceMcpTokens.SingleAsync();

        Assert.NotNull(row.ExpiresAt);
        Assert.Equal(TimeSpan.Zero, row.ExpiresAt!.Value.Offset);
        Assert.True(row.ExpiresAt > DateTimeOffset.UtcNow.AddDays(29));

        var raw = await (await manager.GetAsync($"{Base(workspace.Id)}/tokens")).Content.ReadAsStringAsync();
        Assert.Contains("Quản lý", raw, StringComparison.Ordinal);

        // Token có hạn vẫn ở trạng thái Active.
        Assert.Contains("\"status\":\"Active\"", raw, StringComparison.Ordinal);
        Assert.Equal(created.Id, row.Id);
    }

    // ---- authorization ------------------------------------------------------

    [Fact]
    public async Task Management_IsManagerOnly_AndNonMembersGet404()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, member, workspace) = await SeedAsync(scenario);
        var outsider = await scenario.CreateUserAsync("Người ngoài", "mcp.outsider@example.test");

        using var memberClient = await scenario.AsUserAsync(member);
        Assert.Equal(HttpStatusCode.Forbidden, (await memberClient.GetAsync($"{Base(workspace.Id)}/tokens")).StatusCode);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await memberClient.PostJsonAsync(
                $"{Base(workspace.Id)}/tokens",
                new { name = "Cursor", allowedScopes = new[] { "read" } })).StatusCode);

        using var outsiderClient = await scenario.AsUserAsync(outsider);

        // 404 chứ không 403: người ngoài không được biết workspace có tồn tại.
        Assert.Equal(HttpStatusCode.NotFound, (await outsiderClient.GetAsync($"{Base(workspace.Id)}/tokens")).StatusCode);
        Assert.Equal(
            HttpStatusCode.NotFound,
            (await outsiderClient.PostJsonAsync(
                $"{Base(workspace.Id)}/tokens",
                new { name = "Cursor", allowedScopes = new[] { "read" } })).StatusCode);

        Assert.Equal(0, await scenario.CountAsync<WorkspaceMcpToken>());
    }

    [Fact]
    public async Task WriteVerbs_RequireTheCsrfHeader()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);

        // `manager.Http` là HttpClient thô: TestHttpClient tự gắn X-XSRF-TOKEN, nên đây là cách duy nhất
        // chứng minh filter thực sự chạy trên nhánh quản trị MCP.
        var noCsrfCreate = await manager.Http.PostAsJsonAsync(
            $"{Base(workspace.Id)}/tokens",
            new { name = "Cursor", allowedScopes = new[] { "read" } });

        Assert.Equal(HttpStatusCode.Forbidden, noCsrfCreate.StatusCode);

        var noCsrfDelete = await manager.Http.DeleteAsync($"{Base(workspace.Id)}/tokens/{Guid.NewGuid()}");
        Assert.Equal(HttpStatusCode.Forbidden, noCsrfDelete.StatusCode);

        Assert.Equal(0, await scenario.CountAsync<WorkspaceMcpToken>());
    }

    [Fact]
    public async Task Create_ValidatesNameScopesAndExpiry()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);

        var url = $"{Base(workspace.Id)}/tokens";

        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await manager.PostJsonAsync(url, new { name = "x", allowedScopes = new[] { "read" } })).StatusCode);

        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await manager.PostJsonAsync(url, new { name = "Cursor", allowedScopes = Array.Empty<string>() })).StatusCode);

        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await manager.PostJsonAsync(url, new { name = "Cursor", allowedScopes = new[] { "admin" } })).StatusCode);

        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await manager.PostJsonAsync(
                url, new { name = "Cursor", allowedScopes = new[] { "read" }, expiresInDays = 0 })).StatusCode);

        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await manager.PostJsonAsync(
                url, new { name = "Cursor", allowedScopes = new[] { "read" }, expiresInDays = 366 })).StatusCode);

        Assert.Equal(0, await scenario.CountAsync<WorkspaceMcpToken>());
    }

    [Fact]
    public async Task Create_IsCappedAtTwentyLiveTokensPerWorkspace()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);

        for (var i = 0; i < 20; i++)
        {
            await McpTestHelpers.CreateTokenAsync(manager, workspace.Id, name: $"Cursor {i}", scopes: ["read"]);
        }

        var overCap = await manager.PostJsonAsync(
            $"{Base(workspace.Id)}/tokens",
            new { name = "Cursor thứ 21", allowedScopes = new[] { "read" } });

        Assert.Equal(HttpStatusCode.BadRequest, overCap.StatusCode);
        Assert.Equal(20, await scenario.CountAsync<WorkspaceMcpToken>());

        // Thu hồi một token là đủ để có chỗ cho token mới: cap đếm token CÒN HIỆU LỰC, không đếm lịch sử.
        await using var db = scenario.NewDbContext();
        var first = await db.WorkspaceMcpTokens.OrderBy(t => t.CreatedAt).FirstAsync();
        first.RevokedAt = DateTimeOffset.UtcNow;
        first.UpdatedAt = DateTimeOffset.UtcNow;
        await db.SaveChangesAsync();

        await McpTestHelpers.CreateTokenAsync(manager, workspace.Id, name: "Cursor mới", scopes: ["read"]);
        Assert.Equal(21, await scenario.CountAsync<WorkspaceMcpToken>());
    }

    // ---- revoke / delete ----------------------------------------------------

    [Fact]
    public async Task Revoke_IsImmediate_AndASecondRevokeConflicts()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);
        var created = await McpTestHelpers.CreateTokenAsync(manager, workspace.Id);

        var first = await manager.PostJsonAsync(
            $"{Base(workspace.Id)}/tokens/{created.Id}/revoke", new { });
        Assert.Equal(HttpStatusCode.OK, first.StatusCode);

        var revoked = await first.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("Revoked", revoked.GetProperty("status").GetString());
        Assert.NotEqual(JsonValueKind.Null, revoked.GetProperty("revokedAt").ValueKind);

        var second = await manager.PostJsonAsync(
            $"{Base(workspace.Id)}/tokens/{created.Id}/revoke", new { });
        Assert.Equal(HttpStatusCode.Conflict, second.StatusCode);

        await using var db = scenario.NewDbContext();
        var row = await db.WorkspaceMcpTokens.SingleAsync();
        Assert.NotNull(row.RevokedAt);
        Assert.Equal(admin.Id, row.RevokedByUserId);
    }

    [Fact]
    public async Task Delete_RefusesALiveToken_AndAcceptsARevokedOne()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);
        var created = await McpTestHelpers.CreateTokenAsync(manager, workspace.Id);

        var liveDelete = await manager.DeleteAsync($"{Base(workspace.Id)}/tokens/{created.Id}");
        Assert.Equal(HttpStatusCode.Conflict, liveDelete.StatusCode);
        Assert.Equal(1, await scenario.CountAsync<WorkspaceMcpToken>());

        await manager.PostJsonAsync($"{Base(workspace.Id)}/tokens/{created.Id}/revoke", new { });

        var revokedDelete = await manager.DeleteAsync($"{Base(workspace.Id)}/tokens/{created.Id}");
        Assert.Equal(HttpStatusCode.NoContent, revokedDelete.StatusCode);
        Assert.Equal(0, await scenario.CountAsync<WorkspaceMcpToken>());
    }

    [Fact]
    public async Task Delete_KeepsTheAuditHistoryWithANullTokenId()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);
        var created = await McpTestHelpers.CreateTokenAsync(manager, workspace.Id, name: "Cursor — Audit");

        // Một lượt gọi thật để có bản ghi kiểm toán.
        using (var bearer = scenario.WithBearerToken(created.PlainToken))
        {
            var response = await McpTestHelpers.PostMcpAsync(bearer);
            Assert.Equal(HttpStatusCode.NotImplemented, response.StatusCode);
        }

        await manager.PostJsonAsync($"{Base(workspace.Id)}/tokens/{created.Id}/revoke", new { });
        Assert.Equal(
            HttpStatusCode.NoContent,
            (await manager.DeleteAsync($"{Base(workspace.Id)}/tokens/{created.Id}")).StatusCode);

        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.SingleAsync();

        // FK ON DELETE SET NULL: token biến mất khỏi danh sách nhưng lịch sử kiểm toán thì không.
        Assert.Null(audit.TokenId);
        Assert.Equal("Cursor — Audit", audit.TokenNameSnapshot);
        Assert.Equal(admin.Id, audit.ActorUserId);
    }

    [Fact]
    public async Task SystemAccountAndAiAgentMembers_CannotCreateTokens()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);

        // GitHub Bot là tài khoản hệ thống (IsSystem = true) nhưng vẫn có thể là thành viên Admin.
        await using (var db = scenario.NewDbContext())
        {
            db.WorkspaceMembers.Add(new WorkspaceMember
            {
                WorkspaceId = workspace.Id,
                UserId = SystemUsers.GitHubBotUserId,
                Role = WorkspaceRole.Admin,
                MemberType = MemberType.Human,
            });
            await db.SaveChangesAsync();
        }

        var bot = await scenario.FindAsync<ApplicationUser>(SystemUsers.GitHubBotUserId);
        Assert.NotNull(bot);

        using var botClient = await scenario.AsUserAsync(bot!);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await botClient.PostJsonAsync(
                $"{Base(workspace.Id)}/tokens",
                new { name = "Bot", allowedScopes = new[] { "read" } })).StatusCode);

        // AI Agent Persona: member_type = ai_agent, dù mang vai trò Manager, cũng không được giữ token.
        var agentUser = await scenario.CreateUserAsync("QA Agent", "mcp.agent@example.test");
        await using (var db = scenario.NewDbContext())
        {
            db.WorkspaceMembers.Add(new WorkspaceMember
            {
                WorkspaceId = workspace.Id,
                UserId = agentUser.Id,
                Role = WorkspaceRole.Manager,
                MemberType = MemberType.AiAgent,
                AiAgentName = "QA/Security Agent",
                PersonaKey = "qa_security",
            });
            await db.SaveChangesAsync();
        }

        using var agentClient = await scenario.AsUserAsync(agentUser);
        Assert.Equal(
            HttpStatusCode.Forbidden,
            (await agentClient.PostJsonAsync(
                $"{Base(workspace.Id)}/tokens",
                new { name = "Agent", allowedScopes = new[] { "read" } })).StatusCode);

        Assert.Equal(0, await scenario.CountAsync<WorkspaceMcpToken>());
    }

    // ---- audit logs ---------------------------------------------------------

    [Fact]
    public async Task AuditLogs_AreKeysetPaginatedAndFilterable()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);

        var created = await McpTestHelpers.CreateTokenAsync(manager, workspace.Id, name: "Cursor — Audit");

        var now = DateTimeOffset.UtcNow;

        // 35 dòng: 20 RateLimited + 15 Failed, xen kẽ hai token id để kiểm tra bộ lọc.
        await scenario.WithDbContextAsync(async db =>
        {
            for (var i = 0; i < 35; i++)
            {
                db.McpAuditLogs.Add(new McpAuditLog
                {
                    WorkspaceId = workspace.Id,
                    TokenId = i % 2 == 0 ? created.Id : null,
                    TokenNameSnapshot = "Cursor — Audit",
                    ActorUserId = admin.Id,
                    RpcMethod = "http",
                    Status = i < 20 ? McpAuditStatus.RateLimited : McpAuditStatus.Failed,
                    ErrorCode = i < 20 ? "RateLimited" : "Failed",
                    LatencyMs = i,
                    CreatedAt = now.AddMinutes(-i),
                });
            }

            await db.SaveChangesAsync();
        });

        var firstPage = await manager.GetJsonAsync<McpAuditPageResponse>(
            $"{Base(workspace.Id)}/audit-logs?take=10");

        Assert.NotNull(firstPage);
        Assert.Equal(10, firstPage!.Items.Count);
        Assert.True(firstPage.HasMore);
        Assert.NotNull(firstPage.NextCursor);

        // Trang đầu là mới nhất trước.
        Assert.True(firstPage.Items[0].CreatedAt > firstPage.Items[^1].CreatedAt);

        var secondPage = await manager.GetJsonAsync<McpAuditPageResponse>(
            $"{Base(workspace.Id)}/audit-logs?take=10&cursor={Uri.EscapeDataString(firstPage.NextCursor!)}");

        Assert.NotNull(secondPage);
        Assert.Equal(10, secondPage!.Items.Count);
        Assert.Empty(secondPage.Items.Select(i => i.Id).Intersect(firstPage.Items.Select(i => i.Id)));

        var rateLimited = await manager.GetJsonAsync<McpAuditPageResponse>(
            $"{Base(workspace.Id)}/audit-logs?take=100&status=RateLimited");

        Assert.NotNull(rateLimited);
        Assert.Equal(20, rateLimited!.Items.Count);
        Assert.All(rateLimited.Items, item => Assert.Equal("RateLimited", item.Status));

        var byToken = await manager.GetJsonAsync<McpAuditPageResponse>(
            $"{Base(workspace.Id)}/audit-logs?take=100&tokenId={created.Id}");

        Assert.NotNull(byToken);
        Assert.Equal(18, byToken!.Items.Count);
        Assert.All(byToken.Items, item => Assert.Equal(created.Id, item.TokenId));

        // Cursor/status hỏng là 400 với thông điệp rõ ràng — không bao giờ 500.
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await manager.GetAsync($"{Base(workspace.Id)}/audit-logs?cursor=not-a-cursor")).StatusCode);
        Assert.Equal(
            HttpStatusCode.BadRequest,
            (await manager.GetAsync($"{Base(workspace.Id)}/audit-logs?status=Nonsense")).StatusCode);
    }

    [Fact]
    public async Task AuditLogs_ExposeTheLinkedAiActionStatusWhenPresent()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, workspace) = await SeedAsync(scenario);
        using var manager = await scenario.AsUserAsync(admin);

        var actionId = Guid.Empty;

        await scenario.WithDbContextAsync(async db =>
        {
            var action = new AiActionLog
            {
                Action = "UpdateTaskFields",
                EntityType = "Board",
                EntityId = Guid.NewGuid(),
                Basis = "{}",
                Status = AiActionStatus.Pending,
                RequestedByUserId = admin.Id,
            };

            db.AiActionLogs.Add(action);
            db.McpAuditLogs.Add(new McpAuditLog
            {
                WorkspaceId = workspace.Id,
                TokenId = null,
                TokenNameSnapshot = "Cursor — Audit",
                ActorUserId = admin.Id,
                RpcMethod = "tools/call",
                TargetName = "propose_update_task",
                Status = McpAuditStatus.Succeeded,
                LatencyMs = 12,
                AiActionLogId = action.Id,
                CreatedAt = DateTimeOffset.UtcNow,
            });

            await db.SaveChangesAsync();
            actionId = action.Id;
        });

        var page = await manager.GetJsonAsync<McpAuditPageResponse>(
            $"{Base(workspace.Id)}/audit-logs");

        Assert.NotNull(page);
        var item = Assert.Single(page!.Items);
        Assert.Equal(actionId, item.AiActionLogId);
        Assert.Equal("Pending", item.AiActionStatus);
        Assert.Equal("propose_update_task", item.TargetName);
        Assert.Equal("tools/call", item.RpcMethod);
    }

    // ---- schema -------------------------------------------------------------

    [Fact]
    public async Task Schema_HasTheTwoMcpTablesAndTheKeysetIndex()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        await using var db = scenario.NewDbContext();

        Assert.True(await ScalarBoolAsync(db,
            "select exists (select 1 from information_schema.tables "
            + "where table_schema = 'public' and table_name = 'workspace_mcp_tokens')"));

        Assert.True(await ScalarBoolAsync(db,
            "select exists (select 1 from information_schema.tables "
            + "where table_schema = 'public' and table_name = 'mcp_audit_logs')"));

        Assert.True(await ScalarBoolAsync(db,
            "select exists (select 1 from pg_indexes where tablename = 'workspace_mcp_tokens' "
            + "and indexname = 'uq_workspace_mcp_tokens_hash')"));

        // Keyset index phải DESC theo created_at + id, nếu không trang Nhật ký MCP sẽ sort trong bộ nhớ.
        var keyset = await ScalarStringAsync(db,
            "select indexdef from pg_indexes where tablename = 'mcp_audit_logs' "
            + "and indexname = 'ix_mcp_audit_logs_workspace_keyset'");

        Assert.NotNull(keyset);
        Assert.Contains("workspace_id", keyset!, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("DESC", keyset!, StringComparison.OrdinalIgnoreCase);

        // CHECK của status là hợp đồng với enum McpAuditStatus.
        var statusCheck = await ScalarStringAsync(db,
            "select pg_get_constraintdef(oid) from pg_constraint "
            + "where conname = 'ck_mcp_audit_logs_status'");

        Assert.NotNull(statusCheck);
        Assert.Contains("RateLimited", statusCheck!, StringComparison.Ordinal);

        // allowed_scopes là jsonb array (một dòng hỏng ở đây sẽ làm hỏng luôn luồng xác thực).
        var scopesCheck = await ScalarStringAsync(db,
            "select pg_get_constraintdef(oid) from pg_constraint "
            + "where conname = 'ck_workspace_mcp_tokens_scopes_array'");

        Assert.NotNull(scopesCheck);
        Assert.Contains("jsonb_typeof", scopesCheck!, StringComparison.Ordinal);
    }

    // ---- helpers ------------------------------------------------------------

    private static async Task<object?> ScalarAsync(TeamNexusDbContext db, string sql)
    {
        var connection = db.Database.GetDbConnection();
        var wasClosed = connection.State != ConnectionState.Open;

        if (wasClosed)
        {
            await connection.OpenAsync();
        }

        try
        {
            await using var command = connection.CreateCommand();
            command.CommandText = sql;
            return await command.ExecuteScalarAsync();
        }
        finally
        {
            if (wasClosed)
            {
                await connection.CloseAsync();
            }
        }
    }

    private static async Task<bool> ScalarBoolAsync(TeamNexusDbContext db, string sql)
        => await ScalarAsync(db, sql) is true;

    private static async Task<string?> ScalarStringAsync(TeamNexusDbContext db, string sql)
        => await ScalarAsync(db, sql) as string;
}
