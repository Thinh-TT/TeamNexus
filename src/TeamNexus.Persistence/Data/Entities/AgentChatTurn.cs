namespace TeamNexus.Persistence.Data.Entities;

/// <summary>
/// One turn (User or Assistant) inside an <see cref="AgentChatConversation"/> (Phase 17).
/// Assistant turns persist their <c>ToolTrace</c> and <c>ActionCards</c> metadata as <c>jsonb</c>
/// so reloading a conversation preserves tool diagnostics and live Accountability status.
/// </summary>
public class AgentChatTurn : IAuditableEntity
{
    public Guid Id { get; set; } = Guid.NewGuid();

    public Guid ConversationId { get; set; }

    public Guid? UserId { get; set; }

    public AgentChatRole Role { get; set; }

    public string Content { get; set; } = string.Empty;

    public string? PersonaKey { get; set; }

    /// <summary><c>jsonb</c> array of attached task summaries: <c>[{ "taskId", "title" }]</c>.</summary>
    public string? Attachments { get; set; }

    /// <summary><c>jsonb</c> array of tool execution steps recorded during this turn.</summary>
    public string? ToolTrace { get; set; }

    /// <summary><c>jsonb</c> array of inline Accountability action cards created during this turn.</summary>
    public string? ActionCards { get; set; }

    public int? PromptTokens { get; set; }

    public int? CompletionTokens { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset UpdatedAt { get; set; }
}
