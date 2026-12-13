using TeamNexus.Modules.Ai.Options;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Api.Tests.Pure.Mcp;

/// <summary>
/// Giai đoạn 16.1 §3.2 — ma trận Scope × Workspace Role và hai cổng kiểm tra mà các MCP tool dùng
/// (<see cref="McpInvocationContext.EnsureScope"/> / <see cref="McpInvocationContext.EnsureManagerRole"/>).
/// <para>
/// <b>Vì sao suite này quan trọng:</b> đây là toàn bộ ranh giới phân quyền của một endpoint không có
/// cookie/CSRF để dựa vào. Một scope bị map sai vai trò tối thiểu sẽ biến token của một Member thành
/// quyền Manager trên dữ liệu thật.
/// </para>
/// </summary>
public sealed class McpScopePolicyTests
{
    // ---- NormalizeAndValidate ---------------------------------------------

    [Fact]
    public void Normalize_UppercasesAndTrimsAndDeduplicates()
    {
        var scopes = McpScopes.NormalizeAndValidate([" READ ", "read", "Execute_Agent", "triage"]);

        Assert.Equal(["read", "execute_agent", "triage"], scopes);
    }

    [Fact]
    public void Normalize_PreservesTheCanonicalOrderOfInput()
    {
        Assert.Equal(
            ["execute_agent", "read"],
            McpScopes.NormalizeAndValidate(["EXECUTE_AGENT", "read", "execute_agent"]));
    }

    [Fact]
    public void Normalize_RejectsNull()
        => Assert.Throws<BadRequestException>(() => McpScopes.NormalizeAndValidate(null));

    [Fact]
    public void Normalize_RejectsAnEmptySet()
        => Assert.Throws<BadRequestException>(() => McpScopes.NormalizeAndValidate([]));

    [Fact]
    public void Normalize_RejectsBlankEntriesOnly()
        => Assert.Throws<BadRequestException>(() => McpScopes.NormalizeAndValidate([" ", ""]));

    [Theory]
    [InlineData("admin")]
    [InlineData("write")]
    [InlineData("read,triage")]
    [InlineData("execute-agent")]
    public void Normalize_RejectsAnUnknownScope(string scope)
    {
        var error = Assert.Throws<BadRequestException>(() => McpScopes.NormalizeAndValidate([scope]));

        // Thông điệp phải nêu giá trị hợp lệ — người dùng đang cấu hình quyền cho một AI client, không
        // phải đọc source để đoán.
        Assert.Contains("read", error.Message, StringComparison.Ordinal);
        Assert.Contains("execute_agent", error.Message, StringComparison.Ordinal);
    }

    // ---- Ma trận Scope × Role ---------------------------------------------

    [Theory]
    [InlineData(McpScopes.Read, WorkspaceRole.Member)]
    [InlineData(McpScopes.Triage, WorkspaceRole.Member)]
    [InlineData(McpScopes.Propose, WorkspaceRole.Member)]
    [InlineData(McpScopes.ExecuteAgent, WorkspaceRole.Manager)]
    public void MinimumWorkspaceRole_MatchesTheDocumentedMatrix(string scope, WorkspaceRole expected)
        => Assert.Equal(expected, McpScopes.MinimumWorkspaceRole(scope));

    [Fact]
    public void RequiredWorkspaceRole_IsTheHighestRequirementAcrossGrantedScopes()
    {
        Assert.Equal(WorkspaceRole.Member, McpScopes.RequiredWorkspaceRole([McpScopes.Read]));
        Assert.Equal(
            WorkspaceRole.Member,
            McpScopes.RequiredWorkspaceRole([McpScopes.Read, McpScopes.Triage, McpScopes.Propose]));
        Assert.Equal(
            WorkspaceRole.Manager,
            McpScopes.RequiredWorkspaceRole([McpScopes.Read, McpScopes.ExecuteAgent]));

        // Không có scope nào thì không bao giờ được "nâng" quyền.
        Assert.Equal(WorkspaceRole.Member, McpScopes.RequiredWorkspaceRole(null));
        Assert.Equal(WorkspaceRole.Member, McpScopes.RequiredWorkspaceRole([]));
    }

    [Theory]
    [InlineData(WorkspaceRole.Admin, McpScopes.ExecuteAgent, true)]
    [InlineData(WorkspaceRole.Manager, McpScopes.ExecuteAgent, true)]
    [InlineData(WorkspaceRole.Member, McpScopes.ExecuteAgent, false)]
    [InlineData(WorkspaceRole.Admin, McpScopes.Read, true)]
    [InlineData(WorkspaceRole.Manager, McpScopes.Propose, true)]
    [InlineData(WorkspaceRole.Member, McpScopes.Read, true)]
    public void IsSatisfiedBy_FollowsTheLiveRoleRule(
        WorkspaceRole actualRole, string scope, bool expected)
        => Assert.Equal(expected, McpScopes.IsSatisfiedBy(actualRole, [scope]));

    [Fact]
    public void IsValid_IsCaseSensitiveOnTheCanonicalValue()
    {
        Assert.True(McpScopes.IsValid(McpScopes.Read));
        Assert.False(McpScopes.IsValid("Read"));
        Assert.False(McpScopes.IsValid(null));
        Assert.False(McpScopes.IsValid(""));
    }

    // ---- McpInvocationContext gates ---------------------------------------

