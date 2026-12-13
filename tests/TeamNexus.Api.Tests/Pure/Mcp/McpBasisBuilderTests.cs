using System.Text.Json;
using ModelContextProtocol;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Modules.Board.Services;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Api.Tests.Pure.Mcp;

/// <summary>
/// Giai đoạn 16.3 §T16.3.1 — basis MCP và cách Lớp Giải trình trích nguồn <c>[MCP]</c>.
/// <para>
/// Hai bất biến được kiểm chứng ở đây: (1) basis chứa đúng chữ ký <c>source="mcp"</c> mà trần đề xuất và UI
/// cùng đọc; (2) <c>BuildResponse</c> chỉ trả nguồn MCP khi basis THẬT SỰ do MCP ghi — dữ liệu cũ/hỏng không
/// bao giờ được gắn nhầm badge.
/// </para>
/// </summary>
public sealed class McpBasisBuilderTests
{
    private static McpInvocationContext Context(
        string tokenName = "Cursor — Dev Backend",
        string? clientName = "Cursor/1.0",
        string tokenPrefix = "tnx_mcp_7f3a9c12")
    {
        var token = new WorkspaceMcpToken
        {
            Id = Guid.NewGuid(),
            WorkspaceId = Guid.NewGuid(),
            CreatedByUserId = Guid.NewGuid(),
            Name = tokenName,
            TokenPrefix = tokenPrefix,
            TokenHash = new string('a', 64),
            AllowedScopes = ["propose"],
        };

        var context = new McpInvocationContext();
        context.Populate(token, WorkspaceRole.Manager, clientName);

        return context;
    }

    private static JsonElement Parse(string json)
    {
        using var document = JsonDocument.Parse(json);
        return document.RootElement.Clone();
    }

    // ---- Build --------------------------------------------------------------

    [Fact]
    public void Build_ContainsEveryKeyTheProposalCapAndUiRelyOn()
    {
        var context = Context();

        var payload = Parse(McpBasisBuilder.Build(context, "propose_update_task", "Vì deadline đã đổi."));

        Assert.Equal("mcp", payload.GetProperty("source").GetString());
        Assert.Equal(context.TokenId!.Value, payload.GetProperty("tokenId").GetGuid());
        Assert.Equal("Cursor — Dev Backend", payload.GetProperty("tokenName").GetString());
        Assert.Equal("tnx_mcp_7f3a9c12", payload.GetProperty("tokenPrefix").GetString());
        Assert.Equal("propose_update_task", payload.GetProperty("toolName").GetString());
        Assert.Equal("Cursor/1.0", payload.GetProperty("clientName").GetString());
        Assert.Equal("Vì deadline đã đổi.", payload.GetProperty("rationale").GetString());
    }

    [Fact]
    public void Build_MergesToolSpecificExtraContext()
    {
        var context = Context();

        var payload = Parse(McpBasisBuilder.Build(
            context,
            "propose_create_subtasks",
            "Tách nhỏ mục tiêu.",
            new Dictionary<string, object?> { ["taskCount"] = 3, ["columnId"] = null }));

        Assert.Equal(3, payload.GetProperty("taskCount").GetInt32());
    }

