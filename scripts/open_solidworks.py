#!/usr/bin/env python
"""Open an existing CAD file in the running SOLIDWORKS instance (or start one).

Used by the DSH workbench "Open in SOLIDWORKS" button. The file path is chosen by
the Host from the job directory; this helper only opens it and brings it to front.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402
from solidworks_model import ModelError, SolidWorksSession, open_document  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description="Open a CAD file in SOLIDWORKS")
    parser.add_argument("file", help="absolute path to an existing .SLDPRT/.SLDASM/.STEP/.STP")
    args = parser.parse_args()

    path = Path(args.file).expanduser().resolve()
    if not path.exists() or not path.is_file():
        common.fail(f"file not found: {path}")
    cfg = common.load_config()
    try:
        session = SolidWorksSession(cfg, visible=True)
        session.connect()
        sw = session.sw
        target = open_document(sw, path)
        try:
            target.ClearSelection2(True)
            target.ViewZoomtofit2()
        except Exception:
            pass
    except ModelError as exc:
        common.fail(str(exc))
    except Exception as exc:
        common.fail(f"SOLIDWORKS open failed: {exc}")
    print(f"OPENED {path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
