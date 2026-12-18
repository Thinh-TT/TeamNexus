# Bài toán Chi phí Triển khai & Vận hành Dài hạn (TCO 4 Tầng)

> **Tài liệu Bán kết & Chung kết #02 — HUTECH IT Got Talent 2026 (Bảng D)**
> **Giải trình trực tiếp góp ý GVHD Lê Trung Hiếu (`18/12/2026`):** *Đánh giá trung thực Tổng chi phí Sở hữu (Total Cost of Ownership — TCO) theo 4 tầng rạch ròi, không đánh tráo "chi phí suy luận ONNX `$0/call`" thành "chi phí vận hành hệ thống bằng `$0`", làm rõ khác biệt giữa bản Demo Free-Tier và bản Production thương mại.*
> **Tài liệu kỹ thuật tham chiếu:** [`02-tech-stack-decisions.md`](../../02-tech-stack-decisions.md) · [`08-model-cascading-and-knowledge-distillation.md`](../../08-model-cascading-and-knowledge-distillation.md) · [`Dockerfile`](../../../Dockerfile) · [`src/TeamNexus.Api/appsettings.json`](../../../src/TeamNexus.Api/appsettings.json)

---

## 1. Quan điểm Kinh tế Kỹ thuật: Tách bạch 4 Tầng Chi phí

Một sai lầm phổ biến của các dự án AI sinh viên là chỉ trích dẫn chi phí API mỗi lượt gọi mà bỏ qua chi phí RAM container, lưu trữ vector, băng thông CSDL và chi phí bảo trì dài hạn. TeamNexus hạch toán minh bạch **4 tầng chi phí tách biệt**:

```mermaid
flowchart LR
    T1["Tầng 1: ONNX Local Inference<br/>Biến phí: $0 / call<br/>Đánh đổi: RAM container (CPU)"]
    T2["Tầng 2: Cloud AI APIs<br/>Biến phí theo lưu lượng<br/>(Jev Cascade · DeepSeek · Embedding · Tavily)"]
    T3["Tầng 3: Hạ tầng Đám mây<br/>Cố định & Theo bậc (Step-Fixed)<br/>(Vercel · Container API · Neon pgvector · Resend)"]
    T4["Tầng 4: Vận hành & MLOps<br/>Retention Jobs · Backup · Tái chưng cất quý"]

    T1 --> TOTAL["TỔNG CHI PHÍ SỞ HỮU (TCO)"]
    T2 --> TOTAL
    T3 --> TOTAL
    T4 --> TOTAL
```

---

## 2. Phân tích Chi tiết 4 Tầng Chi phí

### 2.1. Tầng 1 — Suy luận ONNX Cục bộ (Biến phí `$0 / request`, Đổi bằng RAM CPU)

#### a) Kích thước Artifacts Thực tế trên Đĩa (`ml-models/`)
Đo chính xác từ các tệp nhị phân vòng v2 đã biên dịch và kiểm chứng trong `TeamNexus.Api.Tests`:

| Tệp Artifact | Dung lượng chính xác (Bytes) | Hệ thập phân (MB) | Hệ nhị phân (MiB) | Vai trò |
| :--- | ---: | :---: | :---: | :--- |
| `ml-models/triage/triage-student.onnx` | `118.551.788` | **`118,55 MB`** | `113,06 MiB` | Auto-Triage Multilingual E5-Small INT8 (4 heads) |
| `ml-models/triage/tokenizer.json` | `17.082.833` | **`17,08 MB`** | `16,29 MiB` | Từ điển SentencePiece cho `Microsoft.ML.Tokenizers` |
| `ml-models/triage/calibration.json` | `726` | `< 0,01 MB` | `< 0,01 MiB` | Thứ tự nhãn + Temperature Scaling `T1..T4` |
| `ml-models/observer/observer-risk-student.onnx` | `2.074.896` | **`2,07 MB`** | `1,98 MiB` | Observer Risk LightGBM 3-Head Merged ONNX |
| `ml-models/observer/calibration.json` | `229` | `< 0,01 MB` | `< 0,01 MiB` | Thứ tự mức độ + Temperature `T1..T3` |
| **Tổng cộng trên đĩa** | **`137.710.472`** | **`~137,7 MB`** | **`~131,3 MiB`** | *Nạp lười (lazy-init) chỉ khi `ProviderMode != Cloud`* |

