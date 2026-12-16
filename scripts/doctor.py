#!/usr/bin/env python
"""Readiness check for the fixed 3D-print workflow.

Usage: D:\\AI3D\\.venv\\Scripts\\python.exe D:\\AI3D\\scripts\\doctor.py [--json]
"""
from __future__ import annotations

import argparse
import importlib.util
import json
import os
import re
import shutil
import socket
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402


def module_ok(name: str):
    spec = importlib.util.find_spec(name)
    if not spec:
        return False, None
    try:
        mod = __import__(name)
        version = getattr(mod, "__version__", None)
        return True, version
    except Exception as exc:  # pragma: no cover
        return False, f"import error: {exc}"


def port_open(host: str, port: int, timeout: float = 1.5) -> bool:
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def bambu_version(cfg: dict):
    exe = Path(cfg["paths"]["bambu_studio"])
    if not exe.exists():
        return None, "missing executable"
    conf = Path(os.environ.get("APPDATA", "")) / "BambuStudio" / "BambuStudio.conf"
    if conf.exists():
        try:
            m = re.search(r'"header"\s*:\s*"BambuStudio\s+([^"]+)"', conf.read_text(encoding="utf-8", errors="replace"))
            if m:
                return m.group(1), None
        except OSError:
            pass
    return "unknown", None


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--json", action="store_true", help="machine-readable output")
    args = parser.parse_args()

    cfg = common.load_config()
    root = Path(cfg["paths"]["root"])
    report: dict = {"root": str(root), "checks": {}, "warnings": [], "ready": True}
    checks = report["checks"]

    # Paths
    for key in ("root", "inbox", "jobs", "bambu_studio", "bambu_resources"):
        p = Path(cfg["paths"][key])
        checks[f"path:{key}"] = {"ok": p.exists(), "path": str(p)}
        if key in ("root", "inbox", "jobs") and not p.exists():
            report["ready"] = False
            report["warnings"].append(f"missing path: {p}")

    # Bambu Studio
    exe = Path(cfg["paths"]["bambu_studio"])
    ver, ver_err = bambu_version(cfg)
    checks["bambu_studio"] = {"ok": exe.exists(), "path": str(exe), "version": ver, "note": ver_err}

    # SolidWorks
    sw = Path(cfg["paths"]["solidworks"])
    sw_automation_script = root / "scripts" / "solidworks_model.py"
    sw_open_script = root / "scripts" / "open_solidworks.py"
    sw_sync_script = root / "scripts" / "solidworks_sync.py"
    sw_status_script = root / "scripts" / "solidworks_status.py"
    sw_win32_ok, sw_win32_version = module_ok("win32com")
    sw_ready = (
        sw.exists()
        and sw_win32_ok
        and sw_automation_script.exists()
        and sw_open_script.exists()
        and sw_sync_script.exists()
        and sw_status_script.exists()
    )
    checks["solidworks"] = {
        "ok": sw_ready,
        "path": str(sw),
        "script": str(sw_automation_script),
        "open_script": str(sw_open_script),
        "sync_script": str(sw_sync_script),
        "status_script": str(sw_status_script),
        "pywin32": {"ok": sw_win32_ok, "version": str(sw_win32_version) if sw_win32_version else None},
    }
    if not sw_win32_ok:
        report["warnings"].append(
            "pywin32 missing (required for SolidWorks auto-modeling); run: "
            "uv pip install --python D:\\AI3D\\.venv\\Scripts\\python.exe pywin32"
        )
    if not sw_automation_script.exists():
        report["warnings"].append(f"SolidWorks automation script missing: {sw_automation_script}")
    if not sw_open_script.exists():
        report["warnings"].append(f"SolidWorks open helper missing: {sw_open_script}")
    if not sw_sync_script.exists():
        report["warnings"].append(f"SolidWorks sync helper missing: {sw_sync_script}")
    if not sw_status_script.exists():
        report["warnings"].append(f"SolidWorks status helper missing: {sw_status_script}")

    # Blender
    blender = cfg["paths"].get("blender")
    blender_path = Path(blender) if blender else None
    if not blender_path or not blender_path.exists():
        found = shutil.which("blender")
        blender_path = Path(found) if found else None
    checks["blender"] = {"ok": bool(blender_path and blender_path.exists()), "path": str(blender_path) if blender_path else None}
    if not checks["blender"]["ok"]:
        report["warnings"].append("Blender not installed/configured (recommended for appearance-route review rendering).")

    # Python modules
    mods = {}
    optional_note = {
        "pymeshlab": "optional for QA",
        "paho": "required for the print gateway (paho-mqtt)",
        "win32com": "required for SolidWorks auto-modeling",
    }
    for name in ("bambox", "trimesh", "PIL", "numpy", "scipy", "pymeshlab", "manifold3d", "paho", "win32com"):
        ok, version = module_ok(name)
        mods[name] = {"ok": ok, "version": str(version) if version else None}
        if not ok:
            suffix = f" ({optional_note[name]})" if name in optional_note else ""
            report["warnings"].append(f"Python module missing: {name}{suffix}")
    checks["python_modules"] = mods
    if not all(mods[n]["ok"] for n in ("bambox", "trimesh", "PIL")):
        report["ready"] = False
        report["warnings"].append("Core Python modules missing; run: uv pip install --python D:\\AI3D\\.venv\\Scripts\\python.exe bambox[thumbnail] trimesh Pillow")

    # Env keys (report presence only, never values)
    env_keys = {}
    for label, key in (("tencent_tokenhub", "TENCENT_TOKENHUB_API_KEY"), ("tripo", "TRIPO_API_KEY")):
        env_keys[label] = {"env": key, "set": bool(os.environ.get(key))}
        if not env_keys[label]["set"]:
            report["warnings"].append(f"API key not configured: {key}")
    checks["api_keys"] = env_keys

    # Printer
    ip = os.environ.get(cfg["printer"].get("ip_env", "BAMBU_IP")) or cfg["printer"].get("ip")
    serial = os.environ.get(cfg["printer"].get("serial_env", "BAMBU_SN")) or cfg["printer"].get("serial")
    access = bool(os.environ.get(cfg["printer"].get("access_code_env", "BAMBU_ACCESS_CODE")))
    printer = {"ip": ip, "serial_set": bool(serial), "access_code_set": access, "mode": cfg["printer"].get("mode")}
    if ip:
        printer["mqtt_8883"] = port_open(ip, 8883)
        printer["ftps_990"] = port_open(ip, 990)
        if not (printer["mqtt_8883"] and printer["ftps_990"]):
            report["warnings"].append("Printer IP configured but 8883/990 are not both reachable.")
    else:
        report["warnings"].append("Printer not configured: use the workbench Printer setup (or BAMBU_IP/BAMBU_SN/BAMBU_ACCESS_CODE) and choose mode A or B.")
    checks["printer"] = printer
    gateway_scripts = {
        "print_gateway": (root / "scripts" / "print_gateway.py").exists(),
        "configure_printer": (root / "scripts" / "configure_printer.py").exists(),
        "import_bambu_printer": (root / "scripts" / "import_bambu_printer.py").exists(),
    }
    mode = cfg["printer"].get("mode")
    gateway_ready = (
        mode == "A"
        and bool(ip)
        and bool(serial)
        and access
        and all(gateway_scripts.values())
        and mods.get("paho", {}).get("ok", False)
    )
    checks["gateway"] = {
        "ok": all(gateway_scripts.values()) and mods.get("paho", {}).get("ok", False),
        "auto_send_ready": gateway_ready,
        "mode": mode,
        "scripts": gateway_scripts,
    }
    if not all(gateway_scripts.values()):
        report["warnings"].append("Print gateway scripts missing: " + ", ".join(k for k, v in gateway_scripts.items() if not v))

    checks["jobs_writable"] = {"ok": os.access(cfg["paths"]["jobs"], os.W_OK) if Path(cfg["paths"]["jobs"]).exists() else False}
    if not checks["jobs_writable"]["ok"]:
        report["ready"] = False

    if args.json:
        print(json.dumps(report, ensure_ascii=False, indent=2))
    else:
        print("=== 3D workflow readiness ===")
        print(f"Root: {root}")
        print(f"Bambu Studio: {'OK' if checks['bambu_studio']['ok'] else 'MISSING'}  version={ver or '-'}")
        print(
            f"SolidWorks:   {'OK' if checks['solidworks']['ok'] else 'MISSING/INCOMPLETE'} "
            f"(auto-modeling script={'OK' if sw_automation_script.exists() else 'MISSING'}, "
            f"pywin32={'OK' if sw_win32_ok else 'MISSING'})"
        )
        print(f"Blender:      {'OK' if checks['blender']['ok'] else 'NOT INSTALLED'}")
        print("Python libs:  " + ", ".join(f"{n}={'OK' if m['ok'] else 'MISSING'}" for n, m in mods.items()))
        print("API keys:     " + ", ".join(f"{k}={'SET' if v['set'] else 'MISSING'}" for k, v in env_keys.items()))
        print(f"Printer:      ip={ip or '-'} serial={'set' if serial else 'missing'} access_code={'set' if access else 'missing'} mode={cfg['printer'].get('mode') or '-'}")
        if ip:
            print(f"              mqtt8883={'open' if printer.get('mqtt_8883') else 'closed'} ftps990={'open' if printer.get('ftps_990') else 'closed'}")
        print(f"Print gateway: {'AUTO-SEND READY' if gateway_ready else 'not ready (configure Plan A in workbench)'}")
        print(f"Cloud upload consent: {cfg['modeling'].get('cloud_upload_consent')}")
        print(f"Core ready: {report['ready']}")
        if report["warnings"]:
            print("Warnings:")
            for w in report["warnings"]:
                print(" -", w)
    return 0 if report["ready"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
