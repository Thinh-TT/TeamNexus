# Giai đoạn 16.3 — Accountability Propose Tools (`Pending → Approve → Undo`) & Async ReAct Agent Execution

> **Thuộc:** [Giai đoạn 16 — Stateless MCP Server có Giải trình](./phase-16-0-stateless-mcp-server-master-plan.md)
> **Tham chiếu thiết kế:** [`09-stateless-mcp-server-design.md`](../09-stateless-mcp-server-design.md) §3.2, §4.2 (Nhóm C & D), §4.5 & §5.3.
> **Tiền đề:** Sub-phase `16.2` đã hoàn tất (`ModelContextProtocol.AspNetCore` Stateless Host, `McpEntityResolver`, `McpPayloadSanitizer`, 7 Read/RAG/Triage Tools, 5 Resources, 3 Prompts).
> **Trạng thái:** ✅ **HOÀN THÀNH (`T16.3.1` → `T16.3.5`)** — Append-Only `Source`/`SourceLabel` trên `AiActionLogResponse`, **5 Strict Accountability Propose Tools** (`Zero Direct Write`, `Pending → Approve → Undo`), **2 Async ReAct Agent Tools** (`execute_agent` + `Manager+`, quota 10 lượt/giờ). `tools/list` = **14**. Backend **1.571 tests PASS** (0 fail, 0 skip; +49 test mới: 28 Pure + 21 Integration). Không migration mới.

---

## 1. Mục tiêu của Sub-phase 16.3

1. Mở rộng Append-Only cho `AiActionLogResponse` (`string? Source = null, string? SourceLabel = null`) trích xuất tự động từ `basis_json` để giao diện duyệt AI hiển thị nguồn **`[MCP]`** mà không thay đổi schema bảng `ai_action_logs` và không phá vỡ tương thích ngược.
2. Triển khai **5 Strict Accountability Propose Tools** (`propose_create_subtasks`, `propose_update_task`, `propose_move_task`, `propose_task_comment`, `propose_knowledge_document`) bảo đảm **100% Zero Direct Write** — mọi thay đổi đều đi qua `AiActionService`, chờ Quản lý duyệt và hỗ trợ `Undo` 100%.
3. Triển khai **2 Async ReAct Agent Execution Tools** (`trigger_agent_run`, `get_agent_run_status`) đòi hỏi Scope `execute_agent` + Live Role `Manager+`, chạy bất đồng bộ qua `IAgentRunService` trên thẻ đã gán AI Persona mà không treo HTTP proxy.
4. Kiểm chứng tương thích tuyệt đối với 5 `IAiActionApplier` hiện hữu (tránh Pitfall P2 nested transaction & Pitfall T1 thiếu `SaveChangesAsync`) và phủ toàn diện bằng bộ Integration Tests E2E.

---

## 2. Danh sách Tasks Chi tiết (`T16.3.1` → `T16.3.5`)

### Task `T16.3.1` — Append-Only `Source`/`SourceLabel` trên `AiActionLogResponse` & Hỗ trợ `basis_json` MCP trong `AiActionService`

