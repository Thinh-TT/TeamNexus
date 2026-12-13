# Bàn giao Sub-phase 16.4 — Giao diện Quản trị MCP, Badge `[MCP]`, E2E & Đồng bộ Tài liệu

> **Dành cho:** Antigravity — tiếp nhận review các subphase trước, tiếp tục subphase 16.4 và hoàn thiện.
> **Người bàn giao:** Deepseek Agent (phiên hoàn tất 16.3).
> **Ngày bàn giao:** 2026-12-13 (Asia/Saigon).
> **Trạng thái tiền đề:** `16.1 ✅ · 16.2 ✅ · 16.3 ✅` — Backend đã đóng băng hợp đồng; **chỉ còn frontend + E2E + đồng bộ tài liệu**.
> **Tài liệu gốc (đọc trước):** [`tasks/phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md`](../tasks/phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md) · [`09-stateless-mcp-server-design.md`](../09-stateless-mcp-server-design.md) §6.2/§6.3/§8 · [`tasks/phase-16-3-accountability-propose-tools-and-async-agent-runs.md`](../tasks/phase-16-3-accountability-propose-tools-and-async-agent-runs.md) §5.

---

## 0. Cách dùng tài liệu này

1. Đọc `phase-16-4` (mục tiêu + 5 task + điều cấm) → đọc §3 (hợp đồng backend) của tài liệu này → mở code theo §2/§4.
2. Tài liệu này **chốt sẵn các quyết định còn mơ hồ** trong bản nháp 16.4 (format JSON 4 IDE, cách mở chi tiết `AiActionLog`, cách lọc `InvalidRequest`, cách test). Khi bản nháp và tài liệu này khác nhau, **tài liệu này thắng**; khi tài liệu này khác codebase, **codebase thắng** — và ghi lại thành `L` trong nhật ký.
3. **Backend đóng băng:** không sửa bất kỳ file `.cs` nào. Nếu phát hiện hợp đồng lệch, **dừng lại**, ghi rõ `curl` + response thực tế rồi báo Owner; không tự sửa backend.
4. Không cài thêm npm package. Không Tailwind. Không `dangerouslySetInnerHTML`. Không xoá/đổi `data-testid` hay test cũ.
5. Xong việc: điền `K/L/BUG` vào [`phase-16-4`](../tasks/phase-16-4-frontend-mcp-ui-e2e-and-doc-sync.md) §5, cập nhật master plan + roadmap, và gửi lại báo cáo theo §10.

---

## 1. Hiện trạng ĐÃ KIỂM CHỨNG tại thời điểm bàn giao

