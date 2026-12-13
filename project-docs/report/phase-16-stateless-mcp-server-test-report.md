# Giai đoạn 16 — Báo cáo Nghiệm thu Tổng hợp: Stateless MCP Server có Giải trình (Sub-phases 16.1 → 16.4)

> **Phạm vi báo cáo:** Toàn bộ **Giai đoạn 16 — Stateless MCP Server có Giải trình (Streamable HTTP)** gồm:
> - **16.1:** Migration #17 (`Phase16StatelessMcpServer`, `35 → 37` bảng), `WorkspaceMcpToken` & `McpAuditLog`, `McpTokenFormat` (`tnx_mcp_<prefix8>_<secret43>`, `SHA-256` + `FixedTimeEquals`), `WorkspaceMcpTokenService` & 5 Minimal API quản trị, `McpBearerAuthMiddleware` (Live Membership/Role check, không đọc Cookie), giới hạn body `128 KB`, ASP.NET Core `RateLimiter` per-token (`429` + `Retry-After`) và `McpAuditRetentionRunner` (`90` ngày).
> - **16.2:** Tích hợp `ModelContextProtocol.AspNetCore` `2.4.1` (`options.Stateless = true`, `POST /mcp`), `McpEntityResolver` (`TN-123` + tên Bảng/Cột khóa theo `workspace_id`), `McpPayloadSanitizer` (zero PII/email/token), `McpWorkspaceReader`, 5 Read/RAG Tools (`pgvector` HNSW), 2 Hybrid AI Tools (`decisionSource` ONNX Cascade + Jev), 5 Read-only Resources (`teamnexus://workspace/...`) và 3 Workflow Prompts.
> - **16.3:** Append-Only `Source`/`SourceLabel` trên `AiActionLogResponse`, `McpBasisBuilder` + trần `25` đề xuất MCP chờ duyệt/workspace, 5 Strict Accountability Propose Tools (`Zero Direct Write`, `100% Pending → Approve → Undo`), và 2 Async ReAct Agent Tools (`trigger_agent_run`, `get_agent_run_status` đòi Scope `execute_agent` + `Manager+`, quota `10 lượt/giờ`).
> - **16.4 + Hiệu chỉnh Review 16.1–16.3:** Hiệu chỉnh 4 điểm Backend (`F1–F5a`), xây dựng Tab 3 `MCP Server` trên `WorkspaceSettingsPage` (`McpServerSection`, `McpTokenCreateModal`, 4-IDE 1-Click JSON Config, Audit Logs 6 trạng thái + modal duyệt đề xuất inline), huy hiệu `[MCP]` + preview snapshot & Undo copy trên `AiActionLogItem`, Vitest (`+29` tests), E2E thực chiến Local và đồng bộ tài liệu/CI Đợt B.
>
> **Ngày nghiệm thu:** 13/12/2026.

---

## 1. Tóm tắt Trạng thái Các Sub-phase

| Sub-phase | Nội dung trọng tâm | Trạng thái | Ghi chú kiểm chứng |
| :--- | :--- | :---: | :--- |
| **16.1** | Migration #17 (`20261213061958_Phase16StatelessMcpServer`), `workspace_mcp_tokens`, `mcp_audit_logs`, Bearer Auth + Live Role Check, Body `128 KB`, RateLimiter per-token, Audit Retention | ✅ **HOÀN THÀNH** | Đã nghiệm thu & review (`F3` cô lập `DbContext` trong `McpAuditWriter` đã hoàn tất ở 16.4) |
| **16.2** | `ModelContextProtocol.AspNetCore` `2.4.1` (`Stateless = true`), `McpEntityResolver`, `McpPayloadSanitizer`, 7 Read/RAG/Triage Tools, 5 Resources, 3 Prompts | ✅ **HOÀN THÀNH** | Đã nghiệm thu & review (`F5a` sửa typo mô tả tool `get_board_overview`) |
| **16.3** | Append-Only `Source`/`SourceLabel`, 5 Accountability Propose Tools (`Zero Direct Write`), 2 Async ReAct Agent Tools (`execute_agent` + `Manager+`, quota `10/h`) | ✅ **HOÀN THÀNH** | Đã nghiệm thu & review (`F1` nhánh `Task` trong `ListAsync`/`ListForWorkspaceAsync`, `F2` `Source`/`SourceLabel` trên `AiActionLogDetailResponse`) |
| **16.4** | Frontend `mcpApi`, `useWorkspaceMcp`, `mcpConfigSnippets` (4 IDE), Tab 3 `MCP Server`, badge `[MCP]` trên `AiActionLogItem`, Vitest (+29), Local E2E, CI & Docs Sync | ✅ **HOÀN THÀNH** | Mọi cổng BE/FE/E2E đều xanh 100% (xem §2 & §5) |

