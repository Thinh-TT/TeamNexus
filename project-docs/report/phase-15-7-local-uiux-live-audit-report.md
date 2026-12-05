# Báo cáo Live Test Web Local & Danh mục Cải thiện UI/UX (TeamNexus v4.2 — Post Phase 15.6)

> **Mã báo cáo:** `PHASE-15.7-LOCAL-UIUX-LIVE-AUDIT`  
> **Môi trường kiểm thử:** Web Local (`http://localhost:5173`) kết nối Backend Local (`http://localhost:5000`) & PostgreSQL 18 `pgvector` (`localhost:5432`)  
> **Công cụ kiểm thử:** Chrome DevTools MCP (`take_snapshot`, `take_screenshot`, `list_console_messages`, `list_network_requests`, `evaluate_script`), Viewport `1536×730`  
> **Tài khoản kiểm thử:** `3944_Trần Trường Thịnh` (`Admin` / `Owner`), Workspace `Không Gian Làm Việc Chính`  
> **Ngày thực hiện:** 05/12/2026  
> **Trạng thái hiện tại:** Đã hoàn tất khắc phục và nghiệm thu tự động **100% toàn bộ 18/18 mục** (`A: 5/5 High`, `B: 9/9 Medium`, `C0: ObserverAlertsPanel`, `C: 3/3 Low–Medium`).

---

## 1. Kịch bản Live Test đã thực thi (7 Chặng)

1. **Chặng 1 — Root Hub (`/`), Notification Center & Profile (`/profile`):** Kiểm tra bố cục trang chủ, chuông thông báo, chuyển trang hồ sơ, theo dõi network & console.
2. **Chặng 2 — Workspace Shell & Dashboard (`/workspaces/:id/dashboard`):** Kiểm tra Left Sidebar, Breadcrumb, 5 thẻ KPI, Điểm sức khỏe dự án (`Project Health Score`), khối *Task của tôi*, cảnh báo AI Observer.
3. **Chặng 3 — Danh sách Bảng (`/boards`) & Bảng Kanban (`/boards/:boardId`):** Kiểm tra thanh công cụ, hiển thị thẻ (`TN-xxx`, GitHub PR/Issue chips, trạng thái hoàn thành, cột *Chờ làm rõ*).
4. **Chặng 4 — Chi tiết Thẻ (`TaskDetailModal`) & Hybrid AI (Jev 1.13 + ONNX Cascade + Agent Chat Panel):** Chạy thực tế Auto-Triage (`Local AI · $0`), Gợi ý người làm (Jev), mở AI Agent Chat Drawer.
5. **Chặng 5 — Tìm kiếm xuyên bảng (`/search`) & Báo cáo (`/reports`):** Kiểm tra bộ lọc đa tiêu chí, kết quả tìm kiếm, Mini-Stats, tiến độ & bảng tổng hợp.
6. **Chặng 6 — Kho tri thức RAG (`/knowledge`), Thành viên AI (`/members`), Nhật ký hoạt động (`/activity`):** Kiểm tra trạng thái RAG, AI Personas showcase, bảng thành viên và Continuous Timeline.
7. **Chặng 7 — Cài đặt & Tích hợp Phase 15 (`/settings`):** Kiểm tra tab Cài đặt chung, Outbound Webhook (Slack/Discord), Inbound GitHub Webhook và bảng 30 sự kiện GitHub gần nhất.

---

## 2. Danh mục Phát hiện & Đề xuất Cải thiện

### Nhóm A — Lỗi UI/UX & Lệch dữ liệu ưu tiên cao (`High`)

