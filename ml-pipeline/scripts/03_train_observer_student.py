#!/usr/bin/env python3
"""
Step 3 — Train & Calibrate the 15-Feature Observer Risk Tabular Student Model (Phase 15.6).

Feature vector order matches `ObserverFeatureExtractor.cs` 1-to-1:
  [0] board_count, [1] open_tasks, [2] overdue_tasks, [3] stalled_tasks, [4] at_risk_tasks,
  [5] overloaded_members, [6] overdue_ratio, [7] stalled_ratio, [8] at_risk_ratio,
  [9] signal_count, [10] total_signal_weight, [11] max_signal_weight,
  [12] critical_signal_count, [13] high_signal_count, [14] medium_signal_count.

Usage:
    python ml-pipeline/scripts/03_train_observer_student.py \
      --train-file ml-pipeline/data/observer_train.jsonl \
      --val-file ml-pipeline/data/observer_val.jsonl \
      --out-dir ml-models/observer
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np
from scipy.optimize import minimize

SEVERITY_LABELS = ["Low", "Medium", "High", "Critical"]
FEATURE_COUNT = 15


def extract_observer_features(state: dict[str, Any]) -> np.ndarray:
    """Exact Python mirror of `ObserverFeatureExtractor.TryExtract` in C#."""
    board_count = max(0, int(state.get("boardCount", 0)))
    open_tasks = max(0, int(state.get("openTasks", 0)))
    overdue_tasks = max(0, int(state.get("overdueTasks", 0)))
    stalled_tasks = max(0, int(state.get("stalledTasks", 0)))
    at_risk_tasks = max(0, int(state.get("atRiskTasks", 0)))
    overloaded_members = max(0, int(state.get("overloadedMembers", 0)))

    denom = float(max(open_tasks, 1))
    overdue_ratio = min(1.0, max(0.0, overdue_tasks / denom))
    stalled_ratio = min(1.0, max(0.0, stalled_tasks / denom))
    at_risk_ratio = min(1.0, max(0.0, at_risk_tasks / denom))

    signals = state.get("signals") or []
    signal_count = len(signals)
    total_weight = 0
    max_weight = 0
    crit_count = 0
    high_count = 0
    med_count = 0

    for sig in signals:
        w = max(0, int(sig.get("weight", 0)))
        total_weight += w
        max_weight = max(max_weight, w)
        sev = str(sig.get("detectedSeverity", "")).lower()
        if sev == "critical":
            crit_count += 1
        elif sev == "high":
            high_count += 1
        elif sev == "medium":
            med_count += 1

    return np.array(
        [
            board_count,
            open_tasks,
            overdue_tasks,
            stalled_tasks,
            at_risk_tasks,
            overloaded_members,
            overdue_ratio,
            stalled_ratio,
            at_risk_ratio,
            signal_count,
            total_weight,
            max_weight,
            crit_count,
            high_count,
            med_count,
        ],
        dtype=np.float32,
    )


