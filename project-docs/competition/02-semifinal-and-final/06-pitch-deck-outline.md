# Dàn ý Slide Thuyết trình Vòng Bán kết & Chung kết (12 Slide Chính + 4 Backup Slides)

> **Tài liệu Bán kết & Chung kết #06 — HUTECH IT Got Talent 2026 (Bảng D: AI & Blockchain)**
> **Thời lượng mục tiêu:** **`8 – 10 phút`** thuyết trình + **`5 – 10 phút`** phản biện Hội đồng BGK
> **Hệ nhận diện Slide (Luminous Enterprise v4.2):** Nền sáng `#F8FAFC`, thẻ trắng `#FFFFFF`, màu chính Indigo `#4F46E5`, màu nhấn AI Violet `#7C3AED`, màu `$0` / Healthy Emerald `#10B981`, màu cảnh báo / Accountability Amber `#F59E0B`; Font: `Be Vietnam Pro` + `JetBrains Mono`.
> **Nguyên tắc vàng:** Tối đa `3–5` ý ngắn mỗi slide, **~80% trọng lượng tập trung vào chiều sâu AI Bảng D**, số liệu lớn rõ nét, tuyệt đối không dán khối văn bản dày đặc.

---

## Phần I — 12 Slide Chính (`~9 phút 00 giây`)

| Slide | Thời lượng | Tiêu đề Slide | Tài sản Hình ảnh / Biểu đồ |
| :-: | :-: | :--- | :--- |
| **01** | `0:30` | Trang bìa: TeamNexus — Agentic AI Hai chiều có Giải trình | Logo + URL live `app.teamnexus.cloud` |
| **02** | `0:45` | 4 Điểm nghẽn của AI trong Quản trị Công việc Hiện nay | Infographic 4 nỗi đau (Chi phí/Độ trễ · Hộp đen · Thiếu RAG · Đứt gãy IDE) |
| **03** | `0:50` | Kiến trúc Tổng thể: 4 Trụ cột AI Bảng D | [`01-architecture-hybrid-ai-mcp.png`](../01-preliminary/assets/01-architecture-hybrid-ai-mcp.png) |
| **04** | `1:00` | Trụ cột 1: Hybrid AI System-1/System-2 & ONNX Knowledge Distillation | Pipeline Teacher Jev 1.13 → 2 Student ONNX CPU (`.NET 10`) |
| **05** | `1:00` | Thực nghiệm ONNX Model Cascading v2 (Cost – Accuracy – Calibration) | [`02-benchmark-onnx-cascading.png`](../01-preliminary/assets/02-benchmark-onnx-cascading.png) |
| **06** | `0:50` | Trụ cột 2: Unified Agent Chat (`19` Tools), 4 Personas & Semantic RAG (`pgvector`) | [`03-ui-kanban-unified-agent-chat.png`](../01-preliminary/assets/03-ui-kanban-unified-agent-chat.png) + [`04-ui-hybrid-triage-and-rag.png`](../01-preliminary/assets/04-ui-hybrid-triage-and-rag.png) |
| **07** | `0:55` | Trụ cột 3: Stateless MCP Server (`POST /mcp`) — Mở cửa cho AI IDE | [`05-ui-stateless-mcp-and-accountability.png`](../01-preliminary/assets/05-ui-stateless-mcp-and-accountability.png) |
| **08** | `0:55` | Trụ cột 4: Lớp Giải trình AI (`Zero Direct Write`) & Phòng thủ 4 Lớp | Sơ đồ `Pending → Approve (CAS) → Undo 100%` + AI Observer |
| **09** | `1:00` | Demo Thực tế / Video Highlight (`app.teamnexus.cloud`) | Clip cắt `60s` hoặc Live Demo 1 lượt trên Production |
| **10** | `0:45` | Độ chín Kỹ thuật & Bài toán TCO 4 Tầng Minh bạch | Badge `2.493/2.493 PASS` + Tóm tắt TCO Demo vs SME Production |
| **11** | `0:45` | Thương mại hóa B2B SaaS 3 Tầng & Unit Economics | Bảng so sánh giá (TeamNexus `$5` vs Jira/Linear/Notion) + Biên gộp `~80–85%` |
| **12** | `0:30` | Lộ trình Phát triển (Flutter Giai đoạn 18) & Lời kết | Roadmap 3 chặng + QR truy cập `https://app.teamnexus.cloud` |

---

### Chi tiết Nội dung & Speaker Notes cho Từng Slide Chính

