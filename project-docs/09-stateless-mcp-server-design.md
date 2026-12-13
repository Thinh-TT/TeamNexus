# TeamNexus — Thiết kế Kỹ thuật Giai đoạn 16: Stateless MCP Server có Giải trình

> **Tài liệu thứ 09 của `project-docs/`.** Đặc tả kiến trúc kỹ thuật, giao thức **Model Context Protocol (MCP) Streamable HTTP không trạng thái**, mô hình xác thực & phân quyền, danh mục Tools/Resources/Prompts, lược đồ CSDL, giao diện quản trị và kế hoạch kiểm thử cho **Giai đoạn 16** (điều chỉnh lộ trình hiện hành: *Ứng dụng Di động Flutter* ở **Giai đoạn 18**, sau Giai đoạn 17 QA/Vòng Sơ loại).
>
> **Trạng thái:** 📐 **ĐÃ CHỐT QUYẾT ĐỊNH KIẾN TRÚC (ADR LOCKED — Sẵn sàng triển khai)**
>
> **Tài liệu liên quan:** [`01-system-specification.md`](01-system-specification.md) · [`02-tech-stack-decisions.md`](02-tech-stack-decisions.md) · [`03-roadmap.md`](03-roadmap.md) · [`04-database-design.md`](04-database-design.md) · [`06-adjust-and-upgrade-with-jev.md`](06-adjust-and-upgrade-with-jev.md) · [`07-external-integrations-design.md`](07-external-integrations-design.md) · [`08-model-cascading-and-knowledge-distillation.md`](08-model-cascading-and-knowledge-distillation.md).

---

## 1. BỐI CẢNH, MỤC TIÊU & CÁC QUYẾT ĐỊNH KIẾN TRÚC (ADRs)

### 1.1. Bối cảnh & Bước nhảy Kiến trúc: Từ "AI Nội bộ" sang "Nền tảng Agentic AI Hai chiều"
Qua các giai đoạn `1` → `15.6`, TeamNexus đã hoàn thiện trọn vẹn chiều **AI nội bộ (Internal AI)**:
- Kiến trúc **Hybrid AI** kết hợp **System 1** (TypeSafe Jev 1.13 + **ONNX INT8 Model Cascading & Knowledge Distillation** ở Giai đoạn 15.6) và **System 2** (DeepSeek LLM).
- Đội ngũ **4 AI Personas** (`general`, `scrum_master`, `tech_lead`, `qa_security`) cùng vòng lặp **7 công cụ ReAct** và bộ nhớ ngữ nghĩa **Workspace RAG (`pgvector` HNSW)**.
- **Lớp Giải trình AI (`Accountability Layer`)** bảo đảm mọi thay đổi dữ liệu đều qua `Pending → Approve/Reject → Undo 100%`.

Tuy nhiên, lập trình viên và nhóm phát triển phần mềm hiện đại không chỉ làm việc trên trình duyệt Web — họ dành phần lớn thời gian trong các **AI IDE / AI Client bên ngoài** (Cursor, Claude Desktop, VS Code Copilot, Antigravity…). Để đưa TeamNexus thành một **nền tảng điều phối Agentic AI hai chiều (AI-Native & Agent-Ready)**, **Giai đoạn 16** bổ sung phân hệ **Stateless MCP Server**:
1. **Mở cửa ngữ cảnh có kiểm soát:** Cho phép bất kỳ MCP Client chuẩn nào truy vấn trực tiếp bảng Kanban (`TN-123`), tìm kiếm tri thức dự án qua **`pgvector` RAG**, và gọi tầng phân loại siêu tốc **Hybrid AI (ONNX Cascade + Jev)**.
2. **Ủy quyền thực thi có giải trình (Accountable External Delegation):** Cho phép AI Client bên ngoài đề xuất tách việc, cập nhật thẻ, chuyển cột, bình luận kỹ thuật, nạp tri thức hoặc kích hoạt **ReAct Agent Executor nội bộ** — nhưng **tuyệt đối không có quyền ghi thẳng vào CSDL nghiệp vụ**; mọi đề xuất thay đổi đều đi qua `AiActionService` (`Pending → Approve → Undo 100%`).
3. **Vận hành Cloud-Native không trạng thái (Stateless Streamable HTTP):** Không duy trì session trong RAM máy chủ, chịu được cơ chế *cold-start* của Render Docker container, đi qua Cloudflare Reverse Proxy không cần sticky session và sẵn sàng mở rộng theo chiều ngang.

### 1.2. Phạm vi Bao gồm & Loại trừ (Scope Boundaries)
- **Trong phạm vi (In-Scope):**
  - MCP Server chuẩn **Streamable HTTP (`Stateless = true`)** xây dựng bằng SDK chính thức **`ModelContextProtocol.AspNetCore`** trên `.NET 10`, đặt trọn trong `TeamNexus.Modules.Ai`.
  - Xác thực **Workspace-scoped API Token** (`Bearer tnx_mcp_...`), kiểm toán đầy đủ qua `mcp_audit_logs`, chống lạm dụng bằng `RateLimiter` và giới hạn kích thước request body.
  - **Full MCP Suite:** Đầy đủ **14 MCP Tools** (Read, RAG, Hybrid AI Triage, Strict Accountability Propose, Async ReAct Agent Execution), **5 MCP Resources** (`teamnexus://workspace/...`) và **3 MCP Prompts**.
  - Giao diện quản trị **MCP Server** trên Web SPA (tạo/thu hồi token, bảng Audit Log, 1-click Copy JSON Config cho 4 AI IDE phổ biến) và huy hiệu nguồn **`[MCP]`** tại màn hình duyệt `AiActionLog`.
- **Ngoài phạm vi có chủ đích (Out-of-Scope):**
  - Không triển khai giao thức `stdio` local binary hoặc legacy HTTP+SSE có trạng thái (`Mcp-Session-Id`).
  - Không xây dựng OAuth 2.1 Authorization Server / Dynamic Client Registration (lựa chọn Workspace API Token giúp bảo mật theo tenant rõ ràng, thu hồi tức thời và tương thích 100% với mọi MCP Client hiện nay).
  - Không cho phép External Agent tự ý phê duyệt (`Approve`), hoàn tác (`Undo`), xóa cứng dữ liệu hoặc thay đổi cài đặt bảo mật/thành viên của Workspace.

### 1.3. Bảng Quyết định Kiến trúc Cốt lõi (ADRs đã chốt)

