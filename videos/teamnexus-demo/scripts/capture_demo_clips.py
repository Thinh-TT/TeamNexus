#!/usr/bin/env python3
"""
Automated Playwright screen recorder for TeamNexus Demo Video (1920x1080 @ 60fps).
Records live production flows on https://app.teamnexus.cloud using an authenticated
storage_state.json, injects a clean cursor indicator with click ripples, and encodes
high-bitrate 60fps CFR MP4 clips into assets/clips/.
"""

import argparse
import json
import math
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
        sys.stderr.reconfigure(encoding="utf-8")
    except Exception:
        pass

ROOT = Path(__file__).resolve().parent.parent
TMP_DIR = ROOT / "captures" / "tmp"
RAW_DIR = ROOT / "captures" / "raw"
CLIPS_DIR = ROOT / "assets" / "clips"
STATE_PATH = ROOT / "storage_state.json"
URLS_CACHE = ROOT / "captures" / "session_urls.json"
CHROME_EXE = r"C:\Program Files\Google\Chrome\Application\chrome.exe"

for d in (TMP_DIR, RAW_DIR, CLIPS_DIR):
    d.mkdir(parents=True, exist_ok=True)

os.environ["TEMP"] = str(TMP_DIR)
os.environ["TMP"] = str(TMP_DIR)

# 1746x982 scaled cleanly to 1920x1080 equals ~110% browser zoom
VIEWPORT = {"width": 1746, "height": 982}
VIDEO_SIZE = {"width": 1920, "height": 1080}

CURSOR_INIT_JS = """
(() => {
  if (window.__tnCursorInstalled) return;
  window.__tnCursorInstalled = true;

  const install = () => {
    if (!document.body || document.getElementById('tn-demo-cursor')) return;
    const style = document.createElement('style');
    style.textContent = `
      #tn-demo-cursor {
        position: fixed;
        top: 0;
        left: 0;
        width: 22px;
        height: 22px;
        margin-left: -4px;
        margin-top: -2px;
        pointer-events: none;
        z-index: 2147483647;
        transform: translate3d(-100px, -100px, 0);
        filter: drop-shadow(0 2px 6px rgba(15, 23, 42, 0.35));
      }
      .tn-demo-ripple {
        position: fixed;
        width: 14px;
        height: 14px;
        margin-left: -7px;
        margin-top: -7px;
        border-radius: 9999px;
        border: 2.5px solid #7c3aed;
        background: rgba(124, 58, 237, 0.16);
        pointer-events: none;
        z-index: 2147483646;
        animation: tnRipple 0.55s ease-out forwards;
      }
      @keyframes tnRipple {
        0% { transform: scale(0.6); opacity: 0.95; }
        100% { transform: scale(3.2); opacity: 0; }
      }
    `;
    document.head.appendChild(style);

    const el = document.createElement('div');
    el.id = 'tn-demo-cursor';
    el.innerHTML = `
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
        <path d="M4.5 2.5L19.5 11.2L12.2 13.1L9.2 20.2L4.5 2.5Z"
              fill="#0F172A" stroke="#FFFFFF" stroke-width="1.8" stroke-linejoin="round"/>
      </svg>`;
    document.body.appendChild(el);

    window.addEventListener('mousemove', (e) => {
      el.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    }, { passive: true });

    window.addEventListener('mousedown', (e) => {
      const r = document.createElement('div');
      r.className = 'tn-demo-ripple';
      r.style.left = `${e.clientX}px`;
      r.style.top = `${e.clientY}px`;
      document.body.appendChild(r);
      setTimeout(() => r.remove(), 600);
    }, { passive: true });
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', install);
  } else {
    install();
  }
})();
"""


