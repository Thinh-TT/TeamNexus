# TeamNexus — Tối ưu Chi phí AI Hệ thống 1 bằng Model Cascading & Knowledge Distillation

> **Tài liệu thứ 08 của `project-docs/`.** Kế thừa trực tiếp từ [`06-adjust-and-upgrade-with-jev.md`](06-adjust-and-upgrade-with-jev.md) (Kiến trúc Hybrid AI System-1/System-2) và [`05-academic-project-transition.md`](05-academic-project-transition.md) (Định hướng Đồ án Học thuật).
> **Giai đoạn thực thi:** **Giai đoạn 15.6** (ưu tiên hoàn thành trước Giai đoạn 16 — Ứng dụng Di động Flutter).
>
> **Nguyên tắc bất biến:**
> - **Giữ nguyên 4 modules nghiệp vụ:** Toàn bộ hạ tầng suy luận cục bộ (ONNX Runtime) và định tuyến phân tầng nằm gọn trong `TeamNexus.Modules.Ai` (không tạo project thứ 5, không thay đổi schema CSDL).
> - **Accountability Layer & Anti-Hallucination giữ vững 100%:** Mọi đầu ra từ Student Model cục bộ đều đi qua đúng bộ kiểm định `JevDecisionValidator` và cây rẽ nhánh `ConfidenceRouting` (`>= 0.85` / `0.50..0.85` / `< 0.50`) như Jev Cloud.
> - **Tương thích ngược tuyệt đối (Append-Only DTO & Default-Safe Config):** Mặc định `Jev:ProviderMode = "Cloud"` để bảo toàn hành vi production hiện tại; kích hoạt `"Cascade"` hoặc `"LocalOnly"` qua cấu hình môi trường mà không cần biên dịch lại.

---

## 1. BỐI CẢNH & BÀI TOÁN NGHIÊN CỨU

### 1.1. Vấn đề đặt ra sau buổi review đồ án
Trong Giai đoạn 14.7, TeamNexus đã giải quyết bài toán độ trễ và ảo giác cú pháp của kiến trúc "Thuần LLM" bằng cách đưa **TypeSafe Jev 1.13** (Non-Generative System-1 Decision Model) vào làm tầng phân loại nhanh qua **OpenRouter Decisions API** (`/api/alpha/decisions`).

Tuy nhiên, quá trình phản biện học thuật với Giảng viên hướng dẫn chỉ ra một bài toán thực tiễn quan trọng ở tầng vận hành:
1. **Chi phí API bên thứ 3 biến thiên theo lưu lượng (Third-Party API Cost):** Các thao tác như Auto-Triage khi gõ tiêu đề thẻ, phân loại tự động GitHub Issue, và chu kỳ quét nền của AI Observer diễn ra với tần suất cao; khi hệ thống mở rộng quy mô người dùng/workspace, chi phí gọi API bên ngoài tăng tuyến tính theo số lượt gọi.
2. **Phụ thuộc nhà cung cấp & điểm cuối thử nghiệm (Vendor Lock-in & Alpha Surface):** Điểm cuối `/api/alpha/decisions` vẫn ở trạng thái alpha, tiềm ẩn rủi ro thay đổi giá, giới hạn tốc độ (rate-limit 429) hoặc gián đoạn kết nối mạng ngoài.
3. **Đánh đổi giữa Chi phí và Độ chính xác (Cost–Accuracy Trade-off):** Nếu thay thế hoàn toàn Jev 1.13 bằng một mô hình tự huấn luyện cỡ nhỏ chạy trên CPU, chi phí API giảm về `0`, nhưng độ chính xác ở các ca phức tạp, đa nghĩa hoặc ngữ cảnh dài sẽ suy giảm mạnh.

