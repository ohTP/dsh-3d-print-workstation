#!/usr/bin/env python
"""Use the current SolidWorks source (SLDPRT) as the review/print truth.

Exports STL and STEP from the SLDPRT, refreshes the CAD review images, verifies
the STL, and updates the manifest baselines. The caller (Host) decides whether
to reset G1 or approve the new STL.

Modes:
  --auto   only sync when the SLDPRT changed on disk or the open SolidWorks
           document has unsaved edits. A directly-edited STL is left alone.
  default  always re-export from the SLDPRT (explicit "sync from source").
"""
from __future__ import annotations

import argparse
import os
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
from solidworks_model import ModelError, SolidWorksSession, open_document  # noqa: E402


def _is_dirty(doc) -> bool:
    try:
        flag = doc.GetSaveFlag
        return bool(flag() if callable(flag) else flag)
    except Exception:
        return True


def _find_open(sw, path: Path):
    target = os.path.normcase(str(path))
    for doc in sw.GetDocuments() or ():
        try:
            current = str(doc.GetPathName or "")
        except Exception:
            current = ""
        if current and os.path.normcase(os.path.abspath(current)) == target:
            return doc
    return None


def _save_if_dirty(doc, sldprt: Path) -> None:
    if not _is_dirty(doc):
        return
    doc.ClearSelection2(True)
    try:
        rc = doc.Save2(True)
    except Exception as exc:
        raise ModelError(f"failed to save the modified SLDPRT: {exc}") from exc
    if _is_dirty(doc):
        rc = doc.SaveAs2(str(sldprt), 0, False, True)
        if rc not in (0, None) or _is_dirty(doc):
            raise ModelError(f"failed to save the modified SLDPRT (SaveAs2 rc={rc})")


def main() -> int:
    parser = argparse.ArgumentParser(description="Re-export STL/STEP from the current SLDPRT")
    parser.add_argument("--job", required=True)
    parser.add_argument("--auto", action="store_true", help="only sync when source changed or is dirty")
    args = parser.parse_args()

    cfg = common.load_config()
    job_dir = common.job_dir(args.job, cfg)
    manifest = common.load_manifest(args.job, cfg)
    state = manifest.get("state")
    if state in ("slicing", "printing", "done", "failed", "cancelled"):
        common.fail(f"cannot sync the model in state '{state}'")

    sldprt = job_dir / "final" / "model.sldprt"
    step = job_dir / "final" / "model.step"
    stl = job_dir / "final" / "model.stl"
    if not sldprt.exists():
        common.fail(f"SolidWorks source missing: {sldprt}")

    files = manifest.setdefault("files", {})
    baseline_sldprt = (files.get("cad_sldprt") or {}).get("sha256")
    baseline_stl = (files.get("cad_stl") or {}).get("sha256")
    current_sldprt = common.sha256_file(sldprt)
    current_stl = common.sha256_file(stl) if stl.exists() else None
    sldprt_changed = bool(baseline_sldprt and current_sldprt != baseline_sldprt)
    stl_changed = bool(baseline_stl and current_stl and current_stl != baseline_stl)
    if args.auto and sldprt_changed and stl_changed:
        common.fail(
            "both the SolidWorks source and the STL changed; resolve which one is authoritative before syncing"
        )

    # First attach to an already-running instance only (do not launch SolidWorks
    # just to discover there is nothing to sync).
    session = SolidWorksSession(cfg, visible=True)
    active = False
    try:
        session.connect(start_if_missing=False)
        active = True
    except ModelError:
        active = False
    doc = None
    dirty = False
    if active:
        doc = _find_open(session.sw, sldprt)
        if doc is not None:
            dirty = _is_dirty(doc)

    if args.auto:
        if stl_changed and not sldprt_changed and not dirty:
            print("NO_SYNC STL was edited directly; keeping the user's STL")
            return 0
        if not (sldprt_changed or dirty):
            print("NO_SYNC no SolidWorks source change")
            return 0

    if not active:
        session.connect()
    if doc is None:
        doc = open_document(session.sw, sldprt)
    session.doc = doc

    _save_if_dirty(doc, sldprt)
    doc.ClearSelection2(True)
    rc = doc.SaveAs2(str(step), 0, False, True)
    if rc not in (0, None) or not step.exists():
        raise ModelError(f"failed to export STEP from the SLDPRT (SaveAs2 rc={rc})")
    doc.ClearSelection2(True)
    rc = doc.SaveAs2(str(stl), 0, False, True)
    if rc not in (0, None) or not stl.exists():
        raise ModelError(f"failed to export STL from the SLDPRT (SaveAs2 rc={rc})")
    doc.ClearSelection2(True)

    stl_info = session.verify_stl(stl, None)
    review_dir = job_dir / "review"
    review_dir.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="swsync-") as tmp:
        previews, preview_warnings = session.capture_previews(review_dir, temporary_dir=Path(tmp))

    sldprt_sha = common.sha256_file(sldprt)
    step_sha = common.sha256_file(step)
    stl_sha = common.sha256_file(stl)
    files["cad_sldprt"] = {"path": "final/model.sldprt", "sha256": sldprt_sha, "bytes": sldprt.stat().st_size}
    files["cad_step"] = {"path": "final/model.step", "sha256": step_sha, "bytes": step.stat().st_size}
    files["cad_stl"] = {"path": "final/model.stl", "sha256": stl_sha, "bytes": stl.stat().st_size}

    report = {
        "schema": "ai3d.sync_report/1",
        "job_id": args.job,
        "synced_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "source": "solidworks:final/model.sldprt",
        "saved_modified_source": bool(dirty),
        "files": {
            "sldprt": {"path": "final/model.sldprt", "sha256": sldprt_sha, "bytes": sldprt.stat().st_size},
            "step": {"path": "final/model.step", "sha256": step_sha, "bytes": step.stat().st_size},
            "stl": {"path": "final/model.stl", "sha256": stl_sha, "bytes": stl.stat().st_size},
        },
        "stl": stl_info,
        "previews": previews,
        "warnings": preview_warnings,
    }
    sync_report = job_dir / "cad" / "sync_report.json"
    sync_report.parent.mkdir(parents=True, exist_ok=True)
    common.write_json(sync_report, report)
    files["cad_sync_report"] = {
        "path": "cad/sync_report.json",
        "sha256": common.sha256_file(sync_report),
        "bytes": sync_report.stat().st_size,
    }
    manifest["model_sync"] = {
        "synced_at": report["synced_at"],
        "source": report["source"],
        "saved_modified_source": bool(dirty),
        "sldprt_sha256": sldprt_sha,
        "step_sha256": step_sha,
        "stl_sha256": stl_sha,
    }
    common.append_event(
        manifest,
        "model_synced_from_sldprt",
        "STL/STEP re-exported from the current SOLIDWORKS source; previews refreshed",
        sldprt_sha256=sldprt_sha,
        stl_sha256=stl_sha,
        saved_modified_source=bool(dirty),
        watertight=bool(stl_info.get("watertight")),
    )
    common.save_manifest(args.job, manifest, cfg)
    print(f"SYNCED final/model.sldprt -> final/model.stl + final/model.step (watertight={stl_info['watertight']})")
    if preview_warnings:
        print("WARN " + "; ".join(preview_warnings))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except ModelError as exc:
        common.fail(str(exc))
    except Exception as exc:
        common.fail(f"SolidWorks sync failed: {exc}")
