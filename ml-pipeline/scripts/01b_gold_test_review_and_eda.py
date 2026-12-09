#!/usr/bin/env python3
"""
Step 1B Helper — Dataset Quality Report (EDA) & Gold Test Set Human Audit Tool (Phase 15.6).

Subcommands:
  1. `eda`: Inspects class balance across all 7 Domains, 6 WorkTypes, 4 Priorities, security flag,
            Jev Teacher confidence distribution (<0.50 / 0.50-0.85 / >=0.85), latency P50/P95 & cost.
  2. `export-csv`: Exports `triage_gold_test.jsonl` to a UTF-8 BOM CSV (Excel-safe Vietnamese) sorted
                   with low-confidence / ambiguous items FIRST so human auditing takes ~15 minutes.
  3. `import-csv`: Validates human-audited `gold_*` labels strictly against TeamNexus taxonomy defaults
                   and writes them back into `triage_gold_test.jsonl`.

Usage:
    python ml-pipeline/scripts/01b_gold_test_review_and_eda.py eda --data-dir ml-pipeline/data
    python ml-pipeline/scripts/01b_gold_test_review_and_eda.py export-csv --data-dir ml-pipeline/data
    python ml-pipeline/scripts/01b_gold_test_review_and_eda.py import-csv --data-dir ml-pipeline/data
"""

from __future__ import annotations

import argparse
import csv
import json
from collections import Counter
from pathlib import Path
from typing import Any

DOMAIN_LABELS = ["Backend", "Frontend", "DevOps", "Database", "Mobile", "UI/UX", "QA/Testing"]
WORK_TYPE_LABELS = ["Feature", "Bug", "Refactor", "TechDebt", "Security", "Documentation"]
PRIORITY_LABELS = ["Low", "Medium", "High", "Urgent"]

DOMAIN_CANON = {d.lower(): d for d in DOMAIN_LABELS}
WORK_TYPE_CANON = {w.lower(): w for w in WORK_TYPE_LABELS}
PRIORITY_CANON = {p.lower(): p for p in PRIORITY_LABELS}


def read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")


def _extract_teacher_summary(row: dict[str, Any]) -> tuple[str, str, str, bool, float]:
    ans = row.get("teacher_answers") or {}
    dom = str((ans.get("domain") or {}).get("choice") or "")
    wrk = str((ans.get("workType") or {}).get("choice") or "")
    pri_score = (ans.get("priority") or {}).get("score")
    pri = ""
    if pri_score is not None:
        idx = max(0, min(len(PRIORITY_LABELS) - 1, int(round(float(pri_score)))))
        pri = PRIORITY_LABELS[idx]
    sec = float((ans.get("needsSecurityReview") or {}).get("noul") or 0.0) >= 0.5
    conf = float((ans.get("domain") or {}).get("confidence") or 0.0)
    return dom, wrk, pri, sec, conf