#### Slide 01 (`0:30`) — Trang bìa
- **Nội dung trên slide:** Tên đề tài *TeamNexus — Nền tảng Điều phối Công việc Ứng dụng Hybrid AI, Semantic RAG và Stateless MCP Server có Giải trình* · Tên đội thi & GVHD **Lê Trung Hiếu** · Badge xanh: **Live Production: `https://app.teamnexus.cloud`**.
- **Speaker Notes:** Chào Hội đồng BGK; nhấn mạnh ngay câu định vị: *"TeamNexus không phải là một bảng Kanban gắn thêm API ChatGPT, mà là nền tảng điều phối Agentic AI hai chiều đã vận hành thực tế trên Cloud, nơi nhóm làm chủ từ chưng cất mô hình ONNX cục bộ tới giao thức Stateless MCP và cơ chế kiểm duyệt hoàn tác 100%."*

#### Slide 02 (`0:45`) — Bài toán & 4 Điểm nghẽn Thực tế
- **Nội dung trên slide:** 4 thẻ vấn đề đối chiếu thực tế SME phần mềm:
  1. **Gọi LLM tuần tự cho mọi tác vụ:** Chậm `1,5–4s`, chi phí tăng tuyến tính theo quy mô.
  2. **AI "Hộp đen" rủi ro cao:** Tự sửa thẻ, rò rỉ UUID/PII, doanh nghiệp không dám giao quyền.
  3. **Thiếu tri thức dự án nội bộ:** Trợ lý AI không đọc đặc tả, không biết tải trọng WIP của nhóm.
  4. **Đứt gãy Web ↔ AI IDE:** Lập trình viên sống trong Cursor/VS Code/Antigravity, ngại mở Web cập nhật Kanban.
- **Speaker Notes:** Nêu ngắn gọn vì sao AI quản trị dự án hiện nay thường chỉ dừng ở mức "chat hỏi đáp" mà doanh nghiệp chưa dám để AI thực sự tham gia điều phối.

#### Slide 03 (`0:50`) — Kiến trúc Tổng thể: 4 Trụ cột AI Bảng D
- **Hình ảnh chính:** Nhúng trực tiếp [`../01-preliminary/assets/01-architecture-hybrid-ai-mcp.png`](../01-preliminary/assets/01-architecture-hybrid-ai-mcp.png).
- **Nội dung callout:** Modular Monolith `.NET 10` (`4` modules, `39` bảng PostgreSQL 18 `pgvector`) + React 19 / SignalR kết nối 4 trụ cột: *(1) Hybrid AI ONNX Cascade · (2) Semantic RAG + 19 Tools · (3) Stateless MCP `POST /mcp` · (4) Zero Direct Write*.
- **Speaker Notes:** Dẫn mắt BGK theo 2 chiều: từ trên xuống là nhận thức kép System-1/System-2, từ ngoài vào là kết nối hai chiều AI IDE qua `POST /mcp`, và mọi mũi tên ghi dữ liệu đều hội tụ qua duy nhất một cổng **Accountability Layer**.

#### Slide 04 (`1:00`) — Trụ cột 1: Hybrid AI & Chưng cất 2 Mô hình ONNX Cục bộ
- **Nội dung trên slide:**
  - Tách **System-1** (ra quyết định tĩnh siêu tốc: `Choice / Score / Noul`) khỏi **System-2** (DeepSeek sinh ngôn ngữ/ReAct).
  - **Knowledge Distillation (KL Divergence + Cross-Entropy)** từ nhãn mềm của **TypeSafe Jev 1.13** (`4.000` thẻ Triage + `1.750` kịch bản Observer; tổng phí nhãn mềm `$0,185`).
  - **2 Student Models chạy in-process trên CPU `.NET 10` (`$0/call`):**
    1. `triage-student.onnx` (Multilingual E5-Small INT8, `118,5 MB`) — 4 đầu ra đồng thời.
    2. `observer-risk-student.onnx` (LightGBM 3-Head Merged, `2,1 MB`) — 15 đặc trưng bảng.
  - **Post-INT8 Temperature Scaling** + **Eligibility Gate** + **Multi-Head Gate (`min(domain, workType)`)**.
- **Speaker Notes:** Nhấn mạnh giá trị học thuật Bảng D: chuyển từ "đi thuê API AI" sang làm chủ trọn vòng đời chưng cất, lượng tử hóa INT8, hiệu chỉnh xác suất và chạy thẳng ONNX trong ứng dụng doanh nghiệp `.NET 10` không cần GPU server.