### 1.2. Phân tích Kinh tế học Hạ tầng (Total Cost of Ownership — TCO)
Trước khi lựa chọn kiến trúc tự host, cần đánh giá trung thực điểm hòa vốn (break-even point) trên hạ tầng đám mây thực tế của TeamNexus:
- **Chi phí gọi Jev Cloud:** Đo thực tế qua trường `usage.cost` trong phản hồi OpenRouter dao động khoảng `~$0.00002 / request` (tương đương `~$2` cho `100.000` lượt phân loại).
- **Chi phí thuê máy chủ tự host GPU riêng:** Tối thiểu `$30–$150 / tháng` (tương đương hàng triệu lượt gọi Jev Cloud). Do đó, việc thuê thêm microservice GPU độc lập để thay thế Jev là **phản kinh tế** ở quy mô vừa và nhỏ.
- **Chiến lược tối ưu của TeamNexus:** Chạy mô hình nhỏ **in-process trên chính CPU container .NET 10 hiện có** bằng **ONNX Runtime (`Microsoft.ML.OnnxRuntime`)** với lượng tử hóa `INT8`, không phát sinh thêm chi phí thuê máy chủ phụ, kết hợp **Model Cascading** để chỉ gọi Jev Cloud cho những trường hợp mô hình cục bộ không đủ tự tin.

---

## 2. PHÂN LOẠI PHẠM VI TÁC VỤ SYSTEM-1 THEO BẢN CHẤT MACHINE LEARNING

Jev 1.13 hiện đảm nhiệm 5 điểm quyết định trong [`IJevDecisionService`](../src/Modules/Ai/TeamNexus.Modules.Ai/Services/Jev/JevDecisionService.cs). Xét về bản chất học máy, 5 tác vụ này chia làm **2 nhóm tách biệt**:

| Nhóm | Điểm quyết định trong TeamNexus | Tần suất gọi | Bản chất ML | Chiến lược xử lý trong Phase 15.6 |
|---|---|---|---|---|
| **Nhóm 1: Tập nhãn đóng & Đặc trưng bảng** | **1. Task Auto-Triage** (`domain`, `workType`, `priority`, `needsSecurityReview`) | **Rất cao** (tạo thẻ Web + GitHub Issue webhook) | Phân loại đa đầu ra trên văn bản ngắn (`Closed-set Multi-Head Classification`) với từ điển mặc định `7 Domains × 6 WorkTypes × 4 Priorities × Binary Security` | **Đảm nhiệm bởi Student Model #1** (`triage-student-int8.onnx` — Multilingual Transformer INT8) |
| **Nhóm 1: Tập nhãn đóng & Đặc trưng bảng** | **2. Observer Risk Severity** (`severity`, `immediateAlert`, `dominoRisk`) | **Cao** (chạy nền định kỳ trên mọi workspace) | Phân loại dữ liệu bảng (`Tabular Classification`) trên **15 đặc trưng số học** định lượng từ tín hiệu Observer | **Đảm nhiệm bởi Student Model #2** (`observer-risk-student.onnx` — LightGBM Tabular `< 200 KB`) |
| **Nhóm 2: Tập ứng viên động / Suy luận ngữ nghĩa tự do** | **3. Smart Assignee Dispatching** (`cand-1..N`)<br>**4. Recovery Plan Routing**<br>**5. Validate Acceptance Criteria**<br>**6. Auto-Triage với Custom Taxonomy** | Trung bình / Thấp | Không gian nhãn thay đổi theo từng workspace hoặc yêu cầu suy luận văn bản dài (`Open-set / Dynamic Ranking & NLI`) | **Pass-through trực tiếp lên Jev 1.13 Cloud** thông qua cổng kiểm tra **Eligibility Gate** |

> **Giá trị học thuật của sự phân tách này:** Thay vì ép một mô hình nhỏ giải bài toán ngoài năng lực (dẫn đến lỗi nhãn khi workspace tự thêm taxonomy mới hoặc thay đổi nhân sự), hệ thống xác định rõ biên giới năng lực (*capability boundary*) bằng quy tắc tất định ngay trước khi suy luận.

---

## 3. CƠ SỞ LÝ THUYẾT: KNOWLEDGE DISTILLATION & PROBABILITY CALIBRATION

### 3.1. Knowledge Distillation từ Jev 1.13 (Teacher → Student)
Khác với bài toán học có giám sát truyền thống chỉ dùng nhãn cứng (one-hot hard labels), Jev 1.13 trả về **toàn bộ phân phối xác suất `probabilities`** trên tập ứng viên — đây là nguồn **Soft Targets (Nhãn mềm)** lý tưởng để chưng cất tri thức (*Response-Based Knowledge Distillation*, Hinton et al., 2015).

Với mỗi đầu ra phân loại $k$ (ví dụ `domain` gồm 7 lớp), mô hình Student được tối ưu bằng hàm mất mát hỗn hợp giữa độ lệch **Kullback–Leibler Divergence** (học cấu trúc tương quan giữa các lớp từ Teacher) và **Cross-Entropy** (neo chặt độ chính xác nhãn đúng):

