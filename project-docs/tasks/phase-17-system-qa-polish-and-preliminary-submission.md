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
| **1. Auth, RBAC & Cold-start** | OAuth Google/GitHub, Cookie/CSRF, phân quyền Workspace, xử lý cold-start Render | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 1 |
| **2. Kanban Core & Real-time** | CRUD Board/Column/Task/Comment, kéo-thả `@dnd-kit`, đồng bộ SignalR `BoardHub`, Calendar View | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 2 |
| **3. Hybrid AI, Personas & RAG** | Jev Auto-Triage / ONNX Cascade, Smart Assignee, Task/Board Chat SSE & **Unified AI Agent Chat (Rovo-inspired, 19 MCP-parity tools, 3 scopes)**, `pgvector` RAG | ✅ Đã nâng cấp & kiểm chứng Pure/FE | Nâng cấp Unified Agent Chat đa ngữ cảnh (`2026-12-13`, Phiên 17.1–17.4) & tối ưu luồng Jev Auto-Triage Hybrid cache + áp dụng/toggle nhãn taxonomy (`2026-12-14`, Phiên 17.5) | 5 |
| **4. Accountability & Observer** | `Pending → Approve / Reject → Undo`, AI Observer, `AtRiskDeadline`, `RecoveryPlan`, `ProjectHealth` | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 4 |
| **5. Tích hợp & Stateless MCP** | Slack/Discord Outbox, GitHub PR/Issue Webhooks (`TN-123`), `POST /mcp` (14 Tools / 5 Resources / 3 Prompts), Tab MCP UI | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 5 |
| **6. Báo cáo, Email & Tìm kiếm** | Dashboard, Keyset Search, `@mention`, Burndown/Velocity, Xuất PDF/Excel, Daily Digest | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 3 |
| **7. UI/UX & Trải nghiệm Sản phẩm** | Giao diện tiếng Việt, **panel "Hỏi AI" toàn cục (`Compact 400px / Wide 620px`, `Alt+A`)**, Markdown & Starter Prompts, luồng demo mượt | ✅ Đã nâng cấp & kiểm chứng FE | Hoàn thiện side-panel kiểu Rovo toàn app, Markdown an toàn, kéo-thả thẻ vào chat & phê duyệt AI nội tuyến (2026-12-13) | 4 |

---

### Chặng B (~2 ngày cuối) — Đóng gói Hồ sơ Nộp Vòng Sơ loại (Bảng D)

> *Đối chiếu trực tiếp với các mục trên cổng nộp bài (`itgottalent.hutech.edu.vn`):*

| Mục cổng nộp | Nội dung cần hoàn thiện | Trạng thái | Ghi chú |
| :---: | :--- | :---: | :--- |
| **2.2** | Nội dung và ý tưởng | ⏳ Chưa cập nhật | *(Cập nhật sau)* |
| **2.3** | Cơ sở lý thuyết và công nghệ sử dụng | ⏳ Chưa cập nhật | *(Cập nhật sau)* |
| **2.4** | Chức năng chính của sản phẩm | ⏳ Chưa cập nhật | *(Cập nhật sau)* |
| **2.5** | Tính sáng tạo và khả năng ứng dụng, thương mại hóa | ⏳ Chưa cập nhật | *(Cập nhật sau)* |
| **2.6** | Hướng phát triển trong tương lai *(bao gồm Giai đoạn 18 Flutter)* | ⏳ Chưa cập nhật | *(Cập nhật sau)* |
| **2.7** | Hình ảnh minh họa (`0/5` ảnh) & Liên kết Video Demo sản phẩm | ⏳ Chưa cập nhật | *(Cập nhật sau)* |

---

## 2. Nguyên tắc Giữ chuẩn trong Các Phiên Chỉnh sửa

- Tuân thủ toàn bộ bất biến kiến trúc trong [`AGENTS.md`](../../AGENTS.md) (4 modules, `Ai → Board` một chiều, Minimal APIs, không mở nested transaction trong `IAiActionApplier`, giữ quy tắc **Append-Only DTO** để không phá vỡ hợp đồng cho Giai đoạn 18 Flutter).
- Mọi chỉnh sửa mã nguồn trong Chặng A đều phải giữ xanh cổng chất lượng trước khi kết thúc phiên:
  - Backend: `dotnet build TeamNexus.sln -m:1 -nr:false --no-incremental` (`0 Warning / 0 Error`), `dotnet ef migrations has-pending-model-changes` sạch, `dotnet test` (`0 Fail / 0 Skip`, không tụt dưới baseline `1.572`).
  - Frontend: `npm run lint` (`0/0`), `npx tsc -b` (`0`), `npm test` (không tụt dưới baseline `838`), `npm run build` (`0`).

