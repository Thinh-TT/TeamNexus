# Giai đoạn 16.1 — Nền tảng Database (Migration #17), Workspace MCP Token, Stateless Auth & Guardrails

> **Thuộc:** [Giai đoạn 16 — Stateless MCP Server có Giải trình](./phase-16-0-stateless-mcp-server-master-plan.md)
> **Tham chiếu thiết kế:** [`09-stateless-mcp-server-design.md`](../09-stateless-mcp-server-design.md) §2.2, §3 (`3.1`–`3.3`), §5 (`5.1`–`5.2`), §6.2 & §7.1.
> **Trạng thái:** ⏳ **CHƯA BẮT ĐẦU (`T16.1.1` → `T16.1.5`)**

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

- [ ] `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental` đạt **`0 Warning(s), 0 Error(s)`** (không có cảnh báo `EF10622`).
- [ ] `dotnet ef migrations has-pending-model-changes --project src/TeamNexus.Persistence --startup-project src/TeamNexus.Api` sạch 100%.
- [ ] Toàn bộ Pure tests mới (`McpTokenFormatTests`, `McpScopePolicyTests`) và Integration tests (`WorkspaceMcpTokensApiTests`, `McpAuthAndGuardrailsTests`) PASS 100% (0 Fail, 0 Skip) và không làm gãy bất kỳ test cũ nào.

---

## 5. Nhật ký Thi hành (Điền sau khi hoàn tất 16.1)

- **Key Decisions (`K`):** *(Chưa thi hành)*
- **Intentional Deviations (`L`):** *(Chưa thi hành)*
- **Bugs Caught (`BUG`):** *(Chưa thi hành)*
