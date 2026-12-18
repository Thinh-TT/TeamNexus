# Hồ sơ Dự thi HUTECH IT Got Talent 2026 — TeamNexus (Bảng D)

> **Hội thi:** Tìm kiếm Tài năng CNTT HUTECH 2026 (Lần thứ 11) — **Bảng D: Trí tuệ nhân tạo & Công nghệ Chuỗi khối**
> **Tên đề tài:** *TeamNexus — Hệ thống điều phối công việc ứng dụng Hybrid AI, Semantic RAG và Stateless MCP Server có giải trình*
> **Sản phẩm vận hành thực tế:** `https://app.teamnexus.cloud` (API: `https://api.teamnexus.cloud` · MCP Endpoint: `POST https://api.teamnexus.cloud/mcp`)
> **Mốc thời gian trọng tâm:**
> - **Vòng Sơ loại:** Hạn nộp hồ sơ **`22/12/2026`** trên cổng `itgottalent.hutech.edu.vn`
> - **Vòng Bán kết & Chung kết:** Dự kiến **`25–31/12/2026`** (Thuyết trình `8–10 phút` + Phản biện Hội đồng BGK)

---

## 1. Cấu trúc Thư mục Hồ sơ Dự thi (`project-docs/competition/`)

### Phần I — Hồ sơ Vòng Sơ loại ([`01-preliminary/`](01-preliminary/)) · Hạn nộp `22/12/2026`

| Tệp tài liệu / Tài sản | Mục tương ứng trên cổng nộp | Mô tả nội dung |
| :--- | :---: | :--- |
| [`01-preliminary/01-thuyet-minh-bang-d.md`](01-preliminary/01-thuyet-minh-bang-d.md) | **2.2 → 2.6** | 5 mục thuyết minh sạch Rich Text (`2.881–4.499` ký tự Plain/mục), đối chiếu 5 tiêu chí Điều 10 thể lệ Bảng D và tích hợp trọn vẹn dữ liệu kiểm chứng, Fallback 2 tầng, TCO 4 tầng & thương mại hóa. |
| [`01-preliminary/03-chu-thich-5-anh.md`](01-preliminary/03-chu-thich-5-anh.md) | **2.7A** | Chú thích chuẩn cho `5/5` ảnh PNG `1920×1080` (`465–613 KB ≤ 2 MB`). |
| [`01-preliminary/assets/`](01-preliminary/assets/) | **2.7A** | 5 ảnh minh họa: `01-architecture-hybrid-ai-mcp.png`, `02-benchmark-onnx-cascading.png` (đồng bộ số đo `.NET 10`), và 3 ảnh chụp trực tiếp từ production `app.teamnexus.cloud` (`03`, `04`, `05`). |
| [`01-preliminary/02-kich-ban-video-demo-motion.md`](01-preliminary/02-kich-ban-video-demo-motion.md) | **2.7B** | Kịch bản Video Demo Motion Design `3 phút 45 giây` (`608` từ / `~670` âm tiết, 6 phân đoạn trình diễn 4 trụ cột AI, chứng cứ Human Gold/Shift, Fallback 2 tầng & thương mại hóa `129k`) + tiêu đề/mô tả dán cổng nộp + checklist chuẩn bị quay. |

### Phần II — Hồ sơ Chuyên sâu Phản biện Bán kết & Chung kết ([`02-semifinal-and-final/`](02-semifinal-and-final/)) · `25–31/12/2026`

| # | Tệp tài liệu | Trọng tâm bảo vệ trước Hội đồng BGK |
| :-: | :--- | :--- |
| **01** | [`01-dataset-and-shift-analysis.md`](02-semifinal-and-final/01-dataset-and-shift-analysis.md) | Tập dữ liệu chưng cất (`4.000` Triage + `1.750` Observer), quy trình gán nhãn mềm/làm sạch, phân tích **Teacher Label Bias & Synthetic-to-Real Domain Shift**, kết quả đánh giá Human Gold & Real-World Holdout và cơ chế chống trôi dữ liệu. |
| **02** | [`02-tco-and-infrastructure-economics.md`](02-semifinal-and-final/02-tco-and-infrastructure-economics.md) | Bài toán **TCO 4 tầng** (ONNX in-process RAM & kích thước artifacts, Cloud API System-1/System-2/RAG, hạ tầng cố định/theo bậc Render + Neon `pgvector`, MLOps/Retention) và phân tích điểm hòa vốn CPU ONNX vs GPU vs Cloud-only. |
| **03** | [`03-fallback-and-safety-architecture.md`](02-semifinal-and-final/03-fallback-and-safety-architecture.md) | Kiến trúc **Escalation & Fallback 2 tầng** (System-1 nội bộ & System-1 → System-2), hard-caps chi phí trong `appsettings.json` và **4 lớp phòng thủ an toàn** kèm chứng minh bất biến DI **`Zero Direct Write`**. |
| **04** | [`04-commercialization-and-gtm-plan.md`](02-semifinal-and-final/04-commercialization-and-gtm-plan.md) | Chân dung Beachhead ICP (SME phần mềm `10–50` nhân sự), định vị giá so với Jira Rovo / Linear / Notion AI, bảng giá 3 tầng, **Unit Economics** (biên gộp `~80–85%`), 4 Natural Upgrade Triggers và lộ trình GTM 12 tháng. |
| **05** | [`05-qa-defense-playbook.md`](02-semifinal-and-final/05-qa-defense-playbook.md) | Cẩm nang phản biện **20 câu hỏi hóc búa** chia 5 nhóm (Dữ liệu, TCO, Fallback/An toàn, Thương mại hóa, Bảo mật MCP & Kiến trúc), mỗi câu có kịch bản trả lời trực diện `30–45 giây` và liên kết bằng chứng. |
| **06** | [`06-pitch-deck-outline.md`](02-semifinal-and-final/06-pitch-deck-outline.md) | Dàn ý Slide thuyết trình **`12` Slide chính (`8–10 phút`) + `4` Backup Slides** ứng trực tiếp với các điểm phản biện chuyên sâu, kèm Speaker Notes và liên kết thẳng tới hình ảnh trong `01-preliminary/assets/`. |

