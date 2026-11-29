#!/usr/bin/env python3
"""
Step 1 — Synthetic Knowledge Distillation Dataset Generator (Phase 15.6).

Two-stage resumable pipeline with zero wasted API spend:
  Stage 1A (Task Prompt Synthesis via DeepSeek):
    - Generates ~1,800–2,200 unique bilingual (Vietnamese + English) software tasks evenly covering
      all 7 Domains x 6 WorkTypes, 4 Priority levels, security-sensitive vs normal flows, AND
      ~12% intentionally ambiguous / cross-domain tasks to exercise Cascade escalation.
    - Deduplicates via normalized title + Jaccard token similarity filter.
    - Streams every batch to `triage_raw_prompts.jsonl` so interrupted runs resume seamlessly.

  Stage 1B (Teacher Soft-Target Distillation via TypeSafe Jev 1.13):
    - Queries OpenRouter Decisions API (`POST /api/alpha/decisions`) for every task prompt and
      every synthesized Observer Risk snapshot (15 numeric features).
    - Records full probability distributions (`probabilities`, `score`, `noul`, `confidence`,
      `latency_ms`, `usage.cost`) with per-row checkpointing (`*_distilled.jsonl`) and automatic
      exponential-backoff retry on HTTP 429/5xx.

  Stage 1C (Stratified Split):
    - Splits distilled datasets cleanly into `train` (~70%), `val` (~15%, for Temperature Scaling),
      and `gold_test` (~250 samples, ready for independent human review via `01b_gold_test_review_and_eda.py`).

Credentials are loaded automatically in memory from env vars OR `.NET User Secrets`
(`src/TeamNexus.Api`, `DeepSeek:ApiKey` & `Jev:ApiKey`) — never printed or saved to disk.

Usage:
    # Full pipeline (reads DeepSeek:ApiKey & Jev:ApiKey from .NET User Secrets automatically)
    python ml-pipeline/scripts/01_generate_distillation_dataset.py --triage-samples 1800 --observer-samples 1000

    # Stage 1A only (synthesize raw task prompts with DeepSeek first, inspect before calling Jev)
    python ml-pipeline/scripts/01_generate_distillation_dataset.py --stage prompts-only --triage-samples 1800

    # Stage 1B+1C only (distill soft labels with Jev Teacher from existing prompts)
    python ml-pipeline/scripts/01_generate_distillation_dataset.py --stage distill-only
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import time
import urllib.error
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

from secret_loader import resolve_deepseek_config, resolve_jev_config

DOMAINS = {
    "Backend": "Backend",
    "Frontend": "Frontend",
    "DevOps": "DevOps / Infra",
    "Database": "Database",
    "Mobile": "Mobile",
    "UI/UX": "UI/UX",
    "QA/Testing": "QA / Testing",
}

WORK_TYPES = {
    "Feature": "Feature",
    "Bug": "Bug",
    "Refactor": "Refactor",
    "TechDebt": "Tech Debt",
    "Security": "Security",
    "Documentation": "Documentation",
}

PRIORITIES = ["Low", "Medium", "High", "Urgent"]
SEVERITIES = ["Low", "Medium", "High", "Critical"]

DOMAIN_LIST = list(DOMAINS.keys())
WORK_TYPE_LIST = list(WORK_TYPES.keys())

PROJECT_CONTEXTS = [
    "nền tảng quản lý dự án Kanban SaaS (.NET / React / PostgreSQL)",
    "hệ thống thương mại điện tử và giỏ hàng đa kênh",
    "cổng thanh toán trực tuyến và đối soát ví điện tử",
    "ứng dụng ngân hàng số / fintech có xác thực hai lớp",
    "hệ thống quản trị học tập (LMS) và thi trực tuyến",
    "nền tảng đặt lịch khám bệnh và hồ sơ y tế điện tử",
    "hệ thống logistics, theo dõi vận đơn thời gian thực",
    "nền tảng chat doanh nghiệp tích hợp AI assistant và webhook",
    "hệ thống CRM chăm sóc khách hàng và gửi email tự động",
    "ứng dụng giao đồ ăn đa nền tảng (iOS/Android + Web Admin)",
]

TOKEN_RE = re.compile(r"[^\W_]+", re.UNICODE)


def _normalize_tokens(text: str) -> set[str]:
    return {t.lower() for t in TOKEN_RE.findall(text) if len(t) > 1}


def _is_near_duplicate(title: str, seen_exact: set[str], seen_tokens: list[set[str]], threshold: float = 0.78) -> bool:
    norm = re.sub(r"\s+", " ", title.strip().lower())
    if not norm or norm in seen_exact:
        return True
    tokens = _normalize_tokens(norm)
    if len(tokens) < 3:
        return False
    # Check against the recent window + sampled history to keep O(N) fast while removing paraphrases.
    for existing in seen_tokens[-350:]:
        union = len(tokens | existing)
        if union > 0 and (len(tokens & existing) / union) >= threshold:
            return True
    return False


def _stable_id(prefix: str, text: str) -> str:
    digest = hashlib.sha256(text.encode("utf-8")).hexdigest()[:12]
    return f"{prefix}-{digest}"


def _read_jsonl(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    rows: list[dict[str, Any]] = []
    with path.open("r", encoding="utf-8") as handle:
        for line in handle:
            line = line.strip()
            if line:
                try:
                    rows.append(json.loads(line))
                except json.JSONDecodeError:
                    continue
    return rows


def _append_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")


def _write_jsonl(path: Path, rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as handle:
        for row in rows:
            handle.write(json.dumps(row, ensure_ascii=False) + "\n")


def _extract_json_array(raw_content: str) -> list[dict[str, Any]]:
    content = raw_content.strip()
    if content.startswith("```"):
        content = re.sub(r"^```(?:json)?\s*", "", content)
        content = re.sub(r"\s*```$", "", content)

    try:
        parsed = json.loads(content)
        if isinstance(parsed, list):
            return [x for x in parsed if isinstance(x, dict)]
        if isinstance(parsed, dict):
            for key in ("tasks", "items", "data", "samples"):
                if isinstance(parsed.get(key), list):
                    return [x for x in parsed[key] if isinstance(x, dict)]
    except json.JSONDecodeError:
        pass

    match = re.search(r"\[.*\]", content, flags=re.DOTALL)
    if match:
        try:
            parsed = json.loads(match.group(0))
            if isinstance(parsed, list):
                return [x for x in parsed if isinstance(x, dict)]
        except json.JSONDecodeError:
            pass

    return []


def _post_json_with_retry(
    url: str,
    api_key: str,
    body: dict[str, Any],
    timeout_seconds: float,
) -> tuple[dict[str, Any], float]:
    data_bytes = json.dumps(body, ensure_ascii=False).encode("utf-8")
    backoff = 1.2
    for attempt in range(4):
        req = urllib.request.Request(
            url,
            data=data_bytes,
            headers={
                "Authorization": f"Bearer {api_key}",
                "Content-Type": "application/json",
                "Accept": "application/json",
                "User-Agent": "TeamNexus-DistillationPipeline/15.6",
            },
            method="POST",
        )
        t0 = time.perf_counter()
        try:
            with urllib.request.urlopen(req, timeout=timeout_seconds) as resp:
                raw = resp.read().decode("utf-8")
                latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                return json.loads(raw), latency_ms
        except urllib.error.HTTPError as err:
            if err.code in (429, 500, 502, 503, 504) and attempt < 3:
                time.sleep(backoff)
                backoff *= 2
                continue
            detail = ""
            try:
                detail = err.read().decode("utf-8", errors="ignore")[:300]
            except OSError:
                pass
            raise RuntimeError(f"HTTP {err.code} from {url}: {detail}") from err
        except (urllib.error.URLError, TimeoutError) as err:
            if attempt < 3:
                time.sleep(backoff)
                backoff *= 2
                continue
            raise RuntimeError(f"Network error calling {url}: {err}") from err
    raise RuntimeError("Unreachable retry exhaustion.")


def _call_deepseek_batch(
    base_url: str,
    api_key: str,
    model: str,
    system_prompt: str,
    user_prompt: str,
) -> list[dict[str, Any]]:
    url = f"{base_url}/chat/completions"
    data, _ = _post_json_with_retry(
        url,
        api_key,
        {
            "model": model,
            "temperature": 0.9,
            "max_tokens": 3000,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
        },
        timeout_seconds=60.0,
    )
    text = data["choices"][0]["message"]["content"]
    return _extract_json_array(text)


def build_generation_plan(target_count: int, batch_size: int, seed: int) -> list[dict[str, Any]]:
    """
    Constructs a balanced batch plan covering all 42 (Domain x WorkType) cells plus ~12%
    deliberately ambiguous / cross-domain tasks (crucial for Cascade escalation testing).
    """
    rng = random.Random(seed)
    ambiguous_target = max(batch_size, int(target_count * 0.12))
    clear_target = max(batch_size, target_count - ambiguous_target)

    cells = [(d, w) for d in DOMAIN_LIST for w in WORK_TYPE_LIST]
    rng.shuffle(cells)

    plan: list[dict[str, Any]] = []
    # Mix languages across batches: ~55% natural Vietnamese (mixed with tech terms), ~35% English, ~10% terse/short.
    language_styles = [
        "Tiếng Việt tự nhiên như lập trình viên Việt Nam viết trên Jira/Kanban (có thể pha thuật ngữ kỹ thuật tiếng Anh)",
        "Tiếng Việt tự nhiên như lập trình viên Việt Nam viết trên Jira/Kanban (có thể pha thuật ngữ kỹ thuật tiếng Anh)",
        "Tiếng Anh kỹ thuật ngắn gọn theo chuẩn GitHub Issue / Jira ticket",
        "Tiếng Việt ngắn gọn kiểu ghi chú nhanh (mô tả rất ngắn hoặc để null cho 1 nửa số thẻ)",
    ]

    produced = 0
    cell_idx = 0
    while produced < clear_target:
        domain, work_type = cells[cell_idx % len(cells)]
        cell_idx += 1
        n = min(batch_size, clear_target - produced)
        plan.append(
            {
                "kind": "clear",
                "target_domain": domain,
                "target_work_type": work_type,
                "count": n,
                "language": language_styles[len(plan) % len(language_styles)],
                "context": rng.choice(PROJECT_CONTEXTS),
            }
        )
        produced += n

    amb_produced = 0
    while amb_produced < ambiguous_target:
        n = min(batch_size, ambiguous_target - amb_produced)
        plan.append(
            {
                "kind": "ambiguous",
                "target_domain": "Ambiguous",
                "target_work_type": "Ambiguous",
                "count": n,
                "language": language_styles[len(plan) % len(language_styles)],
                "context": rng.choice(PROJECT_CONTEXTS),
            }
        )
        amb_produced += n

    rng.shuffle(plan)
    return plan


def synthesize_triage_prompts_with_deepseek(
    target_count: int,
    out_path: Path,
    batch_size: int,
    deepseek_model: str,
    seed: int,
) -> list[dict[str, Any]]:
    api_key, base_url, source = resolve_deepseek_config()
    if not api_key:
        raise SystemExit(
            "Không tìm thấy DeepSeek API key (đã kiểm tra env DEEPSEEK_API_KEY và .NET User Secrets DeepSeek:ApiKey)."
        )

    existing = _read_jsonl(out_path)
    seen_exact: set[str] = set()
    seen_tokens: list[set[str]] = []
    for row in existing:
        norm = re.sub(r"\s+", " ", str(row.get("title", "")).strip().lower())
        if norm:
            seen_exact.add(norm)
            seen_tokens.append(_normalize_tokens(norm))

    print(f"[Stage 1A] DeepSeek key loaded from {source} (baseUrl={base_url}, model={deepseek_model}).")
    print(f"[Stage 1A] Existing prompts in {out_path}: {len(existing)} / target {target_count}.")

    if len(existing) >= target_count:
        print("[Stage 1A] Already reached target prompt count — skipping synthesis.")
        return existing[:target_count]

    remaining_needed = target_count - len(existing)
    plan = build_generation_plan(int(remaining_needed * 1.15), batch_size=batch_size, seed=seed)

    system_prompt = (
        "Bạn là kỹ sư phần mềm cao cấp đang xây dựng bộ dữ liệu thẻ công việc (Kanban/Jira task) "
        "thực tế, đa dạng, không lặp lại. Luôn trả về đúng một JSON object có khóa \"tasks\" chứa mảng các object "
        "{\"title\": string (<= 180 ký tự), \"description\": string hoặc null (<= 500 ký tự)}. "
        "Không gắn tên nhãn/domain trực tiếp kiểu '[Backend][Bug]' vào đầu tiêu đề; hãy để ngữ cảnh kỹ thuật tự nhiên."
    )

    total_added = 0
    for idx, spec in enumerate(plan, start=1):
        if len(existing) + total_added >= target_count:
            break

        if spec["kind"] == "clear":
            user_prompt = (
                f"Hãy tạo đúng {spec['count']} thẻ công việc phần mềm khác nhau hoàn toàn trong bối cảnh: {spec['context']}.\n"
                f"- Miền kỹ thuật chủ đạo: {spec['target_domain']}\n"
                f"- Loại hình công việc chủ đạo: {spec['target_work_type']}\n"
                f"- Phong cách ngôn ngữ: {spec['language']}\n"
                f"- Phân bố tự nhiên đủ 4 mức độ ưu tiên (Low, Medium, High, Urgent) và xen kẽ cả thẻ có/không liên quan bảo mật "
                f"(xác thực, phân quyền, dữ liệu nhạy cảm, upload file, thanh toán).\n"
                f"- Mỗi thẻ phải có tình huống cụ thể khác nhau, không lặp cấu trúc câu."
            )
        else:
            user_prompt = (
                f"Hãy tạo đúng {spec['count']} thẻ công việc phần mềm cố tình MƠ HỒ hoặc GIAO THOA LIÊN MIỀN trong bối cảnh: {spec['context']}.\n"
                f"- Bao gồm: thẻ chỉ nêu yêu cầu họp/trao đổi chung chung không rõ miền kỹ thuật, HOẶC thẻ chạm đồng thời 2-3 miền "
                f"(ví dụ vừa Frontend vừa Backend vừa Database/UI).\n"
                f"- Phong cách ngôn ngữ: {spec['language']}\n"
                f"- Mục đích: kiểm thử khả năng phát hiện độ tự tin thấp để chuyển tiếp lên mô hình mạnh hơn."
            )

        try:
            raw_items = _call_deepseek_batch(base_url, api_key, deepseek_model, system_prompt, user_prompt)
        except Exception as exc:
            print(f"[Stage 1A] Batch {idx}/{len(plan)} warning: {exc} — tiếp tục batch kế tiếp.")
            continue

        accepted: list[dict[str, Any]] = []
        for item in raw_items:
            title = str(item.get("title") or "").strip()[:200]
            desc_raw = item.get("description")
            description = str(desc_raw).strip()[:1000] if isinstance(desc_raw, str) and desc_raw.strip() else None

            if len(title) < 8:
                continue
            if _is_near_duplicate(title, seen_exact, seen_tokens):
                continue

            norm = re.sub(r"\s+", " ", title.lower())
            seen_exact.add(norm)
            seen_tokens.append(_normalize_tokens(norm))

            accepted.append(
                {
                    "id": _stable_id("triage", f"{title}|{description or ''}"),
                    "title": title,
                    "description": description,
                    "synth_hint_kind": spec["kind"],
                    "synth_hint_domain": spec["target_domain"],
                    "synth_hint_work_type": spec["target_work_type"],
                }
            )
            if len(existing) + total_added + len(accepted) >= target_count:
                break

        if accepted:
            _append_jsonl(out_path, accepted)
            total_added += len(accepted)

        if idx % 5 == 0 or len(existing) + total_added >= target_count:
            print(
                f"[Stage 1A] Progress: {len(existing) + total_added}/{target_count} unique prompts "
                f"(batch {idx}/{len(plan)}, +{len(accepted)} accepted)."
            )

    all_rows = _read_jsonl(out_path)
    print(f"[Stage 1A] Finished: {len(all_rows)} unique prompts saved in {out_path}.")
    return all_rows[:target_count]


def synthesize_observer_snapshots(count: int, seed: int) -> list[dict[str, Any]]:
    """Generates balanced ObserverRiskContext payloads spanning Low, Medium, High, Critical, and borderline regimes."""
    rng = random.Random(seed)
    snapshots: list[dict[str, Any]] = []

    for i in range(count):
        regime = i % 5  # 0=low, 1=medium, 2=borderline, 3=high, 4=critical
        board_count = rng.randint(1, 6)
        open_tasks = rng.randint(4, 80)

        if regime == 0:
            overdue = rng.randint(0, 1)
            stalled = rng.randint(0, 1)
            at_risk = rng.randint(0, 1)
            overloaded = 0
        elif regime == 1:
            overdue = rng.randint(1, 2)
            stalled = rng.randint(1, 3)
            at_risk = rng.randint(1, 2)
            overloaded = rng.randint(0, 1)
        elif regime == 2:
            # Borderline regime between Medium and High to calibrate Observer escalation boundary.
            overdue = rng.randint(2, min(4, open_tasks))
            stalled = rng.randint(2, min(5, open_tasks))
            at_risk = rng.randint(2, min(4, open_tasks))
            overloaded = rng.randint(0, 2)
        elif regime == 3:
            overdue = rng.randint(3, min(10, open_tasks))
            stalled = rng.randint(2, min(9, open_tasks))
            at_risk = rng.randint(2, min(8, open_tasks))
            overloaded = rng.randint(1, 3)
        else:
            overdue = rng.randint(max(4, open_tasks // 3), open_tasks)
            stalled = rng.randint(3, open_tasks)
            at_risk = rng.randint(3, open_tasks)
            overloaded = rng.randint(2, 6)

        signals: list[dict[str, Any]] = []
        if overdue > 0:
            sev = "Critical" if overdue >= 4 else ("High" if overdue >= 2 else "Medium")
            signals.append(
                {
                    "type": "OverdueTask",
                    "detectedSeverity": sev,
                    "weight": 40 if sev == "Critical" else (25 if sev == "High" else 15),
                    "summary": f"{overdue} thẻ quá hạn",
                    "taskCount": overdue,
                    "userCount": max(1, overloaded),
                }
            )
        if at_risk > 0:
            sev = "High" if at_risk >= 3 else "Medium"
            signals.append(
                {
                    "type": "AtRiskDeadline",
                    "detectedSeverity": sev,
                    "weight": 20 if sev == "High" else 12,
                    "summary": f"{at_risk} thẻ sắp trễ hạn",
                    "taskCount": at_risk,
                    "userCount": max(1, min(3, at_risk)),
                }
            )
        if stalled > 0:
            sev = "High" if stalled >= 5 else "Medium"
            signals.append(
                {
                    "type": "StalledTask",
                    "detectedSeverity": sev,
                    "weight": 15 if sev == "High" else 10,
                    "summary": f"{stalled} thẻ đình trệ",
                    "taskCount": stalled,
                    "userCount": 1,
                }
            )
        if overloaded > 0:
            sev = "Critical" if overloaded >= 3 else "High"
            signals.append(
                {
                    "type": "Overload",
                    "detectedSeverity": sev,
                    "weight": 30 if sev == "Critical" else 20,
                    "summary": f"{overloaded} thành viên quá tải",
                    "taskCount": overdue + stalled,
                    "userCount": overloaded,
                }
            )

        if not signals:
            signals.append(
                {
                    "type": "StalledTask",
                    "detectedSeverity": "Low",
                    "weight": 5,
                    "summary": "1 thẻ ít cập nhật",
                    "taskCount": 1,
                    "userCount": 1,
                }
            )

        state = {
            "workspace": f"Workspace #{i + 1}",
            "boardCount": board_count,
            "openTasks": open_tasks,
            "overdueTasks": overdue,
            "stalledTasks": stalled,
            "atRiskTasks": at_risk,
            "overloadedMembers": overloaded,
            "signals": signals,
        }
        snapshots.append({"id": f"observer-{i + 1:05d}", "state": state})

    rng.shuffle(snapshots)
    return snapshots


def build_triage_questions() -> dict[str, Any]:
    return {
        "domain": {
            "type": "choice",
            "instructions": "Thẻ này thuộc miền kỹ thuật nào? Chọn đúng một nhãn trong danh sách.",
            "criteria": DOMAINS,
        },
        "workType": {
            "type": "choice",
            "instructions": "Thẻ này thuộc loại hình công việc nào? Chọn đúng một nhãn trong danh sách.",
            "criteria": WORK_TYPES,
        },
        "priority": {
            "type": "score",
            "instructions": "Mức độ gấp của thẻ này theo thang từ thấp đến cao.",
            "criteria": PRIORITIES,
        },
        "needsSecurityReview": {
            "type": "noul",
            "instructions": (
                "Thẻ này có cần được rà soát bảo mật không (dữ liệu nhạy cảm, xác thực, phân quyền, "
                "thanh toán, upload file)?"
            ),
            "criteria": {
                "true": "Có chạm tới dữ liệu nhạy cảm, xác thực, phân quyền, thanh toán hoặc upload file.",
                "false": "Luồng nghiệp vụ thông thường, không chạm tới các vùng trên.",
            },
        },
    }


def build_observer_questions() -> dict[str, Any]:
    return {
        "severity": {
            "type": "score",
            "instructions": "Mức độ nghiêm trọng tổng thể của tình hình tiến độ này.",
            "criteria": SEVERITIES,
        },
        "immediateAlert": {
            "type": "noul",
            "instructions": "Tình hình này có cần phát cảnh báo khẩn ngay cho quản lý không?",
            "criteria": {"true": "Cần báo ngay.", "false": "Chưa cần báo khẩn."},
        },
        "dominoRisk": {
            "type": "noul",
            "instructions": "Tình hình này có nguy cơ kéo theo đổ vỡ dây chuyền của cả sprint không?",
            "criteria": {"true": "Có nguy cơ lan rộng.", "false": "Ảnh hưởng khu trú."},
        },
    }


def call_jev_teacher_with_retry(
    url: str,
    api_key: str,
    model: str,
    state: dict[str, Any],
    questions: dict[str, Any],
) -> tuple[dict[str, Any], float]:
    return _post_json_with_retry(
        url,
        api_key,
        {"model": model, "state": state, "questions": questions},
        timeout_seconds=30.0,
    )


def distill_with_jev_checkpointed(
    items: list[dict[str, Any]],
    checkpoint_path: Path,
    state_builder: Any,
    questions: dict[str, Any],
    url: str,
    api_key: str,
    model: str,
    workers: int,
    label: str,
) -> tuple[list[dict[str, Any]], float]:
    completed_rows = _read_jsonl(checkpoint_path)
    done_ids = {str(r["id"]) for r in completed_rows if "id" in r}
    pending = [item for item in items if str(item["id"]) not in done_ids]

    print(f"[Stage 1B:{label}] Resuming: already_done={len(done_ids)}, pending={len(pending)}.")
    if not pending:
        cost = sum(float((r.get("teacher_usage") or {}).get("cost") or 0.0) for r in completed_rows)
        return completed_rows, cost

    added_cost = 0.0
    processed = 0
    failed = 0

    def _run_one(item: dict[str, Any]) -> dict[str, Any]:
        payload, latency_ms = call_jev_teacher_with_retry(
            url, api_key, model, state_builder(item), questions
        )
        return {
            **item,
            "teacher_answers": payload.get("answers", {}),
            "teacher_model": payload.get("model"),
            "teacher_latency_ms": latency_ms,
            "teacher_usage": payload.get("usage") or {},
        }

    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        futures = {pool.submit(_run_one, item): item for item in pending}
        batch_buffer: list[dict[str, Any]] = []
        for future in as_completed(futures):
            try:
                row = future.result()
                batch_buffer.append(row)
                completed_rows.append(row)
                added_cost += float((row.get("teacher_usage") or {}).get("cost") or 0.0)
                processed += 1
                if len(batch_buffer) >= 10:
                    _append_jsonl(checkpoint_path, batch_buffer)
                    batch_buffer.clear()
            except Exception as exc:
                failed += 1
                print(f"[Stage 1B:{label}] Error on sample: {exc}")

            if (processed + failed) % 50 == 0 or (processed + failed) == len(pending):
                print(
                    f"[Stage 1B:{label}] {processed}/{len(pending)} done (failed={failed}), "
                    f"session_cost=${added_cost:.6f}"
                )

        if batch_buffer:
            _append_jsonl(checkpoint_path, batch_buffer)

    total_cost = sum(float((r.get("teacher_usage") or {}).get("cost") or 0.0) for r in completed_rows)
    return completed_rows, total_cost


def stratified_split_and_save(
    prefix: str,
    rows: list[dict[str, Any]],
    out_dir: Path,
    gold_count: int,
    seed: int,
    key_extractor: Any,
) -> None:
    rng = random.Random(seed)
    buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in rows:
        buckets[str(key_extractor(row))].append(row)

    train: list[dict[str, Any]] = []
    val: list[dict[str, Any]] = []
    gold: list[dict[str, Any]] = []

    total = max(1, len(rows))
    gold_ratio = min(0.25, gold_count / total)

    for bucket_rows in buckets.values():
        rng.shuffle(bucket_rows)
        n = len(bucket_rows)
        n_gold = max(1, int(round(n * gold_ratio))) if n >= 5 else 0
        rem = bucket_rows[n_gold:]
        n_val = max(1, int(round(len(rem) * 0.17))) if len(rem) >= 4 else 0

        gold.extend(bucket_rows[:n_gold])
        val.extend(rem[:n_val])
        train.extend(rem[n_val:])

    rng.shuffle(train)
    rng.shuffle(val)
    rng.shuffle(gold)

    _write_jsonl(out_dir / f"{prefix}_train.jsonl", train)
    _write_jsonl(out_dir / f"{prefix}_val.jsonl", val)
    _write_jsonl(out_dir / f"{prefix}_gold_test.jsonl", gold)
    print(f"[Stage 1C:{prefix}] Stratified split saved → train={len(train)}, val={len(val)}, gold_test={len(gold)}")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Resumable Synthetic Distillation Dataset Generator (DeepSeek prompts + Jev 1.13 Teacher)."
    )
    parser.add_argument(
        "--stage",
        choices=["all", "prompts-only", "distill-only"],
        default="all",
        help="Run full pipeline, only DeepSeek prompt synthesis, or only Jev Teacher distillation.",
    )
    parser.add_argument("--triage-samples", type=int, default=1800)
    parser.add_argument("--observer-samples", type=int, default=1000)
    parser.add_argument("--gold-test-size", type=int, default=250)
    parser.add_argument("--prompt-batch-size", type=int, default=25)
    parser.add_argument("--deepseek-model", default="deepseek-chat")
    parser.add_argument("--jev-workers", type=int, default=4, help="Concurrent Jev Teacher HTTP requests.")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out-dir", type=Path, default=Path("ml-pipeline/data"))
    parser.add_argument("--dry-run", action="store_true", help="Test observer generation & secret resolution with 0 API calls.")
    args = parser.parse_args()

    args.out_dir.mkdir(parents=True, exist_ok=True)
    raw_prompts_path = args.out_dir / "triage_raw_prompts.jsonl"
    triage_distilled_path = args.out_dir / "triage_distilled.jsonl"
    observer_raw_path = args.out_dir / "observer_raw_snapshots.jsonl"
    observer_distilled_path = args.out_dir / "observer_distilled.jsonl"

    if args.dry_run:
        ds_key, ds_url, ds_src = resolve_deepseek_config()
        jev_key, jev_url, jev_path, jev_model, jev_src = resolve_jev_config()
        print(f"[Dry-Run] DeepSeek key present={bool(ds_key)} (source={ds_src}, baseUrl={ds_url})")
        print(f"[Dry-Run] Jev key present={bool(jev_key)} (source={jev_src}, url={jev_url}{jev_path}, model={jev_model})")
        obs = synthesize_observer_snapshots(min(50, args.observer_samples), args.seed)
        print(f"[Dry-Run] Synthesized {len(obs)} observer snapshots cleanly (0 API calls).")
        return

    # ---- Stage 1A: Synthesize unique bilingual task prompts via DeepSeek ----
    if args.stage in ("all", "prompts-only"):
        triage_prompts = synthesize_triage_prompts_with_deepseek(
            target_count=args.triage_samples,
            out_path=raw_prompts_path,
            batch_size=args.prompt_batch_size,
            deepseek_model=args.deepseek_model,
            seed=args.seed,
        )
        if not observer_raw_path.exists():
            observer_snapshots = synthesize_observer_snapshots(args.observer_samples, args.seed + 1)
            _write_jsonl(observer_raw_path, observer_snapshots)
            print(f"[Stage 1A] Saved {len(observer_snapshots)} Observer snapshots to {observer_raw_path}.")
    else:
        triage_prompts = _read_jsonl(raw_prompts_path)
        if not triage_prompts:
            raise SystemExit(f"Không tìm thấy {raw_prompts_path}. Hãy chạy `--stage prompts-only` trước.")

    if args.stage == "prompts-only":
        print("Stage 1A hoàn tất. Bạn có thể kiểm tra nhanh `ml-pipeline/data/triage_raw_prompts.jsonl` rồi chạy `--stage distill-only`.")
        return

    # ---- Stage 1B: Distill soft targets via Jev 1.13 Teacher ----
    jev_key, jev_url, jev_path, jev_model, jev_src = resolve_jev_config()
    if not jev_key:
        raise SystemExit(
            "Không tìm thấy OpenRouter/Jev API key (đã kiểm tra env OPENROUTER_API_KEY, JEV_API_KEY và .NET User Secrets Jev:ApiKey)."
        )

    full_jev_url = jev_url.rstrip("/") + "/" + jev_path.lstrip("/")
    print(f"[Stage 1B] Jev key loaded from {jev_src} (url={full_jev_url}, model={jev_model}).")

    observer_snapshots = _read_jsonl(observer_raw_path)
    if not observer_snapshots:
        observer_snapshots = synthesize_observer_snapshots(args.observer_samples, args.seed + 1)
        _write_jsonl(observer_raw_path, observer_snapshots)

    triage_rows, triage_cost = distill_with_jev_checkpointed(
        items=triage_prompts,
        checkpoint_path=triage_distilled_path,
        state_builder=lambda r: {"title": r["title"], "description": r.get("description")},
        questions=build_triage_questions(),
        url=full_jev_url,
        api_key=jev_key,
        model=jev_model,
        workers=args.jev_workers,
        label="triage",
    )

    observer_rows, observer_cost = distill_with_jev_checkpointed(
        items=observer_snapshots,
        checkpoint_path=observer_distilled_path,
        state_builder=lambda r: r["state"],
        questions=build_observer_questions(),
        url=full_jev_url,
        api_key=jev_key,
        model=jev_model,
        workers=args.jev_workers,
        label="observer",
    )

    # ---- Stage 1C: Stratified Split (Train / Val / Gold Test) ----
    stratified_split_and_save(
        "triage",
        triage_rows,
        args.out_dir,
        gold_count=args.gold_test_size,
        seed=args.seed,
        key_extractor=lambda r: ((r.get("teacher_answers") or {}).get("domain") or {}).get("choice", "Unknown"),
    )
    stratified_split_and_save(
        "observer",
        observer_rows,
        args.out_dir,
        gold_count=min(args.gold_test_size, len(observer_rows) // 5),
        seed=args.seed + 7,
        key_extractor=lambda r: int(round(float(((r.get("teacher_answers") or {}).get("severity") or {}).get("score", 1.0)))),
    )

    print(
        f"Distillation complete! Triage cost=${triage_cost:.6f}, Observer cost=${observer_cost:.6f}, "
        f"Total=${triage_cost + observer_cost:.6f}."
    )


if __name__ == "__main__":
    main()