---

## 2. Số đo Thật Sau Chỉnh sửa Cuối

### 2.1. Backend (.NET 10 + PostgreSQL 18 `pgvector/pgvector:pg18`)

| Cổng kiểm tra | Ngưỡng bắt buộc | Kết quả đo thật |
| :--- | :--- | :--- |
| `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental -p:NuGetAudit=false` | `0 Warning(s) / 0 Error(s)` | ✅ **Build succeeded · 0 Warning(s) · 0 Error(s)** (`50.37s`) |
| `dotnet ef migrations has-pending-model-changes` | Không có model drift | ✅ **No changes have been made to the model since the last migration.** (`17` migrations, `37` bảng vật lý) |
| `dotnet test tests/TeamNexus.Api.Tests/TeamNexus.Api.Tests.csproj --no-build` | `Failed = 0`, `Skipped = 0`, `Total >= 1571` | ✅ **Failed: 0 · Passed: 1,572 · Skipped: 0 · Total: 1,572** (`3m 05s` trên `pgvector/pgvector:pg18` cổng `5433`; gồm `823` Pure + `749` Integration; MCP-only: **`191`** = `122` Pure + `69` Integration) |
| `.github/workflows/ci-backend.yml` | Baseline khớp số đo thật | ✅ Nâng từ `1346` lên **`1572`** |

### 2.2. Frontend (Node 24 + React 19 + TypeScript 6 + Vite 8 + Vitest 5)

| Cổng kiểm tra | Ngưỡng bắt buộc | Kết quả đo thật |
| :--- | :--- | :--- |
| `npm run lint` (`oxlint`) | `0 warnings and 0 errors` | ✅ **Found 0 warnings and 0 errors** (`315` files, `116` rules, `144ms`) |
| `npx tsc -b` | Exit code `0` | ✅ **Exit 0** |
| `npm test` (`vitest run`) | `100% PASS`, `>= 832` | ✅ **Test Files 132 passed (132) · Tests 838 passed (838)** (`+29` test mới so với `809` tiền 16.4 / `+39` so với `799` baseline CI) |
| `npm run build` (`tsc -b && vite build`) | Exit code `0` | ✅ **Exit 0** (`3360 modules transformed`, `built in 2.30s`, `dist/assets/index-C1Wp5Ev9.js` `2,096.72 kB` / gzip `632.00 kB`) |
| `.github/workflows/ci-web.yml` | Baseline khớp số đo thật | ✅ Nâng từ `799` lên **`838`** |

---

## 3. Các Hạng mục Đã Dựng trong Giai đoạn 16

### 3.1. Backend & CSDL (`16.1` → `16.3` + Review Remediation `F1–F5a`)
- **Database (`TeamNexus.Persistence`):** Migration `#17` [`20261213061958_Phase16StatelessMcpServer.cs`](../../src/TeamNexus.Persistence/Migrations/20261213061958_Phase16StatelessMcpServer.cs) tạo `workspace_mcp_tokens` và `mcp_audit_logs` (`37` bảng vật lý, `0` cảnh báo `EF10622`).
- **Auth & Guardrails (`TeamNexus.Modules.Ai`):** `McpOptions`, `McpScopes`, `McpTokenFormat`, `WorkspaceMcpTokenService`, `McpTokenEndpoints` (5 routes Cookie + CSRF + `Manager+`), `McpInvocationContext`, `McpAuthValidator` (Live Membership/Role), `McpBearerAuthMiddleware` (chặn tuyệt đối Cookie, đọc body chunked có chặn `128 KB`), `RateLimiter` `"McpPerToken"`, `McpAuditWriter` (cô lập `DbContext` qua `IServiceScopeFactory`), `McpAuditRetentionRunner` + `McpAuditRetentionBackgroundService`.
- **Stateless MCP Host & Full Suite (`POST /mcp`):** `McpProtocolEndpoints`, `McpServerInstrumentation`, `McpToolRunner`, `McpEntityResolver`, `McpPayloadSanitizer`, `McpWorkspaceReader`, `McpBasisBuilder`, `McpWorkspaceReadTools` (5), `McpHybridAiTools` (2), `McpAccountabilityTools` (5), `McpAgentExecutionTools` (2), `McpWorkspaceResources` (5), `McpWorkflowPrompts` (3).
- **Accountability Integration:** Append-Only `Source`/`SourceLabel` trên cả `AiActionLogResponse` lẫn `AiActionLogDetailResponse`; mở rộng `AiActionService.ListAsync` & `ListForWorkspaceAsync` bao gồm đề xuất `EntityType == "Task"`.