| Hạng mục | Số đo thật |
|---|---|
| Backend build | `0 Warning / 0 Error` (`-p:NuGetAudit=false`) |
| EF model drift | `has-pending-model-changes`: **No changes** (không migration mới từ #17) |
| Backend tests | **1.571 PASS / 0 Fail / 0 Skip** (`823` Pure + `748` Integration); MCP-only `190` |
| Frontend tests | **809 PASS / 129 file** (đo bằng `npm test` ngay trước bàn giao) |
| Baseline CI hiện tại | Backend `1346` (`.github/workflows/ci-backend.yml`), Frontend `799` (`.github/workflows/ci-web.yml`) — **cả hai đang thấp hơn số đo thật** |
| Migration | `#17 Phase16StatelessMcpServer`, tổng **37 bảng** |

**Đã có sẵn (không viết lại):**
- 5 endpoint quản trị MCP + DTO backend (§3). UI **chưa có gì**: không `mcpApi`, không `useWorkspaceMcp`, không `McpServerSection`.
- `AiActionLogResponse` backend đã append `source`/`sourceLabel` (16.3) nhưng TS `AiActionLog` **chưa khai báo** ⇒ badge hiện chưa thể render.
- `AiActionLogItem` đã có `ACTION_LABELS` 7 nhãn + `describeActionBasis` (GitHub/SmartSetup) + test 313 dòng; **thiếu** 3 nhãn (`PostComment`, `PostAttachment`, `CreateKnowledgeDocument`).
- `WorkspaceSettingsPage` có 2 tab `general`/`integrations`, lazy-load tab 2 bằng `useWorkspaceIntegrations(workspaceId, !roleLoading && isManagerOrAdmin && activeTab === 'integrations')`.
- Design token thực tế trong `frontend/src/index.css` là bảng **trung tính xanh `#0075de`** (`--tn-primary`), không phải `#4f46e5`/`#7c3aed` như tài liệu Luminous cũ. **Badge MCP vẫn dùng `#7c3aed` theo yêu cầu 16.4** (hardcode, không thêm token mới).

---

## 2. Bản đồ file đích

| Loại | File | Trách nhiệm |
|---|---|---|
| `[NEW]` | `frontend/src/features/workspace/types/mcp.types.ts` | Union/interface khớp 100% JSON backend + catalog scope |
| `[NEW]` | `frontend/src/features/workspace/services/mcpApi.ts` | 5 hàm gọi `httpClient` |
| `[NEW]` | `frontend/src/features/workspace/hooks/useWorkspaceMcp.ts` | Lazy-load, token lifecycle, one-time plaintext, audit cursor |
| `[NEW]` | `frontend/src/features/workspace/utils/mcpConfigSnippets.ts` | Sinh JSON config 4 IDE (hàm thuần) |
| `[NEW]` | `frontend/src/features/workspace/components/McpServerSection.tsx` | 3 thẻ: Endpoint / Tokens / Audit Logs + modal chi tiết đề xuất |
| `[NEW]` | `frontend/src/features/workspace/components/McpTokenCreateModal.tsx` | Luồng 2 bước + 4 tab config |
| `[MODIFY]` | `frontend/src/features/workspace/pages/WorkspaceSettingsPage.tsx` | Tab 3 `mcp`, truyền hook |
| `[MODIFY]` | `frontend/src/features/ai/types/aiAction.types.ts` | `source`, `sourceLabel`, basis MCP keys |
| `[MODIFY]` | `frontend/src/features/ai/components/AiActionLogItem.tsx` | Badge `MCP` + 3 nhãn + nhánh basis MCP |
| `[NEW]` | `frontend/src/features/workspace/services/__tests__/mcpApi.test.ts` | 6 test |
| `[NEW]` | `frontend/src/features/workspace/utils/__tests__/mcpConfigSnippets.test.ts` | 6 test |
| `[NEW]` | `frontend/src/features/workspace/components/__tests__/McpServerSection.test.tsx` | ≥10 test |
| `[MODIFY]` | `frontend/src/features/ai/components/__tests__/AiActionLogItem.test.tsx` | +3 test (giữ nguyên 100% test cũ) |

> Không tạo `McpAuditActionModal.tsx` riêng: modal xem đề xuất nằm **inline trong `McpServerSection`** để giữ đúng danh sách file của bản nháp.

---

## 3. Hợp đồng Backend ĐÃ CHỐT 

### 3.1. 5 endpoint quản trị (Cookie Auth + CSRF + `Manager+`)

Base: `httpClient` đã có `baseURL = '/api'` ⇒ viết `/workspaces/${workspaceId}/integrations/mcp/...`.

| # | Method | Path | Request | Response |
|---|---|---|---|---|
| 1 | `GET` | `/workspaces/{ws}/integrations/mcp/tokens` | — | `200` `McpTokenListResponse` |
| 2 | `POST` | `/workspaces/{ws}/integrations/mcp/tokens` | `CreateMcpTokenRequest` | `201` `CreateMcpTokenResponse` |
| 3 | `POST` | `/workspaces/{ws}/integrations/mcp/tokens/{tokenId}/revoke` | — | `200` `McpTokenResponse` |
| 4 | `DELETE` | `/workspaces/{ws}/integrations/mcp/tokens/{tokenId}` | — | `204` |
| 5 | `GET` | `/workspaces/{ws}/integrations/mcp/audit-logs` | query `take?`, `cursor?`, `status?`, `tokenId?` | `200` `McpAuditPageResponse` |

Quyền: `IWorkspaceAccess.RequireManagerAsync` (người ngoài ⇒ **404**, Member ⇒ **403**). Vì vậy tab MCP **chỉ hiện với Manager/Admin** (giống tab Tích hợp).

### 3.2. JSON thực tế (dùng đúng casing camelCase)

```jsonc
// GET tokens → 200
{
  "endpointUrl": "https://api.teamnexus.cloud/mcp",
  "enabled": true,
  "tokens": [
    {
      "id": "guid",
      "name": "Cursor — Dev Backend",
      "tokenPrefix": "tnx_mcp_7f3a9c12",       // 16 ký tự, KHÔNG có secret
      "allowedScopes": ["read", "propose"],
      "createdByUserId": "guid",
      "createdByName": "Trần Trường Thịnh",
      "expiresAt": "2027-01-12T00:00:00+00:00", // null = không hết hạn
      "lastUsedAt": null,
      "revokedAt": null,
      "status": "Active",                        // Active | Revoked | Expired
      "createdAt": "2026-12-13T07:00:00+00:00"
    }
  ]
}

// POST tokens body
{ "name": "Cursor — Dev Backend", "allowedScopes": ["read", "propose"], "expiresInDays": 30 }

// POST tokens → 201 (plainToken CHỈ có ở đây, không bao giờ xuất hiện lại)
{
  "token": { /* McpTokenResponse */ },
  "plainToken": "tnx_mcp_7f3a9c12_<43 ký tự>",
  "endpointUrl": "https://api.teamnexus.cloud/mcp"
}

// GET audit-logs → 200
{
  "items": [
    {
      "id": "guid",
      "createdAt": "2026-12-13T07:05:00+00:00",
      "tokenId": "guid",                    // null nếu token đã bị xoá
      "tokenName": "Cursor — Dev Backend",
      "actorUserId": "guid",
      "actorDisplayName": "Trần Trường Thịnh",
      "rpcMethod": "tools/call",
      "targetName": "propose_create_subtasks", // null với initialize/resources…
      "clientName": "Cursor/1.0",           // header X-MCP-Client-Name hoặc User-Agent
      "status": "Succeeded",                // Succeeded | Denied | InvalidRequest | RateLimited | Failed
      "errorCode": null,                    // vd ScopeDenied, AgentQuotaExceeded, ProposalCapReached
      "latencyMs": 42,
      "aiActionLogId": "guid",              // có khi lượt gọi tạo đề xuất
      "aiActionStatus": "Pending"           // Pending | Approved | Rejected | Undone | null
    }
  ],
  "nextCursor": "2026-12-13T07:05:00.0000000+00:00|guid",
  "hasMore": true
}
```

### 3.3. Ràng buộc backend (để UI chặn trước, tránh 400)

- `name`: **2..100** ký tự sau trim.
- `allowedScopes`: **1..4** giá trị canonical `read | triage | propose | execute_agent`, backend tự lowercase/khử trùng; scope lạ ⇒ 400.
- `expiresInDays`: **1..365** hoặc `null` = vĩnh viễn. UI dùng `7 | 30 | 90 | null`, mặc định **30**.
- Tối đa **20 token còn hiệu lực**/workspace (vượt ⇒ 400).
- Chỉ **thành viên con người** Manager/Admin được tạo token (AI Persona/GitHub Bot bị 403).
- Revoke token đã thu hồi ⇒ **409**. Xoá token còn hiệu lực ⇒ **409** (UI phải disable nút Xoá tới khi `status !== 'Active'`).
- Audit `take`: mặc định 30, clamp **1..100**. `status` là **một** giá trị canonical; sai ⇒ **400** (không im lặng trả rỗng).
- `plainToken` format `tnx_mcp_<8 hex>_<43 ký tự>`; UI chỉ hiển thị `tokenPrefix` + hậu tố `••••`.

### 3.4. `AiActionLogResponse` (append-only từ 16.3)

14 trường cũ + **`source: string | null`**, **`sourceLabel: string | null`** ở cuối. `source === 'mcp'` khi `basis.source === 'mcp'`; `sourceLabel` = tên token → clientName → `"MCP Client"`. Chi tiết `GET /api/ai-actions/{id}` trả `basis` object chứa:

```jsonc
{
  "source": "mcp",
  "tokenId": "guid",
  "tokenName": "Cursor — Dev Backend",
  "tokenPrefix": "tnx_mcp_7f3a9c12",
  "toolName": "propose_create_subtasks",
  "clientName": "Cursor/1.0",
  "rationale": "Phân rã mục tiêu MCP…",
  "taskCount": 2,
  "descriptionExcerpt": "Phân rã mục tiêu MCP…"
}
```

### 3.5. Bất biến của `/mcp`

- Chỉ `Authorization: Bearer tnx_mcp_…`; **không** cookie/CSRF. Header tuỳ chọn `X-MCP-Client-Name` (≤100 ký tự) quyết định cột "Client" của Audit Logs.
- Body tối đa **128 KB** ⇒ 413; rate limit **60 req/phút/token** ⇒ 429 + `Retry-After`; `Mcp:Enabled=false` ⇒ 503.
- 14 tool: 5 read/RAG, 2 triage, 5 `propose_*` (chỉ tạo **Pending**), 2 agent (`execute_agent` + Manager+). UI chỉ **phê duyệt/hoàn tác**, không có đường nào để MCP tự ghi.

---

## 4. `T16.4.1` — Contracts, API client, Hook, Config snippets

### 4.1. `types/mcp.types.ts`

```ts
export type McpScope = 'read' | 'triage' | 'propose' | 'execute_agent'
export type McpTokenStatus = 'Active' | 'Revoked' | 'Expired'
export type McpAuditStatus = 'Succeeded' | 'Denied' | 'InvalidRequest' | 'RateLimited' | 'Failed'

export interface McpTokenResponse {
  id: string
  name: string
  tokenPrefix: string
  allowedScopes: McpScope[]
  createdByUserId: string
  createdByName: string
  expiresAt: string | null
  lastUsedAt: string | null
  revokedAt: string | null
  status: McpTokenStatus | string
  createdAt: string
}

export interface McpTokenListResponse {
  endpointUrl: string
  enabled: boolean
  tokens: McpTokenResponse[]
}

export interface CreateMcpTokenRequest {
  name: string
  allowedScopes: McpScope[]
  expiresInDays?: number | null
}

export interface CreateMcpTokenResponse {
  token: McpTokenResponse
  plainToken: string
  endpointUrl: string
}

export interface McpAuditLogResponse {
  id: string
  createdAt: string
  tokenId: string | null
  tokenName: string
  actorUserId: string
  actorDisplayName: string
  rpcMethod: string
  targetName: string | null
  clientName: string | null
  status: McpAuditStatus | string
  errorCode: string | null
  latencyMs: number
  aiActionLogId: string | null
  aiActionStatus: string | null
}

export interface McpAuditPageResponse {
  items: McpAuditLogResponse[]
  nextCursor: string | null
  hasMore: boolean
}

export const MCP_SCOPE_CATALOG: ReadonlyArray<{
  key: McpScope
  label: string
  description: string
  color: string       // Tag color của antd
  requiresManager: boolean
}> = [
  { key: 'read',          label: 'Đọc dữ liệu',     description: 'Bảng, thẻ, bình luận, tri thức, 5 resource và 3 prompt. Không ghi dữ liệu.', color: 'blue',    requiresManager: false },
  { key: 'triage',        label: 'Suy luận Triage', description: 'Soạn nháp thẻ và gợi ý người phụ trách qua Hybrid AI (read-only).',          color: 'geekblue', requiresManager: false },
  { key: 'propose',       label: 'Tạo đề xuất',     description: 'Tạo đề xuất Pending chờ Quản lý duyệt (thẻ con, cập nhật/di chuyển thẻ, bình luận, tài liệu).', color: 'gold', requiresManager: false },
  { key: 'execute_agent', label: 'Chạy AI Agent',   description: 'Kích hoạt và theo dõi ReAct Agent. Yêu cầu quyền Quản lý; tối đa 10 lượt/giờ/workspace.', color: 'magenta', requiresManager: true },
]
```

### 4.2. `services/mcpApi.ts`

Theo đúng khuôn `integrationApi` (import `httpClient` từ `../../../shared/api/httpClient`):

```ts
export const mcpApi = {
  listTokens: async (workspaceId: string): Promise<McpTokenListResponse> =>
    (await httpClient.get<McpTokenListResponse>(`/workspaces/${workspaceId}/integrations/mcp/tokens`)).data,

  createToken: async (workspaceId: string, data: CreateMcpTokenRequest): Promise<CreateMcpTokenResponse> =>
    (await httpClient.post<CreateMcpTokenResponse>(`/workspaces/${workspaceId}/integrations/mcp/tokens`, data)).data,

  revokeToken: async (workspaceId: string, tokenId: string): Promise<McpTokenResponse> =>
    (await httpClient.post<McpTokenResponse>(`/workspaces/${workspaceId}/integrations/mcp/tokens/${tokenId}/revoke`)).data,

  deleteToken: async (workspaceId: string, tokenId: string): Promise<void> => {
    await httpClient.delete(`/workspaces/${workspaceId}/integrations/mcp/tokens/${tokenId}`)
  },

  listAuditLogs: async (
    workspaceId: string,
    params?: { take?: number; cursor?: string | null; status?: McpAuditStatus | null; tokenId?: string }
  ): Promise<McpAuditPageResponse> =>
    (await httpClient.get<McpAuditPageResponse>(`/workspaces/${workspaceId}/integrations/mcp/audit-logs`, {
      params: { take: params?.take ?? 30, cursor: params?.cursor ?? undefined, status: params?.status ?? undefined, tokenId: params?.tokenId },
    })).data,
}
```

### 4.3. `hooks/useWorkspaceMcp.ts`

```ts
export function useWorkspaceMcp(workspaceId?: string, enabled = true): {
  tokens: McpTokenResponse[]
  endpointUrl: string | null
  mcpEnabled: boolean
  auditLogs: McpAuditLogResponse[]
  auditHasMore: boolean
  loading: boolean
  auditLoading: boolean
  error: string | null
  oneTimeCreatedToken: CreateMcpTokenResponse | null
  auditStatusFilter: McpAuditStatus | null
  createToken: (req: CreateMcpTokenRequest) => Promise<CreateMcpTokenResponse | null>
  revokeToken: (tokenId: string) => Promise<boolean>
  deleteToken: (tokenId: string) => Promise<boolean>
  loadMoreAuditLogs: () => Promise<void>
  refreshAuditLogs: (status?: McpAuditStatus | null) => Promise<void>
  reload: () => Promise<void>
  dismissOneTimeToken: () => void
}
```

Hành vi bắt buộc:
- **Không gọi API khi `enabled === false`** (tab chưa mở / chưa đủ quyền). Đây là điều kiện sống còn để 5 test cũ của `WorkspaceSettingsPage` (chỉ mock `integrationApi`) không bị gọi mạng ngoài ý muốn.
- `reload()`: `Promise.all([listTokens, listAuditLogs({take:30})])`; lỗi ⇒ `error` tiếng Việt (`err.response.data.error/message` fallback "Không thể tải cấu hình MCP Server."). Giữ `reload` trong return để nút "Thử lại" của section gọi được.
- `createToken`: gọi API → set `oneTimeCreatedToken = res` → prepend `res.token` → `message.success('Đã tạo MCP Token.')`; lỗi ⇒ `message.error` + `null`.
- `dismissOneTimeToken()`: `setOneTimeCreatedToken(null)` — **xoá plaintext khỏi RAM**; cũng gọi khi `workspaceId` đổi hoặc hook bị disable (effect cleanup) để không giữ secret sau khi rời tab.
- `revokeToken` / `deleteToken`: cập nhật list tại chỗ (revoke thay row; delete lọc bỏ) + refresh audit? (không cần) + `message.success`; lỗi 409 hiển thị nguyên văn từ backend.
- `loadMoreAuditLogs`: nếu `auditHasMore && nextCursor` ⇒ gọi với cursor, **append** vào `auditLogs`.
- `refreshAuditLogs(status)`: reset cursor, tải trang đầu, cập nhật `auditStatusFilter`.
- Debounce/ignore flag giống `useWorkspaceIntegrations` (tránh setState sau unmount và tránh double-fetch do StrictMode).

### 4.4. `utils/mcpConfigSnippets.ts` — 4 IDE, JSON hợp lệ 100%

```ts
export type McpClientKey = 'cursor' | 'claudeDesktop' | 'vscode' | 'antigravity'
export interface McpClientOption { key: McpClientKey; label: string; fileName: string; hint: string }
export const MCP_CLIENT_OPTIONS: ... = [
  { key: 'cursor',         label: 'Cursor',          fileName: '.cursor/mcp.json',            hint: 'Đặt tại thư mục gốc dự án.' },
  { key: 'claudeDesktop',  label: 'Claude Desktop',  fileName: 'claude_desktop_config.json',  hint: 'Mở Settings → Developer → Edit Config.' },
  { key: 'vscode',         label: 'VS Code Copilot', fileName: '.vscode/mcp.json',            hint: 'Cần VS Code 1.102+ (MCP HTTP).' },
  { key: 'antigravity',    label: 'Antigravity',     fileName: 'mcp_config.json',             hint: 'Trình quản lý MCP của Antigravity.' },
]
export const MCP_TOKEN_PLACEHOLDER = 'tnx_mcp_YOUR_TOKEN'
export function buildMcpConfigSnippet(
  client: McpClientKey,
  opts: { endpointUrl: string; token?: string | null }
): string
```

Quy tắc:
- `token` rỗng ⇒ dùng `MCP_TOKEN_PLACEHOLDER`; token thật chỉ truyền từ `oneTimeCreatedToken.plainToken`.
- Luôn có `Authorization: "Bearer <token>"` và `X-MCP-Client-Name: <label>`.
- Kết quả phải `JSON.parse` được (dùng `JSON.stringify(obj, null, 2)`), không comment, không trailing comma.

**Cấu trúc chính xác từng nền tảng (quyết định chốt):**

```jsonc
// Cursor — .cursor/mcp.json
{
  "mcpServers": {
    "teamnexus": {
      "url": "https://api.teamnexus.cloud/mcp",
      "headers": { "Authorization": "Bearer tnx_mcp_...", "X-MCP-Client-Name": "Cursor" }
    }
  }
}

// Antigravity — mcp_config.json (cùng khuôn mcpServers + url/headers)
{
  "mcpServers": {
    "teamnexus": {
      "url": "https://api.teamnexus.cloud/mcp",
      "headers": { "Authorization": "Bearer tnx_mcp_...", "X-MCP-Client-Name": "Antigravity" }
    }
  }
}

// VS Code Copilot — .vscode/mcp.json (schema VS Code dùng "servers" + "type": "http")
{
  "servers": {
    "teamnexus": {
      "type": "http",
      "url": "https://api.teamnexus.cloud/mcp",
      "headers": { "Authorization": "Bearer tnx_mcp_...", "X-MCP-Client-Name": "VS Code Copilot" }
    }
  }
}

// Claude Desktop — claude_desktop_config.json
// Claude Desktop bản phổ thông cần cầu nối mcp-remote cho HTTP server; điền URL/token qua args.
{
  "mcpServers": {
    "teamnexus": {
      "command": "npx",
      "args": [
        "-y", "mcp-remote",
        "https://api.teamnexus.cloud/mcp",
        "--header", "Authorization: Bearer tnx_mcp_...",
        "--header", "X-MCP-Client-Name: Claude Desktop"
      ]
    }
  }
}
```

> **Lý do Claude Desktop khác 3 nền tảng còn lại:** phiên bản desktop phổ biến chưa đọc trực tiếp `url` + `headers`; cấu hình qua `mcp-remote` là cách được tài liệu hoá rộng rãi và vẫn "1-click copy". Nếu team muốn bản `url` thuần, chỉ cần thêm nhánh thứ 2 trong hàm và một dòng `hint` trong UI — **không đổi interface**. Ghi quyết định này vào `K` của 16.4.

---

## 5. `T16.4.2` — Tab 3 & hai component mới

### 5.1. Sửa `WorkspaceSettingsPage.tsx` (5 điểm chạm chính xác)

1. Import: `RobotOutlined` (hoặc `ClusterOutlined`) và `McpServerSection`, `useWorkspaceMcp`.
2. `useState<'general' | 'integrations' | 'mcp'>('general')` (dòng ~51).
3. Gọi hook **sau** hook integrations (dòng ~74):
   ```ts
   const mcp = useWorkspaceMcp(workspaceId, !roleLoading && isManagerOrAdmin && activeTab === 'mcp')
   ```
4. `Tabs onChange`: `setActiveTab(key as 'general' | 'integrations' | 'mcp')`.
5. Chèn item thứ 3 **sau** item `integrations` (dòng ~291), `key: 'mcp'`:
   ```tsx
   {
     key: 'mcp',
     label: (
       <Space size={6} data-testid="workspace-mcp-tab">
         <RobotOutlined />
         <span>MCP Server</span>
       </Space>
     ),
     children: <McpServerSection {...mcp} />,
   }
   ```
6. **Không đổi**: `data-testid="open-settings-modal-btn"` (dòng 152) và toàn bộ tab 1/2; nút "Chỉnh Sửa Cài Đặt" vẫn chỉ hiện khi `activeTab === 'general'`.
7. Có thể cập nhật subtitle trang thành "Quản lý thông tin chung, phân quyền, tích hợp ngoài và AI Clients" (tuỳ chọn — nếu đổi, không test nào phụ thuộc).

### 5.2. `McpServerSection.tsx`

Props = toàn bộ return của hook (destructure) + `onOpenAiAction?: (logId: string) => void` không cần: modal tự fetch trong section (xem 5.4).

Bố cục `Flex vertical gap={24}` với 3 `Card`:

**(a) Card "Endpoint MCP Server"**
- `Typography.Text code` hoặc `span` font `var(--tn-font-mono)` chứa `endpointUrl ?? '—'`, `data-testid="mcp-endpoint-url"`.
- Nút copy `data-testid="copy-mcp-endpoint-btn"` (dùng đúng guard `navigator.clipboard?.writeText` + `message.error('Trình duyệt không cho phép sao chép — hãy bôi đen và sao chép thủ công.')` như `GitHubIntegrationSection`).
- `Tag` xanh `Stateless Streamable HTTP` (`whiteSpace: 'nowrap'`, `flexShrink: 0`).
- `mcpEnabled === false` ⇒ `Alert type="warning" showIcon title="MCP Server đang tắt trên máy chủ" description="POST /mcp trả 503 cho tới khi quản trị hệ thống bật Mcp:Enabled."` và disable nút tạo token.
- Nút chính `type="primary"` `data-testid="create-mcp-token-btn"` nhãn **"Tạo MCP Token"**.

**(b) Card "API Tokens"**
- `Table<McpTokenResponse>` `rowKey="id"` `data-testid="mcp-token-table"`, `pagination={false}`, `locale={{ emptyText: <Empty description="Chưa có MCP Token nào..." /> }}`.
- Cột: **Tên** (kèm `Tag` trạng thái nhỏ), **Tiền tố** (`<Text code>{tokenPrefix}••••</Text>`), **Scopes** (map catalog → `Tag color`), **Người tạo** (`createdByName`), **Lần dùng cuối** (`lastUsedAt ? dayjs(...).format('DD/MM/YYYY HH:mm') : 'Chưa dùng'`), **Hết hạn** (`expiresAt ? format : 'Không hết hạn'`), **Thao tác**:
  - `Popconfirm` **Thu hồi** (`data-testid={`revoke-mcp-token-${id}`}`), chỉ enable khi `status === 'Active'`; tiêu đề "Thu hồi token này? AI client đang dùng sẽ nhận 401 ngay lập tức."
  - `Popconfirm` **Xoá** (`data-testid={`delete-mcp-token-${id}`}`), chỉ enable khi `status !== 'Active'`; tooltip khi disabled: "Chỉ xoá được token đã thu hồi hoặc hết hạn."
- Trạng thái tag: `Active` → green "Đang hoạt động"; `Revoked` → red "Đã thu hồi"; `Expired` → orange "Hết hạn".

**(c) Card "Nhật ký Kiểm toán (Audit Logs)"**
- `Select` hoặc `Segmented` `data-testid="mcp-audit-filter"`, 6 lựa chọn: `Tất cả` (null), `Thành công` (`Succeeded`), `Bị từ chối` (`Denied`), `Yêu cầu không hợp lệ` (`InvalidRequest`), `Quá giới hạn` (`RateLimited`), `Lỗi` (`Failed`).
  > Bản nháp 16.4 chỉ liệt kê 5 nhãn và bỏ sót `InvalidRequest` (backend có thật, phát sinh khi AI client gửi tham chiếu/priority/quota sai). Gộp nó vào "Bị từ chối" sẽ làm bảng audit khó chẩn đoán; **thêm lựa chọn thứ 6** là quyết định chốt.
- `Table<McpAuditLogResponse>` `rowKey="id"` `data-testid="mcp-audit-table"`, `pagination={false}`; cột Thời gian, Token (`tokenName` + `clientName` nhỏ), Method/Tool (`<Text code>{targetName ?? rpcMethod}</Text>`), Độ trễ (`{latencyMs} ms` monospace), Trạng thái (Tag theo bảng màu: Succeeded green, Denied red, InvalidRequest orange, RateLimited gold, Failed volcano, kèm `errorCode` dưới dạng text nhỏ nếu có), Hành động:
  - `aiActionLogId` ⇒ `Button type="link"` `data-testid={`view-mcp-ai-action-${id}`}` "Xem đề xuất" (mở modal 5.4) + `Tag` `aiActionStatus`.
  - Không có ⇒ `—`.
- Nút **"Tải thêm"** `data-testid="mcp-audit-load-more"` chỉ render khi `auditHasMore`; `loading={auditLoading}`.

Trạng thái chung: `loading` lần đầu ⇒ `Spin`; `error` ⇒ `Alert type="error"` kèm nút "Thử lại" gọi `refreshAuditLogs` + reload (có thể thêm nút `reload` — nếu hook không expose, expose thêm `reload`).

### 5.3. `McpTokenCreateModal.tsx`

Props: `open`, `onClose`, `onCreate: (req) => Promise<CreateMcpTokenResponse | null>`, `oneTimeCreatedToken`, `onDismissOneTimeToken`, `endpointUrl`, `submitLoading?`.

- `Modal` `destroyOnHidden` `width={720}`; footer tự do.
- **Bước 1** (`oneTimeCreatedToken == null`):
  - `Form` gồm `name` (Input, maxLength 100, placeholder "VD: Cursor — Dev Backend"), `allowedScopes` (Checkbox.Group với `MCP_SCOPE_CATALOG`; mô tả dưới mỗi checkbox; mặc định tick `read`), `expiresInDays` (Radio.Group: `7`, `30` mặc định, `90`, `Không hết hạn` → `null`).
  - Khi tick `execute_agent`: `Alert type="warning" showIcon` "Scope này cho phép AI client kích hoạt ReAct Agent… giới hạn 10 lượt/giờ, chỉ chạy thẻ đã gán AI Persona và không tự đổi người phụ trách." `data-testid="mcp-execute-agent-warning"`.
  - Nút "Tạo Token" `data-testid="mcp-token-submit"`; validate: tên 2..100, ≥1 scope.
- **Bước 2** (đã có `oneTimeCreatedToken`):
  - `Alert type="warning" showIcon title="Khóa bí mật chỉ hiển thị đúng một lần" description="Sao chép và lưu ngay. Sau khi đóng hộp thoại, TeamNexus không thể hiển thị lại token này."`
  - Khung `<Text code copyable={false}>` chứa `plainToken` `data-testid="mcp-plain-token"` + nút "Sao chép token" `data-testid="copy-mcp-plain-token-btn"`.
  - `Tabs` 4 config (items theo `MCP_CLIENT_OPTIONS`), mỗi tab: `Typography.Text` fileName + hint, `<pre>` monospace khung xám chứa snippet, nút "Sao chép cấu hình" `data-testid="copy-mcp-config-btn"`.
  - Nút "Đóng" gọi `onDismissOneTimeToken()` rồi `onClose()` — **không giữ plaintext sau khi đóng**.
- Không dùng `dangerouslySetInnerHTML`; snippet render trong `<pre>{snippet}</pre>`.

### 5.4. Modal xem đề xuất (inline trong `McpServerSection`)

- State `selectedActionId: string | null` + `selectedAction: AiActionLogDetail | null` + `actionLoading`.
- Mở: `aiActionApi.getAiAction(id)` (đã có sẵn) → render `Modal` chứa `<AiActionLogItem log={selectedAction} ... />` với:
  - `onApprove` → `aiActionApi.approveAiAction(id)` → cập nhật detail + `refreshAuditLogs()` + `message.success('Đã phê duyệt đề xuất.')`.
  - `onReject` → `aiActionApi.rejectAiAction(id, note)` → tương tự.
  - `onUndo` → `aiActionApi.undoAiAction(id)` → tương tự.
  - `onFetchDetail` → `aiActionApi.getAiAction`.
- Nếu `aiActionLogId` không còn (404) ⇒ `message.error` và đóng modal.
- Mục đích: quản lý duyệt ngay tại tab MCP mà không phải rời trang; badge `[MCP]` (T16.4.3) sẽ xuất hiện trong modal này.

---

## 6. `T16.4.3` — Badge `[MCP]` & basis

### 6.1. `aiAction.types.ts`

Thêm vào `AiActionLog` (sau `updatedAt`, optional để fixture cũ không gãy):

```ts
/** Giai đoạn 16.3: 'mcp' khi đề xuất đến từ AI client bên ngoài; null với mọi nguồn nội bộ. */
source?: string | null
sourceLabel?: string | null
```

Thêm vào `AiActionBasis` (đã có index signature nên không bắt buộc, nhưng khai báo để autocomplete):

```ts
source?: string | null
tokenName?: string | null
tokenPrefix?: string | null
toolName?: string | null
clientName?: string | null
rationale?: string | null
```

### 6.2. `AiActionLogItem.tsx`

1. `ACTION_LABELS` bổ sung đúng 3 nhãn:
   ```ts
   PostComment: 'Đăng bình luận (AI đề xuất)',
   PostAttachment: 'Đính kèm tài liệu (AI đề xuất)',
   CreateKnowledgeDocument: 'Cập nhật Kho tri thức (RAG)',
   ```
2. Badge trong `Space` header (ngay sau `<Text strong>{ACTION_LABELS[...]}</Text>`, trước Tag `{taskCount} tasks`):
   ```tsx
   {log.source === 'mcp' && (
     <Tooltip title={`Nguồn: ${log.sourceLabel ?? 'External MCP Client'}`}>
       <Tag
         data-testid="ai-action-source-mcp"
         style={{
           color: '#7c3aed', borderColor: '#ddd6fe', backgroundColor: '#f5f3ff',
           fontWeight: 700, borderRadius: 10, whiteSpace: 'nowrap', flexShrink: 0,
         }}
       >
         MCP
       </Tag>
     </Tooltip>
   )}
   ```
   (`Tooltip` đã import sẵn? Hiện chưa — thêm vào import từ `antd`.)
3. `describeActionBasis`: chèn nhánh **đầu tiên**, trước nhánh GitHub:
   ```ts
   if (basis.source === 'mcp') {
     const tokenName = typeof basis.tokenName === 'string' && basis.tokenName ? basis.tokenName : 'Client'
     const toolName = typeof basis.toolName === 'string' && basis.toolName ? basis.toolName : 'tool'
     const reason = (typeof basis.rationale === 'string' && basis.rationale)
       || basis.descriptionExcerpt
       || ''
     return `MCP (${tokenName}) · ${toolName}${reason ? ` — ${reason}` : ''}`
   }
   ```
   Giữ nguyên 100% nhánh GitHub và Smart Setup phía sau (2 nhánh đó đang được test cũ phủ).
4. Vị trí hiển thị: Paragraph "Cơ sở phân tích" (dòng ~293) tự động dùng hàm trên khi mở "Chi tiết".

---

## 7. `T16.4.4` — Kiểm thử & E2E

### 7.1. Quy ước test

- Mock module đúng khuôn `WorkspaceIntegrations.test.tsx`: `vi.mock('../../services/mcpApi', () => ({ mcpApi: { ... vi.fn() } }))`; mock `useWorkspaceRole` (Manager), `useWorkspaceDetail`, `useWorkspaceMembers`, `AppHeader`, `boardApi`.
- Không mock `antd`; nếu cần chờ modal dùng `await screen.findByRole('dialog')` / `within(modal)`.
- Clipboard: jsdom không có `navigator.clipboard` ⇒ mỗi test copy phải `Object.assign(navigator, { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } })` (hoặc spy) **trước** click.
- Giữ nguyên toàn bộ test cũ; chỉ **thêm** case. Danh sách dưới đây gợi ý **27 case**; yêu cầu tối thiểu là **≥23 case mới** ⇒ `npm test` phải **≥ 832** (809 + 23). Nếu số thực tế khác, **ghi số đo thật** vào báo cáo và dùng nó để nâng baseline.

### 7.2. Danh sách case tối thiểu (đặt tên tiếng Anh như repo)

`mcpApi.test.ts` (6)
1. `listTokens_callsTheTokensEndpoint`
2. `createToken_postsNameScopesAndExpiry`
3. `revokeToken_postsToTheRevokeRoute`
4. `deleteToken_usesDelete`
5. `listAuditLogs_passesTakeCursorAndStatus`
6. `listAuditLogs_omitsUndefinedFilters`

`mcpConfigSnippets.test.ts` (6)
7. `cursorSnippet_isValidJsonAndCarriesBearerAndUrl`
8. `claudeDesktopSnippet_usesMcpRemoteBridgeWithHeaders`
9. `vscodeSnippet_usesServersWithHttpType`
10. `antigravitySnippet_usesMcpServersUrl`
11. `allSnippets_fallBackToThePlaceholderToken`
12. `allSnippets_escapeQuotesInTheToken` (token ký tự `"`/`\` vẫn parse được)

`McpServerSection.test.tsx` (≥10)
13. `rendersEndpointTokensAndAuditTables`
14. `showsDisabledWarningWhenMcpIsOff`
15. `opensCreateModalAndWarnsAboutExecuteAgentScope`
16. `creatingATokenShowsThePlainTokenOnce`
17. `switchingBetweenTheFourConfigTabsKeepsEachSnippet`
18. `closingTheModalDismissesTheOneTimeToken`
19. `revokeCallsTheApiForAnActiveToken`
20. `deleteIsDisabledForAnActiveTokenAndEnabledForARevokedOne`
21. `filtersAuditLogsByStatusAndShowsInvalidRequestOption`
22. `loadMoreAppendsTheNextAuditPage`
23. `viewActionOpensTheProposalModal` (mock `aiActionApi.getAiAction`)

`AiActionLogItem.test.tsx` (3 mới)
24. `rendersTheMcpBadgeWithTokenTooltipWhenSourceIsMcp`
25. `doesNotRenderTheMcpBadgeForInternalActions` (fixture cũ `source` undefined)
26. `describesAnMcpBasisWithTokenToolAndRationale`
27. `labelsPostCommentPostAttachmentAndKnowledgeDocument` (3 nhãn mới)

### 7.3. E2E thực chiến (bắt buộc, có bằng chứng)

**Local:**
```powershell
# DB (nếu chưa có) — dùng đúng image pgvector
docker run -d --name teamnexus-pg-16 -e POSTGRES_PASSWORD=postgres -p 5433:5432 pgvector/pgvector:pg18
# Override URL công khai để UI/IDE trỏ về local (mặc định là production!)
$env:Mcp__PublicEndpointUrl='http://localhost:5000/mcp'
dotnet run --project src/TeamNexus.Api          # http://localhost:5000
cd frontend; npm run dev                         # http://localhost:5173
npx @modelcontextprotocol/inspector              # transport: Streamable HTTP
```
- Inspector: URL `http://localhost:5000/mcp`; header `Authorization: Bearer tnx_mcp_...`, `X-MCP-Client-Name: MCP Inspector`.
- Tạo token trên UI (`Cài đặt → MCP Server → Tạo MCP Token`, tick `read,triage,propose`), copy config Cursor/Antigravity và kết nối thật.
- Thực hiện **Kịch bản Demo 3 phút** (`09-...` §8): `list_boards` → `get_board_overview` → `get_task_detail("TN-…")` → `search_workspace_knowledge` → `triage_task_draft` → `propose_create_subtasks` → mở Web UI duyệt (thấy badge `[MCP]`) → quan sát SignalR cập nhật Kanban → bấm `Undo` → mở tab MCP kiểm tra Audit Logs (`target_name=propose_create_subtasks`, `ai_action_status=Approved/Undone`).

**Bằng chứng cần chụp/lưu:** ảnh badge `[MCP]`, ảnh config 1-click, ảnh audit row + `latencyMs`, `curl`/Inspector output của `tools/list` (14 tool), xác nhận token sai ⇒ 401, thiếu scope ⇒ `ScopeDenied`, body >128 KB ⇒ 413, >60 req/phút ⇒ 429.

**Staging/Production:** lặp lại với `https://api.teamnexus.cloud/mcp` trên workspace test; **không** chạy `propose_*` lên dữ liệu thật ngoài workspace test.

---

## 8. `T16.4.5` — Gates & Đồng bộ Tài liệu

### 8.1. Gates (tất cả phải xanh, dán output thật vào báo cáo)

```powershell
# Backend (không đổi code, chỉ regression)
dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental -p:NuGetAudit=false
dotnet ef migrations has-pending-model-changes --project src/TeamNexus.Persistence --startup-project src/TeamNexus.Api
$env:TEAMNEXUS_TEST_DB='Host=localhost;Port=5433;Database=TeamNexus_Test;Username=postgres;Password=postgres'
dotnet test tests/TeamNexus.Api.Tests/TeamNexus.Api.Tests.csproj --no-build

# Frontend
cd frontend
npm run lint
npx tsc -b
npm test
npm run build
```

### 8.2. Nâng baseline CI (chỉ sau khi đo thật)

- `.github/workflows/ci-backend.yml`: `$total -lt 1346` → **`-lt 1571`**, sửa message "baseline hiện tại là 1571".
- `.github/workflows/ci-web.yml`: `$total -lt 799` → **số đo thật sau khi thêm test** (mục tiêu ≥832, **đo rồi mới điền**) + thêm 1 dòng comment lịch sử "Giai đoạn 16.4 = N (M file): MCP Server UI + badge [MCP]".
- Không nâng trước khi chạy; không để baseline thấp hơn số đo (ngược lại cũng sai tinh thần cổng).

### 8.3. Đồng bộ tài liệu

| File | Việc cần làm | Ghi chú |
|---|---|---|
| `project-docs/01-system-specification.md` | Thêm `### 13. Tối ưu Chi phí AI (Model Cascading) & Stateless MCP Server có Giải trình` sau dòng 117 (hết §12) | Nội dung: 14 tool/5 resource/3 prompt, 5 endpoint quản trị, `Pending → Approve → Undo`, token hash + live role check + rate limit, badge `[MCP]`. Viết sau khi E2E xong, số đo thật. |
| `project-docs/03-roadmap.md` | Đổi tiêu đề Giai đoạn 16 thành `✅ HOÀN THÀNH`; tick DoD thứ 4; cập nhật dòng bảng 16 (`16.1 ✅ · 16.2 ✅ · 16.3 ✅ · 16.4 ✅`, test BE/FE thật) | Dòng 17 giữ nguyên. |
| `project-docs/04-database-design.md` | **Chỉ kiểm tra**: §3.8 + 17 migrations + 37 bảng đã có từ 16.1 (dòng 422, 526) | Nếu khớp, ghi `L`: "04 đã đồng bộ từ 16.1, không sửa lại". Không tạo migration. |
| `README.md` | `1346` → **1571** BE; `799` → **FE thật**; badge Tests; `35 bảng / 16 migrations` → **37 / 17** (dòng 25, 149, 183, 218, 232, 238-239) | Đây là các chỗ đang stale; rà toàn file bằng grep `1346|799|35 bảng|16 Migration`. |
| `project-docs/tasks/phase-16-0-...master-plan.md` | Status line → `16.1 ✅ · 16.2 ✅ · 16.3 ✅ · 16.4 ✅`; bảng 16.4 → ✅; §3 thêm log 16.4 | |
| `project-docs/tasks/phase-16-4-...md` | §5 điền `K/L/BUG` + số đo; tick DoD §4 | |
| `project-docs/report/phase-16-stateless-mcp-server-test-report.md` | **Tạo mới** | Khuôn theo `phase-15-external-integrations-test-report.md`: 1) Tóm tắt sub-phase; 2) Số đo thật (BE/FE/lint/build/migration); 3) Hạng mục đã dựng; 4) Bảo mật & guardrails (401/403/404/413/429/503, scope/role, zero secret); 5) E2E MCP Inspector/IDE + demo 3 phút + latency; 6) Lỗi bắt được; 7) Bất biến & tài liệu đã đồng bộ; 8) Checklist production. **Không điền số ước lượng.** |

