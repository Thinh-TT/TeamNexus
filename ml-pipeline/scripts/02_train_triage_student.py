#!/usr/bin/env python3
"""
Step 2 — Train & Calibrate the Multilingual Transformer Auto-Triage Student Model (Phase 15.6).

Implements:
  - Multi-head transformer backbone (`intfloat/multilingual-e5-small` or MiniLM-L12)
  - Response-based Knowledge Distillation loss: alpha * KL(p_teacher || p_student) + (1 - alpha) * CE(y_hard, p_student)
  - Post-hoc Temperature Scaling (Guo et al., 2017) fit on validation logits for all 4 heads
  - Export to ONNX + Dynamic INT8 Quantization + `calibration.json` consumed by `OnnxLocalStudentInferenceEngine.cs`

Usage (recommended on Google Colab T4 GPU):
    python ml-pipeline/scripts/02_train_triage_student.py \
      --train-file ml-pipeline/data/triage_train.jsonl \
      --val-file ml-pipeline/data/triage_val.jsonl \
      --out-dir ml-models/triage
"""

from __future__ import annotations

import argparse
import json
import shutil
from pathlib import Path
from typing import Any

import numpy as np
from scipy.optimize import minimize

DOMAIN_LABELS = ["Backend", "Frontend", "DevOps", "Database", "Mobile", "UI/UX", "QA/Testing"]
WORK_TYPE_LABELS = ["Feature", "Bug", "Refactor", "TechDebt", "Security", "Documentation"]
PRIORITY_LABELS = ["Low", "Medium", "High", "Urgent"]


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def extract_soft_distribution(answer: dict[str, Any], labels: list[str], indexed_keys: bool = False) -> np.ndarray:
    probs_map = answer.get("probabilities") or {}
    vec = np.zeros(len(labels), dtype=np.float32)
    for idx, label in enumerate(labels):
        key = str(idx) if indexed_keys else label
        vec[idx] = float(probs_map.get(key, 0.0))
    total = float(vec.sum())
    if total <= 0.0:
        vec[:] = 1.0 / len(labels)
    else:
        vec /= total
    return vec


def fit_temperature(logits: np.ndarray, hard_labels: np.ndarray) -> float:
    """Optimizes scalar T > 0 to minimize validation negative log-likelihood."""
    def nll(temp_arr: np.ndarray) -> float:
        t = float(np.clip(temp_arr[0], 0.05, 20.0))
        scaled = logits / t
        scaled -= scaled.max(axis=1, keepdims=True)
        log_probs = scaled - np.log(np.exp(scaled).sum(axis=1, keepdims=True))
        return float(-log_probs[np.arange(len(hard_labels)), hard_labels].mean())

    res = minimize(nll, x0=np.array([1.0]), method="Nelder-Mead")
    return float(np.clip(res.x[0], 0.05, 20.0))


def fit_binary_temperature(logits: np.ndarray, targets: np.ndarray) -> float:
    def bce(temp_arr: np.ndarray) -> float:
        t = float(np.clip(temp_arr[0], 0.05, 20.0))
        p = 1.0 / (1.0 + np.exp(-np.clip(logits / t, -30.0, 30.0)))
        eps = 1e-7
        return float(-(targets * np.log(p + eps) + (1.0 - targets) * np.log(1.0 - p + eps)).mean())

    res = minimize(bce, x0=np.array([1.0]), method="Nelder-Mead")
    return float(np.clip(res.x[0], 0.05, 20.0))