### 3.2. Frontend Web SPA (`16.4`)
- **Contracts, API, Hook & Snippets:** `mcp.types.ts` (kèm `MCP_SCOPE_CATALOG`), `mcpApi.ts` (5 hàm Axios), `useWorkspaceMcp.ts` (lazy-load theo `activeTab === 'mcp'`, dọn one-time plaintext token khi đóng modal / rời tab / đổi workspace), `mcpConfigSnippets.ts` (JSON chuẩn cho Cursor, Claude Desktop qua `mcp-remote`, VS Code Copilot `servers` + `type: "http"`, Antigravity).
- **Quản trị MCP (`WorkspaceSettingsPage` Tab 3):** `McpServerSection.tsx` (3 thẻ Endpoint / API Tokens / Audit Logs 6 trạng thái + modal xem/duyệt đề xuất inline), `McpTokenCreateModal.tsx` (2 bước + cảnh báo `execute_agent` + cảnh báo 1 lần + 4 tab copy JSON 1-click).
- **Huy hiệu Nguồn `[MCP]` (`AiActionLogItem.tsx`):** thêm 3 nhãn `PostComment`/`PostAttachment`/`CreateKnowledgeDocument`, badge tím `#7c3aed` kèm Tooltip tên token, nhánh `describeActionBasis` cho MCP, preview `afterSnapshot` cho action không phải subtask và Popconfirm Hoàn tác chính xác theo từng loại action.
- **Độ phủ kiểm thử Frontend mới (`+29` tests):** `mcpApi.test.ts` (`6`), `mcpConfigSnippets.test.ts` (`6`), `McpServerSection.test.tsx` (`12`), `AiActionLogItem.test.tsx` (`+5`, nâng lên `17` tests).

---

## 4. Kiểm chứng Bảo mật & Guardrails

| Cơ chế phòng thủ | Cách kiểm chứng | Kết quả đo thật |
|---|---|---|
| **Chặn Cookie tại `/mcp` (Zero CSRF Surface)** | Integration test `CookieOnly_IsRejectedWith401` + Local E2E gửi cookie `access_token` không kèm Bearer | ✅ `401 Unauthorized`, không ghi audit rác |
| **Token sai / thu hồi / hết hạn** | `McpAuthAndGuardrailsTests` + Local E2E gửi token sai định dạng/hash | ✅ `401 Unauthorized` + header `WWW-Authenticate: Bearer` |
| **Live Membership & Role Revocation** | Xóa chủ token khỏi workspace hoặc hạ quyền `Admin → Member` ngay sau khi tạo token | ✅ `403 Forbidden` (`ActorNoLongerMember` / `ActorRoleDowngraded` / `InsufficientRole`) |
| **Scope Enforcement (`Least Privilege`)** | Token chỉ có `read` gọi `propose_task_comment` ở Integration & Local E2E | ✅ `isError: true`, audit ghi `Denied / ScopeDenied`, 0 ghi DB |
| **Body Limit `128 KB` (kể cả chunked)** | Gửi payload `140 KB` trên Local E2E & Integration test | ✅ `413 Payload Too Large`, audit ghi `InvalidRequest / PayloadTooLarge` |
| **Per-Token Rate Limiter (`60 req/phút`)** | Local E2E bắn burst liên tiếp trên 1 token riêng | ✅ Lượt **#61** trả `429 Too Many Requests` kèm header **`Retry-After: 60`**, audit ghi `RateLimited` |
| **Zero Secret & Zero PII Leakage** | `GET /tokens` kiểm tra không chứa `plainToken`/`tokenHash`; `McpPayloadSanitizerTests` & `McpReadRagTriageIntegrationTests` | ✅ 0 rò rỉ email, `tnx_mcp_*` hay `Bearer *` |
| **Zero Direct Write + Cap 25 đề xuất + Quota 10 Agent/giờ** | `McpAccountabilityAndAgentTests` (`22` tests) + Local E2E | ✅ 100% `propose_*` chỉ tạo `Pending`; vượt trần bị chặn (`ProposalCapReached` / `AgentQuotaExceeded`) |