---

## 9. ⛔ Điều cấm & Bẫy kỹ thuật

1. **Không sửa backend** (`src/**`, migrations, DTO .NET). Backend 16.1–16.3 đã khoá hợp đồng.
2. Không cài npm package mới; không Tailwind; không `dangerouslySetInnerHTML`; không `line-through`.
3. Không đổi/xoá `data-testid` cũ (`open-settings-modal-btn`, `workspace-integrations-tab`, toàn bộ testid của webhook/GitHub), không weaken/xoá test cũ.
4. **Không gọi MCP API khi tab chưa mở** — các test cũ của `WorkspaceIntegrations.test.tsx` không mock `mcpApi`; gọi sớm sẽ làm chúng đỏ hoặc treo. Hook phải tôn trọng `enabled`.
5. **One-time token**: chỉ giữ trong state của hook; xoá khi đóng modal, khi rời tab (enabled=false), khi đổi workspace; không localStorage/sessionStorage/console.log.
6. Ant Design v6 trong repo dùng `Alert title=` (không phải `message=`), `Modal destroyOnHidden`, `Tabs items`. Theo đúng code hiện hữu, đừng theo docs AntD v5.
7. `dayjs` cho mọi định dạng thời gian; giờ hiển thị theo locale người dùng (`DD/MM/YYYY HH:mm`).
8. `Popconfirm` bên trong `Table` cell: dùng `onConfirm` async, giữ `loading` theo `id` để không khoá cả bảng.
9. `McpServerSection` phải chịu được `tokens = []`, `auditLogs = []`, `endpointUrl = null`, `error != null`, `mcpEnabled = false` (test riêng).
10. `Table` AntD v6 cần `rowKey`; đừng dùng index.
11. Không tự thêm `source` badge cho nơi khác ngoài `AiActionLogItem` (Agent chat proposal card không nằm trong phạm vi).
12. Mọi copy tiếng Việt tự nhiên, có dấu; thuật ngữ kỹ thuật giữ tiếng Anh (token, scope, audit log).

