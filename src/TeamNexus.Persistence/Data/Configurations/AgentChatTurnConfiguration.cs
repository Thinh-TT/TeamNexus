using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Persistence.Data.Configurations;

/// <summary>
/// EF mapping for <see cref="AgentChatTurn"/> (Phase 17): snake_case, text+CHECK role,
/// jsonb attachments/tool_trace/action_cards, cascade delete when conversation is deleted.
/// </summary>
public sealed class AgentChatTurnConfiguration : IEntityTypeConfiguration<AgentChatTurn>
{
    public void Configure(EntityTypeBuilder<AgentChatTurn> builder)
    {
        builder.ToTable("agent_chat_turns", table => table
            .HasCheckConstraint(
                "ck_agent_chat_turns_role",
                "\"role\" IN ('User', 'Assistant')"));

        builder.HasKey(x => x.Id);

        builder.Property(x => x.Role)
            .HasConversion<string>()
            .HasMaxLength(16)
            .IsRequired();

        builder.Property(x => x.Content)
            .IsRequired();

        builder.Property(x => x.PersonaKey)
            .HasMaxLength(32);

        builder.Property(x => x.Attachments)
            .HasColumnType("jsonb");

        builder.Property(x => x.ToolTrace)
            .HasColumnType("jsonb");

        builder.Property(x => x.ActionCards)
            .HasColumnType("jsonb");

        builder.HasOne<AgentChatConversation>()
            .WithMany()
            .HasForeignKey(x => x.ConversationId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.ConversationId, x.CreatedAt, x.Id })
            .IsDescending(false, true, true)
            .HasDatabaseName("ix_agent_chat_turns_conversation_created");

        builder.HasIndex(x => x.CreatedAt)
            .HasDatabaseName("ix_agent_chat_turns_created");
    }
}
