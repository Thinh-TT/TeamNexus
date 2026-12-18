# Tập dữ liệu Chưng cất, Quy trình Gán nhãn/Làm sạch & Phân tích Độ lệch Phân phối

> **Tài liệu Bán kết & Chung kết #01 — HUTECH IT Got Talent 2026 (Bảng D)**
> **Giải trình trực tiếp góp ý GVHD Lê Trung Hiếu (`18/12/2026`):** *Nguồn dữ liệu huấn luyện 2 mô hình ONNX, quy trình gán nhãn và làm sạch, đánh giá trung thực hai nguồn độ lệch (Teacher Label Bias & Synthetic-to-Real Domain Shift) và cơ chế chống trôi dữ liệu khi vận hành dài hạn.*
> **Tài liệu kỹ thuật tham chiếu:** [`08-model-cascading-and-knowledge-distillation.md`](../../08-model-cascading-and-knowledge-distillation.md) · [`ml-pipeline/scripts/01_generate_distillation_dataset.py`](../../../ml-pipeline/scripts/01_generate_distillation_dataset.py) · [`ml-pipeline/scripts/01b_gold_test_review_and_eda.py`](../../../ml-pipeline/scripts/01b_gold_test_review_and_eda.py)

---

## 1. Minh bạch Nguồn Dữ liệu: 100% Dữ liệu Tổng hợp Có Kiểm soát (*Controlled Synthetic Distillation*)

Ở giai đoạn nghiên cứu đồ án và tiền thương mại hóa, TeamNexus chưa thu thập dữ liệu sản xuất thật từ khách hàng doanh nghiệp (nhằm tuân thủ tuyệt đối nguyên tắc bảo mật dữ liệu dự án). Do đó, **100% tập dữ liệu huấn luyện vòng v2** cho 2 mô hình ONNX cục bộ được tạo bằng **đường ống tổng hợp có kiểm soát** trong [`ml-pipeline/scripts/01_generate_distillation_dataset.py`](../../../ml-pipeline/scripts/01_generate_distillation_dataset.py), tách rõ 2 nhánh theo đúng bản chất bài toán học máy:

### 1.1. Nhánh 1 — Auto-Triage (`4.000` thẻ công việc song ngữ Việt/Anh)
- **Bộ sinh ngữ liệu đầu vào:** Sử dụng `deepseek-chat` (`temperature = 0,95`, `response_format = json_object`) sinh theo lô có cấu trúc trên **14 miền bối cảnh dự án phần mềm thực tế** (`PROJECT_CONTEXTS` — từ Kanban SaaS `.NET/React/PostgreSQL`, thương mại điện tử, cổng thanh toán, fintech/ngân hàng số, LMS, y tế điện tử, logistics, chat doanh nghiệp, CRM, giao đồ ăn, IoT nhà máy, đặt vé, ERP B2B tới gọi xe GPS).
- **Hướng dẫn phân tách ranh giới lớp (*Disambiguation Guidance*):** Áp dụng từ điển `DOMAIN_GUIDANCE` (7 miền) và `WORK_TYPE_GUIDANCE` (6 loại công việc) nhằm tránh trùng lặp ranh giới giữa các cặp dễ nhầm lẫn — điển hình như ép `UI/UX` tập trung thuần vào wireframe/Figma/accessibility WCAG/typography (không viết theo góc độ code React của `Frontend`), hoặc tách bạch `TechDebt` (nâng cấp SDK deprecated, xóa dead code/workaround) khỏi `Refactor`.
- **Mô phỏng độ nhiễu đời thực của bảng Kanban:** Chủ động trộn **thẻ ngắn không có mô tả** (phong cách gõ nhanh Kanban / GitHub Issue: **`772 / 4.000 = 19,3%`**) và các **ca cố tình mơ hồ / giao thoa liên miền** (`519 / 4.000 = 13,0%`, ví dụ tác vụ chạm đồng thời *Backend + Security* hoặc *Frontend + Mobile*) để rèn khả năng định tuyến `Cascade` và `ManualRequired`.

