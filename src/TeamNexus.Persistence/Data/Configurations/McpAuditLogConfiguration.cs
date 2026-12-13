using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using TeamNexus.Persistence.Data.Entities;

namespace TeamNexus.Persistence.Data.Configurations;

/// <summary>
/// EF mapping cho nhật ký lượt gọi MCP (Giai đoạn 16.1 §5.2): snake_case, text+CHECK status, CHECK
/// <c>latency_ms &gt;= 0</c>, index keyset cho trang Nhật ký MCP và index <c>created_at</c> cho tiến trình
/// dọn dẹp 90 ngày.
/// </summary>
public sealed class McpAuditLogConfiguration : IEntityTypeConfiguration<McpAuditLog>
{
    public void Configure(EntityTypeBuilder<McpAuditLog> builder)
    {
        builder.ToTable("mcp_audit_logs", table =>
        {
            table.HasCheckConstraint(
                "ck_mcp_audit_logs_status",
                "\"status\" IN ('Succeeded', 'Denied', 'InvalidRequest', 'RateLimited', 'Failed')");

            // Latency là số đo, không phải giá trị nghiệp vụ: một số âm nghĩa là lỗi đo, và im lặng
            // chấp nhận nó sẽ làm hỏng mọi thống kê độ trễ về sau.
            table.HasCheckConstraint(
                "ck_mcp_audit_logs_latency",
                "\"latency_ms\" >= 0");
        });

        builder.HasKey(x => x.Id);

        builder.Property(x => x.TokenNameSnapshot)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(x => x.RpcMethod)
            .HasMaxLength(64)
            .IsRequired();

        builder.Property(x => x.TargetName)
            .HasMaxLength(128);

        builder.Property(x => x.ClientName)
            .HasMaxLength(100);

        builder.Property(x => x.Status)
            .HasConversion<string>()
            .HasMaxLength(24);

        builder.Property(x => x.ErrorCode)
            .HasMaxLength(64);

        // Trang Nhật ký MCP dùng phân trang keyset (created_at DESC, id DESC) — cùng định dạng cursor
        // "{createdAt:O}|{id:D}" như WorkspaceActivityService.
        builder.HasIndex(x => new { x.WorkspaceId, x.CreatedAt, x.Id })
            .IsDescending(false, true, true)
            .HasDatabaseName("ix_mcp_audit_logs_workspace_keyset");

        // Tối ưu xóa theo lô của McpAuditRetentionRunner.
        builder.HasIndex(x => x.CreatedAt)
            .HasDatabaseName("ix_mcp_audit_logs_created_at");

        builder.HasOne<Workspace>()
            .WithMany()
            .HasForeignKey(x => x.WorkspaceId)
            .OnDelete(DeleteBehavior.Cascade);

        // Token bị xóa khỏi danh sách nhưng nhật ký phải còn: giữ tên qua token_name_snapshot.
        builder.HasOne<WorkspaceMcpToken>()
            .WithMany()
            .HasForeignKey(x => x.TokenId)
            .OnDelete(DeleteBehavior.SetNull);

        builder.HasOne<ApplicationUser>()
            .WithMany()
            .HasForeignKey(x => x.ActorUserId)
            .OnDelete(DeleteBehavior.Restrict);

        // Liên kết sang Lớp Giải trình: xóa một đề xuất không được phép xóa lịch sử gọi MCP.
        builder.HasOne<AiActionLog>()
            .WithMany()
            .HasForeignKey(x => x.AiActionLogId)
            .OnDelete(DeleteBehavior.SetNull);
    }
}
