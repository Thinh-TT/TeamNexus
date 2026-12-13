# Giai đoạn 16.2 — Stateless MCP Host, Phân giải `TN-123`, Read/RAG/Triage Tools, Resources & Prompts

> **Thuộc:** [Giai đoạn 16 — Stateless MCP Server có Giải trình](./phase-16-0-stateless-mcp-server-master-plan.md)
> **Tham chiếu thiết kế:** [`09-stateless-mcp-server-design.md`](../09-stateless-mcp-server-design.md) §2.4, §4.1, §4.2 (Nhóm A & B), §4.3 & §4.4.
> **Tiền đề:** Sub-phase `16.1` đã hoàn tất (Migration #17, Bearer Auth, `McpInvocationContext`, RateLimiter, `McpAuditWriter`).
> **Trạng thái:** ✅ **HOÀN THÀNH (`T16.2.1` → `T16.2.5`)** — `ModelContextProtocol.AspNetCore` **2.4.1** (`Stateless = true`, `MapMcp("/mcp")`), `McpEntityResolver` (`TN-123` + tên Bảng/Cột), `McpPayloadSanitizer`, **7 tool** (5 read/RAG + 2 hybrid triage), **5 resource** (4 direct + 1 template), **3 prompt**, audit JSON-RPC tập trung (`rpc_method`/`target_name`/`OutcomeStatus`). Backend **1.522 tests PASS** (0 fail, 0 skip; +68 test mới: 51 Pure + 17 Integration).

---

## 1. Mục tiêu của Sub-phase 16.2

1. Tích hợp gói NuGet chính thức **`ModelContextProtocol.AspNetCore`** vào `TeamNexus.Modules.Ai` với chế độ **`Stateless = true`** (Streamable HTTP) và ánh xạ điểm cuối `POST /mcp` đi qua đúng chuỗi guardrails của `16.1`.
2. Xây dựng bộ phân giải thực thể thân thiện **`McpEntityResolver`** (ưu tiên `TN-123` và tên Bảng/Cột, hỗ trợ fallback GUID, khóa chặt theo `workspace_id` của token) và bộ làm sạch dữ liệu **`McpPayloadSanitizer`** (triệt tiêu 100% email/PII/secret).
3. Triển khai **7 MCP Tools đầu tiên**:
   - **Nhóm A (`read`, 5 tools):** `list_boards`, `get_board_overview`, `search_tasks`, `get_task_detail`, `search_workspace_knowledge` (`pgvector` HNSW).
   - **Nhóm B (`triage`, 2 tools):** `triage_task_draft` (Hybrid AI ONNX INT8 Cascade + Jev Cloud, trả `decisionSource`), `suggest_task_assignees`.
4. Triển khai đầy đủ **5 MCP Resources** (`teamnexus://workspace/...`) và **3 MCP Prompts** (`sprint_health_audit`, `triage_and_plan_task`, `investigate_task_with_rag`).
5. Kiểm chứng thực tế giao thức JSON-RPC 2.0 trên `POST /mcp` bằng bộ Integration Tests (`tools/list`, `resources/list`, `resources/read`, `prompts/list`, `prompts/get`, `tools/call`) cùng cơ chế ghi vết `mcp_audit_logs`.

---

## 2. Danh sách Tasks Chi tiết (`T16.2.1` → `T16.2.5`)

### Task `T16.2.1` — Cài đặt `ModelContextProtocol.AspNetCore` (`Stateless = true`) & Ánh xạ `POST /mcp`

- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Endpoints/McpProtocolEndpoints.cs`
- **Files chỉnh sửa (`[MODIFY]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/TeamNexus.Modules.Ai.csproj` (thêm `<PackageReference Include="ModelContextProtocol.AspNetCore" ... />`)
  - `src/Modules/Ai/TeamNexus.Modules.Ai/AiModule.cs` (đăng ký `AddMcpServer().WithHttpTransport(o => o.Stateless = true)` + đăng ký assembly tools/resources/prompts + gọi `MapMcpProtocolEndpoints()`)
  - `src/TeamNexus.Api/Program.cs` (đảm bảo thứ tự middleware cho nhánh `/mcp`: Body Size Limit → `McpBearerAuthMiddleware` → `RateLimiter` → `MapMcp("/mcp")`, không đụng nhánh `/api/*`)
- **Chi tiết thực hiện:**
  1. Xác minh phiên bản ổn định mới nhất của `ModelContextProtocol.AspNetCore` tương thích `.NET 10` khi cài đặt; khóa version rõ ràng trong `.csproj`.
  2. Cấu hình `AddMcpServer`:
     - `ServerInfo = new() { Name = "TeamNexus MCP Server", Version = "1.0.0" }`.
     - `WithHttpTransport(options => { options.Stateless = true; })`.
     - Đăng ký `WithToolsFromAssembly`, `WithResourcesFromAssembly`, `WithPromptsFromAssembly` trỏ vào `typeof(AiModule).Assembly`.
  3. **Cross-Cutting Audit Instrumentation:**
     - Ghi nhận tự động `rpc_method`, `target_name`, `latency_ms`, `status` (`Succeeded`/`Denied`/`InvalidRequest`/`Failed`), `error_code` và `ai_action_log_id` cho mọi lượt gọi đi qua `/mcp` bằng `McpAuditWriter` (tập trung tại filter/wrapper của MCP host thay vì copy-paste vào từng tool).
  4. **Không lộ stack trace:** Các ngoại lệ miền (`NotFoundException`, `ForbiddenException`, `BadRequestException`, `ConflictException`) chuyển thành lỗi MCP có cấu trúc rõ ràng kèm thông điệp tiếng Việt sạch, không bao giờ lộ stack trace nội bộ.

---

### Task `T16.2.2` — Xây dựng `McpEntityResolver`, `McpPayloadSanitizer` & `McpToolDtos`

- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpEntityResolver.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpPayloadSanitizer.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/DTOs/Mcp/McpToolDtos.cs`
- **Chi tiết thực hiện:**
  1. **`McpEntityResolver`:**
     - `ResolveTaskAsync(Guid workspaceId, string taskRef, CancellationToken ct)`:
       - Trim `taskRef`; ưu tiên phân tích định dạng `TN-<num>` (case-insensitive, tái sử dụng `TaskKeyParser`) → tra cứu `task_numbers` + `tasks` với điều kiện `workspace_id == workspaceId && deleted_at == null`.
       - Nếu không phải `TN-`, thử `Guid.TryParse` → tra cứu `tasks` có `board.workspace_id == workspaceId && deleted_at == null`.
       - Không tìm thấy hoặc thuộc workspace khác → ném `NotFoundException` đồng nhất (chống cross-tenant IDOR).
     - `ResolveBoardAsync(Guid workspaceId, string boardRef, CancellationToken ct)`:
       - Thử `Guid.TryParse` trước; nếu không, tìm theo tên bảng case-insensitive thuộc `workspaceId`. Nếu không thấy, trả thông báo lỗi kèm danh sách tên bảng sẵn có trong workspace để LLM tự sửa ở lượt gọi kế tiếp.
     - `ResolveColumnAsync(Guid boardId, string columnRef, CancellationToken ct)`:
       - Tương tự: GUID hoặc tên cột case-insensitive trên `boardId`, kèm gợi ý danh sách cột nếu không khớp.
     - `ResolveMemberAsync(Guid workspaceId, string assigneeRef, CancellationToken ct)`:
       - Tìm theo `persona_key` (`tech_lead`, `qa_security`, `scrum_master`, `general`), `display_name` chính xác, hoặc GUID thành viên thuộc `workspaceId`. **Không tìm theo email.**
  2. **`McpPayloadSanitizer`:**
     - Loại bỏ/che chuỗi dạng email (`[\w.+-]+@[\w-]+\.[\w.-]+`), chuỗi bắt đầu bằng `tnx_mcp_`, và cắt độ dài chuỗi văn bản (vd: mô tả thẻ tối đa `4.000` ký tự, mỗi chunk RAG tối đa `1.500` ký tự, nội dung comment tối đa `800` ký tự) để bảo vệ context window và quyền riêng tư.
  3. **`McpToolDtos`:**
     - Định nghĩa các record đầu ra gọn, có kiểu mạnh, luôn đặt `TaskKey` (`"TN-123"`) lên đầu, không chứa trường `Email` hay bí mật tích hợp.

---

### Task `T16.2.3` — Triển khai 5 Read/RAG Tools (`McpWorkspaceReadTools`) & 2 Hybrid AI Tools (`McpHybridAiTools`)

- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/Tools/McpWorkspaceReadTools.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/Tools/McpHybridAiTools.cs`
- **Chi tiết thực hiện:**
  1. **`McpWorkspaceReadTools` (yêu cầu Scope `read`, Role `Member+`):**
     - `list_boards()`: gọi `IBoardService` / truy vấn bảng thuộc `ctx.WorkspaceId`, trả danh sách bảng, số lượng thẻ và cột kèm cờ `isDone`/`isInReview`/`isClarification`.
     - `get_board_overview(string boardRef)`: phân giải bảng qua `McpEntityResolver`, gom nhóm thẻ theo cột, đếm thẻ quá hạn/ưu tiên cao, trả tối đa `50` thẻ tóm gọn (`TN-123`, tiêu đề, cột, ưu tiên, hạn chót, tên người phụ trách).
     - `search_tasks(string? query, string? boardRef, string? priority, bool? isCompleted, bool? overdueOnly, int limit = 10)`: clamp `limit` vào `1..25`, tái sử dụng `ITaskSearchService` (hỗ trợ tìm thẳng `TN-123`).
     - `get_task_detail(string taskRef)`: đọc chi tiết thẻ, nhãn, `task_external_links` (PR/Issue GitHub) và tối đa `15` bình luận gần nhất (đã đi qua `McpPayloadSanitizer`).
     - `search_workspace_knowledge(string query, int topK = 5)`: clamp `topK` vào `1..8`, gọi `IEmbeddingProvider.EmbedAsync(query)` + `IWorkspaceKnowledgeStore.GetTopChunksAsync(ctx.WorkspaceId, vector, onlyReady: true, maxDocuments: topK, maxChunks: topK)`. Khi workspace chưa có tài liệu `Ready`, trả mảng rỗng + thông điệp gợi ý thân thiện (graceful degradation).
  2. **`McpHybridAiTools` (yêu cầu Scope `triage`, Role `Member+`):**
     - `triage_task_draft(string boardRef, string title, string? description)`: gọi `ITaskTriageService.TriageAsync(board.Id, new TaskTriageRequest(title, description), ctx.ActorUserId, ct)`. Trả rõ `domain`, `workType`, `priority`, `needsSecurityReview`, `confidence`, `routingAdvice`, `latencyMs`, **`decisionSource`** (`cascade-local`, `cascade-cloud`, `local`, `cloud`, `fake`) và `degraded`.
     - `suggest_task_assignees(string taskRef)`: gọi `ITaskTriageService.SuggestAssigneesAsync(task.BoardId, task.Id, ctx.ActorUserId, ct)`. Trả danh sách ứng viên với `displayName`, `primaryRole`, `memberType`, `confidence`, `routingAdvice` — **tuyệt đối không trả email**.

---

### Task `T16.2.4` — Triển khai 5 MCP Resources (`McpWorkspaceResources`) & 3 MCP Prompts (`McpWorkflowPrompts`)

- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/Resources/McpWorkspaceResources.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/Prompts/McpWorkflowPrompts.cs`
- **Chi tiết thực hiện:**
  1. **`McpWorkspaceResources` (tất cả yêu cầu Scope `read`, MIME `application/json`):**
     - `teamnexus://workspace/summary`: tên workspace, **Project Health Score (`ProjectHealth.Compute`)**, tổng quan số bảng/thẻ mở/thẻ quá hạn, danh sách 4 AI Personas đang bật và `Jev:ProviderMode` hiện hành.
     - `teamnexus://workspace/boards`: sơ đồ bảng và cột đầy đủ cờ hệ thống (`isDone`, `isInReview`, `isClarification`).
     - `teamnexus://workspace/tasks/{taskKey}` (URI template): snapshot chi tiết của thẻ `TN-123` (sạch PII).
     - `teamnexus://workspace/knowledge/documents`: danh sách tài liệu RAG (`title`, `status`, `chunkCount`, `updatedAt`).
     - `teamnexus://workspace/ai-actions/pending`: tối đa `20` đề xuất `Pending` gần nhất của workspace (giúp client tránh gửi đề xuất trùng).
  2. **`McpWorkflowPrompts` (tất cả yêu cầu Scope `read`):**
     - `sprint_health_audit(string? boardRef)`: hướng dẫn External Agent đọc `summary` + `get_board_overview` + `search_tasks(overdueOnly: true)` + `search_workspace_knowledge` → lập báo cáo điểm nghẽn và gợi ý hành động qua `propose_*`.
     - `triage_and_plan_task(string boardRef, string featureGoal)`: hướng dẫn truy vấn RAG → gọi `triage_task_draft` → tách 3–6 subtask → gửi 1 đề xuất qua `propose_create_subtasks`.
     - `investigate_task_with_rag(string taskRef)`: hướng dẫn đọc `get_task_detail` → truy vấn RAG → phân tích kỹ thuật → gửi bình luận qua `propose_task_comment`.

---

### Task `T16.2.5` — Kiểm thử Pure & Integration JSON-RPC 2.0 cho Sub-phase 16.2

- **Files tạo mới (`[NEW]`):**
  - `tests/TeamNexus.Api.Tests/Pure/Mcp/McpEntityResolverTests.cs`
  - `tests/TeamNexus.Api.Tests/Pure/Mcp/McpPayloadSanitizerTests.cs`
  - `tests/TeamNexus.Api.Tests/Pure/Mcp/McpWorkflowPromptsTests.cs`
  - `tests/TeamNexus.Api.Tests/Integration/Mcp/McpReadRagTriageIntegrationTests.cs`
- **Các ca kiểm thử bắt buộc:**
  - Pure: phân giải `TN-42`/`tn-42`/GUID, lọc bỏ email & `tnx_mcp_...` trong sanitizer, cắt chuỗi an toàn, sinh đủ nội dung 3 prompts.
  - Integration (gọi HTTP `POST /mcp` thật với header `Accept: application/json, text/event-stream` & `Authorization: Bearer ...`):
    - `tools/list` trả đủ 7 tools của `16.2` (sẽ lên 14 ở `16.3`); `resources/list` + `resources/templates/list` trả đủ 5 resources; `prompts/list` trả đủ 3 prompts.
    - `tools/call` cho `list_boards`, `get_board_overview`, `search_tasks`, `get_task_detail("TN-1")` — xác nhận kết quả không chứa email thành viên.
    - `tools/call` cho `search_workspace_knowledge` với tài liệu đã nhúng bằng `FakeEmbeddingProvider` — trả đúng chunk từ `pgvector`.
    - `tools/call` cho `triage_task_draft` và `suggest_task_assignees` — xác nhận trả về `decisionSource` hợp lệ và từ chối (`ScopeDenied`) nếu token chỉ có scope `read`.
    - `resources/read` cho `teamnexus://workspace/summary` và `teamnexus://workspace/tasks/TN-1`.
    - **Cross-tenant isolation:** Token của Workspace A gọi `get_task_detail` hoặc `resources/read` với `TN-1`/GUID của Workspace B → không rò rỉ dữ liệu.
    - Xác minh mọi lượt gọi ở trên đều sinh bản ghi tương ứng trong `mcp_audit_logs` với `latency_ms >= 0` và không lưu plaintext token.

---

## 3. ⛔ KHÔNG được làm trong Sub-phase 16.2

- **KHÔNG** bật stateful session (`options.Stateless` phải luôn là `true`; không phát sinh `Mcp-Session-Id` trong RAM).
- **KHÔNG** trả về địa chỉ `email` thành viên hay dữ liệu bí mật (`secret_ciphertext`, `webhook_url`, `token_hash`) trong bất kỳ Tool hoặc Resource nào.
- **KHÔNG** ghi dữ liệu nghiệp vụ trong bất kỳ Tool/Resource nào của `16.2` (toàn bộ `16.2` là read-only / read-only inference).
- **KHÔNG** phá vỡ các endpoint REST hiện có dưới `/api/*` hay SignalR `/hubs/board`.

---

## 4. Tiêu chí Nghiệm thu (Definition of Done — Sub-phase 16.2)

- [x] `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental` đạt **`0 Warning(s), 0 Error(s)`**. *Đo thực tế: `0/0` với `-p:NuGetAudit=false`; `dotnet restore` có mạng phát sinh `NU1902/NU1903` của các gói **đã có từ trước** (`Microsoft.AspNetCore.Identity.EntityFrameworkCore` 10.0.10, `Microsoft.Bcl.Cryptography` 10.0.2) — không liên quan 16.2 và không chặn CI (`dotnet build --no-restore`).*
- [x] `POST /mcp` phản hồi chuẩn Streamable HTTP JSON-RPC 2.0 (tương thích MCP Inspector) với 0 session state trong RAM. *Test `Initialize_IsStateless_AndAdvertisesTheServer` assert `serverInfo.name` + **không** có header `Mcp-Session-Id`.*
- [x] Toàn bộ Pure & Integration tests của `16.1` + `16.2` + toàn bộ bộ test nền trước đó đều PASS 100% (0 Fail, 0 Skip). *Đo thực tế: **1.522 PASS** / 0 Fail / 0 Skip (`795` Pure, `727` Integration); MCP-only: `94` Pure + `47` Integration.*

---

## 5. Nhật ký Thi hành (Đã hoàn tất 16.2)

### Key Decisions (`K`)

- **K1 — Ghim `ModelContextProtocol.AspNetCore` `2.4.1`** (stable mới nhất, target `net10.0`; kéo theo `ModelContextProtocol` 2.4.1 + `Microsoft.Extensions.AI.Abstractions` 10.11.0). Không thêm package nào khác.
- **K2 — Tool/Resource/Prompt là class `static`, DI qua method parameter** (`McpInvocationContext`, `McpWorkspaceReader`, `ITaskTriageService`, `TeamNexusDbContext`, `ILoggerFactory`, `CancellationToken`). SDK tài liệu hoá: "any parameter that can be satisfied by the IServiceProvider … will be resolved from the IServiceProvider rather than from the argument collection"; đồng thời tránh hẳn lỗi constructor-DI của `[McpServerToolType]` (issue #234).
- **K3 — Tool trả `string` JSON tự serialize** (`McpJson`, camelCase + bỏ null) thay vì POCO để SDK serialize: hợp đồng wire không phụ thuộc phiên bản SDK và mọi field đi ra đều nằm trong DTO tường minh (không thể vô tình lộ navigation/`UserId` mới).
- **K4 — Audit JSON-RPC tập trung** tại `McpServerOptions.Filters.Message.IncomingFilters` (`McpServerInstrumentation.AuditMessageFilter`): đọc `JsonRpcRequest.Method` + `Params["name"|"uri"]` (JsonNode) nạp `rpc_method`/`target_name`; `McpBearerAuthMiddleware` vẫn là nơi **duy nhất** ghi `mcp_audit_logs` (1 dòng/HTTP request).
- **K5 — `McpInvocationContext.OutcomeStatus`**: lỗi tool là HTTP 200 + `IsError`, nên trạng thái nghiệp vụ do tầng tool set và middleware dùng `OutcomeStatus ?? MapStatus(http)`; nhật ký ghi đúng `Denied`/`InvalidRequest`/`Failed` thay vì luôn "Succeeded".
- **K6 — `McpToolRunner`**: map `BoardModuleException.StatusCode` → trạng thái + mã lỗi (401/403→`Denied`, 404/400/409→`InvalidRequest`, 502→`Failed/ProviderError`, 503→`Failed/FeatureDisabled`), giữ `ScopeDenied`/`InsufficientRole` đã set; lỗi lạ → `Failed/InternalError` + message generic (không lộ connection string/stack); `McpException` và `OperationCanceledException` passthrough.
- **K7 — Scope gate**: 5 read tool + 5 resource + 3 prompt → `EnsureScope(read)`; 2 triage tool → `EnsureScope(triage)`.
- **K8 — Resolver**: `TN-<n>` phân giải qua `BoardTask.TaskNumber` + `Board.WorkspaceId` (unique trong workspace, không cần join `task_numbers`); GUID fallback; bảng/cột theo GUID hoặc tên (`lower(name) = lower(@p)` — tương đương `ILike` nhưng không bị wildcard); thành viên theo `persona_key`/GUID/display name, **không email**; lỗi kèm danh sách gợi ý.
- **K9 — RAG graceful**: `topK` clamp `1..8`; **không gọi embedding** khi workspace chưa có tài liệu `Ready` (trả `notice`); `EmbeddingProviderException` → `Failed/ProviderError` với message sạch.
- **K10 — Sanitizer**: che email/`tnx_mcp_…`/`Bearer …`; cắt mô tả 4.000, comment 800, chunk 1.500, title 200 (tính cả `…`); idempotent; giữ dấu tiếng Việt.
- **K11 — `McpWorkspaceReader` dùng chung** cho tool **và** resource (boards/overview/task/search/knowledge/summary/documents/pending) ⇒ hai kênh không thể trả hai sự thật khác nhau.
- **K12 — Prompt có builder thuần** (`BuildSprintHealthAudit`/`BuildTriageAndPlan`/`BuildInvestigateTask`) để Pure test kiểm chứng nội dung; attribute method chỉ gate scope + trả message.

### Intentional Deviations (`L`)

- **L1 — Không dùng `structuredContent`**: tool trả JSON trong `TextContent` (K3) để ổn định wire và bảo đảm redaction; 16.3 sẽ theo đúng khuôn này.
- **L2 — `McpProtocolEndpoints.cs` đã tồn tại từ 16.1**: 16.2 chỉ thay placeholder `501` bằng `MapMcp("/mcp")` (+ `RequireRateLimiting`), không tạo file mới và **không sửa `Program.cs`**.
- **L3 — Thêm 4 file hạ tầng ngoài danh sách task doc**: `McpJson`, `McpToolRunner`, `McpWorkspaceReader`, `McpServerInstrumentation` — gom guardrail/serialize/audit/đọc dùng chung để mọi entry point (kể cả 16.3) không phải copy-paste.
- **L4 — Test infra**: `McpTestHelpers` thêm `CallJsonRpcAsync`/`ReadJsonRpcAsync` (parse cả JSON và `text/event-stream`)/`InitializeAsync`/`TextOf`/`IsToolError`; `TestScenario.CreateTaskAsync` thêm `taskNumber`/`description` (tham số tuỳ chọn, tương thích ngược).
- **L5 — 7 assertion của 16.1 chuyển từ `501` sang `200`** (placeholder biến mất); audit kỳ vọng `RpcMethod="initialize"`, `Succeeded`, `ErrorCode=null`.
- **L6 — Resource `ai-actions/pending` bao gồm cả đề xuất scope `Task`** (xem BUG1) — đúng ý "hàng chờ của Quản lý" thay vì chỉ đề xuất cấp Board/Workspace.
- **L7 — `tools/list` assert đúng `7` tool**; 16.3 sẽ nâng thành `14` và cập nhật đúng một assertion.
- **L8 — Môi trường**: `dotnet add package` ghi lại `project.assets.json` của riêng project Ai; build `--no-restore` cho ra `deps.json` cũ ở test project ⇒ runtime `FileNotFoundException: ModelContextProtocol.Core`, khiến fixture báo DB "unavailable" và **toàn bộ 17 test bị SKIP** (xem BUG3).

### Bugs Caught (`BUG`)

- **BUG1 — Resource `ai-actions/pending` trả rỗng dù hàng chờ có đề xuất** (`Resources_ReturnSummaryBoardsTaskKnowledgeAndPendingActions` đỏ: "Sequence contains no elements").
  *Nguyên nhân:* predicate nhật ký chỉ gồm `entity_type = 'Board'` và `'Workspace'`; đề xuất của Agent/chat có `entity_type = 'Task'` nên bị bỏ sót — resource nói dối rằng không có gì chờ duyệt.
  *Khắc phục:* thêm nhánh `Task` với `EXISTS` kiểm tra task thuộc board của workspace; map `taskKey` vẫn hoạt động nhờ `taskNumbers`.
- **BUG2 — 3 test mới sai kỳ vọng, không phải lỗi sản phẩm**: `list_boards`/`boards` resource bị khóa theo workspace nên chỉ thấy 1 bảng (test kỳ vọng 2 — đã sửa thành `Single`), và `McpAuditLogs.SingleAsync()` trùng với dòng audit của `initialize` (đã lọc `TargetName == "triage_task_draft"`).
- **BUG3 — Toàn bộ Integration suite SKIP sau khi thêm package** (`FileNotFoundException: Could not load file or assembly 'ModelContextProtocol.Core'`, fixture báo DB unavailable).
  *Nguyên nhân:* build `--no-restore` với `deps.json` cũ của test project ⇒ assembly mới không được copy ra output; lỗi runtime bị fixture biến thành "skip" thay vì fail (đúng thiết kế D4 nhưng che mất nguyên nhân).
  *Khắc phục:* chạy `dotnet restore TeamNexus.sln` đầy đủ trước khi build; ghi lại thành quy trình bắt buộc trong nhật ký.
- **BUG4 — (môi trường, không phải mã)** `dotnet restore` có mạng làm lộ `NU1902/NU1903` của 2 gói **đã có từ trước** (Identity EF 10.0.10, Bcl.Cryptography 10.0.2). Không sửa trong 16.2 (ngoài phạm vi); khuyến nghị nâng patch ở một task phụ thuộc riêng để giữ gate `0 warning` khi chạy restore có audit.