---

## 10. Definition of Done & mẫu báo cáo gửi lại

**DoD (đối chiếu §4 bản nháp 16.4):**
- [ ] 4 file mới + 4 file sửa đúng phạm vi; không đụng file khác.
- [ ] `npm run lint` 0/0, `npx tsc -b` exit 0, `npm test` ≥ 832 PASS / 0 FAIL, `npm run build` exit 0.
- [ ] Backend regression: build 0/0, `has-pending` sạch, **1.571 PASS / 0 Fail / 0 Skip**.
- [ ] E2E Inspector/IDE: `tools/list` = 14; `Propose → Approve (badge [MCP]) → SignalR → Undo`; audit ghi đủ; 401/403/413/429 đã kiểm.
- [ ] Docs: `01` §13, `03` hoàn thành, `README` số thật, `04` verify, master plan, phase-16-4 §5, report mới.
- [ ] CI baseline BE=1571, FE=số đo thật; không nâng trước khi đo.

**Gửi lại Lead (ngắn gọn, kèm bằng chứng):**
```
Sub-phase 16.4 — HOÀN THÀNH
Số đo: FE lint/tsc/test/build = … ; BE 1571/0/0 ; migration sạch
Files: 4 NEW + 4 MODIFY + 4 test files (liệt kê)
E2E: Inspector tools/list=14; demo Propose→Approve→SignalR→Undo PASS; ảnh/audit row kèm
Docs: 01/03/04/README/CI/report đã cập nhật
K/L/BUG: (dán nguyên văn mục §5 trong phase-16-4)
Rủi ro còn lại: (nếu có)
```