def train_and_export(args: argparse.Namespace) -> None:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from torch.utils.data import DataLoader, Dataset
    from transformers import AutoModel, AutoTokenizer

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    tokenizer = AutoTokenizer.from_pretrained(args.base_model)

    class TriageDistillDataset(Dataset):
        def __init__(self, rows: list[dict[str, Any]]) -> None:
            self.rows = rows

        def __len__(self) -> int:
            return len(self.rows)

        def __getitem__(self, idx: int) -> dict[str, Any]:
            row = self.rows[idx]
            text = f"{row['title']}\n{row.get('description') or ''}".strip()
            ans = row.get("teacher_answers") or {}
            domain_soft = extract_soft_distribution(ans.get("domain", {}), DOMAIN_LABELS)
            work_soft = extract_soft_distribution(ans.get("workType", {}), WORK_TYPE_LABELS)
            prio_soft = extract_soft_distribution(ans.get("priority", {}), PRIORITY_LABELS, indexed_keys=True)
            sec_soft = float(np.clip((ans.get("needsSecurityReview") or {}).get("noul", 0.5), 0.0, 1.0))
            return {
                "text": text,
                "domain_soft": domain_soft,
                "work_soft": work_soft,
                "prio_soft": prio_soft,
                "sec_soft": np.float32(sec_soft),
            }

    def collate(batch: list[dict[str, Any]]) -> dict[str, torch.Tensor]:
        enc = tokenizer(
            [b["text"] for b in batch],
            padding=True,
            truncation=True,
            max_length=args.max_length,
            return_tensors="pt",
        )
        return {
            "input_ids": enc["input_ids"],
            "attention_mask": enc["attention_mask"],
            "domain_soft": torch.tensor(np.stack([b["domain_soft"] for b in batch])),
            "work_soft": torch.tensor(np.stack([b["work_soft"] for b in batch])),
            "prio_soft": torch.tensor(np.stack([b["prio_soft"] for b in batch])),
            "sec_soft": torch.tensor(np.array([b["sec_soft"] for b in batch])).unsqueeze(-1),
        }

    class MultiHeadTriageStudent(nn.Module):
        def __init__(self, model_name: str) -> None:
            super().__init__()
            self.encoder = AutoModel.from_pretrained(model_name)
            hidden = self.encoder.config.hidden_size
            self.dropout = nn.Dropout(0.15)
            self.domain_head = nn.Linear(hidden, len(DOMAIN_LABELS))
            self.work_type_head = nn.Linear(hidden, len(WORK_TYPE_LABELS))
            self.priority_head = nn.Linear(hidden, len(PRIORITY_LABELS))
            self.security_head = nn.Linear(hidden, 1)

        def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor):
            out = self.encoder(input_ids=input_ids, attention_mask=attention_mask)
            mask = attention_mask.unsqueeze(-1).float()
            pooled = (out.last_hidden_state * mask).sum(dim=1) / torch.clamp(mask.sum(dim=1), min=1e-6)
            pooled = self.dropout(pooled)
            return (
                self.domain_head(pooled),
                self.work_type_head(pooled),
                self.priority_head(pooled),
                self.security_head(pooled),
            )

    def distill_loss(student_logits: torch.Tensor, teacher_probs: torch.Tensor, alpha: float) -> torch.Tensor:
        kl = F.kl_div(F.log_softmax(student_logits, dim=-1), teacher_probs, reduction="batchmean")
        ce = F.cross_entropy(student_logits, teacher_probs.argmax(dim=-1))
        return alpha * kl + (1.0 - alpha) * ce

    train_loader = DataLoader(TriageDistillDataset(load_jsonl(args.train_file)), batch_size=args.batch_size, shuffle=True, collate_fn=collate)
    val_loader = DataLoader(TriageDistillDataset(load_jsonl(args.val_file)), batch_size=args.batch_size, shuffle=False, collate_fn=collate)

    model = MultiHeadTriageStudent(args.base_model).to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=0.01)

    for epoch in range(1, args.epochs + 1):
        model.train()
        total_loss = 0.0
        for batch in train_loader:
            optimizer.zero_grad()
            d_log, w_log, p_log, s_log = model(batch["input_ids"].to(device), batch["attention_mask"].to(device))
            loss = (
                distill_loss(d_log, batch["domain_soft"].to(device), args.alpha)
                + distill_loss(w_log, batch["work_soft"].to(device), args.alpha)
                + distill_loss(p_log, batch["prio_soft"].to(device), args.alpha)
                + F.binary_cross_entropy_with_logits(s_log, batch["sec_soft"].to(device))
            )
            loss.backward()
            optimizer.step()
            total_loss += float(loss.item())
        print(f"Epoch {epoch}/{args.epochs} — train loss: {total_loss / max(1, len(train_loader)):.4f}")

    # Collect validation logits to fit post-hoc Temperature Scaling parameters.
    model.eval()
    val_d, val_w, val_p, val_s = [], [], [], []
    y_d, y_w, y_p, y_s = [], [], [], []
    with torch.no_grad():
        for batch in val_loader:
            d_log, w_log, p_log, s_log = model(batch["input_ids"].to(device), batch["attention_mask"].to(device))
            val_d.append(d_log.cpu().numpy())
            val_w.append(w_log.cpu().numpy())
            val_p.append(p_log.cpu().numpy())
            val_s.append(s_log.squeeze(-1).cpu().numpy())
            y_d.append(batch["domain_soft"].argmax(dim=-1).numpy())
            y_w.append(batch["work_soft"].argmax(dim=-1).numpy())
            y_p.append(batch["prio_soft"].argmax(dim=-1).numpy())
            y_s.append((batch["sec_soft"].squeeze(-1).numpy() >= 0.5).astype(np.float32))

    temperatures = {
        "domain": round(fit_temperature(np.concatenate(val_d), np.concatenate(y_d)), 4),
        "workType": round(fit_temperature(np.concatenate(val_w), np.concatenate(y_w)), 4),
        "priority": round(fit_temperature(np.concatenate(val_p), np.concatenate(y_p)), 4),
        "needsSecurityReview": round(fit_binary_temperature(np.concatenate(val_s), np.concatenate(y_s)), 4),
    }
    print(f"Fitted post-hoc temperatures: {temperatures}")

    args.out_dir.mkdir(parents=True, exist_ok=True)
    fp32_path = args.out_dir / "triage-student-fp32.onnx"
    int8_path = args.out_dir / "triage-student.onnx"

    model.cpu().eval()
    dummy_ids = torch.ones((1, 16), dtype=torch.long)
    dummy_mask = torch.ones((1, 16), dtype=torch.long)
    torch.onnx.export(
        model,
        (dummy_ids, dummy_mask),
        str(fp32_path),
        input_names=["input_ids", "attention_mask"],
        output_names=["domain_logits", "work_type_logits", "priority_logits", "security_logit"],
        dynamic_axes={"input_ids": {0: "batch", 1: "seq"}, "attention_mask": {0: "batch", 1: "seq"}},
        opset_version=17,
        dynamo=False,
    )

    quantize_dynamic(str(fp32_path), str(int8_path), weight_type=QuantType.QInt8)
    fp32_path.unlink(missing_ok=True)

    # Save tokenizer artifact for Microsoft.ML.Tokenizers (.NET).
    tok_tmp = args.out_dir / "_tok_tmp"
    tokenizer.save_pretrained(tok_tmp)
    tokenizer_type = "wordpiece"
    tokenizer_file = "vocab.txt"
    if (tok_tmp / "sentencepiece.bpe.model").exists():
        tokenizer_type = "sentencepiece"
        tokenizer_file = "sentencepiece.bpe.model"
        shutil.copy2(tok_tmp / tokenizer_file, args.out_dir / tokenizer_file)
    elif (tok_tmp / "tokenizer.json").exists():
        tokenizer_type = "sentencepiece-json"
        tokenizer_file = "tokenizer.json"
        shutil.copy2(tok_tmp / tokenizer_file, args.out_dir / tokenizer_file)
    elif (tok_tmp / "vocab.txt").exists():
        shutil.copy2(tok_tmp / "vocab.txt", args.out_dir / "vocab.txt")
    shutil.rmtree(tok_tmp, ignore_errors=True)

    calibration = {
        "modelVersion": "local-onnx-triage-v1",
        "tokenizerType": tokenizer_type,
        "tokenizerFile": tokenizer_file,
        "maxSequenceLength": args.max_length,
        "domainLabels": DOMAIN_LABELS,
        "workTypeLabels": WORK_TYPE_LABELS,
        "priorityLabels": PRIORITY_LABELS,
        "temperatures": temperatures,
    }
    (args.out_dir / "calibration.json").write_text(json.dumps(calibration, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Exported quantized INT8 model + calibration.json to {args.out_dir.resolve()}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Train & export distilled Auto-Triage ONNX student.")
    parser.add_argument("--train-file", type=Path, required=True)
    parser.add_argument("--val-file", type=Path, required=True)
    parser.add_argument("--base-model", default="intfloat/multilingual-e5-small")
    parser.add_argument("--max-length", type=int, default=128)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--epochs", type=int, default=6)
    parser.add_argument("--lr", type=float, default=3e-5)
    parser.add_argument("--alpha", type=float, default=0.6)
    parser.add_argument("--out-dir", type=Path, default=Path("ml-models/triage"))
    args = parser.parse_args()
    train_and_export(args)


if __name__ == "__main__":
    main()