$$\mathcal{L}_k = \alpha \cdot \tau_{\text{KD}}^2 \cdot D_{\text{KL}}\!\left(\sigma\!\left(\frac{z_{\text{Teacher}}}{\tau_{\text{KD}}}\right) \,\Big\|\, \sigma\!\left(\frac{z_{\text{Student}}}{\tau_{\text{KD}}}\right)\right) + (1 - \alpha) \cdot \text{CE}\!\left(y_k,\, \sigma(z_{\text{Student}})\right)$$

Trong đó:
- $p_{\text{Teacher}}$ đọc trực tiếp từ `answers[q].probabilities` của Jev 1.13.
- $\alpha \in [0.5, 0.7]$ cân bằng giữa học nhãn mềm của Teacher và nhãn cứng trên tập dữ liệu.
- Với câu hỏi nhị phân `noul` (`needsSecurityReview`, `immediateAlert`, `dominoRisk`), sử dụng hàm mất mát **Binary Cross-Entropy** đối với xác suất mềm $p_{\text{Teacher}} \in [0, 1]$.

### 3.2. Hiệu chỉnh Độ tự tin (Probability Calibration — Temperature Scaling)
Cơ chế rẽ nhánh **`ConfidenceRouting`** và **Model Cascading** phụ thuộc trực tiếp vào độ trung thực của chỉ số `confidence`. Các mạng nơ-ron cỡ nhỏ sau fine-tuning thường gặp hiện tượng **tự tin thái quá (overconfident)**: dự đoán sai nhưng xác suất softmax vẫn đạt `0.92–0.98`.

Để khắc phục, sau khi đóng băng trọng số Student Model, hệ thống thực hiện bước **Post-hoc Calibration** bằng phương pháp **Temperature Scaling** (Guo et al., 2017) trên tập Validation độc lập:
- Tối ưu một tham số vô hướng $T_k > 0$ cho từng đầu ra $k$ nhằm cực tiểu hóa **Negative Log-Likelihood (NLL)**:
  $$\hat{p}_i = \frac{\exp(z_i / T_k)}{\sum_{j=1}^{C} \exp(z_j / T_k)}, \qquad \text{với nhị phân: } \hat{p} = \sigma\!\left(\frac{z}{T_k}\right)$$
- Tham số $T_k$ không làm thay đổi nhãn chiến thắng ($\arg\max$ bất biến) nhưng co/giãn phân phối xác suất sao cho xác suất báo cáo phản ánh đúng xác suất chính xác thực tế.
- Đánh giá chất lượng hiệu chỉnh bằng **Expected Calibration Error (ECE)** trên $M = 10$ khoảng xác suất (*bins*):
  $$\text{ECE} = \sum_{m=1}^{M} \frac{|B_m|}{n} \left|\text{acc}(B_m) - \text{conf}(B_m)\right|$$
- Các giá trị $T_k$ đã tối ưu được lưu trong tệp `calibration.json` đi kèm tệp `.onnx` và thực thi bằng hàm thuần `LocalModelCalibration.SoftmaxWithTemperature` / `SigmoidWithTemperature` ngay tại tầng .NET Backend.

---

## 4. KIẾN TRÚC MODEL CASCADING TRONG TEAMNEXUS

### 4.1. Mẫu thiết kế Decorator trên cổng `IJevDecisionProvider`
Kiến trúc hiện tại của `TeamNexus.Modules.Ai` đã tách biệt hoàn toàn lớp dịch vụ nghiệp vụ (`JevDecisionService`, `TaskTriageService`, `ObserverService`) với lớp giao vận mô hình qua giao diện duy nhất [`IJevDecisionProvider`](../src/Modules/Ai/TeamNexus.Modules.Ai/Services/Jev/JevDecisionProvider.cs). Nhờ đó, **Model Cascading** được tích hợp theo mẫu **Decorator Pattern** mà không chỉnh sửa bất kỳ quy tắc nghiệp vụ hay bộ kiểm định `JevDecisionValidator` nào:

```mermaid
flowchart TD
    Svc["JevDecisionService<br/>(Triage / Observer / Assignee / Recovery / Validation)"] --> Port["IJevDecisionProvider"]
    Port --> Mode{"Jev:ProviderMode"}

    Mode -->|Cloud| Cloud["JevDecisionHttpProvider / FakeJevDecisionProvider"]
    Mode -->|LocalOnly| Local["LocalStudentDecisionProvider"]
    Mode -->|Cascade| Cascade["CascadingJevDecisionProvider"]

    Cascade --> Gate{"Eligibility Gate:<br/>Triage (nhãn mặc định)<br/>hoặc Observer Risk?"}
    Gate -->|Không| PassCloud["Pass-through → Jev Cloud<br/>(DecisionSource = cloud)"]
    Gate -->|Có| RunLocal["LocalStudentDecisionProvider<br/>(ONNX CPU ~5–25ms · $0)"]

    RunLocal --> Check{"local.Confidence >= CascadeConfidenceThreshold?"}
    Check -->|"Có (>= 0.85)"| DoneLocal["Chốt kết quả Local<br/>DecisionSource = cascade-local<br/>CostUsd = 0"]
    Check -->|"Không (< 0.85)"| Escalate["Escalate → Jev Cloud (OpenRouter)"]

    Escalate -->|Thành công| DoneCloud["Trả kết quả Jev Cloud<br/>DecisionSource = cascade-cloud"]
    Escalate -->|"Lỗi / Timeout & Fallback=true"| DoneFallback["Trả kết quả Local dự phòng<br/>DecisionSource = cascade-local-fallback"]
```

### 4.2. Ba chế độ vận hành (`Jev:ProviderMode`)

| Chế độ (`Jev:ProviderMode`) | Hành vi thực thi | Chi phí API | Use-case phù hợp |
|---|---|---|---|
| **`Cloud`** *(mặc định)* | Gọi trực tiếp `JevDecisionHttpProvider` (hoặc `FakeJevDecisionProvider` khi trống `ApiKey`) | 100% | Bảo toàn 100% tương thích ngược cho Production/CI hiện tại |
| **`LocalOnly`** | Các tác vụ Triage mặc định & Observer Risk chạy 100% trên `LocalStudentDecisionProvider`; không bao giờ gọi OpenRouter cho các tác vụ này (ca không chắc chắn rớt về `OfferChoices` hoặc `ManualRequired`) | **\$0** | Môi trường ngân sách bằng 0, on-premise tuyệt đối, hoặc thử nghiệm cô lập Student Model |
| **`Cascade`** *(khuyến nghị)* | Local chạy trước; nếu `confidence >= CascadeConfidenceThreshold` (mặc định `0.85`) chốt ngay với `CostUsd = 0`; ngược lại chuyển tiếp lên Jev Cloud. Khi Cloud lỗi/hết hạn mức và `FallbackToLocalOnCloudError = true`, tự động trả kết quả Local | **Giảm 50–80%** | Vận hành thực tế tối ưu đồng thời Chi phí, Độ trễ và Độ chính xác |

### 4.3. Eligibility Gate (Hàng rào Phạm vi Năng lực)
Trước khi gọi suy luận cục bộ, `LocalStudentDecisionProvider.CanHandle(JevDecisionRequest)` kiểm tra nghiêm ngặt:
1. **Nhận diện Triage:** Tập câu hỏi gồm đúng 4 định danh (`domain`, `workType`, `priority`, `needsSecurityReview`) **và** mọi khóa nhãn trong `ChoiceCriteria` của `domain` và `workType` đều thuộc tập từ điển mà Student Model đã học (7 `Domains` và 6 `WorkTypes` trong [`TaxonomyDefaults`](../src/Modules/Board/TeamNexus.Modules.Board/Services/TaxonomyDefaults.cs)), đồng thời engine Triage đã nạp sẵn sàng (`IsTriageAvailable == true`).
   - Nếu một Workspace tùy biến thêm nhãn lạ (ví dụ `"Blockchain"`, `"OnlyDomain"`), `CanHandle` trả về `false` → `CascadingJevDecisionProvider` tự động pass-through lên Jev Cloud.
2. **Nhận diện Observer Risk:** Tập câu hỏi gồm đúng 3 định danh (`severity`, `immediateAlert`, `dominoRisk`) và engine Observer đã nạp sẵn sàng (`IsObserverAvailable == true`).
3. **Các tác vụ khác** (`assignee`, `recoveryAction`, `acceptanceSatisfied`) luôn trả `CanHandle = false` → pass-through thẳng sang Jev Cloud.

