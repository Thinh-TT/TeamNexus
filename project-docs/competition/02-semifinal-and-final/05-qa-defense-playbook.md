# Cẩm nang Phản biện Hội đồng BGK (20 Câu hỏi Hóc búa & Trả lời Chuẩn 30–45 Giây)

> **Tài liệu Bán kết & Chung kết #05 — HUTECH IT Got Talent 2026 (Bảng D: AI & Blockchain)**
> **Cách dùng khi bảo vệ:** Mỗi câu hỏi được thiết kế cho khung trả lời **trực diện, có số liệu thật, trung thực về giới hạn** trong **`30 – 45 giây`** (khoảng `90–120` từ tiếng Việt), kèm liên kết tới **Backup Slide (`B1–B4`)** và mã nguồn/tài liệu gốc để bật chứng minh ngay tại chỗ.

---

## Nhóm A — Dữ liệu Chưng cất, Gán nhãn & Độ lệch Thực tế (*4 câu*)

### Câu A1: Dữ liệu huấn luyện 2 mô hình ONNX của các bạn lấy từ đâu? Có phải hoàn toàn là dữ liệu giả (synthetic) không?
- **Ý đồ kiểm tra của BGK:** Kiểm tra tính trung thực khoa học — xem đội thi có "lập lờ" về nguồn dữ liệu và biết cách kiểm soát chất lượng dữ liệu tổng hợp hay không.
- **Trả lời chuẩn (30–45 giây):**
  > “Thưa Hội đồng, nhóm xin minh bạch 100%: ở giai đoạn tiền thương mại hóa chưa có dữ liệu khách hàng thật, toàn bộ tập chưng cất vòng v2 là **dữ liệu tổng hợp có kiểm soát** nhưng được thiết kế theo hai hướng hoàn toàn khác nhau. Với **Auto-Triage (`4.000` mẫu Việt/Anh)**, chúng em dùng DeepSeek sinh trên **14 miền dự án thực tế**, lọc trùng lặp 2 tầng (exact + Jaccard `>= 0,74`), trộn chủ động `19,3%` thẻ cụt không mô tả và `13%` ca mơ hồ, rồi lấy phân phối xác suất mềm trực tiếp từ Teacher **Jev 1.13** (chỉ tốn `$0,1215`). Riêng **Observer (`1.750` kịch bản)** không dùng LLM bịa số mà **port 1-1 thuật toán C# production** (`ObserverSignalDetector`) trên workspace `4–200` thẻ nên phân phối 15 đặc trưng khớp tuyệt đối runtime.”
- **Bằng chứng & Slide phụ lục:** [`01-dataset-and-shift-analysis.md`](01-dataset-and-shift-analysis.md) (§1–§3) · `ml-pipeline/scripts/01_generate_distillation_dataset.py` · **Backup Slide B1**.

### Câu A2: Con số `0,982` Domain Macro-F1 và `0,990` Observer F1 là đo theo Jev Teacher — nhỡ bản thân Jev cũng gán nhãn sai thì sao?
- **Ý đồ kiểm tra của BGK:** Thử thách nhận thức về **Teacher Label Bias** (đo độ trung thành với Teacher ≠ độ chính xác tuyệt đối với con người).
- **Trả lời chuẩn (30–45 giây):**
  > “Câu hỏi rất trúng trọng tâm ạ. Chúng em đã tách rạch ròi **Teacher-Fidelity Benchmark** khỏi **Human Ground Truth Benchmark**. Nhóm đã rà soát thủ công độc lập toàn bộ `250` mẫu Gold Test và phát hiện hiệu chỉnh **`25 / 250 = 10,0%`** nhãn của Jev Teacher (`18,1%` ở nhóm conf `< 0,85` và `6,7%` ở nhóm `>= 0,85`, chủ yếu là `14` ca `needsSecurityReview` và `8` ca ranh giới `UI/UX–Frontend–Mobile`). Khi chấm chéo trên đáp án con người, Jev Cloud đạt **`0,9610`** Domain F1, còn **Cascade `.NET 10` (`τ = 0,85`) đạt `0,9435–0,9456` Domain F1 (`98,2%–98,4%` trần Cloud)** và **`0,9736` WorkType F1 (`98,7%` trần Cloud)**, với **ECE cục bộ `0,0373` tốt hơn `2,3×` so với Cloud (`0,0865`)** — xin mời Hội đồng xem **Backup Slide B1**.”