#### Slide 05 (`1:00`) — Kết quả Thực nghiệm ONNX Model Cascading v2 (`.NET 10` + Human Gold + Shift)
- **Hình ảnh chính:** Nhúng trực tiếp [`../01-preliminary/assets/02-benchmark-onnx-cascading.png`](../01-preliminary/assets/02-benchmark-onnx-cascading.png).
- **4 KPI lớn nổi bật (đo thật trên `.NET 10.0.15`):**
  - **Human Ground Truth (`250` mẫu, `25/250` hiệu chỉnh):** Cascade `τ = 0,85` đạt **`0,9435–0,9456` Domain F1 (`98,2%–98,4%` trần Cloud `0,9610`)**, Multi-Head WorkType **`0,9736` (`98,7%` trần Cloud)**; **ECE cục bộ `0,0373`** (tốt hơn `2,3×` Cloud `0,0865`).
  - **Real-World Holdout Shift (`50` thẻ nhiễu thực tế):** `SH@0,85` đạt **`100%` Local Domain Acc (`38/38`)**, tự đẩy `5/5` lỗi miền lên Cloud; `MH@0,85` đạt `100%` Domain (`25/25`) + `92,0%` WorkType.
  - **Độ trễ `.NET 10` CPU P50 & Chi phí:** Cục bộ **`13,7 ms`**, Cascade **`23,2 ms`** (vs Cloud `621,6 ms`), cắt giảm **`33,2% – 51,2%`** phí API (`τ = 0,85`) và tới **`66,0%`** (`τ = 0,75`).
  - **Observer LightGBM (`2,0 MB`, `$0`):** **`0,9901` Severity Macro-F1 · `ECE = 0,0066` · `0,107 ms` P50 · `+42,85 MB` RAM**.
- **Speaker Notes:** Giải thích nhanh đường cong đánh đổi Chi phí – Độ chính xác trên Human Ground Truth độc lập (`25/250 = 10%` hiệu chỉnh vs Teacher), đồ thị Reliability Diagram và kết quả giữ `100%` độ chính xác cục bộ trên `50` thẻ nhiễu đời thực. Nhắc khéo: *"Nhóm có bảng phân rã đầy đủ từng loại nhiễu và hồ sơ RAM `.NET 10` tại Phụ lục B1–B2 sẵn sàng trao đổi phần phản biện."*

#### Slide 06 (`0:50`) — Trụ cột 2: Unified AI Agent Chat (`19` Tools), 4 Personas & Semantic RAG
- **Hình ảnh chính:** Ghép gọn 2 ảnh production thật: [`../01-preliminary/assets/03-ui-kanban-unified-agent-chat.png`](../01-preliminary/assets/03-ui-kanban-unified-agent-chat.png) và [`../01-preliminary/assets/04-ui-hybrid-triage-and-rag.png`](../01-preliminary/assets/04-ui-hybrid-triage-and-rag.png).
- **Nội dung trên slide:**
  - Panel **Hỏi AI** toàn app (`Alt+A`) chạy **3 tầng ngữ cảnh** (*Toàn tài khoản · Workspace · Board + đính kèm tối đa 8 thẻ*), SSE Streaming + **19 công cụ tương đương MCP**.
  - **4 AI Personas** (*Tổng hợp · Scrum Master · Tech Lead · QA/Security*) + thành viên ảo chạy vòng **7 công cụ ReAct** (`15` tool-calls / `50k` tokens).
  - **Workspace RAG (`pgvector` HNSW, `1.536d`)**: tự động nhúng nền tài liệu đặc tả dự án (chỉ nạp sau khi Quản lý duyệt).
- **Speaker Notes:** Chỉ ra điểm mạnh trên ảnh thật `app.teamnexus.cloud`: AI đọc đúng tài liệu dự án (`413` vector chunks đã lập chỉ mục) và cho phép duyệt/hoàn tác đề xuất ngay trong khung hội thoại.