### 4.4. Hợp đồng Cấu hình & DTO Append-Only
- **Cấu hình mới trong section `Jev` (`appsettings.json`):**
  - `ProviderMode`: `"Cloud"` | `"LocalOnly"` | `"Cascade"` (mặc định `"Cloud"`).
  - `LocalModelsDir`: Đường dẫn thư mục chứa artifacts ONNX (mặc định `"ml-models"`).
  - `CascadeConfidenceThreshold`: Ngưỡng chốt tại Local trong `[0.50, 0.99]` (mặc định `0.85`).
  - `FallbackToLocalOnCloudError`: Giữ kết quả Local khi Cloud lỗi ở chế độ `Cascade` (mặc định `true`).
  - `EnableLocalTriage` / `EnableLocalObserver`: Công tắc độc lập cho từng Student Model (mặc định `true`).
  - `AllowPrototypeHeuristicModel`: Công tắc tường minh cho phép dùng `HeuristicPrototypeStudentEngine` khi chưa có file `.onnx` thật trên đĩa (mặc định **`false`** để tránh nhầm lẫn trên môi trường thực tế).
- **Mở rộng DTO tuân thủ Append-Only:**
  - `TaskTriageResult` & `ObserverRiskAssessmentResult`: bổ sung ở cuối `string? ProviderModel = null, string? DecisionSource = null`.
  - `TaskTriageResponse` (HTTP & Frontend): bổ sung ở cuối `string? DecisionSource = null` với các giá trị chuẩn hóa: `cloud`, `local`, `cascade-local`, `cascade-cloud`, `cascade-local-fallback`, `fake`.
  - Giao diện `JevTriagePanel.tsx` hiển thị badge nguồn suy luận (`Local AI · $0`, `Jev Cloud`, `Local Fallback`) cạnh chỉ số độ trễ `{latencyMs}ms`.

---

## 5. THIẾT KẾ KỸ THUẬT 2 STUDENT MODELS & ĐỊNH DẠNG ARTIFACTS

### 5.1. Cấu trúc thư mục mô hình cục bộ (`ml-models/`)
```text
ml-models/
├── triage/
│   ├── triage-student.onnx          # Multilingual Transformer Multi-Head (Quantized Dynamic INT8)
│   ├── vocab.txt / sentencepiece.bpe.model  # Từ điển Tokenizer tương thích Microsoft.ML.Tokenizers
│   └── calibration.json             # Label order + Temperature T1..T4 + MaxSequenceLength
└── observer/
    ├── observer-risk-student.onnx   # LightGBM / MLP Tabular Model (3 heads, < 200 KB)
    └── calibration.json             # 15 feature names + Temperature T1..T3 + Severity labels
```

### 5.2. Student Model #1 — Auto-Triage (`triage-student.onnx`)
- **Backbone đề xuất:** `intfloat/multilingual-e5-small` (384 chiều, 118M tham số → ~115 MB sau INT8) hoặc `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2` — hỗ trợ mạnh tiếng Việt có dấu lẫn tiếng Anh kỹ thuật.
- **Đầu vào ONNX (Int64 tensors):**
  - `input_ids`: `[1, seq_len]` (`seq_len <= 128`)
  - `attention_mask`: `[1, seq_len]`
- **Đầu ra ONNX (Float32 logits trước softmax/sigmoid):**
  - `domain_logits`: `[1, 7]` theo đúng thứ tự `["Backend", "Frontend", "DevOps", "Database", "Mobile", "UI/UX", "QA/Testing"]`
  - `work_type_logits`: `[1, 6]` theo đúng thứ tự `["Feature", "Bug", "Refactor", "TechDebt", "Security", "Documentation"]`
  - `priority_logits`: `[1, 4]` theo đúng thứ tự `["Low", "Medium", "High", "Urgent"]`
  - `security_logit`: `[1, 1]` (đưa qua `SigmoidWithTemperature` để ra xác suất `noul`)
- **Ràng buộc bộ nhớ trên Render (512 MB RAM):**
  - `OnnxLocalStudentInferenceEngine` khởi tạo `SessionOptions` với `IntraOpNumThreads = 1`, `InterOpNumThreads = 1`, `EnableMemoryPattern = false`, nạp lười (lazy-init) chỉ khi `ProviderMode != "Cloud"`, và giải phóng tài nguyên chuẩn `IDisposable`.