#### b) Hồ sơ Tiêu thụ RAM Thực tế trong `.NET 10.0.15` (`OnnxLocalStudentInferenceEngine`)
Để tránh phỏng đoán bằng kích thước file trên đĩa (vốn nhỏ hơn Working Set thực tế khi ONNX Runtime cấp phát đồ thị thực thi và bộ nhớ đệm tensor), nhóm đo trực tiếp mức tiêu thụ RAM của `OnnxLocalStudentInferenceEngine` trong tiến trình `.NET 10.0.15` (`IntraOpNumThreads = 1`, `InterOpNumThreads = 1`, `EnableMemoryPattern = false`, `ORT_ENABLE_BASIC`):

| Giai đoạn nạp mô hình (`.NET 10.0.15`) | Working Set (MB) | Δ Working Set vs S0 | Private Memory (MB) | Δ Private vs S0 | Managed GC (MB) | Peak Working Set (MB) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Stage 0** — Baseline `.NET 10` (chưa nạp ONNX) | `27,59` | `+0,00` | `8,59` | `+0,00` | `0,30` | `27,59` |
| **Stage 1** — Observer LightGBM (`2,0 MB`) + `10` warmups | `70,44` | **`+42,85`** | `38,27` | `+29,68` | `0,48` | `80,66` |
| **Stage 2** — Observer + Triage INT8 (`113,1 MiB`) + Tokenizer (`17,1 MB`) + `10` warmups | `308,07` | **`+280,48`** | `299,30` | `+290,71` | `110,56` | **`395,03`** |
| **Stage 2 (Post-Benchmark)** — Trạng thái ổn định sau `+550` lượt gọi (`300` Triage + `250` Observer) | **`319,36`** | `+291,77` | `311,73` | `+303,14` | `111,44` | **`395,03`** *(0 rò rỉ bộ nhớ!)* |

- **Chi phí RAM biên của riêng nhánh Auto-Triage INT8 + SentencePiece Tokenizer (Stage 2 − Stage 1):** Working Set **`+237,63 MB`**, Private Memory **`+261,03 MB`**, Managed GC `+110,08 MB`.
- **Xác minh ổn định dài hạn (Zero Memory Leak):** Sau `+550` lượt suy luận liên tiếp, `Peak Working Set` giữ nguyên tuyệt đối ở **`395,03 MB`** và `Working Set` ổn định quanh `319,36 MB`.

#### c) Minh bạch Kiến trúc Triển khai: Bản Demo Render Free (`512 MB`) vs Bản Production Thương mại (`1–2 GB`)
Số đo RAM thực tế trên lý giải bằng dữ liệu định lượng quyết định thiết kế trong [`Dockerfile`](../../../Dockerfile) và [`appsettings.json`](../../../src/TeamNexus.Api/appsettings.json):
- **Trên bản Demo công khai hiện tại (`https://api.teamnexus.cloud`, Render Free Tier `512 MB RAM`):**
  - Vì riêng Triage INT8 + Tokenizer đẩy Working Set tăng thêm **`+280,48 MB`** (đỉnh **`395,03 MB`**), nếu cộng thêm ASP.NET Core + EF Core + SignalR (`~120–160 MB`) sẽ chạm ngưỡng `512 MB` gây rủi ro *OOMKill*. Do đó `Dockerfile` giữ gọn (chưa nhúng `ml-models/`) và `appsettings.json` đặt mặc định **`Jev:ProviderMode = "Cloud"`** để bảo đảm ổn định tuyệt đối.
  - Đáng chú ý, nhờ tách cờ độc lập, ngay trên gói `512 MB` hệ thống hoàn toàn có thể bật riêng **`EnableLocalObserver = true, EnableLocalTriage = false`** vì Observer LightGBM chỉ tốn đúng **`+42,85 MB`** Working Set (`0,107 ms` P50, `$0` biến phí quét nền).
