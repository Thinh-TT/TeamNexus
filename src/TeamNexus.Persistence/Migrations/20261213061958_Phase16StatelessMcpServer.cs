using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TeamNexus.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Phase16StatelessMcpServer : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "workspace_mcp_tokens",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    workspace_id = table.Column<Guid>(type: "uuid", nullable: false),
                    created_by_user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    token_prefix = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    token_hash = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    allowed_scopes = table.Column<string>(type: "jsonb", nullable: false),
                    expires_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    last_used_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    revoked_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: true),
                    revoked_by_user_id = table.Column<Guid>(type: "uuid", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_workspace_mcp_tokens", x => x.id);
                    table.CheckConstraint("ck_workspace_mcp_tokens_scopes_array", "jsonb_typeof(\"allowed_scopes\") = 'array'");
                    table.ForeignKey(
                        name: "fk_workspace_mcp_tokens_users_created_by_user_id",
                        column: x => x.created_by_user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_workspace_mcp_tokens_users_revoked_by_user_id",
                        column: x => x.revoked_by_user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_workspace_mcp_tokens_workspaces_workspace_id",
                        column: x => x.workspace_id,
                        principalTable: "workspaces",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "mcp_audit_logs",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    workspace_id = table.Column<Guid>(type: "uuid", nullable: false),
                    token_id = table.Column<Guid>(type: "uuid", nullable: true),
                    token_name_snapshot = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: false),
                    actor_user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    rpc_method = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: false),
                    target_name = table.Column<string>(type: "character varying(128)", maxLength: 128, nullable: true),
                    client_name = table.Column<string>(type: "character varying(100)", maxLength: 100, nullable: true),
                    status = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    error_code = table.Column<string>(type: "character varying(64)", maxLength: 64, nullable: true),
                    latency_ms = table.Column<int>(type: "integer", nullable: false),
                    ai_action_log_id = table.Column<Guid>(type: "uuid", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_mcp_audit_logs", x => x.id);
                    table.CheckConstraint("ck_mcp_audit_logs_latency", "\"latency_ms\" >= 0");
                    table.CheckConstraint("ck_mcp_audit_logs_status", "\"status\" IN ('Succeeded', 'Denied', 'InvalidRequest', 'RateLimited', 'Failed')");
                    table.ForeignKey(
                        name: "fk_mcp_audit_logs_ai_action_logs_ai_action_log_id",
                        column: x => x.ai_action_log_id,
                        principalTable: "ai_action_logs",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_mcp_audit_logs_users_actor_user_id",
                        column: x => x.actor_user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_mcp_audit_logs_workspace_mcp_tokens_token_id",
                        column: x => x.token_id,
                        principalTable: "workspace_mcp_tokens",
                        principalColumn: "id",
                        onDelete: ReferentialAction.SetNull);
                    table.ForeignKey(
                        name: "fk_mcp_audit_logs_workspaces_workspace_id",
                        column: x => x.workspace_id,
                        principalTable: "workspaces",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "ix_mcp_audit_logs_actor_user_id",
                table: "mcp_audit_logs",
                column: "actor_user_id");

            migrationBuilder.CreateIndex(
                name: "ix_mcp_audit_logs_ai_action_log_id",
                table: "mcp_audit_logs",
                column: "ai_action_log_id");

            migrationBuilder.CreateIndex(
                name: "ix_mcp_audit_logs_created_at",
                table: "mcp_audit_logs",
                column: "created_at");

            migrationBuilder.CreateIndex(
                name: "ix_mcp_audit_logs_token_id",
                table: "mcp_audit_logs",
                column: "token_id");

            migrationBuilder.CreateIndex(
                name: "ix_mcp_audit_logs_workspace_keyset",
                table: "mcp_audit_logs",
                columns: new[] { "workspace_id", "created_at", "id" },
                descending: new[] { false, true, true });

            migrationBuilder.CreateIndex(
                name: "ix_workspace_mcp_tokens_created_by_user_id",
                table: "workspace_mcp_tokens",
                column: "created_by_user_id");

            migrationBuilder.CreateIndex(
                name: "ix_workspace_mcp_tokens_revoked_by_user_id",
                table: "workspace_mcp_tokens",
                column: "revoked_by_user_id");

            migrationBuilder.CreateIndex(
                name: "ix_workspace_mcp_tokens_workspace_created",
                table: "workspace_mcp_tokens",
                columns: new[] { "workspace_id", "created_at" },
                descending: new[] { false, true });

            migrationBuilder.CreateIndex(
                name: "uq_workspace_mcp_tokens_hash",
                table: "workspace_mcp_tokens",
                column: "token_hash",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "mcp_audit_logs");

            migrationBuilder.DropTable(
                name: "workspace_mcp_tokens");
        }
    }
}