### 1.2. Nhánh 2 — Observer Risk Severity (`1.750` kịch bản trạng thái Workspace)
- **Port 1-1 từ mã nguồn C# Production:** Không dùng LLM bịa số liệu bảng; toàn bộ 1.750 kịch bản workspace (quy mô **`4–199` thẻ đang mở**, tương đương dải thiết kế `4–200` thẻ) được sinh bằng **bản port Python 1-1** từ logic tất định của `ObserverSignalDetector.cs`, `ObserverRisk.cs`, `DeadlineRiskRules.cs` và `ObserverService.BuildRiskContext`.
- **Phủ đầy đủ 6 chế độ vận hành (*Regimes*):** Khỏe mạnh/Nhẹ (`Low`), Trung bình (`Medium`), Cận biên (`Borderline Medium/High`), Cao (`High`), Nghiêm trọng (`Critical`) và Đa bảng quy mô lớn (`Large-Scale Mixed Stress`), bảo đảm khớp tuyệt đối công thức tính trọng số `AtRiskDeadline` (số ngày còn lại kẹp trong `[0, 30]`, càng nhỏ càng khẩn cấp) và cơ chế tính 15 đặc trưng bảng của `ObserverFeatureExtractor.cs`.

---

## 2. Quy mô Tập dữ liệu & Phân phối Chi tiết (Đo trực tiếp từ EDA v2)

### 2.1. Chia tách Tập dữ liệu (*Stratified Split* & Khóa ID Đối chứng v1 → v2)

| Bộ dữ liệu | Tổng mẫu | `train` | `val` *(fit Temperature)* | `gold_test` *(đối chứng)* | Ghi chú kiểm soát rò rỉ dữ liệu |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Auto-Triage (`triage_*.jsonl`)** | **`4.000`** | `3.038` (`76,0%`) | `712` (`17,8%`) | `250` (`6,2%`) | Khóa nguyên `250` ID của tập `gold_test` từ vòng v1 (`--preserve-gold-file`) để so sánh công bằng v1 vs v2; tách hoàn toàn `val` khỏi `train` để hiệu chỉnh Temperature Scaling không bị rò rỉ. |
| **Observer Risk (`observer_*.jsonl`)** | **`1.750`** | `1.200` (`68,6%`) | `300` (`17,1%`) | `250` (`14,3%`) | Phân tầng theo cặp `(severity, immediateAlert)` trên đủ 5 họ tín hiệu production. |

### 2.2. Phân phối Nhãn Chi tiết của Tập Auto-Triage (`4.000` mẫu)

- **Phân phối 7 Miền kỹ thuật (`domain`, dải `10,5% – 23,9%`):**

| Miền kỹ thuật (`domain`) | `Backend` | `Frontend` | `QA/Testing` | `UI/UX` | `DevOps` | `Database` | `Mobile` | **Tổng** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Số mẫu** | `956` | `713` | `510` | `499` | `451` | `450` | `421` | **`4.000`** |
| **Tỷ lệ (%)** | `23,9%` | `17,8%` | `12,8%` | `12,5%` | `11,3%` | `11,2%` | `10,5%` | **`100,0%`** |

- **Phân phối 6 Loại công việc (`workType`, dải `11,7% – 22,8%`):**

| Loại công việc (`workType`) | `Bug` | `Feature` | `Refactor` | `Security` | `Documentation` | `TechDebt` | **Tổng** |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Số mẫu** | `911` | `715` | `698` | `638` | `572` | `466` | **`4.000`** |
| **Tỷ lệ (%)** | `22,8%` | `17,9%` | `17,4%` | `16,0%` | `14,3%` | `11,7%` | **`100,0%`** |

- **Phân phối Nhãn phụ & Độ khó:**
  - **`needsSecurityReview` (`noul >= 0,5`):** `false = 2.074` (**`51,9%`**) · `true = 1.926` (**`48,1%`**) — cân bằng gần 50/50.
  - **`priority` (`score`):** `Low = 548` (`13,7%`) · `Medium = 2.075` (`51,9%`) · `High = 1.102` (`27,6%`) · `Urgent = 275` (`6,9%`).
  - **Độ dài & cấu trúc:** **`772 / 4.000` (`19,3%`)** thẻ hoàn toàn **không có mô tả** (`description` rỗng); `3.481` ca rõ ràng (`87,0%`) và `519` ca mơ hồ/liên miền (`13,0%`).

