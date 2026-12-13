# Giai đoạn 16.1 — Nền tảng Database (Migration #17), Workspace MCP Token, Stateless Auth & Guardrails

> **Thuộc:** [Giai đoạn 16 — Stateless MCP Server có Giải trình](./phase-16-0-stateless-mcp-server-master-plan.md)
> **Tham chiếu thiết kế:** [`09-stateless-mcp-server-design.md`](../09-stateless-mcp-server-design.md) §2.2, §3 (`3.1`–`3.3`), §5 (`5.1`–`5.2`), §6.2 & §7.1.
> **Trạng thái:** ✅ **HOÀN THÀNH (`T16.1.1` → `T16.1.5`)** — Migration #17 (`Phase16StatelessMcpServer`, `20261213061958`), 2 bảng mới (`37` bảng vật lý), 5 API quản trị token/audit, `McpBearerAuthMiddleware` (Live Membership & Role), body `128 KB`, RateLimiter per-token, `McpAuditWriter` & `McpAuditRetentionRunner`. Backend **1.454 tests PASS** (0 fail, 0 skip; +73 test mới: 43 Pure + 30 Integration).

---

## 1. Mục tiêu của Sub-phase 16.1

1. Tạo **Migration #17 (`Phase16StatelessMcpServer`)** bổ sung đúng **2 bảng vật lý** (`workspace_mcp_tokens`, `mcp_audit_logs`), nâng tổng số bảng lên `37` mà không sửa đổi cấu trúc các bảng nghiệp vụ hiện hữu.
2. Cài đặt định dạng token bảo mật **`tnx_mcp_<prefix8>_<secret43>`** (256-bit entropy, chỉ lưu `SHA-256` hex hash + `token_prefix`, so sánh hằng thời gian `FixedTimeEquals`) và hệ thống **4 Scopes** (`read`, `triage`, `propose`, `execute_agent`).
3. Xây dựng dịch vụ & 5 Minimal API quản trị MCP Token và truy vấn Audit Log (`McpTokenEndpoints.cs`, bảo vệ Cookie + CSRF + `Manager+`, chỉ trả `plainToken` **duy nhất 1 lần** khi tạo).
4. Xây dựng chuỗi bảo vệ biên HTTP cho `/mcp`: `McpBearerAuthMiddleware` (chỉ đọc `Authorization: Bearer`, kiểm tra **Live Workspace Membership & Role** của chủ sở hữu token tại mỗi request), giới hạn body **`128 KB`** (`413`), ASP.NET Core **`RateLimiter`** per-token (`429`), `McpAuditWriter` (fail-soft) và tiến trình dọn dẹp 90 ngày `McpAuditRetentionRunner`.
5. Phủ đầy đủ Pure Unit Tests & Integration Tests cho toàn bộ luồng CRUD Token, bảo mật `401`/`403`/`413`/`429`/`503` và `McpAuditRetentionRunner`.

---

## 2. Danh sách Tasks Chi tiết (`T16.1.1` → `T16.1.5`)

### Task `T16.1.1` — Tạo 2 Entities mới, EF Configurations & Migration #17 (`Phase16StatelessMcpServer`)

- **Files tạo mới (`[NEW]`):**
  - `src/TeamNexus.Persistence/Data/Entities/WorkspaceMcpToken.cs`
  - `src/TeamNexus.Persistence/Data/Entities/McpAuditLog.cs`
  - `src/TeamNexus.Persistence/Data/Configurations/WorkspaceMcpTokenConfiguration.cs`
  - `src/TeamNexus.Persistence/Data/Configurations/McpAuditLogConfiguration.cs`
  - `src/TeamNexus.Persistence/Migrations/<Timestamp>_Phase16StatelessMcpServer.cs`
- **Files chỉnh sửa (`[MODIFY]`):**
  - `src/TeamNexus.Persistence/Data/TeamNexusDbContext.cs`
