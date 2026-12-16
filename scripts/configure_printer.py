#!/usr/bin/env python
"""Save LAN printer connection settings without echoing secrets.

Writes BAMBU_IP / BAMBU_SN / BAMBU_ACCESS_CODE into D:\\AI3D\\.env (preserving all
other entries) and sets printer.mode in config/workflow.json. The access code is
passed only via the AI3D_PRINTER_ACCESS_CODE environment variable, never argv.
"""
from __future__ import annotations

import argparse
import ipaddress
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

ENV_PATH = common.ENV_PATH
CONFIG_PATH = common.CONFIG_PATH
KEYS = ("BAMBU_IP", "BAMBU_SN", "BAMBU_ACCESS_CODE")


def _clean(value: str | None) -> str:
    return (value or "").strip()


def _valid_host(value: str) -> bool:
    if not value or len(value) > 253 or any(c.isspace() for c in value):
        return False
    try:
        addr = ipaddress.ip_address(value)
        return bool(addr.is_private or addr.is_loopback or addr.is_link_local)
    except ValueError:
        # Local hostname (e.g. printer.local). Private-IP routing is the intended
        # deployment; reject obvious public/URL shapes.
        return not (value.startswith("http") or "/" in value or ":" in value)


def _valid_serial(value: str) -> bool:
    return bool(re.fullmatch(r"[A-Za-z0-9_-]{4,40}", value))


def _valid_code(value: str) -> bool:
    return bool(value) and len(value) <= 64 and not any(c.isspace() for c in value)


def _read_env() -> dict[str, str]:
    result: dict[str, str] = {}
    if ENV_PATH.exists():
        for line in ENV_PATH.read_text(encoding="utf-8", errors="replace").splitlines():
            raw = line.strip()
            if not raw or raw.startswith("#") or "=" not in raw:
                continue
            key, value = raw.split("=", 1)
            result[key.strip()] = value.strip().strip("'\"")
    return result


def _write_env(values: dict[str, str]) -> None:
    existing_lines: list[str] = []
    seen: set[str] = set()
    if ENV_PATH.exists():
        for line in ENV_PATH.read_text(encoding="utf-8", errors="replace").splitlines():
            raw = line.strip()
            if raw and not raw.startswith("#") and "=" in raw:
                key = raw.split("=", 1)[0].strip()
                if key in values and key not in seen:
                    existing_lines.append(f"{key}={values[key]}")
                    seen.add(key)
                    continue
            existing_lines.append(line)
    for key, value in values.items():
        if key not in seen:
            existing_lines.append(f"{key}={value}")
    ENV_PATH.parent.mkdir(parents=True, exist_ok=True)
    tmp = ENV_PATH.with_suffix(".env.tmp")
    tmp.write_text("\n".join(existing_lines).rstrip() + "\n", encoding="utf-8")
    os.replace(tmp, ENV_PATH)
    try:
        os.chmod(ENV_PATH, 0o600)
    except OSError:
        pass


def main() -> int:
    parser = argparse.ArgumentParser(description="Save Bambu LAN printer settings")
    parser.add_argument("--mode", choices=["A", "B"], required=True)
    parser.add_argument("--ip", default="")
    parser.add_argument("--serial", default="")
    args = parser.parse_args()

    ip = _clean(args.ip)
    serial = _clean(args.serial)
    access_code = _clean(os.environ.get("AI3D_PRINTER_ACCESS_CODE", ""))
    if ip and not _valid_host(ip):
        common.fail("IP/hostname must be a private LAN address or local hostname")
    if serial and not _valid_serial(serial):
        common.fail("serial must be 4-40 letters/digits/_/-")
    if access_code and not _valid_code(access_code):
        common.fail("access code must be non-empty and contain no whitespace")

    existing = _read_env()
    merged = {key: existing.get(key, "") for key in KEYS}
    if ip:
        merged["BAMBU_IP"] = ip
    if serial:
        merged["BAMBU_SN"] = serial
    if access_code:
        merged["BAMBU_ACCESS_CODE"] = access_code

    if args.mode == "A":
        missing = [key for key in KEYS if not merged.get(key)]
        if missing:
            common.fail(f"mode A requires {', '.join(missing)}; enter the missing values and save again")

    _write_env({key: merged[key] for key in KEYS if merged.get(key)})
    cfg = common.load_config()
    cfg.setdefault("printer", {})["mode"] = args.mode
    common.write_json(CONFIG_PATH, cfg)
    print(
        json.dumps(
            {
                "ok": True,
                "mode": args.mode,
                "ip": merged.get("BAMBU_IP") or None,
                "serial_configured": bool(merged.get("BAMBU_SN")),
                "access_code_configured": bool(merged.get("BAMBU_ACCESS_CODE")),
                "access_code_changed": bool(access_code),
            },
            ensure_ascii=False,
        )
    )
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SystemExit:
        raise
    except Exception as exc:
        common.fail(str(exc))