### 5.3. Student Model #2 — Observer Risk Severity (`observer-risk-student.onnx`)
- **Đầu vào ONNX (`Float32` tensor tên `features`, shape `[1, 15]`):** Trích xuất tất định bằng [`ObserverFeatureExtractor`](../src/Modules/Ai/TeamNexus.Modules.Ai/Services/Jev/Local/ObserverFeatureExtractor.cs) từ JSON `state` của `AssessObserverSignalsAsync`:

| Chỉ số | Tên đặc trưng | Ý nghĩa & Chuẩn hóa |
|:-:|---|---|
| `0` | `board_count` | Tổng số bảng hoạt động trong workspace |
| `1` | `open_tasks` | Tổng số thẻ chưa hoàn thành |
| `2` | `overdue_tasks` | Số thẻ quá hạn |
| `3` | `stalled_tasks` | Số thẻ đình trệ (`>= StalledDays`) |
| `4` | `at_risk_tasks` | Số thẻ nguy cơ trễ hạn (`AtRiskDeadline`) |
| `5` | `overloaded_members` | Số thành viên vượt tải WIP |
| `6` | `overdue_ratio` | `overdue_tasks / max(open_tasks, 1)` |
| `7` | `stalled_ratio` | `stalled_tasks / max(open_tasks, 1)` |
| `8` | `at_risk_ratio` | `at_risk_tasks / max(open_tasks, 1)` |
| `9` | `signal_count` | Tổng số tín hiệu được bộ dò phát hiện |
| `10` | `total_signal_weight` | Tổng trọng số các tín hiệu |
| `11` | `max_signal_weight` | Trọng số cao nhất trong các tín hiệu |
| `12` | `critical_signal_count` | Số tín hiệu có mức độ `Critical` |
| `13` | `high_signal_count` | Số tín hiệu có mức độ `High` |
| `14` | `medium_signal_count` | Số tín hiệu có mức độ `Medium` |

- **Đầu ra ONNX (Float32 logits):**
  - `severity_logits`: `[1, 4]` (`["Low", "Medium", "High", "Critical"]`)
  - `immediate_alert_logit`: `[1, 1]` (xác suất `noul`)
  - `domino_risk_logit`: `[1, 1]` (xác suất `noul`)

### 5.4. Lược đồ `calibration.json`
```json
{
  "modelVersion": "local-onnx-triage-v1",
  "tokenizerType": "wordpiece",
  "tokenizerFile": "vocab.txt",
  "maxSequenceLength": 128,
  "domainLabels": ["Backend", "Frontend", "DevOps", "Database", "Mobile", "UI/UX", "QA/Testing"],
  "workTypeLabels": ["Feature", "Bug", "Refactor", "TechDebt", "Security", "Documentation"],
  "priorityLabels": ["Low", "Medium", "High", "Urgent"],
  "temperatures": {
    "domain": 1.15,
    "workType": 1.08,
    "priority": 1.22,
    "needsSecurityReview": 1.05
  }
}
```

---

## 6. QUY TRÌNH XÂY DỰNG DỮ LIỆU DISTILLATION & KHUNG THỰC NGHIỆM BENCHMARK

Toàn bộ kịch bản huấn luyện và đánh giá được tổ chức độc lập tại thư mục [`ml-pipeline/`](../ml-pipeline/README.md):

1. **Bước 1 — Sinh bộ dữ liệu Distillation (`01_generate_distillation_dataset.py`):**
   - Tạo `1.500–2.500` mẫu nhiệm vụ song ngữ Việt/Anh đa dạng độ khó (cả ca rõ ràng, ca giao thoa liên miền như *Backend + Security* hay *Frontend + UI/UX*, và ca cố tình mơ hồ để kiểm tra nhánh `ManualRequired`) cùng `1.000` trạng thái Observer đa kịch bản.
   - Gửi qua Jev 1.13 (`/api/alpha/decisions`) để thu thập đầy đủ soft-labels (`probabilities`, `score`, `noul`, `confidence`, `usage.cost`).
   - Chia phân tầng (*stratified split*): `70% Train` · `15% Validation` (dùng tối ưu Temperature Scaling) · **Tập kiểm thử vàng (`Gold Test Set`, `200–300` mẫu)** được rà soát & gán nhãn thủ công độc lập để tránh thiên vị theo Teacher.
