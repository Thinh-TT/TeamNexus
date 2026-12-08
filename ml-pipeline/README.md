# TeamNexus ML Pipeline — Knowledge Distillation & Model Cascading (Phase 15.6 v2)

Thư mục này chứa trọn bộ kịch bản Python và Google Colab Notebook (v2) dùng để:
1. **Sinh bộ dữ liệu Distillation v2 (đã cân bằng lớp & chuẩn production):**
   - **Auto-Triage (~4.000 mẫu song ngữ Việt/Anh):** Tiếp nối checkpoint 1.800 mẫu v1, sinh bù có mục tiêu theo nhãn thực của Teacher cho các lớp thiểu số (`UI/UX`, `DevOps`, `Mobile`, `TechDebt`, `Urgent`), bổ sung **25–30% thẻ ngắn không mô tả** (phong cách gõ nhanh Kanban/GitHub Issue) + ~12% ca mơ hồ/liên miền, và khóa nguyên 250 ID của `triage_gold_test.jsonl` để so sánh công bằng v1 vs v2.
   - **Observer Risk (~1.500 kịch bản):** Port 1-1 từ `ObserverSignalDetector.cs`, `ObserverRisk.cs` và `ObserverService.BuildRiskContext` — đầy đủ cả 5 loại tín hiệu (`OverdueTask`, `StalledTask`, `AtRiskDeadline` đúng chiều số ngày còn lại, `Overload` theo từng thành viên, và `Bottleneck` theo từng cột) trên các workspace từ 4 đến 200 thẻ mở.
2. **Chưng cất nhãn mềm (Soft-Target Distillation)** từ **TypeSafe Jev 1.13 (Teacher)** qua OpenRouter Decisions API (`/api/alpha/decisions`) với checkpoint/resume an toàn.
3. **Kiểm tra phân phối dữ liệu (EDA)** & **duyệt tay độc lập Gold Test Set (~250 mẫu)** bằng file CSV UTF-8 BOM mở trực tiếp bằng Excel.
4. **Huấn luyện + Lượng tử hóa + Hiệu chỉnh hậu lượng tử hóa + Benchmark đối chứng v2** trọn gói trên **Google Colab T4 GPU miễn phí** qua [`TeamNexus_Phase15_6_Colab.ipynb`](TeamNexus_Phase15_6_Colab.ipynb):
   - **Student #1 (`triage-student.onnx`, v2):** `intfloat/multilingual-e5-small` với tiền tố `"query: "` + L2-norm pooling + 2-layer MLP heads + Differential LR (`2.5e-5` / `5e-4`) + 16 epochs + Class-Weighted KD + Dynamic INT8 (giữ 4 head ở FP32) + Temperature Scaling fit **trực tiếp trên ONNX INT8**.
   - **Student #2 (`observer-risk-student.onnx`, v2):** **3 LightGBM GBDT** huấn luyện chưng cất nhãn mềm, hợp nhất thành **1 tệp ONNX duy nhất** giữ nguyên 15 đặc trưng đầu vào và 3 đầu ra logits + kiểm định parity `max_abs_diff < 1e-3` + Soft-BCE calibration cho `immediateAlert` / `dominoRisk`.

---

## Cấu trúc thư mục

```text
ml-pipeline/
├── README.md
├── requirements.txt
├── TeamNexus_Phase15_6_Colab.ipynb          # Notebook Google Colab v2 1-click Run All (T4 GPU)
├── data/                                    # Dữ liệu Distillation (có thư mục v1_archive/ sao lưu Observer v1)
└── scripts/
    ├── secret_loader.py                     # Tự nạp DeepSeek:ApiKey & Jev:ApiKey từ env hoặc .NET User Secrets
    ├── 00_export_dummy_onnx.py              # Tạo nhanh 2 file .onnx hợp đồng chuẩn để smoke-test C#
    ├── 01_generate_distillation_dataset.py  # Sinh dữ liệu v2 (Triage targeted ~4k + Observer chuẩn detector ~1.5k)
    ├── 01b_gold_test_review_and_eda.py      # Thống kê EDA (Triage + Observer) & xuất/nhập CSV duyệt Gold Test
    ├── 02_train_triage_student.py           # CLI huấn luyện Auto-Triage Student v2 (E5 INT8 + Post-INT8 Calibration)
    ├── 03_train_observer_student.py         # CLI huấn luyện Observer Student v2 (LightGBM 3-head merged ONNX)
    └── 04_benchmark_cascade.py              # CLI Benchmark Single-Head vs Multi-Head Cascade + Observer 3-Head
```

---

## Quy trình thực thi v2 (Copy & Paste)

### Bước 0 — Kiểm tra kết nối User Secrets & Bộ sinh Observer chuẩn production (0 API calls)

Các script sinh dữ liệu (`01_generate_distillation_dataset.py` và `01b_gold_test_review_and_eda.py`) dùng **100% thư viện chuẩn Python**:

```powershell
python ml-pipeline/scripts/01_generate_distillation_dataset.py --dry-run
```

### Bước 1 — Mở rộng Triage lên ~4.000 mẫu & Sinh mới ~1.500 mẫu Observer chuẩn production

```powershell
python ml-pipeline/scripts/01_generate_distillation_dataset.py `
  --triage-samples 4000 `
  --observer-samples 1500 `
  --reset-observer `
  --preserve-gold-file ml-pipeline/data/triage_gold_test.jsonl `
  --jev-workers 4
```

### Bước 2 — Kiểm tra EDA & Duyệt độc lập Gold Test Set (~15 phút)

```powershell
python ml-pipeline/scripts/01b_gold_test_review_and_eda.py eda --data-dir ml-pipeline/data
python ml-pipeline/scripts/01b_gold_test_review_and_eda.py export-csv --data-dir ml-pipeline/data
# Mở ml-pipeline/data/triage_gold_test_review.csv bằng Excel, rà sửa các dòng priority_review = YES rồi chạy:
python ml-pipeline/scripts/01b_gold_test_review_and_eda.py import-csv --data-dir ml-pipeline/data
```

### Bước 3 — Nén dữ liệu & Huấn luyện trên Google Colab T4 GPU

```powershell
Compress-Archive -Path ml-pipeline/data/*_train.jsonl, ml-pipeline/data/*_val.jsonl, ml-pipeline/data/*_gold_test.jsonl -DestinationPath ml-pipeline/teamnexus_distillation_data.zip -Force
```

1. Tải [`TeamNexus_Phase15_6_Colab.ipynb`](TeamNexus_Phase15_6_Colab.ipynb) lên [colab.research.google.com](https://colab.research.google.com).
2. Chọn **Runtime → Change runtime type → T4 GPU**, bấm **Run All** (`Ctrl + F9`) và tải lên `teamnexus_distillation_data.zip`.
3. Giải nén `teamnexus_phase15_6_artifacts.zip` vào gốc repo (`ml-models/` và `reports/`).

### Bước 4 — Xác minh trong Backend .NET 10

```powershell
dotnet test tests/TeamNexus.Api.Tests/TeamNexus.Api.Tests.csproj --filter "FullyQualifiedName~OnnxRealModelSmokeTests|FullyQualifiedName~CascadingJevDecisionProviderTests|FullyQualifiedName~LocalCalibrationAndFeatureTests"
```

Cấu hình vận hành khuyến nghị trong `.env`:

```dotenv
Jev__ProviderMode=Cascade
Jev__LocalModelsDir=ml-models
Jev__CascadeConfidenceThreshold=0.85
Jev__CascadeUseMultiHeadGate=true
Jev__AllowPrototypeHeuristicModel=false
```