#### Slide 07 (`0:55`) — Trụ cột 3: Stateless MCP Server (`POST /mcp`) — Agentic AI Hai chiều
- **Hình ảnh chính:** Nhúng trực tiếp [`../01-preliminary/assets/05-ui-stateless-mcp-and-accountability.png`](../01-preliminary/assets/05-ui-stateless-mcp-and-accountability.png).
- **Nội dung trên slide:**
  - Chuẩn **Streamable HTTP không trạng thái (`ModelContextProtocol.AspNetCore`, `Stateless = true`)** — không giữ session RAM, chịu *cold-start* Cloud.
  - **Full MCP Suite:** **`14` Tools · `5` Resources · `3` Workflow Prompts**, dùng mã thân thiện **`TN-123`** giảm ảo giác UUID.
  - **1-Click Copy JSON** cho *Cursor, VS Code Copilot, Claude Desktop, Antigravity*.
  - **6 lớp bảo mật:** Bearer Token `SHA-256` · Live RBAC mỗi request · `128 KB` body limit · `60` rpm/token · `McpPayloadSanitizer` (Zero Email/Token) · Audit Log thực tế `84 ms`.
- **Speaker Notes:** Nhấn mạnh trải nghiệm lập trình viên: thay vì chuyển tab trình duyệt, dev gọi trực tiếp `TN-3` từ AI IDE, và mọi thao tác ghi từ IDE chỉ tạo đề xuất mang huy hiệu `[MCP]` chờ duyệt.

#### Slide 08 (`0:55`) — Trụ cột 4: Lớp Giải trình AI (`Zero Direct Write`) & An toàn 4 Lớp
- **Nội dung trên slide:**
  - Sơ đồ trạng thái: **`Pending` → `Approved (CAS chống duyệt trùng)` → `Undone (Khôi phục nguyên trạng 100%)`**.
  - **Bất biến DI:** Không một AI provider nào giữ `DbContext` hay `ITaskService`; mọi nguồn ghi (*Smart Setup, Chat, ReAct, Observer RecoveryPlan, GitHub Bot, MCP*) đều phải đi qua cổng duy nhất **`AiActionService`**.
  - **4 chốt chặn chống ảo giác & rò rỉ:** `JevDecisionValidator` · `ObserverFindingValidator` (giao tập ID thật) · Lọc GUID/PII 2 đầu · `Fallback` an toàn không mất cảnh báo khi Cloud lỗi.
- **Speaker Notes:** Đây là câu trả lời cốt lõi cho nỗi lo lớn nhất của doanh nghiệp khi ứng dụng Agentic AI: *AI đề xuất nhanh, nhưng con người giữ quyền quyết định cuối và luôn có nút Hoàn tác 100%.*

#### Slide 09 (`1:00`) — Trình diễn Sản phẩm Thực tế (`app.teamnexus.cloud`)
- **Nội dung trên slide:** Chạy trực tiếp clip cắt `60 giây` (từ Video Demo `02-kich-ban-video-demo-motion.md`) hoặc **Live Demo nhanh 3 chạm** trên `app.teamnexus.cloud`: *(1) Auto-Triage thẻ → (2) AI IDE gọi `POST /mcp` xuất hiện đề xuất `[MCP]` → (3) Quản lý bấm `Phê duyệt` đồng bộ SignalR rồi bấm `Hoàn tác 100%`*.
- **Speaker Notes:** Luôn mở sẵn tab `app.teamnexus.cloud` đã làm ấm Render từ trước, và để sẵn video MP4 local làm dự phòng trong trường hợp mạng hội trường chập chờn.

#### Slide 10 (`0:45`) — Độ chín Kỹ thuật & Bài toán TCO 4 Tầng Minh bạch
- **Nội dung trên slide:**
  - **Kỷ luật kỹ thuật:** **`2.493 / 2.493` kiểm thử tự động PASS** (`1.600` xUnit BE + `893` Vitest FE · `0` cảnh báo · `0` lỗi · `18` Migrations / `39` bảng).
  - **Minh bạch TCO 4 tầng (kèm đo RAM `.NET 10.0.15`):**
    - *Bản Demo công khai (`Render Free 512 MB`):* `$0/tháng` cố định, cố ý chạy `ProviderMode=Cloud` (tránh đỉnh `395,03 MB` của Full ONNX; có thể bật riêng Observer LightGBM chỉ `+42,85 MB`).
    - *Bản Production SME (`10–50` nhóm, Container `1–2 GB` bật `Cascade` `$15–$25` + Neon `pgvector`):* **`~$45–$95/tháng`** cố định (rẻ hơn `6–10×` GPU server) + biến phí System-2 có hard-cap + `4` Retention Runners tự dọn DB `30/90` ngày.
- **Speaker Notes:** Chủ động thể hiện sự trung thực và chín chắn về vận hành trước khi BGK kịp đặt câu hỏi về chi phí thật của hệ thống.

