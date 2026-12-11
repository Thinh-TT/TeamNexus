# Giai đoạn 16.4 — Giao diện Quản trị MCP (Luminous Enterprise v4.2), Badge `[MCP]`, Kiểm thử E2E & Đồng bộ Tài liệu Đợt B

> **Thuộc:** [Giai đoạn 16 — Stateless MCP Server có Giải trình](./phase-16-0-stateless-mcp-server-master-plan.md)
> **Tham chiếu thiết kế:** [`09-stateless-mcp-server-design.md`](../09-stateless-mcp-server-design.md) §6.2, §6.3, §7.2 & §8.
> **Tiền đề:** Sub-phase `16.1` → `16.3` đã hoàn tất 100% ở Backend (Migration #17, 5 API quản trị Token/Audit, `POST /mcp` đủ 14 Tools · 5 Resources · 3 Prompts, Append-Only `source`/`sourceLabel` trên `AiActionLogResponse`).
> **Trạng thái:** ⏳ **CHƯA BẮT ĐẦU (`T16.4.1` → `T16.4.5`)**

---

## 1. Mục tiêu của Sub-phase 16.4

1. Xây dựng lớp hợp đồng TypeScript, API Client (`mcpApi.ts`), custom hook lazy-load (`useWorkspaceMcp.ts`) và bộ sinh cấu hình JSON 1-click (`mcpConfigSnippets.ts`) cho **4 AI IDE phổ biến** (Cursor, Claude Desktop, VS Code Copilot, Antigravity).
2. Nâng cấp **`WorkspaceSettingsPage.tsx`** thêm **Tab 3 (`key="mcp"`, nhãn `"MCP Server"`)** chứa `McpServerSection.tsx` & `McpTokenCreateModal.tsx` (quản lý Token, cảnh báo plaintext 1 lần, 4 Tab Copy JSON Config, bảng Audit Logs keyset) chuẩn **Luminous Enterprise v4.2** mà không ảnh hưởng Tab 1 (`general`) và Tab 2 (`integrations`).
3. Nâng cấp **`AiActionLogItem.tsx`** hiển thị huy hiệu nguồn **`MCP`** (màu Electric Violet `#7c3aed` kèm Tooltip tên Token), hiển thị mô tả `basis` rõ ràng cho đề xuất nguồn MCP và bổ sung đầy đủ `ACTION_LABELS` tiếng Việt.
4. Viết đầy đủ kiểm thử Vitest (bảo toàn 100% test & `data-testid` cũ) và thực hiện kiểm chứng E2E thực tế kết nối MCP Inspector / AI IDE vào `POST /mcp`.
5. Vượt qua toàn bộ cổng kiểm thử Backend + Frontend, thực hiện **Đồng bộ Tài liệu Đợt B** (`01`, `03`, `04`, `README.md`, nâng ngưỡng CI thực tế trong `ci-backend.yml` / `ci-web.yml`) và ban hành báo cáo nghiệm thu `project-docs/report/phase-16-stateless-mcp-server-test-report.md`.

---

## 2. Danh sách Tasks Chi tiết (`T16.4.1` → `T16.4.5`)

### Task `T16.4.1` — TypeScript Contracts, `mcpApi`, `useWorkspaceMcp` & `mcpConfigSnippets`

- **Files tạo mới (`[NEW]`):**
  - `frontend/src/features/workspace/types/mcp.types.ts`
  - `frontend/src/features/workspace/services/mcpApi.ts`
  - `frontend/src/features/workspace/hooks/useWorkspaceMcp.ts`
  - `frontend/src/features/workspace/utils/mcpConfigSnippets.ts`
- **Files chỉnh sửa (`[MODIFY]`):**
  - `frontend/src/features/ai/types/aiAction.types.ts`
- **Chi tiết thực hiện:**
  1. **`aiAction.types.ts`:**
     - Thêm tùy chọn `source?: string | null` và `sourceLabel?: string | null` vào `AiActionLog` (tương thích ngược 100% với toàn bộ fixture test hiện có).
     - Bổ sung các trường tùy chọn `source?: string`, `tokenName?: string`, `toolName?: string`, `clientName?: string`, `rationale?: string` vào `AiActionBasis`.
  2. **`mcp.types.ts` & `mcpApi.ts`:**
     - Định nghĩa `McpScope = 'read' | 'triage' | 'propose' | 'execute_agent'`, `McpTokenResponse`, `CreateMcpTokenRequest`, `CreateMcpTokenResponse`, `McpTokenListResponse`, `McpAuditLogResponse`, `McpAuditPageResponse`.
     - Dùng `httpClient` (Axios có sẵn CSRF header) cho 5 endpoint dưới `/workspaces/${workspaceId}/integrations/mcp/...`: `listMcpTokens`, `createMcpToken`, `revokeMcpToken`, `deleteMcpToken`, `listMcpAuditLogs`.
  3. **`useWorkspaceMcp.ts`:**
     - Theo đúng mẫu `useWorkspaceIntegrations(workspaceId, enabled)`: chỉ tải dữ liệu khi `enabled === true` (Tab 3 `mcp` đang mở). Quản lý state `tokens`, `endpointUrl`, `mcpEnabled`, `auditLogs`, `nextAuditCursor`, `oneTimeCreatedToken` (cho phép xóa sạch khỏi RAM bằng `dismissOneTimeToken()` khi đóng modal), cùng actions `createToken`, `revokeToken`, `deleteToken`, `loadMoreAuditLogs`, `refreshAuditLogs`.
  4. **`mcpConfigSnippets.ts`:**
     - Hàm thuần sinh chuỗi JSON cấu hình chuẩn cho 4 nền tảng:
       - `cursor` (`.cursor/mcp.json`)
       - `claudeDesktop` (`claude_desktop_config.json`)
       - `vscode` (`.vscode/mcp.json` với trường `"type": "http"`)
       - `antigravity` (`mcp_config.json`)
     - Luôn điền sẵn `endpointUrl`, header `Authorization: Bearer <plainToken hoặc placeholder>` và `X-MCP-Client-Name`.

---

### Task `T16.4.2` — Xây dựng `McpServerSection`, `McpTokenCreateModal` & Gắn Tab 3 vào `WorkspaceSettingsPage`

- **Files tạo mới (`[NEW]`):**
  - `frontend/src/features/workspace/components/McpServerSection.tsx`
  - `frontend/src/features/workspace/components/McpTokenCreateModal.tsx`
- **Files chỉnh sửa (`[MODIFY]`):**
  - `frontend/src/features/workspace/pages/WorkspaceSettingsPage.tsx`
- **Chi tiết thực hiện:**
  1. **Tích hợp Tab 3 trên `WorkspaceSettingsPage.tsx`:**
     - Mở rộng `activeTab` thành `'general' | 'integrations' | 'mcp'`.
     - **Giữ nguyên 100%** Tab 1 (`general`, `data-testid="open-settings-modal-btn"`) và Tab 2 (`integrations`, `OutboundWebhooksSection` + `GitHubIntegrationSection`).
     - Thêm Tab 3 (`key="mcp"`, icon `ClusterOutlined` hoặc `RobotOutlined`, nhãn `MCP Server`) gắn `McpServerSection` với `useWorkspaceMcp(workspaceId, !roleLoading && isManagerOrAdmin && activeTab === 'mcp')`.
  2. **`McpServerSection.tsx` (chuẩn Luminous Enterprise v4.2, 100% tiếng Việt, không dùng Tailwind / không `dangerouslySetInnerHTML`):**
     - **Thẻ Thông tin Endpoint MCP:** Hiển thị địa chỉ `endpointUrl` bằng phông `var(--tn-font-mono)` (`JetBrains Mono`) kèm nút sao chép nhanh, Tag `Stateless Streamable HTTP` (`whiteSpace: 'nowrap'`, `flexShrink: 0`), trạng thái đang bật/tắt và nút **`Tạo MCP Token`** (`data-testid="create-mcp-token-btn"`).
     - **Bảng Danh sách API Tokens:** Cột Tên Token, Tiền tố (`tokenPrefix`, monospace), Scopes (Tag màu ngữ nghĩa: `read` xanh dương, `triage` tím nhạt, `propose` hổ phách, `execute_agent` đỏ/tím đậm), Người tạo, Lần dùng cuối, Hết hạn, Trạng thái (`Đang hoạt động` / `Đã thu hồi` / `Hết hạn`), và thao tác **Thu hồi** (Popconfirm) / **Xóa** (chỉ bật khi đã thu hồi hoặc hết hạn).
     - **Bảng Nhật ký Kiểm toán MCP (`Audit Logs`):** Bộ lọc trạng thái (`Tất cả`, `Thành công`, `Bị từ chối`, `Quá giới hạn`, `Lỗi`), cột Thời gian, Token, Client, Method / Tool (`JetBrains Mono`), Độ trễ (`{latencyMs} ms`, monospace), Trạng thái, và nút xem đề xuất nếu có `aiActionLogId`; nút **Tải thêm** theo `nextCursor`.
  3. **`McpTokenCreateModal.tsx` (luồng 2 bước gọn gàng):**
     - **Bước 1 (Khởi tạo):** Nhập tên token, chọn Scopes qua Checkbox kèm giải thích rõ quyền hạn từng scope; hiển thị `Alert` màu cảnh báo khi tích `execute_agent` (chú thích giới hạn 10 lượt/giờ & chỉ chạy thẻ đã gán AI Agent); chọn thời hạn (`7 ngày`, `30 ngày` mặc định, `90 ngày`, `Không hết hạn`).
     - **Bước 2 (Hiển thị 1 lần & 1-Click Copy Config):** Hiển thị `Alert type="warning"` nhấn mạnh *"Khóa bí mật chỉ hiển thị đúng một lần và không thể xem lại sau khi đóng"*, khung copy `plainToken`, và **4 Tab Copy JSON Config** (`Cursor`, `Claude Desktop`, `VS Code`, `Antigravity`) kèm nút `Sao chép cấu hình`.

---

### Task `T16.4.3` — Huy hiệu Nguồn `[MCP]` & Mô tả Basis trên `AiActionLogItem`

- **Files chỉnh sửa (`[MODIFY]`):**
  - `frontend/src/features/ai/components/AiActionLogItem.tsx`
- **Chi tiết thực hiện:**
  1. Bổ sung các nhãn tiếng Việt còn thiếu vào `ACTION_LABELS`:
     - `PostComment: 'Đăng bình luận (AI đề xuất)'`
     - `PostAttachment: 'Đính kèm tài liệu (AI đề xuất)'`
     - `CreateKnowledgeDocument: 'Cập nhật Kho tri thức (RAG)'`
  2. Khi `log.source === 'mcp'`: hiển thị huy hiệu `Tag` màu tím Electric Violet (`#7c3aed`, `whiteSpace: 'nowrap'`, `flexShrink: 0`, `data-testid="ai-action-source-mcp"`) mang chữ **`MCP`** bọc trong `Tooltip` hiển thị `Nguồn: ${log.sourceLabel ?? 'External MCP Client'}` ngay cạnh nhãn hành động.
  3. Cập nhật `describeActionBasis(basis)`:
     - Nếu `basis.source === 'mcp'`: hiển thị gọn rõ dạng `MCP (${basis.tokenName ?? 'Client'}) · ${basis.toolName ?? 'tool'} — ${basis.rationale ?? basis.descriptionExcerpt ?? ''}`.
     - Giữ nguyên toàn bộ nhánh GitHub & Smart Setup cũ phía sau để bảo toàn 100% test hiện có.

---

### Task `T16.4.4` — Kiểm thử Frontend Vitest & Kiểm chứng E2E Thực chiến với MCP Client

- **Files tạo mới / chỉnh sửa (`[NEW]` / `[MODIFY]`):**
  - `[NEW]` `frontend/src/features/workspace/services/__tests__/mcpApi.test.ts`
  - `[NEW]` `frontend/src/features/workspace/utils/__tests__/mcpConfigSnippets.test.ts`
  - `[NEW]` `frontend/src/features/workspace/components/__tests__/McpServerSection.test.tsx`
  - `[MODIFY]` `frontend/src/features/ai/components/__tests__/AiActionLogItem.test.tsx` (hoặc tạo mới nếu chưa có file test riêng cho `AiActionLogItem`)
- **Các ca kiểm thử Vitest bắt buộc (`>= 20` bài test mới):**
  - `mcpApi.test.ts`: xác nhận gọi đúng đường dẫn và payload cho cả 5 endpoint.
  - `mcpConfigSnippets.test.ts`: xác nhận JSON hợp lệ (`JSON.parse` thành công) cho cả 4 nền tảng Cursor / Claude Desktop / VS Code / Antigravity, có chứa đúng `Authorization: Bearer ...` và URL endpoint.
  - `McpServerSection.test.tsx`:
    - Render endpoint URL, bảng token và bảng audit logs.
    - Mở modal tạo token → chọn scopes → submit → hiển thị `plainToken` 1 lần + chuyển giữa 4 tab JSON Config → đóng modal xác nhận `dismissOneTimeToken` xóa khỏi state.
    - Bấm Thu hồi token → gọi `revokeToken`; kiểm tra nút Xóa chỉ hoạt động khi token đã thu hồi/hết hạn.
  - `AiActionLogItem`: hiển thị đúng badge `MCP` + `describeActionBasis` khi `source === 'mcp'`, và không render badge `MCP` với các fixture cũ (`source === undefined`).
- **Kiểm chứng E2E thực chiến (Local Docker `pgvector/pgvector:pg18` + Staging/Production):**
  - Kết nối thật từ **MCP Inspector** hoặc **Antigravity / Cursor** tới `POST /mcp` bằng Token vừa tạo trên Web UI.
  - Diễn tập trọn vẹn **Kịch bản Demo 3 phút Bảng D** (`09-stateless-mcp-server-design.md` §8): `get_task_detail("TN-...")` → `search_workspace_knowledge` → `triage_task_draft` (ONNX Cascade) → `propose_create_subtasks` → Duyệt trên Web UI (có badge `[MCP]`) → SignalR cập nhật Kanban → Bấm `Undo` khôi phục 100% → Kiểm tra bảng **MCP Audit Logs**.

---

### Task `T16.4.5` — Verification Gates, Đồng bộ Tài liệu Đợt B & Báo cáo Nghiệm thu

- **Files chỉnh sửa / tạo mới (`[MODIFY]` / `[NEW]`):**
  - `[MODIFY]` `project-docs/01-system-specification.md` (bổ sung phân hệ **13. Tối ưu Chi phí AI (Model Cascading) & Stateless MCP Server có Giải trình** sau khi đã chạy thật)
  - `[MODIFY]` `project-docs/03-roadmap.md` (cập nhật Giai đoạn 16 sang `✅ Hoàn thành` cùng số đo thực tế migration `17`, Backend tests, Frontend tests)
  - `[MODIFY]` `project-docs/04-database-design.md` (cập nhật từ `16` → **`17` EF Core migrations**, `35` → **`37` bảng vật lý**, bổ sung ERD & đặc tả `workspace_mcp_tokens`, `mcp_audit_logs`)
  - `[MODIFY]` `README.md` (cập nhật số đo thực tế `37 bảng`, `17 migrations`, số lượng test BE & FE mới)
  - `[MODIFY]` `.github/workflows/ci-backend.yml` & `.github/workflows/ci-web.yml` (nâng ngưỡng test tối thiểu bằng số đo thực tế vừa chạy)
  - `[NEW]` `project-docs/report/phase-16-stateless-mcp-server-test-report.md` (báo cáo nghiệm thu chi tiết kết quả build, test, bảo mật, độ trễ và E2E MCP Inspector/IDE)
- **Cổng Kiểm thử Bắt buộc (Toàn bộ phải XANH 100%):**
  ```powershell
  # Backend
  dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental
  dotnet ef migrations has-pending-model-changes --project src/TeamNexus.Persistence --startup-project src/TeamNexus.Api
  dotnet test tests/TeamNexus.Api.Tests/TeamNexus.Api.Tests.csproj --no-build

  # Frontend (chạy trong thư mục frontend/)
  npm run lint
  npx tsc -b
  npm test
  npm run build
  ```

---

## 3. ⛔ KHÔNG được làm trong Sub-phase 16.4

- **KHÔNG** cài thêm gói npm mới nếu không có phê duyệt tường minh của người dùng (dùng trọn vẹn `antd`, `@ant-design/icons`, `dayjs` sẵn có).
- **KHÔNG** dùng Tailwind CSS hay `dangerouslySetInnerHTML`.
- **KHÔNG** xóa hoặc đổi tên bất kỳ `data-testid` hiện có nào (đặc biệt `open-settings-modal-btn` trên `WorkspaceSettingsPage`).
- **KHÔNG** xóa hay hạ điều kiện các bài test Vitest/xUnit cũ; **KHÔNG** điền số liệu test/latency ước lượng vào báo cáo nghiệm thu hoặc nâng ngưỡng CI trước khi chạy thật.

---

## 4. Tiêu chí Nghiệm thu (Definition of Done — Sub-phase 16.4)

- [ ] Frontend `npm run lint` (`0/0`), `npx tsc -b` (`exit 0`), `npm test` (100% PASS, tăng `>= 20` test mới), `npm run build` (`exit 0`).
- [ ] Backend `dotnet build` (`0/0`), `has-pending-model-changes` sạch, `dotnet test` toàn bộ PASS (`0 Fail`, `0 Skip`).
- [ ] Kết nối thành công từ MCP Inspector / AI IDE ngoài vào `POST /mcp`, hoàn tất luồng `Propose → Approve → SignalR → Undo` và kiểm chứng hiển thị trên bảng `MCP Audit Logs` + badge `[MCP]`.
- [ ] Hoàn tất đồng bộ tài liệu Đợt B (`01`, `03`, `04`, `README.md`, `ci-*.yml`) và ban hành `phase-16-stateless-mcp-server-test-report.md`.

---

## 5. Nhật ký Thi hành (Điền sau khi hoàn tất 16.4)

- **Key Decisions (`K`):** *(Chưa thi hành)*
- **Intentional Deviations (`L`):** *(Chưa thi hành)*
- **Bugs Caught (`BUG`):** *(Chưa thi hành)*
