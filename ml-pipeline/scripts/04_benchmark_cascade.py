#!/usr/bin/env python3
"""
Step 4 — Academic Evaluation Benchmark: LocalOnly vs Cloud (Jev 1.13) vs Model Cascading
(Phase 15.6 v2 — Single-Head vs Multi-Head Gate + Per-Class Domain F1 + Observer 3-Head Report).

Usage:
    python ml-pipeline/scripts/04_benchmark_cascade.py \
      --gold-test ml-pipeline/data/triage_gold_test.jsonl \
      --model-dir ml-models/triage \
      --observer-gold ml-pipeline/data/observer_gold_test.jsonl \
      --observer-model-dir ml-models/observer
"""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path
from typing import Any

import numpy as np
from sklearn.metrics import accuracy_score, brier_score_loss, f1_score

DOMAIN_LABELS = ["Backend", "Frontend", "DevOps", "Database", "Mobile", "UI/UX", "QA/Testing"]
WORK_TYPE_LABELS = ["Feature", "Bug", "Refactor", "TechDebt", "Security", "Documentation"]
PRIORITY_LABELS = ["Low", "Medium", "High", "Urgent"]
SEVERITY_LABELS = ["Low", "Medium", "High", "Critical"]


def format_triage_input(title: str, description: str | None, prefix: str, separator: str) -> str:
    clean_title = (title or "").strip()
    clean_desc = (description or "").strip()
    if not clean_desc:
        body = clean_title
    elif not clean_title:
        body = clean_desc
    else:
        body = f"{clean_title}{separator}{clean_desc}"
    return f"{prefix}{body}" if prefix else body


def softmax_with_temp(logits: np.ndarray, temperature: float) -> np.ndarray:
    scaled = logits / max(temperature, 0.05)
    scaled = scaled - np.max(scaled)
    exp = np.exp(scaled)
    return exp / np.sum(exp)


def sigmoid_with_temp(logit: float, temperature: float) -> float:
    z = float(np.clip(logit / max(temperature, 0.05), -30.0, 30.0))
    return float(1.0 / (1.0 + np.exp(-z)))


def compute_ece(confidences: np.ndarray, correct: np.ndarray, n_bins: int = 10) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(confidences)
    if n == 0:
        return 0.0
    for i in range(n_bins):
        lo, hi = bins[i], bins[i + 1]
        mask = (confidences > lo) & (confidences <= hi) if i > 0 else (confidences >= lo) & (confidences <= hi)
        count = int(mask.sum())
        if count > 0:
            ece += (count / n) * abs(float(correct[mask].mean()) - float(confidences[mask].mean()))
    return float(ece)