- **Bằng chứng & Slide phụ lục:** [`01-dataset-and-shift-analysis.md`](01-dataset-and-shift-analysis.md) (§4.1 — bảng Human Ground Truth) · **Backup Slide B1**.

### Câu A3: Thẻ Kanban thực tế ở doanh nghiệp Việt Nam viết tắt, không dấu, dán stack trace — mô hình ONNX có bị sập độ chính xác do Domain Shift không?
- **Ý đồ kiểm tra của BGK:** Đánh giá khả năng chịu **Synthetic-to-Real Domain Shift** ngoài phòng thí nghiệm.
- **Trả lời chuẩn (30–45 giây):**
  > “Nhóm đã kiểm chứng trung thực trên bộ **50 mẫu Real-World Holdout Shift** (`48%` không dấu, `64%` tiền tố commit, `36%` cụt không mô tả, `22%` stacktrace, `24%` mơ hồ): ở chế độ `LocalOnly`, đúng là độ chính xác giảm rõ ở `Priority` (`0,716 → 0,520`), `Security` (`0,894 → 0,774`) và `ECE` tăng (`0,037 → 0,084`). Nhưng đó chính là lý do dùng **Temperature-Scaled Cascade (`τ = 0,85`)**: **`Single-Head τ = 0,85` chốt cục bộ `38/50` ca với độ chính xác miền `100%` (`38/38`)** và tự đẩy chính xác **`5/5` lỗi miền** lên Cloud; **`Multi-Head τ = 0,85` đạt `100%` Domain (`25/25`) + `92,0%` WorkType** và chặn **`6/8` lỗi WorkType** — mời Hội đồng xem **Backup Slide B1**.”
- **Bằng chứng & Slide phụ lục:** [`01-dataset-and-shift-analysis.md`](01-dataset-and-shift-analysis.md) (§4.2 — bảng Real-World Holdout Shift) · **Backup Slide B1**.

### Câu A4: Nếu một doanh nghiệp tạo nhãn đặc thù riêng (ví dụ `"ERP-SAP"` hay `"Blockchain"`) thì mô hình ONNX v2 xử lý thế nào?
- **Ý đồ kiểm tra của BGK:** Kiểm tra giới hạn *Closed-set* của mô hình phân loại nhỏ và cách xử lý khi yêu cầu vượt biên năng lực.
- **Trả lời chuẩn (30–45 giây):**
  > “Hệ thống không bao giờ ép Student ONNX đoán ngoài tập nhãn đã học. Trước mỗi lượt suy luận cục bộ, cổng **`Eligibility Gate`** trong `LocalStudentDecisionProvider.CanHandle()` đối chiếu toàn bộ khóa nhãn trong `workspace_taxonomies` với từ điển 7 Domains × 6 WorkTypes của `calibration.json`. Chỉ cần có 1 nhãn lạ như `"ERP-SAP"` hay `"Blockchain"`, cổng trả về `false` và **pass-through 100% lên Jev 1.13 Cloud** — vì Jev nhận tiêu chí chọn động theo từng request. Về trung hạn, chi phí tái chưng cất 1 vòng chỉ `< $5`, cho phép nhóm mở rộng sang **Workspace-Adaptive Distillation** cho khách hàng Enterprise.”
- **Bằng chứng & Slide phụ lục:** [`01-dataset-and-shift-analysis.md`](01-dataset-and-shift-analysis.md) (§5) · `LocalStudentDecisionProvider.cs` (`CanHandle`) · **Backup Slide B1**.

---

## Nhóm B — Chi phí ONNX, RAM Hạ tầng & Bài toán TCO (*4 câu*)

