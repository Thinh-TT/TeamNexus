# Giai đoạn 17 — Kiểm thử Hệ thống, Hoàn thiện Tính năng & Chuẩn bị Vòng Sơ loại

> **Trạng thái:** 🟡 **ĐANG MỞ (Khung sơ bộ — chưa chốt danh sách chi tiết)**
> **Mục tiêu khung:** Bảo đảm độ hoàn thiện, ổn định và trải nghiệm thực tế cao nhất cho toàn bộ hệ thống trước khi nộp hồ sơ vòng sơ loại (**HUTECH IT Got Talent — Bảng D**), sau đó hoàn tất nội dung dự thi.
> **Quỹ thời gian dự kiến:** **~9 ngày** trước hạn nộp vòng sơ loại (**~7 ngày** kiểm thử hệ thống, sửa lỗi & hoàn thiện tính năng + **~2 ngày cuối** đóng gói nội dung, ảnh minh họa & Video Demo).
> **Tiền đề đầu vào (sau Giai đoạn 16 ✅):** `17` EF Core migrations (`37` bảng vật lý, `0` model drift) · Backend **1.572 tests PASS** (`823` Pure + `749` Integration) · Frontend **838 tests PASS** (`132` files) · Build `0W/0E`, `oxlint` `0/0`, `tsc -b` `0`.
> **Cách sử dụng tài liệu này:** Nội dung chi tiết chưa được điền cố định; sau mỗi phiên kiểm thử / rà soát / sửa lỗi, bổ sung trực tiếp các phát hiện, hạng mục chỉnh sửa và kết quả đo nghiệm thu vào đây.

---

## 1. Cấu trúc Khung 2 Chặng

### Chặng A (~7 ngày) — Kiểm thử Toàn hệ thống, Sửa lỗi & Hoàn thiện Tính năng (QA, Bug-fix & Polish)

> *Danh sách phân hệ dự kiến rà soát (chỉ tiêu chi tiết, lỗi phát sinh và bản sửa sẽ được điền dần ở các phiên sau):*