| Mã | Màn hình / Thành phần | Mô tả hiện trạng | Đề xuất khắc phục | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| **A1** | `TaskDetailModal` → *Gợi ý người làm (Jev)* (`AssigneeSuggestion`) | Nhãn thời gian `81ms` trong hộp *Đánh giá phân công* bị bẻ dọc thành 4 dòng (`8 / 1 / m / s`) do thiếu `whiteSpace: 'nowrap'` và `flexShrink: 0` trong cột thuộc tính hẹp. | Bọc phần hiển thị latency với `whiteSpace: 'nowrap'`, `flexShrink: 0` và đặt `flex: 1, minWidth: 0` cho nhóm tiêu đề bên trái. | ✅ Đã khắc phục |
| **A2** | `TaskCard` ↔ `TaskDetailModal` ↔ `TaskSearchPage` | Lệch hiển thị người phụ trách: thẻ `TN-25` (`3944_Trần Trường Thịnh`) và `TN-26` hiển thị icon robot tím AI ở góc phải dưới trên Kanban, nhưng khi mở `TaskDetailModal` của `TN-26` thì ô *Người thực hiện* trống (`Chọn người thực hiện`), còn ở `/search` thẻ `TN-25` báo `Chưa gán`. | **Root cause ở Backend:** đổi `TaskReadHelpers.ResolveAssigneeIsAiAgentAsync` (`Task<bool>`) thành `ResolveAiAgentAssigneeIdsAsync` (`Task<HashSet<Guid>>`) + `IsTaskAssignedToAiAgent(...)` và áp dụng per-task tại `BoardService`, `TaskService`, `TaskSearchService`, `TaskAutomationService` kèm 2 unit test trong `TaskReadHelpersTests`. | ✅ Đã khắc phục |
| **A3** | `BoardListPage` (`/boards`) | Tiêu đề phụ lộ nguyên GUID thô (`Workspace: 7c02014a-bbed-44a2-a7d9-c866c0e44ddb`); thanh toolbar lặp lại toàn bộ 7 nút điều hướng đã có ở Left Sidebar (*Tổng quan, Tìm kiếm, Thành viên, Kho tri thức, Báo cáo, Hoạt động, Cài đặt*). | Nạp tên workspace thật qua `workspaceApi.get(workspaceId)` (fail-soft fallback tiếng Việt, không lộ GUID); gỡ 7 nút điều hướng trùng Sidebar và giữ 4 nút đặc thù (*Làm mới, Lịch sử AI, Tạo board bằng AI, Tạo Bảng Mới*). | ✅ Đã khắc phục |
| **A4** | `TaskCard` (cột *Chờ làm rõ*) | Hộp câu hỏi làm rõ màu vàng trên thẻ `TN-24` hiển thị toàn bộ 20+ dòng văn bản thô không cắt ngắn, chiếm tràn 100% chiều cao cột Kanban và đẩy footer thẻ ra ngoài khung nhìn. | Thay `Typography.Paragraph` bằng `div` thuần với `flex: 1, minWidth: 0, display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden', textOverflow: 'ellipsis'`. | ✅ Đã khắc phục |
| **A5** | `WorkspaceMembersPage` (`/members`) | Khối showcase hardcode 5 AI Persona (`@Researcher`, `@Developer`, `@Tester`, `@Reviewer`, `@Writer`) không khớp với 4 persona thật của backend Phase 14.7 (`general`, `scrum_master`, `tech_lead`, `qa_security`); badge `Sẵn sàng →` trên `@Researcher` bị rớt dấu `→` xuống dòng thứ 2. | Đồng bộ đúng 4 AI Persona chuẩn của hệ thống (Phương án 1): đối chiếu `members` theo `personaKey`, persona đang hoạt động hiện `Sẵn sàng →` (`whiteSpace: 'nowrap', flexShrink: 0`) và click lọc theo `assigneeId` thật; persona chưa kích hoạt hiện `Chưa kích hoạt`. | ✅ Đã khắc phục |

---

### Nhóm B — Trải nghiệm, Nhất quán dữ liệu & Giao diện (`Medium`)

