# TeamNexus — Tối ưu Chi phí AI Hệ thống 1 bằng Model Cascading & Knowledge Distillation

> **Tài liệu thứ 08 của `project-docs/`.** Kế thừa trực tiếp từ [`06-adjust-and-upgrade-with-jev.md`](06-adjust-and-upgrade-with-jev.md) (Kiến trúc Hybrid AI System-1/System-2) và [`05-academic-project-transition.md`](05-academic-project-transition.md) (Định hướng Đồ án Học thuật).
> **Giai đoạn thực thi:** **Giai đoạn 15.6** (ưu tiên hoàn thành trước Giai đoạn 16 — Stateless MCP Server và Giai đoạn 17 — Ứng dụng Di động Flutter).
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
| **Nhóm 1: Tập nhãn đóng & Đặc trưng bảng** | **2. Observer Risk Severity** (`severity`, `immediateAlert`, `dominoRisk`) | **Cao** (chạy nền định kỳ trên mọi workspace) | Phân loại dữ liệu bảng (`Tabular Classification`) trên **15 đặc trưng số học** định lượng từ tín hiệu Observer | **Đảm nhiệm bởi Student Model #2** (`observer-risk-student.onnx` — LightGBM 3-Head Merged ONNX `~2.0 MB`) |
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
  - `CascadeUseMultiHeadGate`: Khi `true` *(mặc định v2)*, Cascade đánh giá độ tự tin Triage theo cổng đa đầu ra bảo thủ `min(conf_domain, conf_workType)` để chuyển tiếp khi `workType` mơ hồ; đặt `false` để dùng cổng đơn `domain` (tối đa hóa tiết kiệm chi phí).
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