def cmd_eda(data_dir: Path) -> None:
    splits = {
        "train": read_jsonl(data_dir / "triage_train.jsonl"),
        "val": read_jsonl(data_dir / "triage_val.jsonl"),
        "gold_test": read_jsonl(data_dir / "triage_gold_test.jsonl"),
    }
    all_rows = [r for rows in splits.values() for r in rows]
    if not all_rows:
        print(f"Chưa tìm thấy dữ liệu triage đã distill trong {data_dir}.")
        return

    print("=== TEAMNEXUS PHASE 15.6 — DISTILLATION DATASET EDA ===")
    print(f"Splits: train={len(splits['train'])}, val={len(splits['val'])}, gold_test={len(splits['gold_test'])}, total={len(all_rows)}")

    domains, work_types, priorities, sec_flags = Counter(), Counter(), Counter(), Counter()
    confs, latencies, costs = [], [], []
    gold_audited = 0

    for row in all_rows:
        dom, wrk, pri, sec, conf = _extract_teacher_summary(row)
        domains[dom or "<missing>"] += 1
        work_types[wrk or "<missing>"] += 1
        priorities[pri or "<missing>"] += 1
        sec_flags["true" if sec else "false"] += 1
        confs.append(conf)
        if row.get("teacher_latency_ms") is not None:
            latencies.append(float(row["teacher_latency_ms"]))
        costs.append(float((row.get("teacher_usage") or {}).get("cost") or 0.0))
        if "gold_domain" in row:
            gold_audited += 1

    def _print_counter(title: str, counter: Counter[str]) -> None:
        print(f"\n[{title}]")
        for key, count in counter.most_common():
            pct = count * 100.0 / max(1, len(all_rows))
            print(f"  - {key:<16} {count:>5} ({pct:5.1f}%)")

    _print_counter("Domain distribution", domains)
    _print_counter("WorkType distribution", work_types)
    _print_counter("Priority distribution", priorities)
    _print_counter("NeedsSecurityReview", sec_flags)

    high = sum(1 for c in confs if c >= 0.85)
    med = sum(1 for c in confs if 0.50 <= c < 0.85)
    low = sum(1 for c in confs if c < 0.50)
    print("\n[Teacher Confidence Bands]")
    print(f"  - DirectAssign (>= 0.85):  {high:>5} ({high * 100.0 / len(all_rows):5.1f}%)")
    print(f"  - OfferChoices (0.50-0.85):{med:>5} ({med * 100.0 / len(all_rows):5.1f}%)")
    print(f"  - ManualRequired (< 0.50): {low:>5} ({low * 100.0 / len(all_rows):5.1f}%)")

    if latencies:
        ordered = sorted(latencies)
        p50 = ordered[int(round(0.50 * (len(ordered) - 1)))]
        p95 = ordered[int(round(0.95 * (len(ordered) - 1)))]
        print(f"\n[Teacher Latency & Cost] P50={p50:.1f}ms, P95={p95:.1f}ms, TotalCost=${sum(costs):.6f}")

    print(f"[Gold Test Audit Status] {gold_audited}/{len(splits['gold_test'])} rows carry gold_* fields.")
    gold_diffs = 0
    for row in splits["gold_test"]:
        if "gold_domain" in row:
            t_dom, t_wrk, t_pri, t_sec, _ = _extract_teacher_summary(row)
            if (
                row.get("gold_domain") != t_dom
                or row.get("gold_workType") != t_wrk
                or row.get("gold_priority") != t_pri
                or bool(row.get("gold_needsSecurityReview")) != t_sec
            ):
                gold_diffs += 1
    if gold_audited > 0 and gold_diffs == 0:
        print("  [!] WARNING: 0/N gold_* labels differ from Jev Teacher (currently Teacher-Fidelity only; run Excel review for independent Human Ground Truth).")
    elif gold_audited > 0:
        print(f"  -> Independent human corrections vs Jev Teacher: {gold_diffs}/{len(splits['gold_test'])} ({gold_diffs * 100.0 / max(1, len(splits['gold_test'])):.1f}%).")

    no_desc = sum(1 for r in all_rows if not (r.get("description") or "").strip())
    print(f"[Triage Description Coverage] no_description={no_desc}/{len(all_rows)} ({no_desc * 100.0 / max(1, len(all_rows)):.1f}%)")

    obs_train = read_jsonl(data_dir / "observer_train.jsonl")
    obs_val = read_jsonl(data_dir / "observer_val.jsonl")
    obs_gold = read_jsonl(data_dir / "observer_gold_test.jsonl")
    obs_all = obs_train + obs_val + obs_gold
    if obs_all:
        print(f"\n[Observer Dataset] train={len(obs_train)}, val={len(obs_val)}, gold_test={len(obs_gold)}, total={len(obs_all)}")
        sev_labels = ["Low", "Medium", "High", "Critical"]
        sev_cnt: Counter[str] = Counter()
        alert_cnt: Counter[str] = Counter()
        domino_cnt: Counter[str] = Counter()
        sig_cnt: Counter[str] = Counter()
        alert_mid = 0
        domino_mid = 0
        obs_cost = 0.0
        for r in obs_all:
            ans = r.get("teacher_answers") or {}
            s_idx = max(0, min(3, int(round(float((ans.get("severity") or {}).get("score", 1.0))))))
            sev_cnt[sev_labels[s_idx]] += 1
            al = float((ans.get("immediateAlert") or {}).get("noul", 0.5))
            dm = float((ans.get("dominoRisk") or {}).get("noul", 0.5))
            alert_cnt["true" if al >= 0.5 else "false"] += 1
            domino_cnt["true" if dm >= 0.5 else "false"] += 1
            if 0.2 < al < 0.8:
                alert_mid += 1
            if 0.2 < dm < 0.8:
                domino_mid += 1
            for sig in (r.get("state") or {}).get("signals") or []:
                sig_cnt[str(sig.get("type", "Unknown"))] += 1
            obs_cost += float((r.get("teacher_usage") or {}).get("cost") or 0.0)
        print("  - Severity:", dict(sev_cnt))
        print(f"  - ImmediateAlert: {dict(alert_cnt)} (mid 0.2..0.8: {alert_mid})")
        print(f"  - DominoRisk:     {dict(domino_cnt)} (mid 0.2..0.8: {domino_mid})")
        print("  - Signal types:  ", dict(sig_cnt))
        print(f"  - Observer Teacher TotalCost: ${obs_cost:.6f}")


