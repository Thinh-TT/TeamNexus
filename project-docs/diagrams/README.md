# TeamNexus — Bộ Sơ đồ Thiết kế & Kiến trúc Hệ thống (System Architecture, ERD & Class Diagrams)

Thư mục này chứa trọn bộ sơ đồ thiết kế chuẩn `.drawio` được sinh trực tiếp từ kiến trúc thực tế (Giai đoạn 1 → **15.6**), lược đồ CSDL (**35 bảng vật lý**, **16 EF Core migrations**) và mã nguồn `.NET 10` hiện hành của **TeamNexus**, phục vụ chèn vào báo cáo đồ án học thuật và slide bảo vệ.

---

## 1. Danh mục Sơ đồ

### A. Sơ đồ Quan hệ Thực thể — [`TeamNexus-ERD.drawio`](TeamNexus-ERD.drawio) *(5 trang)*

| Trang (Tab) | Tầng | Nội dung & Phạm vi | Gợi ý Vị trí trong Báo cáo |
| :--- | :---: | :--- | :--- |
| `00-ERD-Tong-Quan` | **Tầng 1** | Toàn cảnh kiến trúc dữ liệu phân cụm theo 4 miền nghiệp vụ (Auth/Workspace, Kanban, AI/Agent/RAG, External Integrations) | Mục *Tổng quan thiết kế CSDL* (khổ ngang A4) |
| `01-ERD-Auth-Workspace` | **Tầng 2** | Chi tiết vật lý: `users`, `roles`, `user_roles`, `user_logins`, `refresh_tokens`, `workspaces`, `workspace_members`, `workspace_invitations`, `email_messages`, `workspace_taxonomies` | Mục *Thiết kế CSDL — Phân hệ Xác thực & Thành viên* |
| `02-ERD-Kanban-Core` | **Tầng 2** | Chi tiết vật lý: `boards`, `board_columns`, `tasks`, `task_numbers` (`TN-123`), `labels`, `task_labels`, `task_comments`, `task_attachments` (`bytea`) | Mục *Thiết kế CSDL — Phân hệ Kanban Core* |
| `03-ERD-AI-Agent-RAG` | **Tầng 2** | Chi tiết vật lý: `ai_action_logs`, `activity_logs`, `notifications`, `ai_observer_runs`, `agent_runs`, `agent_chat_messages` (XOR), `workspace_knowledge_documents`, `workspace_knowledge_chunks` (`vector(1536)` + HNSW) | Mục *Thiết kế CSDL — Phân hệ AI, Agent & Semantic RAG* |
| `04-ERD-External-Integrations` | **Tầng 2** | Chi tiết vật lý: `workspace_webhook_endpoints`, `webhook_delivery_outbox`, `workspace_github_integrations`, `github_webhook_deliveries`, `task_external_links`, `data_protection_keys` | Mục *Thiết kế CSDL — Tích hợp Slack/Discord/GitHub (Phase 15)* |

---

### B. Sơ đồ Lớp UML — [`TeamNexus-ClassDiagrams.drawio`](TeamNexus-ClassDiagrams.drawio) *(7 trang)*

| Trang (Tab) | Nhóm | Nội dung & Mẫu thiết kế (Design Patterns) | Liên kết Câu hỏi Nghiên cứu |
| :--- | :---: | :--- | :---: |
| `A1-Entities-Auth-Kanban` | **Nhóm A** | Các lớp thực thể miền C# tầng Auth, Workspace & Kanban (`ApplicationUser`, `Workspace`, `WorkspaceMember`, `Board`, `BoardColumn`, `BoardTask`, `TaskComment`, `TaskAttachment`, ...) | Thiết kế tầng Domain Entities |
| `A2-Entities-AI-RAG-Integrations` | **Nhóm A** | Các lớp thực thể miền C# tầng AI, ReAct Agent, RAG & Integrations (`AiActionLog`, `AgentRun`, `WorkspaceKnowledgeChunk`, `WebhookDeliveryOutbox`, `WorkspaceGitHubIntegration`, ...) | Thiết kế tầng Domain Entities |
| `B1-Modular-Monolith-Ports` | **Nhóm B** | Ranh giới 4 module (`Auth`, `Board`, `Ai`, `Reporting`) + mẫu **Port / Null-Default Override** giữ phụ thuộc `Ai -> Board` một chiều | Kiến trúc tổng thể (Modular Monolith) |
| `B2-AI-Accountability-Layer` | **Nhóm B** | `AiActionService` + `IAiActionApplier` (**Strategy / Command Pattern**) và đủ **10 lớp Applier** hỗ trợ `Pending -> Approve/Reject -> Undo 100%` | **RQ1** (Toàn vẹn dữ liệu & Giải trình AI) |
| `B3-Hybrid-AI-Cascading` | **Nhóm B** | System-1 (`IJevDecisionProvider`, `CascadingJevDecisionProvider`, `OnnxLocalStudentInferenceEngine`, `LocalModelCalibration`) + System-2 (`DeepSeekAiProvider`) + `ConfidenceRouting` | **RQ2, RQ4** (Hybrid AI & Model Cascading) |
| `B4-ReAct-Agent-and-RAG` | **Nhóm B** | `AgentRunOrchestrator`, `AgentGuardrails`, `AgentToolRegistry` + **7 ReAct Tools** (`IAgentTool`) & Đường ống **Semantic RAG** (`KnowledgeEmbeddingRunner`, `IEmbeddingProvider`, `WorkspaceKnowledgeStore`) | **RQ3, RQ5** (Guardrails Agent & RAG `pgvector`) |
| `B5-Integrations-and-Reporting` | **Nhóm B** | Outbound **Transactional Outbox** (`WebhookOutboxRunner` + SSRF Guard) · Inbound **GitHub Webhooks** (HMAC-SHA256 + DataProtection) · **Reporting** Read-Only Projection (QuestPDF / ClosedXML) | **RQ6** (Tích hợp an toàn & Báo cáo) |