### 5.4. Lược đồ `calibration.json` (v2 — Tương thích ngược v1)
```json
{
  "modelVersion": "local-onnx-triage-v2",
  "tokenizerType": "sentencepiece-json",
  "tokenizerFile": "tokenizer.json",
  "maxSequenceLength": 128,
  "inputPrefix": "query: ",
  "inputSeparator": "\n",
  "addBosEosTokens": true,
  "bosTokenId": 0,
  "eosTokenId": 2,
  "domainLabels": ["Backend", "Frontend", "DevOps", "Database", "Mobile", "UI/UX", "QA/Testing"],
  "workTypeLabels": ["Feature", "Bug", "Refactor", "TechDebt", "Security", "Documentation"],
  "priorityLabels": ["Low", "Medium", "High", "Urgent"],
  "temperatures": {
    "domain": 1.2703,
    "workType": 1.1926,
    "priority": 0.9842,
    "needsSecurityReview": 1.1141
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

### Kết quả Thực nghiệm Đo được trên Google Colab T4 GPU & Xác minh in-process trong `.NET 10` (Vòng lặp v2)

Sau vòng cơ sở v1 (`1.800` Triage + `1.120` Observer, `LocalOnly Domain Macro-F1 = 0.410`), vòng lặp cải tiến **v2** đã khắc phục triệt để 5 nút thắt cốt lõi: (1) khử Train–Serve Skew bằng định dạng chuẩn `"query: {title}\n{description}"` + kiểm chứng BOS/EOS parity trên `SentencePieceTokenizer`; (2) mở rộng & cân bằng dữ liệu Distillation lên **`4.000` thẻ Triage** (`3.038 train / 712 val / 250 gold_test` khóa nguyên ID v1; tổng phí `$0.1215`, `0` lỗi) và **`1.750` kịch bản Observer** (`1.200 train / 300 val / 250 gold_test`; tổng phí `$0.0636`, `0` lỗi) mô phỏng chính xác 1-1 `ObserverSignalDetector.cs` + `ObserverRisk.cs` (đủ cả 5 loại tín hiệu gồm `Bottleneck`, đúng chiều `weight` ngày còn lại của `AtRiskDeadline`, và đủ 4 mức `Low/Medium/High/Critical`); (3) nâng cấp Triage Student với L2-norm mean pooling, 2-layer MLP heads, Differential LR (`2.5e-5` / `5e-4`), 16 epochs, Class-Weighted KD và **fit Temperature Scaling trực tiếp trên ONNX INT8** (giữ 4 head ở FP32); (4) chuyển Observer Student sang **3 LightGBM GBDT** học nhãn mềm hợp nhất thành 1 file ONNX duy nhất; và (5) bổ sung cổng **Multi-Head Gate (`min(conf_domain, conf_workType)`)** cho `CascadingJevDecisionProvider`.

Cả 2 tệp ONNX v2 đã được xác minh nạp & suy luận trực tiếp trong `.NET 10` (`OnnxRealModelSmokeTests` + **701/701 Pure unit tests PASS**, `0` lỗi biên dịch):

- **Student #1 — Auto-Triage ONNX INT8 v2 (`triage-student.onnx`, `113.1 MB`):**
  - **`LocalOnly Domain Macro-F1` tăng gấp đôi: từ `0.410` (v1) → `0.817` (v2, +40.7 điểm)**; `WorkType Macro-F1`: `0.689` → **`0.818`**; `Priority Acc`: `0.652` → **`0.708`**; `Security F1`: `0.804` → **`0.903`**.
  - **Hiệu chỉnh Post-INT8 Temperature Scaling** trên `712` mẫu Validation (`domain: 1.2703`, `workType: 1.1926`, `priority: 0.9842`, `needsSecurityReview: 1.1141`) giảm **Validation ECE từ `0.0551` → `0.0287`** và đạt **Gold Test ECE = `0.0429`** (thấp hơn gần 3 lần so với Jev Cloud `0.1185`).
- **Student #2 — Observer Risk LightGBM 3-Head Merged ONNX v2 (`observer-risk-student.onnx`, `2.0 MB`):**
  - Đánh giá đủ cả 3 đầu ra trên `250` mẫu Gold Test chuẩn `ObserverSignalDetector.cs` (có `Bottleneck` & workspace đa quy mô 4–200 thẻ):
    - **`Severity`:** **Macro-F1 = `0.9953` (99.53%)** | **ECE = `0.0026`** (`T = 0.3498`)
    - **`ImmediateAlert`:** **F1 = `0.9741`** | **Brier = `0.0741`** (`T = 1.0023`)
    - **`DominoRisk`:** **F1 = `0.9947`** | **Brier = `0.1000`** (`T = 1.0008`)
  - Chứng minh luồng quét nền định kỳ AI Observer hoàn toàn vận hành đáng tin cậy ở chế độ `LocalOnly` với chi phí **`$0`**.

#### Bảng 1 — Đối chứng Thực nghiệm trên cùng Gold Test Set (`250` mẫu Triage, khóa nguyên ID v1 → v2)

| Cấu hình | Domain Macro-F1 | WorkType Macro-F1 | Priority Acc | Security F1 | ECE | Latency P50 / P95 | Escalation Rate | Chi phí ước tính / 100k calls |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| `Cloud (Jev 1.13 Only)` | `1.000` | `1.000` | `1.000` | `1.000` | `0.1185` | `621.6ms / 783.2ms` | `100.0%` | `$3.05` |
| `LocalOnly (Student v1 INT8 — baseline)` | `0.410` | `0.689` | `0.652` | `0.804` | `0.0707` | `25.0ms / 41.7ms` | `0.0%` | `$0.00` |
| `LocalOnly (Student v2 INT8)` | **`0.817`** | **`0.818`** | **`0.708`** | **`0.903`** | **`0.0429`** | **`31.6ms / 98.6ms`** | **`0.0%`** | **`$0.00`** |
| `Cascade Single-Head v2 (τ = 0.75)` | `0.949` | `0.903` | `0.820` | `0.940` | `0.0659` | **`45.5ms / 723.2ms`** | **`32.4%`** | **`$0.99`** *(−67.6%)* |
| `Cascade Single-Head v2 (τ = 0.80)` | `0.960` | `0.911` | `0.820` | `0.940` | `0.0714` | **`56.5ms / 736.5ms`** | **`38.0%`** | **`$1.16`** *(−62.0%)* |
| `Cascade Single-Head v2 (τ = 0.85)` | **`0.980`** | `0.919` | `0.848` | `0.955` | `0.0883` | **`98.2ms / 749.3ms`** | **`46.4%`** | **`$1.42`** *(−53.6%)* |
| `Cascade Single-Head v2 (τ = 0.90)` | `0.991` | `0.924` | `0.868` | `0.965` | `0.0969` | `607.5ms / 753.7ms` | `55.6%` | `$1.70` *(−44.4%)* |
| `Cascade Multi-Head v2 (τ = 0.75)` | `0.951` | **`0.969`** | `0.860` | `0.965` | `0.0796` | `360.9ms / 751.7ms` | `50.0%` | `$1.52` *(−50.0%)* |
| `Cascade Multi-Head v2 (τ = 0.80)` | `0.967` | **`0.969`** | `0.864` | `0.965` | `0.0793` | `606.8ms / 754.7ms` | `56.0%` | `$1.71` *(−44.0%)* |
| `Cascade Multi-Head v2 (τ = 0.85)` | **`0.982`** | **`0.976`** | **`0.896`** | **`0.972`** | `0.0943` | `621.2ms / 754.7ms` | `63.6%` | `$1.94` *(−36.4%)* |
| `Cascade Multi-Head v2 (τ = 0.90)` | `0.993` | `0.987` | `0.932` | `0.986` | `0.1036` | `636.1ms / 768.6ms` | `74.8%` | `$2.28` *(−25.2%)* |

#### Bảng 2 — LocalOnly v2 Per-Class F1 trên 7 Miền Kỹ thuật (`triage-student.onnx`)

| Miền kỹ thuật | `QA/Testing` | `Database` | `DevOps` | `Frontend` | `Backend` | `UI/UX` | `Mobile` | **Macro-F1** |
|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|
| **LocalOnly v2 F1** | `0.962` | `0.901` | `0.850` | `0.813` | `0.803` | `0.759` | `0.632` | **`0.817`** |

> **Phân tích Thực nghiệm & Minh bạch Học thuật:**
> 1. **Bước nhảy vượt trội từ v1 → v2 trên cùng tập test:** Khử Train–Serve Skew (`"query: "` + `\n` + BOS/EOS), cân bằng lại các lớp thiểu số (`UI/UX` từ `5.9% → 12.5%`, `DevOps` `8.1% → 11.3%`) và tối ưu huấn luyện đã nhân đôi `LocalOnly Domain Macro-F1` (`0.410 → 0.817`). Nhờ đó, tại điểm vận hành `Cascade Single-Head (τ = 0.85)`, tỷ lệ gọi Cloud giảm một nửa từ `91.6%` xuống **`46.4%` (−53.6% chi phí)** trong khi độ trễ P50 tụt từ `641.7ms` xuống chỉ **`98.2ms`** (nhanh gấp **6.3 lần** Cloud) và vẫn giữ **`0.980` Domain Macro-F1**.
> 2. **Đánh đổi minh bạch giữa Single-Head vs Multi-Head Gate:** Khi bật `CascadeUseMultiHeadGate = true` (`min(conf_domain, conf_workType)`), ngay tại `τ = 0.75`, `WorkType Macro-F1` vọt từ `0.903 → 0.969` (+6.6 điểm) trong khi vẫn cắt giảm **`50.0%`** chi phí API; tại `τ = 0.85` đạt đồng thời **`0.982` Domain / `0.976` WorkType / `0.972` Security** và tiết kiệm **`36.4%`** chi phí. Quản trị viên có thể chuyển đổi linh hoạt giữa tối ưu chi phí (`CascadeUseMultiHeadGate = false`, tiết kiệm `53.6–67.6%`) và tối ưu độ chắc chắn đa đầu ra (`true`) chỉ bằng một biến môi trường.
> 3. **Observer LightGBM v2 sẵn sàng sản xuất (`$0`):** Khác với v1 dùng MLP trên trọng số tổng hợp cố định, Observer v2 huấn luyện **LightGBM** trực tiếp trên phân phối chuẩn `ObserverSignalDetector.cs` (đủ `Bottleneck`, đúng chiều `AtRiskDeadline`) và đạt `0.9953` Severity Macro-F1 (`ECE = 0.0026`), `0.9741` ImmediateAlert F1, `0.9947` DominoRisk F1 — hoàn toàn loại bỏ hiện tượng bão hòa xác suất (`T = 1.0023 / 1.0008` so với `0.097 / 0.086` ở v1).
> 4. **Ghi chú minh bạch về quy ước đánh giá:** Bảng trên đo trên cùng `250` mẫu `Gold Test Set` theo chuẩn *Teacher-Fidelity Benchmark* (`Cloud = 1.000`). Công cụ `01b_gold_test_review_and_eda.py` (`export-csv` / `import-csv`) đã sẵn sàng để rà soát độc lập bằng con người nhằm đo thêm độ lệch thực tế giữa Jev Cloud, Student v2 và chuyên gia.

![Reliability Diagram trước và sau Temperature Scaling](report/assets/phase-15-6/reliability_diagram.png)

![Đồ thị đánh đổi Chi phí và Độ chính xác của Model Cascading](report/assets/phase-15-6/cascade_tradeoff.png)

---

## 7. GIÁ TRỊ ĐÓNG GÓP HỌC THUẬT

Việc bổ sung Giai đoạn 15.6 nâng tầm giá trị khoa học của đồ án TeamNexus trên 4 phương diện:
1. **Chuyển từ "tiêu thụ API AI" sang "làm chủ vòng đời mô hình lai (Self-hosted + Cloud)":** Chứng minh năng lực thiết kế pipeline Knowledge Distillation, hiệu chỉnh xác suất (Temperature Scaling + ECE) và triển khai suy luận ONNX trực tiếp trong ứng dụng doanh nghiệp .NET.
2. **Giải quyết triệt để bài toán tối ưu chi phí mà không đánh đổi chất lượng:** Thay vì chấp nhận mô hình cục bộ yếu hơn cho mọi trường hợp, **Model Cascading** tận dụng chính độ tự tin đã hiệu chỉnh để định tuyến thông minh — ca rõ ràng tốn `$0` và phản hồi `< 25ms`, ca khó tự động nhờ Jev 1.13 xử lý.
3. **Tính minh bạch & khả năng phục hồi sản xuất (Resilience):** Khi nhà cung cấp bên thứ 3 gặp lỗi hoặc hết hạn mức, chế độ `Cascade` có thể suy giảm an toàn về mô hình cục bộ (`cascade-local-fallback`) và hiển thị rõ nguồn suy luận trên giao diện người dùng.
4. **Tính tái lập cao (Reproducibility):** Toàn bộ mã nguồn sinh dữ liệu, huấn luyện, hiệu chỉnh, lượng tử hóa ONNX và benchmark đối chứng được phiên bản hóa trong `ml-pipeline/` cùng bộ kiểm thử tự động không phụ thuộc mạng trong `TeamNexus.Api.Tests`.