- **Trên bản Production thương mại (`Container 1–2 GB RAM`, ví dụ Render Standard / VPS `1–2 vCPU · 1–2 GB RAM`, chi phí `~$15–$25/tháng`):**
  - Đóng gói `ml-models/` (hoặc mount volume tĩnh) và bật đầy đủ **`Jev__ProviderMode=Cascade`** (`Jev__CascadeConfidenceThreshold=0.85`). Với đỉnh ONNX `395,03 MB` + ứng dụng `~160 MB` (`~555 MB` tổng), container **`1–2 GB RAM`** còn dư dả `45%–70%` vùng đệm cho tải đồng thời.
  - Toàn bộ suy luận cục bộ chạy **in-process trên CPU của chính container API** — **rẻ hơn `6–10×` so với thuê máy chủ GPU rời (`$150–$300/tháng`)** và không phát sinh chi phí mạng nội bộ giữa microservice.

---

### 2.2. Tầng 2 — API AI Đám mây (Biến phí Tuyến tính Có Trần Cứng)

Mọi dịch vụ AI đám mây trong TeamNexus đều được bọc sau cổng trừu tượng (`IJevDecisionProvider`, `IAiProvider`, `IEmbeddingProvider`, `IWebSearchProvider`) và gắn **trần ngân sách cứng** trong [`appsettings.json`](../../../src/TeamNexus.Api/appsettings.json):

| Dịch vụ Cloud AI | Mô hình / Endpoint | Đơn giá tham chiếu / Đo thực tế | Cơ chế Kiểm soát Chi phí đã Cài đặt |
| :--- | :--- | :--- | :--- |
| **System-1: TypeSafe Jev 1.13** *(OpenRouter Decisions)* | `typesafe/jev-1.13` (`/api/alpha/decisions`) | • Cloud-only: **`$3,05 / 100k calls`**<br>• Cascade Single-Head (`τ=0,75..0,85`, `.NET 10`): **`$1,04–$1,49 / 100k`** (`−51,2%..−66,0%`)<br>• Cascade Multi-Head (`τ=0,75..0,85`, `.NET 10`): **`$1,57–$2,04 / 100k`** (`−33,2%..−48,4%`) | • `IMemoryCache` SHA-256 (30p/2h) + FE `localStorage` LRU 100 mục (24h) chặn gọi lặp.<br>• `MaxStateChars = 12.000`, `MaxCandidates = 12`, `TimeoutSeconds = 20`.<br>• Observer LightGBM chạy **`LocalOnly = $0`** (`0,107 ms` P50, `+42,85 MB` RAM). |
| **System-2: DeepSeek LLM** *(Chat, Smart Setup, Observer giải thích, ReAct)* | `deepseek-chat` (`/chat/completions`) | Tham chiếu công khai DeepSeek API: `~$0,27 / 1M` input tokens (`$0,07` cache hit) & `~$1,10 / 1M` output tokens → trung bình `~$0,0008–$0,003 / lượt` tùy độ dài ngữ cảnh | • **Observer:** Bỏ qua hoàn toàn DeepSeek (`JevBelowThreshold`) khi System-1 tự tin mức `Low`; khi gọi bị khóa cứng `12.000` ký tự prompt / `1.500` output tokens.<br>• **Task Chat:** tối đa `12` tin / `8.000` ký tự lịch sử / `1.200` output tokens.<br>• **Unified Agent Chat:** tối đa `24` tin / `24.000` ký tự ngữ cảnh / `2.400` output tokens.<br>• **ReAct Agent Executor:** khóa cứng **`15` tool-calls / `20` LLM calls / `300 giây` / `50.000` tokens** mỗi lượt chạy. |
| **Embeddings (`pgvector` RAG)** | `openai/text-embedding-3-small` (`1536d`) | `~$0,02 / 1M` tokens (rất thấp: nhúng `100.000` chunks × `~300` tokens ≈ `30M` tokens chỉ tốn **`~$0,60` một lần duy nhất**) | • Tách `KnowledgeEmbeddingRunner` chạy nền theo lô; giới hạn `RagChunkChars = 1.200`, `RagMaxChunksPerDocument = 200`, `RagMaxContextChars = 3.000`. |
| **Web Search (ReAct Tool)** | Tavily Search API (`basic`) | Gói Free `1.000` truy vấn/tháng; trả phí `~$0,005–$0,008 / query` | • Chỉ kích hoạt khi Agent chủ động gọi tool `WebSearch` trong vòng ReAct; giới hạn `WebSearchMaxResults = 5`, `TimeoutSeconds = 20`. |

