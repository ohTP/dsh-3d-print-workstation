#!/usr/bin/env python
"""Create a job folder from attached images/models.

Usage:
  python intake.py --title "猫摆件" --mode ai --images "C:\\path\\a.png" --notes "高约 120mm，白色 PLA"
  python intake.py --title "支架" --mode solidworks --target-size "80x40x20mm" --material "PETG"
  (solidworks jobs may omit --images when --notes/--target-size carry the dimensions)
If --images is omitted, accepted files in D:\\AI3D\\inbox are copied.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Create a fixed-workflow 3D print job")
    parser.add_argument("--title", default="untitled", help="short human title")
    parser.add_argument("--mode", choices=["ai", "solidworks", "replica"], default="ai")
    parser.add_argument("--images", nargs="*", default=[], help="image/model paths; omit to use inbox")
    parser.add_argument("--notes", default="", help="free-form brief / requirements")
    parser.add_argument("--material", default="", help="e.g. PLA, PETG, ABS")
    parser.add_argument("--color", default="", help="color / multi-color requirements")
    parser.add_argument("--target-size", default="", help="e.g. 120mm high, or 80x40x20mm")
    parser.add_argument("--source", default="chat", help="chat / inbox / folder")
    parser.add_argument("--from-inbox", action="store_true", help="explicitly use inbox even if images are given")
    args = parser.parse_args()

    cfg = common.load_config()
    root = Path(cfg["paths"]["root"])
    inbox = Path(cfg["paths"]["inbox"])

    source_paths: list[Path] = []
    if args.images and not args.from_inbox:
        source_paths = [Path(p) for p in args.images]
        source_label = args.source if args.source != "chat" else "chat"
    else:
        if inbox.exists():
            source_paths = [p for p in sorted(inbox.iterdir()) if p.is_file() and p.suffix.lower() in common.ACCEPTED_EXTS]
        source_label = "inbox"
        if not source_paths and args.mode == "solidworks" and (args.notes.strip() or args.target_size.strip()):
            # Functional parts can start from dimensions/requirements without an attached image.
            source_label = "requirements"
        elif not source_paths:
            common.fail(
                "No images/models given and inbox is empty. Attach images in chat and pass their paths with --images, "
                f"or drop files into {inbox}."
            )

    job_id = common.new_job_id(args.title, cfg)
    jdir = common.job_dir(job_id, cfg)
    for sub in ("input", "review", "final", "slice", "print"):
        (jdir / sub).mkdir(parents=True, exist_ok=True)

    inputs = []
    for src in source_paths:
        dest, ext = common.copy_input(src, jdir / "input")
        inputs.append(
            {
                "file": str(dest.relative_to(jdir)).replace("\\", "/"),
                "name": dest.name,
                "kind": "image" if ext in common.IMAGE_EXTS else "model",
                "bytes": dest.stat().st_size,
                "sha256": common.sha256_file(dest),
                "original_name": src.name,
            }
        )

    ts = common.now_iso()
    manifest = {
        "schema": 1,
        "job_id": job_id,
        "title": args.title,
        "mode": args.mode,
        "state": "intake",
        "created_at": ts,
        "updated_at": ts,
        "source": source_label,
        "brief": {
            "notes": args.notes,
            "material": args.material,
            "color": args.color,
            "target_size": args.target_size,
        },
        "inputs": inputs,
        "selected_model": None,
        "candidates": [],
        "gates": {
            "G1": {"status": "pending"},
            "G2": {"status": "pending"},
            "G3": {"status": "pending"},
        },
        "files": {},
        "events": [
            {
                "at": ts,
                "type": "job_created",
                "detail": f"{len(inputs)} input file(s), route={args.mode}",
            }
        ],
    }
    common.write_json(jdir / "manifest.json", manifest)

    print(f"JOB_ID={job_id}")
    print(f"JOB_DIR={jdir}")
    print(f"MODE={args.mode}")
    print(f"INPUTS={len(inputs)}")
    for it in inputs:
        print(f"  - {it['file']}  sha256={it['sha256'][:16]}  {it['bytes']} bytes")
    print("NEXT: route/requirements -> modeling; set state 'modeling' when work starts.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