### 2.3. Phân phối Tín hiệu & Nhãn của Tập Observer Risk (`1.750` kịch bản)

- **Tổng số lần xuất hiện của 5 họ tín hiệu production trên `1.750` kịch bản:**
  - `Overload`: **`2.086`** · `StalledTask`: **`1.681`** · `AtRiskDeadline`: **`1.305`** · `Bottleneck`: **`1.287`** · `OverdueTask`: **`976`**.
- **Phân phối 3 đầu ra dự đoán theo Jev Teacher:**
  - **`severity`:** `Low = 242` (`13,8%`) · `Medium = 534` (`30,5%`) · `High = 720` (`41,1%`) · `Critical = 254` (`14,5%`).
  - **`immediateAlert`:** `false = 908` (`51,9%`) · `true = 842` (`48,1%`).
  - **`dominoRisk`:** `true = 1.276` (`72,9%`) · `false = 474` (`27,1%`).

---

## 3. Quy trình Gán nhãn Mềm (*Soft-Target Distillation*) & 4 Bước Làm sạch Dữ liệu

### 3.1. Gán nhãn mềm trực tiếp từ Teacher TypeSafe Jev 1.13
Thay vì chỉ lưu nhãn cứng (*hard one-hot label*), mỗi mẫu được gửi qua OpenRouter Decisions API (`POST /api/alpha/decisions`, mô hình `typesafe/jev-1.13`) với bộ câu hỏi định kiểu giống hệt runtime trong `JevDecisionService.cs`:
- **Thu thập đầy đủ phân phối xác suất mềm (`probabilities`, `score`, `noul`, `confidence`)** làm *soft targets* cho hàm mất mát hỗn hợp **KL Divergence + Cross-Entropy** (Triage) và **LightGBM Soft-Label Distillation** (Observer).
- **Tổng chi phí thực tế cho toàn bộ pipeline gán nhãn v2:** **`$0,1215`** (`4.000` mẫu Triage) + **`$0,0636`** (`1.750` mẫu Observer) = **`$0,1851` (`~$0,185`)** với **`0` lỗi HTTP/schema** nhờ cơ chế checkpoint theo từng dòng (`*_distilled.jsonl`) và exponential-backoff retry.

### 3.2. Bốn Kỹ thuật Làm sạch & Chống Lệch Kỹ thuật (Khắc phục nguyên nhân gốc vòng v1)

| Bước làm sạch / Chuẩn hóa | Vấn đề phát hiện ở vòng v1 | Biện pháp kỹ thuật áp dụng ở vòng v2 | Tác động thực nghiệm đo được |
| :--- | :--- | :--- | :--- |
| **1. Khử trùng lặp 2 tầng (Exact + Near-Dup)** | LLM sinh dữ liệu số lượng lớn dễ rơi vào lặp mẫu (*synthetic mode collapse*). | So khớp chính xác sau chuẩn hóa chữ thường/khoảng trắng (`seen_exact`) **và** lọc Jaccard near-duplicate trên tập token (`threshold >= 0,74`, quét 800 mục gần nhất + stride lịch sử cũ). | Bảo đảm 4.000 tiêu đề đa dạng trên 14 lĩnh vực, không lặp nguyên mẫu giữa `train` và `gold_test`. |
| **2. Cân bằng lớp mục tiêu theo nhãn Teacher (*Class-Balanced Oversampling*)** | Ở v1, một số lớp thiếu nặng (`UI/UX` chỉ `5,9%`, `DevOps` `8,1%`), kéo Macro-F1 tụt còn `0,410`. | Quét lại đếm nhãn **thực do Jev Teacher gán** (không tin hint lúc sinh) để sinh bù đúng các lớp thiếu, kết hợp `Class-Weighted KD`. | Đưa **`UI/UX`: `5,9% → 12,5%`**, **`DevOps`: `8,1% → 11,3%`**; `LocalOnly Domain Macro-F1` nhảy gấp đôi từ **`0,410 → 0,817`**. |
| **3. Khử Train–Serve Skew (Định dạng & Tokenizer Parity)** | Backbone `intfloat/multilingual-e5-small` cần tiền tố `"query: "` và token biên `BOS=0 / EOS=2`; sai khác giữa Python lúc train và `.NET` lúc chạy làm lệch logit. | Đồng bộ hóa `calibration.json` v2 (`inputPrefix: "query: "`, `inputSeparator: "\n"`, `addBosEosTokens: true`, `bosTokenId: 0`, `eosTokenId: 2`) và kiểm thử tự động parity trên `SentencePieceTokenizer` trong `.NET 10`. | Khớp logit giữa Python ONNX Runtime và `OnnxLocalStudentInferenceEngine` C#, đạt `0` sai lệch hợp đồng. |
| **4. Hiệu chỉnh hậu lượng tử hóa (*Post-INT8 Temperature Scaling*)** | Quantization INT8 làm thay đổi phân phối logit và gây tự tin thái quá (*overconfident*). | Giữ 4 lớp head ở FP32 khi lượng tử hóa INT8, sau đó fit `T1..T4` **trực tiếp trên mô hình ONNX INT8** qua 712 mẫu `val` độc lập (`domain: 1,2703`, `workType: 1,1926`, `priority: 0,9842`, `needsSecurityReview: 1,1141`). | Giảm Val ECE từ **`0,0551 → 0,0287`**, Gold Test ECE đạt **`0,0429`** (tốt hơn gần `3×` so với Jev Cloud `0,1185`). |