> **Nhận xét quan trọng:** Chi phí System-2 (`deepseek-chat`) mới là phần chiếm tỷ trọng lớn nhất trong hóa đơn API thương mại (`~70–80%` tổng tiền API của người dùng Pro). Tuy nhiên, **System-1 ONNX Cascade** vẫn mang lại giá trị kinh tế sống còn ở 2 điểm: **(1)** cắt giảm chi phí biên của người dùng **Free Tier** và các tác vụ nền **Observer** về **`$0`**, và **(2)** giảm `~50–70%` số lần đánh thức DeepSeek trong AI Observer nhờ tầng sàng lọc `JevBelowThreshold`.

---

### 2.3. Tầng 3 — Hạ tầng Đám mây Cố định & Theo bậc (*Step-Fixed Infrastructure*)

#### a) Mô hình Chi phí Theo 3 Quy mô Triển khai

| Hạng mục Hạ tầng | Quy mô 1: Demo / Pilot Hiện tại (`1–5` nhóm thử nghiệm) | Quy mô 2: SME Production Ban đầu (`10–50` nhóm · `250–1.000` users) | Quy mô 3: Scale Thương mại (`200` nhóm · `3.000–5.000` users) |
| :--- | :--- | :--- | :--- |
| **Frontend SPA (React 19 / Vite 8)** | Vercel Hobby (`$0/tháng`) | Vercel Pro (`$20/tháng`) hoặc Cloudflare Pages (`$0–$5/tháng`) | Vercel Pro / Cloudflare Pages (`$20/tháng`) |
| **Backend API (.NET 10 + SignalR + ONNX)** | Render Free `512 MB` (`$0/tháng`, `ProviderMode=Cloud`, có cold-start `~65s`; tùy chọn bật riêng Observer `+42,85 MB`) | 1 Container `1–2 GB RAM / 1–2 vCPU` (`$15–$25/tháng`, bật **`ProviderMode=Cascade`**, 0 cold-start, đỉnh ONNX `395 MB`) | 2–3 Container `4 GB RAM` phía sau Load Balancer + Redis Backplane cho SignalR (`$80–$120/tháng`) |
| **Database PostgreSQL 18 + `pgvector`** | Neon Free Tier `0,5 GB` (`$0/tháng`) | Neon Launch / Managed Postgres `10–20 GB` SSD, `2–4 GB` RAM (`$19–$35/tháng`) | Managed Postgres `50–100 GB` SSD, `8 GB` RAM + Read Replica (`$120–$200/tháng`) |
| **DNS / SSL / CDN / Email** | Cloudflare Free + Resend Free `3.000` mail/tháng (`$0/tháng`) | Cloudflare Free + Resend Pro `50.000` mail/tháng (`$0–$20/tháng`) | Cloudflare Pro (`$20`) + Resend Pro (`$20`) |
| **Tổng Hạ tầng Cố định / tháng** | **`$0 / tháng`** *(+ tên miền `~$1/tháng`)* | **`~$45 – $95 / tháng`** *(mức thực tế tối ưu `~$75/tháng`)* | **`~$260 – $380 / tháng`** |