- **Chi tiết thực hiện:**
  1. **`WorkspaceMcpToken` (`workspace_mcp_tokens`):**
     - Các cột theo đúng đặc tả `09-stateless-mcp-server-design.md` §5.1: `id`, `workspace_id`, `created_by_user_id`, `name` (`varchar(100)`), `token_prefix` (`varchar(24)`), `token_hash` (`varchar(64)`, unique `uq_workspace_mcp_tokens_hash`), `allowed_scopes` (`jsonb`), `expires_at` (`timestamptz?`), `last_used_at` (`timestamptz?`), `revoked_at` (`timestamptz?`), `revoked_by_user_id` (`uuid?`), `created_at`, `updated_at`.
     - Chỉ mục phụ: `ix_workspace_mcp_tokens_workspace_created` trên `(workspace_id, created_at DESC)`.
     - FK: `workspace_id → workspaces(id) ON DELETE CASCADE`, `created_by_user_id → users(id) ON DELETE RESTRICT`, `revoked_by_user_id → users(id) ON DELETE SET NULL`.
  2. **`McpAuditLog` (`mcp_audit_logs`):**
     - Các cột theo §5.2: `id`, `workspace_id`, `token_id` (`uuid?`, `ON DELETE SET NULL`), `token_name_snapshot` (`varchar(100)`), `actor_user_id` (`uuid`, `ON DELETE RESTRICT`), `rpc_method` (`varchar(64)`), `target_name` (`varchar(128)?`), `client_name` (`varchar(100)?`), `status` (`varchar(24)` + `CHECK (status IN ('Succeeded','Denied','InvalidRequest','RateLimited','Failed'))`), `error_code` (`varchar(64)?`), `latency_ms` (`integer` + `CHECK (latency_ms >= 0)`), `ai_action_log_id` (`uuid?`, FK `ai_action_logs(id) ON DELETE SET NULL`), `created_at`.
     - Chỉ mục: `ix_mcp_audit_logs_workspace_keyset` trên `(workspace_id, created_at DESC, id DESC)` và `ix_mcp_audit_logs_created_at` trên `(created_at)`.
  3. **Tránh Pitfall T6 (EF Core Warning `10622`):**
     - Cấu hình matching global query filter với `Workspace.DeletedAt == null` (tham khảo mẫu `WorkspaceWebhookEndpointConfiguration` và `WorkspaceKnowledgeChunkConfiguration` hiện có) để `dotnet build` và runtime giữ vững `0 Warning`.
  4. **Quy trình tạo Migration an toàn (Pitfall T7/T8):**
     - Chạy `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental` trước.
     - Chạy `dotnet ef migrations add Phase16StatelessMcpServer --project src/TeamNexus.Persistence --startup-project src/TeamNexus.Api`.
     - Đọc rà soát toàn bộ file migration vừa sinh (đảm bảo không rò rỉ thay đổi ngoài 2 bảng mới) và chạy `dotnet ef migrations has-pending-model-changes`.

---

### Task `T16.1.2` — Cấu hình `McpOptions`, `McpScopes`, `McpTokenFormat` & DTOs Quản trị

- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Options/McpOptions.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpScopes.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpTokenFormat.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/DTOs/Mcp/McpTokenDtos.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/DTOs/Mcp/McpAuditDtos.cs`
- **Files chỉnh sửa (`[MODIFY]`):**
  - `src/TeamNexus.Api/appsettings.json` (thêm section `"Mcp"` với giá trị mặc định an toàn)
- **Chi tiết thực hiện:**
  1. **`McpOptions` (`SectionName = "Mcp"`):**
     - `Enabled` (`true`), `PublicEndpointUrl` (`"https://api.teamnexus.cloud/mcp"`), `MaxRequestBodyBytes` (`131_072`), `RateLimitPerMinute` (`60`), `AgentTriggerPerHour` (`10`), `MaxPendingProposalsPerWorkspace` (`25`), `AuditRetentionDays` (`90`), `LastUsedThrottleSeconds` (`60`).
  2. **`McpScopes`:**
     - Hằng số chuẩn: `Read = "read"`, `Triage = "triage"`, `Propose = "propose"`, `ExecuteAgent = "execute_agent"`.
     - Helper `NormalizeAndValidate(IEnumerable<string>? scopes)` trả danh sách chuẩn hóa duy nhất (không rỗng; ném `BadRequestException` tiếng Việt nếu có scope không hợp lệ).
  3. **`McpTokenFormat`:**
     - Sinh token: `tnx_mcp_<8-char lowercase hex prefix>_<32-byte Base64Url secret>` bằng `RandomNumberGenerator.GetBytes`.
     - `ComputeSha256Hex(string plainToken)` trả chuỗi 64 ký tự hex lowercase.
     - `FixedTimeEqualsHex(string hashA, string hashB)` dùng `CryptographicOperations.FixedTimeEquals` trên UTF-8 bytes.
     - `TryParseTokenFormat(string raw)` kiểm tra nhanh tiền tố `tnx_mcp_` và độ dài hợp lệ trước khi đụng DB (chặn sớm rác từ Internet).
  4. **DTOs (`McpTokenDtos.cs`, `McpAuditDtos.cs`):**
     - `CreateMcpTokenRequest(string Name, IReadOnlyList<string> AllowedScopes, int? ExpiresInDays)` (validate tên `2..100` ký tự, `ExpiresInDays` nếu có phải nằm trong `1..365`).
     - `McpTokenResponse(Guid Id, string Name, string TokenPrefix, IReadOnlyList<string> AllowedScopes, Guid CreatedByUserId, string CreatedByName, DateTimeOffset? ExpiresAt, DateTimeOffset? LastUsedAt, DateTimeOffset? RevokedAt, string Status, DateTimeOffset CreatedAt)`.
     - `CreateMcpTokenResponse(McpTokenResponse Token, string PlainToken, string EndpointUrl)` — **`PlainToken` chỉ có trong DTO tạo mới này**.
     - `McpTokenListResponse(string EndpointUrl, bool Enabled, IReadOnlyList<McpTokenResponse> Tokens)`.
     - `McpAuditLogResponse` & `McpAuditPageResponse(IReadOnlyList<McpAuditLogResponse> Items, string? NextCursor)`.

---

### Task `T16.1.3` — Xây dựng `WorkspaceMcpTokenService` & `McpTokenEndpoints`

- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/WorkspaceMcpTokenService.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Endpoints/McpTokenEndpoints.cs`
- **Files chỉnh sửa (`[MODIFY]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/AiModule.cs` (đăng ký `McpOptions`, `IWorkspaceMcpTokenService` và gọi `MapMcpTokenEndpoints()`)
- **Chi tiết thực hiện:**
  1. **`WorkspaceMcpTokenService`:**
     - Mọi thao tác gọi `await _access.RequireManagerAsync(workspaceId, userId, ct)` (Non-Member → `404`, Member → `403`).
     - Khi tạo token: kiểm tra `user.IsSystem == false` và `member.MemberType == WorkspaceMemberType.Human`; chuẩn hóa `ExpiresAt` sang UTC (`DateTimeOffset.UtcNow.AddDays(expiresInDays)` nếu có); giới hạn tối đa `20` token đang hoạt động/workspace để chống spam.
     - `RevokeAsync`: nếu `RevokedAt != null` ném `ConflictException("Token MCP này đã bị thu hồi trước đó.")`; ngược lại set `RevokedAt = UtcNow`, `RevokedByUserId = userId`.
     - `DeleteAsync`: chỉ cho phép xóa bản ghi token đã thu hồi hoặc đã hết hạn (hoặc thu hồi trước khi xóa nếu cần, ghi rõ rule: yêu cầu đã thu hồi hoặc hết hạn để tránh xóa nhầm token đang chạy production; `mcp_audit_logs.token_id` sẽ tự `SET NULL` trong khi giữ nguyên `token_name_snapshot`).
     - `ListAuditLogsAsync`: phân trang keyset `(created_at DESC, id DESC)`, clamp `take` vào `1..100` (mặc định `30`), hỗ trợ lọc theo `status` và `tokenId`.
  2. **`McpTokenEndpoints`:**
     - Group `/api/workspaces/{workspaceId:guid}/integrations/mcp` + `.WithTags("McpIntegrations")` + `.AddEndpointFilter<DomainExceptionFilter>()` + `.RequireAuthorization()`.
     - 5 routes: `GET /tokens`, `POST /tokens` (+ CSRF), `POST /tokens/{tokenId:guid}/revoke` (+ CSRF), `DELETE /tokens/{tokenId:guid}` (+ CSRF), `GET /audit-logs`.

---

### Task `T16.1.4` — `McpInvocationContext`, `McpAuthValidator` (Live Role), Guardrails & Audit Retention

- **Files tạo mới (`[NEW]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpInvocationContext.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpAuthValidator.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpAuditWriter.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpAuditRetentionRunner.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Services/Mcp/McpAuditRetentionBackgroundService.cs`
  - `src/Modules/Ai/TeamNexus.Modules.Ai/Endpoints/McpBearerAuthMiddleware.cs`
- **Files chỉnh sửa (`[MODIFY]`):**
  - `src/Modules/Ai/TeamNexus.Modules.Ai/AiModule.cs` (đăng ký Scoped services, RateLimiter policy `"McpPerToken"`, HostedService `McpAuditRetentionBackgroundService`)
  - `src/TeamNexus.Api/Program.cs` (kích hoạt `app.UseRateLimiter()` đúng vị trí trong pipeline)
- **Chi tiết thực hiện:**
  1. **`McpInvocationContext` (Scoped per HTTP Request):**
     - Lưu `WorkspaceId`, `TokenId`, `TokenName`, `TokenPrefix`, `ActorUserId`, `ActorWorkspaceRole`, `AllowedScopes`, `ClientName` (đọc & cắt gọn từ `X-MCP-Client-Name` hoặc `User-Agent`, tối đa `100` ký tự), và `Guid? LinkedAiActionLogId` (để các tool `propose_*` gắn ID bản ghi vừa tạo vào audit log).
     - Cung cấp helper `EnsureScope(string requiredScope)` và `EnsureManagerRole()` trả lỗi rõ ràng khi vi phạm.
  2. **`McpAuthValidator`:**
     - Tách Bearer token từ header `Authorization` (không đọc Cookie).
     - Kiểm tra `Mcp:Enabled` (nếu `false` → `503`).
     - Kiểm tra định dạng bằng `McpTokenFormat.TryParseTokenFormat` → tính `SHA-256` → tìm `WorkspaceMcpToken` kèm `Workspace` (`DeletedAt == null`) → đối chiếu `FixedTimeEquals` → kiểm tra `RevokedAt == null` và `(ExpiresAt == null || ExpiresAt > now)`.
     - **Live Effective Role Check:** Truy vấn `workspace_members` cho `(token.WorkspaceId, token.CreatedByUserId)` (kèm `user.IsSystem == false`, `member.MemberType == Human`). Nếu không còn là thành viên → trả **`403 Forbidden`** (`ActorNoLongerMember`).
     - **Throttled `LastUsedAt`:** Chỉ chạy `ExecuteUpdateAsync` cập nhật `last_used_at = now` khi `token.LastUsedAt == null || now - token.LastUsedAt >= LastUsedThrottleSeconds`.
  3. **Body Size Limit (`128 KB`) & ASP.NET Core `RateLimiter`:**
     - Bảo vệ mọi request vào `/mcp` có `ContentLength > MaxRequestBodyBytes` hoặc đọc vượt `MaxRequestBodyBytes` bằng `413 Payload Too Large`.
     - Đăng ký `AddRateLimiter` với Fixed/Sliding Window partition theo `tokenId` (`PermitLimit = McpOptions.RateLimitPerMinute`, `Window = 1 minute`, `QueueLimit = 0`, trả `429` kèm `Retry-After` và ghi nhận bản ghi `mcp_audit_logs` trạng thái `RateLimited`).
  4. **`McpAuditWriter` & `McpAuditRetentionRunner`:**
     - `McpAuditWriter.TryRecordAsync(...)` luôn bọc `try/catch` (fail-soft, ghi log warning nếu DB lỗi, không bao giờ làm hỏng phản hồi MCP). Không lưu tham số thô hay secret.
     - `McpAuditRetentionRunner.PurgeExpiredAsync(ct)` xóa lô `mcp_audit_logs` cũ hơn `Mcp:AuditRetentionDays` (mặc định `90` ngày), theo đúng mô hình `AgentChatRetentionRunner` để Integration test gọi trực tiếp được mà không cần `sleep`.

---

### Task `T16.1.5` — Kiểm thử Pure Unit Tests & Integration Tests cho Sub-phase 16.1

- **Files tạo mới (`[NEW]`):**
  - `tests/TeamNexus.Api.Tests/Pure/Mcp/McpTokenFormatTests.cs`
  - `tests/TeamNexus.Api.Tests/Pure/Mcp/McpScopePolicyTests.cs`
  - `tests/TeamNexus.Api.Tests/Integration/Mcp/WorkspaceMcpTokensApiTests.cs`
  - `tests/TeamNexus.Api.Tests/Integration/Mcp/McpAuthAndGuardrailsTests.cs`
- **Các ca kiểm thử bắt buộc:**
  - Pure: định dạng `tnx_mcp_`, tính duy nhất entropy, hash `SHA-256` tất định, `FixedTimeEquals`, chuẩn hóa/từ chối scope lạ, kiểm tra ma trận Scope × Workspace Role.
  - Integration:
    - Manager tạo token → nhận `plainToken` 1 lần; gọi `GET /tokens` xác nhận **không chứa `plainToken` hay `tokenHash`**.
    - Member thường gọi `GET/POST /tokens` → `403`; Non-Member → `404`; thiếu CSRF header khi `POST`/`DELETE` → `400/403`.
    - Thu hồi token (`POST .../revoke`) → thu hồi lần 2 trả `409`; gọi `/mcp` bằng token đã thu hồi hoặc hết hạn → `401`.
    - **Live Role Revocation:** Chủ sở hữu token bị xóa khỏi workspace → gọi `/mcp` bằng token còn hạn → `403 Forbidden`.
    - Cookie-only request (không có `Authorization: Bearer`) tới `/mcp` → `401` (chứng minh không fallback Cookie).
    - Body > `128 KB` tới `/mcp` → `413 Payload Too Large`; vượt ngưỡng `RateLimitPerMinute` → `429 Too Many Requests`; `Mcp:Enabled = false` → `503`.
    - `McpAuditRetentionRunner` xóa sạch log quá `90` ngày và giữ nguyên log mới.

---

## 3. ⛔ KHÔNG được làm trong Sub-phase 16.1

- **KHÔNG** lưu plaintext token hay dùng mã hóa hai chiều (`IDataProtectionProvider`) cho `workspace_mcp_tokens` — bắt buộc chỉ lưu hash 1 chiều `SHA-256`.
- **KHÔNG** tạo thêm migration thứ 2 hay sửa đổi bảng `tasks`, `boards`, `ai_action_logs` trong sub-phase này.
- **KHÔNG** cho phép `McpBearerAuthMiddleware` đọc JWT từ Cookie của trình duyệt.
- **KHÔNG** bỏ qua kiểm tra `has-pending-model-changes` sau khi sinh Migration #17.

---

## 4. Tiêu chí Nghiệm thu (Definition of Done — Sub-phase 16.1)

- [x] `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental` đạt **`0 Warning(s), 0 Error(s)`** (không có cảnh báo `EF10622`). *Đo thực tế: `0/0` khi chạy `-p:NuGetAudit=false`; chạy nguyên lệnh chỉ phát sinh `2 × NU1900` do máy thi hành không truy cập được `api.nuget.org` (lỗi môi trường, không phải warning mã nguồn — CI có mạng nên không gặp).*
- [x] `dotnet ef migrations has-pending-model-changes --project src/TeamNexus.Persistence --startup-project src/TeamNexus.Api` sạch 100% (`No changes have been made to the model since the last migration`).
- [x] Toàn bộ Pure tests mới (`McpTokenFormatTests`, `McpScopePolicyTests`) và Integration tests (`WorkspaceMcpTokensApiTests`, `McpAuthAndGuardrailsTests`) PASS 100% (0 Fail, 0 Skip) và không làm gãy bất kỳ test cũ nào.
  *Đo thực tế: `43` Pure + `13` + `17` Integration MCP; full suite `1.454` PASS / `0` Fail / `0` Skip.*

---

## 5. Nhật ký Thi hành (Đã hoàn tất 16.1)

### Key Decisions (`K`)

- **K1 — Không khai báo navigation property cho 2 entity mới.** `WorkspaceMcpToken`/`McpAuditLog` chỉ giữ cột FK (`HasOne<Workspace>().WithMany()`, `HasOne<ApplicationUser>().WithMany()`), đúng tiền lệ `WorkspaceWebhookEndpoint`. Vì `Workspace` có global query filter `deleted_at == null`, một navigation bắt buộc không filter sẽ sinh `EF10622` và phá cổng `0 Warning`; cách này loại bỏ cả hai vấn đề mà không cần filter giả.
- **K2 — `allowed_scopes` là `List<string>` map thẳng sang `jsonb`** (tiền lệ `WorkspaceMember.Skills`) + CHECK `jsonb_typeof(allowed_scopes) = 'array'`: một dòng hỏng không thể làm hỏng luồng xác thực.
- **K3 — Live Role Check gộp 1 truy vấn** `workspace_members ⋈ users` với `IsSystem = false && member_type = 'human'`. Query filter sẵn có của `WorkspaceMember` tự ẩn membership của workspace đã xóa mềm ⇒ `403 ActorNoLongerMember` đúng đặc tả §3.2 (thay vì `401` khó chẩn đoán).
- **K4 — Role gate cấp token**: `McpScopes.IsSatisfiedBy(role, allowed_scopes)` cưỡng chế ngay trong middleware (token có `execute_agent` ⇒ đòi `Manager+`). Nhân sự bị hạ quyền mất hiệu lực token ngay, không cần thu hồi thủ công.
- **K5 — Audit tập trung 1 chỗ**: `McpBearerAuthMiddleware` đo latency bằng `TimeProvider` và ghi `mcp_audit_logs` khi unwind theo `Response.StatusCode` (2xx→`Succeeded`, 401/403→`Denied`, 400/413→`InvalidRequest`, 429→`RateLimited`, còn lại→`Failed`). Nhờ vậy `429` do `RateLimiter` set vẫn được ghi mà không cần hook `OnRejected` thứ hai (không ghi trùng). `401` không ghi DB: schema bắt buộc `workspace_id` + `actor_user_id` NOT NULL và token không hợp lệ không có chủ để quy trách nhiệm.
- **K6 — `McpProtocolEndpoints.cs` dựng "vỏ" nhánh `/mcp` ngay ở 16.1** (`POST /mcp` trả `501` + `.RequireRateLimiting("McpPerToken")`) để toàn bộ guardrail có đích thật mà kiểm thử end-to-end; 16.2 chỉ thay handler bằng `endpoints.MapMcp("/mcp")`, không đụng `Program.cs`.
- **K7 — RateLimiter theo endpoint metadata, không GlobalLimiter**: policy `"McpPerToken"` (FixedWindow 1 phút, `QueueLimit = 0`), partition key = `McpInvocationContext.TokenId` do middleware nạp trước; `app.UseRateLimiter()` đặt **sau** `UseMcpGuardrails()`. Endpoint khác không có policy ⇒ không bị giới hạn.
- **K8 — `last_used_at` throttled bằng `ExecuteUpdateAsync`, fail-soft**: một write bảo trì không được biến một lượt gọi đọc hợp lệ thành `500`; ngưỡng throttle 60 s tránh khóa dòng DB khi client gọi liên tiếp.
- **K9 — Retention dọn theo lô bằng select-ids → `ExecuteDeleteAsync`** (tiền lệ `AgentChatRetentionRunner`): provider không dịch được `ExecuteDelete` kèm `OrderBy/Take`, và select-ids giữ lô đúng biên.
- **K10 — Giới hạn body phải được **cưỡng chế bằng đọc có chặn**, không chỉ so `ContentLength`** (xem BUG1).

### Intentional Deviations (`L`)

- **L1 — `McpOptions` có thêm 2 knob** `AuditRetentionIntervalMinutes` (1440) và `AuditRetentionStartupDelaySeconds` (300) ngoài 7 khóa của đặc tả §7.1: `BackgroundService` cần lịch chạy và test host phải ghim delay để sweep không đua với assertion.
- **L2 — `McpAuthValidator` không join `Workspaces`** (khác câu chữ T16.1.4 bước 2) để giữ đúng hành vi "workspace bị xóa mềm ⇒ 403" của §3.2; xem K3.
- **L3 — `/mcp` trả `501` ở 16.1** (host Streamable HTTP thật là phạm vi 16.2). Một test placeholder sẽ được 16.2 thay thế; các test guardrail `401/403/413/429/503` giữ nguyên kỳ vọng.
- **L4 — Thêm `tests/TeamNexus.Api.Tests/Infrastructure/McpTestHelpers.cs`** ngoài danh sách file của task doc: hai suite MCP cùng cần "tạo token qua API rồi gọi `/mcp`", chép đôi sẽ làm contract `201 Created` lệch nhau ngay lần sửa DTO đầu tiên.
- **L5 — Bắt buộc sửa `Phase147KnowledgeTests`**: test cũ assert `Assert.Equal(16, count)` trên `__EFMigrationsHistory`; Migration #17 đổi thành `17`. Đây là cập nhật do schema tăng, không phải nới lỏng gate.
- **L6 — `TeamNexusApiFactory`/`DatabaseFixture` có thêm 3 knob test** (`McpEnabled`, `McpRateLimitPerMinute`, `McpMaxRequestBodyBytes`) theo đúng tiền lệ `AgentEnabled`/`AiChatEnabled`.
- **L7 — Cập nhật trạng thái tối thiểu trong `03-roadmap.md`** (bảng tổng hợp dòng 16, tiêu đề §16, bullet 16.1): chỉ đánh dấu `16.1 ✅` + số đo migration/test; việc đồng bộ Đợt B đầy đủ (DoD, metric frontend, baseline CI) vẫn thuộc 16.4.

### Bugs Caught (`BUG`)

- **BUG1 — `413` không bao giờ kích hoạt với payload `140 KB`** (`McpAuthAndGuardrailsTests.PayloadOverThe128KBLimit_IsRejectedWith413_AndAudited` đỏ, trả `501`).
  *Nguyên nhân:* `JsonContent` của `HttpClient` không tính được độ dài trước ⇒ request gửi **chunked** với `Content-Length = null`; phép so `Request.ContentLength > max` bị bỏ qua hoàn toàn (và `IHttpMaxRequestBodySizeFeature` không được TestServer cưỡng chế).
  *Khắc phục:* `EnforceBodyLimitAsync` đọc body có chặn khi `ContentLength == null` (dừng ngay khi vượt ngưỡng, buffer tối đa `max + 1`), rồi trả body qua `MemoryStream` + set lại `ContentLength`; body hỏng ⇒ `400`. Giữ `IHttpMaxRequestBodySizeFeature` làm lớp phòng thủ thứ hai cho Kestrel.
- **BUG2 — `429` thiếu header `Retry-After`** (`RateLimit_IsPerToken_AndAnswers429_WithRetryAfter` đỏ; response 429 có **rỗng** header).
  *Nguyên nhân:* `RateLimitingMiddleware` chỉ gắn `Retry-After` khi lease cung cấp metadata; với policy FixedWindow hiện tại metadata không có mặt ⇒ client không biết chờ bao lâu và quay lại ngay.
  *Khắc phục:* khai báo `options.OnRejected` tường minh — đọc `MetadataName.RetryAfter` nếu có, fallback đúng **một cửa sổ** (`McpProtocolEndpoints.RateLimitWindow = 1 phút`, dùng chung hằng với policy để header và bộ đếm không lệch nhau) và set `429`.
- **BUG3 — `CS0165` trong test** (`actionId` gán bên trong lambda `WithDbContextAsync`): khởi tạo `Guid.Empty` trước khi dùng; lỗi biên dịch thuần tuý của mã kiểm thử.
- **Ghi chú vận hành:** môi trường thi hành không truy cập được `api.nuget.org` ⇒ 2 warning `NU1900` khi restore (không phải warning mã nguồn; `-p:NuGetAudit=false` cho `0/0`). PostgreSQL local bản native **không có `pgvector`**, nên gate "0 Skip" chỉ đạt được sau khi dựng `pgvector/pgvector:pg18` ở cổng 5433 và trỏ `TEAMNEXUS_TEST_DB` vào đó.
