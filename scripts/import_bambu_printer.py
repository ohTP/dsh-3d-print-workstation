#!/usr/bin/env python
"""Import the current Bambu Studio printer serial + LAN access code (never printed).

Only local Bambu Studio configuration is read. The values are written to
D:\\AI3D\\.env; stdout contains only safe booleans. IP still needs to come from
the printer screen / LAN; this helper does not guess it.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

CONF_PATH = Path(os.environ.get("APPDATA", "")) / "BambuStudio" / "BambuStudio.conf"


def _section(text: str, name: str) -> str:
    match = re.search(rf'"{re.escape(name)}"\s*:\s*\{{(.*?)\}}', text, re.S)
    return match.group(1) if match else ""


def _pairs(section: str) -> dict[str, str]:
    return {key: value for key, value in re.findall(r'"([^"]+)"\s*:\s*"([^"]*)"', section)}


def _choose(serial: str, user_map: dict[str, str], all_map: dict[str, str]) -> tuple[str, str]:
    if serial:
        code = user_map.get(serial) or all_map.get(serial)
        if code:
            return serial, code
        common.fail("requested serial was not found in Bambu Studio settings")
    # Current user's printer first; prefer P1S/P1P serial prefix 01P.
    candidates = [(key, code) for key, code in user_map.items() if key and code]
    if not candidates:
        candidates = [(key, code) for key, code in all_map.items() if key and code]
    if not candidates:
        common.fail("no Bambu Studio printer access code found; enter serial and access code manually")
    for key, code in candidates:
        if key.upper().startswith("01P"):
            return key, code
    return candidates[0]


def main() -> int:
    parser = argparse.ArgumentParser(description="Import serial/access code from local Bambu Studio")
    parser.add_argument("--serial", default="")
    parser.add_argument("--conf", default=str(CONF_PATH))
    args = parser.parse_args()
    conf = Path(args.conf)
    if not conf.exists():
        common.fail(f"Bambu Studio config not found: {conf}")
    text = conf.read_text(encoding="utf-8", errors="replace")
    user_map = _pairs(_section(text, "user_access_code"))
    all_map = _pairs(_section(text, "access_code"))
    serial, code = _choose(args.serial.strip(), user_map, all_map)
    if not serial or not code:
        common.fail("could not read serial/access code from Bambu Studio settings")
    if any(c.isspace() for c in code):
        common.fail("access code in Bambu Studio settings contains whitespace; enter it manually")

    env_path = common.ENV_PATH
    existing: dict[str, str] = {}
    lines: list[str] = []
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
            raw = line.strip()
            if raw and not raw.startswith("#") and "=" in raw:
                existing[raw.split("=", 1)[0].strip()] = raw.split("=", 1)[1].strip().strip("'\"")
    existing["BAMBU_SN"] = serial
    existing["BAMBU_ACCESS_CODE"] = code
    for key in ("BAMBU_IP", "BAMBU_SN", "BAMBU_ACCESS_CODE"):
        if key in existing:
            lines.append(f"{key}={existing[key]}")
    # preserve unrelated lines (comments, other keys)
    if env_path.exists():
        for line in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
            raw = line.strip()
            if not raw or raw.startswith("#") or "=" not in raw:
                lines.append(line)
            else:
                key = raw.split("=", 1)[0].strip()
                if key not in ("BAMBU_IP", "BAMBU_SN", "BAMBU_ACCESS_CODE"):
                    lines.append(line)
    env_path.parent.mkdir(parents=True, exist_ok=True)
    tmp = env_path.with_suffix(".env.tmp")
    tmp.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")
    os.replace(tmp, env_path)
    try:
        os.chmod(env_path, 0o600)
    except OSError:
        pass
    print(
        json.dumps(
            {
                "ok": True,
                "source": "BambuStudio.conf",
                "serial_configured": True,
                "access_code_configured": True,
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
