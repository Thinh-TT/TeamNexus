using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Routing;
using Microsoft.Extensions.Logging;
using TeamNexus.Modules.Ai.DTOs;
using TeamNexus.Modules.Ai.Services;
using TeamNexus.Modules.Ai.Services.AgentChat;
using TeamNexus.Modules.Board.Endpoints;
using TeamNexus.Shared.Endpoints;

namespace TeamNexus.Modules.Ai.Endpoints;

/// <summary>
/// Multi-scope Rovo-style AI Agent Chat endpoints (Phase 17) under <c>/api/agent-chat</c>.
/// Supports Global, Workspace, and Board contexts with private multi-turn conversations,
/// real-time tool-calling SSE streaming, and inline Accountability approvals.
/// </summary>
public static class UnifiedAgentChatEndpoints
{
    public static IEndpointRouteBuilder MapUnifiedAgentChatEndpoints(this IEndpointRouteBuilder endpoints)
    {
        var group = endpoints.MapGroup("/api/agent-chat")
            .WithTags("UnifiedAgentChat")
            .AddEndpointFilter<DomainExceptionFilter>();

        group.MapGet("/bootstrap", BootstrapAsync).RequireAuthorization();

        group.MapGet("/conversations", ListConversationsAsync).RequireAuthorization();

        group.MapPost("/conversations", CreateConversationAsync)
            .RequireAuthorization()
            .AddEndpointFilter<AntiforgeryValidationEndpointFilter>();

        group.MapGet("/conversations/{conversationId:guid}/turns", GetTurnsAsync).RequireAuthorization();

        group.MapPatch("/conversations/{conversationId:guid}", RenameConversationAsync)
            .RequireAuthorization()
            .AddEndpointFilter<AntiforgeryValidationEndpointFilter>();

        group.MapDelete("/conversations/{conversationId:guid}", DeleteConversationAsync)
            .RequireAuthorization()
            .AddEndpointFilter<AntiforgeryValidationEndpointFilter>();

        group.MapPost("/stream", StreamAsync)
            .RequireAuthorization()
            .AddEndpointFilter<AntiforgeryValidationEndpointFilter>();

        group.MapPost("/save-comment", SaveCommentAsync)
            .RequireAuthorization()
            .AddEndpointFilter<AntiforgeryValidationEndpointFilter>();

        return endpoints;
    }

    private static async Task<IResult> BootstrapAsync(
        [FromQuery] string scopeType,
        [FromQuery] Guid? workspaceId,
        [FromQuery] Guid? boardId,
        [FromQuery] int? attachedTaskCount,
        HttpContext http,
        IUnifiedAgentChatService chat,
        CancellationToken ct)
    {
        var result = await chat.GetBootstrapAsync(
            scopeType,
            workspaceId,
            boardId,
            attachedTaskCount ?? 0,
            http.RequireUserId(),
            ct);
        return Results.Ok(result);
    }

    private static async Task<IResult> ListConversationsAsync(
        [FromQuery] string? scopeType,
        [FromQuery] Guid? workspaceId,
        [FromQuery] Guid? boardId,
        [FromQuery] int? take,
        HttpContext http,
        IUnifiedAgentChatService chat,
        CancellationToken ct)
    {
        var result = await chat.ListConversationsAsync(
            scopeType,
            workspaceId,
            boardId,
            take ?? 0,
            http.RequireUserId(),
            ct);
        return Results.Ok(result);
    }

    private static async Task<IResult> CreateConversationAsync(
        CreateConversationRequest request,
        HttpContext http,
        IUnifiedAgentChatService chat,
        CancellationToken ct)
    {
        var created = await chat.CreateConversationAsync(request, http.RequireUserId(), ct);
        return Results.Created($"/api/agent-chat/conversations/{created.Id}", created);
    }

    private static async Task<IResult> GetTurnsAsync(
        Guid conversationId,
        [FromQuery] int? take,
        HttpContext http,
        IUnifiedAgentChatService chat,
        CancellationToken ct)
    {
        var turns = await chat.GetTurnsAsync(conversationId, take ?? 0, http.RequireUserId(), ct);
        return Results.Ok(turns);
    }

    private static async Task<IResult> RenameConversationAsync(
        Guid conversationId,
        RenameConversationRequest request,
        HttpContext http,
        IUnifiedAgentChatService chat,
        CancellationToken ct)
    {
        var updated = await chat.RenameConversationAsync(
            conversationId, request.Title, http.RequireUserId(), ct);
        return Results.Ok(updated);
    }

    private static async Task<IResult> DeleteConversationAsync(
        Guid conversationId,
        HttpContext http,
        IUnifiedAgentChatService chat,
        CancellationToken ct)
    {
        await chat.DeleteConversationAsync(conversationId, http.RequireUserId(), ct);
        return Results.NoContent();
    }

    private static async Task<IResult> StreamAsync(
        UnifiedChatStreamRequest request,
        HttpContext http,
        IUnifiedAgentChatService chat,
        ILoggerFactory loggerFactory,
        CancellationToken ct)
    {
        var prepared = await chat.PrepareStreamAsync(request, http.RequireUserId(), ct);

        return new SseStreamResult(
            chat.StreamPreparedAsync(prepared, http.RequestAborted),
            loggerFactory.CreateLogger(typeof(UnifiedAgentChatEndpoints)));
    }

    private static async Task<IResult> SaveCommentAsync(
        UnifiedSaveCommentRequest request,
        HttpContext http,
        IUnifiedAgentChatService chat,
        CancellationToken ct)
    {
        var log = await chat.SaveCommentAsync(request, http.RequireUserId(), ct);
        return Results.Created($"/api/ai-actions/{log.Id}", log);
    }
}
