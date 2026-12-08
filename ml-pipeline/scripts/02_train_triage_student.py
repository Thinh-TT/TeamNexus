#!/usr/bin/env python3
"""
Step 2 — Train & Calibrate the Multilingual Transformer Auto-Triage Student Model (Phase 15.6 v2).

v2 Improvements over v1:
  - Exact `intfloat/multilingual-e5-small` formatting (`"query: "` prefix + `"\n"` separator) recorded
    in `calibration.json` so C# `OnnxLocalStudentInferenceEngine.cs` matches training 1-to-1.
  - L2-normalized mean pooling + lightweight 2-layer MLP heads (LayerNorm -> Linear(384,256) -> GELU -> Dropout -> Linear).
  - Differential learning rates (backbone 2.5e-5, heads 5e-4), 16 epochs with cosine warmup & composite
    4-head early stopping (`0.40*dom_f1 + 0.30*wrk_f1 + 0.15*pri_acc + 0.15*sec_f1`).
  - Multi-task weighting (1.8*domain + 1.2*workType + 1.0*priority + 1.0*security) + inverse-sqrt class
    weights on the hard CE branch to rescue minority classes (UI/UX, DevOps, Mobile, TechDebt, Urgent).
  - Post-quantization calibration: exports FP32 -> Dynamic INT8 (keeping small classification heads in FP32)
    -> fits post-hoc Temperature Scaling (T1..T4) DIRECTLY on quantized ONNX Runtime validation logits.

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
from collections import Counter
from pathlib import Path
from typing import Any

import numpy as np
from scipy.optimize import minimize
from sklearn.metrics import accuracy_score, f1_score

DOMAIN_LABELS = ["Backend", "Frontend", "DevOps", "Database", "Mobile", "UI/UX", "QA/Testing"]
WORK_TYPE_LABELS = ["Feature", "Bug", "Refactor", "TechDebt", "Security", "Documentation"]
PRIORITY_LABELS = ["Low", "Medium", "High", "Urgent"]

DEFAULT_INPUT_PREFIX = "query: "
DEFAULT_INPUT_SEPARATOR = "\n"


def format_triage_input(
    title: str,
    description: str | None,
    prefix: str = DEFAULT_INPUT_PREFIX,
    separator: str = DEFAULT_INPUT_SEPARATOR,
) -> str:
    """Exact Python mirror of `LocalModelCalibrationConfig.FormatTriageInput` in C#."""
    clean_title = (title or "").strip()
    clean_desc = (description or "").strip()
    if not clean_desc:
        body = clean_title
    elif not clean_title:
        body = clean_desc
    else:
        body = f"{clean_title}{separator}{clean_desc}"
    return f"{prefix}{body}" if prefix else body


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def extract_soft_distribution(answer: dict[str, Any], labels: list[str], indexed_keys: bool = False) -> np.ndarray:
    probs_map = (answer or {}).get("probabilities") or {}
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


def compute_inverse_sqrt_weights(hard_indices: list[int], num_classes: int) -> np.ndarray:
    counts = Counter(hard_indices)
    total = max(1, len(hard_indices))
    raw = np.array(
        [(total / (num_classes * max(1, counts.get(c, 0)))) ** 0.5 for c in range(num_classes)],
        dtype=np.float32,
    )
    raw = raw / max(float(raw.mean()), 1e-6)
    return np.clip(raw, 0.5, 3.0)


def fit_temperature(logits: np.ndarray, hard_labels: np.ndarray) -> float:
    """Optimizes scalar T > 0 to minimize validation negative log-likelihood."""
    def nll(temp_arr: np.ndarray) -> float:
        t = float(np.clip(temp_arr[0], 0.10, 20.0))
        scaled = logits / t
        scaled -= scaled.max(axis=1, keepdims=True)
        log_probs = scaled - np.log(np.exp(scaled).sum(axis=1, keepdims=True))
        return float(-log_probs[np.arange(len(hard_labels)), hard_labels].mean())

    res = minimize(nll, x0=np.array([1.0]), method="Nelder-Mead")
    return float(np.clip(res.x[0], 0.10, 20.0))