### C. Sơ đồ Kiến trúc Hệ thống — [`TeamNexus-SystemArchitecture.drawio`](TeamNexus-SystemArchitecture.drawio) *(4 trang · đến Phase 15.6)*

| Trang (Tab) | Tầng | Nội dung & Luồng Tương tác | Gợi ý Vị trí trong Báo cáo |
| :--- | :---: | :--- | :--- |
| `01-System-Architecture-Overview` | **Tổng thể** | Kiến trúc 5 tầng (Clients & Triggers → API Gateway/Pipeline → Modular Monolith 4 Modules + 5 Background Workers → PostgreSQL 18 `pgvector` + In-Process ONNX → External Ecosystem), làm rõ phụ thuộc 1 chiều `Ai → Board` | Chương *Kiến trúc Hệ thống Tổng thể* & Slide bảo vệ (khổ ngang A4) |
| `02-Hybrid-AI-Accountability-Flow` | **Chuyên sâu AI** | Mô hình Nhận thức Kép: System-1 (`ONNX INT8` ↔ `Jev 1.13` Cascading + `ConfidenceRouting`), System-2 (`DeepSeek` SSE + 4 Personas + 7 ReAct Tools + Guardrails), Semantic RAG (`pgvector` HNSW) và Cổng ghi duy nhất `AiActionService` (`Pending → Approve/Reject → Undo`) | Chương *Thiết kế Phân hệ Hybrid AI & Giải trình* (**RQ1 – RQ5**) |
| `03-Realtime-Integrations-Flow` | **Tích hợp & RT** | Luồng đồng bộ Kanban thời gian thực qua SignalR `BoardHub`, cảnh báo Outbound Slack/Discord theo **Transactional Outbox** (+ SSRF Guard, Backoff 5 bậc, Circuit Breaker) & Daily Digest, tự động hóa Inbound GitHub Webhook (`HMAC-SHA256`, `TN-123`, Jev Triage, Undo 100%) | Chương *Đồng bộ Thời gian thực & Tích hợp Hệ sinh thái Mở* (**RQ6**) |
| `04-Cloud-Deployment-Security` | **Triển khai** | Hạ tầng Production trên `teamnexus.cloud` (Cloudflare DNS/TLS Full Strict, Vercel SPA, Render Docker `.NET 10` + ONNX artifacts, Neon PostgreSQL 18 Serverless + `data_protection_keys`, Resend) và CI/CD GitHub Actions + Pipeline Distillation ML | Chương *Triển khai Hạ tầng, Bảo mật & Kiểm thử Tự động* |

---

## 2. Hướng dẫn Mở & Xuất ảnh Siêu nét cho Báo cáo Đồ án

### Cách mở file
* **Trực tuyến:** Truy cập [app.diagrams.net](https://app.diagrams.net/) → *Open Existing Diagram* → chọn file `.drawio`.
* **Ứng dụng Desktop:** Mở trực tiếp bằng **draw.io Desktop** (khuyên dùng để xuất ảnh nhanh không cần mạng).
* **VS Code:** Cài extension **Draw.io Integration** (`hediet.vscode-drawio`) và mở trực tiếp ngay trong IDE.

### Thiết lập xuất ảnh chuẩn in ấn (Microsoft Word / LaTeX)
1. Chọn từng **Tab** ở thanh dưới cùng.
2. Vào **File → Export as → PNG...** (cho Word) hoặc **SVG...** (cho LaTeX / Word 365 vector không vỡ nét):
   * **Zoom:** `300%` *(đảm bảo độ phân giải ~300 DPI khi in A4)*
   * **Border Width:** `20` px
   * **Transparent Background:** Bỏ chọn *(giữ nền trắng `#ffffff` cho chữ và nhãn đường nối sắc nét nhất)*
   * **Grid:** Bỏ chọn *(tắt lưới ô vuông)*
   * **Include a copy of my diagram:** Tùy chọn *(nên bật nếu muốn mở lại ảnh PNG để sửa sau này)*
3. **Mẹo dàn trang Word:** Với các sơ đồ rộng (như `00-ERD-Tong-Quan`, `01..04` trong `TeamNexus-SystemArchitecture.drawio`, `B1`, `B3`, `B4`), nên xoay riêng trang chứa sơ đồ sang **khổ giấy ngang (Landscape A4)** trong Word (*Layout → Breaks → Next Page → Orientation: Landscape*) để chữ đọc rõ ràng 100%.