---

## 4. Phân tích Trung thực 2 Nguồn Độ lệch (*Bias & Domain Shift*)

Nhóm phát triển nhận thức rõ: bảng benchmark vòng v2 trong [`08-model-cascading-and-knowledge-distillation.md`](../../08-model-cascading-and-knowledge-distillation.md) (`Cloud = 1,000`, `Cascade = 0,980`) là **Teacher-Fidelity Benchmark** (đo mức độ Student bắt chước trung thành Teacher trên tập dữ liệu cùng phân phối). Khi triển khai ngoài thực tế, tồn tại **2 nguồn độ lệch cốt lõi** cần đo lường tường minh:

### 4.1. Nguồn độ lệch #1 — *Teacher Label Bias* (Thiên lệch Nhãn của Mô hình Thầy)
- **Bản chất:** Vì Student học trực tiếp từ phân phối xác suất mềm của Jev 1.13, mọi sai sót hệ thống của Jev 1.13 (ví dụ nhầm thẻ thiết kế giao diện có nhắc tên component sang `Frontend` thay vì `UI/UX`, hoặc đánh giá `Urgent` bảo thủ hơn quản lý dự án) sẽ được Student kế thừa nguyên vẹn. Khi lấy Jev làm đáp án chuẩn (`1,000`), ta **không nhìn thấy sai số tuyệt đối của cả Teacher lẫn Student so với chuyên gia con người**.
- **Phương pháp kiểm chứng:** Nhóm rà soát thủ công độc lập tập `gold_test` bằng công cụ [`01b_gold_test_review_and_eda.py`](../../../ml-pipeline/scripts/01b_gold_test_review_and_eda.py) (`export-csv` / `import-csv`) để tạo **Human Ground Truth** độc lập với Teacher, sau đó chấm chéo cả `Jev 1.13 Cloud`, `LocalOnly v2 INT8` và `Cascade v2` trên cùng đáp án của con người:

[TRACK_B:HUMAN_GOLD_TABLE]