def fit_binary_temperature(logits: np.ndarray, targets: np.ndarray) -> float:
    def bce(temp_arr: np.ndarray) -> float:
        t = float(np.clip(temp_arr[0], 0.10, 20.0))
        p = 1.0 / (1.0 + np.exp(-np.clip(logits / t, -30.0, 30.0)))
        eps = 1e-7
        return float(-(targets * np.log(p + eps) + (1.0 - targets) * np.log(1.0 - p + eps)).mean())

    res = minimize(bce, x0=np.array([1.0]), method="Nelder-Mead")
    return float(np.clip(res.x[0], 0.10, 20.0))


def find_head_nodes_to_exclude(onnx_path: Path) -> list[str]:
    """Keeps the lightweight final classification head MatMul/Gemm nodes in FP32 for higher logit fidelity."""
    import onnx

    model = onnx.load(str(onnx_path))
    head_keywords = ("domain_head", "work_type_head", "priority_head", "security_head")
    excluded = [
        node.name
        for node in model.graph.node
        if node.name and any(k in node.name.lower() for k in head_keywords)
    ]
    return excluded


def train_and_export(args: argparse.Namespace) -> None:
    import onnxruntime as ort
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    from onnxruntime.quantization import QuantType, quantize_dynamic
    from torch.utils.data import DataLoader, Dataset
    from transformers import AutoModel, AutoTokenizer, get_cosine_schedule_with_warmup

    torch.manual_seed(args.seed)
    np.random.seed(args.seed)

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    tokenizer = AutoTokenizer.from_pretrained(args.base_model)
    input_prefix = args.input_prefix

    class TriageDistillDataset(Dataset):
        def __init__(self, rows: list[dict[str, Any]]) -> None:
            self.rows = rows

        def __len__(self) -> int:
            return len(self.rows)

        def __getitem__(self, idx: int) -> dict[str, Any]:
            row = self.rows[idx]
            text = format_triage_input(row["title"], row.get("description"), prefix=input_prefix, separator=DEFAULT_INPUT_SEPARATOR)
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

    def make_head(in_dim: int, out_dim: int, hidden_dim: int = 256, dropout: float = 0.15) -> nn.Sequential:
        return nn.Sequential(
            nn.LayerNorm(in_dim),
            nn.Linear(in_dim, hidden_dim),
            nn.GELU(),
            nn.Dropout(dropout),
            nn.Linear(hidden_dim, out_dim),
        )

    class MultiHeadTriageStudent(nn.Module):
        def __init__(self, model_name: str) -> None:
            super().__init__()
            self.encoder = AutoModel.from_pretrained(model_name)
            hidden = self.encoder.config.hidden_size
            self.domain_head = make_head(hidden, len(DOMAIN_LABELS))
            self.work_type_head = make_head(hidden, len(WORK_TYPE_LABELS))
            self.priority_head = make_head(hidden, len(PRIORITY_LABELS))
            self.security_head = make_head(hidden, 1, hidden_dim=128)

        def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor):
            out = self.encoder(input_ids=input_ids, attention_mask=attention_mask)
            mask = attention_mask.unsqueeze(-1).float()
            pooled = (out.last_hidden_state * mask).sum(dim=1) / torch.clamp(mask.sum(dim=1), min=1e-6)
            # L2 normalization aligns with intfloat/multilingual-e5 pretraining geometry.
            pooled = F.normalize(pooled, p=2, dim=-1)
            return (
                self.domain_head(pooled),
                self.work_type_head(pooled),
                self.priority_head(pooled),
                self.security_head(pooled),
            )

    train_rows = load_jsonl(args.train_file)
    val_rows = load_jsonl(args.val_file)

    # Compute inverse-sqrt class weights on training hard labels to boost minority classes.
    tr_d_hard = [int(np.argmax(extract_soft_distribution((r.get("teacher_answers") or {}).get("domain", {}), DOMAIN_LABELS))) for r in train_rows]
    tr_w_hard = [int(np.argmax(extract_soft_distribution((r.get("teacher_answers") or {}).get("workType", {}), WORK_TYPE_LABELS))) for r in train_rows]
    tr_p_hard = [int(np.argmax(extract_soft_distribution((r.get("teacher_answers") or {}).get("priority", {}), PRIORITY_LABELS, indexed_keys=True))) for r in train_rows]

    dom_weights = torch.tensor(compute_inverse_sqrt_weights(tr_d_hard, len(DOMAIN_LABELS)), device=device)
    wrk_weights = torch.tensor(compute_inverse_sqrt_weights(tr_w_hard, len(WORK_TYPE_LABELS)), device=device)
    pri_weights = torch.tensor(compute_inverse_sqrt_weights(tr_p_hard, len(PRIORITY_LABELS)), device=device)
    print("Domain class weights:", dict(zip(DOMAIN_LABELS, [round(float(x), 3) for x in dom_weights.cpu()])))

    def distill_loss(
        student_logits: torch.Tensor,
        teacher_probs: torch.Tensor,
        class_weights: torch.Tensor,
        alpha: float,
    ) -> torch.Tensor:
        kl = F.kl_div(F.log_softmax(student_logits, dim=-1), teacher_probs, reduction="batchmean")
        ce = F.cross_entropy(student_logits, teacher_probs.argmax(dim=-1), weight=class_weights)
        return alpha * kl + (1.0 - alpha) * ce

    train_loader = DataLoader(TriageDistillDataset(train_rows), batch_size=args.batch_size, shuffle=True, collate_fn=collate)
    val_loader = DataLoader(TriageDistillDataset(val_rows), batch_size=args.batch_size, shuffle=False, collate_fn=collate)

    model = MultiHeadTriageStudent(args.base_model).to(device)
    head_params = (
        list(model.domain_head.parameters())
        + list(model.work_type_head.parameters())
        + list(model.priority_head.parameters())
        + list(model.security_head.parameters())
    )
    optimizer = torch.optim.AdamW(
        [
            {"params": model.encoder.parameters(), "lr": args.lr, "weight_decay": 0.01},
            {"params": head_params, "lr": args.head_lr, "weight_decay": 0.01},
        ]
    )
    total_steps = max(1, len(train_loader) * args.epochs)
    scheduler = get_cosine_schedule_with_warmup(
        optimizer,
        num_warmup_steps=int(total_steps * 0.1),
        num_training_steps=total_steps,
    )

    best_score = -1.0
    best_state_dict = None
    epochs_without_improve = 0

    for epoch in range(1, args.epochs + 1):
        model.train()
        total_loss = 0.0
        for batch in train_loader:
            optimizer.zero_grad()
            d_log, w_log, p_log, s_log = model(batch["input_ids"].to(device), batch["attention_mask"].to(device))
            loss = (
                1.8 * distill_loss(d_log, batch["domain_soft"].to(device), dom_weights, args.alpha)
                + 1.2 * distill_loss(w_log, batch["work_soft"].to(device), wrk_weights, args.alpha)
                + 1.0 * distill_loss(p_log, batch["prio_soft"].to(device), pri_weights, args.alpha)
                + 1.0 * F.binary_cross_entropy_with_logits(s_log, batch["sec_soft"].to(device))
            )
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            optimizer.step()
            scheduler.step()
            total_loss += float(loss.item())

        model.eval()
        pd, pw, pp, ps = [], [], [], []
        yd, yw, yp, ys = [], [], [], []
        with torch.no_grad():
            for batch in val_loader:
                d_log, w_log, p_log, s_log = model(batch["input_ids"].to(device), batch["attention_mask"].to(device))
                pd.extend(d_log.argmax(dim=-1).cpu().tolist())
                pw.extend(w_log.argmax(dim=-1).cpu().tolist())
                pp.extend(p_log.argmax(dim=-1).cpu().tolist())
                ps.extend((torch.sigmoid(s_log.squeeze(-1)) >= 0.5).int().cpu().tolist())
                yd.extend(batch["domain_soft"].argmax(dim=-1).tolist())
                yw.extend(batch["work_soft"].argmax(dim=-1).tolist())
                yp.extend(batch["prio_soft"].argmax(dim=-1).tolist())
                ys.extend((batch["sec_soft"].squeeze(-1) >= 0.5).int().tolist())

        dom_f1 = f1_score(yd, pd, average="macro", zero_division=0)
        wrk_f1 = f1_score(yw, pw, average="macro", zero_division=0)
        pri_acc = accuracy_score(yp, pp)
        sec_f1 = f1_score(ys, ps, zero_division=0)
        composite = 0.40 * dom_f1 + 0.30 * wrk_f1 + 0.15 * pri_acc + 0.15 * sec_f1

        print(
            f"Epoch {epoch:02d}/{args.epochs} | loss={total_loss / max(1, len(train_loader)):.4f} "
            f"| dom_f1={dom_f1:.4f} | wrk_f1={wrk_f1:.4f} | pri_acc={pri_acc:.4f} | sec_f1={sec_f1:.4f} | comp={composite:.4f}"
        )
        if composite > best_score:
            best_score = composite
            best_state_dict = {k: v.cpu().clone() for k, v in model.state_dict().items()}
            epochs_without_improve = 0
        else:
            epochs_without_improve += 1
            if epochs_without_improve >= args.patience:
                print(f"Early stopping at epoch {epoch} (no improvement for {args.patience} epochs).")
                break

    assert best_state_dict is not None
    model.load_state_dict(best_state_dict)
    model.cpu().eval()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    fp32_path = args.out_dir / "triage-student-fp32.onnx"
    int8_path = args.out_dir / "triage-student.onnx"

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

    excluded_nodes = find_head_nodes_to_exclude(fp32_path)
    quantize_dynamic(
        str(fp32_path),
        str(int8_path),
        weight_type=QuantType.QInt8,
        nodes_to_exclude=excluded_nodes,
    )
    fp32_mb = fp32_path.stat().st_size / (1024 * 1024)
    int8_mb = int8_path.stat().st_size / (1024 * 1024)
    print(f"ONNX quantized: FP32={fp32_mb:.1f} MB -> INT8={int8_mb:.1f} MB (kept {len(excluded_nodes)} head nodes FP32).")
    fp32_path.unlink(missing_ok=True)

    # Fit post-hoc Temperature Scaling DIRECTLY on the quantized INT8 ONNX Runtime validation logits.
    int8_session = ort.InferenceSession(str(int8_path), providers=["CPUExecutionProvider"])
    val_d, val_w, val_p, val_s = [], [], [], []
    y_d, y_w, y_p, y_s = [], [], [], []
    for row in val_rows:
        text = format_triage_input(row["title"], row.get("description"), prefix=input_prefix, separator=DEFAULT_INPUT_SEPARATOR)
        enc = tokenizer(text, truncation=True, max_length=args.max_length, return_tensors="np")
        d_log, w_log, p_log, s_log = int8_session.run(
            None,
            {
                "input_ids": enc["input_ids"].astype(np.int64),
                "attention_mask": enc["attention_mask"].astype(np.int64),
            },
        )
        ans = row.get("teacher_answers") or {}
        val_d.append(d_log[0])
        val_w.append(w_log[0])
        val_p.append(p_log[0])
        val_s.append(float(s_log[0][0]))
        y_d.append(int(np.argmax(extract_soft_distribution(ans.get("domain", {}), DOMAIN_LABELS))))
        y_w.append(int(np.argmax(extract_soft_distribution(ans.get("workType", {}), WORK_TYPE_LABELS))))
        y_p.append(int(np.argmax(extract_soft_distribution(ans.get("priority", {}), PRIORITY_LABELS, indexed_keys=True))))
        y_s.append(float(np.clip((ans.get("needsSecurityReview") or {}).get("noul", 0.5), 0.0, 1.0)))

    val_d_arr = np.stack(val_d)
    val_w_arr = np.stack(val_w)
    val_p_arr = np.stack(val_p)
    val_s_arr = np.array(val_s, dtype=np.float32)
    y_d_arr = np.array(y_d, dtype=np.int64)
    y_w_arr = np.array(y_w, dtype=np.int64)
    y_p_arr = np.array(y_p, dtype=np.int64)
    y_s_arr = np.array(y_s, dtype=np.float32)

    int8_val_dom_f1 = f1_score(y_d_arr, val_d_arr.argmax(axis=1), average="macro", zero_division=0)
    int8_val_wrk_f1 = f1_score(y_w_arr, val_w_arr.argmax(axis=1), average="macro", zero_division=0)
    print(f"Post-INT8 Validation F1: Domain={int8_val_dom_f1:.4f}, WorkType={int8_val_wrk_f1:.4f}")

    temperatures = {
        "domain": round(fit_temperature(val_d_arr, y_d_arr), 4),
        "workType": round(fit_temperature(val_w_arr, y_w_arr), 4),
        "priority": round(fit_temperature(val_p_arr, y_p_arr), 4),
        "needsSecurityReview": round(fit_binary_temperature(val_s_arr, y_s_arr), 4),
    }
    print(f"Fitted Post-INT8 temperatures: {temperatures}")

    # Save tokenizer artifact for Microsoft.ML.Tokenizers (.NET).
    tok_tmp = args.out_dir / "_tok_tmp"
    tokenizer.save_pretrained(tok_tmp)
    tokenizer_type = "wordpiece"
    tokenizer_file = "vocab.txt"
    if (tok_tmp / "tokenizer.json").exists():
        tokenizer_type = "sentencepiece-json"
        tokenizer_file = "tokenizer.json"
        shutil.copy2(tok_tmp / tokenizer_file, args.out_dir / tokenizer_file)
    elif (tok_tmp / "sentencepiece.bpe.model").exists():
        tokenizer_type = "sentencepiece"
        tokenizer_file = "sentencepiece.bpe.model"
        shutil.copy2(tok_tmp / tokenizer_file, args.out_dir / tokenizer_file)
    elif (tok_tmp / "vocab.txt").exists():
        shutil.copy2(tok_tmp / "vocab.txt", args.out_dir / "vocab.txt")
    shutil.rmtree(tok_tmp, ignore_errors=True)

    calibration = {
        "modelVersion": "local-onnx-triage-v2",
        "tokenizerType": tokenizer_type,
        "tokenizerFile": tokenizer_file,
        "maxSequenceLength": args.max_length,
        "inputPrefix": input_prefix,
        "inputSeparator": DEFAULT_INPUT_SEPARATOR,
        "addBosEosTokens": True,
        "bosTokenId": int(tokenizer.bos_token_id if tokenizer.bos_token_id is not None else 0),
        "eosTokenId": int(tokenizer.eos_token_id if tokenizer.eos_token_id is not None else 2),
        "domainLabels": DOMAIN_LABELS,
        "workTypeLabels": WORK_TYPE_LABELS,
        "priorityLabels": PRIORITY_LABELS,
        "temperatures": temperatures,
    }
    (args.out_dir / "calibration.json").write_text(json.dumps(calibration, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Exported quantized INT8 model + calibration.json (v2) to {args.out_dir.resolve()}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Train & export distilled Auto-Triage ONNX student (v2).")
    parser.add_argument("--train-file", type=Path, required=True)
    parser.add_argument("--val-file", type=Path, required=True)
    parser.add_argument("--base-model", default="intfloat/multilingual-e5-small")
    parser.add_argument("--input-prefix", default=DEFAULT_INPUT_PREFIX)
    parser.add_argument("--max-length", type=int, default=128)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--epochs", type=int, default=16)
    parser.add_argument("--patience", type=int, default=5)
    parser.add_argument("--lr", type=float, default=2.5e-5)
    parser.add_argument("--head-lr", type=float, default=5e-4)
    parser.add_argument("--alpha", type=float, default=0.5)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out-dir", type=Path, default=Path("ml-models/triage"))
    args = parser.parse_args()
    train_and_export(args)


if __name__ == "__main__":
    main()