### Câu B1: Các bạn nói ONNX cục bộ tốn `$0`, vậy còn tiền thuê máy chủ chạy mô hình, CSDL `pgvector` và API DeepSeek thì sao?
- **Ý đồ kiểm tra của BGK:** Kiểm tra tư duy kinh tế hệ thống (TCO) xem sinh viên có ngây thơ nghĩ "ONNX `$0` = vận hành `$0`" hay không.
- **Trả lời chuẩn (30–45 giây):**
  > “Nhóm hoàn toàn không nói tổng vận hành bằng `$0`, mà tách minh bạch **TCO thành 4 tầng**. Tầng 1 (ONNX cục bộ) có **biến phí `$0/call`**, đổi lại bằng dung lượng RAM trong container CPU sẵn có. Tầng 2 là **biến phí Cloud AI** — trong đó `deepseek-chat` (System-2) mới chiếm `~70–80%` hóa đơn API của khách hàng Pro, còn Embeddings chỉ `~$0,02/1M tokens`. Tầng 3 là **hạ tầng cố định theo bậc**: bản Demo hiện chạy Free-tier `$0/tháng`, còn bản Production cho `10–50` nhóm SME (Container `2 GB RAM` không cold-start + Neon Postgres `pgvector` + Email) tốn **`~$45–$95/tháng`** (trung vị `~$75`). Nhờ ONNX chạy chung container API, chúng em tiết kiệm hoàn toàn máy chủ GPU `$150+/tháng`.”
- **Bằng chứng & Slide phụ lục:** [`02-tco-and-infrastructure-economics.md`](02-tco-and-infrastructure-economics.md) (§1–§2) · **Backup Slide B2**.

### Câu B2: Mô hình `triage-student.onnx` nặng hơn `118 MB` cộng tokenizer `17 MB` — chạy trực tiếp trên Render Free `512 MB RAM` có bị OOM không?
- **Ý đồ kiểm tra của BGK:** Phản biện sâu vào thực tế triển khai (`Dockerfile` + `appsettings.json` + Working Set RAM thật).
- **Trả lời chuẩn (30–45 giây):**
  > “Nhận xét của Hội đồng rất chính xác — và nhóm đã đo trực tiếp trên **`.NET 10.0.15`** thay vì đoán bằng kích thước file: từ nền `27,59 MB`, nạp **Observer LightGBM** chỉ tăng **`+42,85 MB`** Working Set (chạy dư dả trên `512 MB` nếu bật riêng `EnableLocalObserver=true`), nhưng nạp thêm **Triage INT8 + tokenizer `17,1 MB`** đẩy Working Set tăng **`+280,48 MB`**, đạt **đỉnh `395,03 MB`** (ổn định `319,36 MB` sau `+550` lượt, không rò rỉ bộ nhớ). Cộng thêm ASP.NET Core/EF Core sẽ sát trần `512 MB`, nên bản Demo Render Free cố ý chạy **`ProviderMode = "Cloud"`**, còn bản Production SME chạy gọn trên container **`1–2 GB RAM` (`$15–$25/tháng`, rẻ hơn `6–10×` máy chủ GPU)**.”
- **Bằng chứng & Slide phụ lục:** [`02-tco-and-infrastructure-economics.md`](02-tco-and-infrastructure-economics.md) (§2.1) · `Dockerfile` · `appsettings.json` · **Backup Slide B2**.

### Câu B3: Chi phí Jev Cloud chỉ `$3,05` cho `100.000` lượt — vậy ở quy mô nhỏ, làm ONNX Model Cascading có bị "dư thừa kỹ thuật" không?
- **Ý đồ kiểm tra của BGK:** Thách thức bài toán điểm hòa vốn (*Break-even*) giữa công sức R&D ONNX và chi phí gọi API trực tiếp.
- **Trả lời chuẩn (30–45 giây):**
  > “Nếu chỉ nhìn riêng `$3,05/100k calls` ở quy mô `100` người dùng thì Cloud-only đúng là rất rẻ — đó là lý do chúng em đặt `ProviderMode=Cloud` cho bản Demo Render Free. Nhưng Model Cascading giải quyết đồng thời **3 bài toán sống còn khi thương mại hóa**: thứ nhất, rút độ trễ P50 trên `.NET 10` từ **`621,6 ms` xuống `23,2 ms`** (nhánh cục bộ chỉ **`13,7 ms`**, Observer chỉ **`0,107 ms`**) cho UX tức thời; thứ hai, loại bỏ **Vendor Lock-in** nhờ `cascade-local-fallback` khi OpenRouter lỗi; và thứ ba, nuôi **gói Free sinh viên và AI Observer chạy nền ở chi phí `$0`** trên chính container `1–2 GB` mà bản Production đằng nào cũng thuê để bỏ cold-start.”
