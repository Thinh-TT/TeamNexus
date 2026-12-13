# Giai đoạn 16 — Stateless MCP Server có Giải trình — Kế hoạch Tổng thể

> **Trạng thái:** 🔄 **ĐANG TRIỂN KHAI (16.1 ✅ · 16.2 ⏳ · 16.3 ⏳ · 16.4 ⏳)** — Thiết kế kỹ thuật & 8 quyết định kiến trúc (`ADR-MCP-01` → `ADR-MCP-08`) đã chốt đầy đủ; Sub-phase `16.1` đã nghiệm thu (Migration #17, `37` bảng vật lý, Backend `1.454` tests PASS).
> **Nguồn thiết kế:** [`project-docs/09-stateless-mcp-server-design.md`](../09-stateless-mcp-server-design.md) + [`project-docs/03-roadmap.md`](../03-roadmap.md) §16.
> **Tiền đề đã hoàn tất:** Giai đoạn `1` → **`15.6`** (`16` EF Core migrations, `35` bảng vật lý, Backend `1.381` tests / `701` Pure, Frontend `803` tests, ONNX v2 INT8 Triage & LightGBM Observer đã kiểm chứng nạp thật trên `.NET 10`).
> **Cấu trúc tài liệu chia task:**
> 1. [`phase-16-0-stateless-mcp-server-master-plan.md`](./phase-16-0-stateless-mcp-server-master-plan.md) *(file này — Tổng quan, 7 Nguyên tắc bất biến, Codebase Audit đầu kỳ & Bản đồ 20 Tasks)*
> 2. [`phase-16-1-schema-token-auth-and-guardrails.md`](./phase-16-1-schema-token-auth-and-guardrails.md) *(Sub-phase 16.1 — Migration #17, `workspace_mcp_tokens`, `mcp_audit_logs`, Bearer Auth + Live Role Check, RateLimiter `128 KB` & Audit Retention)*
> 3. [`phase-16-2-mcp-host-read-rag-triage-resources-prompts.md`](./phase-16-2-mcp-host-read-rag-triage-resources-prompts.md) *(Sub-phase 16.2 — `ModelContextProtocol.AspNetCore` Stateless Host, `McpEntityResolver` `TN-123`, `McpPayloadSanitizer`, 7 Read/RAG/Triage Tools, 5 Resources & 3 Prompts)*
> 4. [`phase-16-3-accountability-propose-tools-and-async-agent-runs.md`](./phase-16-3-accountability-propose-tools-and-async-agent-runs.md) *(Sub-phase 16.3 — Append-Only `Source`/`SourceLabel`, 5 Strict Accountability Propose Tools `Pending → Approve → Undo 100%` & 2 Async ReAct Agent Execution Tools)*
> 5. [`phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md`](./phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md) *(Sub-phase 16.4 — Tab 3 `MCP Server` trên `WorkspaceSettingsPage`, 4-IDE 1-Click JSON Config, Badge `[MCP]` trên `AiActionLogItem`, Vitest/E2E & Đồng bộ Tài liệu Đợt B)*

---

## 0. Nguyên tắc bất biến của Giai đoạn 16 (vi phạm = dừng lại và báo cáo)

1. **Giữ nguyên Modular Monolith 4 Modules (`Auth`, `Board`, `Ai`, `Reporting`) & 100% Minimal APIs.** Không tạo project `.csproj` thứ 5. Toàn bộ hạ tầng MCP (`Options/McpOptions.cs`, `DTOs/Mcp/`, `Services/Mcp/`, `Endpoints/Mcp*Endpoints.cs`) đặt trong `TeamNexus.Modules.Ai`, giao tiếp một chiều `Ai → Board` qua các port hiện hữu (`IBoardService`, `ITaskService`, `ITaskSearchService`, `IWorkspaceAccess`, `IWorkspaceKnowledgeStore`). Tuyệt đối không tạo MVC `*Controller.cs` và không để `Board` tham chiếu `Ai`.
2. **Stateless Streamable HTTP tuyệt đối (`options.Stateless = true`).** Sử dụng gói chính thức `ModelContextProtocol.AspNetCore` trên `.NET 10` tại endpoint `POST /mcp`. Không lưu session state (`Mcp-Session-Id`) trong RAM máy chủ; dùng trực tiếp `HttpContext.RequestServices` per-request cho `TeamNexusDbContext` và các Scoped services.
3. **Tách biệt rạch ròi biên xác thực `/mcp` vs. `/api/*`.**
   - `/mcp` **chỉ** chấp nhận `Authorization: Bearer tnx_mcp_...`, tuyệt đối không fallback sang JWT Cookie của trình duyệt, không gắn CSRF filter, ép giới hạn body cứng `128 KB` (`413`) và `RateLimiter` per-token (`429`).
   - Toàn bộ endpoint quản trị token (`/api/workspaces/{workspaceId:guid}/integrations/mcp/...`) dùng Cookie Auth + `AntiforgeryValidationEndpointFilter` + `IWorkspaceAccess.RequireManagerAsync` (`Non-Member → 404`, `Member → 403`).
4. **Đúng 1 Migration mới duy nhất (`Phase16StatelessMcpServer` — Migration #17).** Chỉ bổ sung đúng 2 bảng mới (`workspace_mcp_tokens` và `mcp_audit_logs`, nâng tổng lên `37` bảng vật lý), không sửa cấu trúc các bảng lõi Kanban/AI hiện hữu. Mọi bảng phụ thuộc `Workspace` phải cấu hình Query Filter tương thích để tránh cảnh báo `EF10622` (Pitfall T6). Sau migration, `dotnet ef migrations has-pending-model-changes` phải sạch 100%.
5. **100% Strict Human-in-the-Loop Accountability (`Zero Direct Write`).** Mọi MCP Tool có tính chất ghi dữ liệu (`propose_*`) chỉ được tạo bản ghi `AiActionLog` ở trạng thái **`Pending`** qua `AiActionService` (gắn `requested_by_user_id = token.CreatedByUserId` + metadata nguồn MCP trong `basis_json`). Không bao giờ expose tool tự `Approve`, tự `Undo`, xóa bảng/thẻ trực tiếp hoặc thay đổi Assignee ngoài ý muốn của người dùng.
6. **Zero Secret Leakage & Zero PII Leakage.**
   - `plainToken` (`tnx_mcp_<prefix8>_<secret43>`) chỉ hiển thị **duy nhất 1 lần** khi tạo; DB chỉ lưu `SHA-256` hex hash (`token_hash`) và `token_prefix`.
   - Mọi phản hồi MCP đi qua `McpPayloadSanitizer`: loại bỏ hoàn toàn `email`, `secret_ciphertext`, `webhook_url`, `token_hash` và ưu tiên mã thân thiện **`TN-123`** thay cho UUID dư thừa.
7. **Append-Only DTO Contract & Offline Fakes.**
   - Mở rộng `AiActionLogResponse` bằng `string? Source = null, string? SourceLabel = null` ở **cuối danh sách tham số** để bảo toàn 100% tương thích ngược với bộ test hiện hữu và ứng dụng di động Flutter (Giai đoạn 17).
   - Toàn bộ test Pure & Integration của Giai đoạn 16 phải chạy tất định ngoại tuyến với `FakeAiProvider`, `FakeJevDecisionProvider`, `FakeEmbeddingProvider` mà không cần gọi API mạng ngoài.

---

## 1. Khảo sát đầu kỳ (Codebase Audit trước khi triển khai Giai đoạn 16)

### 1.1. Số đo Baseline trước khi vào Giai đoạn 16
- **Backend Build:** `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental` → **0 Warning(s), 0 Error(s)**.
- **Backend Tests (`xUnit`):** **1.381 tests** (`701` Pure unit tests gồm `OnnxRealModelSmokeTests` + Integration tests trên `pgvector/pgvector:pg18`; CI floor hiện hành trong `.github/workflows/ci-backend.yml` là `1.346`).
- **Frontend Lint, Typecheck & Tests (`Vitest`):** `oxlint` **0/0**, `npx tsc -b` **exit 0**, **803 tests PASS** (CI floor hiện hành trong `.github/workflows/ci-web.yml` là `799`).
- **EF Core Migrations:** **16 migrations** (`20260909070708_InitialSchema` → `20261112042815_Phase15DataProtectionKeyRing`), **35 bảng vật lý**, `0` pending model changes.

### 1.2. Phát hiện Codebase Audit quan trọng giúp tránh trùng lặp & lỗi ngầm
1. **`AiActionService.cs` đã có sẵn 5 cổng `Request*` khớp 1-1 với 5 `propose_*` tools:**
   - `RequestUpdateTaskFieldsAsync`, `RequestMoveTaskAsync`, `RequestChatCommentAsync`, `RequestCreateKnowledgeDocumentAsync` đều đã nhận `basisJson` tùy chỉnh.
   - Riêng `RequestCreateSubtasksAsync(boardId, ConfirmSmartSetupRequest, userId, ct)` đang tự xây `basisJson` từ `request.Description`. Do đó ở `T16.3.1` cần thêm overload hoặc tham số tùy chọn `string? basisJsonOverride = null` (giữ nguyên hành vi mặc định khi `null`) để ghi nhận trọn vẹn metadata nguồn MCP (`source`, `tokenId`, `tokenName`, `toolName`, `rationale`) mà không phá chữ ký cũ.
2. **`IAgentRunService` (`AgentRunOrchestrator.cs`) đã thiết kế sẵn bất đồng bộ (202 Accepted) + Advisory Lock:**
   - `StartAsync(taskId, userId, previousRunId, ct)` tự kiểm tra quyền `Manager+`, kiểm tra thẻ đã gán AI Agent Persona, lấy PostgreSQL advisory lock trong background scope và trả ngay `AgentRunResponse` trạng thái `Running`.
   - `trigger_agent_run` và `get_agent_run_status` ở `T16.3.3` tái sử dụng trực tiếp `IAgentRunService` — tuyệt đối không viết lại vòng lặp ReAct hay chờ đồng bộ qua HTTP timeout.
3. **`TaskKeyParser.cs` & bảng `task_numbers` từ Giai đoạn 15 sẵn sàng cho `McpEntityResolver`:**
   - Regex `\bTN-(?<num>[1-9]\d{0,8})\b` và bảng `task_numbers(workspace_id, task_number, task_id)` cho phép phân giải `TN-123` về đúng `BoardTask` trong $O(\log n)$ có khóa chặt theo `workspace_id` của token.
4. **Điểm chạm Frontend sạch trên `WorkspaceSettingsPage.tsx` & `AiActionLogItem.tsx`:**
   - `WorkspaceSettingsPage.tsx` đang dùng Ant Design `Tabs` với 2 tab `general` và `integrations` (lazy-load `useWorkspaceIntegrations` theo `activeTab`). Bổ sung **Tab 3 (`key="mcp"`, nhãn `"MCP Server"`)** với hook lazy-load riêng `useWorkspaceMcp` giúp cô lập hoàn toàn state và bảo toàn 100% `WorkspaceIntegrations.test.tsx` + `data-testid="open-settings-modal-btn"`.
   - `AiActionLogItem.tsx` có `ACTION_LABELS` (cần bổ sung `PostComment`, `PostAttachment`, `CreateKnowledgeDocument`) và `describeActionBasis(basis)` (cần bổ sung nhánh `basis.source === 'mcp'` trước fallback `"Không có mô tả đầu vào."`).

---

## 2. Bản đồ Tổng hợp 4 Sub-phases & 20 Tasks

| Sub-phase | File Tài liệu Chi tiết | Mã Tasks | Trọng tâm Kỹ thuật | Cổng Kiểm thử (Gate) |
| :--- | :--- | :---: | :--- | :--- |
| **16.1** | [`phase-16-1-schema-token-auth-and-guardrails.md`](./phase-16-1-schema-token-auth-and-guardrails.md) | `T16.1.1` → `T16.1.5` | Migration #17 (`workspace_mcp_tokens`, `mcp_audit_logs`), `McpTokenFormat` (`SHA-256`), `WorkspaceMcpTokenService`, `McpTokenEndpoints`, `McpBearerAuthMiddleware` (Live Role Check), Body Limit `128 KB`, `RateLimiter` per-token, `McpAuditWriter` & `McpAuditRetentionRunner`. | ✅ **HOÀN THÀNH** — Build `0/0` (`-p:NuGetAudit=false`; chỉ `NU1900` môi trường khi có restore), `has-pending-model-changes` sạch, **1.454 tests PASS** (0 fail, 0 skip; +73 mới) gồm `401/403/413/429/503` + CRUD Token + Audit Retention. |
| **16.2** | [`phase-16-2-mcp-host-read-rag-triage-resources-prompts.md`](./phase-16-2-mcp-host-read-rag-triage-resources-prompts.md) | `T16.2.1` → `T16.2.5` | Cài `ModelContextProtocol.AspNetCore` (`Stateless = true`), `MapMcp("/mcp")`, `McpEntityResolver` (`TN-123`), `McpPayloadSanitizer`, 5 Read/RAG Tools (`pgvector`), 2 Hybrid AI Tools (ONNX/Jev `decisionSource`), 5 Resources & 3 Prompts. | ⏳ Chờ thi hành — Build `0/0`, JSON-RPC `tools/list`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get` & `tools/call` Read/RAG/Triage Integration tests PASS. |
| **16.3** | [`phase-16-3-accountability-propose-tools-and-async-agent-runs.md`](./phase-16-3-accountability-propose-tools-and-async-agent-runs.md) | `T16.3.1` → `T16.3.5` | Append-Only `Source`/`SourceLabel` trên `AiActionLogResponse`, 5 Accountability Propose Tools (`Pending → Approve → Undo 100%`), 2 Async ReAct Agent Execution Tools (`trigger_agent_run`, `get_agent_run_status`), kiểm chứng Applier & E2E tests. | ⏳ Chờ thi hành — Build `0/0`, E2E `Zero Direct Write` + `Approve/Undo 100%` cho cả 5 propose tools + Async ReAct Start/Poll tests PASS. |
| **16.4** | [`phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md`](./phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md) | `T16.4.1` → `T16.4.5` | `mcpApi` & `useWorkspaceMcp`, `McpServerSection` + `McpTokenCreateModal` (Tab 3 `WorkspaceSettingsPage`, 4-IDE 1-click Copy Config, Audit Logs), badge `[MCP]` trên `AiActionLogItem`, Vitest + E2E thực chiến, Đồng bộ Tài liệu Đợt B & Báo cáo nghiệm thu. | ⏳ Chờ thi hành — `oxlint` `0/0`, `tsc -b` `0`, `npm test` & `npm run build` PASS, `dotnet test` toàn bộ PASS, nâng baseline CI & hoàn tất báo cáo nghiệm thu. |

---

## 3. Nhật ký Thi hành Tổng hợp (Điền dần sau từng Sub-phase)

### Sub-phase 16.1 — Nền tảng CSDL, MCP Token, Auth & Guardrails ✅
- **Key Decisions (`K1..K10`):** *(chi tiết đầy đủ ở [`phase-16-1`](./phase-16-1-schema-token-auth-and-guardrails.md) §5)* — không navigation/không query filter cho 2 bảng mới (tránh `EF10622`); Live Membership+Role gộp 1 truy vấn (workspace xóa mềm ⇒ `403`); role gate cấp token (`execute_agent` ⇒ `Manager+`); audit tập trung ở `McpBearerAuthMiddleware` theo `Response.StatusCode` (429 do RateLimiter vẫn được ghi, không ghi trùng); RateLimiter partition theo `token_id` + `OnRejected` bảo đảm `Retry-After`; giới hạn body cưỡng chế bằng đọc có chặn; `last_used_at` throttled fail-soft; retention select-ids → `ExecuteDeleteAsync` theo lô.
- **Intentional Deviations (`L1..L6`):** 2 knob lịch retention ngoài đặc tả §7.1; không join `Workspaces` trong validator; `/mcp` tạm trả `501` (host thật ở 16.2); thêm `McpTestHelpers` test-infra; cập nhật `Phase147KnowledgeTests` `16 → 17`; 3 knob test mới trên `TeamNexusApiFactory`/`DatabaseFixture`.
- **Real Bugs Caught (`BUG1..BUG3`):** (1) `413` không kích hoạt với body chunked (`ContentLength = null`) ⇒ đọc có chặn + buffer + set lại `ContentLength`; (2) `429` thiếu `Retry-After` ⇒ `OnRejected` tường minh với fallback đúng một cửa sổ; (3) `CS0165` trong mã kiểm thử (khởi tạo biến trước lambda).
- **Đo nghiệm thu:** Migration `#17` = `20261213061958_Phase16StatelessMcpServer` (`35 → 37` bảng), `has-pending-model-changes` sạch, Build `0/0`, Full suite **1.454 PASS / 0 Fail / 0 Skip** (Pure `744`, gồm `43` MCP Pure; Integration MCP `30`).