---

## 11. Quyết định đã chốt & câu hỏi mở (ghi vào `K/L` khi thi hành)

**Đã chốt tại tài liệu này:**
- Badge `#7c3aed` hardcode (không thêm design token; token hiện có là xanh trung tính).
- VS Code dùng `servers` + `type: 'http'`; Claude Desktop dùng cầu `mcp-remote`; Cursor/Antigravity dùng `mcpServers` + `url` + `headers`.
- Audit filter có **6** lựa chọn (thêm `InvalidRequest`).
- "Xem đề xuất" mở **modal inline** dùng `AiActionLogItem` + `aiActionApi` (không thêm route, không sửa drawer).
- Hook xoá plaintext khi rời tab/đóng modal; không persist.

**Cần xác nhận khi chạy thật (nếu khác, ghi `L` và báo Lead, đừng tự đổi hợp đồng):**
- Claude Desktop bản đang dùng có hỗ trợ trực tiếp `url`+`headers` không — nếu có, thêm nhánh snippet thứ 2 và giữ mcp-remote làm mặc định.
- `Mcp:PublicEndpointUrl` ở môi trường staging/production có đúng `https://api.teamnexus.cloud/mcp`; local phải override env như §7.3.
- Nếu số test FE thực tế khác dự kiến, **số đo thắng tài liệu** — cập nhật baseline theo số đo.