---

## 5. Kết quả Kiểm chứng E2E Thực chiến (Local `http://localhost:5000/mcp`)

Chạy trên máy chủ API `.NET 10` thật kết nối `pgvector/pgvector:pg18` (`TeamNexus_E2E`, 17/17 migrations, `Mcp:PublicEndpointUrl = http://localhost:5000/mcp`):

| Bước kiểm chứng E2E | Kết quả đo thật | Độ trễ đo thật |
|---|---|---:|
| `initialize` (Streamable HTTP) | ✅ `200 OK`, `serverInfo.name = "TeamNexus MCP Server"`, **không có header `Mcp-Session-Id`** | `218 ms` *(cold first call)* |
| `tools/list` / `resources/list` + templates / `prompts/list` | ✅ Đủ **`14` tools · `5` resources (`4 + 1` template) · `3` prompts** | — |
| `list_boards` & `get_board_overview("Sprint MCP")` | ✅ Trả đúng bảng `"Sprint MCP"` và cột `"Cần làm"`/`"Hoàn thành"` | `92 ms` / `92 ms` |
| `get_task_detail("TN-1")` | ✅ Trả chi tiết thẻ `TN-1`, không lộ email | `71 ms` |
| `search_workspace_knowledge("Stateless MCP")` | ✅ Graceful degradation khi workspace chưa có tài liệu `Ready` | `21 ms` |
| `triage_task_draft("Sprint MCP", ...)` | ✅ Trả `decisionSource = "cascade-cloud"`, `model = "typesafe/jev-1.13"` | `2.247 ms` *(gồm cold-load ONNX)* |
| `propose_create_subtasks` (2 thẻ con) | ✅ `Status = Pending`; bảng vẫn giữ **`1` thẻ** (`Zero Direct Write`) | `198 ms` |
| `propose_task_comment("TN-1")` | ✅ `Status = Pending`; cả 2 đề xuất (`Board` + `Task`) hiện trong `GET /workspaces/{ws}/ai-actions` & `/boards/{b}/ai-actions` (`2/2`) | `34 ms` |
| `GET /api/ai-actions/{id}` (kiểm tra `F2`) | ✅ Trả `source = "mcp"`, `sourceLabel = "Cursor — E2E Demo"` cho cả 2 đề xuất | — |
| `POST .../approve` → `POST .../undo` (`CreateSubtasks`) | ✅ Approve: thẻ tăng `1 → 3` (`Approved`); Undo: thẻ quay về `3 → 1` (`Undone`) | — |
| `POST .../approve` → `POST .../undo` (`PostComment`) | ✅ Approve → `Approved`; Undo → `Undone` (bình luận xóa mềm) | — |
| `GET /integrations/mcp/audit-logs` | ✅ `75` dòng (trang 1), lọc chuẩn `Denied=1`, `InvalidRequest=1`, `RateLimited=1`; dòng `propose_create_subtasks` cập nhật `aiActionStatus = "Undone"` (`latencyMs = 194`) | — |

> **Ghi chú trung thực về môi trường E2E UI & Staging:**
> - Chrome remote debugging (`DevToolsActivePort`) chưa được bật trên máy chủ thực thi nên không đính kèm ảnh chụp trực tiếp từ phiên trình duyệt sống; toàn bộ hành vi DOM, modal tạo token 2 bước, 4 tab JSON config, lọc 6 trạng thái Audit Logs, mở modal xem đề xuất có badge `[MCP]` và lazy-load Tab 3 đã được kiểm chứng đầy đủ bằng **12 test tích hợp component** (`McpServerSection.test.tsx`) + **17 test** (`AiActionLogItem.test.tsx`) + **12 test** (`WorkspaceIntegrations.test.tsx`).
> - Xác minh Staging/Production trên `https://api.teamnexus.cloud/mcp` sẽ được thực hiện sau khi deploy bản build chứa Migration `#17` và mã nguồn Giai đoạn 16.

---

## 6. Lỗi Thật Bắt được & Khắc phục Xuyên suốt Giai đoạn 16

