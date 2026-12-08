#!/usr/bin/env python3
"""
Step 1 — Synthetic Knowledge Distillation Dataset Generator (Phase 15.6 v2).

Two-stage resumable pipeline with zero wasted API spend:
  Stage 1A (Task Prompt Synthesis via DeepSeek + Authentic Production Observer Snapshots):
    - Auto-Triage (~4,000 bilingual Vietnamese/English software tasks):
      * Resumes seamlessly from existing `triage_raw_prompts.jsonl` / `triage_distilled.jsonl`.
      * Inspects existing Jev Teacher class counts and oversamples underrepresented domains
        (UI/UX, DevOps, Mobile, QA/Testing), work types (TechDebt, Documentation), and Urgent
        priorities with domain-specific disambiguation prompts.
      * Mixes ~28% terse / no-description Kanban cards + GitHub Issue style + ~12% deliberately
        ambiguous / cross-domain cards to exercise Cascade escalation.
    - Observer Risk (~1,500 workspaces):
      * Faithful 1-to-1 Python port of `ObserverSignalDetector.Analyze`, `ObserverRisk.Detect`,
        `DeadlineRiskRules.Classify`, and `ObserverService.BuildRiskContext` (including all 5
        signal families: OverdueTask, StalledTask, AtRiskDeadline with exact remaining-days
        weight, per-member Overload, and per-column Bottleneck).

  Stage 1B (Teacher Soft-Target Distillation via TypeSafe Jev 1.13):
    - Queries OpenRouter Decisions API (`POST /api/alpha/decisions`) with per-row checkpointing
      (`*_distilled.jsonl`) and automatic exponential-backoff retry on HTTP 429/5xx.

  Stage 1C (Stratified Split):
    - Supports `--preserve-gold-file` to lock existing Gold Test IDs (and any human-audited
      `gold_*` labels) for strict apples-to-apples v1 vs v2 benchmarking while expanding `train`
      and `val` (~650–700 val rows for low-variance post-hoc Temperature Scaling).

Credentials are loaded automatically in memory from env vars OR `.NET User Secrets`
(`src/TeamNexus.Api`, `DeepSeek:ApiKey` & `Jev:ApiKey`) — never printed or saved to disk.

Usage:
    # Dry-run check (0 API calls)
    python ml-pipeline/scripts/01_generate_distillation_dataset.py --dry-run

    # v2 full generation (extends Triage to 4,000; resets Observer to 1,500 production-faithful)
    python ml-pipeline/scripts/01_generate_distillation_dataset.py \
      --triage-samples 4000 --observer-samples 1500 \
      --reset-observer --preserve-gold-file ml-pipeline/data/triage_gold_test.jsonl --jev-workers 4
"""

from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import re
import shutil
import time
import urllib.error
import urllib.request
from collections import Counter, defaultdict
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

DOMAIN_GUIDANCE = {
    "Backend": (
        "Tập trung vào API REST/gRPC, service nghiệp vụ, background job, webhook, SignalR/WebSocket, "
        "xác thực JWT/OAuth, phân quyền RBAC, caching Redis hoặc xử lý hàng đợi."
    ),
    "Frontend": (
        "Tập trung vào code React/TypeScript/Vue/Vite, state management (Zustand/Redux), form validation, "
        "bảng dữ liệu, virtual scroll, tối ưu bundle/render trên trình duyệt."
    ),
    "DevOps": (
        "Tập trung vào Docker, Kubernetes, CI/CD (GitHub Actions/GitLab CI), Terraform, Nginx, TLS/SSL, "
        "monitoring Prometheus/Grafana, log pipeline, backup/rollback hạ tầng và auto-scaling."
    ),
    "Database": (
        "Tập trung vào PostgreSQL/MySQL schema, index B-Tree/GIN/HNSW, EXPLAIN ANALYZE, deadlock, "
        "migration dữ liệu, partitioning, vacuum, replication hoặc tối ưu truy vấn SQL chậm."
    ),
    "Mobile": (
        "Tập trung vào ứng dụng di động iOS/Android/Flutter/React Native: màn hình cảm ứng, gesture, "
        "push notification FCM/APNs, offline SQLite/Hive, biometric FaceID/TouchID, deep link, build APK/IPA."
    ),
    "UI/UX": (
        "Tập trung THUẦN vào thiết kế trải nghiệm và giao diện: wireframe, prototype Figma, design system, "
        "user flow, usability testing, typography, bảng màu, độ tương phản accessibility WCAG, micro-copy, "
        "empty state (KHÔNG viết dưới góc độ sửa code React hay API)."
    ),
    "QA/Testing": (
        "Tập trung vào test plan, viết test tự động E2E (Playwright/Cypress), unit/integration test, "
        "load test k6/JMeter, regression suite, test data fixture, bug reproduction hoặc nâng test coverage."
    ),
}

WORK_TYPE_GUIDANCE = {
    "Feature": "Xây dựng chức năng mới, luồng nghiệp vụ mới hoặc mở rộng khả năng cho người dùng.",
    "Bug": "Khắc phục lỗi thực tế đang xảy ra: crash, HTTP 500/404, sai dữ liệu, treo giao diện, memory leak.",
    "Refactor": "Tái cấu trúc mã nguồn/thiết kế hiện tại cho sạch, dễ bảo trì hơn mà không đổi hành vi bên ngoài.",
    "TechDebt": (
        "Xử lý nợ kỹ thuật rõ rệt: nâng cấp thư viện/SDK đã deprecated, xóa code legacy/dead code, "
        "chuẩn hóa cấu hình cũ, thay thế giải pháp tạm thời (workaround) từ các sprint trước."
    ),
    "Security": "Vá lỗ hổng hoặc tăng cường bảo mật: XSS, CSRF, SQLi, SSRF, mã hóa bí mật, xoay vòng khóa, audit phân quyền.",
    "Documentation": "Viết hoặc cập nhật tài liệu: README, OpenAPI/Swagger, runbook vận hành, ADR kiến trúc, hướng dẫn onboarding.",
}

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
    "hệ thống IoT giám sát nhà máy và cảnh báo cảm biến",
    "nền tảng đặt vé máy bay, khách sạn và tích điểm thành viên",
    "hệ thống quản lý kho ERP và hóa đơn điện tử B2B",
    "ứng dụng gọi xe công nghệ theo dõi bản đồ GPS thời gian thực",
]