---

## 2. Ma trận Truy vết 5 Góp ý của GVHD Lê Trung Hiếu (`18/12/2026`)

Bộ tài liệu Bán kết & Chung kết được tổ chức nhằm giải trình trọn vẹn, trung thực và có số đo kiểm chứng cho từng góp ý chuyên môn của **GVHD Lê Trung Hiếu**:

| # | Góp ý chuyên môn của GVHD Lê Trung Hiếu (`18/12/2026`) | Tài liệu giải trình chính | Bằng chứng & Hiện vật kỹ thuật đi kèm |
| :-: | :--- | :--- | :--- |
| **1** | **Nguồn dữ liệu huấn luyện, quy trình gán nhãn/làm sạch và rủi ro độ lệch phân phối thực tế** (*Teacher Label Bias* & *Synthetic-to-Real Domain Shift*) | [`01-dataset-and-shift-analysis.md`](02-semifinal-and-final/01-dataset-and-shift-analysis.md)<br>[`05-qa-defense-playbook.md`](02-semifinal-and-final/05-qa-defense-playbook.md) (Nhóm A) | `ml-pipeline/scripts/01_generate_distillation_dataset.py`, EDA trên `4.000` Triage + `1.750` Observer, **Human Ground Truth Audit (`25/250 = 10%` hiệu chỉnh; Cascade `0,9435–0,9456` vs Cloud `0,9610`)** & **Real-World Holdout (`n = 50`; `SH@0,85` đạt `100%` Local Domain Acc `38/38`)**, Backup Slide B1. |
| **2** | **Bài toán chi phí triển khai & vận hành dài hạn (TCO tổng thể)** — không chỉ nói ONNX `$0/call` mà cần tính đủ RAM, Cloud API System-2/RAG, CSDL `pgvector` và chi phí duy trì | [`02-tco-and-infrastructure-economics.md`](02-semifinal-and-final/02-tco-and-infrastructure-economics.md)<br>[`05-qa-defense-playbook.md`](02-semifinal-and-final/05-qa-defense-playbook.md) (Nhóm B) | **Đo RAM thực tế `.NET 10.0.15`** (`+42,85 MB` Observer LightGBM vs `+280,48 MB` / đỉnh `395,03 MB` Full ONNX, `0` memory leak), đối chiếu `Dockerfile` + `appsettings.json` (Demo `512 MB` Cloud vs Production `1–2 GB` Cascade `$15–$25/tháng`), `pgvector` HNSW & 4 Retention Runners, Backup Slide B2. |
| **3** | **Cơ chế Escalation/Fallback khi mô hình nhỏ không đủ tự tin & bảo vệ an toàn khi gọi LLM đám mây** (độ trễ, ngân sách token, chống ảo giác, chống ghi đè dữ liệu) | [`03-fallback-and-safety-architecture.md`](02-semifinal-and-final/03-fallback-and-safety-architecture.md)<br>[`05-qa-defense-playbook.md`](02-semifinal-and-final/05-qa-defense-playbook.md) (Nhóm C) | `CascadingJevDecisionProvider.cs`, `ObserverService.cs`, `TaskTriageService.cs`, `JevDecisionValidator`, `ObserverFindingValidator`, `AiChatAnswerSanitizer`, `McpPayloadSanitizer`, `AiActionService` (`Pending → Approve CAS → Undo`), Backup Slide B3. |
| **4** | **Tính thực tế của mô hình thương mại hóa, bảng giá, Unit Economics và động lực chuyển đổi Free → Paid** | [`04-commercialization-and-gtm-plan.md`](02-semifinal-and-final/04-commercialization-and-gtm-plan.md)<br>[`05-qa-defense-playbook.md`](02-semifinal-and-final/05-qa-defense-playbook.md) (Nhóm D) | So sánh Jira Rovo / Linear / Notion AI, bảng giá 3 tầng (Free / Pro `129k` / Enterprise `299k`), Unit Economics nhóm `15` ghế (biên gộp `~80–85%`), 4 Natural Upgrade Triggers (MCP là đòn bẩy #1), lộ trình GTM 12 tháng, Backup Slide B4. |
| **5** | **Đóng gói chuẩn hóa hồ sơ Vòng Sơ loại, cấu trúc thuyết trình rõ trọng tâm AI Bảng D và sẵn sàng phản biện trực diện** | [`01-preliminary/`](01-preliminary/)<br>[`06-pitch-deck-outline.md`](02-semifinal-and-final/06-pitch-deck-outline.md) | 5 mục Rich Text `2.2–2.6` sạch, `5/5` ảnh PNG `1920×1080` có ảnh production thật, kịch bản Video `3m40s`, dàn ý 12 Slide chính + 4 Backup Slides, toàn bộ `2.493/2.493` kiểm thử tự động PASS (`1.600` BE + `893` FE). |

---

## 3. Checklist Nhanh Nộp Hồ sơ Vòng Sơ loại (`itgottalent.hutech.edu.vn`)

> Hoàn tất toàn bộ danh mục bên dưới trước hạn chót **`22/12/2026`**:

- [ ] **Thông tin đội thi (Điều 3 & 6 thể lệ):** Xác nhận đủ `02–04` thành viên hợp lệ, đúng **Bảng D — Trí tuệ nhân tạo & Công nghệ Chuỗi khối** và tên đề tài chuẩn: *TeamNexus - Hệ thống điều phối công việc ứng dụng Hybrid AI, Semantic RAG và Stateless MCP Server có giải trình*.
- [ ] **Dán 5 mục Thuyết minh (`2.2` → `2.6`):** Copy từng khối giữa `<!-- SECTION:2.x -->` và `<!-- END:2.x -->` trong [`01-preliminary/01-thuyet-minh-bang-d.md`](01-preliminary/01-thuyet-minh-bang-d.md), kiểm tra hiển thị đậm/nghiêng/gạch đầu dòng sạch trên trình soạn thảo Rich Text.
- [ ] **Tải lên 5 Ảnh Minh họa (`2.7A`):** Tải lần lượt 5 file PNG trong [`01-preliminary/assets/`](01-preliminary/assets/) (`465–613 KB ≤ 2 MB`) và dán đúng 5 chú thích trong [`01-preliminary/03-chu-thich-5-anh.md`](01-preliminary/03-chu-thich-5-anh.md).
- [ ] **Quay, dựng và nộp Video Demo (`2.7B`):** Dựng theo kịch bản `3m45s` tại [`01-preliminary/02-kich-ban-video-demo-motion.md`](01-preliminary/02-kich-ban-video-demo-motion.md), tải lên YouTube (*Không công khai / Công khai*) hoặc Google Drive (*Ai có liên kết đều xem được*), dán tiêu đề + mô tả + đường link và kiểm tra mở bằng tab ẩn danh.
- [ ] **Kiểm tra hệ thống live trước khi chốt nộp:** Mở `https://app.teamnexus.cloud` xác nhận API Render hoạt động bình thường, không để lộ bất kỳ API Key hoặc chuỗi MCP Token nào trong ảnh/video.
- [ ] **Bấm Nộp hồ sơ & lưu ảnh chụp biên nhận xác nhận** trước **`22/12/2026`**.

---

## 4. Liên kết Tài liệu Kỹ thuật Gốc trong Kho lưu trữ

- Tổng quan lộ trình & số đo kiểm thử: [`03-roadmap.md`](../03-roadmap.md)
- Quyết định công nghệ & hạ tầng Cloud: [`02-tech-stack-decisions.md`](../02-tech-stack-decisions.md)
- Kiến trúc Hybrid AI (Jev System-1 + DeepSeek System-2): [`06-adjust-and-upgrade-with-jev.md`](../06-adjust-and-upgrade-with-jev.md)
- Đặc tả Knowledge Distillation & ONNX Model Cascading v2: [`08-model-cascading-and-knowledge-distillation.md`](../08-model-cascading-and-knowledge-distillation.md)
- Đặc tả Stateless MCP Server có Giải trình (`POST /mcp`): [`09-stateless-mcp-server-design.md`](../09-stateless-mcp-server-design.md)
- Nhật ký QA hệ thống & đóng gói Vòng Sơ loại: [`tasks/phase-17-system-qa-polish-and-preliminary-submission.md`](../tasks/phase-17-system-qa-polish-and-preliminary-submission.md)
