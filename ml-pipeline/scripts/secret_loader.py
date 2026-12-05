"""
Safe runtime credential & config resolver for `ml-pipeline/` scripts (Phase 15.6).

Reads values ONLY in memory at runtime, following TeamNexus's 2-layer local config
precedence (highest → lowest):
  1. Explicit OS environment variable (e.g. `DEEPSEEK_API_KEY`, `OPENROUTER_API_KEY`, `Jev__Model`).
  2. `.NET User Secrets` bound to `src/TeamNexus.Api/TeamNexus.Api.csproj`
     (Group 1 secrets: `DeepSeek:ApiKey`, `Jev:ApiKey`, ...).
  3. Repo-root `.env` file (Group 2 operational knobs: `Jev__Model`, `Jev__DecisionsPath`,
     `Jev__BaseUrl`, `DeepSeek__BaseUrl`, ...).

Security invariant: NEVER prints or logs raw key values.
"""

from __future__ import annotations

import json
import os
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any


def _find_repo_root() -> Path:
    here = Path(__file__).resolve()
    for parent in [here.parent, *here.parents]:
        if (parent / "TeamNexus.sln").exists():
            return parent
    return Path.cwd()


def _read_user_secrets_id(csproj_path: Path) -> str | None:
    if not csproj_path.exists():
        return None
    try:
        tree = ET.parse(csproj_path)
        root = tree.getroot()
        for elem in root.iter():
            if elem.tag.endswith("UserSecretsId") and elem.text and elem.text.strip():
                return elem.text.strip()
    except ET.ParseError:
        return None
    return None


def _user_secrets_file(secrets_id: str) -> Path:
    if os.name == "nt":
        appdata = os.getenv("APPDATA")
        if appdata:
            return Path(appdata) / "Microsoft" / "UserSecrets" / secrets_id / "secrets.json"
    return Path.home() / ".microsoft" / "usersecrets" / secrets_id / "secrets.json"


def _load_user_secrets_dict() -> dict[str, Any]:
    repo_root = _find_repo_root()
    csproj = repo_root / "src" / "TeamNexus.Api" / "TeamNexus.Api.csproj"
    secrets_id = _read_user_secrets_id(csproj)
    if not secrets_id:
        return {}

    path = _user_secrets_file(secrets_id)
    if not path.exists():
        return {}

    try:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def _lookup_secret(secrets: dict[str, Any], colon_key: str) -> str | None:
    # .NET User Secrets commonly stores flat colon keys ("DeepSeek:ApiKey"),
    # but nested JSON objects ({"DeepSeek": {"ApiKey": "..."}}) are also valid.
    for key, val in secrets.items():
        if key.lower() == colon_key.lower() and isinstance(val, str) and val.strip():
            return val.strip()

    parts = colon_key.split(":")
    cursor: Any = secrets
    for part in parts:
        if not isinstance(cursor, dict):
            return None
        matched = next((v for k, v in cursor.items() if k.lower() == part.lower()), None)
        cursor = matched

    return cursor.strip() if isinstance(cursor, str) and cursor.strip() else None


def _parse_dotenv_value(raw_value: str) -> str:
    if not raw_value:
        return ""
    if raw_value[0] == '"':
        chars: list[str] = []
        i = 1
        while i < len(raw_value):
            ch = raw_value[i]
            if ch == "\\" and i + 1 < len(raw_value):
                nxt = raw_value[i + 1]
                chars.append({"n": "\n", "r": "\r", "t": "\t", '"': '"', "\\": "\\"}.get(nxt, nxt))
                i += 2
                continue
            if ch == '"':
                break
            chars.append(ch)
            i += 1
        return "".join(chars)
    if raw_value[0] == "'":
        end = raw_value.find("'", 1)
        return raw_value[1:end] if end >= 1 else raw_value[1:]
    for i in range(1, len(raw_value)):
        if raw_value[i] == "#" and raw_value[i - 1].isspace():
            return raw_value[:i].rstrip()
    return raw_value.rstrip()


def _load_repo_dotenv_dict() -> dict[str, str]:
    path = _find_repo_root() / ".env"
    if not path.exists():
        return {}
    entries: dict[str, str] = {}
    try:
        for raw_line in path.read_text(encoding="utf-8-sig").splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith(("export ", "export\t")):
                line = line[6:].lstrip()
            if "=" not in line:
                continue
            key, raw_val = line.split("=", 1)
            key = key.strip()
            if not key:
                continue
            val = _parse_dotenv_value(raw_val.lstrip()).strip()
            normalized = key.replace("__", ":").lower()
            entries[key.lower()] = val
            entries[normalized] = val
    except OSError:
        return {}
    return entries


def resolve_secret(env_names: list[str], user_secret_keys: list[str]) -> tuple[str | None, str]:
    """
    Returns `(secret_value, source_label)` without ever exposing the value in `source_label`.
    Precedence: OS env > .NET User Secrets > repo-root `.env`.
    """
    for env_name in env_names:
        val = os.getenv(env_name, "").strip()
        if val:
            return val, f"env:{env_name}"

    secrets = _load_user_secrets_dict()
    for key in user_secret_keys:
        val = _lookup_secret(secrets, key)
        if val:
            return val, f"dotnet-user-secrets:{key}"

    dotenv = _load_repo_dotenv_dict()
    for key in [*env_names, *user_secret_keys]:
        val = dotenv.get(key.lower(), "").strip()
        if val:
            return val, f"dotenv:{key}"

    return None, "missing"


def resolve_deepseek_config() -> tuple[str | None, str, str]:
    """Returns `(api_key, base_url, source_label)` for DeepSeek."""
    key, source = resolve_secret(["DEEPSEEK_API_KEY"], ["DeepSeek:ApiKey"])
    base_url, _ = resolve_secret(["DEEPSEEK_BASE_URL"], ["DeepSeek:BaseUrl"])
    return key, (base_url or "https://api.deepseek.com").rstrip("/"), source


def resolve_jev_config() -> tuple[str | None, str, str, str, str]:
    """Returns `(api_key, base_url, decisions_path, model, source_label)` for Jev (OpenRouter)."""
    key, source = resolve_secret(["OPENROUTER_API_KEY", "JEV_API_KEY"], ["Jev:ApiKey"])
    base_url, _ = resolve_secret(["JEV_BASE_URL"], ["Jev:BaseUrl"])
    decisions_path, _ = resolve_secret(["JEV_DECISIONS_PATH"], ["Jev:DecisionsPath"])
    model, _ = resolve_secret(["JEV_MODEL"], ["Jev:Model"])
    return (
        key,
        (base_url or "https://openrouter.ai").rstrip("/"),
        decisions_path or "/api/alpha/decisions",
        model or "typesafe/jev-1.13",
        source,
    )
