#!/usr/bin/env python3
"""
Step 3 — Train & Calibrate the 15-Feature Observer Risk LightGBM ONNX Student Model (Phase 15.6 v2).

v2 Improvements over v1:
  - Replaces the 2-layer z-score MLP with 3 LightGBM GBDT classifiers trained with exact soft-target
    Knowledge Distillation (sample-weighted expansion equivalent to alpha*KL + (1-alpha)*CE for severity,
    and exact soft-target BCE for immediateAlert & dominoRisk) — resistant to OOD extrapolation on large
    workspaces (60–220+ open tasks).
  - Exports all 3 LightGBM raw-margin trees and merges them into ONE backward-compatible ONNX graph
    (`observer-risk-student.onnx`) with input `features [batch, 15]` and 3 float32 logit outputs:
      * `severity_logits`       [batch, 4]
      * `immediate_alert_logit` [batch, 1]
      * `domino_risk_logit`     [batch, 1]
  - Soft-target BCE temperature calibration for binary `noul` heads (`T >= 0.25`) to prevent v1 saturation.
  - Verifies exact LightGBM-vs-ONNX numeric parity (`max_abs_diff < 1e-4`) and reports full 3-head metrics.

Usage:
    python ml-pipeline/scripts/03_train_observer_student.py \
      --train-file ml-pipeline/data/observer_train.jsonl \
      --val-file ml-pipeline/data/observer_val.jsonl \
      --test-file ml-pipeline/data/observer_gold_test.jsonl \
      --out-dir ml-models/observer
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path
from typing import Any

import numpy as np
from scipy.optimize import minimize
from sklearn.metrics import brier_score_loss, f1_score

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


def expand_multiclass_soft_targets(
    x: np.ndarray,
    soft_probs: np.ndarray,
    alpha: float = 0.6,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """
    Exact mathematical equivalence to `alpha * KL(p_teacher || p_student) + (1 - alpha) * CE(y_hard, p_student)`
    for native LightGBM `objective='multiclass'` via sample-weighted class expansion.
    """
    xs_out, ys_out, ws_out = [], [], []
    num_classes = soft_probs.shape[1]
    hard = soft_probs.argmax(axis=1)
    for i in range(len(x)):
        for c in range(num_classes):
            w = alpha * float(soft_probs[i, c]) + (1.0 - alpha) * (1.0 if hard[i] == c else 0.0)
            if w > 1e-4:
                xs_out.append(x[i])
                ys_out.append(c)
                ws_out.append(w)
    return np.stack(xs_out), np.array(ys_out, dtype=np.int32), np.array(ws_out, dtype=np.float32)


def expand_binary_soft_targets(x: np.ndarray, soft_p: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Exact mathematical equivalence to soft-target BCE for native LightGBM `objective='binary'`."""
    xs_out, ys_out, ws_out = [], [], []
    for i in range(len(x)):
        p = float(np.clip(soft_p[i], 1e-4, 1.0 - 1e-4))
        xs_out.append(x[i]); ys_out.append(1); ws_out.append(p)
        xs_out.append(x[i]); ys_out.append(0); ws_out.append(1.0 - p)
    return np.stack(xs_out), np.array(ys_out, dtype=np.int32), np.array(ws_out, dtype=np.float32)


