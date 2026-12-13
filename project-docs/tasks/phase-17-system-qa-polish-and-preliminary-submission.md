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

<<<<<<< HEAD
| Hạng mục rà soát | Phạm vi kiểm tra dự kiến | Trạng thái | Ghi chú / Liên kết phiên | Quang trọng?(1 - 5) |
| :--- | :--- | :---: | :--- | :--- |
| **1. Auth, RBAC & Cold-start** | OAuth Google/GitHub, Cookie/CSRF, phân quyền Workspace, xử lý cold-start Render | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 1 |
| **2. Kanban Core & Real-time** | CRUD Board/Column/Task/Comment, kéo-thả `@dnd-kit`, đồng bộ SignalR `BoardHub`, Calendar View | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 2 |
| **3. Hybrid AI, Personas & RAG** | Jev Auto-Triage / ONNX Cascade, Smart Assignee, Task/Board Chat SSE, 7 ReAct Tools, `pgvector` RAG | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 5 |
| **4. Accountability & Observer** | `Pending → Approve / Reject → Undo`, AI Observer, `AtRiskDeadline`, `RecoveryPlan`, `ProjectHealth` | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 4 |
| **5. Tích hợp & Stateless MCP** | Slack/Discord Outbox, GitHub PR/Issue Webhooks (`TN-123`), `POST /mcp` (14 Tools / 5 Resources / 3 Prompts), Tab MCP UI | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 5 |
| **6. Báo cáo, Email & Tìm kiếm** | Dashboard, Keyset Search, `@mention`, Burndown/Velocity, Xuất PDF/Excel, Daily Digest | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 3 |
| **7. UI/UX & Trải nghiệm Sản phẩm** | Giao diện tiếng Việt, responsive, empty/error states, luồng demo mượt cho ban giám khảo | ⏳ Chưa kiểm tra | *(Cập nhật sau)* | 4 |
=======
| Hạng mục rà soát | Phạm vi kiểm tra dự kiến | Trạng thái | Ghi chú / Liên kết phiên |
| :--- | :--- | :---: | :--- |
| **1. Auth, RBAC & Cold-start** | OAuth Google/GitHub, Cookie/CSRF, phân quyền Workspace, xử lý cold-start Render | ⏳ Chưa kiểm tra | *(Cập nhật sau)* |
| **2. Kanban Core & Real-time** | CRUD Board/Column/Task/Comment, kéo-thả `@dnd-kit`, đồng bộ SignalR `BoardHub`, Calendar View | ⏳ Chưa kiểm tra | *(Cập nhật sau)* |
| **3. Hybrid AI, Personas & RAG** | Jev Auto-Triage / ONNX Cascade, Smart Assignee, Task/Board Chat SSE, 7 ReAct Tools, `pgvector` RAG | ⏳ Chưa kiểm tra | *(Cập nhật sau)* |
| **4. Accountability & Observer** | `Pending → Approve / Reject → Undo`, AI Observer, `AtRiskDeadline`, `RecoveryPlan`, `ProjectHealth` | ⏳ Chưa kiểm tra | *(Cập nhật sau)* |
| **5. Tích hợp & Stateless MCP** | Slack/Discord Outbox, GitHub PR/Issue Webhooks (`TN-123`), `POST /mcp` (14 Tools / 5 Resources / 3 Prompts), Tab MCP UI | ⏳ Chưa kiểm tra | *(Cập nhật sau)* |
| **6. Báo cáo, Email & Tìm kiếm** | Dashboard, Keyset Search, `@mention`, Burndown/Velocity, Xuất PDF/Excel, Daily Digest | ⏳ Chưa kiểm tra | *(Cập nhật sau)* |
| **7. UI/UX & Trải nghiệm Sản phẩm** | Giao diện tiếng Việt, responsive, empty/error states, luồng demo mượt cho ban giám khảo | ⏳ Chưa kiểm tra | *(Cập nhật sau)* |
>>>>>>> 3913ecbd7c513cb965ff14f578f1fb8b4673794d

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
| *—* | *(Chưa có phiên nào được ghi nhận)* | *—* | *—* | *—* |
