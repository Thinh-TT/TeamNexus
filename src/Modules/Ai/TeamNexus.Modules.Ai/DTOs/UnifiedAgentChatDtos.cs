using System.Text.Json;

namespace TeamNexus.Modules.Ai.DTOs;

public sealed record UnifiedPersonaOptionDto(string Key, string DisplayName);

public sealed record StarterPromptDto(
    string Id,
    string Title,
    string Description,
    string Prompt,
    string Category,
    bool RequiresInput,
    string? Placeholder);

public sealed record AgentConversationSummaryResponse(
    Guid Id,
    string ScopeType,
    Guid? WorkspaceId,
    Guid? BoardId,
    string Title,
    string PersonaKey,
    DateTimeOffset LastMessageAt,
    int TurnCount);

public sealed record UnifiedChatBootstrapResponse(
    bool Enabled,
    string Model,
    IReadOnlyList<UnifiedPersonaOptionDto> Personas,
    string DefaultPersona,
    string ScopeType,
    string ScopeLabel,
    Guid? WorkspaceId,
    string? WorkspaceName,
    Guid? BoardId,
    string? BoardName,
    bool CanApproveInScope,
    IReadOnlyList<StarterPromptDto> StarterPrompts,
    IReadOnlyList<AgentConversationSummaryResponse> RecentConversations);

public sealed record AgentToolTraceItemDto(
    string CallId,
    string Name,
    string Label,
    string Status,
    string? Summary,
    long DurationMs,
    string? DecisionSource,
    bool IsError);

public sealed record AgentInlineActionCardDto(
    Guid ActionLogId,
    string Action,
    string Status,
    string EntityType,
    Guid WorkspaceId,
    string? TaskKey,
    string? BoardName,
    string Summary,
    bool CanApprove,
    string? DecidedByName,
    DateTimeOffset? DecidedAt,
    JsonElement? Preview);

public sealed record AgentRunInlineCardDto(
    Guid RunId,
    string TaskKey,
    string PersonaKey,
    string Status,
    int MaxToolCalls,
    int TimeoutSeconds,
    int MaxTokens);

public sealed record AgentTurnResponse(
    Guid Id,
    string Role,
    string Content,
    string? PersonaKey,
    IReadOnlyList<AgentChatAttachmentResponse> Attachments,
    IReadOnlyList<AgentToolTraceItemDto> ToolTrace,
    IReadOnlyList<AgentInlineActionCardDto> ActionCards,
    DateTimeOffset CreatedAt);

public sealed record CreateConversationRequest(
    string ScopeType,
    Guid? WorkspaceId,
    Guid? BoardId,
    string? Title,
    string? PersonaKey);

public sealed record RenameConversationRequest(string Title);

public sealed record UnifiedChatStreamRequest(
    Guid? ConversationId,
    string ScopeType,
    Guid? WorkspaceId,
    Guid? BoardId,
    string? Message,
    string? Persona,
    IReadOnlyList<AgentChatAttachmentRequest>? AttachedTaskIds);

public sealed record UnifiedSaveCommentRequest(Guid TaskId, string? Content);
