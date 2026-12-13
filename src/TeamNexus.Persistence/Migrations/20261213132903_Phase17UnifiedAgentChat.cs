using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace TeamNexus.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class Phase17UnifiedAgentChat : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "agent_chat_conversations",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<Guid>(type: "uuid", nullable: false),
                    scope_type = table.Column<string>(type: "character varying(24)", maxLength: 24, nullable: false),
                    workspace_id = table.Column<Guid>(type: "uuid", nullable: true),
                    board_id = table.Column<Guid>(type: "uuid", nullable: true),
                    title = table.Column<string>(type: "character varying(200)", maxLength: 200, nullable: false),
                    persona_key = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: false),
                    last_message_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_agent_chat_conversations", x => x.id);
                    table.CheckConstraint("ck_agent_chat_conversations_scope", "(\"scope_type\" = 'Global' AND \"workspace_id\" IS NULL AND \"board_id\" IS NULL) OR (\"scope_type\" = 'Workspace' AND \"workspace_id\" IS NOT NULL AND \"board_id\" IS NULL) OR (\"scope_type\" = 'Board' AND \"workspace_id\" IS NOT NULL AND \"board_id\" IS NOT NULL)");
                    table.CheckConstraint("ck_agent_chat_conversations_scope_type", "\"scope_type\" IN ('Global', 'Workspace', 'Board')");
                    table.ForeignKey(
                        name: "fk_agent_chat_conversations_asp_net_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_agent_chat_conversations_boards_board_id",
                        column: x => x.board_id,
                        principalTable: "boards",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "fk_agent_chat_conversations_workspaces_workspace_id",
                        column: x => x.workspace_id,
                        principalTable: "workspaces",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "agent_chat_turns",
                columns: table => new
                {
                    id = table.Column<Guid>(type: "uuid", nullable: false),
                    conversation_id = table.Column<Guid>(type: "uuid", nullable: false),
                    user_id = table.Column<Guid>(type: "uuid", nullable: true),
                    role = table.Column<string>(type: "character varying(16)", maxLength: 16, nullable: false),
                    content = table.Column<string>(type: "text", nullable: false),
                    persona_key = table.Column<string>(type: "character varying(32)", maxLength: 32, nullable: true),
                    attachments = table.Column<string>(type: "jsonb", nullable: true),
                    tool_trace = table.Column<string>(type: "jsonb", nullable: true),
                    action_cards = table.Column<string>(type: "jsonb", nullable: true),
                    prompt_tokens = table.Column<int>(type: "integer", nullable: true),
                    completion_tokens = table.Column<int>(type: "integer", nullable: true),
                    created_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false),
                    updated_at = table.Column<DateTimeOffset>(type: "timestamp with time zone", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("pk_agent_chat_turns", x => x.id);
                    table.CheckConstraint("ck_agent_chat_turns_role", "\"role\" IN ('User', 'Assistant')");
                    table.ForeignKey(
                        name: "fk_agent_chat_turns_agent_chat_conversations_conversation_id",
                        column: x => x.conversation_id,
                        principalTable: "agent_chat_conversations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Cascade);
                    table.ForeignKey(
                        name: "fk_agent_chat_turns_asp_net_users_user_id",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "ix_agent_chat_conversations_board_id",
                table: "agent_chat_conversations",
                column: "board_id");

            migrationBuilder.CreateIndex(
                name: "ix_agent_chat_conversations_user_recent",
                table: "agent_chat_conversations",
                columns: new[] { "user_id", "last_message_at", "id" },
                descending: new[] { false, true, true });

            migrationBuilder.CreateIndex(
                name: "ix_agent_chat_conversations_user_scope",
                table: "agent_chat_conversations",
                columns: new[] { "user_id", "scope_type", "workspace_id", "board_id", "last_message_at" },
                descending: new[] { false, false, false, false, true });

            migrationBuilder.CreateIndex(
                name: "ix_agent_chat_conversations_workspace_id",
                table: "agent_chat_conversations",
                column: "workspace_id");

            migrationBuilder.CreateIndex(
                name: "ix_agent_chat_turns_conversation_created",
                table: "agent_chat_turns",
                columns: new[] { "conversation_id", "created_at", "id" },
                descending: new[] { false, true, true });

            migrationBuilder.CreateIndex(
                name: "ix_agent_chat_turns_created",
                table: "agent_chat_turns",
                column: "created_at");

            migrationBuilder.CreateIndex(
                name: "ix_agent_chat_turns_user_id",
                table: "agent_chat_turns",
                column: "user_id");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "agent_chat_turns");

            migrationBuilder.DropTable(
                name: "agent_chat_conversations");
        }
    }
}
