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
| **4. Hiệu chỉnh hậu lượng tử hóa (*Post-INT8 Temperature Scaling*)** | Quantization INT8 làm thay đổi phân phối logit và gây tự tin thái quá (*overconfident*). | Giữ 4 lớp head ở FP32 khi lượng tử hóa INT8, sau đó fit `T1..T4` **trực tiếp trên mô hình ONNX INT8** qua 712 mẫu `val` độc lập (`domain: 1,2703`, `workType: 1,1926`, `priority: 0,9842`, `needsSecurityReview: 1,1141`). | Giảm Val ECE từ **`0,0551 → 0,0287`**; trên `.NET 10` thực tế, Gold Test ECE đạt **`0,0253`** (Teacher-Fidelity) và **`0,0373`** (Human Ground Truth — hiệu chỉnh tốt hơn **`2,3×`** so với Jev Cloud `0,0865`). |

---

## 4. Phân tích Trung thực 2 Nguồn Độ lệch (*Bias & Domain Shift*)

Nhóm phát triển nhận thức rõ: bảng benchmark vòng v2 trong [`08-model-cascading-and-knowledge-distillation.md`](../../08-model-cascading-and-knowledge-distillation.md) (`Cloud = 1,000`, `Cascade = 0,9822` trên `.NET 10`) là **Teacher-Fidelity Benchmark** (đo mức độ Student bắt chước trung thành Teacher trên tập dữ liệu cùng phân phối). Khi triển khai ngoài thực tế, tồn tại **2 nguồn độ lệch cốt lõi** cần đo lường tường minh bằng thực nghiệm trực tiếp trong tiến trình `.NET 10.0.15` (`OnnxLocalStudentInferenceEngine`):

### 4.1. Nguồn độ lệch #1 — *Teacher Label Bias* (Thiên lệch Nhãn của Mô hình Thầy)
- **Bản chất:** Vì Student học trực tiếp từ phân phối xác suất mềm của Jev 1.13, mọi sai sót hệ thống của Jev 1.13 (ví dụ bỏ sót cờ rà soát bảo mật, nhầm thẻ bug CSS thành `UI/UX` hay gán tác vụ Mobile vào `Database`/`Frontend`) sẽ được Student kế thừa. Khi lấy Jev làm đáp án chuẩn (`1,000`), ta **không nhìn thấy sai số tuyệt đối của cả Teacher lẫn Student so với chuyên gia con người**.
- **Phương pháp & Kết quả rà soát Human Ground Truth (`n = 250`, đã duyệt và nạp vào `triage_gold_test.jsonl`):** Toàn bộ `250` mẫu Gold Test (`72` ca `priority_review=YES` có Teacher conf `< 0,85` và `178` ca `priority_review=no` có conf `>= 0,85`) được kiểm định độc lập theo đúng taxonomy TeamNexus bằng [`01b_gold_test_review_and_eda.py`](../../../ml-pipeline/scripts/01b_gold_test_review_and_eda.py):
  - **Tỷ lệ hiệu chỉnh nhãn Teacher:** **`25 / 250 = 10,0%`** (`26` chỉnh sửa trường nhãn trên `25` dòng), gồm **`13 / 72 (18,1%)`** ở nhóm `priority_review=YES` và **`12 / 178 (6,7%)`** ở nhóm `priority_review=no` (phân bổ: `14` ca `needsSecurityReview`, `8` ca `domain`, `3` ca `workType`, `1` ca `priority`).
  - **4 mẫu lỗi hệ thống của Teacher (Jev 1.13) được phát hiện:**
    1. *Bỏ sót `needsSecurityReview = true` (`8` ca nguy hiểm):* Teacher đánh `false` dù thẻ đề cập trực tiếp CSP chống XSS, SQL injection từ raw SQL, cấu hình CORS origins, CVE mức critical, mất dữ liệu PITR bảng `audit`, chống rò rỉ stack trace ra UI, HTML paste XSS trong Rich Text Editor và gia hạn TLS cert cho service xác thực.
    2. *Báo động giả `needsSecurityReview = true` (`6` ca):* Teacher nhạy cảm quá mức với từ khóa miền (*"top-up"*, *"upload"*, *"khám bệnh"*, *"mã dự thi"*) dù công việc chỉ là WCAG checklist, trim/uppercase chuỗi, dọn row DB mồ côi sau khi file đã xóa, cache-busting URL avatar, README Playwright hay test case đặt lịch khám.
    3. *Nhầm ranh giới `UI/UX` vs `Frontend` và `Database`/`Frontend` vs `Mobile` (`8` ca):* Thẻ sửa lỗi CSS/layout hoặc viết component có từ *"UX"* bị gán `UI/UX`; tác vụ Room DB Android, Face ID/Touch ID biometric và tối ưu pin tracking bị gán nhầm `Database`/`Frontend` thay vì `Mobile`.
    4. *Nhầm `Documentation` sang `Security` (`2` ca):* Tác vụ mở đầu bằng `Document ...` (viết tài liệu payload cảnh báo / danh mục cột PII) bị gán `workType = Security` thay vì `Documentation`.