#### Slide 11 (`0:45`) — Thương mại hóa B2B SaaS 3 Tầng & Unit Economics
- **Nội dung trên slide:**
  - **Beachhead ICP #1:** SME phần mềm & công ty outsourcing `10–50` nhân sự tại VN & ĐNÁ (sinh viên `≤ 5` người là kênh PLG miễn phí nhờ ONNX `$0`).
  - **3 Tầng giá:** `Free: 0 VNĐ` (ONNX cục bộ) · **`Pro: 129.000 VNĐ (~$5)/ghế/tháng`** (rẻ hơn `~3×` Jira Rovo/Linear/Notion AI) · `Enterprise/Self-Hosted: 299.000 VNĐ/ghế` hoặc BYOK nội bộ.
  - **Unit Economics (1 đội `15` ghế Pro):** Doanh thu `$75` · COGS `$11,25–$16,75` → **Biên lợi nhuận gộp `~78%–85%`**, chỉ cần **`2` đội Pro là hòa vốn hạ tầng**.
  - **Đòn bẩy chuyển đổi #1:** Nâng cấp MCP từ chỉ đọc (`read`) sang ủy quyền có giải trình (`propose` + `execute_agent`).
- **Speaker Notes:** Chốt rõ sự liên kết giữa công nghệ AI và kinh tế kinh doanh: chính ONNX Cascade tạo ra lợi thế chi phí để nuôi gói Free và bán gói Pro giá `$5` mà vẫn giữ biên gộp `~80%`.

#### Slide 12 (`0:30`) — Lộ trình Phát triển & Lời kết
- **Nội dung trên slide:**
  - **Ngắn hạn (0–3 tháng · Giai đoạn 18):** Ứng dụng **Flutter (iOS/Android)** phê duyệt & hoàn tác đề xuất AI 1 chạm + Pilot `10–15` đội SME tái chưng cất ONNX v3.
  - **Trung hạn (3–12 tháng):** Workspace-Adaptive Distillation (nhãn tùy biến), Hybrid RAG (BM25 + `pgvector` + Reranking), GitLab/Jira, OAuth 2.1 MCP.
  - **Dài hạn (12–24 tháng):** Cross-Board Multi-Agent Orchestration & Air-Gapped On-Premise AI.
  - **QR Code truy cập trực tiếp `https://app.teamnexus.cloud`** + lời cảm ơn Hội đồng BGK.
- **Speaker Notes:** Cảm ơn Hội đồng và mời BGK đặt câu hỏi (chủ động mở sẵn 4 Backup Slides bên dưới).

---

## Phần II — 4 Backup Slides Dành riêng cho Phản biện BGK

> *Không trình chiếu trong `8–10` phút chính; chỉ nhảy thẳng tới đúng slide khi BGK đặt câu hỏi tương ứng với 4 trọng tâm của GVHD Lê Trung Hiếu.*

