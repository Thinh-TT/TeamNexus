using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Persistence.Data.Configurations;

/// <summary>
/// EF mapping for <see cref="AgentChatConversation"/> (Phase 17): snake_case, text+CHECK scope,
/// RESTRICT FKs (FK-only, no navigations), and indexes for recent/scoped conversation lookup.
/// </summary>
public sealed class AgentChatConversationConfiguration : IEntityTypeConfiguration<AgentChatConversation>
{
    public void Configure(EntityTypeBuilder<AgentChatConversation> builder)
    {
        builder.ToTable("agent_chat_conversations", table => table
            .HasCheckConstraint(
                "ck_agent_chat_conversations_scope_type",
                "\"scope_type\" IN ('Global', 'Workspace', 'Board')"));

        builder.ToTable("agent_chat_conversations", table => table
            .HasCheckConstraint(
                "ck_agent_chat_conversations_scope",
                "(\"scope_type\" = 'Global' AND \"workspace_id\" IS NULL AND \"board_id\" IS NULL) "
                + "OR (\"scope_type\" = 'Workspace' AND \"workspace_id\" IS NOT NULL AND \"board_id\" IS NULL) "
                + "OR (\"scope_type\" = 'Board' AND \"workspace_id\" IS NOT NULL AND \"board_id\" IS NOT NULL)"));

        builder.HasKey(x => x.Id);

        builder.Property(x => x.ScopeType)
            .HasConversion<string>()
            .HasMaxLength(24)
            .IsRequired();

        builder.Property(x => x.Title)
            .HasMaxLength(200)
            .IsRequired();

        builder.Property(x => x.PersonaKey)
            .HasMaxLength(32)
            .IsRequired();

        builder.Property(x => x.LastMessageAt)
            .IsRequired();

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.UserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<Workspace>()
            .WithMany()
            .HasForeignKey(x => x.WorkspaceId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<Board>()
            .WithMany()
            .HasForeignKey(x => x.BoardId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(x => new { x.UserId, x.LastMessageAt, x.Id })
            .IsDescending(false, true, true)
            .HasDatabaseName("ix_agent_chat_conversations_user_recent");

        builder.HasIndex(x => new { x.UserId, x.ScopeType, x.WorkspaceId, x.BoardId, x.LastMessageAt })
            .IsDescending(false, false, false, false, true)
            .HasDatabaseName("ix_agent_chat_conversations_user_scope");
    }
}
