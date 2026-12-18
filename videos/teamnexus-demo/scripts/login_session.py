#!/usr/bin/env python3
"""
Interactive one-time Playwright login helper for https://app.teamnexus.cloud.
Opens Chrome with a clean viewport, waits for the user to complete OAuth login,
and saves authenticated browser cookies/localStorage to storage_state.json (gitignored).
"""

import json
import os
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

if sys.platform == "win32":
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

ROOT = Path(__file__).resolve().parent.parent
TMP_DIR = ROOT / "captures" / "tmp"
TMP_DIR.mkdir(parents=True, exist_ok=True)
os.environ["TEMP"] = str(TMP_DIR)
os.environ["TMP"] = str(TMP_DIR)

STATE_PATH = ROOT / "storage_state.json"
CHROME_EXE = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME_EXE,
            headless=False,
            args=["--disable-notifications", "--no-default-browser-check"],
        )
        context = browser.new_context(viewport={"width": 1600, "height": 900}, locale="vi-VN")
        page = context.new_page()
        page.goto("https://app.teamnexus.cloud/login", timeout=60000)

        print("\n[AUTH] Vui lòng đăng nhập Google/GitHub trên cửa sổ Chrome vừa mở...")
        print("[AUTH] Đang chờ chuyển vào ứng dụng (tối đa 5 phút)...", flush=True)

        page.wait_for_selector('[data-testid="app-header"]', timeout=300000)
        page.wait_for_timeout(1500)
        context.storage_state(path=str(STATE_PATH))
        meta = {"landingUrl": page.url}
        (ROOT / "captures" / "session_urls.json").write_text(
            json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8"
        )
        print(f"[AUTH] Đã lưu phiên đăng nhập -> {STATE_PATH}")
        print(f"[AUTH] URL hiện tại: {page.url}", flush=True)
        browser.close()


if __name__ == "__main__":
    main()