### Backup Slide B1 — Dữ liệu Chưng cất, Human Gold Audit (`25/250`) & Real-World Holdout Shift (`n = 50`)
- **Khi nào bật:** BGK hỏi về nguồn dữ liệu synthetic, Teacher Label Bias, hoặc hiệu năng trên văn phong tiếng Việt thực tế viết tắt/stack trace.
- **Nội dung trọng tâm:**
  - Tóm tắt phân phối EDA (`4.000` Triage trên `14` miền, `19,3%` không mô tả, cân bằng `UI/UX 5,9%→12,5%`, `DevOps 8,1%→11,3%`; `1.750` Observer port 1-1 C# detector, đủ `5` tín hiệu).
  - **Human Ground Truth Audit (`25/250 = 10,0%` hiệu chỉnh):** `Cloud 0,9610` vs **`Cascade SH τ=0,85: 0,9435` (`98,2%` Cloud, `23,2 ms`, `−51,2%` phí)** vs **`Cascade MH τ=0,85: 0,9456` Domain / `0,9736` WorkType (`98,7%` Cloud)**; `LocalOnly ECE = 0,0373` (tốt hơn `2,3×` Cloud `0,0865`) + 4 mẫu lỗi Teacher phát hiện (trích [`01-dataset-and-shift-analysis.md`](01-dataset-and-shift-analysis.md) §4.1).
  - **Real-World Holdout Shift (`n = 50`):** Thừa nhận trung thực `LocalOnly` giảm Priority (`0,716→0,520`) & Security (`0,894→0,774`), nhưng **`SH@0,85` đạt `100%` Local Domain Acc (`38/38`)** chặn trọn `5/5` lỗi miền và **`MH@0,85` đạt `100%` Domain (`25/25`) + `92,0%` WorkType** chặn `6/8` lỗi WorkType (trích §4.2) + chi phí tái chưng cất `< $5/đợt`.

### Backup Slide B2 — Hồ sơ RAM ONNX trên `.NET 10.0.15`, TCO 4 Tầng & Điểm Hòa vốn
- **Khi nào bật:** BGK hỏi về RAM chạy ONNX, lý do Render Free dùng `Cloud`, dung lượng `pgvector` HNSW hay điểm hòa vốn so với GPU / Cloud-only.
- **Nội dung trọng tâm:**
  - **Thực đo RAM `.NET 10.0.15`:** Baseline `27,59 MB` → Observer LightGBM **`70,44 MB` (`+42,85 MB`)** → Full ONNX Observer + Triage INT8 + Tokenizer **`308,07 MB` (`+280,48 MB`, đỉnh `395,03 MB`)** → sau `+550` lượt giữ nguyên **`319,36 MB` / đỉnh `395,03 MB` (`0` memory leak)** (trích [`02-tco-and-infrastructure-economics.md`](02-tco-and-infrastructure-economics.md) §2.1).
  - Bảng TCO 3 quy mô (*Demo `$0`* vs *SME `~$45–$95/tháng`* với Container `1–2 GB` `$15–$25/tháng` vs *Scale `~$260–$380/tháng`*) + dự toán `pgvector` (`15–20 KB/chunk`, `100k chunks ≈ 1,5–2 GB`) + 4 Retention Runners (`30/90` ngày).
  - Bảng Break-even: CPU in-process ONNX Cascade (`13,7 ms` local / `23,2 ms` Cascade) vs Dedicated GPU (`$150+/tháng`, đắt gấp `6–10×`) vs Cloud-only.

### Backup Slide B3 — Sơ đồ Escalation 2 Tầng, Hard-Caps & Chứng minh DI `Zero Direct Write`
- **Khi nào bật:** BGK hỏi chi tiết đường đi fallback khi ONNX/Jev/DeepSeek lỗi, cơ chế chặn ảo giác ID, hoặc bằng chứng AI không thể tự sửa DB.
- **Nội dung trọng tâm:**
  - Sơ đồ Mermaid Escalation 2 tầng (trích từ [`03-fallback-and-safety-architecture.md`](03-fallback-and-safety-architecture.md) §1): Tầng 1 (`ONNX ⇄ Jev Cloud ⇄ Local Fallback`) & Tầng 2 (`Observer JevBelowThreshold → DeepSeek ⇄ BuildDetectorFindings`, còn Triage cố ý không gọi DeepSeek).
  - Bảng Hard-Caps từ `appsettings.json` (`12k/1.5k` Observer · `24k/2.4k` Agent Chat · `15 tools/300s/50k tokens` ReAct · `128 KB / 60 rpm / 25 pending` MCP).
  - Bằng chứng 4 lớp an toàn & danh sách constructor DI của các AI Provider chứng minh **`Zero Direct Write`** qua `AiActionService` (`Approve CAS` + `Undo 100%`).

### Backup Slide B4 — Ma trận Giá 3 Tầng, Unit Economics & Lộ trình GTM 12 Tháng
- **Khi nào bật:** BGK chất vấn về tính khả thi thương mại, lý do khách hàng trả tiền, biên lợi nhuận khi có DeepSeek, hoặc kế hoạch tiếp cận thị trường.
- **Nội dung trọng tâm:**
  - Bảng giá & hạn mức 3 tầng (`Free 0đ` · `Pro 129k` · `Enterprise 299k / Self-Hosted`) đối chiếu *Jira Rovo / Linear / Notion AI* (trích [`04-commercialization-and-gtm-plan.md`](04-commercialization-and-gtm-plan.md) §2–§3).
  - Bảng **Unit Economics** nhóm `15` ghế Pro (`MRR $75`, `COGS $11,25–$16,75`, **`Gross Margin ~78%–85%`**, hòa vốn hạ tầng ở **`2` nhóm Pro**).
  - 4 Natural Upgrade Triggers (MCP là đòn bẩy #1) & lộ trình GTM 3 chặng `12` tháng (Pilot → Pro Launch CR `5–8%` → SME/Enterprise Scale).
