using Microsoft.Extensions.Logging.Abstractions;
using ModelContextProtocol;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.Jev;
using TeamNexus.Modules.Ai.Services.Knowledge;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Api.Tests.Pure.Mcp;

/// <summary>
/// Giai đoạn 16.2 §T16.2.1 bước 4 — <see cref="McpToolRunner"/>: biến lỗi miền thành tool error có cấu
/// trúc, đánh dấu <c>OutcomeStatus</c> cho nhật ký, và <b>không bao giờ</b> để lộ message/stack nội bộ.
/// </summary>
public sealed class McpToolRunnerTests
{
    private static CancellationToken Token => CancellationToken.None;

    private static Task<string> RunAsync(
        McpInvocationContext context, Func<CancellationToken, Task<string>> body)
        => McpToolRunner.RunAsync(context, "test_tool", NullLoggerFactory.Instance, Token, body);

    [Fact]
    public async Task Success_LeavesTheOutcomeUnsetAndReturnsTheValue()
    {
        var context = new McpInvocationContext();

        var result = await RunAsync(context, _ => Task.FromResult("{\"ok\":true}"));

        Assert.Equal("{\"ok\":true}", result);
        Assert.Null(context.OutcomeStatus);
        Assert.Null(context.LastErrorCode);
    }

    [Fact]
    public async Task NotFound_IsAnInvalidRequest_AndKeepsTheDomainMessage()
    {
        var context = new McpInvocationContext();

        var error = await Assert.ThrowsAsync<McpException>(() => RunAsync(
            context, _ => throw new NotFoundException("Không tìm thấy thẻ 'TN-99' trong không gian làm việc này.")));

        Assert.Equal(McpAuditStatus.InvalidRequest, context.OutcomeStatus);
        Assert.Equal("NotFound", context.LastErrorCode);
        Assert.Contains("TN-99", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task Forbidden_IsDenied_AndPreservesTheScopeErrorCode()
    {
        var context = new McpInvocationContext { LastErrorCode = "ScopeDenied" };

        await Assert.ThrowsAsync<McpException>(() => RunAsync(
            context, _ => throw new ForbiddenException("Token MCP không có quyền 'triage'.")));

        Assert.Equal(McpAuditStatus.Denied, context.OutcomeStatus);
        Assert.Equal("ScopeDenied", context.LastErrorCode);
    }

    [Fact]
    public async Task ProviderFailure_IsFailedWithProviderError()
    {
        var context = new McpInvocationContext();

        await Assert.ThrowsAsync<McpException>(() => RunAsync(
            context, _ => throw new AiProviderException("DeepSeek trả 502.")));

        Assert.Equal(McpAuditStatus.Failed, context.OutcomeStatus);
        Assert.Equal("ProviderError", context.LastErrorCode);
    }

    [Fact]
    public async Task DisabledFeature_IsFailedWithFeatureDisabled()
    {
        var context = new McpInvocationContext();

        await Assert.ThrowsAsync<McpException>(() => RunAsync(
            context, _ => throw new JevDisabledException()));

        Assert.Equal(McpAuditStatus.Failed, context.OutcomeStatus);
        Assert.Equal("FeatureDisabled", context.LastErrorCode);
    }

    [Fact]
    public async Task EmbeddingFailure_IsFailedWithAUserFacingMessage()
    {
        var context = new McpInvocationContext();

        var error = await Assert.ThrowsAsync<McpException>(() => RunAsync(
            context, _ => throw new EmbeddingProviderException("deadline exceeded at openrouter")));

        Assert.Equal(McpAuditStatus.Failed, context.OutcomeStatus);
        Assert.Equal("ProviderError", context.LastErrorCode);
        Assert.DoesNotContain("openrouter", error.Message, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("nhúng tri thức", error.Message, StringComparison.Ordinal);
    }

    [Fact]
    public async Task UnexpectedFailure_LeaksNothingButAGenericMessage()
    {
        var context = new McpInvocationContext();

        var error = await Assert.ThrowsAsync<McpException>(() => RunAsync(
            context, _ => throw new InvalidOperationException("Host=db;Password=secret")));

        Assert.Equal(McpAuditStatus.Failed, context.OutcomeStatus);
        Assert.Equal("InternalError", context.LastErrorCode);
        Assert.DoesNotContain("Password", error.Message, StringComparison.Ordinal);
        Assert.DoesNotContain("db", error.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task McpException_IsPassedThroughAndAuditedAsAnInvalidRequest()
    {
        var context = new McpInvocationContext();

        var original = await Assert.ThrowsAsync<McpException>(() => RunAsync(
            context, _ => throw new McpException("Tham chiếu thẻ không hợp lệ.")));

        Assert.Equal("Tham chiếu thẻ không hợp lệ.", original.Message);
        Assert.Equal(McpAuditStatus.InvalidRequest, context.OutcomeStatus);
        Assert.Equal("InvalidRequest", context.LastErrorCode);
    }

    [Fact]
    public async Task McpException_KeepsTheSpecificErrorCodeTheToolAlreadySet()
    {
        var context = new McpInvocationContext();
        context.Fail(McpAuditStatus.InvalidRequest, "AgentQuotaExceeded");

        await Assert.ThrowsAsync<McpException>(() => RunAsync(
            context, _ => throw new McpException("Đã đạt hạn mức 10 lượt/giờ.")));

        Assert.Equal(McpAuditStatus.InvalidRequest, context.OutcomeStatus);
        Assert.Equal("AgentQuotaExceeded", context.LastErrorCode);
    }

    [Fact]
    public async Task OperationCancelled_IsPassedThroughSoTheClientCanDisconnect()
    {
        var context = new McpInvocationContext();

        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => RunAsync(
            context, ct => Task.FromCanceled<string>(new CancellationToken(canceled: true))));

        Assert.Null(context.OutcomeStatus);
    }
}