---

### Phụ lục A — Bảng màu/Trạng thái dùng thống nhất

| Audit status | Nhãn VI | `Tag` color |
|---|---|---|
| `Succeeded` | Thành công | `green` |
| `Denied` | Bị từ chối | `red` |
| `InvalidRequest` | Yêu cầu không hợp lệ | `orange` |
| `RateLimited` | Quá giới hạn | `gold` |
| `Failed` | Lỗi | `volcano` |

| Token status | Nhãn VI | `Tag` color |
|---|---|---|
| `Active` | Đang hoạt động | `green` |
| `Revoked` | Đã thu hồi | `red` |
| `Expired` | Hết hạn | `orange` |

### Phụ lục B — Lệnh kiểm tra nhanh hợp đồng backend (không cần UI)

> Chạy trong **Git Bash / WSL** (hoặc dùng `curl.exe` trong PowerShell) để giữ cú pháp `\` xuống dòng.

```bash
# 1) Login lấy cookie + CSRF (dùng tài khoản Manager) rồi tạo token
curl -c cookies.txt -X POST http://localhost:5000/api/auth/login -H "Content-Type: application/json" -d '{"email":"...","password":"..."}'
curl -b cookies.txt "http://localhost:5000/api/auth/antiforgery?json=true"
curl -b cookies.txt -X POST "http://localhost:5000/api/workspaces/<ws>/integrations/mcp/tokens" \
  -H "Content-Type: application/json" -H "X-XSRF-TOKEN: <token>" \
  -d '{"name":"E2E Inspector","allowedScopes":["read","triage","propose"],"expiresInDays":7}'

# 2) Kiểm tra /mcp bằng token vừa tạo (initialize)
curl -X POST http://localhost:5000/mcp \
  -H "Authorization: Bearer tnx_mcp_..." -H "X-MCP-Client-Name: curl" \
  -H "Content-Type: application/json" -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-11-25","capabilities":{},"clientInfo":{"name":"curl","version":"1"}}}'
```
