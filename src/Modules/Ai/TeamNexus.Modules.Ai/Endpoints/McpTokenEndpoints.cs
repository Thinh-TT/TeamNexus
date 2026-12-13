using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Routing;
using TeamNexus.Modules.Ai.DTOs.Mcp;
using TeamNexus.Modules.Ai.Services.Mcp;
using TeamNexus.Modules.Board.Endpoints;
using TeamNexus.Shared.Endpoints;

namespace TeamNexus.Modules.Ai.Endpoints;

/// <summary>
/// 5 Minimal API quản trị MCP Token và truy vấn Nhật ký MCP (Giai đoạn 16.1 §6.2).
/// <para>
/// Nhánh này là <b>hoàn toàn tách biệt</b> với <c>POST /mcp</c>: ở đây xác thực bằng JWT cookie của SPA,
/// có <c>AntiforgeryValidationEndpointFilter</c> cho mọi verb ghi, và quyền được kiểm tra ở tầng service
/// (<c>IWorkspaceAccess.RequireManagerAsync</c>: người ngoài ⇒ 404, member thường ⇒ 403).
/// </para>
/// </summary>
public static class McpTokenEndpoints
{
    public static IEndpointRouteBuilder MapMcpTokenEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/workspaces/{workspaceId:guid}/integrations/mcp")
            .WithTags("McpIntegrations")
            .AddEndpointFilter<DomainExceptionFilter>()
            .RequireAuthorization();

        group.MapGet("/tokens", ListAsync);

        group.MapPost("/tokens", CreateAsync)
            .AddEndpointFilter<AntiforgeryValidationEndpointFilter>();

        group.MapPost("/tokens/{tokenId:guid}/revoke", RevokeAsync)
            .AddEndpointFilter<AntiforgeryValidationEndpointFilter>();

        group.MapDelete("/tokens/{tokenId:guid}", DeleteAsync)
            .AddEndpointFilter<AntiforgeryValidationEndpointFilter>();

        group.MapGet("/audit-logs", ListAuditLogsAsync);

        return endpoints;
    }

    private static async Task<IResult> ListAsync(
        Guid workspaceId,
        HttpContext http,
        IWorkspaceMcpTokenService service,
        CancellationToken ct)
        => Results.Ok(await service.ListAsync(workspaceId, http.RequireUserId(), ct));

    private static async Task<IResult> CreateAsync(
        Guid workspaceId,
        CreateMcpTokenRequest request,
        HttpContext http,
        IWorkspaceMcpTokenService service,
        CancellationToken ct)
    {
        var created = await service.CreateAsync(workspaceId, request, http.RequireUserId(), ct);

        // 201: plainToken chỉ có trong đúng phản hồi này (đặc tả §3.1).
        return Results.Created(
            $"/api/workspaces/{workspaceId}/integrations/mcp/tokens/{created.Token.Id}",
            created);
    }

    private static async Task<IResult> RevokeAsync(
        Guid workspaceId,
        Guid tokenId,
        HttpContext http,
        IWorkspaceMcpTokenService service,
        CancellationToken ct)
        => Results.Ok(await service.RevokeAsync(workspaceId, tokenId, http.RequireUserId(), ct));

    private static async Task<IResult> DeleteAsync(
        Guid workspaceId,
        Guid tokenId,
        HttpContext http,
        IWorkspaceMcpTokenService service,
        CancellationToken ct)
    {
        await service.DeleteAsync(workspaceId, tokenId, http.RequireUserId(), ct);
        return Results.NoContent();
    }

    private static async Task<IResult> ListAuditLogsAsync(
        Guid workspaceId,
        HttpContext http,
        IWorkspaceMcpTokenService service,
        CancellationToken ct,
        int? take = null,
        string? cursor = null,
        string? status = null,
        Guid? tokenId = null)
        => Results.Ok(await service.ListAuditLogsAsync(
            workspaceId,
            http.RequireUserId(),
            take,
            cursor,
            status,
            tokenId,
            ct));
}
