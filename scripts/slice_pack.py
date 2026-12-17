#!/usr/bin/env python
"""Slice a model with Bambu Studio CLI, export settings, and pack a proven .gcode.3mf.

Validated path on this machine:
  full presets -> project.3mf -> CLI slice (gcode + result.json) -> CLI export settings
  -> bambox pack + validate -> print/job.gcode.3mf

The official CLI path `--slice 1 --export-3mf` is also supported by 02.08.02.61 but crashed
in this environment when combined with slicing; this script avoids that path.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
import presets as presets_mod  # noqa: E402


def bambu_version() -> str:
    conf = Path(os.environ.get("APPDATA", "")) / "BambuStudio" / "BambuStudio.conf"
    if conf.exists():
        try:
            m = re.search(r'"header"\s*:\s*"BambuStudio\s+([^"]+)"', conf.read_text(encoding="utf-8", errors="replace"))
            if m:
                return m.group(1)
        except OSError:
            pass
    return "02.08.02.61"


def run_cli(exe: Path, args: list[str], cwd: Path, timeout: int = 300) -> int:
    cwd.mkdir(parents=True, exist_ok=True)
    proc = subprocess.run(
        [str(exe), *args],
        cwd=str(cwd),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        timeout=timeout,
    )
    return proc.returncode


def read_result(path: Path) -> dict | None:
    return common.read_json(path, None)


def error_from_result(res: dict | None) -> str:
    if not res:
        return "no result.json produced"
    return f"return_code={res.get('return_code')} error={res.get('error_string')} plates={res.get('sliced_plates', [{}])[:1]}"


def resolve(job: Path, value: str) -> Path:
    p = Path(value)
    return p if p.is_absolute() else (job / p)


def rel(job: Path, value: Path) -> str:
    try:
        return value.resolve().relative_to(job.resolve()).as_posix()
    except ValueError:
        return str(value.resolve())


def main() -> int:
    cfg = common.load_config()
    p = argparse.ArgumentParser(description="Slice + pack a model into a print-ready .gcode.3mf")
    p.add_argument("--job", default=None, help="job id (required for gate enforcement and manifest update)")
    p.add_argument("--model", default=None, help="STL/3MF path; defaults to job's selected model")
    p.add_argument("--out", default=None, help="output dir; defaults to the job dir")
    p.add_argument("--machine", default=cfg["printer"]["machine_preset"])
    p.add_argument("--process", default=cfg["printer"]["process_preset"])
    p.add_argument("--filament", action="append", default=None, help="repeatable; default from config")
    p.add_argument("--bed-type", default=cfg["printer"]["bed_type"])
    p.add_argument("--no-arrange", action="store_true", help="keep the model's existing placement")
    args = p.parse_args()

    if not args.job and not args.model:
        common.fail("Pass --job ID (recommended) or --model.")
    if not args.job and not args.out:
        common.fail("Standalone mode requires --out.")

    if args.job:
        job = common.job_dir(args.job, cfg)
        if not job.exists():
            common.fail(f"Job not found: {args.job}")
        manifest = common.read_json(job / "manifest.json")
        if not manifest:
            common.fail(f"Manifest missing: {job / 'manifest.json'}")
        state = manifest.get("state")
        if state not in ("slice_ready", "slicing"):
            common.fail(f"Slice requires state 'slice_ready' (or 'slicing' after a retry); current state is '{state}'.")
        g1 = manifest.get("gates", {}).get("G1", {})
        if g1.get("status") != "approved":
            common.fail("Slice blocked: G1 is not approved.")
        g1_file = resolve(job, g1["file"]) if g1.get("file") else None
        if g1_file and (not g1_file.exists() or common.sha256_file(g1_file) != g1.get("sha256")):
            common.fail("Slice blocked: G1-approved model is missing or changed. Re-run G1 review/approval.")
        default_model = g1_file or (resolve(job, manifest["selected_model"]) if manifest.get("selected_model") else None)
        model = Path(args.model).resolve() if args.model else default_model
        if not model or not model.exists():
            common.fail(f"Model not found: {model}")
        if g1_file and model.resolve() != g1_file.resolve():
            common.fail("Passed --model differs from the G1-approved model. Review/approve the new model first.")
        out = Path(args.out).resolve() if args.out else job
        if manifest.get("state") == "slice_ready":
            manifest["state"] = "slicing"
            common.append_event(manifest, "slice_started", f"slicing {rel(job, model)}", state_before="slice_ready", state_after="slicing")
            common.save_manifest(args.job, manifest, cfg)
    else:
        job = None
        manifest = None
        model = Path(args.model).resolve()
        if not model.exists():
            common.fail(f"Model not found: {model}")
        out = Path(args.out).resolve()

    exe = Path(cfg["paths"]["bambu_studio"])
    if not exe.exists():
        common.fail(f"Bambu Studio not found: {exe}")
    if model.suffix.lower() not in (".stl", ".3mf"):
        common.fail(f"CLI supports STL/3MF input here; got {model.suffix}. STEP must be exported to STL/3MF in SolidWorks or Bambu Studio GUI.")

    slice_dir = out / "slice"
    project_dir = slice_dir / "project"
    settings_dir = slice_dir / "settings"
    presets_dir = slice_dir / "presets"
    print_dir = out / "print"
    for d in (project_dir, settings_dir, print_dir):
        d.mkdir(parents=True, exist_ok=True)
    # clean previous outputs so a failed retry can never be mistaken for success
    for old in (slice_dir / "result.json", slice_dir / "plate_1.gcode", slice_dir / "preview.png", project_dir / "project.3mf", settings_dir / "settings.json", print_dir / "job.gcode.3mf"):
        if old.exists():
            try:
                old.unlink()
            except OSError:
                pass

    # The job's user-selected material is authoritative; config default is only
    # a fallback. --filament still wins when passed explicitly.
    material_choice = (manifest or {}).get("material_choice") or {}
    manifest_preset = material_choice.get("preset") if isinstance(material_choice, dict) else None
    filaments = args.filament or [manifest_preset or cfg["printer"]["filament_preset"]]
    meta = presets_mod.build(presets_dir, args.machine, args.process, filaments, args.bed_type, Path(cfg["paths"]["bambu_resources"]))
    machine_json = presets_dir / "machine.json"
    process_json = presets_dir / "process.json"
    filament_jsons = [presets_dir / n for n in meta["filament_files"]]
    load_settings = f"{machine_json};{process_json}"
    load_filaments = ";".join(str(p) for p in filament_jsons)

    def fail_job(message: str) -> None:
        if job is not None and manifest is not None:
            # Leave the job retryable at slice_ready, keep G2 pending.
            manifest["state"] = "slice_ready"
            manifest["gates"]["G2"] = {"status": "pending"}
            common.append_event(manifest, "slice_failed", message, state_before="slicing", state_after="slice_ready")
            common.save_manifest(args.job, manifest, cfg)
        common.fail(message)

    # 1) Project 3MF (no slicing) for Bambu Studio review and as the slice input
    project_file = project_dir / "project.3mf"
    args1 = [
        "--load-settings", load_settings,
        "--load-filaments", load_filaments,
        "--curr-bed-type", args.bed_type,
        "--ensure-on-bed",
    ]
    if not args.no_arrange:
        args1 += ["--arrange", "1"]
    args1 += ["--export-3mf", "project.3mf", "--outputdir", str(project_dir), str(model)]
    rc = run_cli(exe, args1, cwd=project_dir, timeout=300)
    if rc != 0 or not project_file.exists():
        res = read_result(project_dir / "result.json")
        fail_job(f"project export failed (exit={rc}). {error_from_result(res)}")

    # 2) Slice project -> plate_1.gcode + result.json
    args2 = ["--slice", "1", "--outputdir", str(slice_dir), str(project_file)]
    rc = run_cli(exe, args2, cwd=slice_dir, timeout=300)
    res = read_result(slice_dir / "result.json")
    gcode = slice_dir / "plate_1.gcode"
    if rc != 0 or not res or res.get("return_code") != 0 or not gcode.exists():
        fail_job(f"slice failed (exit={rc}, {error_from_result(res)}).")

    # 3) Export the resolved project settings JSON (writes to cwd)
    args3 = [
        "--load-settings", load_settings,
        "--load-filaments", load_filaments,
        "--curr-bed-type", args.bed_type,
        "--export-settings", "settings.json",
        str(model),
    ]
    rc = run_cli(exe, args3, cwd=settings_dir, timeout=180)
    settings_file = settings_dir / "settings.json"
    if rc != 0 or not settings_file.exists():
        fail_job(f"settings export failed (exit={rc}).")
    settings = common.read_json(settings_file)
    if not isinstance(settings, dict) or len(settings) < 100:
        fail_job(f"settings export looks incomplete ({len(settings) if isinstance(settings, dict) else 'not a dict'} keys).")

    # 4) Pack .gcode.3mf with bambox, mapping stats and filament metadata
    try:
        from bambox.pack import pack_gcode_3mf, SliceInfo, FilamentInfo, ObjectInfo
        from bambox.validate import validate_3mf
    except Exception as exc:
        fail_job(f"bambox import failed: {exc}")

    plate = (res.get("sliced_plates") or [{}])[0]
    prediction = int(round(float(plate.get("total_predication") or 0)))
    warnings = (plate.get("warning_message") or "").strip()
    used_filaments = plate.get("filaments") or []
    if not used_filaments:
        used_filaments = [{"id": 1, "filament_id": "unknown", "total_used_g": 0.0}]
    total_weight = sum(float(f.get("total_used_g") or 0) for f in used_filaments)

    def filament_type_for(slot: int) -> str:
        if len(filament_jsons) == 1:
            data = meta["filaments"][0]
        else:
            data = meta["filaments"][min(slot, len(meta["filaments"])) - 1]
        # use actual preset type; e.g. Generic PETG -> PETG
        try:
            conf = common.read_json(filament_jsons[min(slot, len(filament_jsons)) - 1], {})
            types = conf.get("filament_type") or []
            if types:
                return str(types[0])
        except Exception:
            pass
        return str(data).split()[-1] if data else "PLA"

    def color_for(slot: int) -> str:
        cols = settings.get("filament_colour") or []
        if isinstance(cols, list) and len(cols) >= slot and cols[slot - 1]:
            c = str(cols[slot - 1])
            return c if c.startswith("#") else "#" + c
        return "#00AE42"

    fil_infos = []
    for f in used_filaments:
        slot = int(f.get("id") or 1)
        fil_infos.append(
            FilamentInfo(
                slot=slot,
                tray_info_idx=str(f.get("filament_id") or "unknown"),
                filament_type=filament_type_for(slot),
                color=color_for(slot),
                used_g=float(f.get("total_used_g") or 0),
                used_for_object=True,
                nozzle_diameter=float(cfg["printer"]["nozzle_diameter"]),
            )
        )

    version = bambu_version()
    info = SliceInfo(
        printer_model_id=str(cfg["printer"]["printer_model_id"]),
        nozzle_diameter=float(cfg["printer"]["nozzle_diameter"]),
        prediction=prediction,
        weight=round(total_weight, 2),
        bed_type=str(cfg["printer"].get("bed_type_bambox") or "textured_plate"),
        filaments=fil_infos,
        objects=[ObjectInfo(identify_id=1, name=model.name)],
        application=f"BambuStudio-{version}",
        client_version=version,
    )
    package = print_dir / "job.gcode.3mf"
    try:
        pack_gcode_3mf(gcode.read_bytes(), package, slice_info=info, project_settings=settings)
        validation = validate_3mf(package)
        findings = [str(x) for x in getattr(validation, "findings", [])]
    except Exception as exc:
        fail_job(f"packaging failed: {exc}")
    if findings:
        fail_job("bambox validation failed:\n  - " + "\n  - ".join(findings[:10]))

    # Extract the top-down plate preview generated by bambox for the review UI.
    preview_file = slice_dir / "preview.png"
    try:
        with zipfile.ZipFile(package) as zf:
            for member, name in (("Metadata/plate_1.png", "preview.png"), ("Metadata/plate_1_small.png", "preview_small.png")):
                if member in zf.namelist():
                    (slice_dir / name).write_bytes(zf.read(member))
    except Exception:
        preview_file = None

    if isinstance(material_choice, dict) and material_choice.get("preset") == filaments[0]:
        material_meta = {
            "id": material_choice.get("id") or filaments[0].split()[-1],
            "label": material_choice.get("label") or filaments[0].split()[-1],
            "preset": material_choice.get("preset") or filaments[0],
            "filament_type": material_choice.get("filament_type") or filaments[0].split()[-1],
            "source": material_choice.get("source") or "manifest",
        }
    else:
        fallback_label = filaments[0].split()[-1] if filaments else "PLA"
        material_meta = {
            "id": fallback_label,
            "label": fallback_label,
            "preset": filaments[0] if filaments else "",
            "filament_type": fallback_label,
            "source": "slice-args" if args.filament else "config",
        }

    report = {
        "schema": 1,
        "job_id": args.job,
        "generated_at": common.now_iso(),
        "model": {"path": rel(job, model) if job else str(model), "sha256": common.sha256_file(model), "bytes": model.stat().st_size},
        "material": material_meta,
        "presets": {"machine": args.machine, "process": args.process, "filaments": filaments, "bed_type": args.bed_type},
        "slicer": {"exe": str(exe), "version": version, "result_return_code": res.get("return_code")},
        "print": {
            "prediction_s": prediction,
            "prediction_min": round(prediction / 60.0, 1),
            "filament_g": round(total_weight, 2),
            "warnings": warnings,
            "filament_change_times": plate.get("filament_change_times", 0),
            "package": rel(job, package) if job else str(package),
            "package_sha256": common.sha256_file(package),
        },
        "artifacts": {
            "project_3mf": rel(job, project_file) if job else str(project_file),
            "gcode": rel(job, gcode) if job else str(gcode),
            "result_json": rel(job, slice_dir / "result.json") if job else str(slice_dir / "result.json"),
            "settings_json": rel(job, settings_file) if job else str(settings_file),
            "preview_png": rel(job, preview_file) if (job and preview_file) else (str(preview_file) if preview_file else None),
        },
        "validation": {"findings": findings},
    }
    report_file = slice_dir / "report.json"
    common.write_json(report_file, report)

    if job is not None and manifest is not None:
        manifest["state"] = "slice_review"
        manifest["gates"]["G2"] = {"status": "pending"}
        manifest.setdefault("files", {}).update(
            {
                "project_3mf": {"path": rel(job, project_file), "sha256": common.sha256_file(project_file)},
                "gcode": {"path": rel(job, gcode), "sha256": common.sha256_file(gcode)},
                "settings_json": {"path": rel(job, settings_file), "sha256": common.sha256_file(settings_file)},
                "slice_report": {"path": rel(job, report_file), "sha256": common.sha256_file(report_file)},
                "print_package": {"path": rel(job, package), "sha256": common.sha256_file(package)},
                **({"slice_preview": {"path": rel(job, preview_file), "sha256": common.sha256_file(preview_file)}} if preview_file and preview_file.exists() else {}),
            }
        )
        common.append_event(
            manifest,
            "slice_pack_done",
            f"print time {prediction}s, material {material_meta['id']} ({material_meta['preset']}), filament {total_weight:.2f}g, package {rel(job, package)}",
            state_before="slicing",
            state_after="slice_review",
            print_seconds=prediction,
            filament_g=round(total_weight, 2),
            package_sha256=common.sha256_file(package),
        )
        common.save_manifest(args.job, manifest, cfg)

    print(f"SLICE_OK job={args.job or '-'} state=slice_review")
    print(f"  project:  {rel(job, project_file) if job else project_file}")
    print(f"  gcode:    {rel(job, gcode) if job else gcode}")
    print(f"  settings: {rel(job, settings_file) if job else settings_file}")
    print(f"  package:  {rel(job, package) if job else package}")
    print(f"  time:     {prediction}s ({prediction/60:.1f} min)")
    print(f"  filament: {total_weight:.2f} g")
    print(f"  warnings: {warnings or '(none)'}")
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except subprocess.TimeoutExpired as exc:
        print(f"ERROR: Bambu Studio CLI timeout: {exc}", file=sys.stderr)
        raise SystemExit(1)