| Mã | Màn hình / Thành phần | Mô tả hiện trạng | Đề xuất khắc phục | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| **B1** | `WorkspaceShell` (Sidebar & Breadcrumb) | Sidebar hiện mã GUID rút gọn `WS #7C02014A`, Breadcrumb hiện chữ cứng `"Workspace"`. | Tạo `WorkspaceContext` nạp tên workspace thật một lần tại `WorkspaceShell` và hiển thị trên cả Sidebar lẫn `AppHeader` Breadcrumb (kèm `ellipsis` + tooltip). | ✅ Đã khắc phục |
| **B2** | `WorkspaceDashboardPage` (`/dashboard`) | 5 thẻ KPI bị kéo cao thừa ~65% khoảng trắng để khớp chiều cao thẻ *Sức khỏe dự án*. | Chuyển sang bố cục Bento 2 cột (`xl={17}` / `xl={7}`), bỏ stretch thừa chiều cao trên 5 thẻ KPI và bổ sung dòng chú thích phụ (tỉ lệ %, số bảng, trạng thái). | ✅ Đã khắc phục |
| **B3** | `WorkspaceDashboardPage` (*Task của tôi*) | KPI báo `Thẻ mở của tôi: 3` nhưng cả 3 tab bên dưới (*Quá hạn / Sắp đến hạn / Mới giao*) đều `(0)`. | Triển khai Cách 1: hiển thị tag `"{N} thẻ đang mở"` + nút `"Xem tất cả →"` ở header card và trong Empty state, dẫn thẳng tới `/search` lọc sẵn thẻ mở của người dùng. | ✅ Đã khắc phục |
| **B4** | `WorkspaceSettingsPage` (Tab Tích hợp — Bảng Webhook) | Cột `THAO TÁC` có 4 nút khiến nút Xoá bị rớt xuống dòng thứ 2 lẻ loi. | Mở rộng cột `width: 270` và dùng `<Flex align="center" gap={6} wrap="nowrap">` giữ trọn 4 thao tác thẳng hàng. | ✅ Đã khắc phục |
| **B5** | `WorkspaceSettingsPage` (Tab Tích hợp — GitHub Webhook) | Nhật ký sự kiện in text nội bộ dev (`"chưa được xử lý trong giai đoạn 15.3"`), chưa có bộ lọc trạng thái (`Processed/Ignored/Failed`), thiếu cảnh báo khi Payload URL là `localhost`, nút `"Chỉnh Sửa Cài Đặt"` vẫn hiện khi đang ở tab Tích hợp. | Đổi copy trong `GitHubWebhookService.cs`, thêm `Segmented` lọc trạng thái trên bảng 30 sự kiện, thêm cảnh báo `localhost`, chỉ hiện nút *"Chỉnh Sửa Cài Đặt"* khi `activeTab === 'general'`. | ✅ Đã khắc phục |
| **B6** | `KnowledgeBasePage` (`/knowledge`) | Badge ghi sai `pgvector 384-dim RAG` (thực tế schema là `vector(1536)`); cảnh báo lộ key cấu hình backend `Jev:RagEnabled` và vẫn render header bảng rỗng khi tắt. | Sửa thành `pgvector 1536-dim RAG`, làm thân thiện tiêu đề Alert khi tắt, và ẩn khung bảng rỗng khi `!enabled`. | ✅ Đã khắc phục |
| **B7** | Toàn hệ thống (Locale & Thuật ngữ) | `RangePicker` hiện tiếng Anh `Start date / End date` (chưa truyền `locale={viVN}` vào `ConfigProvider`); Notification Center lẫn `MemberJoined / CRITICAL / HIGH`; lẫn `"task"` với `"thẻ"`; Reports ghi `CSV/PDF` thay vì `Excel/PDF` và để `965.1 giờ / 1438.4 giờ` chưa quy đổi sang ngày. | Truyền `locale={viVN}` + `dayjs.locale('vi')` trong `App.tsx`; Việt hoá `MemberJoined`, `AtRiskDeadline` trong `notificationLabels.ts`; đồng bộ `"thẻ"` trên Reports/Search/MyTasks; sửa badge `Excel/PDF`; quy đổi `formatDurationHours` sang ngày khi `>= 48 giờ`. | ✅ Đã khắc phục |
| **B8** | `BoardPage` (`/boards/:boardId`) | Ẩn hoàn toàn `AppHeader` khiến người dùng trên Kanban không thấy chuông thông báo chưa đọc. | Bổ sung nút chuông thông báo (`board-notification-bell-btn`) kèm badge `unreadNotificationCount` trên toolbar `BoardView`, tách riêng badge `pendingAiActionCount` trên `Trợ lý AI`. | ✅ Đã khắc phục |
| **B9** | `TaskDetailModal` & `AgentChatPanel` | Câu hướng dẫn *Jev Triage* chỉ sai vị trí ("bên dưới") và thiếu nút chạy lại; tin nhắn `AgentChatPanel` thụt lề sâu gây hẹp vùng đọc; nút `Gửi` disabled tương phản thấp. | Chỉnh câu dẫn `ManualRequired` chỉ đúng vị trí nhãn/ưu tiên + thêm nút *Phân loại lại* (`jev-triage-refresh-btn`); mở rộng vùng đọc tin nhắn `AgentChatPanel` (`90%`, avatar `22px`) và tăng độ tương phản nút `Gửi` disabled. *(Giữ mặc định `write` cho mô tả để bảo toàn test `TaskDetailModal.test.tsx:217`)* | ✅ Đã khắc phục |