def softmax_np(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    s = logits / max(temperature, 0.05)
    s -= s.max(axis=-1, keepdims=True)
    e = np.exp(s)
    return e / e.sum(axis=-1, keepdims=True)


def sigmoid_np(logits: np.ndarray, temperature: float = 1.0) -> np.ndarray:
    z = np.clip(logits / max(temperature, 0.05), -30.0, 30.0)
    return 1.0 / (1.0 + np.exp(-z))


def compute_ece(confidences: np.ndarray, correct: np.ndarray, n_bins: int = 10) -> float:
    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = max(1, len(confidences))
    for i in range(n_bins):
        lo, hi = bins[i], bins[i + 1]
        mask = (confidences > lo) & (confidences <= hi) if i > 0 else (confidences >= lo) & (confidences <= hi)
        cnt = int(mask.sum())
        if cnt > 0:
            ece += (cnt / n) * abs(float(correct[mask].mean()) - float(confidences[mask].mean()))
    return float(ece)


def fit_temp(logits: np.ndarray, hard: np.ndarray, min_temp: float = 0.20) -> float:
    def nll(t_arr: np.ndarray) -> float:
        t = float(np.clip(t_arr[0], min_temp, 10.0))
        s = logits / t
        s -= s.max(axis=1, keepdims=True)
        lp = s - np.log(np.exp(s).sum(axis=1, keepdims=True))
        return float(-lp[np.arange(len(hard)), hard].mean())

    return float(np.clip(minimize(nll, x0=np.array([1.0]), method="Nelder-Mead").x[0], min_temp, 10.0))


def fit_soft_bin_temp(logits: np.ndarray, soft_targets: np.ndarray, min_temp: float = 0.25) -> float:
    """Fits binary temperature against continuous Teacher `noul` probabilities to avoid 0/1 saturation."""
    def bce(t_arr: np.ndarray) -> float:
        t = float(np.clip(t_arr[0], min_temp, 10.0))
        p = sigmoid_np(logits, t)
        eps = 1e-7
        return float(-(soft_targets * np.log(p + eps) + (1.0 - soft_targets) * np.log(1.0 - p + eps)).mean())

    return float(np.clip(minimize(bce, x0=np.array([1.0]), method="Nelder-Mead").x[0], min_temp, 10.0))


def _export_lgbm_prob_onnx(clf: Any, target_opset: int = 15):
    from onnxmltools.convert import convert_lightgbm
    from onnxmltools.convert.common.data_types import FloatTensorType

    return convert_lightgbm(
        clf,
        initial_types=[("features", FloatTensorType([None, FEATURE_COUNT]))],
        target_opset=target_opset,
        zipmap=False,
    )


def merge_three_lgbm_onnx_models(sev_model, alert_model, domino_model, out_path: Path) -> None:
    """
    Merges 3 LightGBM ONNX graphs (`zipmap=False`) into one ONNX model sharing input `features [batch, 15]`
    and emitting calibrated-ready float32 logits:
      * `severity_logits` [batch, 4] = log(clip(p, 1e-7, 1-1e-7))  (exact shift-invariant softmax logits)
      * `immediate_alert_logit` [batch, 1] = log(p1) - log(p0)     (exact binary log-odds logit)
      * `domino_risk_logit` [batch, 1] = log(p1) - log(p0)         (exact binary log-odds logit)
    """
    import onnx
    from onnx import TensorProto, helper

    merged_nodes = []
    merged_inits = []
    opset_map: dict[str, int] = {"": 15}

    def _add_prefixed(sub_model, prefix: str) -> str:
        """Prefixes all internal tensors/nodes, wires input to 'features', and returns the probabilities tensor name."""
        for op in sub_model.opset_import:
            dom = op.domain or ""
            opset_map[dom] = max(opset_map.get(dom, 0), int(op.version))

        orig_input = sub_model.graph.input[0].name
        prob_out = sub_model.graph.output[1].name

        rename = {orig_input: "features"}
        for init in sub_model.graph.initializer:
            rename[init.name] = f"{prefix}_{init.name}"
        for node in sub_model.graph.node:
            for out_name in node.output:
                if out_name:
                    rename[out_name] = f"{prefix}_{out_name}"

        for init in sub_model.graph.initializer:
            new_init = onnx.TensorProto()
            new_init.CopyFrom(init)
            new_init.name = rename[init.name]
            merged_inits.append(new_init)

        for idx, node in enumerate(sub_model.graph.node):
            new_node = onnx.NodeProto()
            new_node.CopyFrom(node)
            new_node.name = f"{prefix}_{node.name or idx}"
            new_node.ClearField("input")
            new_node.input.extend([rename.get(x, f"{prefix}_{x}") if x else "" for x in node.input])
            new_node.ClearField("output")
            new_node.output.extend([rename.get(y, f"{prefix}_{y}") if y else "" for y in node.output])
            merged_nodes.append(new_node)

        return rename[prob_out]

    sev_prob = _add_prefixed(sev_model, "sev")
    alert_prob = _add_prefixed(alert_model, "alert")
    domino_prob = _add_prefixed(domino_model, "domino")

    merged_inits.extend(
        [
            helper.make_tensor("clip_min", TensorProto.FLOAT, [], [1e-7]),
            helper.make_tensor("clip_max", TensorProto.FLOAT, [], [1.0 - 1e-7]),
            helper.make_tensor("slice_s0", TensorProto.INT64, [1], [0]),
            helper.make_tensor("slice_e0", TensorProto.INT64, [1], [1]),
            helper.make_tensor("slice_s1", TensorProto.INT64, [1], [1]),
            helper.make_tensor("slice_e1", TensorProto.INT64, [1], [2]),
            helper.make_tensor("slice_axes", TensorProto.INT64, [1], [1]),
        ]
    )

    # Severity: log(clip(p)) -> [batch, 4] (exact up to additive constant; SoftmaxWithTemperature is shift-invariant)
    merged_nodes.append(helper.make_node("Clip", [sev_prob, "clip_min", "clip_max"], ["sev_clipped"], name="clip_sev"))
    merged_nodes.append(helper.make_node("Log", ["sev_clipped"], ["severity_logits"], name="out_severity"))

    # Binary heads: logit = log(p1) - log(p0) -> [batch, 1]
    for prefix, prob_name, out_name in [
        ("alert", alert_prob, "immediate_alert_logit"),
        ("domino", domino_prob, "domino_risk_logit"),
    ]:
        clipped = f"{prefix}_clipped"
        p0, p1 = f"{prefix}_p0", f"{prefix}_p1"
        l0, l1 = f"{prefix}_l0", f"{prefix}_l1"
        merged_nodes.append(helper.make_node("Clip", [prob_name, "clip_min", "clip_max"], [clipped], name=f"clip_{prefix}"))
        merged_nodes.append(helper.make_node("Slice", [clipped, "slice_s0", "slice_e0", "slice_axes"], [p0], name=f"slice0_{prefix}"))
        merged_nodes.append(helper.make_node("Slice", [clipped, "slice_s1", "slice_e1", "slice_axes"], [p1], name=f"slice1_{prefix}"))
        merged_nodes.append(helper.make_node("Log", [p0], [l0], name=f"log0_{prefix}"))
        merged_nodes.append(helper.make_node("Log", [p1], [l1], name=f"log1_{prefix}"))
        merged_nodes.append(helper.make_node("Sub", [l1, l0], [out_name], name=f"out_{prefix}"))

    graph = helper.make_graph(
        nodes=merged_nodes,
        name="ObserverRiskLightGbmStudentV2",
        inputs=[helper.make_tensor_value_info("features", TensorProto.FLOAT, ["batch", FEATURE_COUNT])],
        outputs=[
            helper.make_tensor_value_info("severity_logits", TensorProto.FLOAT, ["batch", len(SEVERITY_LABELS)]),
            helper.make_tensor_value_info("immediate_alert_logit", TensorProto.FLOAT, ["batch", 1]),
            helper.make_tensor_value_info("domino_risk_logit", TensorProto.FLOAT, ["batch", 1]),
        ],
        initializer=merged_inits,
    )

    opset_imports = [helper.make_opsetid(dom, ver) for dom, ver in opset_map.items()]
    ir_ver = max(int(sev_model.ir_version), int(alert_model.ir_version), int(domino_model.ir_version), 8)
    combined = helper.make_model(graph, opset_imports=opset_imports, ir_version=ir_ver)
    onnx.checker.check_model(combined)
    onnx.save(combined, str(out_path))


def train_and_export(args: argparse.Namespace) -> None:
    import lightgbm as lgb
    import onnxruntime as ort

    x_train, sev_train, alert_train, domino_train = load_dataset(args.train_file)
    x_val, sev_val, alert_val, domino_val = load_dataset(args.val_file)

    # 1. Severity 4-class LightGBM with exact soft-target KD expansion
    x_s_tr, y_s_tr, w_s_tr = expand_multiclass_soft_targets(x_train, sev_train, alpha=args.alpha)
    x_s_va, y_s_va, w_s_va = expand_multiclass_soft_targets(x_val, sev_val, alpha=args.alpha)
    sev_clf = lgb.LGBMClassifier(
        objective="multiclass",
        num_class=len(SEVERITY_LABELS),
        n_estimators=400,
        learning_rate=0.04,
        num_leaves=15,
        min_child_samples=15,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_alpha=0.1,
        reg_lambda=1.0,
        random_state=args.seed,
        verbose=-1,
    )
    sev_clf.fit(
        x_s_tr,
        y_s_tr,
        sample_weight=w_s_tr,
        eval_set=[(x_s_va, y_s_va)],
        eval_sample_weight=[w_s_va],
        callbacks=[lgb.early_stopping(35, verbose=False)],
    )

    # 2. ImmediateAlert binary LightGBM with soft-target BCE expansion
    x_a_tr, y_a_tr, w_a_tr = expand_binary_soft_targets(x_train, alert_train)
    x_a_va, y_a_va, w_a_va = expand_binary_soft_targets(x_val, alert_val)
    alert_clf = lgb.LGBMClassifier(
        objective="binary",
        n_estimators=350,
        learning_rate=0.04,
        num_leaves=15,
        min_child_samples=15,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_alpha=0.1,
        reg_lambda=1.0,
        random_state=args.seed + 1,
        verbose=-1,
    )
    alert_clf.fit(
        x_a_tr,
        y_a_tr,
        sample_weight=w_a_tr,
        eval_set=[(x_a_va, y_a_va)],
        eval_sample_weight=[w_a_va],
        callbacks=[lgb.early_stopping(35, verbose=False)],
    )

    # 3. DominoRisk binary LightGBM with soft-target BCE expansion
    x_d_tr, y_d_tr, w_d_tr = expand_binary_soft_targets(x_train, domino_train)
    x_d_va, y_d_va, w_d_va = expand_binary_soft_targets(x_val, domino_val)
    domino_clf = lgb.LGBMClassifier(
        objective="binary",
        n_estimators=350,
        learning_rate=0.04,
        num_leaves=15,
        min_child_samples=15,
        subsample=0.85,
        colsample_bytree=0.85,
        reg_alpha=0.1,
        reg_lambda=1.0,
        random_state=args.seed + 2,
        verbose=-1,
    )
    domino_clf.fit(
        x_d_tr,
        y_d_tr,
        sample_weight=w_d_tr,
        eval_set=[(x_d_va, y_d_va)],
        eval_sample_weight=[w_d_va],
        callbacks=[lgb.early_stopping(35, verbose=False)],
    )

    # Merge 3 LightGBM ONNX models into ONE file first, then calibrate on ONNX Runtime logits!
    args.out_dir.mkdir(parents=True, exist_ok=True)
    onnx_path = args.out_dir / "observer-risk-student.onnx"
    # Remove any legacy external .onnx.data artifact from v1 PyTorch export if present.
    (args.out_dir / "observer-risk-student.onnx.data").unlink(missing_ok=True)

    merge_three_lgbm_onnx_models(
        _export_lgbm_prob_onnx(sev_clf),
        _export_lgbm_prob_onnx(alert_clf),
        _export_lgbm_prob_onnx(domino_clf),
        onnx_path,
    )

    # Verify strict LightGBM vs ONNX Runtime probability parity
    sess = ort.InferenceSession(str(onnx_path), providers=["CPUExecutionProvider"])
    v_sev_onnx, v_alert_onnx, v_domino_onnx = sess.run(None, {"features": x_val.astype(np.float32)})
    max_diff_sev = float(np.max(np.abs(softmax_np(v_sev_onnx, 1.0) - sev_clf.predict_proba(x_val))))
    max_diff_alert = float(np.max(np.abs(sigmoid_np(v_alert_onnx.squeeze(-1), 1.0) - alert_clf.predict_proba(x_val)[:, 1])))
    max_diff_domino = float(np.max(np.abs(sigmoid_np(v_domino_onnx.squeeze(-1), 1.0) - domino_clf.predict_proba(x_val)[:, 1])))
    print(f"ONNX vs LightGBM max_prob_diff: sev={max_diff_sev:.2e}, alert={max_diff_alert:.2e}, domino={max_diff_domino:.2e}")
    assert max(max_diff_sev, max_diff_alert, max_diff_domino) < 1e-4, "ONNX parity check failed!"

    temperatures = {
        "severity": round(fit_temp(v_sev_onnx, sev_val.argmax(axis=1), min_temp=0.20), 4),
        "immediateAlert": round(fit_soft_bin_temp(v_alert_onnx.squeeze(-1), alert_val, min_temp=0.25), 4),
        "dominoRisk": round(fit_soft_bin_temp(v_domino_onnx.squeeze(-1), domino_val, min_temp=0.25), 4),
    }

    calibration = {
        "modelVersion": "local-onnx-observer-v2",
        "severityLabels": SEVERITY_LABELS,
        "temperatures": temperatures,
    }
    (args.out_dir / "calibration.json").write_text(json.dumps(calibration, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Exported Observer LightGBM ONNX ({onnx_path.stat().st_size / 1024:.1f} KB) | Temps={temperatures}")

    # Evaluate full 3-head metrics on test file (or val if test not supplied)
    eval_path = args.test_file if args.test_file and args.test_file.exists() else args.val_file
    x_ev, sev_ev, alert_ev, domino_ev = load_dataset(eval_path)
    ev_sev, ev_alert, ev_domino = sess.run(None, {"features": x_ev.astype(np.float32)})

    p_sev = softmax_np(ev_sev, temperatures["severity"])
    p_alert = sigmoid_np(ev_alert.squeeze(-1), temperatures["immediateAlert"])
    p_domino = sigmoid_np(ev_domino.squeeze(-1), temperatures["dominoRisk"])

    y_sev_hard = sev_ev.argmax(axis=1)
    y_alert_hard = (alert_ev >= 0.5).astype(np.int32)
    y_domino_hard = (domino_ev >= 0.5).astype(np.int32)

    sev_f1 = f1_score(y_sev_hard, p_sev.argmax(axis=1), average="macro", zero_division=0)
    sev_ece = compute_ece(p_sev.max(axis=1), (p_sev.argmax(axis=1) == y_sev_hard).astype(np.float32))
    alert_f1 = f1_score(y_alert_hard, (p_alert >= 0.5).astype(np.int32), zero_division=0)
    alert_brier = float(brier_score_loss(y_alert_hard, p_alert))
    alert_mae_soft = float(np.mean(np.abs(p_alert - alert_ev)))
    domino_f1 = f1_score(y_domino_hard, (p_domino >= 0.5).astype(np.int32), zero_division=0)
    domino_brier = float(brier_score_loss(y_domino_hard, p_domino))
    domino_mae_soft = float(np.mean(np.abs(p_domino - domino_ev)))

    print(f"\n[Observer LightGBM Evaluation on {eval_path.name} (n={len(x_ev)})]")
    print(f"  - Severity:       Macro-F1={sev_f1:.4f} | ECE={sev_ece:.4f}")
    print(f"  - ImmediateAlert: F1={alert_f1:.4f} | Brier={alert_brier:.4f} | Soft-MAE={alert_mae_soft:.4f}")
    print(f"  - DominoRisk:     F1={domino_f1:.4f} | Brier={domino_brier:.4f} | Soft-MAE={domino_mae_soft:.4f}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Train & export 15-feature Observer Risk LightGBM ONNX student (v2).")
    parser.add_argument("--train-file", type=Path, required=True)
    parser.add_argument("--val-file", type=Path, required=True)
    parser.add_argument("--test-file", type=Path, default=None)
    parser.add_argument("--alpha", type=float, default=0.6)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out-dir", type=Path, default=Path("ml-models/observer"))
    args = parser.parse_args()
    train_and_export(args)


if __name__ == "__main__":
    main()
