namespace TeamNexus.Persistence.Data.Entities;

/// <summary>
/// Context scope of a unified Rovo-style AI Agent Chat conversation (Phase 17).
/// Stored as text + CHECK constraint in PostgreSQL.
/// </summary>
public enum AgentChatScopeType
{
    Global,
    Workspace,
    Board,
}

/// <summary>
/// A private multi-turn AI Agent conversation owned by a single user across one of three scopes:
/// <c>Global</c> (portfolio / cross-workspace), <c>Workspace</c>, or <c>Board</c>.
/// <para>
/// FK-only relationships (no navigation properties to soft-deleted entities) to avoid EF10622
/// warnings on global query filters.
/// </para>
/// </summary>
public class AgentChatConversation : IAuditableEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid UserId { get; set; }

    public AgentChatScopeType ScopeType { get; set; }

    public Guid? WorkspaceId { get; set; }

    public Guid? BoardId { get; set; }

    public string Title { get; set; } = "Cuộc trò chuyện mới";

    public string PersonaKey { get; set; } = "general";

    public DateTimeOffset LastMessageAt { get; set; } = DateTimeOffset.UtcNow;

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