class DemoCursor:
    def __init__(self, page):
        self.page = page
        self.x = 860.0
        self.y = 460.0

    def move_to(self, tx: float, ty: float, steps: int = 24, duration_ms: int = 480):
        sx, sy = self.x, self.y
        for i in range(1, steps + 1):
            t = i / steps
            # smoothstep
            ease = t * t * (3.0 - 2.0 * t)
            cx = sx + (tx - sx) * ease
            cy = sy + (ty - sy) * ease
            self.page.mouse.move(cx, cy)
            self.page.wait_for_timeout(max(8, duration_ms // steps))
        self.x, self.y = tx, ty

    def glide_to_locator(self, locator, offset_x=0.5, offset_y=0.5, duration_ms=480):
        locator.scroll_into_view_if_needed()
        box = locator.bounding_box()
        if not box:
            raise RuntimeError("Target locator has no bounding box")
        tx = box["x"] + box["width"] * offset_x
        ty = box["y"] + box["height"] * offset_y
        self.move_to(tx, ty, duration_ms=duration_ms)
        return tx, ty

    def click_locator(self, locator, pause_before_ms=220, pause_after_ms=350):
        tx, ty = self.glide_to_locator(locator)
        self.page.wait_for_timeout(pause_before_ms)
        self.page.mouse.click(tx, ty)
        self.page.wait_for_timeout(pause_after_ms)


def transcode_to_60fps(src_webm: Path, out_mp4: Path, trim_start: float = 0.0, max_dur: float | None = None):
    cmd = ["ffmpeg", "-y"]
    if trim_start > 0:
        cmd.extend(["-ss", f"{trim_start:.2f}"])
    cmd.extend(["-i", str(src_webm)])
    if max_dur is not None:
        cmd.extend(["-t", f"{max_dur:.2f}"])
    cmd.extend([
        "-vf", "scale=1920:1080:flags=lanczos,fps=60",
        "-an",
        "-c:v", "libx264",
        "-preset", "slow",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        str(out_mp4),
    ])
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    dur = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", str(out_mp4)],
        text=True,
    ).strip()
    print(f"  [ENCODED] {out_mp4.name} -> {dur}s @ 1920x1080 60fps", flush=True)


def discover_urls(playwright) -> dict:
    if URLS_CACHE.exists():
        cached = json.loads(URLS_CACHE.read_text(encoding="utf-8"))
        if cached.get("boardUrl") and cached.get("workspaceId"):
            return cached

    browser = playwright.chromium.launch(executable_path=CHROME_EXE, headless=True)
    ctx = browser.new_context(storage_state=str(STATE_PATH), viewport=VIEWPORT, locale="vi-VN")
    page = ctx.new_page()
    page.goto("https://app.teamnexus.cloud/", timeout=60000)

    try:
        page.wait_for_selector('[data-testid="app-header"]', timeout=25000)
    except Exception:
        browser.close()
        raise RuntimeError("Phiên đăng nhập storage_state.json đã hết hạn hoặc chưa đăng nhập. Hãy chạy scripts/login_session.py trước.")

    if "/login" in page.url:
        browser.close()
        raise RuntimeError("Đang bị chuyển về /login. Hãy chạy lại scripts/login_session.py.")

    # Find workspace "TeamNexus Demo ITGT 2026"
    ws_btn = page.locator("text=TeamNexus Demo ITGT 2026").first
    if ws_btn.count() > 0:
        ws_btn.click()
        page.wait_for_timeout(1200)

    # Extract workspaceId from URL
    ws_url = page.url
    if "/workspaces/" not in ws_url:
        # Try sidebar / workspace selector
        page.goto("https://app.teamnexus.cloud/", timeout=30000)
        page.wait_for_timeout(1500)
        page.locator("text=TeamNexus Demo ITGT 2026").first.click()
        page.wait_for_timeout(1500)
        ws_url = page.url

    parts = ws_url.split("/workspaces/")[1].split("/")
    workspace_id = parts[0]

    # Navigate to boards and click "Sprint Demo · Agentic Delivery"
    page.goto(f"https://app.teamnexus.cloud/workspaces/{workspace_id}/boards", timeout=30000)
    page.wait_for_selector("text=Sprint Demo", timeout=20000)
    page.locator("text=Sprint Demo").first.click()
    page.wait_for_url("**/boards/**", timeout=20000)
    page.wait_for_selector('[data-testid="board-ask-ai-btn"]', timeout=25000)
    # Wait for SignalR "Đã kết nối"
    try:
        page.wait_for_selector("text=Đã kết nối", timeout=30000)
    except Exception:
        pass

    board_url = page.url
    urls = {
        "workspaceId": workspace_id,
        "boardUrl": board_url,
        "dashboardUrl": f"https://app.teamnexus.cloud/workspaces/{workspace_id}/dashboard",
        "knowledgeUrl": f"https://app.teamnexus.cloud/workspaces/{workspace_id}/knowledge",
        "settingsUrl": f"https://app.teamnexus.cloud/workspaces/{workspace_id}/settings",
    }
    URLS_CACHE.write_text(json.dumps(urls, indent=2, ensure_ascii=False), encoding="utf-8")
    ctx.storage_state(path=str(STATE_PATH))
    browser.close()
    print(f"[DISCOVER] Workspace={workspace_id} | Board={board_url}", flush=True)
    return urls


def record_clip(playwright, name: str, url: str, action_fn, headless: bool = False):
    clip_raw_dir = RAW_DIR / name
    if clip_raw_dir.exists():
        shutil.rmtree(clip_raw_dir)
    clip_raw_dir.mkdir(parents=True, exist_ok=True)

    browser = playwright.chromium.launch(
        executable_path=CHROME_EXE,
        headless=headless,
        args=["--disable-notifications", "--disable-infobars"],
    )
    ctx = browser.new_context(
        storage_state=str(STATE_PATH),
        viewport=VIEWPORT,
        record_video_dir=str(clip_raw_dir),
        record_video_size=VIDEO_SIZE,
        locale="vi-VN",
    )
    ctx.add_init_script(CURSOR_INIT_JS)
    page = ctx.new_page()

    t0 = time.monotonic()
    page.goto(url, timeout=60000)
    page.wait_for_selector('[data-testid="app-header"]', timeout=30000)
    page.wait_for_timeout(1200)
    trim_start = time.monotonic() - t0

    cursor = DemoCursor(page)
    cursor.move_to(VIEWPORT["width"] * 0.5, VIEWPORT["height"] * 0.45, steps=10, duration_ms=150)

    print(f"\n[REC] Bắt đầu quay {name}...", flush=True)
    action_fn(page, cursor)
    page.wait_for_timeout(600)

    video = page.video
    ctx.storage_state(path=str(STATE_PATH))
    ctx.close()
    browser.close()

    webm_files = list(clip_raw_dir.glob("*.webm"))
    if not webm_files:
        raise RuntimeError(f"Không tìm thấy file video raw cho {name}")
    out_mp4 = CLIPS_DIR / f"{name}.mp4"
    # Trim the initial navigation/load pause cleanly so the clip opens directly on the warm UI
    transcode_to_60fps(webm_files[0], out_mp4, trim_start=max(0.0, trim_start - 0.15))


def clip_02_triage(page, cursor: DemoCursor):
    page.wait_for_selector("text=Đã kết nối", timeout=30000)
    page.wait_for_timeout(800)
    # Click card TN-1 ("Tối ưu truy vấn PostgreSQL và rà soát phân quyền JWT")
    card = page.locator("text=Tối ưu truy vấn PostgreSQL").first
    cursor.click_locator(card, pause_before_ms=250, pause_after_ms=900)

    page.wait_for_selector('[data-testid="task-detail-number"]', timeout=15000)
    page.wait_for_timeout(1200)

    # Ensure live triage is visible (if skipped or cached, trigger refresh to show fresh ms + confidence)
    manual_btn = page.locator('[data-testid="jev-triage-manual-trigger-btn"]')
    refresh_btn = page.locator('[data-testid="jev-triage-refresh-btn"]')
    if manual_btn.count() > 0:
        cursor.click_locator(manual_btn.first, pause_before_ms=200, pause_after_ms=1800)
    elif refresh_btn.count() > 0 and page.locator('[data-testid="jev-triage-cache-badge"]').count() > 0:
        cursor.click_locator(refresh_btn.first, pause_before_ms=200, pause_after_ms=1800)

    triage_panel = page.locator('[data-testid="jev-triage-panel"]').first
    triage_panel.wait_for(state="visible", timeout=20000)
    cursor.glide_to_locator(triage_panel, offset_x=0.35, offset_y=0.35, duration_ms=600)
    page.wait_for_timeout(3800)

    # Click Apply all if present
    apply_btn = page.locator('[data-testid="jev-triage-apply-all-btn"]')
    if apply_btn.count() > 0 and apply_btn.first.is_enabled():
        cursor.click_locator(apply_btn.first, pause_before_ms=250, pause_after_ms=1600)

    # Open Smart Assignee Suggestion
    assignee_sug = page.locator('[data-testid="assignee-suggestion"]').first
    if assignee_sug.count() > 0:
        btn = assignee_sug.locator("button").first
        if btn.count() > 0:
            cursor.click_locator(btn, pause_before_ms=250, pause_after_ms=2600)
    page.wait_for_timeout(2000)


def clip_03a_rag(page, cursor: DemoCursor):
    page.wait_for_selector("text=Kho tri thức", timeout=20000)
    page.wait_for_timeout(1400)
    row = page.locator("text=Quy trình xử lý thẻ").first
    if row.count() > 0:
        cursor.glide_to_locator(row, offset_x=0.3, offset_y=0.5, duration_ms=700)
    page.wait_for_timeout(2200)
    badge = page.locator("text=Đã lập chỉ mục").first
    if badge.count() > 0:
        cursor.glide_to_locator(badge, offset_x=0.5, offset_y=0.5, duration_ms=550)
    page.wait_for_timeout(2500)


def clip_03b_agent_chat(page, cursor: DemoCursor):
    page.wait_for_selector("text=Đã kết nối", timeout=30000)
    page.wait_for_timeout(800)

    # Trigger Alt + A to open Unified Agent Chat
    page.keyboard.press("Alt+a")
    panel = page.locator('[data-testid="unified-agent-chat-panel"]')
    try:
        panel.wait_for(state="visible", timeout=3000)
    except Exception:
        cursor.click_locator(page.locator('[data-testid="board-ask-ai-btn"]').first)
        panel.wait_for(state="visible", timeout=8000)
    page.wait_for_timeout(900)

    # Select Persona (QA & Security or Tech Lead)
    persona_sel = page.locator('[data-testid="agent-chat-persona-select"]').first
    if persona_sel.count() > 0:
        cursor.click_locator(persona_sel, pause_before_ms=200, pause_after_ms=500)
        opt = page.locator(".ant-select-item-option").filter(has_text="Bảo mật").first
        if opt.count() == 0:
            opt = page.locator(".ant-select-item-option").filter(has_text="Tech Lead").first
        if opt.count() > 0:
            cursor.click_locator(opt, pause_before_ms=150, pause_after_ms=450)

    # Attach TN-1 card
    attach_btn = page.locator('[data-testid="agent-chat-attach-picker-button"]').first
    if attach_btn.count() > 0:
        cursor.click_locator(attach_btn, pause_before_ms=200, pause_after_ms=450)
        pick_tn1 = page.locator('[data-testid^="agent-chat-picker-option-"]').filter(has_text="Tối ưu truy vấn PostgreSQL").first
        if pick_tn1.count() > 0:
            cursor.click_locator(pick_tn1, pause_before_ms=150, pause_after_ms=450)

    # Type prompt grounded in Knowledge Base + request subtasks
    chat_input = page.locator('[data-testid="unified-chat-input"]').first
    cursor.click_locator(chat_input, pause_before_ms=200, pause_after_ms=250)
    prompt = "Dựa vào Kho tri thức dự án cho thẻ TN-1, hãy đề xuất 2 thẻ con kiểm thử phân quyền 404."
    page.keyboard.type(prompt, delay=22)
    page.wait_for_timeout(400)

    send_btn = page.locator('[data-testid="agent-chat-send"]').first
    cursor.click_locator(send_btn, pause_before_ms=150, pause_after_ms=600)

    # Wait for streaming & tool activity + inline approval card
    try:
        page.locator('[data-testid="tool-activity-accordion"]').first.wait_for(state="visible", timeout=25000)
    except Exception:
        pass
    try:
        page.locator('[data-testid^="inline-action-card-"]').first.wait_for(state="visible", timeout=30000)
    except Exception:
        pass

    # Wait until stop button disappears (stream complete)
    for _ in range(30):
        if page.locator('[data-testid="agent-chat-stop"]').count() == 0:
            break
        page.wait_for_timeout(1000)

    # Expand tool activity accordion if collapsed so 19 tools/RAG call shows clearly
    toggle = page.locator('[data-testid="tool-activity-toggle"]').first
    if toggle.count() > 0:
        cursor.click_locator(toggle, pause_before_ms=200, pause_after_ms=1000)

    inline_card = page.locator('[data-testid^="inline-action-card-"]').first
    if inline_card.count() > 0:
        cursor.glide_to_locator(inline_card, offset_x=0.5, offset_y=0.5, duration_ms=600)
    page.wait_for_timeout(3200)


def clip_04a_mcp_settings(page, cursor: DemoCursor):
    tab = page.locator('[data-testid="workspace-mcp-tab"]').first
    tab.wait_for(state="visible", timeout=20000)
    cursor.click_locator(tab, pause_before_ms=300, pause_after_ms=1400)
    page.wait_for_selector('[data-testid="mcp-token-table"]', timeout=20000)
    page.wait_for_timeout(2000)

    # Scroll smoothly to Audit Logs
    audit_tbl = page.locator('[data-testid="mcp-audit-table"]').first
    audit_tbl.scroll_into_view_if_needed()
    cursor.glide_to_locator(audit_tbl, offset_x=0.35, offset_y=0.35, duration_ms=700)
    page.wait_for_timeout(3500)


def clip_04b_mcp_audit_live(page, cursor: DemoCursor):
    tab = page.locator('[data-testid="workspace-mcp-tab"]').first
    tab.wait_for(state="visible", timeout=20000)
    cursor.click_locator(tab, pause_before_ms=200, pause_after_ms=1000)
    audit_tbl = page.locator('[data-testid="mcp-audit-table"]').first
    audit_tbl.wait_for(state="visible", timeout=20000)
    audit_tbl.scroll_into_view_if_needed()
    page.wait_for_timeout(1200)

    refresh_btn = page.locator('[data-testid="refresh-mcp-audit-btn"]').first
    cursor.click_locator(refresh_btn, pause_before_ms=200, pause_after_ms=2200)
    cursor.glide_to_locator(audit_tbl, offset_x=0.45, offset_y=0.28, duration_ms=650)
    page.wait_for_timeout(3500)


def clip_05a_approve_undo(page, cursor: DemoCursor):
    page.wait_for_selector("text=Đã kết nối", timeout=30000)
    page.wait_for_timeout(800)

    # Open Công cụ AI -> Lịch sử AI
    ai_menu = page.locator('[data-testid="board-ai-assistant-dropdown"]').first
    cursor.click_locator(ai_menu, pause_before_ms=250, pause_after_ms=500)
    history_item = page.locator("text=Lịch sử AI").first
    cursor.click_locator(history_item, pause_before_ms=200, pause_after_ms=1200)

    # Expand the first Pending item (ideally MCP)
    chi_tiet = page.locator("button:has-text('Chi tiết')").first
    if chi_tiet.count() > 0:
        cursor.click_locator(chi_tiet, pause_before_ms=200, pause_after_ms=1400)

    # Click Duyệt & áp dụng
    approve_btn = page.locator("button:has-text('Duyệt & áp dụng')").first
    approve_btn.wait_for(state="visible", timeout=15000)
    cursor.click_locator(approve_btn, pause_before_ms=300, pause_after_ms=2600)

    # Click Hoàn tác hành động -> Confirm Hoàn tác
    undo_btn = page.locator("button:has-text('Hoàn tác hành động')").first
    undo_btn.wait_for(state="visible", timeout=15000)
    cursor.click_locator(undo_btn, pause_before_ms=300, pause_after_ms=650)

    confirm_undo = page.locator(".ant-popover button:has-text('Hoàn tác')").last
    confirm_undo.wait_for(state="visible", timeout=8000)
    cursor.click_locator(confirm_undo, pause_before_ms=250, pause_after_ms=2500)


def clip_05b_dashboard_observer(page, cursor: DemoCursor):
    page.wait_for_selector('[data-testid="project-health-gauge"]', timeout=25000)
    page.wait_for_timeout(1500)
    gauge = page.locator('[data-testid="project-health-gauge"]').first
    cursor.glide_to_locator(gauge, offset_x=0.5, offset_y=0.5, duration_ms=650)
    page.wait_for_timeout(2000)

    alerts = page.locator('[data-testid="observer-alerts-preview-list"]')
    if alerts.count() > 0:
        alerts.first.scroll_into_view_if_needed()
        cursor.glide_to_locator(alerts.first, offset_x=0.45, offset_y=0.4, duration_ms=700)
    page.wait_for_timeout(3200)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--clips", default="all", help="Comma-separated list: 02,03a,03b,04a,04b,05a,05b or 'all'")
    parser.add_argument("--headless", action="store_true")
    args = parser.parse_args()

    if not STATE_PATH.exists():
        print(f"[ERROR] Chưa có {STATE_PATH}. Hãy chạy login_session.py trước.", file=sys.stderr)
        sys.exit(2)

    selected = (
        {"02", "03a", "03b", "04a", "04b", "05a", "05b"}
        if args.clips == "all"
        else {c.strip() for c in args.clips.split(",") if c.strip()}
    )

    with sync_playwright() as p:
        urls = discover_urls(p)
        jobs = [
            ("02", "clip-02-triage", urls["boardUrl"], clip_02_triage),
            ("03a", "clip-03a-rag", urls["knowledgeUrl"], clip_03a_rag),
            ("03b", "clip-03b-agent-chat", urls["boardUrl"], clip_03b_agent_chat),
            ("04a", "clip-04a-mcp-settings", urls["settingsUrl"], clip_04a_mcp_settings),
            ("04b", "clip-04b-mcp-audit-live", urls["settingsUrl"], clip_04b_mcp_audit_live),
            ("05a", "clip-05a-approve-undo", urls["boardUrl"], clip_05a_approve_undo),
            ("05b", "clip-05b-dashboard-observer", urls["dashboardUrl"], clip_05b_dashboard_observer),
        ]
        for key, name, url, fn in jobs:
            if key in selected:
                record_clip(p, name, url, fn, headless=args.headless)


if __name__ == "__main__":
    main()
