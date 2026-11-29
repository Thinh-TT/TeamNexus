#!/usr/bin/env python3
"""
Export minimal contract-compliant dummy ONNX models (triage + observer) so the C#
`OnnxLocalStudentInferenceEngine` can be smoke-tested end-to-end before running full
Colab distillation training (Phase 15.6).

Usage:
    python ml-pipeline/scripts/00_export_dummy_onnx.py --out-dir ml-models
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

DOMAIN_LABELS = ["Backend", "Frontend", "DevOps", "Database", "Mobile", "UI/UX", "QA/Testing"]
WORK_TYPE_LABELS = ["Feature", "Bug", "Refactor", "TechDebt", "Security", "Documentation"]
PRIORITY_LABELS = ["Low", "Medium", "High", "Urgent"]
SEVERITY_LABELS = ["Low", "Medium", "High", "Critical"]
OBSERVER_FEATURES = 15


def export_dummy_models(out_dir: Path) -> None:
    import torch
    import torch.nn as nn

    class DummyTriageNet(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.emb = nn.Embedding(64, 16)
            self.domain_head = nn.Linear(16, len(DOMAIN_LABELS))
            self.work_type_head = nn.Linear(16, len(WORK_TYPE_LABELS))
            self.priority_head = nn.Linear(16, len(PRIORITY_LABELS))
            self.security_head = nn.Linear(16, 1)

        def forward(self, input_ids: torch.Tensor, attention_mask: torch.Tensor):
            clamped = torch.clamp(input_ids, 0, 63)
            x = self.emb(clamped)
            mask = attention_mask.unsqueeze(-1).float()
            pooled = (x * mask).sum(dim=1) / torch.clamp(mask.sum(dim=1), min=1.0)
            return (
                self.domain_head(pooled),
                self.work_type_head(pooled),
                self.priority_head(pooled),
                self.security_head(pooled),
            )

    class DummyObserverNet(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.backbone = nn.Sequential(nn.Linear(OBSERVER_FEATURES, 16), nn.ReLU())
            self.severity_head = nn.Linear(16, len(SEVERITY_LABELS))
            self.alert_head = nn.Linear(16, 1)
            self.domino_head = nn.Linear(16, 1)

        def forward(self, features: torch.Tensor):
            h = self.backbone(features)
            return self.severity_head(h), self.alert_head(h), self.domino_head(h)

    triage_dir = out_dir / "triage"
    observer_dir = out_dir / "observer"
    triage_dir.mkdir(parents=True, exist_ok=True)
    observer_dir.mkdir(parents=True, exist_ok=True)

    torch.manual_seed(42)

    triage_model = DummyTriageNet().eval()
    sample_ids = torch.ones((1, 8), dtype=torch.long)
    sample_mask = torch.ones((1, 8), dtype=torch.long)
    torch.onnx.export(
        triage_model,
        (sample_ids, sample_mask),
        str(triage_dir / "triage-student.onnx"),
        input_names=["input_ids", "attention_mask"],
        output_names=["domain_logits", "work_type_logits", "priority_logits", "security_logit"],
        dynamic_axes={"input_ids": {0: "batch", 1: "seq"}, "attention_mask": {0: "batch", 1: "seq"}},
        opset_version=17,
    )

    # Minimal WordPiece vocab file compatible with Microsoft.ML.Tokenizers.BertTokenizer.
    vocab_tokens = ["[PAD]", "[UNK]", "[CLS]", "[SEP]", "[MASK]", "fix", "api", "sql", "react", "bug", "test"]
    (triage_dir / "vocab.txt").write_text("\n".join(vocab_tokens) + "\n", encoding="utf-8")
    (triage_dir / "calibration.json").write_text(
        json.dumps(
            {
                "modelVersion": "local-onnx-triage-dummy",
                "tokenizerType": "wordpiece",
                "tokenizerFile": "vocab.txt",
                "maxSequenceLength": 64,
                "domainLabels": DOMAIN_LABELS,
                "workTypeLabels": WORK_TYPE_LABELS,
                "priorityLabels": PRIORITY_LABELS,
                "temperatures": {"domain": 1.0, "workType": 1.0, "priority": 1.0, "needsSecurityReview": 1.0},
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    observer_model = DummyObserverNet().eval()
    sample_features = torch.zeros((1, OBSERVER_FEATURES), dtype=torch.float32)
    torch.onnx.export(
        observer_model,
        (sample_features,),
        str(observer_dir / "observer-risk-student.onnx"),
        input_names=["features"],
        output_names=["severity_logits", "immediate_alert_logit", "domino_risk_logit"],
        dynamic_axes={"features": {0: "batch"}},
        opset_version=17,
    )
    (observer_dir / "calibration.json").write_text(
        json.dumps(
            {
                "modelVersion": "local-onnx-observer-dummy",
                "severityLabels": SEVERITY_LABELS,
                "temperatures": {"severity": 1.0, "immediateAlert": 1.0, "dominoRisk": 1.0},
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )

    print(f"Exported dummy contract ONNX artifacts to {out_dir.resolve()}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Export minimal dummy ONNX models for smoke-testing.")
    parser.add_argument("--out-dir", type=Path, default=Path("ml-models"))
    args = parser.parse_args()
    export_dummy_models(args.out_dir)


if __name__ == "__main__":
    main()
