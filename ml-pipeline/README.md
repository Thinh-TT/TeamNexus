# TeamNexus ML Pipeline — Knowledge Distillation & Model Cascading (Phase 15.6)

Thư mục này chứa trọn bộ kịch bản Python và Google Colab Notebook dùng để:
1. **Sinh bộ đề bài song ngữ Việt/Anh (~1.800–2.200 mẫu độc nhất)** bằng DeepSeek (`deepseek-chat`) phủ đều `7 Domains × 6 WorkTypes × 4 Priorities` + ~12% ca mơ hồ/liên miền, có chống trùng lặp & **checkpoint/resume**.
2. **Chưng cất nhãn mềm (Soft-Target Distillation)** từ **TypeSafe Jev 1.13 (Teacher)** qua OpenRouter Decisions API (`/api/alpha/decisions`) cho cả **Auto-Triage** và **Observer Risk (15 đặc trưng số học)**.
3. **Kiểm tra phân phối dữ liệu (EDA)** & **duyệt tay nhanh Gold Test Set (~250 mẫu)** bằng file CSV thân thiện với Excel.
4. **Huấn luyện + Hiệu chỉnh Temperature Scaling + Lượng tử hóa ONNX INT8 + Benchmark đối chứng** trọn gói trên **Google Colab T4 GPU miễn phí** qua [`TeamNexus_Phase15_6_Colab.ipynb`](TeamNexus_Phase15_6_Colab.ipynb).

---

## Cấu trúc thư mục

```text
ml-pipeline/
├── README.md
├── requirements.txt
├── TeamNexus_Phase15_6_Colab.ipynb          # Notebook Google Colab 1-click Run All (T4 GPU)
├── data/                                    # Tự tạo khi chạy bước 1 (không commit dữ liệu lớn)
└── scripts/
    ├── secret_loader.py                     # Tự nạp DeepSeek:ApiKey & Jev:ApiKey từ env hoặc .NET User Secrets (không lộ key)
    ├── 00_export_dummy_onnx.py              # Tạo nhanh 2 file .onnx hợp đồng chuẩn để smoke-test C# OnnxRuntime
    ├── 01_generate_distillation_dataset.py  # Giai đoạn 1A (DeepSeek prompts) + 1B (Jev Teacher) + 1C (Stratified split)
    ├── 01b_gold_test_review_and_eda.py      # Thống kê EDA + xuất/nhập CSV duyệt Gold Test Set
    ├── 02_train_triage_student.py           # CLI huấn luyện Triage Student (nếu chạy cục bộ ngoài Colab)
    ├── 03_train_observer_student.py         # CLI huấn luyện Observer Student (nếu chạy cục bộ ngoài Colab)
    └── 04_benchmark_cascade.py              # CLI chạy Benchmark đối chứng trên Gold Test Set
```

---

## Quy trình thực thi từng bước (Copy & Paste)

### Bước 0 — Kiểm tra nạp User Secrets trên máy cục bộ (0 cài đặt pip, 0 chi phí)

Các script sinh dữ liệu (`01_generate_distillation_dataset.py` và `01b_gold_test_review_and_eda.py`) sử dụng **100% thư viện chuẩn Python** — bạn không cần `pip install` bất kỳ gói nào trên máy cá nhân (PyTorch/ONNX chỉ cần cài trong Google Colab GPU):

```powershell
# Kiểm tra kết nối .NET User Secrets (tự đọc DeepSeek:ApiKey & Jev:ApiKey từ src/TeamNexus.Api) — 0 gọi API
python ml-pipeline/scripts/01_generate_distillation_dataset.py --dry-run
```

### Bước 1 — Sinh đề bài đa dạng & Chưng cất nhãn mềm từ Jev 1.13

Khuyến nghị chạy tách 2 chặng để kiểm tra dữ liệu trước khi gọi Jev (mọi tiến trình đều có **checkpoint/resume**, dừng giữa chừng chạy lại sẽ đi tiếp không tốn phí 2 lần):

