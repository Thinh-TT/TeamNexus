using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using TeamNexus.Api.Tests.Infrastructure;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Api.Tests.Integration.Mcp;

/// <summary>
/// Sub-phase 16.1 — chuỗi bảo vệ biên của <c>POST /mcp</c>: Bearer-only auth, Live Membership &amp; Role
/// check, giới hạn body 128 KB, RateLimiter per-token, công tắc <c>Mcp:Enabled</c>, ghi nhật ký kiểm toán
/// và tiến trình dọn dẹp 90 ngày.
/// <para>
/// <b>Điều quan trọng nhất ở suite này:</b> chứng minh <b>không</b> có đường nào để một JWT cookie của
/// trình duyệt đi qua <c>/mcp</c>. Nếu điều đó xảy ra, một endpoint không CSRF filter sẽ trở thành bề mặt
/// CSRF thật sự.
/// </para>
/// </summary>
public sealed class McpAuthAndGuardrailsTests : IClassFixture<DatabaseFixture>
{
    private readonly DatabaseFixture _database;

    public McpAuthAndGuardrailsTests(DatabaseFixture database) => _database = database;

    private static async Task<(
        ApplicationUser Admin,
        ApplicationUser Manager,
        Workspace Workspace)> SeedAsync(TestScenario scenario)
    {
        var admin = await scenario.CreateUserAsync("Quản trị", "mcp.auth.admin@example.test");
        var manager = await scenario.CreateUserAsync("Quản lý", "mcp.auth.manager@example.test");
        var workspace = await scenario.CreateWorkspaceAsync(
            admin, "Workspace MCP Auth", (manager, WorkspaceRole.Manager));

        return (admin, manager, workspace);
    }

    // ---- 401: không có đường dùng cookie ------------------------------------

    [Fact]
    public async Task CookieOnly_IsRejectedWith401_AndWritesNoAuditRow()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (admin, _, _) = await SeedAsync(scenario);

        // Client này có JWT trong HttpOnly cookie (đúng thứ JwtBearer đọc cho /api/*), nhưng KHÔNG có
        // header Authorization. /mcp phải trả 401 chứ không được fallback sang cookie.
        using var cookieClient = await scenario.AsUserAsync(admin);