def cmd_export_csv(data_dir: Path, csv_path: Path | None) -> None:
    gold_path = data_dir / "triage_gold_test.jsonl"
    rows = read_jsonl(gold_path)
    if not rows:
        raise SystemExit(f"Không tìm thấy {gold_path}.")

    out_csv = csv_path or (data_dir / "triage_gold_test_review.csv")
    enriched = []
    for row in rows:
        dom, wrk, pri, sec, conf = _extract_teacher_summary(row)
        enriched.append((conf, row, dom, wrk, pri, sec))

    # Sort lowest teacher confidence FIRST so the human reviewer audits tricky/ambiguous cases first.
    enriched.sort(key=lambda item: item[0])

    fieldnames = [
        "id",
        "priority_review",
        "teacher_confidence",
        "title",
        "description",
        "teacher_domain",
        "teacher_workType",
        "teacher_priority",
        "teacher_security",
        "gold_domain",
        "gold_workType",
        "gold_priority",
        "gold_needsSecurityReview",
        "reviewer_note",
    ]

    # UTF-8 with BOM so Microsoft Excel renders Vietnamese diacritics cleanly without manual import.
    with out_csv.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for conf, row, dom, wrk, pri, sec in enriched:
            writer.writerow(
                {
                    "id": row["id"],
                    "priority_review": "YES" if conf < 0.85 else "no",
                    "teacher_confidence": f"{conf:.3f}",
                    "title": row.get("title", ""),
                    "description": row.get("description") or "",
                    "teacher_domain": dom,
                    "teacher_workType": wrk,
                    "teacher_priority": pri,
                    "teacher_security": "true" if sec else "false",
                    "gold_domain": row.get("gold_domain", dom),
                    "gold_workType": row.get("gold_workType", wrk),
                    "gold_priority": row.get("gold_priority", pri),
                    "gold_needsSecurityReview": (
                        "true" if row.get("gold_needsSecurityReview", sec) else "false"
                    ),
                    "reviewer_note": row.get("reviewer_note", ""),
                }
            )

    priority_count = sum(1 for conf, *_ in enriched if conf < 0.85)
    print(
        f"Exported {len(enriched)} gold-test rows to {out_csv} "
        f"({priority_count} priority_review=YES rows placed at the top)."
    )
    print("Hướng dẫn duyệt: Mở file bằng Excel/Google Sheets, chỉ cần sửa 4 cột gold_* nếu thấy Teacher gán chưa chuẩn, sau đó chạy `import-csv`.")