def load_jsonl(path: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def extract_observer_features(state: dict[str, Any]) -> np.ndarray:
    board_count = max(0, int(state.get("boardCount", 0)))
    open_tasks = max(0, int(state.get("openTasks", 0)))
    overdue_tasks = max(0, int(state.get("overdueTasks", 0)))
    stalled_tasks = max(0, int(state.get("stalledTasks", 0)))
    at_risk_tasks = max(0, int(state.get("atRiskTasks", 0)))
    overloaded_members = max(0, int(state.get("overloadedMembers", 0)))
    denom = float(max(open_tasks, 1))
    signals = state.get("signals") or []
    total_w = sum(max(0, int(s.get("weight", 0))) for s in signals)
    max_w = max((max(0, int(s.get("weight", 0))) for s in signals), default=0)
    crit = sum(1 for s in signals if str(s.get("detectedSeverity", "")).lower() == "critical")
    high = sum(1 for s in signals if str(s.get("detectedSeverity", "")).lower() == "high")
    med = sum(1 for s in signals if str(s.get("detectedSeverity", "")).lower() == "medium")
    return np.array(
        [
            board_count, open_tasks, overdue_tasks, stalled_tasks, at_risk_tasks, overloaded_members,
            min(1.0, overdue_tasks / denom), min(1.0, stalled_tasks / denom), min(1.0, at_risk_tasks / denom),
            len(signals), total_w, max_w, crit, high, med,
        ],
        dtype=np.float32,
    )


def run_benchmark(
    gold_path: Path,
    model_dir: Path,
    thresholds: list[float],
    base_model: str,
    observer_gold: Path | None,
    observer_model_dir: Path | None,
) -> None:
    import onnxruntime as ort
    from transformers import AutoTokenizer

    rows = load_jsonl(gold_path)
    calibration = json.loads((model_dir / "calibration.json").read_text(encoding="utf-8"))
    temps = calibration.get("temperatures") or {}
    max_len = int(calibration.get("maxSequenceLength", 128))
    input_prefix = str(calibration.get("inputPrefix", ""))
    input_sep = str(calibration.get("inputSeparator", "\n"))

    tokenizer = AutoTokenizer.from_pretrained(base_model)
    session = ort.InferenceSession(str(model_dir / "triage-student.onnx"), providers=["CPUExecutionProvider"])

    y_domain, y_work, y_prio, y_sec = [], [], [], []
    cloud_domain, cloud_work, cloud_prio, cloud_sec, cloud_conf, cloud_lat, cloud_cost = [], [], [], [], [], [], []
    local_domain, local_work, local_prio, local_sec, local_d_conf, local_w_conf, local_lat = [], [], [], [], [], [], []

    for row in rows:
        t_ans = row.get("teacher_answers") or {}
        c_dom = (t_ans.get("domain") or {}).get("choice", DOMAIN_LABELS[0])
        c_wrk = (t_ans.get("workType") or {}).get("choice", WORK_TYPE_LABELS[0])
        c_pri_idx = int(round(float((t_ans.get("priority") or {}).get("score", 1.0))))
        c_pri = PRIORITY_LABELS[max(0, min(len(PRIORITY_LABELS) - 1, c_pri_idx))]
        c_sec_val = int(float((t_ans.get("needsSecurityReview") or {}).get("noul", 0.0)) >= 0.5)

        y_domain.append(row.get("gold_domain", c_dom))
        y_work.append(row.get("gold_workType", c_wrk))
        y_prio.append(row.get("gold_priority", c_pri))
        y_sec.append(int(row.get("gold_needsSecurityReview", c_sec_val)))

        cloud_domain.append(c_dom)
        cloud_work.append(c_wrk)
        cloud_prio.append(c_pri)
        cloud_sec.append(c_sec_val)
        cloud_conf.append(float((t_ans.get("domain") or {}).get("confidence", 0.0)))
        cloud_lat.append(float(row.get("teacher_latency_ms", 623.0)))
        cloud_cost.append(float((row.get("teacher_usage") or {}).get("cost", 0.00003)))

        text = format_triage_input(row["title"], row.get("description"), input_prefix, input_sep)
        enc = tokenizer(text, truncation=True, max_length=max_len, return_tensors="np")
        t0 = time.perf_counter()
        d_log, w_log, p_log, s_log = session.run(
            None,
            {
                "input_ids": enc["input_ids"].astype(np.int64),
                "attention_mask": enc["attention_mask"].astype(np.int64),
            },
        )
        local_lat.append((time.perf_counter() - t0) * 1000.0)

        d_probs = softmax_with_temp(d_log[0], float(temps.get("domain", 1.0)))
        w_probs = softmax_with_temp(w_log[0], float(temps.get("workType", 1.0)))
        p_probs = softmax_with_temp(p_log[0], float(temps.get("priority", 1.0)))
        s_prob = sigmoid_with_temp(float(s_log[0][0]), float(temps.get("needsSecurityReview", 1.0)))

        local_domain.append(DOMAIN_LABELS[int(np.argmax(d_probs))])
        local_work.append(WORK_TYPE_LABELS[int(np.argmax(w_probs))])
        local_prio.append(PRIORITY_LABELS[int(np.argmax(p_probs))])
        local_sec.append(int(s_prob >= 0.5))
        local_d_conf.append(float(np.max(d_probs)))
        local_w_conf.append(float(np.max(w_probs)))

    avg_cloud_cost = float(np.mean(cloud_cost)) if cloud_cost else 0.00003

    def summarize(name: str, dom, wrk, pri, sec, conf, lats, escalation_rate: float) -> str:
        dom_f1 = f1_score(y_domain, dom, average="macro", zero_division=0)
        wrk_f1 = f1_score(y_work, wrk, average="macro", zero_division=0)
        pri_acc = accuracy_score(y_prio, pri)
        sec_f1 = f1_score(y_sec, sec, zero_division=0)
        ece = compute_ece(np.array(conf), np.array([a == b for a, b in zip(dom, y_domain)], dtype=np.float32))
        p50, p95 = np.percentile(lats, [50, 95])
        cost_100k = escalation_rate * 100_000 * avg_cloud_cost
        return (
            f"| `{name}` | {dom_f1:.3f} | {wrk_f1:.3f} | {pri_acc:.3f} | {sec_f1:.3f} "
            f"| {ece:.4f} | `{p50:.1f}ms / {p95:.1f}ms` | `{escalation_rate * 100:.1f}%` | `${cost_100k:.2f}` |"
        )

    print(f"### Triage Benchmark ({calibration.get('modelVersion', 'unknown')}, prefix={input_prefix!r}, n={len(rows)})\n")
    print("| Cấu hình | Domain Macro-F1 | WorkType Macro-F1 | Priority Acc | Security F1 | ECE | Latency P50 / P95 | Escalation | Cost / 100k |")
    print("|---|:-:|:-:|:-:|:-:|:-:|:-:|:-:|:-:|")
    print(summarize("Cloud (Jev 1.13 Only)", cloud_domain, cloud_work, cloud_prio, cloud_sec, cloud_conf, cloud_lat, 1.0))
    print(summarize("LocalOnly (Student INT8)", local_domain, local_work, local_prio, local_sec, local_d_conf, local_lat, 0.0))

    for gate_name, conf_vec in [
        ("Single-Head", local_d_conf),
        ("Multi-Head min(dom,wrk)", [min(d, w) for d, w in zip(local_d_conf, local_w_conf)]),
    ]:
        for tau in thresholds:
            c_dom, c_wrk, c_pri, c_sec, c_conf, c_lats = [], [], [], [], [], []
            escalated = 0
            for i in range(len(rows)):
                if conf_vec[i] >= tau:
                    c_dom.append(local_domain[i])
                    c_wrk.append(local_work[i])
                    c_pri.append(local_prio[i])
                    c_sec.append(local_sec[i])
                    c_conf.append(local_d_conf[i])
                    c_lats.append(local_lat[i])
                else:
                    escalated += 1
                    c_dom.append(cloud_domain[i])
                    c_wrk.append(cloud_work[i])
                    c_pri.append(cloud_prio[i])
                    c_sec.append(cloud_sec[i])
                    c_conf.append(cloud_conf[i])
                    c_lats.append(local_lat[i] + cloud_lat[i])
            print(summarize(f"Cascade {gate_name} (τ={tau:.2f})", c_dom, c_wrk, c_pri, c_sec, c_conf, c_lats, escalated / max(1, len(rows))))

    per_class = f1_score(y_domain, local_domain, labels=DOMAIN_LABELS, average=None, zero_division=0)
    print("\n### LocalOnly Per-Class Domain F1\n")
    print("| Domain | LocalOnly F1 |")
    print("|---|:-:|")
    for lbl, score in zip(DOMAIN_LABELS, per_class):
        print(f"| `{lbl}` | {score:.3f} |")

    if observer_gold and observer_gold.exists() and observer_model_dir and (observer_model_dir / "observer-risk-student.onnx").exists():
        obs_rows = load_jsonl(observer_gold)
        obs_cal = json.loads((observer_model_dir / "calibration.json").read_text(encoding="utf-8"))
        obs_temps = obs_cal.get("temperatures") or {}
        obs_sess = ort.InferenceSession(str(observer_model_dir / "observer-risk-student.onnx"), providers=["CPUExecutionProvider"])

        xs = np.stack([extract_observer_features(r["state"]) for r in obs_rows]).astype(np.float32)
        t0 = time.perf_counter()
        s_log, a_log, d_log = obs_sess.run(None, {"features": xs})
        obs_ms = (time.perf_counter() - t0) * 1000.0 / max(1, len(obs_rows))

        p_sev = np.stack([softmax_with_temp(row, float(obs_temps.get("severity", 1.0))) for row in s_log])
        p_al = np.array([sigmoid_with_temp(float(v), float(obs_temps.get("immediateAlert", 1.0))) for v in a_log.squeeze(-1)])
        p_dm = np.array([sigmoid_with_temp(float(v), float(obs_temps.get("dominoRisk", 1.0))) for v in d_log.squeeze(-1)])

        y_sev = np.array([max(0, min(3, int(round(float(((r.get("teacher_answers") or {}).get("severity") or {}).get("score", 1.0)))))) for r in obs_rows])
        y_al_soft = np.array([float(np.clip(((r.get("teacher_answers") or {}).get("immediateAlert") or {}).get("noul", 0.5), 0.0, 1.0)) for r in obs_rows])
        y_dm_soft = np.array([float(np.clip(((r.get("teacher_answers") or {}).get("dominoRisk") or {}).get("noul", 0.5), 0.0, 1.0)) for r in obs_rows])

        print(f"\n### Observer Risk 3-Head Benchmark ({obs_cal.get('modelVersion', 'unknown')}, n={len(obs_rows)}, avg={obs_ms:.2f}ms/sample)\n")
        print(f"- **Severity Macro-F1:** `{f1_score(y_sev, p_sev.argmax(axis=1), average='macro', zero_division=0):.4f}` | **ECE:** `{compute_ece(p_sev.max(axis=1), (p_sev.argmax(axis=1) == y_sev).astype(np.float32)):.4f}`")
        print(f"- **ImmediateAlert F1:** `{f1_score((y_al_soft >= 0.5).astype(int), (p_al >= 0.5).astype(int), zero_division=0):.4f}` | **Brier:** `{brier_score_loss((y_al_soft >= 0.5).astype(int), p_al):.4f}` | **Soft-MAE:** `{float(np.mean(np.abs(p_al - y_al_soft))):.4f}`")
        print(f"- **DominoRisk F1:** `{f1_score((y_dm_soft >= 0.5).astype(int), (p_dm >= 0.5).astype(int), zero_division=0):.4f}` | **Brier:** `{brier_score_loss((y_dm_soft >= 0.5).astype(int), p_dm):.4f}` | **Soft-MAE:** `{float(np.mean(np.abs(p_dm - y_dm_soft))):.4f}`")


def main() -> None:
    parser = argparse.ArgumentParser(description="Benchmark LocalOnly vs Cloud vs Model Cascading (v2).")
    parser.add_argument("--gold-test", type=Path, required=True)
    parser.add_argument("--model-dir", type=Path, default=Path("ml-models/triage"))
    parser.add_argument("--observer-gold", type=Path, default=Path("ml-pipeline/data/observer_gold_test.jsonl"))
    parser.add_argument("--observer-model-dir", type=Path, default=Path("ml-models/observer"))
    parser.add_argument("--base-model", default="intfloat/multilingual-e5-small")
    parser.add_argument("--thresholds", type=float, nargs="+", default=[0.75, 0.80, 0.85, 0.90])
    args = parser.parse_args()
    run_benchmark(args.gold_test, args.model_dir, args.thresholds, args.base_model, args.observer_gold, args.observer_model_dir)


if __name__ == "__main__":
    main()