- **Bằng chứng & Slide phụ lục:** [`02-tco-and-infrastructure-economics.md`](02-tco-and-infrastructure-economics.md) (§3 — Break-even Analysis) · **Backup Slide B2**.

### Câu B4: Kho tri thức RAG `pgvector` và các bảng audit/chat phình to theo thời gian sẽ đội chi phí CSDL thế nào?
- **Ý đồ kiểm tra của BGK:** Kiểm tra năng lực vận hành dài hạn (*Storage & Retention Engineering*).
- **Trả lời chuẩn (30–45 giây):**
  > “Nhóm đã tính toán cụ thể dung lượng vector và cài đặt sẵn cơ chế dọn dữ liệu. Một vector `1536` chiều kiểu `float32` nặng `6 KB`, cộng chỉ mục đồ thị HNSW và văn bản gốc (`<= 1.200` ký tự) khoảng **`15–20 KB/chunk`**; nghĩa là **`100.000` chunks** (tương đương `~50` doanh nghiệp SME) chỉ tốn **`1,5–2 GB`** — vừa vặn trong gói Managed Postgres `2–4 GB RAM`, và khi scale lớn có thể nén 50% sang `halfvec` của `pgvector`. Song song đó, backend đã cài sẵn **4 Scoped Retention Runners** tự động dọn `observer_runs` sau **30 ngày**, `agent_runs`, `agent_chat_messages` và `mcp_audit_logs` sau **90 ngày** để chi phí lưu trữ không phình tuyến tính.”
- **Bằng chứng & Slide phụ lục:** [`02-tco-and-infrastructure-economics.md`](02-tco-and-infrastructure-economics.md) (§2.3b & §2.4) · `appsettings.json` · **Backup Slide B2**.

---

## Nhóm C — Fallback LLM, Chống Ảo giác & Lớp Giải trình (*4 câu*)

### Câu C1: Khi mô hình ONNX không chắc chắn, hệ thống fallback lên LLM đám mây thế nào? Có gây chậm giao diện hay tốn token mất kiểm soát không?
- **Ý đồ kiểm tra của BGK:** Kiểm tra luồng Escalation/Fallback thực tế và kiểm soát độ trễ/ngân sách.
- **Trả lời chuẩn (30–45 giây):**
  > “TeamNexus tách rạch ròi **2 tầng leo thang** chứ không đẩy bừa lên LLM. Ở **Tầng 1 (Nội bộ System-1)**, nếu ONNX có độ tự tin `< 0,85`, hệ thống chỉ chuyển tiếp lên **Jev 1.13 Cloud** (non-generative, timeout `20s`, `$3,05/100k`), tuyệt đối **không gọi DeepSeek LLM** cho Auto-Triage kể cả khi `< 0,50` — lúc đó trả `ManualRequired` để người dùng chọn ngay, bảo vệ UX và ngân sách. Ở **Tầng 2 (AI Observer)**, LightGBM ONNX lọc bỏ các ca `Low` (`JevBelowThreshold`, 0 token LLM), chỉ đánh thức **DeepSeek** khi `Severity >= Medium` với trần cứng `12.000` ký tự / `1.500` output tokens / timeout `60s`.”
- **Bằng chứng & Slide phụ lục:** [`03-fallback-and-safety-architecture.md`](03-fallback-and-safety-architecture.md) (§1–§3) · `CascadingJevDecisionProvider.cs` · `ObserverService.cs` · **Backup Slide B3**.