#### Benchmark B — Đối chứng Chéo trên Human Ground Truth Độc lập (`n = 250`, chạy thật trên `.NET 10.0.15`)

| Cấu hình hệ thống | Domain Macro-F1 | % Trần Cloud | WorkType Macro-F1 | Priority Acc | Security F1 | Domain ECE | Latency P50 / P95 (ms) | Tỷ lệ Escalation | Chi phí / 100k |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **`Cloud (Jev 1.13 Only)`** | **`0,9610`** | `100,0%` | **`0,9867`** | **`0,9960`** | **`0,9524`** | `0,0865` | `621,6 / 783,1` | `100,0%` | `$3,05` |
| **`LocalOnly (ONNX INT8 v2)`** | `0,7933` | `82,5%` | `0,8310` | `0,7160` | `0,8936` | **`0,0373`** | **`13,7 / 21,5`** | `0,0%` | **`$0,00`** |
| `Cascade Single-Head (τ = 0,75)` | `0,9180` | `95,5%` | `0,8846` | `0,8320` | `0,9199` | `0,0516` | `16,5 / 702,4` | `34,0%` | `$1,04` (`−66,0%`) |
| `Cascade Single-Head (τ = 0,80)` | `0,9334` | `97,1%` | `0,8966` | `0,8400` | `0,9199` | `0,0563` | `17,9 / 710,2` | `39,6%` | `$1,21` (`−60,4%`) |
| **`Cascade Single-Head (τ = 0,85)`** | **`0,9435`** | **`98,2%`** | `0,9102` | `0,8600` | `0,9199` | `0,0612` | **`23,2 / 713,0`** | **`48,8%`** | **`$1,49` (`−51,2%`)** |
| `Cascade Single-Head (τ = 0,90)` | `0,9523` | `99,1%` | `0,9102` | `0,8920` | `0,9306` | `0,0675` | `597,2 / 714,9` | `56,4%` | `$1,72` (`−43,6%`) |
| `Cascade Multi-Head (τ = 0,75)` | `0,9202` | `95,8%` | `0,9525` | `0,8680` | `0,9236` | `0,0544` | `575,2 / 713,0` | `51,6%` | `$1,57` (`−48,4%`) |
| `Cascade Multi-Head (τ = 0,80)` | `0,9355` | `97,3%` | `0,9525` | `0,8720` | `0,9236` | `0,0604` | `595,3 / 713,0` | `56,0%` | `$1,71` (`−44,0%`) |
| **`Cascade Multi-Head (τ = 0,85)`** | **`0,9456`** | **`98,4%`** | **`0,9736` (`98,7%`)** | `0,9040` | `0,9310` | `0,0682` | `607,9 / 721,0` | **`66,8%`** | **`$2,04` (`−33,2%`)** |
| `Cascade Multi-Head (τ = 0,90)` | `0,9545` | `99,3%` | `0,9840` | `0,9440` | `0,9452` | `0,0742` | `618,2 / 729,4` | `75,2%` | `$2,29` (`−24,8%`) |

> **Phân tích Human Ground Truth:** Ngay cả khi chấm theo chuyên gia con người (nơi trần Jev Cloud thực tế là `0,9610` thay vì `1,0000`), **`Cascade Single-Head (τ = 0,85)` giữ tới `98,2%` trần Cloud (`0,9435` Domain F1)** với độ trễ P50 trên `.NET 10` rút mạnh từ **`621,6 ms → 23,2 ms`** (nhanh gấp **`26,8×`**) và tiết kiệm **`51,2%`** phí API (`$1,49/100k`, tới `66,0%` ở `τ = 0,75`). Còn **`Cascade Multi-Head (τ = 0,85)` đạt `0,9456` Domain (`98,4%` trần Cloud) và `0,9736` WorkType (`98,7%` trần Cloud)** ở mức tiết kiệm `33,2%` (`$2,04/100k`). Đáng chú ý, **`LocalOnly` có `Domain ECE = 0,0373` — hiệu chỉnh trung thực hơn `2,3×` so với chính Jev Cloud (`0,0865`)**. Song song đó, mô hình **Observer Risk LightGBM ONNX v2** chạy thật trong `.NET 10` (`n = 250`) đạt **`0,9901` Severity Macro-F1** (`0,9920` Acc), **`ECE = 0,0066`**, `0,9741` ImmediateAlert F1, `0,9947` DominoRisk F1 ở tốc độ **`0,107 ms` P50** (`0,128 ms` P95) và **`0,0%` escalation (`$0`)**.