#### b) Dự toán Chi phí Lưu trữ & RAM cho Vector `pgvector` HNSW (`1536` chiều)
Đây là khoản chi phí dễ bị xem nhẹ khi hệ thống RAG tăng trưởng:
- **Kích thước vector thô (`vector(1536)` kiểu `float32`):** `1.536 × 4 bytes = 6.144 bytes` (**`6 KB / chunk`**).
- **Chi phí chỉ mục đồ thị HNSW (`vector_cosine_ops`) + văn bản gốc (`<= 1.200` ký tự UTF-8) + metadata/TOAST:** Trung bình gấp `~2,5–3,3×` dung lượng vector thô, tương đương **`15 – 20 KB / chunk`** tổng dung lượng đĩa và RAM cache khi đồ thị HNSW nóng (*hot index*).
- **Quy đổi theo quy mô thực tế:**
  - `1` workspace SME nạp `15` tài liệu đặc tả × `100` chunks = `1.500` chunks → chỉ tốn **`~25–30 MB`**.
  - `50` workspaces (~`75.000–100.000` chunks) → tổng dung lượng bảng + HNSW khoảng **`1,5 – 2,0 GB`** (vừa vặn trong gói Managed Postgres `2–4 GB RAM` ở Quy mô 2 mà vẫn giữ độ trễ tìm kiếm cosine `< 20ms`).
  - Ở Quy mô lớn (`> 500.000` chunks), chỉ cần chuyển sang nén **`halfvec(1536)`** của `pgvector` (giảm 50% RAM/ổ đĩa từ `float32` xuống `float16`) mà không đổi mô hình embedding.

---

### 2.4. Tầng 4 — Chi phí Vận hành Dài hạn (*MLOps, Data Retention & Reliability*)

Để chống phình cơ sở dữ liệu và phình chi phí theo thời gian, TeamNexus đã cài đặt sẵn **4 cơ chế dọn dẹp theo lô (*Scoped Retention Runners*)** chạy định kỳ trong backend:

| Bảng dữ liệu tăng trưởng nhanh | Runner đã cài đặt trong mã nguồn | Cửa sổ lưu giữ (`appsettings.json`) | Tác động TCO dài hạn |
| :--- | :--- | :---: | :--- |
| `ai_observer_runs` & `activity_logs` | `ObserverService.PruneActivityAsync` | **`30 ngày`** (lô `5.000` dòng) | Giữ dung lượng bảng log Observer ổn định theo đường ngang dù quét nền mỗi `30 phút`. |
| `agent_runs` | `AgentRunReaperRunner` | **`90 ngày`** (+ dọn lượt mồ côi sau `60s`) | Chặn lưu trữ vô hạn JSON `tool_call_trace` và tệp đính kèm tạm. |
| `agent_chat_messages` / turns | `AgentChatRetentionRunner` | **`90 ngày`** (lô `2.000` dòng) | Khống chế tốc độ tăng dung lượng hội thoại dài. |
| `mcp_audit_logs` | `McpAuditRetentionRunner` | **`90 ngày`** (chạy mỗi `1.440 phút`) | Đủ dữ liệu kiểm toán 1 quý cho doanh nghiệp mà không làm phình ổ đĩa PostgreSQL. |

