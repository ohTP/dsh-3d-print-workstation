#!/usr/bin/env python
"""Report whether this job's SLDPRT is open in SOLIDWORKS and has unsaved edits.

Read-only: never starts SOLIDWORKS and never modifies the model. The workbench
polls this endpoint to show an "unsaved edit" badge while the reviewer is working.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Inspect SOLIDWORKS dirty state for a job source")
    parser.add_argument("--job", required=True)
    args = parser.parse_args()
    cfg = common.load_config()
    job_dir = common.job_dir(args.job, cfg)
    sldprt = (job_dir / "final" / "model.sldprt").resolve()
    result = {"running": False, "open": False, "dirty": False, "path": str(sldprt)}
    if not sldprt.exists():
        result["error"] = "source missing"
        print(json.dumps(result, ensure_ascii=False))
        return 0
    try:
        import win32com.client
        sw = win32com.client.GetActiveObject("SldWorks.Application")
    except Exception:
        print(json.dumps(result, ensure_ascii=False))
        return 0
    result["running"] = True
    target = os.path.normcase(str(sldprt))
    for doc in sw.GetDocuments() or ():
        try:
            current = str(doc.GetPathName or "")
        except Exception:
            current = ""
        if current and os.path.normcase(os.path.abspath(current)) == target:
            try:
                flag = doc.GetSaveFlag
                result["dirty"] = bool(flag() if callable(flag) else flag)
            except Exception:
                result["dirty"] = True
            result["open"] = True
            break
    print(json.dumps(result, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except SystemExit:
        raise
    except Exception as exc:
        print(json.dumps({"running": False, "open": False, "dirty": False, "error": str(exc)}, ensure_ascii=False))
        raise SystemExit(0)
