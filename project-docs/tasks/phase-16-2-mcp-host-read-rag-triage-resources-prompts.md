# Giai đoạn 16.2 — Stateless MCP Host, Phân giải `TN-123`, Read/RAG/Triage Tools, Resources & Prompts

> **Thuộc:** [Giai đoạn 16 — Stateless MCP Server có Giải trình](./phase-16-0-stateless-mcp-server-master-plan.md)
> **Tham chiếu thiết kế:** [`09-stateless-mcp-server-design.md`](../09-stateless-mcp-server-design.md) §2.4, §4.1, §4.2 (Nhóm A & B), §4.3 & §4.4.
> **Tiền đề:** Sub-phase `16.1` đã hoàn tất (Migration #17, Bearer Auth, `McpInvocationContext`, RateLimiter, `McpAuditWriter`).
> **Trạng thái:** ⏳ **CHƯA BẮT ĐẦU (`T16.2.1` → `T16.2.5`)**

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

- [ ] `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental` đạt **`0 Warning(s), 0 Error(s)`**.
- [ ] `POST /mcp` phản hồi chuẩn Streamable HTTP JSON-RPC 2.0 (tương thích MCP Inspector) với 0 session state trong RAM.
- [ ] Toàn bộ Pure & Integration tests của `16.1` + `16.2` + toàn bộ bộ test nền trước đó đều PASS 100% (0 Fail, 0 Skip).

---

## 5. Nhật ký Thi hành (Điền sau khi hoàn tất 16.2)

- **Key Decisions (`K`):** *(Chưa thi hành)*
- **Intentional Deviations (`L`):** *(Chưa thi hành)*
- **Bugs Caught (`BUG`):** *(Chưa thi hành)*