- **Files chỉnh sửa (`[MODIFY]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/DTOs/AiActionDtos.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/AiActionService.cs`
- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpBasisBuilder.cs`
- **Chi tiết thực hiện:**
  1. **Append-Only trên `AiActionLogResponse` (`AiActionDtos.cs`):**
     - Chỉ thêm ở **cuối danh sách tham số** với giá trị mặc định:
       ```csharp
       string? Source = null,
       string? SourceLabel = null
       ```
     - Không sửa, không đổi tên, không đảo thứ tự 14 trường hiện có.
  2. **Helper trích xuất nguồn (`AiActionService.cs`):**
     - Khi ánh xạ `AiActionLog → AiActionLogResponse` trong `ListAsync`, `ListForWorkspaceAsync`, và kết quả trả về của các hàm `Request*`: phân tích phòng thủ `log.BasisJson` (bọc `try/catch` không bao giờ ném ngoại lệ trên dữ liệu cũ). Nếu có `"source": "mcp"`, gán `Source = "mcp"` và `SourceLabel = tokenName ?? clientName ?? "MCP Client"`; ngược lại trả `null, null`.
  3. **Mở rộng an toàn `RequestCreateSubtasksAsync`:**
     - Giữ nguyên chữ ký `Task<AiActionLogResponse> RequestCreateSubtasksAsync(Guid boardId, ConfirmSmartSetupRequest request, Guid userId, CancellationToken ct = default)`.
     - Bổ sung overload mới (hoặc tham số tùy chọn phía sau `string? customBasisJson = null` trên interface/implementation mà không làm gãy bất kỳ caller/mock nào) để `propose_create_subtasks` truyền vào `basis_json` chuẩn nguồn MCP (vẫn bao gồm `descriptionExcerpt` & `descriptionLength` để tương thích với mọi UI cũ).
  4. **`McpBasisBuilder` & Kiểm soát trần `MaxPendingProposalsPerWorkspace`:**
     - Tạo JSON chuẩn hóa: `{ source: "mcp", tokenId, tokenName, tokenPrefix, toolName, clientName, rationale, descriptionExcerpt }`.
     - Helper kiểm tra số lượng bản ghi `ai_action_logs` đang ở trạng thái `Pending` có nguồn `mcp` trong workspace không vượt quá `McpOptions.MaxPendingProposalsPerWorkspace` (mặc định `25`; nếu vượt → ném `ConflictException` rõ ràng yêu cầu Quản lý duyệt bớt các đề xuất đang tồn đọng).

---

### Task `T16.3.2` — Triển khai 5 Strict Accountability Propose Tools (`McpAccountabilityTools`)

- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/Tools/McpAccountabilityTools.cs`
- **Chi tiết thực hiện:**
  - Mọi tool trong lớp này đều:
    1. Kiểm tra `ctx.EnsureScope(McpScopes.Propose)`.
    2. Kiểm tra trần `MaxPendingProposalsPerWorkspace`.
    3. Phân giải `boardRef` / `taskRef` / `columnRef` qua `McpEntityResolver` (khóa chặt theo `ctx.WorkspaceId`).
    4. Tạo `basisJson` qua `McpBasisBuilder` (bắt buộc `rationale` không rỗng, tối đa `500` ký tự).
    5. Gọi đúng phương thức `Request*` của `IAiActionService` với `userId = ctx.ActorUserId`.
    6. Ghi `ctx.LinkedAiActionLogId = log.Id` để `McpAuditWriter` lưu liên kết 1-1 trong `mcp_audit_logs.ai_action_log_id`.
    7. Trả về `McpProposalResult(log.Id, log.Status, log.Action, taskOrBoardKey, summary, reviewHint)`.
  - **5 Tools cụ thể:**
    1. **`propose_create_subtasks(boardRef, summary, tasks[], rationale)`** *(Live Role `Manager+`)*:
       - Giới hạn `1..10` thẻ con; ánh xạ `columnRef` nếu có; chuẩn hóa `priority`; gọi `IAiActionService.RequestCreateSubtasksAsync(...)`.
    2. **`propose_update_task(taskRef, title?, description?, priority?, dueDate?, rationale)`** *(Live Role `Member+`)*:
       - Yêu cầu ít nhất 1 trường thay đổi; chuẩn hóa `dueDate` về **UTC** (`Offset == TimeSpan.Zero`); dựng đúng snapshot schema mà `UpdateTaskFieldsApplier` đọc; gọi `IAiActionService.RequestUpdateTaskFieldsAsync(...)`.
    3. **`propose_move_task(taskRef, targetColumnRef, rationale)`** *(Live Role `Member+`)*:
       - Phân giải `targetColumnRef` trên cùng bảng với thẻ; dựng đúng snapshot schema mà `MoveTaskToColumnApplier` đọc; gọi `IAiActionService.RequestMoveTaskAsync(...)`.
    4. **`propose_task_comment(taskRef, contentMarkdown, rationale)`** *(Live Role `Member+`)*:
       - Chặn rỗng / giới hạn độ dài hợp lý (`<= 8.000` ký tự); dựng snapshot cho `PostCommentApplier`; gọi `IAiActionService.RequestChatCommentAsync(...)`.
    5. **`propose_knowledge_document(title, contentMarkdown, rationale)`** *(Live Role `Manager+`)*:
       - Validate `title` & `contentMarkdown` khớp đúng ràng buộc của `KnowledgeBaseService`; dựng snapshot cho `CreateKnowledgeDocumentApplier`; gọi `IAiActionService.RequestCreateKnowledgeDocumentAsync(...)`.

---

### Task `T16.3.3` — Triển khai 2 Async ReAct Agent Execution Tools (`McpAgentExecutionTools`)

- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/Tools/McpAgentExecutionTools.cs`
- **Chi tiết thực hiện:**
  1. **`trigger_agent_run(string taskRef, string? previousRunId = null)`:**
     - Kiểm tra **`ctx.EnsureScope(McpScopes.ExecuteAgent)`** và **`ctx.EnsureManagerRole()`**.
     - **Quota chống cạn ngân sách LLM (`Mcp:AgentTriggerPerHour = 10`):** Đếm số bản ghi trong `mcp_audit_logs` của `ctx.WorkspaceId` với `target_name == "trigger_agent_run"` và `status == "Succeeded"` trong 60 phút gần nhất; nếu `>= AgentTriggerPerHour` → từ chối bằng lỗi `AgentQuotaExceeded` (không khởi chạy).
     - Phân giải `taskRef` qua `McpEntityResolver`.
     - Kiểm tra rõ ràng thẻ đã được gán cho một thành viên `ai_agent` (nếu chưa → trả thông báo lỗi thân thiện tiếng Việt hướng dẫn Quản lý gán thẻ cho AI Persona trên TeamNexus trước; **tuyệt đối không tự ý đổi Assignee**).
     - Gọi **`IAgentRunService.StartAsync(task.Id, ctx.ActorUserId, parsedPreviousRunId, ct)`** → trả ngay lập tức `McpAgentRunStartedResult(run.Id, taskKey, personaKey, run.Status, guardrails)`.
  2. **`get_agent_run_status(string runId)`:**
     - Kiểm tra `ctx.EnsureScope(McpScopes.ExecuteAgent)` (hoặc cho phép `read`? Giữ đúng đặc tả `09` §4.2 Nhóm D: yêu cầu `execute_agent` — hoặc chấp nhận `execute_agent` hoặc `read` trên cùng workspace; chọn rõ **`execute_agent` hoặc `read`** miễn `run` thuộc đúng `ctx.WorkspaceId` để client đọc tiến độ dễ dàng trong khi chỉ `execute_agent` mới được khởi chạy!).
     - Xác minh `run` thuộc đúng `ctx.WorkspaceId` (chống cross-tenant IDOR).
     - Gọi `IAgentRunService.GetAsync(parsedRunId, ctx.ActorUserId, ct)` và tổng hợp trả về: `runId`, `taskKey`, `status`, `toolCallCount`, `totalTokens`, `toolTraceSummary` (tên tool + kết quả rút gọn đã sanitize), `clarificationQuestion`, `error`, và `pendingActionLogIds` (nếu Agent đã sinh đề xuất `PostComment`/`PostAttachment`).

---

### Task `T16.3.4` — Kiểm tra Ranh giới Giao dịch & Tương thích 5 `IAiActionApplier`

- **Files rà soát (`[VERIFY]` — chỉ chỉnh nếu phát hiện lệch schema snapshot):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Appliers/CreateSubtasksApplier.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Appliers/UpdateTaskFieldsApplier.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Appliers/MoveTaskToColumnApplier.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Appliers/PostCommentApplier.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Appliers/CreateKnowledgeDocumentApplier.cs`
- **Chi tiết thực hiện:**
  - Đối chiếu chính xác JSON property names (`camelCase`) của `after_snapshot` mà từng applier deserialize khi `ApproveAsync` và `UndoAsync`.
  - Xác nhận không có nested transaction (Pitfall P2) và `SaveChangesAsync` đúng chuẩn (Pitfall T1) khi duyệt & hoàn tác các `AiActionLog` được sinh từ `McpAccountabilityTools`.

---

### Task `T16.3.5` — Kiểm thử E2E Accountability & Async ReAct Agent (`McpAccountabilityAndAgentTests`)

- **Files tạo mới (`[NEW]`):**
  - `tests/TeamNexus.Api.Tests/Pure/Mcp/McpBasisBuilderTests.cs`
  - `tests/TeamNexus.Api.Tests/Integration/Mcp/McpAccountabilityAndAgentTests.cs`
- **Các ca kiểm thử bắt buộc:**
  - `tools/list` xác nhận đủ **14 MCP Tools** (5 Read/RAG + 2 Triage + 5 Propose + 2 Agent Execution).
  - **Zero Direct Write + Full Approve & Undo 100% E2E** cho từng tool trong 5 `propose_*` tools:
    1. Gọi `POST /mcp` (`tools/call` `propose_*`) → nhận `actionLogId` và `status == "Pending"`.
    2. Truy vấn DB trực tiếp xác nhận bảng nghiệp vụ (`tasks`, `task_comments`, `workspace_knowledge_documents`) **chưa hề thay đổi**.
    3. Xác nhận `GET /api/workspaces/{id}/ai-actions` trả bản ghi có `source == "mcp"` và `sourceLabel == "<Tên Token>"`.
    4. Xác nhận `mcp_audit_logs` ghi đúng `ai_action_log_id == actionLogId`.
    5. Quản lý gọi `POST /api/ai-actions/{actionLogId}/approve` → dữ liệu nghiệp vụ thay đổi chính xác.
    6. Quản lý gọi `POST /api/ai-actions/{actionLogId}/undo` → dữ liệu khôi phục 100% về nguyên trạng ban đầu.
  - **Bảo vệ phân quyền & giới hạn:**
    - Token chỉ có scope `read` gọi `propose_*` → bị chặn (`ScopeDenied`).
    - Token của `Member` (có scope `propose`) gọi `propose_update_task` → thành công `Pending`, nhưng gọi `propose_create_subtasks` hoặc `propose_knowledge_document` → bị từ chối (`403` / `ManagerRequired`).
    - Vượt `MaxPendingProposalsPerWorkspace` → từ chối với lỗi rõ ràng.
  - **Async ReAct Agent Execution:**
    - Gọi `trigger_agent_run` trên thẻ **chưa** gán AI Agent → bị từ chối rõ ràng, Assignee không đổi.
    - Gọi `trigger_agent_run` với token thiếu scope `execute_agent` → bị từ chối (`ScopeDenied`).
    - Gọi `trigger_agent_run` trên thẻ **đã gán** AI Persona với `FakeAiProvider` → trả ngay `Running` + `runId` → gọi `get_agent_run_status(runId)` xác nhận đọc được kết quả và không rò rỉ dữ liệu cross-workspace.

---

## 3. ⛔ KHÔNG được làm trong Sub-phase 16.3

- **KHÔNG** tạo bất kỳ MCP Tool nào gọi trực tiếp `ITaskService.CreateTaskAsync` / `UpdateTaskAsync` / `MoveTaskAsync` / `ICommentService.CreateAsync` mà bỏ qua `AiActionService`.
- **KHÔNG** tạo MCP Tool cho phép `approve_ai_action`, `reject_ai_action` hay `undo_ai_action` (quyền duyệt & hoàn tác thuộc độc quyền con người trên giao diện xác thực phiên người dùng).
- **KHÔNG** thay đổi vị trí hoặc xóa các tham số cũ của `AiActionLogResponse` (vi phạm Append-Only DTO Contract).
- **KHÔNG** chờ đồng bộ (`await` vòng lặp ReAct chạy xong) bên trong request `POST /mcp` của `trigger_agent_run`.
- **KHÔNG** tự động thay đổi Assignee của thẻ sang AI Agent bên trong `trigger_agent_run`.

---

## 4. Tiêu chí Nghiệm thu (Definition of Done — Sub-phase 16.3)

- [x] `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental` đạt **`0 Warning(s), 0 Error(s)`**. *Đo thực tế: `0/0` với `-p:NuGetAudit=false`; `dotnet restore` có mạng vẫn phát sinh `NU1902/NU1903` của 2 gói **có sẵn từ trước** (không liên quan 16.3, không chặn CI vì build dùng `--no-restore`).*
- [x] `tools/list` trả đủ **14 tools**, `resources/list` + templates đủ **5 resources**, `prompts/list` đủ **3 prompts**. *Test `ToolsList_ContainsAllFourteenTools` (16.2 suite) đã nâng từ 7 → 14.*
- [x] Toàn bộ 5 luồng `MCP Propose → Pending → Approve → Undo 100%` và luồng `MCP Trigger ReAct → Poll` PASS 100% trong `McpAccountabilityAndAgentTests` (**21 test**).
- [x] Toàn bộ Backend test suite (`Pure` + `Integration`) đạt **0 Fail, 0 Skip**. *Đo thực tế: **1.571 PASS** / 0 Fail / 0 Skip (`823` Pure, `748` Integration; MCP-only `190`: `122` Pure + `68` Integration).*

---

## 5. Nhật ký Thi hành (Đã hoàn tất 16.3)

### Key Decisions (`K`)

- **K1 — Append-Only đúng 2 trường cuối `AiActionLogResponse`** (`Source`, `SourceLabel`, mặc định `null`); không đụng `AiActionLogDetailResponse` (detail đã trả toàn bộ `basis`). Mọi caller/test/Flutter cũ vẫn compile và deserialize.
- **K2 — Trích nguồn tập trung tại `AiActionService.BuildResponse`** (một chỗ phủ list board/workspace và mọi `Request*`); parse basis phòng thủ, `source == "mcp"` (case-insensitive) ⇒ `SourceLabel = tokenName → clientName → "MCP Client"`; basis cũ/hỏng ⇒ `(null, null)`, không ném.
- **K3 — `McpBasisBuilder` dựng basis MCP** (`source/tokenId/tokenName/tokenPrefix/toolName/clientName/rationale` + extra). `RequestCreateSubtasksAsync` nhận thêm **tham số tuỳ chọn thứ 5** `string? basisJsonOverride = null` (sau `ct`, không gãy 2 caller hiện hữu) và **merge** lên legacy basis qua `MergeBasis` — giữ `descriptionExcerpt`/`descriptionLength`/`taskCount` cho UI cũ.
- **K4 — Snapshot dựng đúng schema applier** (đã đối chiếu từng applier): update 6 khoá (null = giữ nguyên, `description=""` = xoá), move `{taskId,columnId}`, comment `{taskId,content}`, knowledge `{title,content}`, subtasks = `ConfirmSmartSetupRequest` (assignee luôn null; mọi `columnRef` phải cùng một cột).
- **K5 — Trần đề xuất MCP**: đếm `ai_action_logs` `Pending` workspace-scoped (Board/Task/Workspace) rồi parse `basis.source` trong bộ nhớ (không phụ thuộc bản dịch `jsonb @>`); vượt `Mcp:MaxPendingProposalsPerWorkspace` ⇒ `ProposalCapReached`.
- **K6 — Sửa `McpToolRunner`**: `catch (McpException)` nay đặt `OutcomeStatus ??= InvalidRequest`, `LastErrorCode ??= "InvalidRequest"` — trước đó lỗi validate của tool bị audit ghi `Succeeded` (HTTP 200 + `IsError`).
- **K7 — Quota Agent**: đếm `mcp_audit_logs` `trigger_agent_run`/`Succeeded` trong 1 giờ; chạm `Mcp:AgentTriggerPerHour` ⇒ `AgentQuotaExceeded` và **không** gọi `StartAsync` (fail-open nếu audit fail-soft).
- **K8 — Pre-check Persona**: tự query assignee + `workspace_members.member_type='ai_agent'` để trả lỗi tiếng Việt nêu Persona và nhắc gán trên Web UI; **không tự đổi Assignee**.
- **K9 — `get_agent_run_status` yêu cầu `execute_agent`** (payload chứa tool trace/id nội bộ; §4.2 xếp Nhóm D dưới scope này), khóa cross-tenant qua `agent_runs.workspace_id`.
- **K10 — `dueDate` nhận `string?` ISO-8601**, tự parse + chuẩn hoá `.ToUniversalTime()` trước khi ghi snapshot (timestamptz sẽ ném nếu offset ≠ 0).
- **K11 — Role gate**: `propose_create_subtasks` & `propose_knowledge_document` ⇒ `EnsureManagerRole`; 3 tool còn lại Member+; `trigger_agent_run` ⇒ `execute_agent` + Manager+.
- **K12 — `ctx.LinkedAiActionLogId = log.Id`** ngay sau mỗi `Request*` ⇒ `mcp_audit_logs.ai_action_log_id` nối 1-1 với đề xuất; tool trả `McpProposalResult` JSON qua `McpJson`.

### Intentional Deviations (`L`)

- **L1 — Comment cap `4000`, không phải `8000`** như câu chữ §T16.3.2: khớp `CommentService.ValidateContent` + cột `task_comments.content varchar(4000)`; 8000 sẽ làm bước Approve trả 400.
- **L2 — `get_agent_run_status` chỉ `execute_agent`** (tài liệu để ngỏ “execute_agent hoặc read”) — least privilege, cùng token với `trigger`.
- **L3 — `pendingActionLogIds` là 0/1 phần tử** từ `agent_runs.ai_action_log_id` (một run chỉ sinh tối đa một output action).
- **L4 — Status/stop-reason trả nguyên giá trị server** (`Running | AwaitingClarification | AwaitingApproval | Completed | Failed`; `TokenBudget/Cancelled` là `StopReason`), không ép về danh sách trong tài liệu (không tồn tại trong enum).
- **L5 — Undo hành động TẠO tài liệu tri thức là no-op** (hành động → `Undone`, tài liệu vẫn `Pending`): đây là hợp đồng **có sẵn từ Giai đoạn 14.7** đã có test riêng (`Approve_WritesTheDocumentAndItsChunksInOneGoAndUndoSoftDeletesIt`); MCP tool không được mâu thuẫn với applier. “Undo 100%” của tài liệu = hoàn tác trạng thái hành động, không xoá dữ liệu người dùng chưa từng yêu cầu xoá.
- **L6 — Không tồn tại “token của Member”**: 16.1 chỉ cho Manager+ tạo token, nên test role gate được thực hiện bằng cách **hạ vai trò chủ token xuống Member sau khi tạo** — chính là kịch bản Live Role Check.
- **L7 — Test infra**: thêm `McpTestHelpers.CallToolAsync/ReadResourceAsync/ParseToolJson`; cập nhật 2 test 16.2 (`tools/list` 7→14; `McpToolRunner` pure test kỳ vọng `InvalidRequest`).
- **L8 — Không sửa frontend**: badge `[MCP]` trên `AiActionLogItem` thuộc 16.4 (backend đã sẵn `source`/`sourceLabel`).

### Bugs Caught (`BUG`)

- **BUG1 — Audit ghi “Succeeded” cho lỗi validate của tool** (phát hiện khi rà 16.2 trong bước lập kế hoạch 16.3): `McpToolRunner` rethrow `McpException` mà không đánh dấu trạng thái ⇒ mọi lỗi tham chiếu/quota/cap đều bị ghi thành công. Đã sửa (K6) và thêm 2 pure test.
- **BUG2 — Kỳ vọng sai về Undo tài liệu tri thức** (integration test đỏ): cho rằng Undo tạo tài liệu sẽ set `Deleted`. Codebase cố ý no-op (L5); test đã sửa để khẳng định đúng hợp đồng (`Undone` + tài liệu giữ `Pending`).
- **BUG3 — Test seed không đặt `Priority`** ⇒ kỳ vọng “khôi phục về High” sai (giá trị gốc là null). Sửa test để so với snapshot gốc thay vì hằng số.
- **BUG4 — Giả định “member token”** sai: token do Admin tạo nên tool-level Manager gate luôn pass. Sửa bằng cách hạ vai trò chủ token (L6).
- **Xác minh T16.3.4:** 5 `IAiActionApplier` không cần sửa — không nested transaction (P2), đường đi đều qua domain service hoặc có `SaveChangesAsync` riêng (T1, `CreateKnowledgeDocumentApplier`). E2E Approve/Undo là bằng chứng.