#### Bảng Per-Class Domain F1 trên Human Ground Truth (`n = 250`, `.NET 10.0.15`)

| Miền kỹ thuật (`domain`) | Số mẫu (`Support`) | Cloud (`Jev 1.13`) F1 | LocalOnly (`ONNX INT8 v2`) F1 | Nhận xét hành vi Cascade |
| :--- | :---: | :---: | :---: | :--- |
| `Backend` | `71` | `0,9859` | `0,7703` | Các ca giao thoa API/DB/Security độ tự tin thấp được đẩy lên Cloud |
| `Frontend` | `59` | `0,9573` | `0,8000` | Bắt sát ranh giới với `UI/UX` và `Mobile` khi có ngữ cảnh rõ |
| `DevOps` | `20` | `1,0000` | `0,8718` | Chốt cục bộ mạnh cho CI/CD, Docker, Prometheus, TLS |
| `Database` | `36` | `0,9589` | `0,8571` | Hiệu năng cục bộ cao cho index, migration, SQL query |
| `Mobile` | `25` | `0,9362` | `0,6000` | Lớp yếu nhất ở `LocalOnly` — nhưng được Cascade kéo sát trần Cloud |
| `UI/UX` | `12` | `0,8889` | `0,6923` | Lớp nhỏ nhất; dễ nhầm `Frontend` khi mô tả nhắc component/CSS |
| `QA/Testing` | `27` | `1,0000` | `0,9615` | Xuất sắc ngay ở `LocalOnly` cho E2E, unit test, test case |

### 4.2. Nguồn độ lệch #2 — *Synthetic-to-Real Domain Shift* (Độ lệch giữa Dữ liệu Tổng hợp & Dữ liệu Thực tế)
- **Bản chất:** Dữ liệu do LLM sinh thường có câu chữ gọn gàng, ít lỗi chính tả, ít từ lóng nội bộ doanh nghiệp (*"fix bug login trang admin gấp"*, *"check lại api bill bị 500 trên prod"*, mã ticket nội bộ, stack trace dán trực tiếp vào mô tả). Ngược lại, thẻ Kanban thực tế ở doanh nghiệp Việt Nam có tỷ lệ lớn tiếng Việt không dấu/pha Anh-Việt (*Vinglish*), tiền tố kiểu GitHub/Conventional Commits và mô tả cực ngắn.
- **Đặc biệt lưu ý với 2 lớp yếu nhất ở `LocalOnly` (`Mobile F1 = 0,6000`, `UI/UX F1 = 0,6923`):** Đây là các lớp dễ chịu tác động nhất khi gặp văn phong đời thực nếu chạy `LocalOnly`, nhưng lại được **cơ chế Model Cascading** bảo vệ tự nhiên vì độ tự tin trên mẫu ngoài phân phối (*Out-of-Distribution*) tụt dưới `τ = 0,85` và tự động đẩy lên Jev Cloud hoặc rớt về `OfferChoices` / `ManualRequired`.
- **Phương pháp & Kết quả Benchmark C — Real-World Holdout Shift (`triage_realworld_holdout.jsonl`, `n = 50`, đo trực tiếp trên `.NET 10.0.15`):**
  - **Cấu trúc độ nhiễu thực tế (gắn đa nhãn):** **`48%`** tiếng Việt không dấu (`24/50`), **`64%`** tiền tố GitHub/commit (`32/50`), **`36%`** thẻ cụt không mô tả (`18/50`), **`22%`** dán stacktrace/HTTP error (`11/50`), **`24%`** mơ hồ liên miền (`12/50`) và **`54%`** song ngữ Anh-Việt (`27/50`).
  - **Ghi nhận trung thực mức suy giảm của `LocalOnly` dưới phân phối nhiễu thực tế:** Dù `LocalOnly` giữ được `0,8998` Domain Macro-F1 (`45/50` đúng) và `0,8588` WorkType Macro-F1 (`42/50` đúng) ở tốc độ **`12,54 ms` P50** (`17,22 ms` P95), **3 chỉ số suy giảm rõ rệt do *Distribution Shift***:
    - **`Priority Accuracy` tụt mạnh từ `0,7160 → 0,5200`** (thẻ ngắn/không mô tả thiếu tín hiệu ngữ cảnh mức khẩn cấp).
    - **`Security F1` giảm từ `0,8936 → 0,7742`** (`86,0%` Acc).
    - **`Domain ECE` tăng từ `0,0253` (Teacher) / `0,0373` (Human Gold) lên `0,0838`**.

