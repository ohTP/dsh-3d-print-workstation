#!/usr/bin/env python
"""Build full Bambu Studio machine/process/filament configs from installed presets.

The CLI expects complete configs, not the inherited fragments in resources/profiles/BBL.
This script follows `inherits` chains and merges the fragments into full JSON files.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

SUBS = ("machine", "process", "filament")
TYPE_BY_SUB = {"machine": "machine", "process": "process", "filament": "filament"}


def build_index(resources: Path) -> dict:
    profiles = resources / "profiles" / "BBL"
    index: dict[tuple[str, str], Path] = {}
    for sub in SUBS:
        folder = profiles / sub
        if not folder.exists():
            common.fail(f"Bambu profile folder not found: {folder}")
        for p in folder.glob("*.json"):
            try:
                data = json.loads(p.read_text(encoding="utf-8"))
            except Exception:
                continue
            name = data.get("name")
            if isinstance(name, str) and name:
                index[(sub, name)] = p
    return index


def deep_merge(base: dict, over: dict) -> dict:
    for key, value in over.items():
        if isinstance(value, dict) and isinstance(base.get(key), dict):
            deep_merge(base[key], value)
        else:
            base[key] = value
    return base


def full_config(sub: str, name: str, index: dict) -> dict:
    chain = []
    current = name
    seen = set()
    while current:
        if current in seen:
            common.fail(f"Circular inherits chain for {sub}: {name}")
        seen.add(current)
        path = index.get((sub, current))
        if not path:
            common.fail(f"Preset not found: {sub}:{current}")
        data = json.loads(path.read_text(encoding="utf-8"))
        chain.append(data)
        current = data.get("inherits")
    out: dict = {}
    for data in reversed(chain):
        deep_merge(out, {k: v for k, v in data.items() if k not in ("inherits", "different_settings_to_system")})
    out["from"] = "system"
    out["name"] = name
    out["type"] = TYPE_BY_SUB[sub]
    return out


def check_compat(process: dict, filament: dict, machine: dict) -> list[str]:
    warnings = []
    mname = machine.get("name")
    pcomp = process.get("compatible_printers") or []
    if pcomp and mname not in pcomp:
        warnings.append(f"process '{process.get('name')}' may not support '{mname}' (compatible_printers lacks it)")
    fcomp = filament.get("compatible_printers") or []
    if fcomp and mname not in fcomp:
        warnings.append(f"filament '{filament.get('name')}' may not support '{mname}' (compatible_printers lacks it)")
    return warnings


def build(out: Path, machine_name: str, process_name: str, filament_names: list[str], bed_type: str, resources: Path) -> dict:
    index = build_index(resources)
    machine = full_config("machine", machine_name, index)
    process = full_config("process", process_name, index)
    filaments = [full_config("filament", n, index) for n in filament_names]
    warnings = []
    for f in filaments:
        warnings.extend(check_compat(process, f, machine))

    out.mkdir(parents=True, exist_ok=True)
    common.write_json(out / "machine.json", machine)
    common.write_json(out / "process.json", process)
    fnames = []
    for i, f in enumerate(filaments, 1):
        name = "filament.json" if len(filaments) == 1 else f"filament_{i}.json"
        common.write_json(out / name, f)
        fnames.append(name)
    meta = {
        "generated_at": common.now_iso(),
        "resources": str(resources),
        "machine": machine_name,
        "process": process_name,
        "filaments": filament_names,
        "filament_files": fnames,
        "bed_type": bed_type,
        "warnings": warnings,
    }
    common.write_json(out / "meta.json", meta)
    return meta


def main() -> int:
    cfg = common.load_config()
    p = argparse.ArgumentParser(description="Build full Bambu Studio presets")
    p.add_argument("--out", required=True, help="output directory")
    p.add_argument("--machine", default=cfg["printer"]["machine_preset"])
    p.add_argument("--process", default=cfg["printer"]["process_preset"])
    p.add_argument("--filament", action="append", default=None, help="repeatable; default from config")
    p.add_argument("--bed-type", default=cfg["printer"]["bed_type"])
    p.add_argument("--resources", default=cfg["paths"]["bambu_resources"])
    p.add_argument("--json", action="store_true")
    args = p.parse_args()

    filaments = args.filament or [cfg["printer"]["filament_preset"]]
    meta = build(Path(args.out), args.machine, args.process, filaments, args.bed_type, Path(args.resources))
    if args.json:
        print(json.dumps(meta, ensure_ascii=False, indent=2))
    else:
        print(f"PRESETS_OUT={args.out}")
        print(f"  machine:   {meta['machine']}")
        print(f"  process:   {meta['process']}")
        print(f"  filaments: {', '.join(meta['filaments'])}")
        print(f"  bed:       {meta['bed_type']}")
        for w in meta["warnings"]:
            print("  WARN:", w)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