def cmd_import_csv(data_dir: Path, csv_path: Path | None) -> None:
    gold_path = data_dir / "triage_gold_test.jsonl"
    in_csv = csv_path or (data_dir / "triage_gold_test_review.csv")
    if not gold_path.exists() or not in_csv.exists():
        raise SystemExit(f"Thiếu file nguồn: {gold_path} hoặc {in_csv}.")

    rows = read_jsonl(gold_path)
    by_id = {str(r["id"]): r for r in rows}

    errors: list[str] = []
    updated = 0
    changed_from_teacher = 0

    with in_csv.open("r", encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        for line_no, rec in enumerate(reader, start=2):
            rid = (rec.get("id") or "").strip()
            if rid not in by_id:
                errors.append(f"Line {line_no}: unknown id '{rid}'")
                continue

            raw_dom = (rec.get("gold_domain") or "").strip()
            raw_wrk = (rec.get("gold_workType") or "").strip()
            raw_pri = (rec.get("gold_priority") or "").strip()
            raw_sec = (rec.get("gold_needsSecurityReview") or "").strip().lower()

            dom = DOMAIN_CANON.get(raw_dom.lower())
            wrk = WORK_TYPE_CANON.get(raw_wrk.lower())
            pri = PRIORITY_CANON.get(raw_pri.lower())
            if dom is None:
                errors.append(f"Line {line_no} ({rid}): invalid gold_domain '{raw_dom}' (allowed: {DOMAIN_LABELS})")
                continue
            if wrk is None:
                errors.append(f"Line {line_no} ({rid}): invalid gold_workType '{raw_wrk}' (allowed: {WORK_TYPE_LABELS})")
                continue
            if pri is None:
                errors.append(f"Line {line_no} ({rid}): invalid gold_priority '{raw_pri}' (allowed: {PRIORITY_LABELS})")
                continue
            if raw_sec not in ("true", "false", "1", "0", "yes", "no"):
                errors.append(f"Line {line_no} ({rid}): invalid gold_needsSecurityReview '{raw_sec}'")
                continue

            sec_bool = raw_sec in ("true", "1", "yes")
            target = by_id[rid]
            t_dom, t_wrk, t_pri, t_sec, _ = _extract_teacher_summary(target)

            target["gold_domain"] = dom
            target["gold_workType"] = wrk
            target["gold_priority"] = pri
            target["gold_needsSecurityReview"] = sec_bool
            if (rec.get("reviewer_note") or "").strip():
                target["reviewer_note"] = rec["reviewer_note"].strip()

            if (dom, wrk, pri, sec_bool) != (t_dom, t_wrk, t_pri, t_sec):
                changed_from_teacher += 1
            updated += 1

    if errors:
        print("Phát hiện lỗi nhập nhãn trong CSV — chưa ghi đè JSONL:")
        for err in errors[:20]:
            print("  -", err)
        raise SystemExit(1)

    write_jsonl(gold_path, rows)
    print(
        f"Imported {updated} human-verified gold labels into {gold_path} "
        f"(disagreement/corrections vs Jev Teacher: {changed_from_teacher} rows, "
        f"{changed_from_teacher * 100.0 / max(1, updated):.1f}%)."
    )


def main() -> None:
    parser = argparse.ArgumentParser(description="Dataset EDA & Gold Test Set CSV audit tool.")
    sub = parser.add_subparsers(dest="command", required=True)

    p_eda = sub.add_parser("eda", help="Print class balance, confidence bands, latency & cost report.")
    p_eda.add_argument("--data-dir", type=Path, default=Path("ml-pipeline/data"))

    p_exp = sub.add_parser("export-csv", help="Export Gold Test Set to Excel-friendly UTF-8 BOM CSV.")
    p_exp.add_argument("--data-dir", type=Path, default=Path("ml-pipeline/data"))
    p_exp.add_argument("--csv-path", type=Path, default=None)

    p_imp = sub.add_parser("import-csv", help="Validate & merge audited CSV labels back into JSONL.")
    p_imp.add_argument("--data-dir", type=Path, default=Path("ml-pipeline/data"))
    p_imp.add_argument("--csv-path", type=Path, default=None)

    args = parser.parse_args()
    if args.command == "eda":
        cmd_eda(args.data_dir)
    elif args.command == "export-csv":
        cmd_export_csv(args.data_dir, args.csv_path)
    elif args.command == "import-csv":
        cmd_import_csv(args.data_dir, args.csv_path)


if __name__ == "__main__":
    main()