#### Bảng Phân tầng Độ tự tin (*Confidence-Stratified Shift Absorption* — `n = 50` Real-World Holdout)

| Cổng & Ngưỡng Cascade | Chốt Cục bộ (`$0`) SL (%) | Domain Acc / F1 Cục bộ (Lỗi%) | WorkType Acc / F1 Cục bộ | Đẩy lên Cloud SL (%) | Tỷ lệ Lỗi Domain trong nhóm đẩy lên Cloud | Tỷ lệ Lỗi WorkType trong nhóm đẩy lên Cloud |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `Single-Head (τ = 0,75)` | `42 (84,0%)` | `0,976` / `0,968` (`2,4%`) | `0,833` / `0,841` | `8 (16,0%)` | `50,0%` (`4/8`) | `12,5%` |
| `Single-Head (τ = 0,80)` | `41 (82,0%)` | `0,976` / `0,968` (`2,4%`) | `0,854` / `0,858` | `9 (18,0%)` | `44,4%` (`4/9`) | `22,2%` |
| **`Single-Head (τ = 0,85)`** | **`38 (76,0%)`** | **`1,000` / `1,000` (`0,0%` — `38/38`)** | `0,842` / `0,847` | **`12 (24,0%)`** | **`41,7%` (bắt trọn `5/5` lỗi miền!)** | `16,7%` |
| `Single-Head (τ = 0,90)` | `37 (74,0%)` | `1,000` / `1,000` (`0,0%`) | `0,838` / `0,844` | `13 (26,0%)` | `38,5%` (`5/13`) | `15,4%` |
| `Multi-Head min(dom,wrk) (τ = 0,75)` | `30 (60,0%)` | `0,967` / `0,959` (`3,3%`) | `0,867` / `0,838` | `20 (40,0%)` | `20,0%` | `20,0%` |
| `Multi-Head min(dom,wrk) (τ = 0,80)` | `29 (58,0%)` | `0,966` / `0,959` (`3,5%`) | `0,897` / `0,880` | `21 (42,0%)` | `19,1%` | `23,8%` |
| **`Multi-Head min(dom,wrk) (τ = 0,85)`** | **`25 (50,0%)`** | **`1,000` / `1,000` (`0,0%` — `25/25`)** | **`0,920` / `0,896`** | **`25 (50,0%)`** | **`20,0%` (bắt trọn `5/5` lỗi miền)** | **`24,0%` (bắt `6/8` lỗi WorkType!)** |
| `Multi-Head min(dom,wrk) (τ = 0,90)` | `21 (42,0%)` | `1,000` / `1,000` (`0,0%`) | `0,905` / `0,781` | `29 (58,0%)` | `17,2%` | `20,7%` |

#### Phân rã Hiệu năng theo Từng Loại Nhiễu Thực tế (`n = 50`)

| Loại nhiễu (`Noise Tag`) | `n` | LocalOnly Dom Acc / F1 | LocalOnly Wrk Acc / F1 | LocalOnly Pri Acc | LocalOnly Sec F1 | `SH@0,85` Esc% (Local Dom Acc) | `MH@0,85` Esc% (Local Dom / Wrk Acc) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `no_diacritics` *(không dấu)* | `24` | `0,875` / `0,882` | `0,708` / `0,730` | `0,625` | `0,400` | `25,0%` (**`1,000`**) | `62,5%` (**`1,000`** / `0,889`) |
| `gh_prefix` *(tiền tố commit)* | `32` | `0,906` / `0,922` | `0,938` / `0,934` | `0,531` | `0,778` | `21,9%` (**`1,000`**) | `43,8%` (**`1,000`** / `0,944`) |
| `stacktrace` *(dán lỗi/log)* | `11` | `0,818` / `0,828` | `0,909` / `0,869` | `0,636` | `0,857` | `36,4%` (**`1,000`**) | `63,6%` (**`1,000`** / **`1,000`**) |
| `terse` *(cụt, không mô tả)* | `18` | `0,944` / `0,956` | `0,778` / `0,543` | `0,667` | `0,000` | `27,8%` (**`1,000`**) | `55,6%` (**`1,000`** / **`1,000`**) |
| `ambiguous` *(mơ hồ liên miền)* | `12` | `0,750` / `0,610` | `0,833` / `0,838` | `0,250` | `0,800` | `41,7%` (**`1,000`**) | `50,0%` (**`1,000`** / **`1,000`**) |
| `bilingual` *(pha Anh–Việt)* | `27` | `0,889` / `0,880` | `0,852` / `0,863` | `0,444` | `0,815` | `29,6%` (**`1,000`**) | `48,1%` (**`1,000`** / `0,857`) |