### 4.2. Nguồn độ lệch #2 — *Synthetic-to-Real Domain Shift* (Độ lệch giữa Dữ liệu Tổng hợp & Dữ liệu Thực tế)
- **Bản chất:** Dữ liệu do LLM sinh thường có câu chữ gọn gàng, ít lỗi chính tả, ít từ lóng nội bộ doanh nghiệp (*"fix bug login trang admin gấp"*, *"check lại api bill bị 500 trên prod"*, mã ticket nội bộ, stack trace dán trực tiếp vào mô tả). Ngược lại, thẻ Kanban thực tế ở doanh nghiệp Việt Nam có tỷ lệ lớn tiếng Việt không dấu/pha Anh-Việt (*Vinglish*), viết tắt dự án và bối cảnh cực ngắn.
- **Đặc biệt lưu ý với lớp yếu nhất ở v2 (`Mobile F1 = 0,632`, `UI/UX F1 = 0,759`):** Đây chính là các lớp dễ bị ảnh hưởng nhất khi gặp văn phong đời thực nếu chạy `LocalOnly`, nhưng lại được **cơ chế Model Cascading** bảo vệ tự nhiên vì độ tự tin trên mẫu ngoài phân phối (*Out-of-Distribution*) sẽ tụt xuống dưới `τ = 0,85` và tự động đẩy lên Jev Cloud hoặc rớt về nhánh `OfferChoices` / `ManualRequired`.
- **Phương pháp kiểm chứng:** Nhóm xây dựng bộ **Real-World Holdout Shift (`50` mẫu thẻ thực tế ngoài phân phối tổng hợp)** mang đặc trưng viết tắt, không dấu, trộn stack trace và câu ngắn thực tế để đo trực tiếp mức suy giảm của `LocalOnly` so với khả năng bù đắp của `Cascade`:

[TRACK_B:REALWORLD_SHIFT_TABLE]

---

## 5. Cơ chế Chống Trôi Dữ liệu & Tái Chưng cất Sau Triển khai (*Post-Deployment Drift Defense*)

Thay vì xem mô hình ONNX v2 là "đóng băng vĩnh viễn", kiến trúc TeamNexus đã cài đặt sẵn **3 tuyến phòng thủ vận hành** chống trôi phân phối (*Data & Concept Drift*) theo thời gian:

1. **Tuyến phòng thủ Tức thời — *Eligibility Gate* & *Calibrated Confidence Gate*:**
   - Ngay khi một doanh nghiệp thêm nhãn đặc thù ngoài 7 Domains / 6 WorkTypes chuẩn (ví dụ `"Blockchain"`, `"ERP-SAP"`), `LocalStudentDecisionProvider.CanHandle()` tự động trả `false` → **pass-through 100%** lên Jev Cloud mà không để Student đoán bừa.
   - Với các mẫu viết tắt lạ hoặc miền mới gây *domain shift*, phân phối xác suất đã hiệu chỉnh (`ECE = 0,0429`) hạ `confidence < 0,85` → tự động **escalate lên Jev Cloud** (`Cascade`) hoặc **chuyển con người chọn** (`ManualRequired` khi `< 0,50`).
2. **Tuyến thu thập Tín hiệu Phản hồi Tự nguyện (*Opt-in Human Feedback Telemetry*):**
   - Trong `TaskTriageService.ApplyTriageAsync` (đã triển khai từ Phiên 17.5), hệ thống ghi nhận chính xác những nhãn người dùng thực sự bấm chọn/áp dụng trên thẻ (`OfferChoices` / `DirectAssign`) và giữ nguyên tùy chọn `ForceRefresh`.
   - Khi triển khai thương mại, doanh nghiệp có thể bật chế độ *Opt-in Feedback* (ẩn danh hóa PII/GUID trước khi lưu) để đo 2 chỉ số trôi trực tuyến: **(a) Tỷ lệ Escalation tăng bất thường** (tín hiệu *covariate shift*) và **(b) Tỷ lệ người dùng sửa lại nhãn AI gợi ý** (tín hiệu *concept drift*).
3. **Tuyến Tái Chưng cất Định kỳ Chi phí Cực thấp (`< $5 / đợt`):**
   - Vì toàn bộ pipeline huấn luyện được phiên bản hóa trong `ml-pipeline/` (chạy trọn gói trên 1 GPU T4 trong ~20 phút, phí gán nhãn Jev cho `4.000` mẫu chỉ `$0,185`), việc cập nhật phiên bản `triage-student-v3.onnx` định kỳ theo quý (trộn dữ liệu thật đã ẩn danh + các ca hay bị escalate) tốn **dưới `$5` chi phí compute + API mỗi đợt**.
   - Trong dài hạn (Giai đoạn Trung hạn 3–12 tháng), lộ trình mở rộng sang **Workspace-Adaptive Distillation** (fine-tune nhẹ hoặc LoRA theo từ điển riêng của khách hàng Enterprise) để đưa cả nhãn tùy biến về mức chi phí suy luận cục bộ `$0`.