- **Chi phí MLOps tái chưng cất định kỳ (theo quý):** Chạy lại pipeline `ml-pipeline/` trên `4.000–10.000` mẫu mới (`$0,20–$0,50` phí Jev Teacher + `< 1 giờ` GPU thuê lẻ `< $2` hoặc Colab miễn phí) → tổng chi phí bảo trì mô hình ONNX chỉ **`< $5 – $15 / quý`**.
- **Sao lưu & Giám sát:** Neon / Managed Postgres tự động Point-in-Time Recovery (PITR 7–30 ngày đã bao gồm trong gói Quy mô 2); chi phí log/monitoring (BetterStack / Grafana Cloud Free-Tier `50 GB/tháng`) giữ ở mức `$0–$15/tháng`.

---

## 3. Phân tích Điểm Hòa vốn (*Break-even Analysis*): CPU ONNX vs Dedicated GPU vs Cloud-Only

| Phương án Triển khai System-1 | Chi phí Cố định tăng thêm / tháng | Chi phí Biến đổi / `100.000` calls | Tổng chi phí tại `100k` calls/tháng | Tổng chi phí tại `1M` calls/tháng | Tổng chi phí tại `5M` calls/tháng | Đánh giá Kinh tế |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **A. Cloud-Only (Jev 1.13 100%)** | `$0` *(dùng chung container API `512 MB`)* | `$3,05` | `$3,05` | `$30,50` | `$152,50` | Tối ưu cho **Demo / Pilot `< 500k` calls/tháng**; nhưng phụ thuộc 100% vendor, P50 `621,6ms`. |
| **B. Thuê GPU Microservice riêng** *(T4 / L4)* | **`$150 – $300`** *(chưa tính HA 2 node)* | `~$0` | `$150+` | `$150+` | `$150+` | **Phản kinh tế tuyệt đối** ở quy mô SME (`< 50 triệu` calls/tháng không bao giờ hòa vốn). |
| **C. TeamNexus In-Process CPU ONNX Cascade** *(nâng container API lên `1–2 GB RAM`)* | **`+$10 – $18`** *(chênh lệch từ gói `512 MB` lên `1–2 GB` — đồng thời bỏ cold-start và nâng hiệu năng toàn API/SignalR!)* | **`$1,04 – $1,49`** *(Single-Head)*<br>`$1,57 – $2,04` *(Multi-Head)* | `~$11 – $19` | **`~$20 – $33`** *(tiết kiệm `~51%–66%` phí API khi đã có container `1–2 GB`)* | **`~$62 – $93`** *(rẻ hơn Cloud `39–59%` và rẻ hơn GPU `2–3×`)* | **Điểm cân bằng tối ưu cho Production thương mại:** Container `1–2 GB` vốn là mức tối thiểu để chạy production không cold-start (đỉnh ONNX `395 MB`); tận dụng CPU nhàn rỗi chạy ONNX giúp biến phí về `$0` ở `51,2%–66,0%` lưu lượng, đồng thời rút độ trễ P50 xuống **`23,2 ms`** (cục bộ **`13,7 ms`**). |

### Kết luận Tài chính TCO
1. **Không phóng đại `$0`:** Chi phí cố định để vận hành bản thương mại ổn định (không cold-start, Container `1–2 GB` bật ONNX Cascade, có `pgvector` HNSW và email giao dịch) là **`~$45 – $95/tháng`** (trung vị **`~$75/tháng`**), chưa kể biến phí API System-2 theo số lượng người dùng Pro.
2. **Đòn bẩy biên lợi nhuận:** Khi nền tảng đã thuê container `1–2 GB RAM` (`$15–$25/tháng`, rẻ hơn `6–10×` GPU server) cho production, phần chi phí tăng thêm để chạy 2 mô hình ONNX cục bộ là **`$0`**, vừa giảm **`33,2%–66,0%`** chi phí System-1 và **`100%`** chi phí quét nền AI Observer (`+42,85 MB` RAM, `0,107 ms` P50), vừa tạo vùng đệm an toàn (`Local Fallback`) nếu OpenRouter gặp sự cố mạng hoặc rate-limit `429`.