    [Fact]
    public void EnsureScope_ThrowsScopeDenied_WhenTheTokenLacksTheScope()
    {
        var context = Authenticated([McpScopes.Read]);

        var error = Assert.Throws<ForbiddenException>(() => context.EnsureScope(McpScopes.Propose));

        Assert.Equal("ScopeDenied", context.LastErrorCode);
        Assert.Contains("propose", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public void EnsureScope_DoesNotThrow_WhenTheScopeIsGranted()
    {
        var context = Authenticated([McpScopes.Read, McpScopes.Triage]);

        context.EnsureScope(McpScopes.Triage);

        Assert.Null(context.LastErrorCode);
    }

    [Fact]
    public void EnsureManagerRole_ThrowsInsufficientRole_ForAPlainMember()
    {
        var context = Authenticated([McpScopes.Propose], WorkspaceRole.Member);

        Assert.Throws<ForbiddenException>(() => context.EnsureManagerRole());
        Assert.Equal("InsufficientRole", context.LastErrorCode);
    }

    [Theory]
    [InlineData(WorkspaceRole.Manager)]
    [InlineData(WorkspaceRole.Admin)]
    public void EnsureManagerRole_AllowsManagerAndAdmin(WorkspaceRole role)
    {
        var context = Authenticated([McpScopes.Propose], role);

        context.EnsureManagerRole();

        Assert.Null(context.LastErrorCode);
    }

    [Fact]
    public void UnpopulatedContext_IsNotAuthenticated_AndHasNoScopes()
    {
        var context = new McpInvocationContext();

        Assert.False(context.IsAuthenticated);
        Assert.Empty(context.AllowedScopes);
        Assert.False(context.HasScope(McpScopes.Read));
    }

    // ---- McpOptions clamps -------------------------------------------------

    [Fact]
    public void McpOptions_DefaultsMatchTheDocumentedBudgets()
    {
        var options = new McpOptions();
        var effective = options.Effective;

        Assert.True(options.Enabled);
        Assert.Equal("https://api.teamnexus.cloud/mcp", options.PublicEndpointUrl);
        Assert.Equal(131_072, effective.MaxRequestBodyBytes);
        Assert.Equal(60, effective.RateLimitPerMinute);
        Assert.Equal(10, effective.AgentTriggerPerHour);
        Assert.Equal(25, effective.MaxPendingProposalsPerWorkspace);
        Assert.Equal(90, effective.AuditRetentionDays);
        Assert.Equal(60, effective.LastUsedThrottleSeconds);
        Assert.Equal(TimeSpan.FromMinutes(1440), effective.AuditRetentionInterval);
        Assert.Equal(TimeSpan.FromSeconds(300), effective.AuditRetentionStartupDelay);
    }

    [Fact]
    public void McpOptions_ClampsHostileConfigurationInsteadOfTrustingIt()
    {
        var effective = new McpOptions
        {
            MaxRequestBodyBytes = 0,
            RateLimitPerMinute = 0,
            AgentTriggerPerHour = 0,
            MaxPendingProposalsPerWorkspace = 0,
            AuditRetentionDays = 0,
            LastUsedThrottleSeconds = -5,
            AuditRetentionIntervalMinutes = 0,
            AuditRetentionStartupDelaySeconds = -1,
        }.Effective;

        Assert.Equal(1024, effective.MaxRequestBodyBytes);
        Assert.Equal(1, effective.RateLimitPerMinute);
        Assert.Equal(1, effective.AgentTriggerPerHour);
        Assert.Equal(1, effective.MaxPendingProposalsPerWorkspace);
        Assert.Equal(1, effective.AuditRetentionDays);
        Assert.Equal(0, effective.LastUsedThrottleSeconds);
        Assert.Equal(TimeSpan.FromMinutes(1), effective.AuditRetentionInterval);
        Assert.Equal(TimeSpan.Zero, effective.AuditRetentionStartupDelay);

        var upper = new McpOptions
        {
            MaxRequestBodyBytes = int.MaxValue,
            RateLimitPerMinute = 10_000,
            AuditRetentionDays = 10_000,
            LastUsedThrottleSeconds = 10_000,
            AuditRetentionIntervalMinutes = 99_999,
        }.Effective;

        Assert.Equal(1_048_576, upper.MaxRequestBodyBytes);
        Assert.Equal(600, upper.RateLimitPerMinute);
        Assert.Equal(3650, upper.AuditRetentionDays);
        Assert.Equal(3600, upper.LastUsedThrottleSeconds);
        Assert.Equal(TimeSpan.FromMinutes(10_080), upper.AuditRetentionInterval);
    }

    // ---- helpers -----------------------------------------------------------

    private static McpInvocationContext Authenticated(
        IEnumerable<string> scopes,
        WorkspaceRole role = WorkspaceRole.Manager)
    {
        var token = new WorkspaceMcpToken
        {
            Id = Guid.NewGuid(),
            WorkspaceId = Guid.NewGuid(),
            CreatedByUserId = Guid.NewGuid(),
            Name = "Cursor — Dev Backend",
            TokenPrefix = "tnx_mcp_7f3a9c12",
            TokenHash = new string('a', 64),
            AllowedScopes = scopes.ToList(),
        };

        var context = new McpInvocationContext();
        context.Populate(token, role, "Cursor");

        return context;
    }
}