1. **16.1 (`BUG1`–`BUG3`):** Payload chunked (`Content-Length = null`) lọt qua kiểm tra `413` → đọc có chặn + buffer; `429` thiếu `Retry-After` → gắn tường minh trong `OnRejected`.
2. **16.2 (`BUG1`–`BUG4`):** Resource `ai-actions/pending` bỏ sót đề xuất scope `Task` → bổ sung nhánh `EXISTS`; đồng bộ `dotnet restore` sau khi thêm gói `ModelContextProtocol.AspNetCore`.
3. **16.3 (`BUG1`–`BUG4`):** `McpToolRunner` để lọt lỗi validate thành `Succeeded` trong audit → đánh dấu `OutcomeStatus ??= InvalidRequest` trong `catch (McpException)`.
4. **Review 16.1–16.3 (`F1`–`F5a`) & 16.4 (`BUG1`–`BUG2`):**
   - `F1`: `ListForWorkspaceAsync` & `ListAsync` thiếu nhánh `Task` → 3/5 tool `propose_*` không hiện trong `AiActionHistoryDrawer` ⇒ đã bổ sung + thêm Integration test.
   - `F2`: `AiActionLogDetailResponse` thiếu `Source`/`SourceLabel` ⇒ đã append ở Backend + bổ sung fallback đọc `basis.source` ở Frontend.
   - `F3`: `McpAuditWriter` dùng chung `DbContext` request ⇒ đã tách scope độc lập qua `IServiceScopeFactory`.
   - `F4` + `BUG1`: `appsettings.Development.json` thêm `Mcp:PublicEndpointUrl = http://localhost:5000/mcp` làm `TeamNexusApiFactory` đọc nhầm URL local ⇒ ghim production URL qua `ConfigureAppConfiguration` trong test factory.
   - `BUG2`: 2 cảnh báo `oxlint` `react(set-state-in-effect)` ở `useWorkspaceMcp.ts` & `McpTokenCreateModal.tsx` ⇒ đã sửa sạch về `0/0`.

---

## 7. Bất biến Đã Bảo toàn & Tài liệu Đã Đồng bộ

- **4 Modules & Minimal APIs:** Giữ nguyên 4 business modules, `Ai → Board` một chiều, 0 MVC Controllers.
- **Schema & DTO Contracts:** 1 Migration duy nhất (`#17`, `37` bảng, `0` drift); toàn bộ mở rộng `AiActionLogResponse` & `AiActionLogDetailResponse` đều Append-Only 100%.
- **Tài liệu đã đồng bộ:**
  - [`project-docs/01-system-specification.md`](../01-system-specification.md) (§13 Model Cascading & Stateless MCP Server)
  - [`project-docs/03-roadmap.md`](../03-roadmap.md) (Giai đoạn 16 → `✅ HOÀN THÀNH`, số đo `1.572` BE / `838` FE)
  - [`project-docs/04-database-design.md`](../04-database-design.md) (xác minh §3.8 / `17` migrations / `37` bảng + cập nhật ghi chú `rpc_method` & append-only)
  - [`README.md`](../../README.md) (cập nhật badge Tests, `37 bảng / 17 migrations`, `1.572 BE / 838 FE`, thêm MCP Server)
  - [`project-docs/tasks/phase-16-0-stateless-mcp-server-master-plan.md`](../tasks/phase-16-0-stateless-mcp-server-master-plan.md) & [`phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md`](../tasks/phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md)
  - [`.github/workflows/ci-backend.yml`](../../.github/workflows/ci-backend.yml) (`1572`) & [`.github/workflows/ci-web.yml`](../../.github/workflows/ci-web.yml) (`838`)

---

## 8. Checklist Trước khi Deploy Production

- [ ] Áp dụng Migration `#17` (`dotnet ef database update`) lên Neon PostgreSQL trước khi đẩy container Backend mới.
- [ ] Xác nhận biến môi trường trên Render: `Mcp__Enabled=true`, `Mcp__PublicEndpointUrl=https://api.teamnexus.cloud/mcp`.
- [ ] Trên Cloudflare / Render Reverse Proxy, xác nhận không cache đường dẫn `POST /mcp` và chuyển tiếp nguyên header `Authorization` + `X-MCP-Client-Name`.
- [ ] Chạy kiểm tra nhanh trên workspace test production: tạo 1 token `read`, gọi `initialize` + `tools/list` (`14` tools), sau đó thu hồi và xóa token test.
- [ ] Theo dõi riêng đợt nâng patch 2 gói NuGet nền có cảnh báo `NU1902`/`NU1903` (`Microsoft.AspNetCore.Identity.EntityFrameworkCore`, `Microsoft.Bcl.Cryptography`) ở một PR phụ thuộc độc lập.