### Câu C2: Nếu cả Jev Cloud hoặc DeepSeek bị sập / timeout (502/429) cùng lúc thì ứng dụng có bị crash hay mất cảnh báo không?
- **Ý đồ kiểm tra của BGK:** Kiểm tra tính chịu lỗi (*Resilience & Graceful Degradation*) trong môi trường thực tế.
- **Trả lời chuẩn (30–45 giây):**
  > “Không bao giờ crash thành HTTP 500 và không mất cảnh báo ạ. Ở **Auto-Triage (`Cascade`)**, khi OpenRouter lỗi hoặc timeout, `CascadingJevDecisionProvider` tự động **fallback ngược** về kết quả ONNX đã suy luận trước đó (`cascade-local-fallback`) và hiển thị rõ badge `Local Fallback` trên UI. Ở **AI Observer**, chúng em cô lập bước giải thích DeepSeek thành một **miền lỗi riêng**: nếu DeepSeek timeout hay trả JSON hỏng, `ObserverService` bắt lỗi, ghi nhận `detailError` và lập tức kích hoạt **`BuildDetectorFindings`** từ bộ dò tất định C# — quản lý vẫn nhận đủ cảnh báo có bằng chứng thật.”
- **Bằng chứng & Slide phụ lục:** [`03-fallback-and-safety-architecture.md`](03-fallback-and-safety-architecture.md) (§2.2 & §3.1) · `ObserverService.cs` · **Backup Slide B3**.

### Câu C3: Khi đã escalate lên DeepSeek LLM (hoặc AI IDE bên ngoài gửi đề xuất qua MCP), làm sao các bạn đảm bảo AI không bịa mã thẻ (hallucination) hoặc ghi hỏng dữ liệu?
- **Ý đồ kiểm tra của BGK:** Xác minh cơ chế an toàn có thực sự được cưỡng chế bằng kiến trúc hay chỉ viết vài dòng "cấm ảo giác" trong system prompt.
- **Trả lời chuẩn (30–45 giây):**
  > “Chúng em **không bao giờ tin vào prompt**, mà cưỡng chế bằng **4 lớp kiểm duyệt tất định trong C#**. Với Observer, `ObserverFindingValidator` **lấy giao (intersect)** mọi `TaskId`/`UserId` LLM trả về với tập bằng chứng thật từ bộ dò C# — ID bịa ra biến mất 100%. Với Chat và MCP, `AiChatAnswerSanitizer`, `McpPayloadSanitizer` và `redactIdentifiers.ts` lọc sạch UUID, email, token ở cả hai đầu. Quan trọng nhất là bất biến DI **`Zero Direct Write`**: không một AI provider nào được inject `DbContext` hay `ITaskService`; mọi lệnh ghi bắt buộc đi qua `AiActionService` tạo dòng `Pending`, duyệt bằng **CAS chống duyệt trùng**, và lưu `before_snapshot` để **Hoàn tác 100%**.”
- **Bằng chứng & Slide phụ lục:** [`03-fallback-and-safety-architecture.md`](03-fallback-and-safety-architecture.md) (§4) · `ObserverFindingValidator.cs` · `AiActionService.cs` · **Backup Slide B3**.

### Câu C4: Nếu người dùng yêu cầu ReAct Agent chạy liên tục hoặc Agent rơi vào vòng lặp gọi tool vô hạn thì chi phí DeepSeek có bị đốt cháy không?
- **Ý đồ kiểm tra của BGK:** Kiểm tra guardrails chống vòng lặp vô hạn (*Runaway Agent Cost*).
- **Trả lời chuẩn (30–45 giây):**
  > “Mọi lượt chạy ReAct trong `AgentRunOrchestrator` đều bị khóa cứng bởi **4 chốt chặn độc lập** trong `appsettings.json`: tối đa **`15` lần gọi tool**, **`20` lượt gọi LLM**, **`300` giây** thời gian thực thi và **`50.000` tokens** mỗi lượt chạy; vượt bất kỳ ngưỡng nào vòng lặp tự ngắt ngay. Ngoài ra, mỗi thẻ chỉ chạy tối đa 1 lượt nhờ **`pg_try_advisory_lock`** trên PostgreSQL, `AgentRunReaperRunner` tự dọn lượt mồ côi nếu container khởi động lại, và khi gọi từ MCP còn bị chặn thêm quota **`10` lượt kích hoạt / giờ** và bắt buộc quyền `Manager+`.”
- **Bằng chứng & Slide phụ lục:** [`03-fallback-and-safety-architecture.md`](03-fallback-and-safety-architecture.md) (§3.3) · `appsettings.json` (`Agent` & `Mcp`) · `AgentRunOrchestrator.cs`.

---

## Nhóm D — Thương mại hóa, Đối thủ & Khả năng Mở rộng (*4 câu*)