> **Kết luận thực nghiệm về Shift Absorption:** Dù `LocalOnly` suy giảm rõ ở độ ưu tiên (`0,520`) và ca mơ hồ (`0,610` Domain F1), cơ chế **Temperature-Scaled Model Cascading tại `τ = 0,85`** đã hoạt động đúng như thiết kế lý thuyết: **`Single-Head τ = 0,85` chốt cục bộ `38/50` ca (`76%`) với độ chính xác miền đạt `100,0%` (`38/38`, `0` lỗi)** và đẩy chính xác toàn bộ **`5/5` ca lỗi miền thực tế** (`rw-01, rw-16, rw-43, rw-45, rw-49`) lên Cloud. Khi bật **`Multi-Head τ = 0,85`**, nhóm chốt cục bộ (`25/50`) tiếp tục đạt **`100,0%` Domain Acc (`25/25`) và `92,0%` WorkType Acc**, đồng thời chặn được **`6/8` ca lỗi WorkType** — chứng minh rõ giá trị thực tế của việc kết hợp hiệu chỉnh xác suất với cổng đa đầu ra.

---

## 5. Cơ chế Chống Trôi Dữ liệu & Tái Chưng cất Sau Triển khai (*Post-Deployment Drift Defense*)

Thay vì xem mô hình ONNX v2 là "đóng băng vĩnh viễn", kiến trúc TeamNexus đã cài đặt sẵn **3 tuyến phòng thủ vận hành** chống trôi phân phối (*Data & Concept Drift*) theo thời gian:

1. **Tuyến phòng thủ Tức thời — *Eligibility Gate* & *Calibrated Confidence Gate*:**
   - Ngay khi một doanh nghiệp thêm nhãn đặc thù ngoài 7 Domains / 6 WorkTypes chuẩn (ví dụ `"Blockchain"`, `"ERP-SAP"`), `LocalStudentDecisionProvider.CanHandle()` tự động trả `false` → **pass-through 100%** lên Jev Cloud mà không để Student đoán bừa.
   - Với các mẫu viết tắt lạ hoặc miền mới gây *domain shift*, phân phối xác suất đã hiệu chỉnh (`ECE = 0,0373` trên Human Gold) hạ `confidence < 0,85` → tự động **escalate lên Jev Cloud** (`Cascade`) hoặc **chuyển con người chọn** (`ManualRequired` khi `< 0,50`).
2. **Tuyến thu thập Tín hiệu Phản hồi Tự nguyện (*Opt-in Human Feedback Telemetry*):**
   - Trong `TaskTriageService.ApplyTriageAsync` (đã triển khai từ Phiên 17.5), hệ thống ghi nhận chính xác những nhãn người dùng thực sự bấm chọn/áp dụng trên thẻ (`OfferChoices` / `DirectAssign`) và giữ nguyên tùy chọn `ForceRefresh`.
   - Khi triển khai thương mại, doanh nghiệp có thể bật chế độ *Opt-in Feedback* (ẩn danh hóa PII/GUID trước khi lưu) để đo 2 chỉ số trôi trực tuyến: **(a) Tỷ lệ Escalation tăng bất thường** (tín hiệu *covariate shift*) và **(b) Tỷ lệ người dùng sửa lại nhãn AI gợi ý** (tín hiệu *concept drift*).
3. **Tuyến Tái Chưng cất Định kỳ Chi phí Cực thấp (`< $5 / đợt`):**
   - Vì toàn bộ pipeline huấn luyện được phiên bản hóa trong `ml-pipeline/` (chạy trọn gói trên 1 GPU T4 trong ~20 phút, phí gán nhãn Jev cho `4.000` mẫu chỉ `$0,185`), việc cập nhật phiên bản `triage-student-v3.onnx` định kỳ theo quý (trộn dữ liệu thật đã ẩn danh + các ca hay bị escalate) tốn **dưới `$5` chi phí compute + API mỗi đợt**.
   - Trong dài hạn (Giai đoạn Trung hạn 3–12 tháng), lộ trình mở rộng sang **Workspace-Adaptive Distillation** (fine-tune nhẹ hoặc LoRA theo từ điển riêng của khách hàng Enterprise) để đưa cả nhãn tùy biến về mức chi phí suy luận cục bộ `$0`.