        var response = await McpTestHelpers.PostMcpAsync(cookieClient);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(0, await scenario.CountAsync<McpAuditLog>());
    }

    [Theory]
    [InlineData("")]
    [InlineData("Bearer ")]
    [InlineData("Bearer not-a-token")]
    [InlineData("Basic dG55X21jcF83ZjNhOWMxMl8=")]
    public async Task MissingOrMalformedBearer_IsRejectedWith401(string authorizationHeader)
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, _, _) = await SeedAsync(scenario);

        using var client = await scenario.AnonymousAsync();
        if (!string.IsNullOrEmpty(authorizationHeader))
        {
            client.Http.DefaultRequestHeaders.TryAddWithoutValidation("Authorization", authorizationHeader);
        }

        var response = await McpTestHelpers.PostMcpAsync(client);

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(0, await scenario.CountAsync<McpAuditLog>());
    }

    [Fact]
    public async Task AProperlyShapedTokenThatDoesNotExist_IsRejectedWith401()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        await SeedAsync(scenario);

        // Đúng định dạng (qua được bộ lọc sớm) nhưng không có hash tương ứng trong DB.
        using var client = scenario.WithBearerToken("tnx_mcp_deadbeef_" + new string('A', 43));

        Assert.Equal(HttpStatusCode.Unauthorized, (await McpTestHelpers.PostMcpAsync(client)).StatusCode);
        Assert.Equal(0, await scenario.CountAsync<McpAuditLog>());
    }

    [Fact]
    public async Task RevokedAndExpiredTokens_AreRejectedWith401()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, manager, workspace) = await SeedAsync(scenario);
        using var managerClient = await scenario.AsUserAsync(manager);

        var revoked = await McpTestHelpers.CreateTokenAsync(managerClient, workspace.Id, name: "Đã thu hồi");
        await managerClient.PostJsonAsync(
            $"{McpTestHelpers.Base(workspace.Id)}/tokens/{revoked.Id}/revoke", new { });

        using (var revokedClient = scenario.WithBearerToken(revoked.PlainToken))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await McpTestHelpers.PostMcpAsync(revokedClient)).StatusCode);
        }

        var expired = await McpTestHelpers.CreateTokenAsync(managerClient, workspace.Id, name: "Đã hết hạn");

        // Dời hạn về quá khứ thay vì chờ 1 ngày: expire là so sánh thời gian, không phải timer.
        await scenario.WithDbContextAsync(async db =>
        {
            var row = await db.WorkspaceMcpTokens.SingleAsync(t => t.Id == expired.Id);
            row.ExpiresAt = DateTimeOffset.UtcNow.AddMinutes(-5);
            await db.SaveChangesAsync();
        });

        using (var expiredClient = scenario.WithBearerToken(expired.PlainToken))
        {
            Assert.Equal(HttpStatusCode.Unauthorized, (await McpTestHelpers.PostMcpAsync(expiredClient)).StatusCode);
        }

        // Token không hợp lệ không có chủ để quy trách nhiệm ⇒ schema NOT NULL cấm ghi nhật ký.
        Assert.Equal(0, await scenario.CountAsync<McpAuditLog>());
    }

    // ---- 403: Live Membership & Live Role ----------------------------------

    [Fact]
    public async Task OwnerRemovedFromWorkspace_IsRejectedWith403_AndAudited()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, manager, workspace) = await SeedAsync(scenario);
        using var managerClient = await scenario.AsUserAsync(manager);

        var token = await McpTestHelpers.CreateTokenAsync(managerClient, workspace.Id, name: "Cursor — Dev");

        // Nhân sự rời nhóm: token còn hạn nhưng quyền thực tế đã mất ⇒ mất hiệu lực ngay.
        await scenario.WithDbContextAsync(async db =>
        {
            var membership = await db.WorkspaceMembers.SingleAsync(m => m.UserId == manager.Id);
            db.WorkspaceMembers.Remove(membership);
            await db.SaveChangesAsync();
        });

        using var bearer = scenario.WithBearerToken(token.PlainToken);
        var response = await McpTestHelpers.PostMcpAsync(bearer);

        Assert.Equal(HttpStatusCode.Forbidden, response.StatusCode);

        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.SingleAsync();

        Assert.Equal(McpAuditStatus.Denied, audit.Status);
        Assert.Equal("ActorNoLongerMember", audit.ErrorCode);
        Assert.Equal(manager.Id, audit.ActorUserId);
        Assert.Equal(token.Id, audit.TokenId);
    }

    [Fact]
    public async Task OwnerDowngradedBelowTheScopeRequirement_IsRejectedWith403()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, manager, workspace) = await SeedAsync(scenario);
        using var managerClient = await scenario.AsUserAsync(manager);

        // execute_agent đòi Manager+ ⇒ token do Manager tạo hợp lệ.
        var token = await McpTestHelpers.CreateTokenAsync(
            managerClient, workspace.Id, name: "Antigravity — Agent", scopes: ["read", "execute_agent"]);

        await scenario.WithDbContextAsync(async db =>
        {
            var membership = await db.WorkspaceMembers.SingleAsync(m => m.UserId == manager.Id);
            membership.Role = WorkspaceRole.Member;
            await db.SaveChangesAsync();
        });

        using var bearer = scenario.WithBearerToken(token.PlainToken);
        Assert.Equal(HttpStatusCode.Forbidden, (await McpTestHelpers.PostMcpAsync(bearer)).StatusCode);

        await using var auditDb = scenario.NewDbContext();
        var audit = await auditDb.McpAuditLogs.SingleAsync();

        Assert.Equal(McpAuditStatus.Denied, audit.Status);
        Assert.Equal("ActorRoleDowngraded", audit.ErrorCode);
    }

    [Fact]
    public async Task ReadOnlyTokenSurvivesADowngradeToMember()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, manager, workspace) = await SeedAsync(scenario);
        using var managerClient = await scenario.AsUserAsync(manager);

        var token = await McpTestHelpers.CreateTokenAsync(
            managerClient, workspace.Id, name: "Cursor — Read", scopes: ["read"]);

        await scenario.WithDbContextAsync(async db =>
        {
            var membership = await db.WorkspaceMembers.SingleAsync(m => m.UserId == manager.Id);
            membership.Role = WorkspaceRole.Member;
            await db.SaveChangesAsync();
        });

        using var bearer = scenario.WithBearerToken(token.PlainToken);

        // Vẫn qua được guardrail và tới host MCP thật (200 + JSON-RPC result), không bị 401/403.
        var response = await McpTestHelpers.PostMcpAsync(bearer);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
    }

    // ---- happy path + audit -------------------------------------------------

    [Fact]
    public async Task ValidBearer_ReachesTheProtocolEndpoint_AndWritesASuccessfulAuditShape()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, manager, workspace) = await SeedAsync(scenario);
        using var managerClient = await scenario.AsUserAsync(manager);

        var token = await McpTestHelpers.CreateTokenAsync(managerClient, workspace.Id, name: "Cursor — Dev");

        using var bearer = scenario.WithBearerToken(token.PlainToken);
        bearer.Http.DefaultRequestHeaders.Add("X-MCP-Client-Name", "Cursor/1.0");

        var response = await McpTestHelpers.PostMcpAsync(bearer);

        // Giai đoạn 16.2: host MCP thật trả JSON-RPC 2.0 (200). Điều cần chứng minh là request ĐÃ đi qua
        // toàn bộ guardrail và tới được SDK dispatcher.
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        McpTestHelpers.Result(await McpTestHelpers.ReadJsonRpcAsync(response));

        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.SingleAsync();

        Assert.Equal(workspace.Id, audit.WorkspaceId);
        Assert.Equal(token.Id, audit.TokenId);
        Assert.Equal("Cursor — Dev", audit.TokenNameSnapshot);
        Assert.Equal(manager.Id, audit.ActorUserId);
        Assert.Equal("Cursor/1.0", audit.ClientName);
        Assert.Equal("initialize", audit.RpcMethod);
        Assert.Equal(McpAuditStatus.Succeeded, audit.Status);
        Assert.Null(audit.ErrorCode);
        Assert.True(audit.LatencyMs >= 0);
        Assert.Null(audit.AiActionLogId);
    }

    [Fact]
    public async Task AuditRow_FallsBackToTheUserAgentWhenNoClientHeaderIsSent()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, manager, workspace) = await SeedAsync(scenario);
        using var managerClient = await scenario.AsUserAsync(manager);

        var token = await McpTestHelpers.CreateTokenAsync(managerClient, workspace.Id);
        using var bearer = scenario.WithBearerToken(token.PlainToken);
        bearer.Http.DefaultRequestHeaders.Add("User-Agent", "MCPInspector/0.1");

        await McpTestHelpers.PostMcpAsync(bearer);

        await using var db = scenario.NewDbContext();
        Assert.Equal("MCPInspector/0.1", (await db.McpAuditLogs.SingleAsync()).ClientName);
    }

    // ---- 413 / 429 / 503 ----------------------------------------------------

    [Fact]
    public async Task PayloadOverThe128KBLimit_IsRejectedWith413_AndAudited()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, manager, workspace) = await SeedAsync(scenario);
        using var managerClient = await scenario.AsUserAsync(manager);

        var token = await McpTestHelpers.CreateTokenAsync(managerClient, workspace.Id);
        using var bearer = scenario.WithBearerToken(token.PlainToken);

        var oversized = await McpTestHelpers.PostMcpAsync(bearer, new
        {
            jsonrpc = "2.0",
            id = 1,
            method = "tools/call",
            @params = new { padding = new string('x', 140_000) },
        });

        Assert.Equal(HttpStatusCode.RequestEntityTooLarge, oversized.StatusCode);

        await using var db = scenario.NewDbContext();
        var audit = await db.McpAuditLogs.SingleAsync();

        Assert.Equal(McpAuditStatus.InvalidRequest, audit.Status);
        Assert.Equal("PayloadTooLarge", audit.ErrorCode);
    }

    [Fact]
    public async Task DisabledEndpoint_Answers503_ForBearersAndAnonymousAlike()
    {
        await using var scenario = await _database.CreateScenarioAsync(mcpEnabled: false);
        var (admin, _, _) = await SeedAsync(scenario);

        using var cookieClient = await scenario.AsUserAsync(admin);
        Assert.Equal(
            HttpStatusCode.ServiceUnavailable,
            (await McpTestHelpers.PostMcpAsync(cookieClient)).StatusCode);

        using var bearer = scenario.WithBearerToken("tnx_mcp_deadbeef_" + new string('A', 43));
        Assert.Equal(
            HttpStatusCode.ServiceUnavailable,
            (await McpTestHelpers.PostMcpAsync(bearer)).StatusCode);

        Assert.Equal(0, await scenario.CountAsync<McpAuditLog>());
    }

    [Fact]
    public async Task RateLimit_IsPerToken_AndAnswers429_WithRetryAfter()
    {
        await using var scenario = await _database.CreateScenarioAsync(mcpRateLimitPerMinute: 2);
        var (_, manager, workspace) = await SeedAsync(scenario);
        using var managerClient = await scenario.AsUserAsync(manager);

        var token = await McpTestHelpers.CreateTokenAsync(managerClient, workspace.Id);
        using var bearer = scenario.WithBearerToken(token.PlainToken);

        Assert.Equal(HttpStatusCode.OK, (await McpTestHelpers.PostMcpAsync(bearer)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await McpTestHelpers.PostMcpAsync(bearer)).StatusCode);

        var rejected = await McpTestHelpers.PostMcpAsync(bearer);

        Assert.Equal(HttpStatusCode.TooManyRequests, rejected.StatusCode);

        // Retry-After là hợp đồng của RateLimiterMiddleware; thiếu nó thì client không biết chờ bao lâu.
        Assert.True(
            rejected.Headers.Contains("Retry-After"),
            "Header trả về: " + string.Join(", ", rejected.Headers.Select(h => h.Key)));

        await using var db = scenario.NewDbContext();
        var statuses = await db.McpAuditLogs
            .OrderBy(a => a.CreatedAt)
            .Select(a => a.Status)
            .ToListAsync();

        Assert.Equal(
            [McpAuditStatus.Succeeded, McpAuditStatus.Succeeded, McpAuditStatus.RateLimited],
            statuses);

        var limited = await db.McpAuditLogs.SingleAsync(a => a.Status == McpAuditStatus.RateLimited);
        Assert.Equal("RateLimited", limited.ErrorCode);
    }

    // ---- last_used_at & retention -------------------------------------------

    [Fact]
    public async Task LastUsedAt_IsUpdated_AndThenThrottled()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, manager, workspace) = await SeedAsync(scenario);
        using var managerClient = await scenario.AsUserAsync(manager);

        var token = await McpTestHelpers.CreateTokenAsync(managerClient, workspace.Id);
        using var bearer = scenario.WithBearerToken(token.PlainToken);

        await McpTestHelpers.PostMcpAsync(bearer);

        await using (var db = scenario.NewDbContext())
        {
            var row = await db.WorkspaceMcpTokens.AsNoTracking().SingleAsync(t => t.Id == token.Id);
            Assert.NotNull(row.LastUsedAt);
        }

        // Đưa mốc sử dụng về 5 phút trước ⇒ lượt gọi kế tiếp vượt ngưỡng throttle 60 s và phải ghi lại.
        var stale = DateTimeOffset.UtcNow.AddMinutes(-5);
        await scenario.WithDbContextAsync(async db =>
        {
            var row = await db.WorkspaceMcpTokens.SingleAsync(t => t.Id == token.Id);
            row.LastUsedAt = stale;
            await db.SaveChangesAsync();
        });

        await McpTestHelpers.PostMcpAsync(bearer);

        DateTimeOffset refreshed;
        await using (var db = scenario.NewDbContext())
        {
            refreshed = (await db.WorkspaceMcpTokens.AsNoTracking().SingleAsync(t => t.Id == token.Id)).LastUsedAt!.Value;
            Assert.True(refreshed > stale);
        }

        // Lượt gọi ngay sau đó nằm trong ngưỡng throttle ⇒ KHÔNG ghi lại (tránh khóa dòng DB liên tục).
        await McpTestHelpers.PostMcpAsync(bearer);

        await using (var db = scenario.NewDbContext())
        {
            var unchanged = (await db.WorkspaceMcpTokens.AsNoTracking().SingleAsync(t => t.Id == token.Id)).LastUsedAt;
            Assert.Equal(refreshed, unchanged);
        }
    }

    [Fact]
    public async Task AuditRetention_DeletesOnlyRowsOlderThanTheWindow()
    {
        await using var scenario = await _database.CreateScenarioAsync();
        var (_, manager, workspace) = await SeedAsync(scenario);

        var now = DateTimeOffset.UtcNow;

        await scenario.WithDbContextAsync(async db =>
        {
            for (var i = 0; i < 2; i++)
            {
                db.McpAuditLogs.Add(NewAuditRow(workspace.Id, manager.Id, now.AddDays(-100 - i)));
                db.McpAuditLogs.Add(NewAuditRow(workspace.Id, manager.Id, now.AddHours(-i - 1)));
            }

            await db.SaveChangesAsync();
        });

        await using var scope = scenario.Services.CreateAsyncScope();
        var runner = scope.ServiceProvider.GetRequiredService<McpAuditRetentionRunner>();

        var deleted = await runner.PurgeExpiredAsync(now);

        Assert.Equal(2, deleted);
        Assert.Equal(2, await scenario.CountAsync<McpAuditLog>());

        // IDEMPOTENT: lượt dọn thứ hai không còn gì để xóa và không làm hỏng bản ghi mới.
        Assert.Equal(0, await runner.PurgeExpiredAsync(now));
    }

    private static McpAuditLog NewAuditRow(Guid workspaceId, Guid actorUserId, DateTimeOffset createdAt)
        => new()
        {
            WorkspaceId = workspaceId,
            TokenId = null,
            TokenNameSnapshot = "Cursor — Dev",
            ActorUserId = actorUserId,
            RpcMethod = "http",
            Status = McpAuditStatus.Succeeded,
            LatencyMs = 3,
            CreatedAt = createdAt,
        };
}