### Câu D1: Tại sao doanh nghiệp lại bỏ Jira (có Atlassian Rovo), Linear hay Notion AI để dùng TeamNexus?
- **Ý đồ kiểm tra của BGK:** Kiểm tra năng lực định vị cạnh tranh (*Differentiation & Moat*) trước các gã khổng lồ SaaS.
- **Trả lời chuẩn (30–45 giây):**
  > “Nhóm không đánh trực diện vào tập đoàn ngàn người đang dùng Jira Enterprise, mà đánh trúng phân khúc **SME phần mềm và công ty outsourcing `10–50` nhân sự tại Việt Nam & ĐNÁ** — nơi bị kẹp giữa giá và bảo mật. Thứ nhất, Jira Rovo hay Linear + Notion AI tốn `$15–$20/ghế/tháng`, còn **TeamNexus Pro chỉ `129.000 VNĐ (~$5)/ghế/tháng`** (rẻ hơn `~3×`) nhờ tối ưu chi phí AI bằng ONNX Cascade. Thứ hai, chúng em tối ưu **tiếng Việt bản địa** từ UI tới mô hình AI. Thứ ba, TeamNexus tích hợp sẵn **Stateless MCP 1-click cho Cursor/VS Code/Antigravity** đi kèm **Lớp Giải trình `Zero Direct Write` & `Undo 100%`** — điều các công cụ ngoại chưa cung cấp đồng bộ ở tầm giá SME.”
- **Bằng chứng & Slide phụ lục:** [`04-commercialization-and-gtm-plan.md`](04-commercialization-and-gtm-plan.md) (§1–§2) · **Backup Slide B4**.

### Câu D2: Nếu gói Free đã miễn phí Kanban và Auto-Triage ONNX thì lý do gì người dùng chịu móc hầu bao nâng cấp lên gói Pro?
- **Ý đồ kiểm tra của BGK:** Đánh giá tính thực tế của phễu chuyển đổi (*Free-to-Paid Conversion Mechanics*).
- **Trả lời chuẩn (30–45 giây):**
  > “Nhóm thiết kế **4 điểm kích hoạt nâng cấp tự nhiên** phát sinh đúng lúc đội dev chuyển từ thử nghiệm sang chạy dự án thật. Đòn bẩy số 1 là **Stateless MCP**: gói Free cho phép dev thử cảm giác đọc thẻ `TN-123` từ Cursor/VS Code (`read` scope) để đạt *Aha! Moment* trong 5 phút, nhưng muốn AI IDE **đề xuất tách việc, chuyển cột (`propose`) hay chạy ReAct Agent (`execute_agent`)** thì nâng lên Pro. Ba điểm kích hoạt còn lại là **vượt trần `5` người / `3` bảng**, **mở rộng kho tri thức RAG `pgvector` từ `2` lên `50` tài liệu kèm đủ `4` AI Personas + GitHub Automation**, và **xuất báo cáo PDF/Excel + BYOK/Self-Hosted**.”
- **Bằng chứng & Slide phụ lục:** [`04-commercialization-and-gtm-plan.md`](04-commercialization-and-gtm-plan.md) (§5) · **Backup Slide B4**.

### Câu D3: Bán gói Pro `129.000 VNĐ (~$5)/ghế/tháng` mà mở cả DeepSeek Chat, ReAct Agent và RAG thì có bị lỗ vì người dùng xài quá tay không?
- **Ý đồ kiểm tra của BGK:** Kiểm tra tính chặt chẽ của **Unit Economics** và quản trị rủi ro biên lợi nhuận.
- **Trả lời chuẩn (30–45 giây):**
  > “Chúng em đã tính chi tiết **Unit Economics** cho 1 đội SME `15` ghế Pro: doanh thu **`$75/tháng`**, trong khi tổng giá vốn chỉ **`$11,25 – $16,75`** (gồm `$5,50–$9,50` API AI có quota cứng: `500` lượt chat/ghế + `100` lượt ReAct/workspace, `$3,50–$5,00` hạ tầng chia sẻ và `3%` phí thanh toán). **Biên lợi nhuận gộp đạt `~78%–85%`**, chỉ cần **`2` đội Pro là hòa vốn 100% hạ tầng cố định `~$75/tháng`**. Nhờ mọi luồng System-2 đều có hạn mức theo gói và System-1/Observer chạy ONNX `$0`, rủi ro người dùng 'đốt' quá doanh thu được chặn từ tầng kiến trúc.”