| Mã ADR | Chủ đề | Quyết định Kỹ thuật đã Chốt | Lý do & Đánh đổi |
| :---: | :--- | :--- | :--- |
| **ADR-MCP-01** | Giao thức & Thư viện | Sử dụng SDK chính thức **`ModelContextProtocol.AspNetCore`** với **`options.Stateless = true`** trên `.NET 10` (Streamable HTTP, endpoint `POST /mcp`). | Bảo đảm tương thích chuẩn MCP spec với Claude Desktop, Cursor, VS Code, Antigravity & MCP Inspector; tận dụng `HttpContext.RequestServices` per-request khớp nguyên bản với `TeamNexusDbContext`. |
| **ADR-MCP-02** | Ranh giới Module | Đặt toàn bộ mã nguồn MCP trong **`TeamNexus.Modules.Ai`** (giữ nguyên bất biến 4 modules: `Auth`, `Board`, `Ai`, `Reporting`), giao tiếp một chiều `Ai → Board`. | Tuân thủ chặt chẽ kiến trúc Modular Monolith của TeamNexus; không tạo project thứ 5 hay phá vỡ chiều phụ thuộc. |
| **ADR-MCP-03** | Xác thực & Phạm vi | **Workspace-scoped API Token** dạng `Bearer tnx_mcp_<prefix>_<secret>`, chỉ lưu mã băm **`SHA-256`** + `token_prefix`, hiển thị plaintext **duy nhất 1 lần** khi tạo, gắn chặt 1 `workspace_id` và tập **Scopes** (`read`, `triage`, `propose`, `execute_agent`). | Thu nhỏ tối đa *blast radius* (1 token = 1 workspace), thu hồi tức thời, cấu hình siêu gọn trên mọi IDE; tái sử dụng mô hình bảo mật đã kiểm chứng từ Giai đoạn 11 & 15. |
| **ADR-MCP-04** | Giải trình & Danh tính | **100% Strict Human-in-the-Loop:** Mọi thao tác ghi qua MCP đều tạo bản ghi `AiActionLog` trạng thái **`Pending`** (chờ Quản lý `Approve` và hỗ trợ `Undo 100%`), gắn `requested_by_user_id = token.CreatedByUserId` kèm metadata nguồn MCP trong `basis_json`. | Bảo vệ tuyệt đối bất biến *"AI không bao giờ tự ý ghi thẳng vào bảng nghiệp vụ"*; kiểm tra quyền thực tế của chủ sở hữu token tại thời điểm gọi để chặn leo thang đặc quyền. |
| **ADR-MCP-05** | Bề mặt MCP | Triển khai **Full MCP Suite**: **Tools** (Read + `pgvector` RAG + ONNX/Jev Cascade + Propose + Async ReAct Trigger) + **Resources** (Read-only URI) + **Prompts** mẫu. | Thể hiện làm chủ toàn diện chuẩn MCP (không chỉ viết wrapper CRUD), đồng thời phô diễn trọn bộ tài sản công nghệ AI lõi của TeamNexus. |
| **ADR-MCP-06** | Định danh & Chống rò rỉ | Ưu tiên định danh thân thiện **`TN-123`** (và tên Bảng) cho cả tham số vào lẫn kết quả trả về (vẫn hỗ trợ fallback GUID); lọc bỏ triệt để email thành viên, bí mật tích hợp và UUID dư thừa. | Giảm mạnh lỗi ảo giác UUID của LLM bên ngoài, tận dụng hạ tầng `task_numbers` từ Giai đoạn 15 và nguyên tắc chống rò rỉ định danh từ Giai đoạn 14.6. |
| **ADR-MCP-07** | Thực thi ReAct từ xa | Tool `trigger_agent_run` chạy **bất đồng bộ (Async Start + Poll)**, đòi hỏi Scope riêng **`execute_agent`** + quyền `Manager+`, chỉ chạy trên thẻ đã gán AI Agent (không tự đổi Assignee), trả ngay `runId` kèm tool `get_agent_run_status`. | Không bao giờ treo HTTP request 3–5 phút qua Render/Cloudflare proxy; tái sử dụng toàn bộ PostgreSQL advisory lock và guardrail `15 tool-calls / 5 phút / 50k tokens` của `AgentRunOrchestrator`. |
| **ADR-MCP-08** | CSDL, Audit & Lộ trình | **1 Migration mới (#17 `Phase16StatelessMcpServer`)** gồm **2 bảng** (`workspace_mcp_tokens`, `mcp_audit_logs`) + ASP.NET Core `RateLimiter` per-token + giới hạn body `128 KB`. Định vị là **Giai đoạn 16** (đẩy Flutter sang **Giai đoạn 18** sau Giai đoạn 17 QA/Vòng Sơ loại) kèm đầy đủ UI quản trị Web. | Đủ nhẹ về schema (`35 → 37` bảng) nhưng có đủ bằng chứng kiểm toán trực quan trên Web UI phục vụ trình diễn và kiểm định an toàn. |

---

## 2. KIẾN TRÚC TỔNG THỂ & TÍCH HỢP MODULAR MONOLITH

### 2.1. Sơ đồ Kiến trúc Tổng thể

```mermaid
flowchart LR
  subgraph Clients["AI Clients & IDEs bên ngoài"]
    CUR["Cursor / VS Code Copilot"]
    CLD["Claude Desktop / Antigravity"]
    INS["MCP Inspector / CI Harness"]
  end

  subgraph Edge["Biên HTTP — TeamNexus.Api (POST /mcp)"]
    BL["Body Size Guard<br/>(Max 128 KB)"]
    AUTH["McpBearerAuthMiddleware<br/>(SHA-256 Lookup + Live Role Check)"]
    RL["ASP.NET Core RateLimiter<br/>(Per-Token Partition)"]
    SDK["ModelContextProtocol.AspNetCore<br/>(Stateless Streamable HTTP)"]
  end

  subgraph McpLayer["TeamNexus.Modules.Ai — Services/Mcp/"]
    CTX["McpInvocationContext<br/>(Scoped per HTTP Request)"]
    RES["McpEntityResolver<br/>(TN-123 / Board Name → Entity)"]
    SAN["McpPayloadSanitizer<br/>(Chống lộ Email / Secret)"]
    AUD["McpAuditFilter & Writer<br/>(mcp_audit_logs)"]
    TOOLS["MCP Tools (14)"]
    RSRC["MCP Resources (5)"]
    PRMP["MCP Prompts (3)"]
  end

  subgraph Core["Dịch vụ Nghiệp vụ & AI Hiện hữu"]
    BRD["Board Ports<br/>(IBoardService, ITaskService, ITaskSearchService)"]
    RAG["WorkspaceKnowledgeStore<br/>(pgvector HNSW + Embeddings)"]
    JEV["TaskTriageService<br/>(ONNX INT8 Cascade + Jev 1.13)"]
    ACT["AiActionService<br/>(Accountability: Pending → Approve → Undo)"]
    AGT["AgentRunOrchestrator<br/>(Async ReAct 7 Tools + Guardrails)"]
  end

  subgraph Storage["PostgreSQL 18 + pgvector & Real-time"]
    DB[("37 bảng vật lý<br/>(+workspace_mcp_tokens, +mcp_audit_logs)")]
    SIG["SignalR BoardHub<br/>(Chỉ phát khi Manager Approve)"]
  end

  Clients -->|"HTTPS POST /mcp<br/>Authorization: Bearer tnx_mcp_..."| BL
  BL --> AUTH --> RL --> SDK
  SDK --> CTX
  CTX --> TOOLS & RSRC & PRMP
  TOOLS & RSRC --> RES & SAN
  TOOLS & RSRC & PRMP -.->|"Ghi vết mọi lượt gọi"| AUD --> DB
  TOOLS & RSRC --> BRD & RAG & JEV
  TOOLS -->|"Mọi thao tác ghi"| ACT --> DB
  TOOLS -->|"Scope: execute_agent"| AGT --> DB
  ACT -.->|"Khi Quản lý bấm Approve/Undo"| SIG
```

### 2.2. Tách biệt Pipeline HTTP trong `TeamNexus.Api/Program.cs`
Để không làm ảnh hưởng đến cơ chế bảo vệ Cookie/CSRF của giao diện SPA (`/api/*`) hay cơ chế HMAC của GitHub Webhook (`/api/webhooks/github/*`), endpoint MCP được tách riêng thành một nhánh đường dẫn rõ ràng:

| Nhánh Route | Cơ chế Xác thực | CSRF Filter | CORS Policy | Giới hạn Body |
|---|---|---|---|---|
| `/api/*` (Web SPA & Token Management) | JWT trong `HttpOnly Cookie` | **Bắt buộc** (`AntiforgeryValidationEndpointFilter`) | `WebFrontend` (`AllowCredentials`) | Mặc định Kestrel |
| `/api/webhooks/github/{token}` | `HMAC-SHA256` trên raw body | Bỏ qua (`.AllowAnonymous()`) | Không áp dụng | `256 KB` |
| **`/mcp` (Stateless MCP Server)** | **Bearer API Token (`tnx_mcp_...`)** | **Bỏ qua** (stateless header auth, không đọc Cookie) | Không cần `AllowCredentials` (chỉ nhận server/IDE client) | **`128 KB` (`131.072` bytes)** |

> [!IMPORTANT]
> **Không chấp nhận Cookie tại `/mcp`:** `McpBearerAuthMiddleware` chỉ đọc header `Authorization: Bearer ...` và **tuyệt đối không** fallback sang JWT Cookie của trình duyệt. Điều này triệt tiêu hoàn toàn nguy cơ tấn công CSRF chéo trang (*Cross-Site Request Forgery*) nhắm vào endpoint MCP.

### 2.3. Cấu trúc Mã nguồn trong `TeamNexus.Modules.Ai`
Giữ nguyên 4 modules nghiệp vụ; toàn bộ mã nguồn MCP được tổ chức gọn gàng trong `TeamNexus.Modules.Ai` và 2 entity mới trong `TeamNexus.Persistence`:

```text
src/TeamNexus.Persistence/
  Data/Entities/
    WorkspaceMcpToken.cs                 // Entity quản lý MCP API Token theo Workspace
    McpAuditLog.cs                       // Entity append-only ghi vết lượt gọi MCP
  Data/Configurations/
    WorkspaceMcpTokenConfiguration.cs    // Mapping snake_case, unique token_hash, CHECK constraints
    McpAuditLogConfiguration.cs          // Mapping snake_case, keyset index (workspace_id, created_at DESC)
  Migrations/
    *_Phase16StatelessMcpServer.cs       // Migration #17

src/Modules/Ai/TeamNexus.Modules.Ai/
  Options/
    McpOptions.cs                        // Enabled, PublicEndpointUrl, MaxRequestBodyBytes, RateLimit, RetentionDays
  DTOs/Mcp/
    McpTokenDtos.cs                      // CreateMcpTokenRequest, CreateMcpTokenResponse (plainToken 1 lần), McpTokenResponse
    McpAuditDtos.cs                      // McpAuditLogResponse, McpAuditPageResponse
    McpToolDtos.cs                       // Structured response records gọn, ưu tiên TN-123, không PII
  Services/Mcp/
    McpScopes.cs                         // Hằng số & validator cho 4 scopes: read, triage, propose, execute_agent
    McpTokenFormat.cs                    // Sinh token tnx_mcp_<prefix>_<secret>, băm SHA-256, so sánh FixedTimeEquals
    WorkspaceMcpTokenService.cs          // CRUD + Revoke token (Manager+), kiểm tra quyền sở hữu
    McpInvocationContext.cs              // Scoped context lưu WorkspaceId, TokenId, ActorUserId, Scopes, ClientInfo
    McpAuthValidator.cs                  // Xác thực Bearer token + Live Workspace Membership & Role check
    McpEntityResolver.cs                 // Phân giải TN-123 / tên Bảng / fallback GUID khóa chặt theo WorkspaceId
    McpPayloadSanitizer.cs               // Lọc email, secret, cắt độ dài payload an toàn cho context window
    McpAuditWriter.cs                    // Ghi nhận mcp_audit_logs fail-soft (không làm hỏng luồng chính nếu log lỗi)
    McpAuditRetentionRunner.cs           // Scoped runner dọn dẹp mcp_audit_logs quá hạn (mặc định 90 ngày)
    McpAuditRetentionBackgroundService.cs// Thin BackgroundService gọi McpAuditRetentionRunner định kỳ
    Tools/
      McpWorkspaceReadTools.cs           // list_boards, get_board_overview, search_tasks, get_task_detail, search_workspace_knowledge
      McpHybridAiTools.cs                // triage_task_draft, suggest_task_assignees
      McpAccountabilityTools.cs          // propose_create_subtasks, propose_update_task, propose_move_task, propose_task_comment, propose_knowledge_document
      McpAgentExecutionTools.cs          // trigger_agent_run, get_agent_run_status
    Resources/
      McpWorkspaceResources.cs           // 5 Read-only URI resources (teamnexus://workspace/...)
    Prompts/
      McpWorkflowPrompts.cs              // 3 Prompt templates (sprint_health_audit, triage_and_plan_task, investigate_task_with_rag)
  Endpoints/
    McpProtocolEndpoints.cs              // Đăng ký MapMcp("/mcp") + Body Limit + Bearer Auth + RateLimiter + Audit Filter
    McpTokenEndpoints.cs                 // REST API quản trị Token & Audit Log trong Cài đặt Workspace
```

### 2.4. Cấu hình SDK `ModelContextProtocol.AspNetCore` (Stateless Mode)
Gói NuGet bổ sung duy nhất ở backend (`TeamNexus.Modules.Ai.csproj`): `ModelContextProtocol.AspNetCore` (kéo theo core `ModelContextProtocol`).

```csharp
// Trong AiModule.AddAiModule(...)
services.AddMcpServer(options =>
    {
        options.ServerInfo = new()
        {
            Name = "TeamNexus MCP Server",
            Version = "1.0.0"
        };
    })
    .WithHttpTransport(httpOptions =>
    {
        // Bắt buộc Stateless: không giữ Mcp-Session-Id trong RAM, dùng trực tiếp
        // HttpContext.RequestServices cho mọi Scoped service (TeamNexusDbContext, AiActionService...).
        httpOptions.Stateless = true;
    })
    .WithToolsFromAssembly(typeof(AiModule).Assembly)
    .WithResourcesFromAssembly(typeof(AiModule).Assembly)
    .WithPromptsFromAssembly(typeof(AiModule).Assembly);
```

> [!TIP]
> **Ghi vết Audit tập trung (Cross-Cutting Audit):** Thay vì lặp lại logic đo thời gian và ghi `mcp_audit_logs` trong từng tool, sử dụng MCP Server Filter (hoặc Middleware bọc `POST /mcp` kết hợp `McpInvocationContext`) để ghi nhận tự động `rpc_method`, `tool_or_resource_name`, `latency_ms`, `status`, `error_code` và `ai_action_log_id` (nếu tool tạo proposal) với độ phủ 100%.

---

## 3. MÔ HÌNH XÁC THỰC, PHÂN QUYỀN & PHÒNG THỦ BẢO MẬT

### 3.1. Cấu trúc & Vòng đời Workspace API Token
- **Định dạng Token:** `tnx_mcp_<prefix8>_<secret43>`
  - `tnx_mcp_`: tiền tố nhận diện tĩnh (giúp các công cụ secret scanning trên GitHub tự động phát hiện nếu lập trình viên lỡ commit nhầm).
  - `<prefix8>`: 8 ký tự base36/hex đầu tiên lưu dạng rõ (`token_prefix`) để hiển thị nhận diện trên UI (`tnx_mcp_7f3a9c12••••••••`).
  - `<secret43>`: 32 byte ngẫu nhiên sinh bằng `RandomNumberGenerator.GetBytes(32)` mã hóa Base64Url (độ phức tạp 256-bit).
- **Lưu trữ An toàn:**
  - Chỉ lưu **`token_hash`** = `SHA-256(UTF8(fullToken))` dạng chuỗi hex 64 ký tự (không lưu plaintext, không mã hóa hai chiều vì máy chủ không bao giờ cần giải mã lại token).
  - Khi xác thực: tính `SHA-256` của Bearer token gửi lên → tra cứu theo chỉ mục duy nhất `uq_workspace_mcp_tokens_hash` → đối chiếu bổ sung bằng `CryptographicOperations.FixedTimeEquals`.
  - Chuỗi `plainToken` chỉ xuất hiện **đúng 1 lần** trong phản hồi `201 Created` của `POST /api/workspaces/{workspaceId}/integrations/mcp/tokens`.
- **Thu hồi & Hết hạn:**
  - Quản lý (`Admin` / `Manager`) có thể thu hồi tức thời (`revoked_at = now`).
  - Hỗ trợ chọn hạn dùng khi tạo (`7 ngày`, `30 ngày`, `90 ngày`, hoặc `null` không hết hạn — mặc định khuyến nghị `30 ngày`).
  - Cập nhật `last_used_at` theo kiểu *throttled write* (chỉ cập nhật tối đa 1 lần mỗi 60 giây để tránh ghi khóa dòng DB liên tục khi client gọi nhiều tool liên tiếp).

### 3.2. Hệ thống 4 Scopes & Ma trận Kiểm tra Quyền Kép (Live Effective RBAC)
Một lượt gọi MCP chỉ được thực thi khi thỏa mãn **đồng thời cả 3 điều kiện**:
1. **Token hợp lệ:** Chưa bị thu hồi (`revoked_at IS NULL`), chưa hết hạn (`expires_at IS NULL OR expires_at > now`), `Mcp:Enabled == true`.
2. **Đủ Scope của Token:** `allowed_scopes` chứa scope yêu cầu của tool/resource.
3. **Quyền thực tế hiện hành (Live Role Check) của người tạo Token:** Tra cứu lại `workspace_members` của `(token.WorkspaceId, token.CreatedByUserId)` tại thời điểm gọi. Nếu người tạo đã bị xóa khỏi workspace, workspace bị xóa mềm, hoặc vai trò đã bị hạ xuống thấp hơn ngưỡng yêu cầu → từ chối ngay (`403 Forbidden`).

| Scope | Khả năng cho phép | Workspace Role tối thiểu của chủ Token | Ghi dữ liệu trực tiếp? |
| :--- | :--- | :---: | :---: |
| **`read`** | Gọi các Tools đọc bảng/thẻ/`pgvector` RAG, đọc toàn bộ 5 Resources, đọc 3 Prompts | `Member+` | Không |
| **`triage`** | Gọi `triage_task_draft` (ONNX Cascade + Jev) và `suggest_task_assignees` | `Member+` | Không (Read-only inference) |
| **`propose`** | Tạo đề xuất `Pending` trong `ai_action_logs` (`CreateSubtasks`, `UpdateTaskFields`, `MoveTaskToColumn`, `PostComment`, `CreateKnowledgeDocument`) | `Member+` *(riêng `CreateSubtasks` & `CreateKnowledgeDocument` tuân thủ đúng rule hiện có: **`Manager+`**)* | **Không** (100% `Pending → Approve/Undo`) |
| **`execute_agent`** | Kích hoạt & theo dõi lượt chạy ReAct `AgentRunOrchestrator` trên thẻ đã gán AI Agent | **`Manager+`** (khớp `IAgentRunService.StartAsync`) | **Không** (đầu ra của Agent vẫn tạo `Pending` `PostComment`/`PostAttachment`) |

> [!WARNING]
> **Chặn Tài khoản Hệ thống & AI Agent:** Chỉ thành viên con người (`member_type = 'human'` và `users.is_system = false`) giữ vai trò `Admin` hoặc `Manager` mới được phép tạo/quản lý MCP Token. Khi duyệt đề xuất `Pending` do MCP gửi lên, Quản lý sử dụng phiên đăng nhập Web thông thường — MCP Token **không bao giờ** có tool `approve_ai_action` hay `undo_ai_action`.

### 3.3. Ma trận Phòng thủ Mối đe dọa (Security Threat Model)

| Mối đe dọa | Cơ chế Phòng thủ cụ thể trong Thiết kế |
|---|---|
| **Lộ API Token ra ngoài / Commit nhầm lên Git** | Tiền tố chuẩn `tnx_mcp_`, chỉ lưu hash `SHA-256`, khóa cứng 1 `workspace_id`, phân tách Scope tối thiểu (Principle of Least Privilege), thu hồi 1-click tức thời trên Web UI. |
| **Lệch quyền sau khi nhân sự rời nhóm (Orphaned Token)** | Kiểm tra **Live Membership & Role** trên `workspace_members` ở mỗi request; khi nhân sự bị xóa khỏi workspace hoặc giáng quyền, token mất hiệu lực ngay lập tức mà không cần chờ thu hồi thủ công. |
| **External Agent bị Prompt Injection tìm cách phá hoại dữ liệu** | Mọi tool ghi đều **100% Strict Human-in-the-Loop** (`Pending` trong `ai_action_logs`); không tồn tại tool xóa bảng/thẻ hay tự duyệt; giới hạn số lượng đề xuất `Pending` mở đồng thời (ví dụ tối đa `25` pending/workspace từ nguồn MCP). |
| **Tấn công DoS / Cạn kiệt ngân sách LLM & Embedding** | `RateLimiter` theo `token_id`: mặc định **`60` req/phút** chung, **`15` req/phút** cho `triage`/RAG embedding, và tối đa **`10` lượt/giờ** cho `execute_agent`; giới hạn body request cứng **`128 KB`** (`413 Payload Too Large`); kế thừa trọn vẹn guardrail ReAct (`15 tool-calls / 5 phút / 50.000 tokens`). |
| **Rò rỉ PII (Email) & Bí mật Tích hợp ra LLM bên thứ ba** | `McpPayloadSanitizer` loại bỏ hoàn toàn trường `email`, `password_hash`, `secret_ciphertext`, `webhook_url`, `token_hash` khỏi mọi phản hồi MCP; mọi người dùng chỉ hiển thị `displayName` + `role` + `memberType`. |
| **Cross-Tenant IDOR (Đoán GUID/TN-Key của Workspace khác)** | `McpEntityResolver` luôn ép mệnh đề `WHERE workspace_id = @tokenWorkspaceId` ở tầng truy vấn SQL; bất kỳ ID/Key nào không thuộc workspace của token đều trả lỗi `NotFound` đồng nhất. |

---

## 4. ĐẶC TẢ ĐẦY ĐỦ BỀ MẶT GIAO THỨC MCP (FULL MCP SUITE)

### 4.1. Chiến lược Định danh Thân thiện (`McpEntityResolver`)
Để khắc phục điểm yếu phổ biến của LLM bên ngoài là dễ gõ sai hoặc ảo giác UUID 36 ký tự, toàn bộ giao diện MCP áp dụng chuẩn định danh thân thiện:
- **Thẻ công việc (`taskRef`):** Nhận ưu tiên định dạng **`TN-123`** (không phân biệt hoa/thường, tái sử dụng `TaskKeyParser` + tra cứu bảng `task_numbers(workspace_id, task_number)`), đồng thời hỗ trợ fallback GUID hợp lệ thuộc đúng workspace.
- **Bảng (`boardRef`):** Nhận tên bảng chính xác (case-insensitive, trim) hoặc GUID bảng thuộc workspace; nếu trùng tên hoặc không thấy, trả lỗi rõ ràng kèm danh sách gợi ý tên bảng hợp lệ.
- **Cột (`columnRef`):** Nhận tên cột trong bảng đó (ví dụ `"Đang làm"`, `"In Review"`, `"Done"`) hoặc GUID cột.
- **Thành viên (`assigneeRef`):** Nhận `displayName` chính xác hoặc `personaKey` (`tech_lead`, `qa_security`, `scrum_master`, `general`) — **không bao giờ** nhận hay trả về địa chỉ email.
- **Chuẩn hóa Đầu ra:** Mọi DTO trả về cho MCP Client đều đặt `taskKey: "TN-123"` ở đầu, loại bỏ các trường kỹ thuật dư thừa để tiết kiệm token context window của AI Client.

### 4.2. Danh mục 14 MCP Tools Chuẩn hóa

#### Nhóm A — Read & Semantic RAG (Scope: `read` · Role: `Member+`)

| # | Tên MCP Tool | Tham số chính (JSON Schema) | Chức năng & Dịch vụ Nội bộ tái sử dụng |
|:-:|---|---|---|
| 1 | **`list_boards`** | *(không bắt buộc)* | Liệt kê các bảng trong workspace kèm số lượng thẻ, danh sách cột và cờ đặc biệt (`isDone`, `isInReview`, `isClarification`). Gọi `IBoardService`. |
| 2 | **`get_board_overview`** | `boardRef` *(required)* | Trả tóm tắt cấu trúc bảng theo từng cột, số thẻ quá hạn, thẻ ưu tiên cao/khẩn cấp và danh sách thẻ tóm gọn (`TN-123`, tiêu đề, cột, ưu tiên, hạn chót, người phụ trách). |
| 3 | **`search_tasks`** | `query?`, `boardRef?`, `priority?`, `isCompleted?`, `overdueOnly?`, `limit?` *(1..25, default 10)* | Tìm kiếm & lọc thẻ xuyên bảng (hỗ trợ tìm thẳng theo `TN-123` hoặc từ khóa). Tái sử dụng `ITaskSearchService` (Phase 12). |
| 4 | **`get_task_detail`** | `taskRef` *(required: `TN-123` hoặc GUID)* | Đọc đầy đủ chi tiết thẻ: mô tả Markdown, nhãn, hạn chót, người phụ trách, tối đa 15 bình luận gần nhất (đã lọc PII), và danh sách liên kết GitHub PR/Issue (`task_external_links`). |
| 5 | **`search_workspace_knowledge`** | `query` *(required)*, `topK?` *(1..8, default 5)* | **Truy vấn Semantic RAG (`pgvector` HNSW):** Nhúng câu hỏi qua `IEmbeddingProvider` và truy xuất các đoạn tri thức gần nhất qua `IWorkspaceKnowledgeStore.GetTopChunksAsync` kèm tiêu đề tài liệu nguồn. |

#### Nhóm B — Hybrid AI System-1 & ONNX Cascade (Scope: `triage` · Role: `Member+`)

| # | Tên MCP Tool | Tham số chính (JSON Schema) | Chức năng & Dịch vụ Nội bộ tái sử dụng |
|:-:|---|---|---|
| 6 | **`triage_task_draft`** | `boardRef` *(required)*, `title` *(required)*, `description?` | Gọi **`ITaskTriageService.TriageAsync`** (chạy qua `CascadingJevDecisionProvider` — ONNX INT8 cục bộ `<100ms` hoặc escalate lên Jev Cloud). Trả về `domain`, `workType`, `priority`, độ tin cậy, nhánh `ConfidenceRouting` (`DirectAssign`/`OfferChoices`/`ManualRequired`) và **`decisionSource`** (`cascade-local`, `cascade-cloud`, `local`, `fake`). |
| 7 | **`suggest_task_assignees`** | `taskRef` *(required)* | Gọi **`ITaskTriageService.SuggestAssigneesAsync`** để xếp hạng ứng viên phù hợp nhất dựa trên kỹ năng (`skills`), khối lượng WIP hiện tại và `capacity_weight` mà không lộ email thành viên. |

#### Nhóm C — Strict Accountability Proposals (Scope: `propose` · 100% `Pending → Approve/Undo`)

Mọi tool trong nhóm này đều ghi `basis_json` có cấu trúc chuẩn chứa nguồn MCP (`source: "mcp"`, `tokenId`, `tokenName`, `tokenPrefix`, `toolName`, `clientName`, `rationale`) và trả về `{ actionLogId, status: "Pending", action, summary, reviewUrlHint }` — **tuyệt đối không sửa bảng nghiệp vụ cho tới khi Quản lý phê duyệt**.

| # | Tên MCP Tool | Tham số chính (JSON Schema) | Role tối thiểu | Ánh xạ `AiActionType` & Applier sẵn có |
|:-:|---|---|:---:|---|
| 8 | **`propose_create_subtasks`** | `boardRef`, `summary`, `tasks[]` *(title, description?, priority?, labels?, columnRef?)*, `rationale` | `Manager+` | `AiActionTypes.CreateSubtasks` → `CreateSubtasksApplier` (tối đa 10 thẻ/đề xuất) |
| 9 | **`propose_update_task`** | `taskRef`, `title?`, `description?`, `priority?`, `dueDate?` *(UTC ISO-8601)*, `rationale` | `Member+` | `AiActionTypes.UpdateTaskFields` → `UpdateTaskFieldsApplier` |
| 10 | **`propose_move_task`** | `taskRef`, `targetColumnRef`, `rationale` | `Member+` | `AiActionTypes.MoveTaskToColumn` → `MoveTaskToColumnApplier` |
| 11 | **`propose_task_comment`** | `taskRef`, `contentMarkdown`, `rationale` | `Member+` | `AiActionTypes.PostComment` → `PostCommentApplier` (qua `RequestChatCommentAsync`) |
| 12 | **`propose_knowledge_document`** | `title`, `contentMarkdown`, `rationale` | `Manager+` | `AiActionTypes.CreateKnowledgeDocument` → `CreateKnowledgeDocumentApplier` (sau khi Manager duyệt mới cắt chunk & nhúng `pgvector`) |

#### Nhóm D — Async ReAct Agent Execution (Scope: `execute_agent` · Role: `Manager+`)

| # | Tên MCP Tool | Tham số chính (JSON Schema) | Chức năng & Guardrails |
|:-:|---|---|---|
| 13 | **`trigger_agent_run`** | `taskRef` *(required)*, `previousRunId?` *(dùng khi chạy lại sau clarification)* | Gọi trực tiếp **`IAgentRunService.StartAsync`**. Chỉ chấp nhận thẻ **đã được gán cho một AI Agent Persona** (`general`, `scrum_master`, `tech_lead`, `qa_security`); trả về ngay lập tức `{ runId, taskKey, personaKey, status: "Running", guardrails: { maxToolCalls: 15, timeoutSeconds: 300, maxTokens: 50000 } }`. Tôn trọng khóa chống chạy chồng PostgreSQL advisory lock (`409 Conflict` nếu đang chạy). |
| 14 | **`get_agent_run_status`** | `runId` *(required: GUID)* | Gọi **`IAgentRunService.GetAsync`**. Trả trạng thái (`Running`, `Completed`, `WaitingClarification`, `Failed`, `BudgetExceeded`, `Cancelled`), tóm tắt `toolCallTrace` (tên tool + kết quả rút gọn), số token tiêu thụ, câu hỏi làm rõ (nếu có) và danh sách `pendingActionLogIds` mà Agent đã tạo ra trong Lớp Giải trình. |

### 4.3. Danh mục 5 MCP Resources (Read-only URIs — Scope: `read`)

| # | Resource URI / Template | MIME Type | Nội dung cung cấp |
|:-:|---|:-:|---|
| 1 | `teamnexus://workspace/summary` | `application/json` | Thông tin workspace, **Project Health Score (`0–100`)**, tổng số bảng/thẻ quá hạn/sắp đến hạn, danh sách AI Personas đã kích hoạt và chế độ Jev hiện hành (`Cloud` / `Cascade` / `LocalOnly`). |
| 2 | `teamnexus://workspace/boards` | `application/json` | Sơ đồ đầy đủ các bảng và cột kèm cờ `isDone`, `isInReview`, `isClarification` để client biết chính xác cột đích trước khi đề xuất chuyển thẻ. |
| 3 | `teamnexus://workspace/tasks/{taskKey}` | `application/json` | Snapshot đầy đủ của thẻ theo mã `TN-123` (mô tả, trạng thái, bình luận sạch PII, liên kết GitHub PR/Issue). |
| 4 | `teamnexus://workspace/knowledge/documents` | `application/json` | Danh mục tài liệu tri thức trong Kho RAG (`title`, `status`: `Ready`/`Pending`/`Failed`, `chunkCount`, `updatedAt`). |
| 5 | `teamnexus://workspace/ai-actions/pending` | `application/json` | Danh sách tối đa 20 đề xuất `Pending` gần nhất đang chờ Quản lý phê duyệt trong Lớp Giải trình (giúp External Agent tránh gửi đề xuất trùng lặp). |

### 4.4. Danh mục 3 MCP Prompts (Workflow Templates — Scope: `read`)

| # | Tên Prompt | Tham số | Quy trình hướng dẫn External AI Client |
|:-:|---|---|---|
| 1 | **`sprint_health_audit`** | `boardRef?` | Đọc `teamnexus://workspace/summary` + `get_board_overview` + `search_tasks(overdueOnly: true)` → đối chiếu quy chuẩn trong `search_workspace_knowledge` → lập báo cáo điểm nghẽn và gợi ý các đề xuất cải thiện cần gửi qua `propose_*`. |
| 2 | **`triage_and_plan_task`** | `boardRef`, `featureGoal` | Gọi `search_workspace_knowledge` lấy bối cảnh kiến trúc → gọi `triage_task_draft` lấy phân loại hệ thống 1 (ONNX/Jev) → phân rã thành 3–6 sub-tasks rõ tiêu chí nghiệm thu → gửi 1 đề xuất duy nhất qua `propose_create_subtasks` (nhắc rõ cần Quản lý phê duyệt). |
| 3 | **`investigate_task_with_rag`** | `taskRef` | Đọc `get_task_detail(taskRef)` → truy vấn `search_workspace_knowledge` theo ngữ cảnh thẻ → tổng hợp phân tích nguyên nhân/hướng cài đặt → dùng `propose_task_comment` để gửi bình luận kỹ thuật vào hàng chờ duyệt. |

### 4.5. Luồng Tương tác Đầu-Cuối (Sequence Diagram)

```mermaid
sequenceDiagram
  autonumber
  actor Dev as Lập trình viên (trong Cursor / Antigravity)
  participant IDE as External AI Client (MCP)
  participant MCP as TeamNexus Stateless MCP<br/>(POST /mcp)
  participant RAG as pgvector RAG &<br/>ONNX Cascade (System 1)
  participant ACT as AiActionService<br/>(Accountability Layer)
  actor Mgr as Quản lý (Web UI)
  participant HUB as SignalR BoardHub

  Dev->>IDE: "Phân tích TN-42 theo tài liệu kiến trúc và tách subtask giúp tôi"
  IDE->>MCP: POST /mcp tools/call get_task_detail(taskRef="TN-42")
  MCP-->>IDE: Chi tiết thẻ TN-42 (sạch PII) + ghi mcp_audit_logs
  IDE->>MCP: POST /mcp tools/call search_workspace_knowledge(query="...")
  MCP->>RAG: Embedding + CosineDistance HNSW (<=>)
  RAG-->>MCP: Top-5 đoạn tri thức dự án
  MCP-->>IDE: Ngữ cảnh RAG
  IDE->>MCP: POST /mcp tools/call triage_task_draft(boardRef, title, desc)
  MCP->>RAG: ONNX INT8 Local Student (<100ms, $0) / Jev Cascade
  RAG-->>MCP: Domain, WorkType, Priority, Confidence, decisionSource="cascade-local"
  MCP-->>IDE: Kết quả Triage
  IDE->>MCP: POST /mcp tools/call propose_create_subtasks(boardRef, tasks[], rationale)
  MCP->>ACT: Tạo AiActionLog (Status = Pending, basis.source = "mcp")
  ACT-->>MCP: actionLogId + Status = Pending
  MCP-->>IDE: Đã ghi nhận đề xuất chờ Quản lý phê duyệt (chưa ghi DB nghiệp vụ)
  Note over Mgr: Quản lý thấy đề xuất mới có badge [MCP · Cursor Dev] trên Web UI
  Mgr->>ACT: Bấm "Phê duyệt (Approve)"
  ACT->>HUB: Tạo thẻ thật (TN-43..TN-46) + phát SignalR real-time
  Note over Mgr: Có thể bấm "Hoàn tác (Undo)" bất cứ lúc nào để khôi phục 100%
```

---

## 5. THIẾT KẾ CƠ SỞ DỮ LIỆU (MIGRATION #17: `Phase16StatelessMcpServer`)

Giai đoạn 16 bổ sung **1 Migration EF Core mới (#17)** thêm đúng **2 bảng vật lý** (`35 → 37` bảng), không chỉnh sửa bất kỳ bảng lõi nào của Kanban hay AI hiện hữu.

### 5.1. Bảng `workspace_mcp_tokens`
Lưu trữ danh sách API Token cấp Workspace phục vụ xác thực Stateless MCP.

| Cột (`snake_case`) | Kiểu PostgreSQL | Ràng buộc & Ghi chú |
|---|---|---|
| `id` | `uuid` | `PRIMARY KEY` |
| `workspace_id` | `uuid` | `NOT NULL`, FK → `workspaces(id)` `ON DELETE CASCADE` |
| `created_by_user_id` | `uuid` | `NOT NULL`, FK → `users(id)` `ON DELETE RESTRICT` |
| `name` | `varchar(100)` | `NOT NULL` (tên gợi nhớ, vd: *"Cursor — Dev Backend"*) |
| `token_prefix` | `varchar(24)` | `NOT NULL` (vd: `tnx_mcp_7f3a9c12`, dùng để hiển thị nhận diện) |
| `token_hash` | `varchar(64)` | `NOT NULL`, `UNIQUE` (`uq_workspace_mcp_tokens_hash` — mã băm SHA-256 hex) |
| `allowed_scopes` | `jsonb` | `NOT NULL` (mảng chuỗi hợp lệ từ `["read","triage","propose","execute_agent"]`) |
| `expires_at` | `timestamptz` | `NULL` (chuẩn hóa UTC; `NULL` = không hết hạn) |
| `last_used_at` | `timestamptz` | `NULL` (cập nhật throttled mỗi ≥ 60s) |
| `revoked_at` | `timestamptz` | `NULL` (`NOT NULL` = đã thu hồi ngay lập tức) |
| `revoked_by_user_id` | `uuid` | `NULL`, FK → `users(id)` `ON DELETE SET NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

- **Chỉ mục:**
  - `uq_workspace_mcp_tokens_hash` (`UNIQUE (token_hash)`) — tối ưu tra cứu xác thực $O(\log n)$ trên mỗi request `/mcp`.
  - `ix_workspace_mcp_tokens_workspace_created` (`(workspace_id, created_at DESC)`) — phục vụ trang quản trị token.

### 5.2. Bảng `mcp_audit_logs`
Bảng ghi vết append-only lưu lịch sử mọi lượt gọi MCP (dọn dẹp định kỳ theo `Mcp:AuditRetentionDays = 90` bằng `McpAuditRetentionRunner`). **Tuyệt đối không lưu** plaintext token, tham số nhạy cảm hay nội dung PII đầy đủ.

| Cột (`snake_case`) | Kiểu PostgreSQL | Ràng buộc & Ghi chú |
|---|---|---|
| `id` | `uuid` | `PRIMARY KEY` |
| `workspace_id` | `uuid` | `NOT NULL`, FK → `workspaces(id)` `ON DELETE CASCADE` |
| `token_id` | `uuid` | `NULL`, FK → `workspace_mcp_tokens(id)` `ON DELETE SET NULL` |
| `token_name_snapshot` | `varchar(100)` | `NOT NULL` (giữ lại tên token ngay cả khi token đã bị xóa) |
| `actor_user_id` | `uuid` | `NOT NULL`, FK → `users(id)` `ON DELETE RESTRICT` |
| `rpc_method` | `varchar(64)` | `NOT NULL` (vd: `tools/call`, `resources/read`, `prompts/get`, `tools/list`) |
| `target_name` | `varchar(128)` | `NULL` (tên tool, URI resource hoặc tên prompt) |
| `client_name` | `varchar(100)` | `NULL` (trích từ header `X-MCP-Client-Name` hoặc `User-Agent` rút gọn) |
| `status` | `varchar(24)` | `NOT NULL`, `CHECK (status IN ('Succeeded','Denied','InvalidRequest','RateLimited','Failed'))` |
| `error_code` | `varchar(64)` | `NULL` (mã lỗi ngắn gọn, vd: `ScopeDenied`, `TaskNotFound`, `AgentNotAssigned`) |
| `latency_ms` | `integer` | `NOT NULL`, `CHECK (latency_ms >= 0)` |
| `ai_action_log_id` | `uuid` | `NULL`, FK → `ai_action_logs(id)` `ON DELETE SET NULL` (liên kết trực tiếp đề xuất `Pending` được sinh ra) |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

- **Chỉ mục:**
  - `ix_mcp_audit_logs_workspace_keyset` (`(workspace_id, created_at DESC, id DESC)`) — phân trang keyset cho UI Nhật ký MCP.
  - `ix_mcp_audit_logs_created_at` (`(created_at)`) — tối ưu xóa lô của `McpAuditRetentionRunner`.

> [!NOTE]
> **Lưu ý EF Core Global Query Filter (Pitfall T6):** `Workspace` có bộ lọc xóa mềm (`deleted_at == null`). Do `WorkspaceMcpToken` và `McpAuditLog` trỏ bắt buộc tới `Workspace`, cần cấu hình matching query filter hoặc kiểm tra cấu hình navigation tương ứng giống `WorkspaceWebhookEndpoint` để bảo đảm build `0 Warning(s)` (không phát sinh cảnh báo `EF10622`).

### 5.3. Mở rộng DTO theo Quy tắc Append-Only (`AiActionLogResponse`)
Để giao diện Web hiển thị huy hiệu nguồn **`[MCP]`** trên danh sách Lịch sử AI mà không phá vỡ hợp đồng DTO với các bài test cũ hoặc ứng dụng Flutter (Giai đoạn 18), chỉ **bổ sung 2 trường tùy chọn ở cuối record**:

```csharp
public sealed record AiActionLogResponse(
    Guid Id,
    string Action,
    string EntityType,
    Guid? EntityId,
    string Status,
    Guid RequestedByUserId,
    string? RequestedByName,
    Guid? DecidedByUserId,
    string? DecidedByName,
    DateTimeOffset? DecidedAt,
    string? DecisionNote,
    int TaskCount,
    DateTimeOffset CreatedAt,
    DateTimeOffset UpdatedAt,
    string? Source = null,       // Append-Only: "mcp" | null
    string? SourceLabel = null); // Append-Only: vd "Cursor — Dev Backend"
```
Giá trị `Source` và `SourceLabel` được trích xuất nhẹ từ cột `basis_json` sẵn có trên `ai_action_logs` (không cần thêm cột mới lên `ai_action_logs`).

---

## 6. HỢP ĐỒNG API QUẢN TRỊ & GIAO DIỆN NGƯỜI DÙNG (WEB SPA)

### 6.1. Điểm cuối Giao thức MCP (`McpProtocolEndpoints.cs`)
- **Route:** `POST /mcp` (và các phản hồi Streamable HTTP tương thích chuẩn SDK).
- **Mã lỗi HTTP / JSON-RPC chuẩn hóa:**
  - `401 Unauthorized`: Thiếu header `Authorization: Bearer ...`, token sai, đã bị thu hồi hoặc đã hết hạn.
  - `403 Forbidden`: Chủ sở hữu token không còn quyền trong workspace (hoặc lỗi JSON-RPC Tool Error `ScopeDenied` khi thiếu scope cho tool cụ thể).
  - `413 Payload Too Large`: Request body vượt `128 KB`.
  - `429 Too Many Requests`: Vượt hạn mức `RateLimiter` kèm header `Retry-After`.
  - `503 Service Unavailable`: Khi cấu hình `Mcp:Enabled = false`.

### 6.2. Điểm cuối Quản trị Token & Audit (`McpTokenEndpoints.cs` — Cookie Auth + CSRF + `Manager+`)

| Phương thức | Đường dẫn (Route) | Mô tả chức năng |
| :---: |---|---|
| `GET` | `/api/workspaces/{workspaceId:guid}/integrations/mcp/tokens` | Liệt kê toàn bộ MCP Tokens của Workspace (chỉ trả `tokenPrefix`, `allowedScopes`, `lastUsedAt`, `expiresAt`, `revokedAt`, `createdByName` — **không bao giờ** trả `tokenHash` hay plaintext) kèm `publicMcpEndpointUrl`. |
| `POST` | `/api/workspaces/{workspaceId:guid}/integrations/mcp/tokens` | Tạo mới MCP Token (`name`, `allowedScopes`, `expiresInDays?`). Trả `201 Created` chứa **`plainToken` duy nhất 1 lần** và cấu hình kết nối gợi ý. |
| `POST` | `/api/workspaces/{workspaceId:guid}/integrations/mcp/tokens/{tokenId:guid}/revoke` | Thu hồi ngay lập tức Token (`revoked_at = now`). Idempotent (`409` nếu đã thu hồi). |
| `DELETE` | `/api/workspaces/{workspaceId:guid}/integrations/mcp/tokens/{tokenId:guid}` | Xóa bản ghi token đã thu hồi khỏi danh sách (giữ nguyên các bản ghi `mcp_audit_logs` với `token_id = null` và `token_name_snapshot`). |
| `GET` | `/api/workspaces/{workspaceId:guid}/integrations/mcp/audit-logs` | Truy vấn lịch sử gọi MCP phân trang keyset (`?take=30&cursor=...&status=...&tokenId=...`). |

### 6.3. Thiết kế Giao diện Web (Luminous Enterprise v4.2 — Ant Design v6)
1. **Trang Cài đặt Workspace → Mục mới "MCP Server (AI Clients)" (`McpServerSection.tsx`):**
   - Đặt cùng khu vực tích hợp với `OutboundWebhooksSection` và `GitHubIntegrationSection` (không tạo trang rời thừa thãi).
   - **Thẻ Trạng thái & Địa chỉ Endpoint:** Hiển thị URL `https://api.teamnexus.cloud/mcp` bằng phông `JetBrains Mono` (`var(--tn-font-mono)`) kèm nút sao chép nhanh và huy hiệu trạng thái `Stateless Streamable HTTP`.
   - **Quản lý API Tokens:** Bảng danh sách token hiển thị tên, `tokenPrefix`, các thẻ Tag màu ngữ nghĩa cho từng Scope (`read`, `triage`, `propose`, `execute_agent`), lần dùng gần nhất, hạn dùng và nút **Thu hồi**.
   - **Hộp thoại Tạo Token & Cài đặt nhanh 1-Click:**
     - Bước 1: Nhập tên, tích chọn Scopes (hiển thị mô tả rõ từng quyền; cảnh báo màu hổ phách khi bật `execute_agent`) và thời hạn.
     - Bước 2 (Sau khi tạo): Hiển thị khung Alert cảnh báo *"Khóa API chỉ hiển thị một lần duy nhất"*, nút sao chép `plainToken`, và **4 Tab Copy JSON Config** điền sẵn URL + Token cho:
       - **Cursor** (`.cursor/mcp.json`)
       - **Claude Desktop** (`claude_desktop_config.json`)
       - **VS Code Copilot** (`.vscode/mcp.json`)
       - **Antigravity** (`mcp_config.json`)
   - **Bảng Nhật ký Kiểm toán MCP (`Audit Logs`):** Hiển thị thời gian, tên Token, Client, Method/Tool (`JetBrains Mono`), độ trễ (`ms`), Tag trạng thái (`Thành công`, `Bị từ chối`, `Quá giới hạn`, `Lỗi`) và nút liên kết mở thẳng chi tiết `AiActionLog` nếu lượt gọi tạo ra đề xuất `Pending`.
2. **Huy hiệu Nguồn `[MCP]` trong Giao diện Phê duyệt AI (`AiActionHistory` / `AiActionDrawer`):**
   - Khi `action.source === 'mcp'`, hiển thị Tag màu tím Electric Violet (`#7c3aed`) **`MCP`** (`whiteSpace: 'nowrap'`, `flexShrink: 0`) kèm Tooltip hiển thị tên Token (`sourceLabel`) để Quản lý phân biệt rõ đề xuất đến từ AI nội bộ hay AI IDE bên ngoài trước khi bấm **Phê duyệt** hoặc **Hoàn tác**.

#### Ví dụ Mẫu Cấu hình JSON xuất ra cho AI IDE (1-Click Copy)
```json
{
  "mcpServers": {
    "teamnexus": {
      "url": "https://api.teamnexus.cloud/mcp",
      "headers": {
        "Authorization": "Bearer tnx_mcp_7f3a9c12_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx",
        "X-MCP-Client-Name": "Cursor"
      }
    }
  }
}
```

---

## 7. CẤU HÌNH VẬN HÀNH, KIỂM THỬ & LỘ TRÌNH TRIỂN KHAI

### 7.1. Cấu hình Môi trường (`McpOptions`)

| Khóa cấu hình (`appsettings` / Env) | Giá trị mặc định | Ý nghĩa |
|---|---|---|
| `Mcp:Enabled` | `true` | Công tắc bật/tắt toàn cục endpoint `/mcp` (trả `503` khi `false`) |
| `Mcp:PublicEndpointUrl` | `https://api.teamnexus.cloud/mcp` | URL hiển thị trong Web UI & JSON Config Snippets |
| `Mcp:MaxRequestBodyBytes` | `131072` (`128 KB`) | Giới hạn kích thước payload JSON-RPC đầu vào |
| `Mcp:RateLimitPerMinute` | `60` | Số lượt gọi `/mcp` tối đa mỗi phút trên mỗi `token_id` |
| `Mcp:AgentTriggerPerHour` | `10` | Số lượt gọi `trigger_agent_run` tối đa mỗi giờ trên mỗi workspace qua MCP |
| `Mcp:MaxPendingProposalsPerWorkspace` | `25` | Số đề xuất `Pending` nguồn MCP tối đa tồn tại đồng thời |
| `Mcp:AuditRetentionDays` | `90` | Số ngày lưu trữ bản ghi trong `mcp_audit_logs` |

### 7.2. Chiến lược Kiểm thử Tự động (0 Warning · 0 Fail · 0 Skip)
Toàn bộ kiểm thử chạy hoàn toàn ngoại tuyến nhờ cơ chế **Offline Fakes** (`FakeAiProvider`, `FakeJevDecisionProvider`, `FakeEmbeddingProvider`) đã có sẵn:
- **Backend Pure Unit Tests (`Pure/Mcp/`):**
  - `McpTokenFormatTests`: kiểm tra định dạng tiền tố, entropy, tính tất định SHA-256 và so sánh hằng thời gian.
  - `McpScopePolicyTests`: kiểm tra ma trận Scope × Workspace Role (bao gồm hạ cấp vai trò & tài khoản hệ thống).
  - `McpPayloadSanitizerTests`: bảo đảm 0% rò rỉ email, UUID dư thừa và secret.
  - `McpPromptBuilderTests`: kiểm tra sinh đầy đủ 3 MCP Prompts.
- **Backend Integration Tests (`Integration/Mcp/` — chạy trên `pgvector/pgvector:pg18`):**
  - Quản trị Token CRUD + hiển thị plaintext đúng 1 lần + thu hồi tức thời + chặn truy cập cross-workspace (`404`).
  - Giao thức **JSON-RPC 2.0 thực qua `POST /mcp`**: `tools/list` (đủ 14 tools), `resources/list` (đủ 5 resources), `prompts/list` (đủ 3 prompts).
  - Kịch bản Read + `pgvector` RAG (`search_workspace_knowledge`) + ONNX/Jev Cascade (`triage_task_draft` trả về `decisionSource`).
  - Kịch bản **Strict Accountability E2E**: gọi `propose_create_subtasks` / `propose_move_task` → xác nhận bảng `tasks` **chưa bị sửa đổi** → xác nhận `ai_action_logs` có bản ghi `Pending` mang `source = "mcp"` → Quản lý gọi `Approve` → dữ liệu thay đổi → Quản lý gọi `Undo` → khôi phục 100%.
  - Kịch bản **Async ReAct Agent**: gọi `trigger_agent_run` trên thẻ đã gán Persona → trả ngay `Running` + `runId` → gọi `get_agent_run_status` → từ chối nếu thẻ chưa gán Agent hoặc thiếu scope `execute_agent`.
  - Kịch bản bảo mật: `401` sai/thu hồi/hết hạn token, `403` thành viên bị xóa khỏi workspace, `413` body > `128 KB`, `429` vượt RateLimiter, và xác minh ghi đầy đủ `mcp_audit_logs` + chạy `McpAuditRetentionRunner`.
- **Frontend Tests (`Vitest`):**
  - Kiểm thử `McpServerSection` (tạo token, cảnh báo hiển thị 1 lần, chuyển 4 tab Copy JSON Config, thu hồi token, phân trang bảng Audit Logs).
  - Kiểm thử hiển thị badge **`MCP`** trên `AiActionHistory` với fixture cũ (`source = undefined`) và fixture mới (`source = "mcp"`).

### 7.3. Lộ trình Triển khai Đề xuất (Giai đoạn 16 — 4 Track)

| Track | Nội dung chính | Tiêu chí Hoàn thành (DoD) |
| :---: | :--- | :--- |
| **16.1** | **Schema, Token Auth & Guardrails:** Migration #17 (`workspace_mcp_tokens`, `mcp_audit_logs`), `WorkspaceMcpTokenService`, `McpTokenEndpoints`, `McpBearerAuthMiddleware`, `RateLimiter`, `McpAuditWriter` & `McpAuditRetentionRunner`. | Build `0 Warning`, `has-pending-model-changes` sạch, Pure + Integration test CRUD Token & Auth `401/403/413/429` PASS. |
| **16.2** | **Stateless MCP Host, Read, RAG, Triage, Resources & Prompts:** Tích hợp `ModelContextProtocol.AspNetCore` (`Stateless = true`), `McpEntityResolver`, `McpPayloadSanitizer`, 7 Read/Triage Tools, 5 Resources và 3 Prompts. | Gọi thành công `POST /mcp` từ Integration Test & MCP Inspector; trả `TN-123`, `pgvector` RAG và `decisionSource` ONNX Cascade chính xác. |
| **16.3** | **Accountability Propose Tools & Async ReAct Trigger:** 5 Propose Tools qua `AiActionService` + 2 Async Agent Execution Tools (`trigger_agent_run`, `get_agent_run_status`) + Append-Only `Source`/`SourceLabel` trên `AiActionLogResponse`. | E2E `MCP Propose → Pending → Approve → Undo 100%` và `MCP Trigger ReAct → Poll` PASS; không sửa trực tiếp bảng nghiệp vụ. |
| **16.4** | **Frontend UI, Kiểm thử E2E Thực chiến & Cập nhật Roadmap:** `McpServerSection.tsx` (Token, 4-IDE Copy Config, Audit Logs), badge `[MCP]` trên AI Action UI, kiểm chứng kết nối thật từ Cursor / Antigravity / MCP Inspector, cập nhật `03-roadmap.md` & CI baseline. | `oxlint` 0/0, `tsc -b` 0, `npm test` & `dotnet test` 100% PASS, demo mượt trên `api.teamnexus.cloud/mcp`. |

---

## 8. KỊCH BẢN TRÌNH DIỄN ĐỈNH ĐIỂM (3 PHÚT — HỘI ĐỒNG BẢNG D)

Kịch bản trình diễn trực tiếp (*Live Demo*) nhằm thể hiện trọn vẹn chuỗi giá trị công nghệ AI độc bản của TeamNexus mà không phụ thuộc vào thao tác thủ công rườm rà:

1. **Phút 0:00 – 0:45 (Kết nối Stateless MCP trong 10 giây):**
   - Mở Cài đặt Workspace trên `app.teamnexus.cloud` → tạo 1 MCP Token mới (chọn `read`, `triage`, `propose`, `execute_agent`), nhấn **Copy JSON Config** và dán vào **Antigravity / Cursor**.
   - Nhấn mạnh với Hội đồng: *"Không cài đặt binary cục bộ, không giữ session trong RAM, khóa chặt theo 1 workspace và thu hồi tức thời."*
2. **Phút 0:45 – 1:45 (Hội tụ 3 trụ cột AI qua 1 câu lệnh tự nhiên trong IDE):**
   - Lập trình viên gõ trong IDE: *"Đọc thẻ TN-12, đối chiếu tài liệu kiến trúc trong TeamNexus, phân loại mức độ ưu tiên và đề xuất chia nhỏ 3 subtask."*
   - Trực tiếp cho Hội đồng thấy IDE tự động gọi chuỗi 4 MCP Tools:
     1. `get_task_detail("TN-12")`
     2. `search_workspace_knowledge(...)` (**`pgvector` HNSW RAG**)
     3. `triage_task_draft(...)` (**ONNX INT8 Model Cascading `<100ms`, chi phí `$0`**)
     4. `propose_create_subtasks(...)` (**trả về `Pending`, chưa sửa DB!**)
3. **Phút 1:45 – 2:30 (Accountability Layer & Real-time SignalR):**
   - Chuyển sang trình duyệt TeamNexus: Quản lý thấy ngay đề xuất mới gắn huy hiệu **`[MCP]`** trong danh sách chờ duyệt và lượt gọi hiển thị rõ độ trễ (`ms`) tại bảng **MCP Audit Logs**.
   - Quản lý bấm **Phê duyệt (`Approve`)** → 3 thẻ mới (`TN-13..TN-15`) lập tức xuất hiện theo thời gian thực qua **SignalR** trên bảng Kanban.
   - Bấm tiếp **Hoàn tác (`Undo`)** → cả 3 thẻ biến mất sạch sẽ, khôi phục trạng thái nguyên bản 100%.
4. **Phút 2:30 – 3:00 (Ủy quyền Đa tác nhân — Multi-Agent Delegation):**
   - Từ IDE gọi `trigger_agent_run` cho 1 thẻ đã gán chuyên gia `QA/Security Agent` → trả về ngay `runId` bất đồng bộ (không block IDE) và hiển thị tiến độ ReAct thời gian thực trên Web UI.