---

### Nhóm C — Kỹ thuật, Hiệu năng, Console & Accessibility (`Low–Medium`)

| Mã | Khu vực | Mô tả hiện trạng | Đề xuất khắc phục | Trạng thái |
| :---: | :--- | :--- | :--- | :---: |
| **C0** | `ObserverAlertsPanel` (Dashboard — phát hiện bổ sung từ ảnh chụp) | Cảnh báo AI Observer hiển thị toàn bộ nội dung dài (3–4 màn hình) làm kéo giãn card *Task của tôi* bên trái và lộ hàng loạt mã GUID thô trong văn bản cảnh báo. | Áp dụng `redactIdentifiers(...)` chặn sạch GUID thô; cắt ngắn mỗi cảnh báo (`WebkitLineClamp: 1` tiêu đề + `2` dòng tóm tắt) trong khung cuộn tối đa `260px` kèm nút *"Xem chi tiết"* mở Drawer. | ✅ Đã khắc phục |
| **C1** | Network / API Polling | `GET /api/notifications?take=1` bị gọi lặp 5 lần liên tiếp; `GET /api/users/me` & `/api/users/me/workspaces` gọi 2 lần. | Bổ sung in-flight deduplication + TTL cache 5 giây trong `useUnreadCount.ts` (vẫn bypass khi `refresh()` tường minh hoặc `pollIntervalMs === 0`). | ✅ Đã khắc phục |
| **C2** | Console & DevTools Issues | Cảnh báo `[antd: List] deprecated`, lỗi SignalR `The connection was stopped during negotiation` khi mount/unmount StrictMode. | Sửa cleanup `useBoardHub.ts` chờ `startPromise` trước khi `stop()`; thay thế `<List>` deprecated bằng `<Flex vertical>`/`<div>` trên toàn bộ 4 component Dashboard (`MyTasksPanel`, `DashboardTaskRow`, `BoardSummaryPanel`, `RecentActivityPanel`). | ✅ Đã khắc phục |
| **C3** | Accessibility & Polish nhỏ | Trang `/` thiếu `aria-label` cho 6 icon button; `/activity` lẫn `High/Medium/Urgent`; `/members` lặp badge `AI Agent` và hiện `Member` ở cột Hồ sơ năng lực; nhãn `<300ms` / `Jev 1.13 + DeepSeek` chưa phản ánh Phase 15.6 ONNX Cascade; flash `0 Workspace` ở `/profile` và GUID ở `/reports` khi đang loading. | Thêm `aria-label` trên `DashboardPage`; Việt hoá mức ưu tiên trong `activityLabels.ts`; bỏ tag lặp & ẩn `Member` mặc định trong `MembersTable`; cập nhật badge `Cascade` / `ONNX Local · Jev · DeepSeek`; chống flash loading trên `ProfilePage` và `ReportsPage`. | ✅ Đã khắc phục |
