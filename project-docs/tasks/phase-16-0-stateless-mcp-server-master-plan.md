# Giai đoạn 16 — Stateless MCP Server có Giải trình — Kế hoạch Tổng thể

> **Trạng thái:** 🔄 **ĐANG TRIỂN KHAI (16.1 ✅ · 16.2 ✅ · 16.3 ✅ · 16.4 ⏳)** — `16.1` (Migration #17, auth/guardrails), `16.2` (host Streamable HTTP stateless, 7 tool, 5 resource, 3 prompt) và `16.3` (5 propose tool + 2 async agent tool, `Source`/`SourceLabel`) đã nghiệm thu; Backend `1.571` tests PASS. Chỉ còn `16.4` (UI MCP, badge `[MCP]`, E2E & đồng bộ tài liệu).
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
| **16.2** | [`phase-16-2-mcp-host-read-rag-triage-resources-prompts.md`](./phase-16-2-mcp-host-read-rag-triage-resources-prompts.md) | `T16.2.1` → `T16.2.5` | Cài `ModelContextProtocol.AspNetCore` (`Stateless = true`), `MapMcp("/mcp")`, `McpEntityResolver` (`TN-123`), `McpPayloadSanitizer`, 5 Read/RAG Tools (`pgvector`), 2 Hybrid AI Tools (ONNX/Jev `decisionSource`), 5 Resources & 3 Prompts. | ✅ **HOÀN THÀNH** — `ModelContextProtocol.AspNetCore` 2.4.1, JSON-RPC `tools/list` (7), `resources/list` (4) + templates (1), `prompts/list` (3), `tools/call` read/RAG/triage PASS, cross-tenant isolation PASS, **1.522 tests** (0 fail, 0 skip; +68 mới). |
| **16.3** | [`phase-16-3-accountability-propose-tools-and-async-agent-runs.md`](./phase-16-3-accountability-propose-tools-and-async-agent-runs.md) | `T16.3.1` → `T16.3.5` | Append-Only `Source`/`SourceLabel` trên `AiActionLogResponse`, 5 Accountability Propose Tools (`Pending → Approve → Undo 100%`), 2 Async ReAct Agent Execution Tools (`trigger_agent_run`, `get_agent_run_status`), kiểm chứng Applier & E2E tests. | ✅ **HOÀN THÀNH** — `tools/list` **14**, 5 luồng `Zero Direct Write → Approve → Undo` E2E PASS, `trigger_agent_run` trả ngay `Running` + poll tới trạng thái dừng, cross-tenant/quota PASS; **1.571 tests** (0 fail, 0 skip; +49 mới), không migration mới. |
| **16.4** | [`phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md`](./phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md) | `T16.4.1` → `T16.4.5` | `mcpApi` & `useWorkspaceMcp`, `McpServerSection` + `McpTokenCreateModal` (Tab 3 `WorkspaceSettingsPage`, 4-IDE 1-click Copy Config, Audit Logs), badge `[MCP]` trên `AiActionLogItem`, Vitest + E2E thực chiến, Đồng bộ Tài liệu Đợt B & Báo cáo nghiệm thu. | ⏳ Chờ thi hành — `oxlint` `0/0`, `tsc -b` `0`, `npm test` & `npm run build` PASS, `dotnet test` toàn bộ PASS, nâng baseline CI & hoàn tất báo cáo nghiệm thu. |

---

## 3. Nhật ký Thi hành Tổng hợp (Điền dần sau từng Sub-phase)

### Sub-phase 16.1 — Nền tảng CSDL, MCP Token, Auth & Guardrails ✅
- **Key Decisions (`K1..K10`):** *(chi tiết đầy đủ ở [`phase-16-1`](./phase-16-1-schema-token-auth-and-guardrails.md) §5)* — không navigation/không query filter cho 2 bảng mới (tránh `EF10622`); Live Membership+Role gộp 1 truy vấn (workspace xóa mềm ⇒ `403`); role gate cấp token (`execute_agent` ⇒ `Manager+`); audit tập trung ở `McpBearerAuthMiddleware` theo `Response.StatusCode` (429 do RateLimiter vẫn được ghi, không ghi trùng); RateLimiter partition theo `token_id` + `OnRejected` bảo đảm `Retry-After`; giới hạn body cưỡng chế bằng đọc có chặn; `last_used_at` throttled fail-soft; retention select-ids → `ExecuteDeleteAsync` theo lô.
- **Intentional Deviations (`L1..L6`):** 2 knob lịch retention ngoài đặc tả §7.1; không join `Workspaces` trong validator; `/mcp` tạm trả `501` (host thật ở 16.2); thêm `McpTestHelpers` test-infra; cập nhật `Phase147KnowledgeTests` `16 → 17`; 3 knob test mới trên `TeamNexusApiFactory`/`DatabaseFixture`.
- **Real Bugs Caught (`BUG1..BUG3`):** (1) `413` không kích hoạt với body chunked (`ContentLength = null`) ⇒ đọc có chặn + buffer + set lại `ContentLength`; (2) `429` thiếu `Retry-After` ⇒ `OnRejected` tường minh với fallback đúng một cửa sổ; (3) `CS0165` trong mã kiểm thử (khởi tạo biến trước lambda).
- **Đo nghiệm thu:** Migration `#17` = `20261213061958_Phase16StatelessMcpServer` (`35 → 37` bảng), `has-pending-model-changes` sạch, Build `0/0`, Full suite **1.454 PASS / 0 Fail / 0 Skip** (Pure `744`, gồm `43` MCP Pure; Integration MCP `30`).

### Sub-phase 16.2 — Stateless MCP Host, Read/RAG/Triage Tools, Resources & Prompts ✅
- **Key Decisions (`K`):** *(chi tiết ở [`phase-16-2`](./phase-16-2-mcp-host-read-rag-triage-resources-prompts.md) §5)* — ghim SDK `2.4.1`; tool/resource/prompt `static` + DI qua method parameter (tránh lỗi constructor-DI #234); tool trả `string` JSON tự serialize (`McpJson`) để wire ổn định + không lộ field ngoài DTO; audit JSON-RPC tập trung qua `Filters.Message.IncomingFilters`; `OutcomeStatus` cho lỗi tool (HTTP 200 + `IsError`) ⇒ audit ghi đúng `Denied/InvalidRequest/Failed`; `McpToolRunner` map lỗi miền → `McpException` sạch (không stack/secret); `McpWorkspaceReader` dùng chung cho tool + resource; resolver `TN-123` qua `tasks.task_number` khóa theo workspace.
- **Intentional Deviations (`L1..L8`):** không dùng `structuredContent`; `McpProtocolEndpoints` kế thừa từ 16.1 (chỉ thay handler, không sửa `Program.cs`); +4 file hạ tầng dùng chung; test infra hỗ trợ JSON-RPC/SSE; 7 assertion 16.1 chuyển `501 → 200`; resource `ai-actions/pending` bao gồm cả đề xuất scope `Task`; `tools/list` assert 7 (16.3 → 14); quy trình restore đầy đủ trước build.
- **Real Bugs Caught (`BUG1..BUG4`):** (1) resource `ai-actions/pending` bỏ sót đề xuất scope `Task` (đã thêm nhánh `EXISTS`); (2) 3 kỳ vọng test sai (workspace-scoped boards + audit `SingleAsync` trùng dòng `initialize`); (3) toàn bộ Integration suite SKIP do `deps.json` cũ sau khi thêm package (`dotnet restore` đầy đủ khắc phục); (4) `NU1902/NU1903` của 2 gói có sẵn từ trước khi restore có mạng (ngoài phạm vi, khuyến nghị nâng patch riêng).
- **Đo nghiệm thu:** `POST /mcp` Streamable HTTP **stateless** (không `Mcp-Session-Id`), **7 tool / 5 resource / 3 prompt**, audit `rpc_method`+`target_name` đủ mọi lượt gọi; Build `0/0`, `has-pending-model-changes` sạch (không migration mới), Full suite **1.522 PASS / 0 Fail / 0 Skip** (Pure `795`, gồm `94` MCP Pure; Integration MCP `47`).

### Sub-phase 16.3 — Accountability Propose Tools & Async ReAct Agent Execution ✅
- **Key Decisions (`K`):** *(chi tiết ở [`phase-16-3`](./phase-16-3-accountability-propose-tools-and-async-agent-runs.md) §5)* — (1) append 2 trường cuối `Source`/`SourceLabel` + trích nguồn phòng thủ tại `BuildResponse`; (2) `McpBasisBuilder` + tham số `basisJsonOverride` merge lên legacy basis; (3) snapshot đúng schema từng applier; (4) trần 25 đề xuất MCP + quota 10 lượt Agent/giờ (đếm trên `mcp_audit_logs`); (5) pre-check Persona trước `StartAsync`, không tự đổi Assignee; (6) `get_agent_run_status` chỉ `execute_agent`; (7) `dueDate` ISO-8601 → UTC; (8) `ctx.LinkedAiActionLogId` nối audit 1-1.
- **Intentional Deviations (`L1..L8`):** comment cap `4000` (không phải 8000); status tool chỉ `execute_agent`; `pendingActionLogIds` 0/1; trả nguyên `Status`/`StopReason` thật; **Undo hành động tạo tài liệu tri thức là no-op** theo hợp đồng 14.7 (hành động → `Undone`, tài liệu giữ `Pending`); “token Member” thử bằng hạ vai trò chủ token (token chỉ do Manager+ tạo); +3 helper test & nâng `tools/list` 7→14; không sửa frontend (16.4).
- **Real Bugs Caught (`BUG1..BUG4`):** (1) **audit ghi `Succeeded` cho lỗi validate của tool** (16.2 latent) ⇒ sửa `McpToolRunner`; (2) kỳ vọng sai về Undo tài liệu (đã sửa theo hợp đồng no-op); (3) test seed không đặt `Priority`; (4) giả định “member token” không tồn tại. **Không** phải sửa applier nào (P2/T1 giữ nguyên).
- **Đo nghiệm thu:** `tools/list` **14** / resources **5** / prompts **3**; 5 luồng propose E2E + trigger/poll PASS; Build `0/0`, `has-pending-model-changes` sạch, Full suite **1.571 PASS / 0 Fail / 0 Skip** (Pure `823`, gồm `122` MCP Pure; Integration MCP `68`).