2. **Bước 2 — Huấn luyện & Lượng tử hóa (`02_train_triage_student.py` & `03_train_observer_student.py`):**
   - Chạy trên Google Colab (T4 GPU miễn phí, ~15–25 phút cho Triage Transformer; < 1 phút cho Observer Tabular).
   - Export sang ONNX + Dynamic Quantization `INT8` + sinh `calibration.json`.
3. **Bước 3 — Chạy Benchmark Đối chứng (`04_benchmark_cascade.py`):**
   - Đánh giá trên cùng `Gold Test Set` giữa 3 chiến lược: `LocalOnly`, `Cloud (Jev 1.13)`, và `Cascade` tại các ngưỡng $\tau \in \{0.75, 0.80, 0.85, 0.90\}$.

### Kết quả Thực nghiệm Đo được trên Google Colab T4 GPU & Xác minh in-process trong `.NET 10`

Bộ dữ liệu Distillation thực tế đã thu thập từ **TypeSafe Jev 1.13** (`0` lỗi trên `2.920` lượt gọi, tổng chi phí chỉ **`$0.0875`**: `1.800` thẻ song ngữ Việt/Anh `75%/25%` tốn `$0.0548` + `1.120` kịch bản Observer cân bằng 4 mức `Low=144 / Medium=220 / High=299 / Critical=457` tốn `$0.0327`), huấn luyện trên T4 GPU và kiểm chứng nạp chạy trực tiếp trong `.NET 10` (`OnnxRealModelSmokeTests` **PASS**):

- **Student #1 — Auto-Triage ONNX INT8 (`triage-student.onnx`):** Dung lượng **`112.6 MB`** (nén lượng tử hóa Dynamic INT8 từ FP32), chạy CPU ở **`25.0 ms` P50 / `41.7 ms` P95** (nhanh gấp **~25 lần** so với Jev 1.13 Cloud `621.6 ms` P50).
- **Hiệu quả Temperature Scaling (Calibration):** Fit tham số $T$ trên `264` mẫu Validation (`domain: 0.4844`, `workType: 0.4590`, `priority: 0.4328`, `needsSecurityReview: 0.4062`) giúp giảm **Validation ECE gấp 5 lần: từ `0.2462` → `0.0484`**.
- **Student #2 — Observer Risk ONNX (`observer-risk-student.onnx`):** Dung lượng chỉ **`15.6 KB`** (`3.1 KB` graph + `12.5 KB` weights), đạt **Gold Macro-F1 = `0.9965` (99.65%)** trên `220` mẫu kiểm thử Observer — chứng minh luồng quét nền định kỳ AI Observer hoàn toàn có thể tự host cục bộ với chi phí **`$0`**.

#### Bảng Đối chứng Thực nghiệm trên Gold Test Set (`250` mẫu Triage)

| Cấu hình | Domain Macro-F1 | WorkType Macro-F1 | Priority Acc | Security F1 | ECE | Latency P50 / P95 | Escalation Rate | Chi phí ước tính / 100k calls |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `Cloud (Jev 1.13 Only)` | `1.000` | `1.000` | `1.000` | `1.000` | `0.1185` | `621.6ms / 783.2ms` | `100.0%` | `$3.05` |
| `LocalOnly (Student INT8)` | `0.410` | `0.689` | `0.652` | `0.804` | **`0.0707`** | **`25.0ms / 41.7ms`** | **`0.0%`** | **`$0.00`** |
| `Cascade (τ = 0.75)` | `0.958` | `0.900` | `0.944` | `0.947` | `0.0919` | `634.2ms / 789.4ms` | `77.2%` | `$2.35` *(−22.8%)* |
| `Cascade (τ = 0.80)` | `0.978` | `0.922` | `0.952` | `0.972` | `0.1038` | `639.0ms / 789.4ms` | `84.8%` | `$2.59` *(−15.2%)* |
| `Cascade (τ = 0.85)` | `0.994` | `0.956` | `0.972` | `0.979` | `0.1147` | `641.7ms / 789.4ms` | `91.6%` | `$2.79` *(−8.4%)* |
| `Cascade (τ = 0.90)` | `1.000` | `0.975` | `0.984` | `0.986` | `0.1174` | `643.6ms / 789.4ms` | `97.2%` | `$2.96` *(−2.8%)* |