---

## 3. Nhật ký các Phiên Kiểm thử & Hoàn thiện *(Cập nhật dần)*

| Phiên / Ngày | Phạm vi kiểm tra | Vấn đề phát hiện (`BUG/UX`) | Chỉnh sửa đã áp dụng | Kết quả kiểm chứng (BE / FE) |
| :---: | :--- | :--- | :--- | :--- |
| **Phiên 17.1–17.4** *(2026-12-13)* | Nâng cấp toàn diện **AI Agent Chat** theo chuẩn **Rovo Jira**: mở rộng 19 MCP-parity tools, đa ngữ cảnh (`Global` / `Workspace` / `Board`), True Streaming Tool-Calling & UI/UX toàn app | **UX-01:** AI Agent Chat cũ chỉ gắn cố định trong màn hình Board, chưa gọi đồng bộ đủ bộ 14 tool MCP + ngữ cảnh đa workspace, thiếu prompt mẫu theo ngữ cảnh, tool trace live & thẻ phê duyệt inline.<br>**T17-01 (`oxlint`):** `useUnifiedAgentChat.ts` bị cảnh báo `react(set-state-in-effect)` khi gọi `useCallback` từ `useEffect`.<br>**T17-02 (`ProfilePage.test.tsx`):** `getAllByRole('button', { name: /Rời/i })` trên AntD v6 jsdom mất ~8.8–9.2s đơn lẻ và chạm ngưỡng `15000ms` khi chạy song song 137 file tests. | **Track 17.1–17.2 (BE + DB):** Thêm **Migration #18 (`Phase17UnifiedAgentChat`)** (`agent_chat_conversations`, `agent_chat_turns`, nâng tổng lên **39 bảng**); mở port `IAiToolStreamingProvider` (DeepSeek + FakeAI); xây dựng `UnifiedChatToolCatalog` (19 tools), `GlobalPortfolioReader`, `UnifiedStarterPromptCatalog`, `UnifiedChatToolExecutor` (`Zero Direct Write` + basis `agent_chat`), `UnifiedAgentChatService` & `/api/agent-chat/*` (giữ nguyên legacy Phase 14.5–14.7).<br>**Track 17.3 (FE):** Xây dựng `UnifiedAgentChatPanel` (`Compact 400px / Wide 620px`, `Alt+A`, nút cố định `Hỏi AI` trên `AppHeader` & `BoardView`), `ChatMarkdown`, `ToolActivityAccordion`, `InlineActionCard`, `StarterPromptsGrid`, `ConversationHistoryPopover`, `ChatComposer` (`/` slash menu), lazy-load `GlobalAiAssistantHost`, sửa `useUnifiedAgentChat` inline async `useEffect`, bổ sung `aria-label` và nới timeout `ProfilePage.test.tsx` lên `30000ms` không làm yếu assertion.<br>**Quyết định K1–K3:** `K1` tách 2 bảng mới thay vì sửa `agent_chat_messages`; `K2` giữ đường dẫn song song cho `BoardView` legacy tests (`agent-chat-fab`); `K3` nới timeout test `ProfilePage` thay vì hạ assertion. | **BE Build:** `0 Error`, `0 Compiler Warning` (chỉ có 9 cảnh báo NuGet `NU1900/1902/1903` có sẵn)<br>**EF Model Drift:** `0` (`has-pending-model-changes` sạch)<br>**BE Pure Tests:** **830/830 PASS** (`+7` mới, 0 Fail, 0 Skip)<br>**BE DB Integration:** `5` test mới trong `Phase17UnifiedAgentChatTests` biên dịch sạch, **tạm SKIP cục bộ** do Docker Desktop / `pgvector/pgvector:pg18` (`TEAMNEXUS_TEST_DB`) chưa chạy<br>**FE Lint & TS:** `oxlint` `0/0` (`333 files`), `tsc -b` `0`<br>**FE Vitest:** **137/137 files, 851/851 tests PASS** (`+11` vượt baseline 840)<br>**FE Build:** `vite build` `0` (`3372` modules, `2.28s`) |
| **Phiên 17.5** *(2026-12-14)* | Tối ưu luồng **Jev Auto-Triage**, hiện thực hóa nhãn taxonomy từ `DirectAssign` và Toggle độc lập trên `OfferChoices` | **T17-03:** `TaskDetailModal` tự động gọi `POST /triage` mỗi lần mở thẻ (kể cả thẻ `Done`, thẻ đã phân loại đủ hoặc vừa đóng mở lại).<br>**BUG-17-01:** Nhấn `"Áp dụng toàn bộ gợi ý"` (`DirectAssign`) hoặc click chip `OfferChoices` chỉ cập nhật `Priority`, không gắn nhãn `domain`/`workType`; `useBoard` bị stale closure ghi đè `workspaceLabels` khi tạo/gắn nhiều nhãn liên tiếp.<br>**UX-02:** `JevDecisionService.AddChoices` trả kèm các lựa chọn nhiễu `< 5%` (`0%`) ở mức trung bình; giao diện `OfferChoices` chưa gom nhóm hay phản ánh trạng thái đã gắn để toggle.<br>**BUG-17-02 *(CI phát hiện)*:** Test `ApplyTriage_RejectsUnknownTaxonomyOrEmptyPayloadWithBadRequest_AndOutsiderWithNotFound` trả `404` tại dòng 420 (`1588/1589`) do `TestScenario` dùng chung một `_cookieJar` nên gọi `AsUserAsync(outsider)` trước khi chạy `adminClient` đã ghi đè cookie của `admin`; đồng thời phát hiện `ApplyTriageAsync` kiểm tra payload rỗng (`400`) trước `_access.RequireMemberAsync` (`404`). | **Backend (.NET 10):** Mở `ITaskService.ApplyTaxonomyTriageAsync` & endpoint `POST /api/boards/{boardId}/tasks/{taskId}/triage/apply` cho `Member+` tự động tái sử dụng hoặc tạo mới nhãn từ `workspace_taxonomies` với `ColorHex` chuẩn (không sửa DB, giữ `POST /labels` cho `Manager+`); đồng bộ màu/nhãn trong `TaskAutomationService`; thêm `IMemoryCache` SHA-256 theo `(workspaceId, taxonomySignature, title, description)` + `ForceRefresh` trong `TaskTriageService` (`AiModule`); lọc bỏ phương án `< 5%` trong `JevDecisionService.AddChoices`; đưa bước kiểm tra `board` + `_access.RequireMemberAsync` lên trước validate payload rỗng trong `ApplyTriageAsync` để outsider luôn nhận `404`.<br>**Frontend (React 19):** Tạo `useTriageCacheStore` (`localStorage` LRU 100 mục, TTL 24h, skip `degraded`, lưu thẻ đã ẩn & taxonomy); áp dụng chính sách **Hybrid thông minh** trong `useJevTriage` & `TaskDetailModal` (`Done` / đủ `Priority + >=1 Domain + >=1 WorkType` / cache hit / đã tạm ẩn -> `0` request); sửa stale closure trong `boardStore`/`useBoard`, tách effect `fetchComments` + `resetTriage()`; cập nhật `JevTriagePanel` hiển thị badge `Đã lưu`, `✓ Đã có` và nút **Toggle độc lập từng nhãn** (`aria-pressed`).<br>**Test & CI Fix:** Tách vòng đời `adminClient` chạy xong trước khi gọi `scenario.AsUserAsync(outsider)` trong `Phase147TriageApiTests` và bổ sung assertion outsider gửi `{}` vẫn nhận `404`.<br>**Quyết định K4–K6:** `K4` dùng Hybrid thông minh + dual cache (FE `localStorage` + BE `IMemoryCache`) mà giữ `POST /triage` không ghi DB; `K5` tách endpoint `triage/apply` xác thực từ `workspace_taxonomies`; `K6` cho phép toggle độc lập nhiều nhãn trên `OfferChoices`. | **BE Build:** `0 Error`, `0 Compiler Warning` (còn 3 cảnh báo NuGet `NU1900/1902/1903` có sẵn)<br>**EF Model Drift:** `0`<br>**BE Pure Tests:** **831/831 PASS** (`+1` mới trong `JevDecisionServiceTests`, `0 Fail`, `0 Skip`)<br>**BE DB Integration:** `1588/1589` trên CI ở commit `6e2f03e` (`+17` test mới so với baseline `1572`, 1 lỗi `BUG-17-02` tại `Phase147TriageApiTests` dòng 420); bản sửa đã biên dịch sạch và đang chờ push lại để CI xác minh `1589/1589` *(local chưa chạy full DB Integration do Docker Desktop tắt)*.<br>**FE Lint & TS:** `oxlint` `0/0` (`338 files`), `tsc -b` `0`<br>**FE Vitest:** **139/139 files, 871/871 tests PASS** (`+20`, cập nhật baseline `ci-web.yml` lên `871`)<br>**FE Build:** `vite build` `0` (`3374` modules, `1.20s`) |
