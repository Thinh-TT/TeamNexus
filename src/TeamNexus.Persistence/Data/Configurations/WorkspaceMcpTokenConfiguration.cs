using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Persistence.Data.Configurations;

/// <summary>
/// EF mapping cho token API của workspace (Giai đoạn 16.1 §5.1): snake_case, jsonb scopes, unique hash,
/// cùng các FK <c>CASCADE</c> / <c>RESTRICT</c> / <c>SET NULL</c> đúng đặc tả.
/// <para>
/// Không khai báo query filter: entity không có navigation bắt buộc tới <c>Workspace</c> (xem remarks của
/// <see cref="WorkspaceMcpToken"/>), nên không có cảnh báo <c>EF10622</c> để xử lý. Việc ẩn token của
/// workspace đã xóa mềm diễn ra ở tầng service qua Live Membership check.
/// </para>
/// </summary>
public sealed class WorkspaceMcpTokenConfiguration : IEntityTypeConfiguration<WorkspaceMcpToken>
{
    /// <summary>Độ dài cột <c>token_hash</c>: SHA-256 hex luôn đúng 64 ký tự.</summary>
    public const int TokenHashLength = 64;

    public void Configure(EntityTypeBuilder<WorkspaceMcpToken> builder)
    {
        builder.ToTable("workspace_mcp_tokens", table => table
            // Một mảng jsonb hỏng sẽ làm luồng xác thực đọc scopes sai (hoặc ném lúc materialize), nên
            // kiểu dữ liệu được kiểm tra ở tầng database thay vì tin mọi writer tương lai.
            .HasCheckConstraint(
                "ck_workspace_mcp_tokens_scopes_array",
                "jsonb_typeof(\"allowed_scopes\") = 'array'"));

        builder.HasKey(x => x.Id);

        builder.Property(x => x.Name)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(x => x.TokenPrefix)
            .HasMaxLength(24)
            .IsRequired();

        builder.Property(x => x.TokenHash)
            .HasMaxLength(TokenHashLength)
            .IsRequired();

        // A jsonb array of canonical scope keys. The provider maps List<string> straight onto jsonb
        // (the WorkspaceMember.Skills precedent), so the service reads a real list instead of parsing
        // a delimited string.
        builder.Property(x => x.AllowedScopes)
            .HasColumnType("jsonb")
            .IsRequired();

        // Tra cứu xác thực trên mỗi request /mcp: một unique index trên hash là toàn bộ chi phí tra cứu.
        builder.HasIndex(x => x.TokenHash)
            .IsUnique()
            .HasDatabaseName("uq_workspace_mcp_tokens_hash");

        // Trang quản trị token: mới nhất trước.
        builder.HasIndex(x => new { x.WorkspaceId, x.CreatedAt })
            .IsDescending(false, true)
            .HasDatabaseName("ix_workspace_mcp_tokens_workspace_created");

        builder.HasOne<Workspace>()
            .WithMany()
            .HasForeignKey(x => x.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.CreatedByUserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.RevokedByUserId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