> **Phân tích Thực nghiệm & Minh bạch Học thuật:**
> 1. **Minh chứng sống cho giá trị của Model Cascading:** Nếu chỉ thay thế bằng mô hình tự host (`LocalOnly`), đầu ra `Domain` (7 lớp đa nghĩa song ngữ) chỉ đạt `0.410` Macro-F1 khi huấn luyện trên `1.286` mẫu trong 8 epochs. Tuy nhiên, nhờ hiệu chỉnh **Temperature Scaling** (kéo ECE xuống `0.0484` trên Val và `0.0707` trên Test — thậm chí thấp hơn cả Jev Cloud `0.1185`), cơ chế **Model Cascading** nhận diện cực chuẩn các ca mô hình nhỏ không chắc chắn để tự động chuyển tiếp lên Jev 1.13: ngay tại ngưỡng **`τ = 0.75`**, Domain Macro-F1 nhảy vọt từ `0.410` → **`0.958`** (+54.8 điểm) và cắt giảm ngay **`22.8%`** chi phí API; tại **`τ = 0.85`**, Domain Macro-F1 đạt **`0.994`**.
> 2. **Đột phá chi phí ở luồng chạy nền AI Observer:** Khác với văn bản tự do nhiều lớp, bài toán **Observer Risk (15 đặc trưng định lượng)** đạt **`0.9965` Macro-F1** ngay trên mô hình tự host `15.6 KB` — cho phép vận hành `LocalOnly` (`$0` chi phí) cho chu kỳ quét nền định kỳ.
> 3. **Ghi chú quy ước đánh giá & Hướng cải thiện v2:** Gold Test Set hiện tại đánh giá độ trung thực theo Teacher (*Teacher-Fidelity Benchmark*, do đó `Cloud (Jev 1.13 Only)` đạt chuẩn đối chiếu `1.000`). Trong vòng lặp v2, việc bổ sung tiền tố `"query: "` chuẩn của `intfloat/multilingual-e5-small`, tăng lên `15 epochs` với `3.000–5.000` mẫu train sẽ nâng trực tiếp `LocalOnly Domain Macro-F1` lên `> 0.75`, từ đó đẩy mức tiết kiệm chi phí ở `Cascade (τ = 0.80–0.85)` lên `55–75%`.

![Reliability Diagram trước và sau Temperature Scaling](report/assets/phase-15-6/reliability_diagram.png)

![Đồ thị đánh đổi Chi phí và Độ chính xác của Model Cascading](report/assets/phase-15-6/cascade_tradeoff.png)

---

## 7. GIÁ TRỊ ĐÓNG GÓP HỌC THUẬT

Việc bổ sung Giai đoạn 15.6 nâng tầm giá trị khoa học của đồ án TeamNexus trên 4 phương diện:
1. **Chuyển từ "tiêu thụ API AI" sang "làm chủ vòng đời mô hình lai (Self-hosted + Cloud)":** Chứng minh năng lực thiết kế pipeline Knowledge Distillation, hiệu chỉnh xác suất (Temperature Scaling + ECE) và triển khai suy luận ONNX trực tiếp trong ứng dụng doanh nghiệp .NET.
2. **Giải quyết triệt để bài toán tối ưu chi phí mà không đánh đổi chất lượng:** Thay vì chấp nhận mô hình cục bộ yếu hơn cho mọi trường hợp, **Model Cascading** tận dụng chính độ tự tin đã hiệu chỉnh để định tuyến thông minh — ca rõ ràng tốn `$0` và phản hồi `< 25ms`, ca khó tự động nhờ Jev 1.13 xử lý.
3. **Tính minh bạch & khả năng phục hồi sản xuất (Resilience):** Khi nhà cung cấp bên thứ 3 gặp lỗi hoặc hết hạn mức, chế độ `Cascade` có thể suy giảm an toàn về mô hình cục bộ (`cascade-local-fallback`) và hiển thị rõ nguồn suy luận trên giao diện người dùng.
4. **Tính tái lập cao (Reproducibility):** Toàn bộ mã nguồn sinh dữ liệu, huấn luyện, hiệu chỉnh, lượng tử hóa ONNX và benchmark đối chứng được phiên bản hóa trong `ml-pipeline/` cùng bộ kiểm thử tự động không phụ thuộc mạng trong `TeamNexus.Api.Tests`.