    [Fact]
    public void Build_NeverContainsPlaintextSecrets()
    {
        var context = Context();

        var json = McpBasisBuilder.Build(context, "propose_move_task", "Chuyển sang Done.");

        // tokenPrefix là thứ DUY NHẤT về token được phép nằm trong basis.
        Assert.DoesNotContain("tokensecret", json, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain(context.TokenId!.Value.ToString("N") + "secret", json, StringComparison.Ordinal);
    }

    // ---- ValidateRationale ---------------------------------------------------

    [Fact]
    public void ValidateRationale_TrimsAndAcceptsTheBoundary()
    {
        Assert.Equal("lý do", McpBasisBuilder.ValidateRationale("  lý do  "));
        Assert.Equal(500, McpBasisBuilder.ValidateRationale(new string('x', 500)).Length);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("")]
    [InlineData("   ")]
    public void ValidateRationale_RejectsMissingRationale(string? rationale)
    {
        var error = Assert.Throws<McpException>(() => McpBasisBuilder.ValidateRationale(rationale));
        Assert.Contains("rationale", error.Message, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void ValidateRationale_RejectsAnOversizedRationale()
    {
        var error = Assert.Throws<McpException>(
            () => McpBasisBuilder.ValidateRationale(new string('x', 501)));

        Assert.Contains("500", error.Message, StringComparison.Ordinal);
    }

    // ---- IsMcpSourced --------------------------------------------------------

    [Theory]
    [InlineData("{\"source\":\"mcp\"}", true)]
    [InlineData("{\"source\":\"MCP\",\"tokenName\":\"x\"}", true)]
    [InlineData("{\"other\":1,\"Source\":\"mcp\"}", true)]
    [InlineData("{\"source\":\"observer\"}", false)]
    [InlineData("{\"other\":1}", false)]
    [InlineData("{}", false)]
    [InlineData("[]", false)]
    [InlineData("not json", false)]
    [InlineData(null, false)]
    public void IsMcpSourced_OnlyAcceptsAnExplicitMcpSource(string? basis, bool expected)
        => Assert.Equal(expected, McpBasisBuilder.IsMcpSourced(basis));

    // ---- BuildResponse extraction -------------------------------------------

    private static AiActionLog Log(string? basis) => new()
    {
        Action = "UpdateTaskFields",
        EntityType = "Task",
        EntityId = Guid.NewGuid(),
        Basis = basis ?? "{}",
        Status = AiActionStatus.Pending,
        RequestedByUserId = Guid.NewGuid(),
    };

    [Fact]
    public void BuildResponse_PrefersTheTokenNameAsTheSourceLabel()
    {
        var response = AiActionService.BuildResponse(
            Log("{\"source\":\"mcp\",\"tokenName\":\"Cursor — Dev Backend\",\"clientName\":\"Cursor/1.0\"}"),
            "Quản lý");

        Assert.Equal("mcp", response.Source);
        Assert.Equal("Cursor — Dev Backend", response.SourceLabel);
    }

    [Fact]
    public void BuildResponse_FallsBackToTheClientName_ThenToAGenericLabel()
    {
        var withClient = AiActionService.BuildResponse(
            Log("{\"source\":\"mcp\",\"clientName\":\"MCPInspector/0.1\"}"), null);
        Assert.Equal("MCPInspector/0.1", withClient.SourceLabel);

        var bare = AiActionService.BuildResponse(Log("{\"source\":\"mcp\"}"), null);
        Assert.Equal("MCP Client", bare.SourceLabel);
    }

    [Theory]
    [InlineData("{}")]
    [InlineData("{\"source\":\"observer\"}")]
    [InlineData("not json")]
    [InlineData(null)]
    public void BuildResponse_ReturnsNoSourceForAnythingThatIsNotAnMcpProposal(string? basis)
    {
        var response = AiActionService.BuildResponse(Log(basis), null);

        Assert.Null(response.Source);
        Assert.Null(response.SourceLabel);
    }

    [Fact]
    public void BuildResponse_KeepsTheOriginalFourteenFieldsIntact()
    {
        var log = Log("{\"source\":\"mcp\"}");

        var response = AiActionService.BuildResponse(log, "Quản lý", "Quản trị");

        Assert.Equal(log.Id, response.Id);
        Assert.Equal(log.Action, response.Action);
        Assert.Equal(log.EntityType, response.EntityType);
        Assert.Equal(log.EntityId, response.EntityId);
        Assert.Equal("Pending", response.Status);
        Assert.Equal(log.RequestedByUserId, response.RequestedByUserId);
        Assert.Equal("Quản lý", response.RequestedByName);
        Assert.Equal("Quản trị", response.DecidedByName);
        Assert.Equal(log.CreatedAt, response.CreatedAt);
        Assert.Equal(log.UpdatedAt, response.UpdatedAt);
        Assert.Equal(0, response.TaskCount);
    }

    // ---- MergeBasis ----------------------------------------------------------

    [Fact]
    public void MergeBasis_KeepsLegacyKeysAndLetsMcpMetadataWin()
    {
        var merged = Parse(AiActionService.MergeBasis(
            "{\"descriptionLength\":42,\"descriptionExcerpt\":\"mô tả\",\"taskCount\":2}",
            "{\"source\":\"mcp\",\"taskCount\":3,\"toolName\":\"propose_create_subtasks\"}"));

        Assert.Equal(42, merged.GetProperty("descriptionLength").GetInt32());
        Assert.Equal("mô tả", merged.GetProperty("descriptionExcerpt").GetString());
        Assert.Equal(3, merged.GetProperty("taskCount").GetInt32());
        Assert.Equal("mcp", merged.GetProperty("source").GetString());
        Assert.Equal("propose_create_subtasks", merged.GetProperty("toolName").GetString());
    }

    [Fact]
    public void MergeBasis_WithNoOverride_ReturnsTheLegacyBasisByteForByte()
    {
        const string legacy = "{\"taskCount\":2}";

        Assert.Equal(legacy, AiActionService.MergeBasis(legacy, null));
        Assert.Equal(legacy, AiActionService.MergeBasis(legacy, "   "));
    }

    [Fact]
    public void MergeBasis_RejectsANonObjectOverride()
    {
        Assert.Throws<BadRequestException>(
            () => AiActionService.MergeBasis("{\"taskCount\":2}", "[]"));
    }
}