- **Bằng chứng & Slide phụ lục:** [`04-commercialization-and-gtm-plan.md`](04-commercialization-and-gtm-plan.md) (§3–§4) · **Backup Slide B4**.

### Câu D4: Sản phẩm hiện đã có khách hàng trả tiền hay mới ở mức thử nghiệm? Lộ trình 6 tháng đầu sau cuộc thi là gì?
- **Ý đồ kiểm tra của BGK:** Kiểm tra tính trung thực về độ chín thị trường (*Traction Honesty*) và tính khả thi của GTM.
- **Trả lời chuẩn (30–45 giây):**
  > “Nhóm xin báo cáo trung thực: TeamNexus hiện **đã triển khai chạy thật trên Cloud (`app.teamnexus.cloud`)** với `2.493` bài kiểm thử tự động PASS `100%`, nhưng **chưa thu tiền thương mại**. Lộ trình 6 tháng tới gồm 2 chặng rõ ràng: **Tháng 1–3** hoàn thiện ứng dụng Flutter (Giai đoạn 18) và triển khai **Pilot miễn phí cho `10–15` đội dev SME đối tác & phòng lab** để thu thập dữ liệu thật tái chưng cất ONNX v3; **Tháng 4–6** tích hợp cổng thanh toán VN/quốc tế, mở gói dùng thử Pro 14 ngày đánh thẳng vào cộng đồng dev dùng Cursor/VS Code với mục tiêu chuyển đổi **`5%–8%`** để hòa vốn hạ tầng ngay trong nửa năm đầu.”
- **Bằng chứng & Slide phụ lục:** [`04-commercialization-and-gtm-plan.md`](04-commercialization-and-gtm-plan.md) (§6) · **Backup Slide B4**.

---

## Nhóm E — Bảo mật Stateless MCP, Kiến trúc .NET/pgvector & Hướng Flutter (*4 câu*)

### Câu E1: Mở cổng `POST /mcp` cho AI IDE bên ngoài kết nối thẳng vào backend — làm sao chống lộ token, Prompt Injection hay truy cập chéo Workspace (IDOR)?
- **Ý đồ kiểm tra của BGK:** Kiểm tra độ sâu an toàn thông tin cho tính năng "đinh" Stateless MCP Server.
- **Trả lời chuẩn (30–45 giây):**
  > “Cổng `POST /mcp` được bảo vệ bằng **6 lớp phòng thủ độc lập**. Thứ nhất, **tách hoàn toàn khỏi Cookie/CSRF** — chỉ nhận Bearer Token `tnx_mcp_...`, chỉ lưu hash **`SHA-256`** và so sánh bằng `FixedTimeEquals`. Thứ hai, **kiểm tra quyền thực tế theo từng request (*Live RBAC*)**: nhân sự rời nhóm thì token lập tức vô hiệu. Thứ ba, mọi truy vấn `TN-123` đều ép `WHERE workspace_id = @tokenWorkspaceId`, chặn tuyệt đối IDOR. Thứ tư, chặn DoS bằng giới hạn body **`128 KB` (`413`)** và **`RateLimiter` `60` rpm/token (`429`)**. Cuối cùng, kể cả AI IDE bị Prompt Injection cũng chỉ tạo được tối đa `25` đề xuất `Pending` — không có tool xóa dữ liệu hay tự `Approve`.”
- **Bằng chứng & Slide phụ lục:** [`09-stateless-mcp-server-design.md`](../../09-stateless-mcp-server-design.md) (§3.3) · `McpProtocolEndpoints.cs` · `McpPayloadSanitizer.cs`.