def load_dataset(path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    xs, sev_softs, alert_softs, domino_softs = [], [], [], []
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            row = json.loads(line)
            xs.append(extract_observer_features(row["state"]))
            ans = row.get("teacher_answers") or {}
            sev_map = (ans.get("severity") or {}).get("probabilities") or {}
            sev_vec = np.array([float(sev_map.get(str(i), 0.0)) for i in range(len(SEVERITY_LABELS))], dtype=np.float32)
            sev_vec = sev_vec / sev_vec.sum() if sev_vec.sum() > 0 else np.full(len(SEVERITY_LABELS), 0.25, dtype=np.float32)
            sev_softs.append(sev_vec)
            alert_softs.append(float(np.clip((ans.get("immediateAlert") or {}).get("noul", 0.5), 0.0, 1.0)))
            domino_softs.append(float(np.clip((ans.get("dominoRisk") or {}).get("noul", 0.5), 0.0, 1.0)))

    return (
        np.stack(xs),
        np.stack(sev_softs),
        np.array(alert_softs, dtype=np.float32),
        np.array(domino_softs, dtype=np.float32),
    )


def fit_temp(logits: np.ndarray, hard: np.ndarray) -> float:
    def nll(t_arr: np.ndarray) -> float:
        t = float(np.clip(t_arr[0], 0.05, 20.0))
        s = logits / t
        s -= s.max(axis=1, keepdims=True)
        lp = s - np.log(np.exp(s).sum(axis=1, keepdims=True))
        return float(-lp[np.arange(len(hard)), hard].mean())

    return float(np.clip(minimize(nll, x0=np.array([1.0]), method="Nelder-Mead").x[0], 0.05, 20.0))


def fit_bin_temp(logits: np.ndarray, targets: np.ndarray) -> float:
    def bce(t_arr: np.ndarray) -> float:
        t = float(np.clip(t_arr[0], 0.05, 20.0))
        p = 1.0 / (1.0 + np.exp(-np.clip(logits / t, -30.0, 30.0)))
        eps = 1e-7
        return float(-(targets * np.log(p + eps) + (1.0 - targets) * np.log(1.0 - p + eps)).mean())

    return float(np.clip(minimize(bce, x0=np.array([1.0]), method="Nelder-Mead").x[0], 0.05, 20.0))


def train_and_export(args: argparse.Namespace) -> None:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F

    x_train, sev_train, alert_train, domino_train = load_dataset(args.train_file)
    x_val, sev_val, alert_val, domino_val = load_dataset(args.val_file)

    mean = x_train.mean(axis=0, keepdims=True)
    std = np.where(x_train.std(axis=0, keepdims=True) < 1e-6, 1.0, x_train.std(axis=0, keepdims=True))

    class ObserverTabularStudent(nn.Module):
        def __init__(self, feat_mean: np.ndarray, feat_std: np.ndarray) -> None:
            super().__init__()
            self.register_buffer("feat_mean", torch.tensor(feat_mean, dtype=torch.float32))
            self.register_buffer("feat_std", torch.tensor(feat_std, dtype=torch.float32))
            self.net = nn.Sequential(
                nn.Linear(FEATURE_COUNT, 64),
                nn.ReLU(),
                nn.Dropout(0.1),
                nn.Linear(64, 32),
                nn.ReLU(),
            )
            self.severity_head = nn.Linear(32, len(SEVERITY_LABELS))
            self.alert_head = nn.Linear(32, 1)
            self.domino_head = nn.Linear(32, 1)

        def forward(self, features: torch.Tensor):
            norm = (features - self.feat_mean) / self.feat_std
            h = self.net(norm)
            return self.severity_head(h), self.alert_head(h), self.domino_head(h)

    model = ObserverTabularStudent(mean, std)
    optimizer = torch.optim.AdamW(model.parameters(), lr=1e-3, weight_decay=1e-3)

    tx = torch.tensor(x_train)
    t_sev = torch.tensor(sev_train)
    t_alert = torch.tensor(alert_train).unsqueeze(-1)
    t_domino = torch.tensor(domino_train).unsqueeze(-1)

    for epoch in range(1, args.epochs + 1):
        model.train()
        optimizer.zero_grad()
        sev_log, alert_log, domino_log = model(tx)
        kl = F.kl_div(F.log_softmax(sev_log, dim=-1), t_sev, reduction="batchmean")
        ce = F.cross_entropy(sev_log, t_sev.argmax(dim=-1))
        loss = (
            0.6 * kl
            + 0.4 * ce
            + F.binary_cross_entropy_with_logits(alert_log, t_alert)
            + F.binary_cross_entropy_with_logits(domino_log, t_domino)
        )
        loss.backward()
        optimizer.step()
        if epoch % 20 == 0 or epoch == args.epochs:
            print(f"Epoch {epoch}/{args.epochs} — loss: {float(loss.item()):.4f}")

    model.eval()
    with torch.no_grad():
        v_sev, v_alert, v_domino = model(torch.tensor(x_val))
        temperatures = {
            "severity": round(fit_temp(v_sev.numpy(), sev_val.argmax(axis=1)), 4),
            "immediateAlert": round(fit_bin_temp(v_alert.squeeze(-1).numpy(), (alert_val >= 0.5).astype(np.float32)), 4),
            "dominoRisk": round(fit_bin_temp(v_domino.squeeze(-1).numpy(), (domino_val >= 0.5).astype(np.float32)), 4),
        }

    args.out_dir.mkdir(parents=True, exist_ok=True)
    onnx_path = args.out_dir / "observer-risk-student.onnx"
    torch.onnx.export(
        model,
        (torch.zeros((1, FEATURE_COUNT), dtype=torch.float32),),
        str(onnx_path),
        input_names=["features"],
        output_names=["severity_logits", "immediate_alert_logit", "domino_risk_logit"],
        dynamic_axes={"features": {0: "batch"}},
        opset_version=17,
        dynamo=False,
    )

    calibration = {
        "modelVersion": "local-onnx-observer-v1",
        "severityLabels": SEVERITY_LABELS,
        "temperatures": temperatures,
    }
    (args.out_dir / "calibration.json").write_text(json.dumps(calibration, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Exported Observer tabular ONNX model ({onnx_path.stat().st_size // 1024} KB) to {args.out_dir.resolve()}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Train & export 15-feature Observer Risk ONNX student.")
    parser.add_argument("--train-file", type=Path, required=True)
    parser.add_argument("--val-file", type=Path, required=True)
    parser.add_argument("--epochs", type=int, default=120)
    parser.add_argument("--out-dir", type=Path, default=Path("ml-models/observer"))
    args = parser.parse_args()
    train_and_export(args)


if __name__ == "__main__":
    main()