TOKEN_RE = re.compile(r"[^\W_]+", re.UNICODE)


def _normalize_tokens(text: str) -> set[str]:
    return {t.lower() for t in TOKEN_RE.findall(text) if len(t) > 1}


def _is_near_duplicate(title: str, seen_exact: set[str], seen_tokens: list[set[str]], threshold: float = 0.74) -> bool:
    norm = re.sub(r"\s+", " ", title.strip().lower())
    if not norm or norm in seen_exact:
        return True
    tokens = _normalize_tokens(norm)
    if len(tokens) < 3:
        return False
    # Check recent 800 items + periodic stride across older history to avoid synthetic mode collapse.
    recent = seen_tokens[-800:]
    older = seen_tokens[:-800:3] if len(seen_tokens) > 800 else []
    for existing in recent + older:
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
                "User-Agent": "TeamNexus-DistillationPipeline/15.6-v2",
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
            "temperature": 0.95,
            "max_tokens": 3200,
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


def _compute_existing_teacher_counts(distilled_path: Path) -> tuple[Counter[str], Counter[str], Counter[str]]:
    domain_counts: Counter[str] = Counter()
    work_counts: Counter[str] = Counter()
    prio_counts: Counter[str] = Counter()
    for row in _read_jsonl(distilled_path):
        ans = row.get("teacher_answers") or {}
        d = (ans.get("domain") or {}).get("choice")
        w = (ans.get("workType") or {}).get("choice")
        p_score = (ans.get("priority") or {}).get("score")
        if d:
            domain_counts[str(d)] += 1
        if w:
            work_counts[str(w)] += 1
        if p_score is not None:
            idx = max(0, min(len(PRIORITIES) - 1, int(round(float(p_score)))))
            prio_counts[PRIORITIES[idx]] += 1
    return domain_counts, work_counts, prio_counts


def build_generation_plan(
    target_new_count: int,
    batch_size: int,
    seed: int,
    existing_domain_counts: Counter[str] | None = None,
    existing_work_counts: Counter[str] | None = None,
) -> list[dict[str, Any]]:
    """
    Constructs a deficit-aware v2 batch plan:
      - Oversamples underrepresented Teacher Domains (UI/UX, DevOps, Mobile, QA/Testing) & WorkTypes
        (TechDebt, Documentation, Feature) based on existing distilled counts.
      - Mixes ~28% terse / description-less Kanban cards + ~25% explicit Urgent/Low priority focus
        + ~12% deliberately ambiguous / cross-domain cards.
    """
    rng = random.Random(seed)
    ambiguous_target = max(batch_size, int(target_new_count * 0.12))
    clear_target = max(batch_size, target_new_count - ambiguous_target)

    d_counts = existing_domain_counts or Counter()
    w_counts = existing_work_counts or Counter()
    total_existing = sum(d_counts.values())

    # Target roughly balanced totals across 7 domains & 6 work types after synthesis.
    projected_total = total_existing + clear_target
    target_per_domain = projected_total / len(DOMAIN_LIST)
    target_per_work = projected_total / len(WORK_TYPE_LIST)

    domain_weights: dict[str, float] = {}
    for d in DOMAIN_LIST:
        deficit = max(target_per_domain * 0.25, target_per_domain - d_counts.get(d, 0))
        # Extra boost for UI/UX because Teacher frequently reclassifies UI code tasks as Frontend.
        if d == "UI/UX":
            deficit *= 1.45
        elif d in ("DevOps", "Mobile"):
            deficit *= 1.20
        domain_weights[d] = deficit

    work_weights: dict[str, float] = {}
    for w in WORK_TYPE_LIST:
        deficit = max(target_per_work * 0.25, target_per_work - w_counts.get(w, 0))
        if w == "TechDebt":
            deficit *= 1.35
        work_weights[w] = deficit

    cells: list[tuple[str, str]] = []
    cell_weights: list[float] = []
    for d in DOMAIN_LIST:
        for w in WORK_TYPE_LIST:
            cells.append((d, w))
            cell_weights.append(domain_weights[d] * work_weights[w])

    language_styles = [
        ("vn_natural", "Tiếng Việt tự nhiên như lập trình viên Việt Nam viết trên Jira/Kanban (pha thuật ngữ kỹ thuật tiếng Anh)"),
        ("vn_terse", "Tiếng Việt NGẮN GỌN kiểu gõ nhanh trên Kanban (tiêu đề 4–10 từ, ĐỂ description = null cho ÍT NHẤT 75% số thẻ)"),
        ("en_github", "Tiếng Anh kỹ thuật ngắn gọn theo chuẩn GitHub Issue / Jira ticket (một số thẻ kèm mã lỗi HTTP hoặc tên hàm ngắn)"),
        ("vn_mixed_short", "Tiếng Việt pha tiếng Anh ngắn gọn (50% thẻ để description = null, 50% mô tả 1 câu súc tích)"),
        ("vn_natural", "Tiếng Việt tự nhiên như lập trình viên Việt Nam viết trên Jira/Kanban (pha thuật ngữ kỹ thuật tiếng Anh)"),
    ]

    priority_focuses = [
        "Phân bố tự nhiên đủ 4 mức ưu tiên (Low, Medium, High, Urgent).",
        "Tập trung mạnh vào các ca KHẨN CẤP (Urgent / P0 / hotfix production / lỗi chặn người dùng / mất tiền) chiếm ~60%, còn lại High/Medium.",
        "Tập trung vào các ca ưu tiên THẤP đến TRUNG BÌNH (Low / Medium: cải tiến nhỏ, dọn dẹp, tài liệu, không gấp) chiếm ~70%.",
        "Phân bố tự nhiên đủ 4 mức ưu tiên, trong đó khoảng 65% thẻ KHÔNG liên quan bảo mật (nghiệp vụ bình thường, giao diện, tối ưu hiệu năng) và 35% có liên quan bảo mật.",
    ]

    plan: list[dict[str, Any]] = []
    produced = 0
    while produced < clear_target:
        domain, work_type = rng.choices(cells, weights=cell_weights, k=1)[0]
        n = min(batch_size, clear_target - produced)
        style_key, style_desc = language_styles[len(plan) % len(language_styles)]
        plan.append(
            {
                "kind": "clear",
                "target_domain": domain,
                "target_work_type": work_type,
                "count": n,
                "style_key": style_key,
                "language": style_desc,
                "priority_focus": priority_focuses[len(plan) % len(priority_focuses)],
                "context": rng.choice(PROJECT_CONTEXTS),
            }
        )
        produced += n

    amb_produced = 0
    while amb_produced < ambiguous_target:
        n = min(batch_size, ambiguous_target - amb_produced)
        style_key, style_desc = language_styles[len(plan) % len(language_styles)]
        plan.append(
            {
                "kind": "ambiguous",
                "target_domain": "Ambiguous",
                "target_work_type": "Ambiguous",
                "count": n,
                "style_key": style_key,
                "language": style_desc,
                "priority_focus": "Đa dạng mức độ ưu tiên.",
                "context": rng.choice(PROJECT_CONTEXTS),
            }
        )
        amb_produced += n

    rng.shuffle(plan)
    return plan