```powershell
# Chặng 1A: Sinh ~1.800 thẻ công việc song ngữ độc nhất qua DeepSeek + 1.000 kịch bản Observer
python ml-pipeline/scripts/01_generate_distillation_dataset.py --stage prompts-only --triage-samples 1800 --observer-samples 1000

# Chặng 1B + 1C: Gọi Jev 1.13 Teacher gán soft-labels & tự tách phân tầng train / val / gold_test
# (Tự đọc Jev:ApiKey từ .NET User Secrets, hoặc đặt $env:OPENROUTER_API_KEY="sk-or-...")
python ml-pipeline/scripts/01_generate_distillation_dataset.py --stage distill-only --jev-workers 4
```

### Bước 2 — Kiểm tra EDA & Duyệt nhanh Gold Test Set (~15 phút)

```powershell
# 1. Xem phân phối 7 Domains / 6 WorkTypes / 4 Priorities / 3 vùng Confidence / Latency & Chi phí
python ml-pipeline/scripts/01b_gold_test_review_and_eda.py eda --data-dir ml-pipeline/data

# 2. Xuất Gold Test Set ra CSV (các ca độ tự tin thấp được xếp lên đầu với priority_review = YES)
python ml-pipeline/scripts/01b_gold_test_review_and_eda.py export-csv --data-dir ml-pipeline/data

# 3. Mở `ml-pipeline/data/triage_gold_test_review.csv` bằng Excel/Google Sheets, rà sửa 4 cột gold_* nếu cần, lưu lại.

# 4. Nhập ngược lại JSONL (tự kiểm tra chính tả 100% nhãn hợp lệ)
python ml-pipeline/scripts/01b_gold_test_review_and_eda.py import-csv --data-dir ml-pipeline/data
```

### Bước 3 — Huấn luyện & Benchmark trên Google Colab (T4 GPU miễn phí ~20 phút)

```powershell
# Nén 6 file *.jsonl thành 1 file zip gọn nhẹ để tải lên Colab
Compress-Archive -Path ml-pipeline/data/*_train.jsonl, ml-pipeline/data/*_val.jsonl, ml-pipeline/data/*_gold_test.jsonl -DestinationPath ml-pipeline/teamnexus_distillation_data.zip -Force
```

1. Truy cập [colab.research.google.com](https://colab.research.google.com) → chọn **Upload Notebook** → tải file [`ml-pipeline/TeamNexus_Phase15_6_Colab.ipynb`](TeamNexus_Phase15_6_Colab.ipynb).
2. Vào menu **Runtime → Change runtime type → T4 GPU**.
3. Bấm **Run All** (`Ctrl + F9`), chọn file `teamnexus_distillation_data.zip` khi Cell 2 yêu cầu.
4. Cuối notebook tự tải về `teamnexus_phase15_6_artifacts.zip` gồm:
   - `ml-models/triage/` (`triage-student.onnx`, tokenizer, `calibration.json`)
   - `ml-models/observer/` (`observer-risk-student.onnx`, `calibration.json`)
   - `reports/benchmark_report.md`, `reports/reliability_diagram.png`, `reports/cascade_tradeoff.png`.

### Bước 4 — Nạp Model ONNX thật vào Backend .NET 10

Giải nén thư mục `ml-models/` vào gốc repo (`e:\TeamNexus\ml-models\`), chỉnh cấu hình vận hành trong file `.env` ở thư mục gốc repo (tạo từ `.env.example`):

```dotenv
Jev__ProviderMode=Cascade
Jev__LocalModelsDir=ml-models
Jev__CascadeConfidenceThreshold=0.85
Jev__AllowPrototypeHeuristicModel=false
```

Sau đó khởi chạy Backend bình thường (tự động đọc `.env` ở môi trường `Development`, trong khi API keys vẫn lấy an toàn từ `.NET User Secrets`):

```powershell
dotnet run --project src/TeamNexus.Api
```
