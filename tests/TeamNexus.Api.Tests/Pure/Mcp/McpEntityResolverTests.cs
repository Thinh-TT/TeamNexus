using TeamNexus.Modules.Ai.Services.Mcp;

namespace TeamNexus.Api.Tests.Pure.Mcp;

/// <summary>
/// Giai đoạn 16.2 §4.1 — phần THUẦN của <see cref="McpEntityResolver"/>: nhận dạng tham chiếu thẻ
/// <c>TN-123</c> / GUID. Phần truy vấn DB được kiểm chứng trong integration suite
/// (<c>McpReadRagTriageIntegrationTests</c>) vì nó cần PostgreSQL thật.
/// </summary>
public sealed class McpEntityResolverTests
{
    [Theory]
    [InlineData("TN-42", 42)]
    [InlineData("tn-42", 42)]
    [InlineData("  TN-42  ", 42)]
    [InlineData("tn-7", 7)]
    [InlineData("TN-123456789", 123_456_789)]
    public void TryParseTaskReference_AcceptsTheTaskKeyFormat(string input, long expectedNumber)
    {
        Assert.True(McpEntityResolver.TryParseTaskReference(input, out var reference));
        Assert.Equal(expectedNumber, reference.TaskNumber);
        Assert.Null(reference.Id);
    }

    [Fact]
    public void TryParseTaskReference_AcceptsAGuid()
    {
        var id = Guid.NewGuid();

        Assert.True(McpEntityResolver.TryParseTaskReference($"  {id:D}  ", out var reference));
        Assert.Equal(id, reference.Id);
        Assert.Null(reference.TaskNumber);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    [InlineData("#42")]
    [InlineData("TN-")]
    [InlineData("TN-0")]
    [InlineData("TN--42")]
    [InlineData("TN-12345678901")]
    [InlineData("Thẻ TN-42")]
    [InlineData("task-42")]
    [InlineData("42")]
    [InlineData("not-a-guid")]
    public void TryParseTaskReference_RejectsEverythingElse(string? input)
        => Assert.False(McpEntityResolver.TryParseTaskReference(input, out _));

    [Fact]
    public void TryParseTaskReference_DoesNotLeakStateBetweenAttempts()
    {
        _ = McpEntityResolver.TryParseTaskReference("TN-42", out _);

        Assert.False(McpEntityResolver.TryParseTaskReference("rác", out var reference));
        Assert.Null(reference.Id);
        Assert.Null(reference.TaskNumber);
    }
}