def synthesize_triage_prompts_with_deepseek(
    target_count: int,
    out_path: Path,
    distilled_path: Path,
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

    d_counts, w_counts, p_counts = _compute_existing_teacher_counts(distilled_path)
    print(f"[Stage 1A] DeepSeek key loaded from {source} (baseUrl={base_url}, model={deepseek_model}).")
    print(f"[Stage 1A] Existing prompts in {out_path}: {len(existing)} / target {target_count}.")
    if d_counts:
        print(f"[Stage 1A] Existing Teacher Domain counts: {dict(d_counts)}")
        print(f"[Stage 1A] Existing Teacher WorkType counts: {dict(w_counts)}")
        print(f"[Stage 1A] Existing Teacher Priority counts: {dict(p_counts)}")

    if len(existing) >= target_count:
        print("[Stage 1A] Already reached target prompt count — skipping synthesis.")
        return existing[:target_count]

    remaining_needed = target_count - len(existing)
    plan = build_generation_plan(
        int(remaining_needed * 1.25),
        batch_size=batch_size,
        seed=seed,
        existing_domain_counts=d_counts,
        existing_work_counts=w_counts,
    )

    system_prompt = (
        "Bạn là kỹ sư phần mềm cao cấp đang xây dựng bộ dữ liệu thẻ công việc (Kanban/Jira/GitHub Issue) "
        "thực tế, đa dạng, không lặp lại. Luôn trả về đúng một JSON object có khóa \"tasks\" chứa mảng các object "
        "{\"title\": string (<= 180 ký tự), \"description\": string hoặc null (<= 450 ký tự)}. "
        "KHÔNG gắn tên nhãn/domain trực tiếp kiểu '[Backend][Bug]' vào đầu tiêu đề; hãy để ngữ cảnh kỹ thuật tự nhiên."
    )

    total_added = 0
    for idx, spec in enumerate(plan, start=1):
        if len(existing) + total_added >= target_count:
            break

        if spec["kind"] == "clear":
            dom = spec["target_domain"]
            wrk = spec["target_work_type"]
            user_prompt = (
                f"Hãy tạo đúng {spec['count']} thẻ công việc phần mềm khác nhau hoàn toàn trong bối cảnh: {spec['context']}.\n"
                f"- Miền kỹ thuật chủ đạo: {dom} — {DOMAIN_GUIDANCE.get(dom, '')}\n"
                f"- Loại hình công việc chủ đạo: {wrk} — {WORK_TYPE_GUIDANCE.get(wrk, '')}\n"
                f"- Phong cách ngôn ngữ: {spec['language']}\n"
                f"- Phân bố ưu tiên & bảo mật: {spec['priority_focus']}\n"
                f"- Mỗi thẻ phải có tình huống cụ thể khác nhau, không lặp cấu trúc mở đầu câu."
            )
        else:
            user_prompt = (
                f"Hãy tạo đúng {spec['count']} thẻ công việc phần mềm cố tình MƠ HỒ hoặc GIAO THOA LIÊN MIỀN trong bối cảnh: {spec['context']}.\n"
                f"- Bao gồm: thẻ chỉ nêu yêu cầu họp/trao đổi chung chung không rõ miền kỹ thuật, HOẶC thẻ chạm đồng thời 2-3 miền "
                f"(ví dụ vừa UI/UX vừa Frontend, hoặc vừa Backend vừa Database/DevOps).\n"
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

            if len(title) < 6:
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
                    "synth_style": spec.get("style_key", "unknown"),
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


# ---- Authentic 1-to-1 Python port of ObserverSignalDetector.cs + ObserverRisk.cs + ObserverService.BuildRiskContext ----

_SEV_RANK = {"Critical": 3, "High": 2, "Medium": 1, "Low": 0}


def _describe_remaining(minutes_remaining: int) -> str:
    clamped = max(0, minutes_remaining)
    if clamped < 48 * 60:
        hours = int(math.ceil(clamped / 60.0))
        return f"còn {hours} giờ"
    days = min(30, int(math.floor(clamped / (60.0 * 24.0))))
    return f"còn {days} ngày"


def _analyze_workspace_like_production(
    workspace_name: str,
    board_count: int,
    tasks: list[dict[str, Any]],
    *,
    critical_overdue_days: int = 3,
    stalled_days: int = 7,
    overload_min_open: int = 5,
    overload_overdue_min: int = 2,
    bottleneck_min_tasks: int = 5,
    bottleneck_stalled_min: int = 2,
    max_signals: int = 20,
    max_evidence: int = 10,
    at_risk_ratio: float = 0.20,
    at_risk_min_window_days: int = 2,
    at_risk_stale_hours: int = 48,
) -> dict[str, Any]:
    """
    Exact Python mirror of `ObserverSignalDetector.Analyze` + `ObserverRisk.Detect/BuildSignal`
    + `ObserverService.BuildRiskContext` + `JevDecisionService.BuildObserverState`.
    Times are expressed in hours relative to `now = 0.0` (past < 0, future > 0).
    """
    signals: list[dict[str, Any]] = []

    # 1. OverdueTask (ObserverSignalDetector.AnalyzeOverdue)
    overdue_items = []
    for t in tasks:
        due_h = t.get("due_h")
        if due_h is not None and due_h < 0.0:
            days_late = int((-due_h) // 24.0)
            overdue_items.append((days_late, t))

    if overdue_items:
        worst_overdue = max(d for d, _ in overdue_items)
        sev = "Critical" if worst_overdue > 2 * critical_overdue_days else "High"
        users = {t["assignee"] for _, t in overdue_items if t.get("assignee") is not None}
        signals.append(
            {
                "type": "OverdueTask",
                "detectedSeverity": sev,
                "weight": int(worst_overdue),
                "summary": f"{len(overdue_items)} task(s) past due (worst {worst_overdue} day(s) late).",
                "taskCount": min(len(overdue_items), max_evidence),
                "userCount": min(len(users), max_evidence),
            }
        )

    # 2. StalledTask (ObserverSignalDetector.AnalyzeStalled)
    stalled_items = []
    for t in tasks:
        idle_h = -t["last_activity_h"]
        if idle_h > stalled_days * 24.0:
            days_stalled = int(idle_h // 24.0)
            stalled_items.append((days_stalled, t))

    if stalled_items:
        worst_stalled = max(d for d, _ in stalled_items)
        sev = "High" if worst_stalled >= 2 * stalled_days else "Medium"
        users = {t["assignee"] for _, t in stalled_items if t.get("assignee") is not None}
        signals.append(
            {
                "type": "StalledTask",
                "detectedSeverity": sev,
                "weight": int(worst_stalled),
                "summary": f"{len(stalled_items)} task(s) untouched for at least {stalled_days} day(s) (worst {worst_stalled} day(s)).",
                "taskCount": min(len(stalled_items), max_evidence),
                "userCount": min(len(users), max_evidence),
            }
        )

    # 3. AtRiskDeadline (DeadlineRiskRules.Classify + ObserverRisk.BuildSignal)
    at_risk_candidates = []
    for t in tasks:
        due_h = t.get("due_h")
        if due_h is None or due_h <= 0.0:
            continue
        window_h = due_h - t["created_h"]
        if window_h < at_risk_min_window_days * 24.0:
            continue
        if due_h >= at_risk_ratio * window_h:
            continue
        idle_h = -t["last_activity_h"]
        if idle_h <= at_risk_stale_hours:
            continue

        mins_rem = int(math.ceil(due_h * 60.0))
        if due_h <= 24.0:
            sev = "Critical"
        elif due_h <= 72.0:
            sev = "High"
        else:
            sev = "Medium"
        at_risk_candidates.append((mins_rem, sev, t))

    if at_risk_candidates:
        at_risk_candidates.sort(key=lambda x: x[0])
        most_urgent_mins = at_risk_candidates[0][0]
        worst_sev = max((sev for _, sev, _ in at_risk_candidates), key=lambda s: _SEV_RANK[s])
        # Exact production weight: whole remaining days clamped to [0, 30] (smaller = more urgent!).
        rem_days_weight = max(0, min(30, int(math.floor(most_urgent_mins / (60.0 * 24.0)))))
        users = {t["assignee"] for _, _, t in at_risk_candidates if t.get("assignee") is not None}
        signals.append(
            {
                "type": "AtRiskDeadline",
                "detectedSeverity": worst_sev,
                "weight": int(rem_days_weight),
                "summary": f"{len(at_risk_candidates)} task(s) sắp hết hạn nhưng không có cập nhật trong 48h (gấp nhất {_describe_remaining(most_urgent_mins)}).",
                "taskCount": min(len(at_risk_candidates), max_evidence),
                "userCount": min(len(users), max_evidence),
            }
        )

    # 4. Overload (ObserverSignalDetector.AnalyzeOverload — one signal per overloaded member)
    by_assignee: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for t in tasks:
        if t.get("assignee"):
            by_assignee[t["assignee"]].append(t)

    for member, m_tasks in by_assignee.items():
        open_cnt = len(m_tasks)
        overdue_cnt = sum(1 for t in m_tasks if t.get("due_h") is not None and t["due_h"] < 0.0)
        if overdue_cnt < overload_overdue_min and open_cnt < overload_min_open:
            continue
        sev = "Critical" if open_cnt >= 2 * overload_min_open else "High"
        signals.append(
            {
                "type": "Overload",
                "detectedSeverity": sev,
                "weight": int(max(open_cnt, overdue_cnt)),
                "summary": f"{member} has {open_cnt} open task(s) and {overdue_cnt} past due.",
                "taskCount": min(open_cnt, max_evidence),
                "userCount": 1,
            }
        )

    # 5. Bottleneck (ObserverSignalDetector.AnalyzeBottleneck — one signal per bottleneck column)
    by_column: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for t in tasks:
        by_column[t["column"]].append(t)

    for col_name, c_tasks in by_column.items():
        open_cnt = len(c_tasks)
        stalled_in_col = [t for t in c_tasks if (-t["last_activity_h"]) > stalled_days * 24.0]
        if open_cnt < bottleneck_min_tasks or len(stalled_in_col) < bottleneck_stalled_min:
            continue
        users = {t["assignee"] for t in stalled_in_col if t.get("assignee") is not None}
        signals.append(
            {
                "type": "Bottleneck",
                "detectedSeverity": "Medium",
                "weight": int(open_cnt),
                "summary": f"Column '{col_name}' holds {open_cnt} open task(s), {len(stalled_in_col)} of them stalled.",
                "taskCount": min(len(stalled_in_col), max_evidence),
                "userCount": min(len(users), max_evidence),
            }
        )

    # Stable sort: Severity desc, then Weight desc (exact ObserverSignalDetector.Analyze ordering)
    signals.sort(key=lambda s: (_SEV_RANK.get(s["detectedSeverity"], 0), s["weight"]), reverse=True)
    signals = signals[:max_signals]

    # Exact ObserverService.BuildRiskContext counts
    overdue_count = len(overdue_items)
    stalled_count = sum(s["taskCount"] for s in signals if s["type"] == "StalledTask")
    at_risk_count = sum(s["taskCount"] for s in signals if s["type"] == "AtRiskDeadline")
    overloaded_members = sum(1 for s in signals if s["type"] == "Overload")

    return {
        "workspace": workspace_name,
        "boardCount": board_count,
        "openTasks": len(tasks),
        "overdueTasks": overdue_count,
        "stalledTasks": stalled_count,
        "atRiskTasks": at_risk_count,
        "overloadedMembers": overloaded_members,
        "signals": signals,
    }


def synthesize_observer_snapshots(count: int, seed: int) -> list[dict[str, Any]]:
    """
    Generates production-faithful ObserverRiskContext payloads across 6 calibrated regimes
    (Low, Medium, Borderline Medium/High, High, Critical, and Large-Scale Mixed Stress) by
    simulating realistic workspaces and executing the exact `ObserverSignalDetector` + `ObserverRisk` rules.
    """
    rng = random.Random(seed)
    col_names = ["Backlog", "To Do", "In Progress", "In Review", "QA Testing", "Blocked"]
    snapshots: list[dict[str, Any]] = []

    i = 0
    attempts = 0
    while len(snapshots) < count and attempts < count * 8:
        attempts += 1
        # Balanced regime sampling: 15% Healthy/Low, 15% Mild-Low, 18% Medium, 16% Borderline, 16% High, 12% Critical, 8% Large-Scale
        bucket = len(snapshots) % 100
        if bucket < 15:
            # Healthy / Low-severity workspaces (0 overdue/at-risk/overload; either empty signals or Low-severity notice)
            board_count = rng.randint(1, 5)
            open_tasks = rng.randint(5, 80)
            use_low_signal = rng.random() < 0.70
            signals = (
                [
                    {
                        "type": "StalledTask",
                        "detectedSeverity": "Low",
                        "weight": rng.randint(1, 5),
                        "summary": f"{rng.randint(1, 2)} task(s) ít cập nhật nhẹ.",
                        "taskCount": rng.randint(1, 2),
                        "userCount": 1,
                    }
                ]
                if use_low_signal
                else []
            )
            state = {
                "workspace": f"Workspace #{len(snapshots) + 1}",
                "boardCount": board_count,
                "openTasks": open_tasks,
                "overdueTasks": 0,
                "stalledTasks": 0,
                "atRiskTasks": 0,
                "overloadedMembers": 0,
                "signals": signals,
            }
            i += 1
            snapshots.append({"id": f"observer-v2-{i:05d}", "state": state})
            continue
        elif bucket < 30:
            regime = "low"
        elif bucket < 48:
            regime = "medium"
        elif bucket < 64:
            regime = "borderline"
        elif bucket < 80:
            regime = "high"
        elif bucket < 92:
            regime = "critical"
        else:
            regime = "large"

        if regime == "low":
            board_count = rng.randint(1, 3)
            open_tasks = rng.randint(4, 22)
            member_count = max(4, (open_tasks // 3) + 2)
            active_cols = col_names[: rng.randint(3, 5)]
            max_per_member = 4  # Prevents accidental Overload (>=5) in Low regime
            n_overdue = 0
            n_at_risk = rng.choice([0, 0, 0, 1])
            at_risk_hours_range = (80, 160)  # Medium (>72h)
            n_stalled = rng.randint(1, min(3, open_tasks))
            stalled_range = (8, 12)  # Medium (<14 days)
            overdue_range = (1, 2)
            n_overload_high, n_overload_crit = 0, 0
            force_bottleneck = rng.random() < 0.25
        elif regime == "medium":
            board_count = rng.randint(1, 4)
            open_tasks = rng.randint(10, 35)
            member_count = max(5, (open_tasks // 3) + 2)
            active_cols = col_names[: rng.randint(3, 5)]
            max_per_member = 4
            n_overdue = rng.choice([0, 0, 1])
            overdue_range = (1, 2)  # Mild overdue
            n_at_risk = rng.randint(0, 2)
            at_risk_hours_range = (74, 150)  # Medium (>72h)
            n_stalled = rng.randint(2, min(6, open_tasks))
            stalled_range = (8, 13)  # Medium (<14 days)
            n_overload_high, n_overload_crit = 0, 0
            force_bottleneck = rng.random() < 0.65
        elif regime == "borderline":
            board_count = rng.randint(1, 5)
            open_tasks = rng.randint(12, 45)
            member_count = max(5, (open_tasks // 4) + 2)
            active_cols = col_names[: rng.randint(3, 5)]
            max_per_member = 4
            n_overdue = rng.randint(1, min(3, open_tasks))
            overdue_range = (1, 5)  # High (<= 6 days)
            n_at_risk = rng.randint(0, 2)
            at_risk_hours_range = (30, 110)  # Mix Medium/High
            n_stalled = rng.randint(1, min(6, open_tasks))
            stalled_range = (8, 17)
            n_overload_high = rng.choice([0, 1])
            n_overload_crit = 0
            force_bottleneck = rng.random() < 0.55
        elif regime == "high":
            board_count = rng.randint(2, 6)
            open_tasks = rng.randint(16, 60)
            member_count = max(6, (open_tasks // 4) + 2)
            active_cols = col_names[: rng.randint(4, 6)]
            max_per_member = 4
            n_overdue = rng.randint(2, min(6, open_tasks))
            overdue_range = (2, 6)  # Strictly High (<= 2*3 days)
            n_at_risk = rng.randint(1, min(4, open_tasks))
            at_risk_hours_range = (26, 72)  # High (25..72h)
            n_stalled = rng.randint(2, min(8, open_tasks))
            stalled_range = (10, 22)
            n_overload_high = rng.randint(1, 2)
            n_overload_crit = 0
            force_bottleneck = rng.random() < 0.65
        elif regime == "critical":
            board_count = rng.randint(2, 6)
            open_tasks = rng.randint(18, 70)
            member_count = max(4, rng.randint(4, 10))
            active_cols = col_names[: rng.randint(4, 6)]
            max_per_member = 6
            n_overdue = rng.randint(3, min(14, open_tasks))
            overdue_range = (7, 28)  # Critical (> 6 days)
            n_at_risk = rng.randint(1, min(6, open_tasks))
            at_risk_hours_range = (1, 24)  # Critical (<= 24h -> weight = 0!)
            n_stalled = rng.randint(3, min(12, open_tasks))
            stalled_range = (14, 35)
            n_overload_high = rng.randint(0, 2)
            n_overload_crit = rng.randint(1, 3)
            force_bottleneck = rng.random() < 0.70
        else:
            # Large-scale workspace (60..200 open tasks) spanning Medium, High, and Critical cleanly
            sub = rng.choice(["med", "high", "crit"])
            board_count = rng.randint(4, 8)
            open_tasks = rng.randint(60, 200)
            active_cols = col_names[: rng.randint(4, 6)]
            if sub == "med":
                member_count = max(16, (open_tasks // 3) + 4)
                max_per_member = 4
                n_overdue = rng.choice([0, 1])
                overdue_range = (1, 3)
                n_at_risk = rng.randint(1, 3)
                at_risk_hours_range = (74, 150)
                n_stalled = rng.randint(4, 12)
                stalled_range = (8, 13)
                n_overload_high, n_overload_crit = 0, 0
                force_bottleneck = True
            elif sub == "high":
                member_count = max(14, (open_tasks // 4) + 3)
                max_per_member = 4
                n_overdue = rng.randint(3, 10)
                overdue_range = (2, 6)
                n_at_risk = rng.randint(2, 6)
                at_risk_hours_range = (26, 72)
                n_stalled = rng.randint(5, 16)
                stalled_range = (12, 22)
                n_overload_high, n_overload_crit = rng.randint(1, 3), 0
                force_bottleneck = True
            else:
                member_count = max(10, rng.randint(10, 20))
                max_per_member = 8
                n_overdue = rng.randint(8, 30)
                overdue_range = (7, 30)
                n_at_risk = rng.randint(3, 10)
                at_risk_hours_range = (1, 24)
                n_stalled = rng.randint(8, 25)
                stalled_range = (15, 40)
                n_overload_high, n_overload_crit = rng.randint(1, 2), rng.randint(1, 4)
                force_bottleneck = True

        members = [f"Member-{m + 1}" for m in range(member_count)]

        # Controlled task assignment so Overload signals match the intended regime instead of pigeonholing.
        assignments: list[str | None] = []
        member_idx = 0
        for _ in range(n_overload_crit):
            if member_idx < len(members):
                cnt = rng.randint(10, 14)
                assignments.extend([members[member_idx]] * cnt)
                member_idx += 1
        for _ in range(n_overload_high):
            if member_idx < len(members):
                cnt = rng.randint(5, 8)
                assignments.extend([members[member_idx]] * cnt)
                member_idx += 1

        remaining_members = members[member_idx:] or members
        member_load = Counter()
        while len(assignments) < open_tasks:
            if rng.random() < 0.10:
                assignments.append(None)
                continue
            eligible = [m for m in remaining_members if member_load[m] < max_per_member]
            if eligible:
                chosen = rng.choice(eligible)
                member_load[chosen] += 1
                assignments.append(chosen)
            else:
                assignments.append(None)
        assignments = assignments[:open_tasks]
        rng.shuffle(assignments)

        # Build column assignments with optional bottleneck column (>=5 tasks, >=2 stalled).
        bottleneck_col = rng.choice(active_cols) if force_bottleneck else None
        columns = [rng.choice(active_cols) for _ in range(open_tasks)]
        if bottleneck_col and open_tasks >= 5:
            for k in range(min(open_tasks, rng.randint(5, min(10, open_tasks)))):
                columns[k] = bottleneck_col

        tasks: list[dict[str, Any]] = []
        for idx_t in range(open_tasks):
            created_h = -float(rng.randint(12, 45) * 24)
            due_h = float(rng.randint(5, 28) * 24) if rng.random() < 0.65 else None
            last_activity_h = -float(rng.randint(0, 5) * 24 + rng.randint(0, 20))
            tasks.append(
                {
                    "assignee": assignments[idx_t],
                    "column": columns[idx_t],
                    "created_h": created_h,
                    "due_h": due_h,
                    "last_activity_h": max(created_h, last_activity_h),
                }
            )

        # Apply exact overdue, at-risk, and stalled states on disjoint/controlled task subsets.
        indices = list(range(open_tasks))
        rng.shuffle(indices)
        cursor = 0

        for idx_t in indices[cursor : cursor + n_overdue]:
            days_late = rng.randint(*overdue_range)
            due_h = -float(days_late * 24 + rng.randint(1, 22))
            tasks[idx_t]["due_h"] = due_h
            tasks[idx_t]["created_h"] = min(tasks[idx_t]["created_h"], due_h - float(rng.randint(4, 20) * 24))
        cursor += n_overdue

        for idx_t in indices[cursor : cursor + n_at_risk]:
            rem_h = float(rng.randint(*at_risk_hours_range))
            min_window_h = max(48.0, rem_h / 0.18 + 12.0)
            window_h = min_window_h + float(rng.randint(12, 144))
            tasks[idx_t]["due_h"] = rem_h
            tasks[idx_t]["created_h"] = rem_h - window_h
            tasks[idx_t]["last_activity_h"] = -float(rng.randint(50, 140))
        cursor += n_at_risk

        # Pick stalled tasks (preferring bottleneck column first if force_bottleneck is enabled).
        stalled_pool = [k for k in range(open_tasks) if bottleneck_col and columns[k] == bottleneck_col]
        stalled_pool.extend([k for k in indices if k not in stalled_pool])
        for idx_t in stalled_pool[:n_stalled]:
            idle_days = rng.randint(*stalled_range)
            idle_h = -float(idle_days * 24 + rng.randint(1, 22))
            tasks[idx_t]["last_activity_h"] = idle_h
            tasks[idx_t]["created_h"] = min(tasks[idx_t]["created_h"], idle_h - 48.0)

        state = _analyze_workspace_like_production(
            workspace_name=f"Workspace #{len(snapshots) + 1}",
            board_count=board_count,
            tasks=tasks,
        )
        if not state["signals"]:
            tasks[0]["last_activity_h"] = -float(rng.randint(8, 10) * 24)
            tasks[0]["created_h"] = min(tasks[0]["created_h"], tasks[0]["last_activity_h"] - 48.0)
            state = _analyze_workspace_like_production(
                workspace_name=f"Workspace #{len(snapshots) + 1}",
                board_count=board_count,
                tasks=tasks,
            )

        if state["signals"]:
            i += 1
            snapshots.append({"id": f"observer-v2-{i:05d}", "state": state})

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
            "criteria": {
                "true": "Cần báo ngay: đang chặn tiến độ hoặc sắp đổ vỡ cam kết.",
                "false": "Chưa cần báo khẩn: có thể xử lý trong nhịp làm việc bình thường.",
            },
        },
        "dominoRisk": {
            "type": "noul",
            "instructions": "Nếu để nguyên, tình hình này có nguy cơ kéo theo đổ vỡ dây chuyền của cả sprint không?",
            "criteria": {
                "true": "Có nguy cơ lan sang các thẻ hoặc mốc cam kết khác.",
                "false": "Ảnh hưởng khu trú ở một thẻ hoặc một người.",
            },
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
    val_ratio: float,
    seed: int,
    key_extractor: Any,
    preserve_gold_path: Path | None = None,
) -> None:
    rng = random.Random(seed)
    preserved_by_id: dict[str, dict[str, Any]] = {}
    if preserve_gold_path and preserve_gold_path.exists():
        for g_row in _read_jsonl(preserve_gold_path):
            if "id" in g_row:
                preserved_by_id[str(g_row["id"])] = g_row

    gold: list[dict[str, Any]] = []
    remaining_rows: list[dict[str, Any]] = []
    if preserved_by_id:
        seen_gold_ids: set[str] = set()
        for row in rows:
            rid = str(row.get("id", ""))
            if rid in preserved_by_id and rid not in seen_gold_ids:
                # Preserve any human-audited `gold_*` fields and `reviewer_note` from the locked gold file.
                merged = dict(row)
                for k in ("gold_domain", "gold_workType", "gold_priority", "gold_needsSecurityReview", "reviewer_note"):
                    if k in preserved_by_id[rid]:
                        merged[k] = preserved_by_id[rid][k]
                gold.append(merged)
                seen_gold_ids.add(rid)
            else:
                remaining_rows.append(row)
        print(f"[Stage 1C:{prefix}] Locked {len(gold)} preserved gold_test rows from {preserve_gold_path.name}.")
    else:
        remaining_rows = list(rows)

    buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for row in remaining_rows:
        buckets[str(key_extractor(row))].append(row)

    train: list[dict[str, Any]] = []
    val: list[dict[str, Any]] = []

    if not preserved_by_id:
        total = max(1, len(remaining_rows))
        gold_ratio = min(0.25, gold_count / total)
        for bucket_rows in buckets.values():
            rng.shuffle(bucket_rows)
            n = len(bucket_rows)
            n_gold = max(1, int(round(n * gold_ratio))) if n >= 5 else 0
            rem = bucket_rows[n_gold:]
            n_val = max(1, int(round(len(rem) * val_ratio))) if len(rem) >= 4 else 0
            gold.extend(bucket_rows[:n_gold])
            val.extend(rem[:n_val])
            train.extend(rem[n_val:])
    else:
        for bucket_rows in buckets.values():
            rng.shuffle(bucket_rows)
            n_val = max(1, int(round(len(bucket_rows) * val_ratio))) if len(bucket_rows) >= 4 else 0
            val.extend(bucket_rows[:n_val])
            train.extend(bucket_rows[n_val:])

    rng.shuffle(train)
    rng.shuffle(val)
    rng.shuffle(gold)

    _write_jsonl(out_dir / f"{prefix}_train.jsonl", train)
    _write_jsonl(out_dir / f"{prefix}_val.jsonl", val)
    _write_jsonl(out_dir / f"{prefix}_gold_test.jsonl", gold)
    print(f"[Stage 1C:{prefix}] Stratified split saved → train={len(train)}, val={len(val)}, gold_test={len(gold)}")


def _archive_v1_observer_files(out_dir: Path) -> None:
    archive_dir = out_dir / "v1_archive"
    moved = 0
    for name in (
        "observer_raw_snapshots.jsonl",
        "observer_distilled.jsonl",
        "observer_train.jsonl",
        "observer_val.jsonl",
        "observer_gold_test.jsonl",
    ):
        src = out_dir / name
        if src.exists():
            archive_dir.mkdir(parents=True, exist_ok=True)
            dst = archive_dir / name
            if dst.exists():
                dst.unlink()
            shutil.move(str(src), str(dst))
            moved += 1
    if moved > 0:
        print(f"[Reset Observer] Archived {moved} v1 observer files to {archive_dir}.")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Resumable Synthetic Distillation Dataset Generator v2 (DeepSeek prompts + Jev 1.13 Teacher)."
    )
    parser.add_argument(
        "--stage",
        choices=["all", "prompts-only", "distill-only"],
        default="all",
        help="Run full pipeline, only DeepSeek prompt synthesis, or only Jev Teacher distillation.",
    )
    parser.add_argument("--triage-samples", type=int, default=4000)
    parser.add_argument("--observer-samples", type=int, default=1500)
    parser.add_argument("--gold-test-size", type=int, default=250)
    parser.add_argument("--val-ratio", type=float, default=0.19, help="Validation share of non-gold samples (~700 for 4k).")
    parser.add_argument("--prompt-batch-size", type=int, default=25)
    parser.add_argument("--deepseek-model", default="deepseek-chat")
    parser.add_argument("--jev-workers", type=int, default=4, help="Concurrent Jev Teacher HTTP requests.")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out-dir", type=Path, default=Path("ml-pipeline/data"))
    parser.add_argument(
        "--reset-observer",
        action="store_true",
        help="Archive v1 observer files to v1_archive/ and regenerate fresh production-faithful observer snapshots.",
    )
    parser.add_argument(
        "--preserve-gold-file",
        type=Path,
        default=None,
        help="Optional existing triage_gold_test.jsonl whose row IDs (and gold_* labels) remain locked in gold_test.",
    )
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
        obs = synthesize_observer_snapshots(min(300, args.observer_samples), args.seed)
        sig_types = Counter(s["type"] for r in obs for s in r["state"]["signals"])
        at_risk_weights = [s["weight"] for r in obs for s in r["state"]["signals"] if s["type"] == "AtRiskDeadline"]
        print(f"[Dry-Run] Synthesized {len(obs)} production-faithful observer snapshots (0 API calls).")
        print(f"[Dry-Run] Signal distribution: {dict(sig_types)}")
        if at_risk_weights:
            print(f"[Dry-Run] AtRiskDeadline weight range (remaining days): min={min(at_risk_weights)}, max={max(at_risk_weights)}")
        return

    if args.reset_observer:
        _archive_v1_observer_files(args.out_dir)

    # ---- Stage 1A: Synthesize unique bilingual task prompts via DeepSeek + production-faithful Observer ----
    if args.stage in ("all", "prompts-only"):
        triage_prompts = synthesize_triage_prompts_with_deepseek(
            target_count=args.triage_samples,
            out_path=raw_prompts_path,
            distilled_path=triage_distilled_path,
            batch_size=args.prompt_batch_size,
            deepseek_model=args.deepseek_model,
            seed=args.seed,
        )
        if not observer_raw_path.exists():
            observer_snapshots = synthesize_observer_snapshots(args.observer_samples, args.seed + 101)
            _write_jsonl(observer_raw_path, observer_snapshots)
            sig_types = Counter(s["type"] for r in observer_snapshots for s in r["state"]["signals"])
            print(f"[Stage 1A] Saved {len(observer_snapshots)} Observer snapshots to {observer_raw_path} (signals={dict(sig_types)}).")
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
        observer_snapshots = synthesize_observer_snapshots(args.observer_samples, args.seed + 101)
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
        val_ratio=args.val_ratio,
        seed=args.seed,
        key_extractor=lambda r: ((r.get("teacher_answers") or {}).get("domain") or {}).get("choice", "Unknown"),
        preserve_gold_path=args.preserve_gold_file,
    )
    stratified_split_and_save(
        "observer",
        observer_rows,
        args.out_dir,
        gold_count=min(args.gold_test_size, len(observer_rows) // 5),
        val_ratio=0.20,
        seed=args.seed + 7,
        key_extractor=lambda r: int(round(float(((r.get("teacher_answers") or {}).get("severity") or {}).get("score", 1.0)))),
        preserve_gold_path=None,
    )

    print(
        f"Distillation complete! Triage cost=${triage_cost:.6f}, Observer cost=${observer_cost:.6f}, "
        f"Total=${triage_cost + observer_cost:.6f}."
    )


if __name__ == "__main__":
    main()