### Câu E2: Tại sao các bạn chọn Stateless Streamable HTTP (`Stateless = true`) cho MCP Server thay vì `stdio` hay SSE truyền thống?
- **Ý đồ kiểm tra của BGK:** Đánh giá lý do lựa chọn kiến trúc Cloud-Native so với cách làm demo cục bộ đơn giản.
- **Trả lời chuẩn (30–45 giây):**
  > “MCP `stdio` buộc lập trình viên phải cài binary/Node trên máy cá nhân và giữ kết nối cục bộ, còn SSE có trạng thái (`Mcp-Session-Id`) sẽ mất phiên ngay khi Render container ngủ (*cold-start*) hoặc khi mở rộng nhiều instance sau Cloudflare proxy. Dùng **`ModelContextProtocol.AspNetCore` với `Stateless = true`** biến mỗi lệnh JSON-RPC thành một request HTTP độc lập khớp hoàn hảo với `HttpContext.RequestServices` và vòng đời Scoped của `TeamNexusDbContext` trong `.NET 10` — không tốn RAM giữ phiên, chịu cold-start, scale ngang không cần sticky session và người dùng chỉ cần dán 5 dòng JSON URL là kết nối ngay.”
- **Bằng chứng & Slide phụ lục:** [`09-stateless-mcp-server-design.md`](../../09-stateless-mcp-server-design.md) (§1.3 ADR-MCP-01 & §2.4) · `AiModule.cs`.

### Câu E3: Tại sao lại chọn Modular Monolith (.NET 10 + PostgreSQL `pgvector`) thay vì tách Microservices (Python FastAPI cho AI + Vector DB riêng như Pinecone/Qdrant)?
- **Ý đồ kiểm tra của BGK:** Kiểm tra tư duy kiến trúc hệ thống thực dụng (tránh *over-engineering*).
- **Trả lời chuẩn (30–45 giây):**
  > “Nhóm cố ý chọn **Modular Monolith 4 modules (`Auth`, `Board`, `Ai`, `Reporting`)** với chiều phụ thuộc một chiều `Ai → Board` để tối ưu đồng thời TCO và tính nhất quán dữ liệu. Đặt `pgvector` HNSW ngay trong PostgreSQL 18 giúp **lọc quyền truy cập `workspace_id`, giao dịch ACID khi `Approve`/`Undo` tài liệu RAG và tìm kiếm vector diễn ra trong cùng 1 CSDL** — không phải trả thêm phí Pinecone/Qdrant và không bị lệch đồng bộ giữa 2 DB. Chạy ONNX in-process trong `.NET 10` cũng loại bỏ hoàn toàn độ trễ HTTP nội bộ sang một container Python FastAPI riêng, giúp tiết kiệm nguyên một máy chủ backend.”
- **Bằng chứng & Slide phụ lục:** [`02-tech-stack-decisions.md`](../../02-tech-stack-decisions.md) (§1 & §2.11) · `AGENTS.md`.

### Câu E4: Các bạn nhắc tới Giai đoạn 18 làm ứng dụng di động Flutter — liệu việc bổ sung Mobile sau này có phải đập đi viết lại Backend không?
- **Ý đồ kiểm tra của BGK:** Kiểm tra khả năng mở rộng đa nền tảng và tính sẵn sàng của API hiện tại.
- **Trả lời chuẩn (30–45 giây):**
  > “Hoàn toàn không cần viết lại Backend ạ. Ngay từ các giai đoạn đầu, TeamNexus đã áp dụng kỷ luật **Append-Only DTO** — không đổi tên, không xóa trường công khai trên REST API — và chuẩn hóa đầy đủ đặc tả OpenAPI (`/scalar`) cùng kênh thời gian thực **SignalR `BoardHub`**. Ứng dụng Flutter ở Giai đoạn 18 chỉ cần dùng `flutter_secure_storage` lưu token và `signalr_netcore` nối thẳng vào các endpoint hiện hữu. Trọng tâm của bản Mobile không phải sao chép toàn bộ màn hình nặng của Web, mà tập trung vào **tác vụ 1 chạm cho Quản lý**: nhận push từ AI Observer và bấm **`Phê duyệt` / `Hoàn tác`** đề xuất AI ngay trên điện thoại.”
- **Bằng chứng & Slide phụ lục:** [`02-tech-stack-decisions.md`](../../02-tech-stack-decisions.md) (§2.7) · [`03-roadmap.md`](../../03-roadmap.md) (Giai đoạn 18) · [`01-thuyet-minh-bang-d.md`](../01-preliminary/01-thuyet-minh-bang-d.md) (Mục 2.6).