| Hạng mục rà soát | Phạm vi kiểm tra dự kiến | Trạng thái | Ghi chú / Liên kết phiên | Quang trọng?(1 - 5) |
| :--- | :--- | :---: | :--- | :--- |
| **1. Auth, RBAC & Cold-start** | OAuth Google/GitHub, Cookie/CSRF, phân quyền Workspace, xử lý cold-start Render | ✅ Google, Github và cold-start đạt trên production | Vercel và Render cùng chạy `bf2cfaf`. Đăng nhập và hủy cấp quyền Google thực tế đạt. Mở thẳng bảng QA sau cửa sổ rỗi đạt **65,1 giây**, Render ghi nhận API khởi động trong lần đo. Hoãn OAuth GitHub trực tiếp theo quyết định của người dùng, callback giả lập đã đạt. [Phiên 17.10](../report/phase-17-browser-qa-report.md#phiên-1710--nghiệm-thu-production-sau-phát-hành-ngày-15122026) | 1 |
| **2. Kanban Core & Real-time** | CRUD Board/Column/Task/Comment, kéo-thả `@dnd-kit`, đồng bộ SignalR `BoardHub`, Calendar View | ✅ Đạt các ca tái kiểm Chrome local | Đã kiểm chứng lọc ngày, kéo-thả cột/thẻ và khôi phục khi ghi lỗi, bình luận giữa hai phiên, cùng đồng bộ thẻ khi mạng phục hồi. [Phiên 17.8](../report/phase-17-browser-qa-report.md#phiên-178--tái-kiểm-thử-trình-duyệt-ngày-15122026) | 2 |
| **3. Hybrid AI, Personas & RAG** | Jev Auto-Triage / ONNX Cascade, Smart Assignee, Task/Board Chat SSE & **Unified AI Agent Chat (Rovo-inspired, 19 MCP-parity tools, 3 scopes)**, `pgvector` RAG | ✅ Đã nâng cấp & kiểm chứng Pure/FE | Nâng cấp Unified Agent Chat đa ngữ cảnh (`2026-12-13`, Phiên 17.1–17.4) & tối ưu luồng Jev Auto-Triage Hybrid cache + áp dụng/toggle nhãn taxonomy (`2026-12-14`, Phiên 17.5) | 5 |
| **4. Accountability & Observer** | `Pending → Approve / Reject → Undo`, AI Observer, `AtRiskDeadline`, `RecoveryPlan`, `ProjectHealth` | ✅ Đạt các ca tái kiểm Chrome local | Đạt các ca Smart Setup, từ chối, duyệt đồng thời, chống trùng RecoveryPlan và lọc cảnh báo. Xác nhận hoàn tác hiện đúng tác động kể cả khi mục thu gọn. [Phiên 17.9](../report/phase-17-browser-qa-report.md#phiên-179--xác-minh-bản-sửa-ngày-15122026) | 4 |
| **5. Tích hợp & Stateless MCP** | Slack/Discord Outbox, GitHub PR/Issue Webhooks (`TN-123`), `POST /mcp` (14 Tools / 5 Resources / 3 Prompts), Tab MCP UI | ✅ Đạt | Slack/Discord đạt ping và `TaskAssigned`. GitHub đạt PR/Issue đến Kanban và Undo, cập nhật chip Issue qua hai tab và ping sau khi API production khởi động lại. Antigravity đọc `TN-3`, audit ghi 84 ms, token cũ trả HTTP 401 sau thu hồi. Build 0 cảnh báo, 0 lỗi, backend 1.597/1.597, frontend 890/890. [Nhật ký QA](./phase-17-integrations-and-stateless-mcp-qa-plan.md#tái-kiểm-ngày-16122026). | 5 |
| **6. Báo cáo, Email & Tìm kiếm** | Dashboard, Keyset Search, `@mention`, Burndown/Velocity, Xuất PDF/Excel, Daily Digest | ✅ Kiểm thử local và smoke production | Edge và API đã xác minh các luồng trong phạm vi. Daily Digest dùng trình gửi giả lập. Gửi email thật chưa xác minh. [Phiên 17.11](../report/phase-17-browser-qa-report.md#phiên-1711--báo-cáo-email--tìm-kiếm) | 3 |
| **7. UI/UX & Trải nghiệm Sản phẩm** | Giao diện tiếng Việt, **panel "Hỏi AI" toàn cục (`Compact 400px / Wide 620px`, `Alt+A`)**, Markdown & Starter Prompts, luồng demo mượt | ✅ Đã nâng cấp & kiểm chứng FE | Hoàn thiện side-panel kiểu Rovo toàn app, Markdown an toàn, kéo-thả thẻ vào chat & phê duyệt AI nội tuyến (2026-12-13) | 4 |

---

### Chặng B (~2 ngày cuối) — Đóng gói Hồ sơ Nộp Vòng Sơ loại (Bảng D)

> *Đối chiếu trực tiếp với các mục trên cổng nộp bài (`itgottalent.hutech.edu.vn`):*

| Mục cổng nộp | Nội dung cần hoàn thiện | Trạng thái | Ghi chú |
| :---: | :--- | :---: | :--- |
| **2.2** | Nội dung và ý tưởng | ✅ Đã đóng gói | `3.121` ký tự Plain · [`01-thuyet-minh-bang-d.md`](../competition/01-preliminary/01-thuyet-minh-bang-d.md) |
| **2.3** | Cơ sở lý thuyết và công nghệ sử dụng | ✅ Đã nâng cấp *(Phiên 17.13)* | `4.499` ký tự Plain · Bổ sung dữ liệu chưng cất (`4.000`/`1.750`), Human Gold (`25/250`), Real-World Shift (`50`) & Escalation/Fallback 2 tầng có 3 lớp kiểm duyệt an toàn |
| **2.4** | Chức năng chính của sản phẩm | ✅ Đã đóng gói | `3.054` ký tự Plain · [`01-thuyet-minh-bang-d.md`](../competition/01-preliminary/01-thuyet-minh-bang-d.md) |
| **2.5** | Tính sáng tạo và khả năng ứng dụng, thương mại hóa | ✅ Đã nâng cấp *(Phiên 17.13)* | `4.375` ký tự Plain · Chứng cứ `.NET 10` Human Gold + Real-World Holdout (`100%` `38/38`) + TCO 4 tầng (đo RAM thật) + B2B SaaS 3 tầng (`129k`, biên gộp `78%–85%`, 4 điểm chuyển đổi) |
| **2.6** | Hướng phát triển trong tương lai | ✅ Đã cập nhật *(Phiên 17.13)* | `2.881` ký tự Plain · Ghi nhận hoàn tất Human Gold `250` + Real-World `50`, mở rộng Pilot `10–15` SME & Flutter P18 |
| **2.7** | Hình ảnh minh họa (`5/5` ảnh) & Kịch bản Video Demo sản phẩm | ✅ Đã cập nhật *(chờ quay & nộp web)* | `5/5` ảnh PNG `1920×1080` (`465–613 KB ≤ 2 MB`, đã tái xuất Ảnh 1 & Ảnh 2 theo số đo `.NET 10`) tại [`competition/01-preliminary/assets/`](../competition/01-preliminary/assets/) + [`03-chu-thich-5-anh.md`](../competition/01-preliminary/03-chu-thich-5-anh.md) · Kịch bản Video Motion Design `3m45s` tại [`02-kich-ban-video-demo-motion.md`](../competition/01-preliminary/02-kich-ban-video-demo-motion.md) |

---

## 2. Nguyên tắc Giữ chuẩn trong Các Phiên Chỉnh sửa

- Tuân thủ toàn bộ bất biến kiến trúc trong [`AGENTS.md`](../../AGENTS.md) (4 modules, `Ai → Board` một chiều, Minimal APIs, không mở nested transaction trong `IAiActionApplier`, giữ quy tắc **Append-Only DTO** để không phá vỡ hợp đồng cho Giai đoạn 18 Flutter).
- Mọi chỉnh sửa mã nguồn trong Chặng A đều phải giữ xanh cổng chất lượng trước khi kết thúc phiên:
  - Backend: `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental` (`0 Warning / 0 Error`), `dotnet ef migrations has-pending-model-changes` sạch, `dotnet test` (`0 Fail / 0 Skip`, không tụt dưới baseline `1.572`).
  - Frontend: `npm run lint` (`0/0`), `npx tsc -b` (`0`), `npm test` (không tụt dưới baseline `838`), `npm run build` (`0`).

---

## 3. Nhật ký các Phiên Kiểm thử & Hoàn thiện *(Cập nhật dần)*

### Phiên 17.1–17.4 — Nâng cấp Unified AI Agent Chat (2026-12-13)

**Phạm vi.** Mở rộng AI Agent Chat từ màn hình Board ra toàn ứng dụng với 19 công cụ tương đương MCP, ba ngữ cảnh `Global`, `Workspace`, `Board` và gọi công cụ theo luồng.

**Phát hiện**

- `UX-01` — Agent Chat cũ chỉ có trên Board, chưa hỗ trợ đủ bộ 14 công cụ MCP, ngữ cảnh đa workspace, prompt mẫu theo ngữ cảnh, theo dõi công cụ trực tiếp và thẻ phê duyệt nội tuyến.
- `T17-01` — Oxlint báo `react(set-state-in-effect)` khi `useUnifiedAgentChat.ts` gọi `useCallback` từ `useEffect`.
- `T17-02` — Truy vấn `getAllByRole('button', { name: /Rời/i })` trong `ProfilePage.test.tsx` mất khoảng 8,8–9,2 giây khi chạy riêng trên AntD v6 và jsdom, chạm timeout `15000ms` khi chạy song song 137 tệp.

**Thay đổi**

- **Backend và DB.** Migration #18 `Phase17UnifiedAgentChat` thêm `agent_chat_conversations` và `agent_chat_turns`, nâng tổng lên 39 bảng. Thêm `IAiToolStreamingProvider` cho DeepSeek và FakeAI, `UnifiedChatToolCatalog`, `GlobalPortfolioReader`, `UnifiedStarterPromptCatalog`, `UnifiedChatToolExecutor` (ghi qua lớp giải trình, basis `agent_chat`), `UnifiedAgentChatService` và `/api/agent-chat/*`. Các luồng cũ của Phase 14.5–14.7 vẫn được hỗ trợ.
- **Frontend.** Thêm panel `Hỏi AI` ở `AppHeader` và `BoardView` với chế độ Compact 400 px, Wide 620 px và phím tắt `Alt+A`. Bổ sung Markdown, theo dõi hoạt động công cụ, phê duyệt nội tuyến, prompt mẫu, lịch sử hội thoại và menu `/`. Tải `GlobalAiAssistantHost` theo nhu cầu và chuyển phần xử lý bất đồng bộ vào trong `useEffect` của `useUnifiedAgentChat`.
- **Quyết định.** `K1` dùng hai bảng mới cho Agent Chat. `K2` giữ điểm mở chat `agent-chat-fab` mà các ca kiểm thử BoardView cũ sử dụng. `K3` bổ sung `aria-label` và tăng timeout của `ProfilePage.test.tsx` lên `30000ms` với cùng assertion.

**Kiểm chứng**

- Backend build có 0 lỗi, 0 cảnh báo trình biên dịch và 9 cảnh báo NuGet `NU1900/NU1902/NU1903`. EF model drift bằng 0. Pure đạt **830/830** (+7, 0 lỗi, 0 bỏ qua). Năm ca mới trong `Phase17UnifiedAgentChatTests` biên dịch thành công, chờ chạy với PostgreSQL `pgvector:pg18` do Docker Desktop và DB thử nghiệm chưa chạy cục bộ.
- Frontend có `oxlint` 0 lỗi, 0 cảnh báo trên 333 tệp và `tsc -b` thành công. Vitest đạt **851/851** trên 137 tệp (+11 so với baseline 840). Vite build thành công với 3.372 module trong 2,28 giây.

### Phiên 17.5 — Tối ưu Jev Auto-Triage và nhãn taxonomy (2026-12-14)

**Phạm vi.** Giảm lượt gọi triage, áp dụng nhãn taxonomy từ `DirectAssign` và cho phép bật/tắt từng nhãn trong `OfferChoices`.

**Phát hiện**

- `T17-03` — `TaskDetailModal` tự gọi `POST /triage` mỗi lần mở, kể cả thẻ `Done`, thẻ đã phân loại đủ hoặc vừa được mở lại.
- `BUG-17-01` — Áp dụng toàn bộ gợi ý hoặc chọn chip chỉ cập nhật `Priority`. Closure giữ dữ liệu cũ trong `useBoard` còn có thể ghi đè `workspaceLabels` khi tạo hoặc gắn nhiều nhãn liên tiếp.
- `UX-02` — `JevDecisionService.AddChoices` trả cả phương án có điểm dưới 5%. `OfferChoices` thiếu nhóm lựa chọn và trạng thái nhãn đã gắn.
- `BUG-17-02` — CI tại `6e2f03e` ghi nhận lỗi ở dòng 420 của ca `ApplyTriage_RejectsUnknownTaxonomyOrEmptyPayloadWithBadRequest_AndOutsiderWithNotFound`. `TestScenario` dùng chung `_cookieJar`, nên đăng nhập outsider ghi đè cookie của admin. Đồng thời, `ApplyTriageAsync` kiểm tra payload rỗng trước kiểm tra tư cách thành viên, khiến outsider có thể nhận `400` thay vì `404`.

**Thay đổi**

- **Backend.** Thêm `ITaskService.ApplyTaxonomyTriageAsync` và `POST /api/boards/{boardId}/tasks/{taskId}/triage/apply` cho Member trở lên. Luồng này tái sử dụng hoặc tạo nhãn theo `workspace_taxonomies` với `ColorHex` chuẩn. Đồng bộ màu và nhãn trong `TaskAutomationService`. Schema DB được giữ nguyên và `POST /labels` tiếp tục yêu cầu Manager trở lên. Thêm `IMemoryCache` với khóa SHA-256 theo workspace, chữ ký taxonomy, tiêu đề và mô tả, cùng tùy chọn `ForceRefresh`. Loại phương án dưới 5% và kiểm tra quyền thành viên trước khi xác thực payload rỗng.
- **Frontend.** Thêm `useTriageCacheStore` dùng `localStorage` theo LRU (100 mục, TTL 24 giờ), lưu taxonomy và trạng thái đã ẩn, bỏ qua kết quả `degraded`. `useJevTriage` và `TaskDetailModal` bỏ lượt gọi khi có cache, gợi ý đã ẩn, thẻ đã hoàn tất hoặc đã có Priority, ít nhất một Domain và một WorkType. Sửa closure giữ dữ liệu cũ trong `boardStore` và `useBoard`, tách effect `fetchComments` và `resetTriage()`, thêm nhãn “Đã lưu”, “Đã có” và trạng thái `aria-pressed` khi bật/tắt.
- **Hồi quy CI.** Cho `adminClient` chạy xong trước khi gọi `scenario.AsUserAsync(outsider)` và bổ sung assertion outsider gửi `{}` nhận `404`.
- **Quyết định.** `K4` dùng cache ở frontend và backend, giữ `POST /triage` chỉ đọc. `K5` tách thao tác ghi sang `triage/apply` và xác thực nhãn theo taxonomy. `K6` cho phép bật/tắt từng nhãn độc lập trong `OfferChoices`.

**Kiểm chứng**

- Backend build có 0 lỗi, 0 cảnh báo trình biên dịch và 3 cảnh báo NuGet `NU1900/NU1902/NU1903`. EF model drift bằng 0. Pure đạt **831/831** (+1 trong `JevDecisionServiceTests`, 0 lỗi, 0 bỏ qua). CI ở `6e2f03e` đạt **1.588/1.589** (+17 ca so với baseline 1.572), với một lỗi `BUG-17-02`. Bản sửa biên dịch thành công và còn chờ CI xác minh ở cuối phiên. Bộ DB đầy đủ chưa chạy cục bộ vì Docker Desktop tắt.
- Frontend có `oxlint` 0 lỗi, 0 cảnh báo trên 338 tệp và `tsc -b` thành công. Vitest đạt **871/871** trên 139 tệp (+20), baseline `ci-web.yml` tăng lên 871. Vite build thành công với 3.374 module trong 1,20 giây.

### Phiên 17.6 — Kiểm thử trình duyệt lần đầu (2026-12-15)

**Phạm vi.** Kiểm thử Auth/RBAC/Cold-start, Kanban/SignalR và Accountability/Observer trên Chrome.

**Quyết định.** `K1` dùng PostgreSQL 18 pgvector cô lập tại local, sau đó dùng phiên Chrome do người dùng chỉ định cho bảng QA production. `K2` đo điểm Dashboard sau khi cập nhật trực tiếp thẻ và đối chiếu tác động của bình luận lên tín hiệu Observer.

**Kiểm chứng.** Xác nhận **5 lỗi chức năng và 4 điểm UX**. Backend theo phạm vi đạt **248/248**, toàn bộ Pure đạt **831/831**, và lượt chạy lại Vitest đạt **871/871**. Refresh production hoạt động, hai cookie phiên có đủ thuộc tính kiểm tra, bảng có dữ liệu và SignalR ở mốc **71,6 giây** sau khi mở lại và cập nhật đồng bộ giữa hai tab.

**Giới hạn tại thời điểm kiểm thử.** `L1` kiểm tra đồng bộ bằng thao tác đổi cột qua menu, để ca kéo-thả bằng chuột cho lượt tái kiểm. `L2` còn mở xác minh spin-down qua Render và đăng nhập mới độc lập trên Google/GitHub. [Báo cáo và danh sách lỗi](../report/phase-17-browser-qa-report.md)

### Phiên 17.7 — Sửa lỗi và cải thiện UX sau QA (2026-12-15)

**Phạm vi.** Xử lý `BUG-17-QA-01..05`, `UX-17-QA-01..04` và các ca `KAN-02`, `ACC-01a`, `COLD-01` từ Phiên 17.6.

**Lỗi chức năng và bản sửa**

- `BUG-17-QA-01` — Khi OAuth lỗi, chuyển về `/` làm mất cảnh báo. Sửa `AuthEndpoints.cs`, `OnRemoteFailure` trong `DependencyInjection.cs` và fallback ở `RootHomePage.tsx` để hiển thị lỗi tại `/login?auth=error`.
- `BUG-17-QA-02` — Calendar → Search lệch múi giờ và hiện lời nhắc rỗng. Bổ sung xử lý ngày trong `ParseDueBound`, mở rộng `YYYY-MM-DD` theo giờ địa phương ở `searchApi.ts` và cập nhật `hasActiveFilters` trong `TaskSearchPage.tsx`.
- `BUG-17-QA-03` — Cột chưa kéo-thả được. Nối `useSortable` và `horizontalListSortingStrategy` trong `KanbanColumn.tsx` và `BoardView.tsx` cho Manager trở lên.
- `BUG-17-QA-04`, `KAN-02` — Hộp chi tiết giữ bình luận cũ khi phiên khác sửa. Thêm `CommentUpdated` qua `BoardHub`, `IBoardEventPublisher` và `CommentService.cs`. Chuyển `lastCommentEvent` qua `useBoardHub.ts` và `boardStore.ts` để `TaskDetailModal` nhận qua `useBoardStore.subscribe`.
- `BUG-17-QA-05` — Observer tạo trùng RecoveryPlan chờ duyệt. Thêm `ObserverService.HasMatchingPendingRecoveryPlan` để nhận diện đề xuất `Pending` đã có.

**Điểm UX và bản sửa**

- `UX-17-QA-01`, `UX-17-QA-02` — Ẩn nút quản trị bảng, cột, AI và nhãn với Member. Làm rõ hướng dẫn xóa cột có thẻ xóa mềm, gồm trường hợp cột “Chờ làm rõ”. Việt hóa lỗi API tập trung qua `errorMessages.ts` và hiển thị lỗi bằng `Result` trong `BoardView.tsx`.
- `UX-17-QA-03`, `UX-17-QA-04` — Tách nội dung xác nhận hoàn tác theo `RecoveryPlan.kind`. Thêm bộ lọc `?workspaceId=` tùy chọn tại `NotificationEndpoints.cs` và `NotificationService.cs`. `ObserverAlertsPanel` và `NotificationDrawer` truyền `filterWorkspaceId` theo ngữ cảnh.
- `ACC-01a`, `COLD-01` — Cố định footer của `SmartSetupModal.tsx` khi danh sách cuộn. Giữ phiên khi refresh gặp lỗi mạng hoặc `5xx` trong `httpClient.ts` và `useAuthStore.ts`.

**Quyết định và giới hạn.** `K7` Việt hóa thông báo ở frontend để giữ hợp đồng lỗi tiếng Anh của backend và MCP. `K8` dùng subscription trong `TaskDetailModal` để tránh `set-state-in-effect`. `K9` dùng bộ lọc workspace tùy chọn để chuông thông báo vẫn hỗ trợ phạm vi toàn tài khoản. `L3` chưa nâng patch cho `NU1902/NU1903` vì kết nối `api.nuget.org` trong sandbox gặp lỗi SSL `PartialChain` và cache cục bộ chỉ có bản `10.0.10` và `10.0.2`.

**Kiểm chứng**

- Backend build có 0 lỗi, 0 cảnh báo trình biên dịch và 3 cảnh báo NuGet `NU1900/NU1902/NU1903`. EF model drift bằng 0. Pure đạt **833/833** (+2 trong `ObserverRecoveryPlanDeduplicationTests`). Bộ backend đầy đủ đạt **1.596/1.596** (833 Pure và 763 Integration, gồm 4 ca Integration mới, 0 lỗi, 0 bỏ qua) trong 3 phút 31 giây trên `teamnexus-pg-16` (`pgvector:pg18`, cổng `5433`).
- Frontend có `oxlint` 0 lỗi, 0 cảnh báo trên 341 tệp và `tsc -b` thành công. Vitest đạt **884/884** trên 141 tệp (+13 so với baseline 871). Vite build thành công với 3.375 module trong 2,36 giây.

### Phiên 17.8 — Tái kiểm thử trên Chrome (2026-12-15)

**Phạm vi và giới hạn.** `K10` dùng Chrome headless và hồ sơ riêng để kiểm tra thao tác chuột, SignalR, mã HTTP và header CSRF. `L4` dùng callback OAuth giả lập ở local và kiểm tra luồng công khai trên production. Đăng nhập mới, hủy cấp quyền trực tiếp và xác minh spin-down Render còn mở tại thời điểm này.

**Kiểm chứng.** Local đạt các ca phân quyền, lọc ngày Calendar → Search, kéo-thả cột và thẻ, đồng bộ bình luận, phục hồi kết nối SignalR, cuộn Smart Setup, duyệt đồng thời và lọc cảnh báo Observer theo workspace. Thông báo OAuth đã hiện đúng ở local. Production vẫn mất cảnh báo ở bản `92e5020`. Hộp xác nhận hoàn tác chỉ hiện đúng tác động khi đã mở Chi tiết. Build Release có 0 lỗi và 9 cảnh báo NuGet.

**Phát hiện mới.** `BUG-17-QA-06` — Khi mở thẳng URL bảng với access token hết hạn, refresh trả `503` khiến trình duyệt chuyển về `/login` và không tự quay về bảng khi API phục hồi. [Bằng chứng tái kiểm thử](../report/phase-17-browser-qa-report.md#phiên-178--tái-kiểm-thử-trình-duyệt-ngày-15122026)

### Phiên 17.9 — Xác minh bản sửa tại local (2026-12-15)

**Thay đổi.** `K11` giữ URL bảng trong lúc kiểm tra phiên và dùng chung yêu cầu xác thực đang chạy. `K12` tải chi tiết RecoveryPlan qua API hiện có trước khi hiển thị xác nhận hoàn tác, dùng lại dữ liệu đã tải và dùng mô tả chung cho bản ghi cũ thiếu loại kế hoạch.

**Kiểm chứng**

- Chrome local xác nhận bảng tự phục hồi tại URL ban đầu sau lỗi refresh `503` trong **6,3 giây** và sau lỗi mạng trong **5,7 giây**. Với lỗi kéo dài, nút **Thử lại** xuất hiện ở mốc quan sát **77,4 giây**. Hộp xác nhận hoàn tác hiện đúng tác động ngay từ mục thu gọn sau khi tải được chi tiết.
- Lint, TypeScript, Vite build và EF model drift đều đạt. Vitest đạt **890/890** trên 141 tệp với ba worker. Hồi quy Auth, Landing và Undo trên mã đưa lên PR đạt **30/30**.
- Backend build có 0 lỗi và 3 cảnh báo NuGet. Bộ đầy đủ có **1.595 ca đạt, 1 lỗi, 0 bỏ qua**. Ca `AgentRun_CancelStopsTheRunAndRecordsCancelled` nhận `409` trong lượt đầy đủ và đạt **1/1** khi chạy riêng.

**Việc còn mở cuối phiên.** Phát hành bản sửa và nghiệm thu OAuth, cold-start trên production. [Số đo và bằng chứng local](../report/phase-17-browser-qa-report.md#phiên-179--xác-minh-bản-sửa-ngày-15122026)

### Phiên 17.10 — Nghiệm thu production sau phát hành (2026-12-15)

**Quyết định.** `K13` đối chiếu cùng SHA `bf2cfaf` trên Vercel và Render, rồi kiểm tra lại callback công khai sau khi Render báo Live. CI frontend và backend của PR phát hành #76 đều đạt.

**Kiểm chứng**

- **OAuth.** Nhánh thiếu phiên tạm và callback từ chối giả lập trên Google/GitHub đều về `/login?auth=error` và hiện cảnh báo tiếng Việt. Đăng nhập mới và hủy cấp quyền trực tiếp tại Google đều đạt. Ca đăng nhập và hủy cấp quyền trực tiếp tại GitHub được hoãn theo quyết định của người dùng.
- **Cold-start.** Sau **20 phút 10,4 giây** tab QA không truy cập bảng, Chrome mở thẳng URL và thấy thẻ cùng trạng thái “Đã kết nối” tại mốc **65,1 giây**, đạt ngưỡng **90 giây**. Render ghi API khởi động trong lượt đo và không có deploy mới. Chưa quan sát được sự kiện spin-down riêng trong Render Events hoặc chuỗi mã HTTP `me`/`refresh` của lượt đo.
- **Hoàn tác RecoveryPlan.** Chưa có đề xuất đã duyệt trong lịch sử QA production để mở hộp xác nhận. Ca này có bằng chứng Chrome local ở Phiên 17.9.

[Báo cáo nghiệm thu production](../report/phase-17-browser-qa-report.md#phiên-1710--nghiệm-thu-production-sau-phát-hành-ngày-15122026)

### Phiên 17.11 — Báo cáo, Email & Tìm kiếm (2026-12-16)

**Quyết định.** `K14` dựng PostgreSQL `pgvector` và dữ liệu QA riêng. `K15` đồng bộ thứ tự cursor với độ khớp và khoá lượt Daily Digest ở PostgreSQL. `K16` dùng định danh có sẵn trên thông báo bình luận để mở đúng thẻ từ Hồ sơ.

**Lỗi và tái kiểm.** `BUG-17-QA-07..11` gồm bỏ sót kết quả ở ranh giới hạng khớp, gửi Digest trùng khi hai host chạy chồng lượt, thanh Hỏi AI che nút tải thêm, thiếu liên kết thẻ trong thông báo và kết quả Search thiếu tên người phụ trách. Tái kiểm Edge đã hiện đủ 27 kết quả, mở đúng thẻ trong phiên người nhận và hiển thị đúng tên người được giao. Bản triển khai `acf9277` trên Vercel và Render đạt kiểm tra chỉ đọc Dashboard, tìm `TN-1` và xuất hai định dạng trên workspace QA.

**Cổng kỹ thuật.** Backend build 0 cảnh báo, 0 lỗi, EF không lệch model, bộ theo phạm vi **161/161** và bộ đầy đủ **1.600/1.600**, 0 bỏ qua. Frontend lint, TypeScript và Vite build thành công, Vitest **893/893** trên 141 tệp.

**Giới hạn.** `L5` Daily Digest dùng trình gửi giả lập, gửi thật chưa xác minh. `L6` bản sửa có bằng chứng local và đang chờ phát hành. [Ma trận và bằng chứng](../report/phase-17-browser-qa-report.md#phiên-1711--báo-cáo-email--tìm-kiếm)

### Phiên 17.12 — Đóng gói Hồ sơ Nộp Vòng Sơ loại Bảng D (2026-12-16)

**Phạm vi.** Hoàn thiện trọn bộ Chặng B phục vụ nộp hồ sơ Vòng Sơ loại Hội thi Tìm kiếm Tài năng CNTT HUTECH 2026 (Lần thứ 11 — **Bảng D: Trí tuệ nhân tạo & Công nghệ Chuỗi khối**), đối chiếu trực tiếp 5 tiêu chí đánh giá tại Điều 10 thể lệ và form nộp web `itgottalent.hutech.edu.vn`.

**Quyết định.** `K17` định vị nội dung ~80% trọng tâm AI (*Hybrid AI System-1/System-2*, *ONNX Distillation & Model Cascading v2*, *Semantic RAG `pgvector`*, *Unified Agent Chat 19 tools*, *Stateless MCP Server*, *Zero Direct Write*), phong cách tối giản `2.500–3.500` ký tự/mục sạch Rich Text (không backtick/bảng Markdown/LaTeX), chỉ công khai `https://app.teamnexus.cloud` (không công khai link GitHub) và mô hình B2B SaaS 3 tầng. `K18` tái dựng đồ thị Cost–Accuracy ONNX v2 từ số đo gốc (khử chồng nhãn ở ảnh `cascade_tradeoff.png` cũ) kết hợp `reliability_diagram.png` gốc và chụp trực tiếp giao diện thật trên production (chỉ đọc, không tạo/sửa dữ liệu hay lộ token).

**Sản phẩm bàn giao (`project-docs/competition/01-preliminary/`).**
- [`01-thuyet-minh-bang-d.md`](../competition/01-preliminary/01-thuyet-minh-bang-d.md): 5 mục `2.2`–`2.6` đạt chuẩn Rich Text (`3.121` / `3.449` / `3.054` / `3.435` / `2.743` ký tự Plain, đối chiếu trực tiếp 5 tiêu chí Điều 10 và so sánh Jira Rovo / Linear / Notion AI).
- [`assets/`](../competition/01-preliminary/assets/) (`5/5` ảnh PNG `1920×1080`, `465–602 KB ≤ 2 MB`) & [`03-chu-thich-5-anh.md`](../competition/01-preliminary/03-chu-thich-5-anh.md): 1 sơ đồ kiến trúc AI, 1 biểu đồ thực nghiệm ONNX v2, 3 ảnh UI thật chụp từ `app.teamnexus.cloud` (*Kanban + Panel Hỏi AI*, *Auto-Triage 98% + Kho tri thức 413 chunks*, *MCP Server + Audit Logs 84ms + Accountability Hoàn tác + Dashboard Sức khỏe 69*).
- [`02-kich-ban-video-demo-motion.md`](../competition/01-preliminary/02-kich-ban-video-demo-motion.md): Kịch bản 6 phân đoạn (`3 phút 40 giây`, `642` âm tiết lời thoại) trình diễn 4 trụ cột AI kết hợp hướng dẫn Motion Design, tiêu đề/mô tả dán mục `2.7B` và checklist chuẩn bị quay.

**Kiểm chứng & Giới hạn.** Không chỉnh sửa mã nguồn Backend/Frontend (giữ nguyên mốc nghiệm thu Phiên 17.11: `1.600/1.600` BE, `893/893` FE, `0` lỗi/cảnh báo). Đã chạy kiểm tra tự động độ dài ký tự, chuẩn Rich Text, dung lượng 5 ảnh (`<= 2 MB`) và kiểm tra thị giác từng ảnh. `L7` Bước dán hồ sơ lên cổng `itgottalent.hutech.edu.vn`, xác minh đủ `02–04` thành viên đội theo Điều 3 & 6 thể lệ và quay dựng video theo kịch bản `02-kich-ban-video-demo-motion.md` do người dùng hoàn tất trước hạn `22/12/2026`.

### Phiên 17.13 — Tích hợp Thực nghiệm `.NET 10` Track B, Nâng cấp Thuyết minh & Tái xuất Sơ đồ (2026-12-18)

**Phạm vi.** Hoàn thiện phản hồi theo 5 góp ý chuyên môn của GVHD Lê Trung Hiếu (`18/12/2026`): tích hợp toàn bộ số đo thực tế trên runtime `.NET 10.0.15` (Human Ground Truth `25/250`, Real-World Holdout Shift `n = 50`, đo RAM `OnnxLocalStudentInferenceEngine`) vào trọn bộ 6 tài liệu Bán kết/Chung kết, nâng cấp mục `2.3`/`2.5`/`2.6` thuyết minh Vòng Sơ loại, đồng bộ kịch bản Video `3m45s` và tái xuất Ảnh 1 & Ảnh 2 (`1920×1080`).

**Quyết định.** `K19` dùng 100% số đo in-process `.NET 10.0.15` (`LocalOnly 13,7 ms`, `Cascade SH τ=0,85 23,2 ms`, `Observer 0,107 ms`, RAM `+42,85 MB` Observer / `+280,48 MB` đỉnh `395,03 MB` Full ONNX, `0` memory leak) thay thế số liệu ước lượng/Python cũ trên toàn bộ tài liệu dự thi và 2 biểu đồ. `K20` tách tường minh Tầng 1 Escalation (`ONNX ⇄ Jev Cloud`, reverse `cascade-local-fallback`) và Tầng 2 Fallback (`Observer → DeepSeek → ObserverFindingValidator`, còn `Triage < 0,50` cố ý trả `ManualRequired` không gọi LLM) trên cả văn bản lẫn sơ đồ kiến trúc.

**Sản phẩm cập nhật (`project-docs/competition/`).**
- **Hồ sơ Bán kết/Chung kết (`02-semifinal-and-final/` & `README.md`):** Xóa `100%` (`0` còn sót) thẻ giữ chỗ `[TRACK_B:*]`; bổ sung đầy đủ Benchmark B (`25/250 = 10%` hiệu chỉnh nhãn Teacher, 4 mẫu lỗi hệ thống, `Cascade 0,9435–0,9456` vs `Cloud 0,9610`, per-class F1), Benchmark C (`n = 50` thẻ nhiễu đời thực: ghi nhận trung thực `LocalOnly` giảm `Priority 0,520` / `Security 0,774` / `ECE 0,0838` nhưng `SH@0,85` đạt `100%` Local Domain Acc `38/38` chặn trọn `5/5` lỗi miền, `MH@0,85` đạt `100%` Dom + `92,0%` WT chặn `6/8` lỗi WorkType), bảng đo RAM `.NET 10.0.15` và đồng bộ toàn bộ `03`, `05`, `06`, `README.md`.
- **Thuyết minh Vòng Sơ loại (`01-thuyet-minh-bang-d.md`):** Nâng cấp `2.3` (`4.499` ký tự Plain), `2.5` (`4.375` ký tự Plain) và `2.6` (`2.881` ký tự Plain), giữ sạch tuyệt đối chuẩn Rich Text (`0` backtick, `0` bảng Markdown, `0` LaTeX, `0` ảnh, `0` link GitHub).
- **Kịch bản Video & Ảnh Minh họa (`02-kich-ban-video-demo-motion.md`, `03-chu-thich-5-anh.md`, `assets/01..02`):** Cập nhật kịch bản `3m45s` (`608` từ / `~670` âm tiết); tái dựng và kiểm duyệt thị giác 2 ảnh PNG `1920×1080` — `01-architecture-hybrid-ai-mcp.png` (`613,1 KB`) và `02-benchmark-onnx-cascading.png` (`485,8 KB`) bảo đảm `0` chồng nhãn, `0` cắt chữ, sắc nét dấu tiếng Việt.

**Kiểm chứng.** Không chỉnh sửa mã nguồn Backend/Frontend/Tests/ML Pipeline. Chạy script kiểm định tự động xác nhận `0` thẻ `[TRACK_B:*]`, `5/5` mục `2.2–2.6` đạt chuẩn Rich Text và ngưỡng độ dài (`2.881–4.499` ký tự Plain), `2/2` ảnh tái xuất đúng `1920×1080` và `<= 2 MB`, đã duyệt thị giác trực tiếp.

### 24/12/2026 — Defense Atlas · Kiến thức nền

- **K1** Dùng một danh mục trong [content/study.mjs](../defense-atlas/content/study.mjs) cho 27 bài, 12 nhóm, 6 lộ trình, 102 mục từ và 27 tình huống phản biện. Liên kết bài với mã luồng và bước để mở trích đoạn sẵn có.
- **K2** Lưu hai dấu đã học và cần ôn riêng trên trình duyệt. Nếu trình duyệt chặn lưu trữ, hiển thị cảnh báo và giữ trạng thái trong phiên.
- **L1** Thẻ nhớ và trắc nghiệm dùng cùng 81 câu để người học có thể tự nhớ trước rồi nhận diện phương án sai. Điểm chỉ áp dụng cho lượt làm bài.
- **BUG1** Đoạn địa chỉ trống bị chuyển thành số 0 khiến bài mở tự do hiện lộ trình đầu tiên. Đã xử lý riêng và bổ sung kiểm tra hồi quy.
- **T1** Khi kiểm thử bàn phím và tìm kiếm, đợi bước hoặc tiêu đề hiển thị sau khi đổi địa chỉ. Bản giải nén chạy thành công 18 lượt kiểm tra hiển thị trên mỗi trình duyệt Chrome và Edge, gồm tệp ngoại tuyến, HTTP cục bộ và kích thước di động mô phỏng. Chrome mở cả 225 luồng và kiểm tra liên kết hai chiều của 27 bài. Build, TypeScript, Oxlint và kiểm tra dữ liệu Atlas trả mã 0. Không chạy lại bộ kiểm thử ứng dụng chính.
