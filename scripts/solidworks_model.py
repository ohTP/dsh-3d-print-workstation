#!/usr/bin/env python
"""Parametric SolidWorks auto-modeling for the fixed 3D-print workflow.

Builds a prismatic part from a JSON CAD spec through the SolidWorks COM API,
exports SLDPRT/STEP/STL, captures review images, and integrates with a job's
manifest (state -> model_review, G1 pending, review images, CAD artifacts).

Supported feature vocabulary (all dimensions in mm):
  add  + rect/circle/polygon profile + z + height + optional circular holes
  cut  + rect/circle/polygon profile + z + depth (or through=true)

Coordinate convention: profile X/Y are drawn on the Front Plane; Z is the
extrusion/build direction (features add or remove material in +Z). The STL is
exported with Z as the build direction, ready for slicing.

Usage:
  D:\\AI3D\\.venv\\Scripts\\python.exe D:\\AI3D\\scripts\\solidworks_model.py \
      --job <job-id> --spec D:\\AI3D\\templates\\cad\\adapter_plate.json

  ... --spec path --dry-run          validate only, no SolidWorks
  ... --spec path --out DIR          standalone build (no job/manifest)
"""
from __future__ import annotations

import argparse
import json
import math
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

SW_LIB_GUID = "{83A33D31-27C5-11CE-BFD4-00400513BB57}"
SWCONST_LIB_GUID = "{4687F359-55D0-4CD3-B6CF-2EB42C11F989}"
SW_LIB_MAJOR = 34
SW_LIB_MINOR = 0
VIEW_INDICES = {"iso": 7, "front": 1, "top": 5, "right": 4}
VIEW_KEYWORDS = {
    "iso": ("isometric", "等轴测"),
    "front": ("front", "前视"),
    "top": ("top", "上视"),
    "right": ("right", "右视"),
}
PREVIEW_LABELS = {"iso": "ISOMETRIC", "front": "FRONT", "top": "TOP", "right": "RIGHT"}


class ModelError(RuntimeError):
    """A user-facing CAD build or validation error."""


# --------------------------------------------------------------------------- #
# Spec validation / normalization
# --------------------------------------------------------------------------- #


def _num(value: Any, name: str, *, positive: bool = False, nonnegative: bool = False) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ModelError(f"{name} must be a number")
    number = float(value)
    if not math.isfinite(number):
        raise ModelError(f"{name} must be finite")
    if positive and number <= 0:
        raise ModelError(f"{name} must be > 0")
    if nonnegative and number < 0:
        raise ModelError(f"{name} must be >= 0")
    return number


def _profile_bbox(profile: dict) -> tuple[float, float, float, float]:
    kind = profile["type"]
    if kind == "rect":
        return (
            profile["cx"] - profile["w"] / 2,
            profile["cy"] - profile["h"] / 2,
            profile["cx"] + profile["w"] / 2,
            profile["cy"] + profile["h"] / 2,
        )
    if kind == "circle":
        r = profile["d"] / 2
        return (profile["cx"] - r, profile["cy"] - r, profile["cx"] + r, profile["cy"] + r)
    xs = [p[0] for p in profile["points"]]
    ys = [p[1] for p in profile["points"]]
    return (min(xs), min(ys), max(xs), max(ys))


def _point_in_polygon(x: float, y: float, points: list[list[float]]) -> bool:
    inside = False
    n = len(points)
    for i in range(n):
        x1, y1 = points[i]
        x2, y2 = points[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            xin = (x2 - x1) * (y - y1) / (y2 - y1) + x1
            if x < xin:
                inside = not inside
    return inside


def _segments_intersect(a: tuple[float, float], b: tuple[float, float], c: tuple[float, float], d: tuple[float, float]) -> bool:
    def orient(p, q, r):
        value = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
        return 0 if abs(value) < 1e-12 else (1 if value > 0 else -1)

    def on_segment(p, q, r):
        return min(p[0], r[0]) - 1e-12 <= q[0] <= max(p[0], r[0]) + 1e-12 and min(p[1], r[1]) - 1e-12 <= q[1] <= max(p[1], r[1]) + 1e-12

    o1, o2, o3, o4 = orient(a, b, c), orient(a, b, d), orient(c, d, a), orient(c, d, b)
    if o1 != o2 and o3 != o4:
        return True
    if o1 == 0 and on_segment(a, c, b):
        return True
    if o2 == 0 and on_segment(a, d, b):
        return True
    if o3 == 0 and on_segment(c, a, d):
        return True
    if o4 == 0 and on_segment(c, b, d):
        return True
    return False


def _normalize_profile(raw: Any, where: str) -> dict:
    if not isinstance(raw, dict):
        raise ModelError(f"{where}.profile must be an object")
    kind = raw.get("type")
    if kind == "rect":
        cx = _num(raw.get("cx", 0), f"{where}.profile.cx")
        cy = _num(raw.get("cy", 0), f"{where}.profile.cy")
        w = _num(raw.get("w"), f"{where}.profile.w", positive=True)
        h = _num(raw.get("h"), f"{where}.profile.h", positive=True)
        return {"type": "rect", "cx": cx, "cy": cy, "w": w, "h": h}
    if kind == "circle":
        cx = _num(raw.get("cx", 0), f"{where}.profile.cx")
        cy = _num(raw.get("cy", 0), f"{where}.profile.cy")
        if "d" in raw:
            d = _num(raw.get("d"), f"{where}.profile.d", positive=True)
        elif "r" in raw:
            d = 2 * _num(raw.get("r"), f"{where}.profile.r", positive=True)
        else:
            raise ModelError(f"{where}.profile.circle requires d or r")
        return {"type": "circle", "cx": cx, "cy": cy, "d": d}
    if kind == "polygon":
        raw_points = raw.get("points")
        if not isinstance(raw_points, list) or len(raw_points) < 3:
            raise ModelError(f"{where}.profile.polygon.points must have at least 3 points")
        points: list[list[float]] = []
        for index, point in enumerate(raw_points):
            if not isinstance(point, (list, tuple)) or len(point) != 2:
                raise ModelError(f"{where}.profile.polygon.points[{index}] must be [x, y]")
            x = _num(point[0], f"{where}.profile.points[{index}][0]")
            y = _num(point[1], f"{where}.profile.points[{index}][1]")
            points.append([x, y])
        # Drop a repeated closing point and consecutive duplicates.
        cleaned: list[list[float]] = []
        for point in points:
            if not cleaned or abs(point[0] - cleaned[-1][0]) > 1e-9 or abs(point[1] - cleaned[-1][1]) > 1e-9:
                cleaned.append(point)
        if len(cleaned) > 1 and abs(cleaned[0][0] - cleaned[-1][0]) < 1e-9 and abs(cleaned[0][1] - cleaned[-1][1]) < 1e-9:
            cleaned.pop()
        if len(cleaned) < 3:
            raise ModelError(f"{where}.profile.polygon needs at least 3 distinct points")
        if len(cleaned) > 100:
            raise ModelError(f"{where}.profile.polygon has too many points (max 100)")
        area = 0.0
        for i in range(len(cleaned)):
            x1, y1 = cleaned[i]
            x2, y2 = cleaned[(i + 1) % len(cleaned)]
            area += x1 * y2 - x2 * y1
        if abs(area) / 2 < 0.01:
            raise ModelError(f"{where}.profile.polygon has near-zero area")
        for i in range(len(cleaned)):
            a = tuple(cleaned[i])
            b = tuple(cleaned[(i + 1) % len(cleaned)])
            for j in range(i + 1, len(cleaned)):
                if j == i or (j + 1) % len(cleaned) == i or j == (i + 1) % len(cleaned):
                    continue
                c = tuple(cleaned[j])
                d = tuple(cleaned[(j + 1) % len(cleaned)])
                if _segments_intersect(a, b, c, d):
                    raise ModelError(f"{where}.profile.polygon is self-intersecting")
        return {"type": "polygon", "points": cleaned}
    raise ModelError(f"{where}.profile.type must be rect, circle or polygon")


def _normalize_hole(raw: Any, where: str) -> dict:
    if not isinstance(raw, dict):
        raise ModelError(f"{where} must be an object")
    if raw.get("type", "circle") != "circle":
        raise ModelError(f"{where}.type must be circle")
    cx = _num(raw.get("cx", 0), f"{where}.cx")
    cy = _num(raw.get("cy", 0), f"{where}.cy")
    if "d" in raw:
        d = _num(raw.get("d"), f"{where}.d", positive=True)
    elif "r" in raw:
        d = 2 * _num(raw.get("r"), f"{where}.r", positive=True)
    else:
        raise ModelError(f"{where} requires d or r")
    return {"type": "circle", "cx": cx, "cy": cy, "d": d}


def _hole_inside(outer: dict, hole: dict) -> bool:
    ox1, oy1, ox2, oy2 = _profile_bbox(outer)
    r = hole["d"] / 2
    hx, hy = hole["cx"], hole["cy"]
    if hx - r < ox1 - 1e-6 or hx + r > ox2 + 1e-6 or hy - r < oy1 - 1e-6 or hy + r > oy2 + 1e-6:
        return False
    if outer["type"] == "circle":
        outer_r = outer["d"] / 2
        return math.hypot(hx - outer["cx"], hy - outer["cy"]) + r <= outer_r + 1e-6
    if outer["type"] == "polygon":
        return _point_in_polygon(hx, hy, outer["points"])
    return True


def _normalize_feature(raw: Any, index: int) -> dict:
    where = f"features[{index}]"
    if not isinstance(raw, dict):
        raise ModelError(f"{where} must be an object")
    op = raw.get("op")
    if op not in ("add", "cut"):
        raise ModelError(f"{where}.op must be add or cut")
    profile = _normalize_profile(raw.get("profile"), where)
    z = _num(raw.get("z", 0), f"{where}.z", nonnegative=True)
    fid = str(raw.get("id") or f"{op}-{index + 1}")[:80]
    feature: dict = {"id": fid, "op": op, "profile": profile, "z": z}
    if op == "add":
        feature["height"] = _num(raw.get("height"), f"{where}.height", positive=True)
        raw_holes = raw.get("holes", [])
        if raw_holes is None:
            raw_holes = []
        if not isinstance(raw_holes, list):
            raise ModelError(f"{where}.holes must be a list")
        if len(raw_holes) > 100:
            raise ModelError(f"{where}.holes has too many entries (max 100)")
        holes = []
        for hindex, raw_hole in enumerate(raw_holes):
            hole = _normalize_hole(raw_hole, f"{where}.holes[{hindex}]")
            if not _hole_inside(profile, hole):
                raise ModelError(f"{where}.holes[{hindex}] must lie completely inside the outer profile")
            holes.append(hole)
        feature["holes"] = holes
    else:
        through = raw.get("through", False)
        if not isinstance(through, bool):
            raise ModelError(f"{where}.through must be true or false")
        feature["through"] = through
        if not through:
            feature["depth"] = _num(raw.get("depth"), f"{where}.depth", positive=True)
        if raw.get("holes"):
            raise ModelError(f"{where}.holes is only supported on add features")
    return feature


def validate_spec(raw: Any) -> dict:
    if not isinstance(raw, dict):
        raise ModelError("spec must be a JSON object")
    if raw.get("schema", 1) != 1:
        raise ModelError("spec.schema must be 1")
    units = raw.get("units", "mm")
    if str(units).lower() != "mm":
        raise ModelError("spec.units must be 'mm'")
    raw_features = raw.get("features")
    if not isinstance(raw_features, list) or not raw_features:
        raise ModelError("spec.features must be a non-empty list")
    if len(raw_features) > 48:
        raise ModelError("spec.features has too many entries (max 48)")
    features = [_normalize_feature(item, index) for index, item in enumerate(raw_features)]
    if features[0]["op"] != "add":
        raise ModelError("the first feature must be an add (base) feature")
    if abs(features[0]["z"]) > 1e-9:
        raise ModelError("the base add feature must start at z = 0")
    if not any(feature["op"] == "add" for feature in features):
        raise ModelError("at least one add feature is required")
    seen_add = False
    for feature in features:
        if feature["op"] == "add":
            seen_add = True
        elif not seen_add:
            raise ModelError("cut features must come after an add feature")

    xmin = ymin = zmin = float("inf")
    xmax = ymax = zmax = float("-inf")
    for feature in features:
        if feature["op"] != "add":
            continue
        x1, y1, x2, y2 = _profile_bbox(feature["profile"])
        xmin, xmax = min(xmin, x1), max(xmax, x2)
        ymin, ymax = min(ymin, y1), max(ymax, y2)
        zmin = min(zmin, feature["z"])
        zmax = max(zmax, feature["z"] + feature["height"])
    extents = [round(xmax - xmin, 4), round(ymax - ymin, 4), round(zmax - zmin, 4)]
    name = str(raw.get("name") or "solidworks-part")[:80]
    description = str(raw.get("description") or "")[:500]
    return {
        "schema": 1,
        "name": name,
        "description": description,
        "units": "mm",
        "features": features,
        "expected_extents_mm": extents,
        "source": raw,
    }


# --------------------------------------------------------------------------- #
# SolidWorks COM layer
# --------------------------------------------------------------------------- #


class SolidWorksSession:
    def __init__(self, cfg: dict, *, visible: bool = True) -> None:
        self.cfg = cfg
        self.visible = visible
        self.sw = None
        self.doc = None
        self.fm = None
        self.sm = None
        self.front_plane = None
        self.template = None
        self._const_module = None
        self.failures: list[str] = []
        self._ensure_modules()

    def _ensure_modules(self) -> None:
        import pythoncom  # noqa: F401
        import win32com.client  # noqa: F401
        import win32com.client.gencache  # noqa: F401

        exe = Path(self.cfg["paths"]["solidworks"])
        candidates = [
            (exe.parent / "sldworks.tlb", SW_LIB_GUID, SW_LIB_MAJOR, SW_LIB_MINOR),
            (exe.parent / "swconst.tlb", SWCONST_LIB_GUID, SW_LIB_MAJOR, SW_LIB_MINOR),
        ]
        for path, guid, major, minor in candidates:
            try:
                if path.exists():
                    attr = pythoncom.LoadTypeLib(str(path)).GetLibAttr()
                    win32com.client.gencache.EnsureModule(attr[0], attr[1], attr[3], attr[4])
                    if path.name.lower() == "swconst.tlb":
                        self._const_module = win32com.client.gencache.EnsureModule(attr[0], attr[1], attr[3], attr[4])
                else:
                    module = win32com.client.gencache.EnsureModule(guid, 0, major, minor)
                    if path.name.lower() == "swconst.tlb":
                        self._const_module = module
            except Exception as exc:
                raise ModelError(f"failed to load SolidWorks type library {path.name}: {exc}") from exc

    def connect(self, start_if_missing: bool = True) -> None:
        import win32com.client

        sw = None
        try:
            sw = win32com.client.GetActiveObject("SldWorks.Application")
        except Exception:
            if not start_if_missing:
                raise ModelError("SOLIDWORKS is not running")
            started = None
            try:
                started = win32com.client.Dispatch("SldWorks.Application")
            except Exception as exc:
                raise ModelError(f"cannot start SolidWorks: {exc}") from exc
            # A fresh COM launch can be ready before it registers in the ROT; keep
            # the dispatch object and make the window visible so startup can finish.
            try:
                started.Visible = bool(self.visible)
            except Exception:
                pass
            sw = started
            deadline = time.time() + 180
            while time.time() < deadline:
                try:
                    active = win32com.client.GetActiveObject("SldWorks.Application")
                    revision = active.RevisionNumber() if callable(active.RevisionNumber) else active.RevisionNumber
                    if revision:
                        sw = active
                        break
                except Exception:
                    pass
                time.sleep(1.0)
        if sw is None:
            raise ModelError("SolidWorks COM did not become available within 180 s")
        try:
            sw.Visible = bool(self.visible)
        except Exception:
            pass
        self.sw = sw
        self.revision = sw.RevisionNumber() if callable(sw.RevisionNumber) else str(sw.RevisionNumber)

    def find_template(self, override: str | None = None) -> Path:
        if override:
            path = Path(override).expanduser()
            if not path.exists():
                raise ModelError(f"template not found: {path}")
            return path
        configured = self.cfg.get("paths", {}).get("solidworks_template")
        if configured and Path(configured).exists():
            return Path(configured)
        dirs: list[Path] = []
        try:
            pref = self.sw.GetUserPreferenceStringValue(6)
            if pref:
                dirs.append(Path(pref))
        except Exception:
            pass
        dirs += [
            Path(r"C:\ProgramData\SolidWorks\SOLIDWORKS 2026\templates"),
            Path(self.cfg["paths"]["solidworks"]).parent / "data" / "templates",
        ]
        candidates: list[Path] = []
        for directory in dirs:
            if not directory.exists():
                continue
            candidates += sorted(directory.glob("*.prtdot"))
        if not candidates:
            raise ModelError("no SolidWorks part template (.prtdot) found; pass --template")
        for preferred in ("gb_part.prtdot", "part.prtdot", "Part.prtdot"):
            for candidate in candidates:
                if candidate.name.lower() == preferred.lower():
                    return candidate
        return candidates[0]

    def new_part(self, template_override: str | None = None) -> None:
        self.template = self.find_template(template_override)
        doc = self.sw.NewDocument(str(self.template), 0, 0, 0)
        if doc is None:
            raise ModelError("SolidWorks could not create a new part document (template or license problem)")
        self.doc = doc
        self.fm = doc.FeatureManager
        self.sm = doc.SketchManager
        planes = []
        for feature in self.fm.GetFeatures(True) or ():
            try:
                if str(feature.GetTypeName2) == "RefPlane":
                    planes.append(str(feature.Name))
            except Exception:
                continue
        if not planes:
            raise ModelError("could not locate a reference plane in the new part")
        self.front_plane = planes[0]
        self.doc.ClearSelection2(True)

    def _vnull(self):
        import pythoncom
        import win32com.client

        return win32com.client.VARIANT(pythoncom.VT_DISPATCH, None)

    def _begin_sketch(self) -> None:
        self.doc.ClearSelection2(True)
        selected = self.doc.Extension.SelectByID2(
            self.front_plane, "PLANE", 0.0, 0.0, 0.0, False, 0, self._vnull(), 0
        )
        if not selected:
            raise ModelError(f"could not select sketch plane {self.front_plane!r}")
        self.sm.InsertSketch(True)

    def _draw_profile(self, profile: dict) -> None:
        kind = profile["type"]
        scale = 1.0 / 1000.0
        if kind == "rect":
            x1 = (profile["cx"] - profile["w"] / 2) * scale
            x2 = (profile["cx"] + profile["w"] / 2) * scale
            y1 = (profile["cy"] - profile["h"] / 2) * scale
            y2 = (profile["cy"] + profile["h"] / 2) * scale
            self.sm.CreateCornerRectangle(x1, y1, 0.0, x2, y2, 0.0)
        elif kind == "circle":
            self.sm.CreateCircleByRadius(
                profile["cx"] * scale, profile["cy"] * scale, 0.0, (profile["d"] / 2) * scale
            )
        elif kind == "polygon":
            points = profile["points"]
            for index in range(len(points)):
                x1, y1 = points[index]
                x2, y2 = points[(index + 1) % len(points)]
                self.sm.CreateLine(x1 * scale, y1 * scale, 0.0, x2 * scale, y2 * scale, 0.0)
        else:  # pragma: no cover - validated earlier
            raise ModelError(f"unsupported profile type: {kind}")

    def _draw_holes(self, holes: list[dict]) -> None:
        scale = 1.0 / 1000.0
        for hole in holes:
            self.sm.CreateCircleByRadius(hole["cx"] * scale, hole["cy"] * scale, 0.0, (hole["d"] / 2) * scale)

    def _add(self, feature: dict) -> None:
        c = self._constants()
        z = feature["z"] / 1000.0
        args = [
            True, False, False,
            c.swEndCondBlind, c.swEndCondBlind,
            feature["height"] / 1000.0, 0,
            False, False, False, False, 0, 0,
            False, False, False, False,
            True, True, True,
            c.swStartOffset if feature["z"] else c.swStartSketchPlane, z, False,
        ]
        result = self.fm.FeatureExtrusion2(*args)
        if result is None:
            raise ModelError(f"SolidWorks failed to create add feature {feature['id']!r}")
        self.doc.ClearSelection2(True)

    def _cut(self, feature: dict) -> None:
        c = self._constants()
        z = feature["z"] / 1000.0
        if feature.get("through"):
            t1 = c.swEndCondThroughAll
            d1 = 0.03
        else:
            t1 = c.swEndCondBlind
            d1 = feature["depth"] / 1000.0
        args = [
            True, False, True,
            t1, t1,
            d1, 0,
            False, False, False, False, 0, 0,
            False, False, False, False,
            False, True, True, True,
            False, False,
            c.swStartOffset if feature["z"] else c.swStartSketchPlane, z, False,
        ]
        result = self.fm.FeatureCut3(*args)
        if result is None:
            raise ModelError(f"SolidWorks failed to create cut feature {feature['id']!r}")
        self.doc.ClearSelection2(True)

    def _constants(self):
        if self._const_module is None:
            import win32com.client.gencache

            self._const_module = win32com.client.gencache.EnsureModule(SWCONST_LIB_GUID, 0, SW_LIB_MAJOR, SW_LIB_MINOR)
        return self._const_module.constants

    def build(self, spec: dict) -> list[dict]:
        built = []
        for feature in spec["features"]:
            self._begin_sketch()
            self._draw_profile(feature["profile"])
            if feature["op"] == "add":
                self._draw_holes(feature.get("holes", []))
                self._add(feature)
            else:
                self._cut(feature)
            built.append(
                {
                    "id": feature["id"],
                    "op": feature["op"],
                    "profile": feature["profile"],
                    "z": feature["z"],
                    **({"height": feature["height"], "holes": feature.get("holes", [])} if feature["op"] == "add" else {"through": feature.get("through", False)}),
                    **({"depth": feature["depth"]} if feature["op"] == "cut" and not feature.get("through") else {}),
                }
            )
        return built

    def save_exports(self, sldprt: Path, step: Path, stl: Path) -> dict:
        for path in (sldprt, step, stl):
            path.parent.mkdir(parents=True, exist_ok=True)
        self.doc.ClearSelection2(True)
        rc = self.doc.SaveAs2(str(sldprt), 0, False, True)
        if rc not in (0, None) or not sldprt.exists():
            raise ModelError(f"failed to save SLDPRT (SaveAs2 rc={rc})")
        self.doc.ClearSelection2(True)
        rc = self.doc.SaveAs2(str(step), 0, False, True)
        if rc not in (0, None) or not step.exists():
            raise ModelError(f"failed to export STEP (SaveAs2 rc={rc})")
        self.doc.ClearSelection2(True)
        rc = self.doc.SaveAs2(str(stl), 0, False, True)
        if rc not in (0, None) or not stl.exists():
            raise ModelError(f"failed to export STL (SaveAs2 rc={rc})")
        self.doc.ClearSelection2(True)
        return {
            "sldprt": {"path": sldprt.name, "bytes": sldprt.stat().st_size, "sha256": common.sha256_file(sldprt)},
            "step": {"path": step.name, "bytes": step.stat().st_size, "sha256": common.sha256_file(step)},
            "stl": {"path": stl.name, "bytes": stl.stat().st_size, "sha256": common.sha256_file(stl)},
        }

    def verify_stl(self, stl: Path, expected_extents: list[float] | None = None) -> dict:
        try:
            import trimesh
        except Exception as exc:
            raise ModelError(f"trimesh is required to verify the STL: {exc}") from exc
        mesh = trimesh.load(str(stl), process=True)
        if mesh is None or len(mesh.faces) == 0:
            raise ModelError("exported STL has no geometry")
        extents = [round(float(value), 4) for value in mesh.extents]
        if expected_extents is not None:
            tolerance = 0.35
            for axis, (actual, expected) in enumerate(zip(extents, expected_extents)):
                if abs(actual - expected) > tolerance:
                    raise ModelError(
                        f"exported STL extents {extents} mm do not match spec {expected_extents} mm (axis {axis})"
                    )
        if not bool(mesh.is_watertight):
            raise ModelError(
                "exported STL is not watertight; refusing to mark the model ready. "
                "Check overlapping/zero-thickness features and re-run."
            )
        if float(mesh.volume) <= 0:
            raise ModelError("exported STL has non-positive volume")
        return {
            "watertight": True,
            "faces": int(len(mesh.faces)),
            "vertices": int(len(mesh.vertices)),
            "volume_mm3": round(float(mesh.volume), 3),
            "extents_mm": extents,
            "bounds_mm": [[round(float(v), 4) for v in row] for row in mesh.bounds.tolist()],
        }

    def capture_previews(self, review_dir: Path, *, temporary_dir: Path) -> tuple[list[str], list[str]]:
        warnings: list[str] = []
        previews: list[str] = []
        try:
            from PIL import Image, ImageDraw
        except Exception as exc:
            return [], [f"previews skipped: Pillow unavailable ({exc})"]
        names = []
        try:
            raw_names = self.doc.GetModelViewNames
            if callable(raw_names):
                raw_names = raw_names()
            names = [str(name) for name in (raw_names or ())]
        except Exception as exc:
            warnings.append(f"could not read named views: {exc}")
        chosen: dict[str, str] = {}
        for label, index in VIEW_INDICES.items():
            match = None
            for name in names:
                lowered = name.lower()
                if any(keyword.lower() in lowered for keyword in VIEW_KEYWORDS[label]):
                    match = name
                    break
            if match is None and len(names) > index:
                match = names[index]
            if match:
                chosen[label] = match
        images: dict[str, Image.Image] = {}
        for label in ("iso", "front", "top", "right"):
            view = chosen.get(label)
            if not view:
                warnings.append(f"view {label} not found")
                continue
            bmp = temporary_dir / f"{label}.bmp"
            png = review_dir / f"cad_{label}.png"
            try:
                self.doc.ClearSelection2(True)
                self.doc.ShowNamedView2(view, -1)
                time.sleep(0.6)
                self.doc.ViewZoomtofit2()
                time.sleep(0.4)
                self.doc.SaveBMP(str(bmp), 800, 600)
                if not bmp.exists():
                    warnings.append(f"SaveBMP failed for view {label}")
                    continue
                image = Image.open(bmp).convert("RGB")
                image.save(png)
                images[label] = image
                previews.append(png.name)
            except Exception as exc:
                warnings.append(f"preview {label} failed: {exc}")
        # Restore an isometric view for whoever looks at the SolidWorks window.
        if "iso" in chosen:
            try:
                self.doc.ShowNamedView2(chosen["iso"], -1)
                self.doc.ViewZoomtofit2()
            except Exception:
                pass
        if images:
            cell_w, cell_h, band = 800, 600, 30
            labels = [label for label in ("iso", "front", "top", "right") if label in images]
            cols, rows = 2, 2
            sheet = Image.new("RGB", (cols * cell_w, rows * (cell_h + band)), (255, 255, 255))
            draw = ImageDraw.Draw(sheet)
            for idx, label in enumerate(labels[:4]):
                col, row = idx % cols, idx // cols
                x, y = col * cell_w, row * (cell_h + band)
                draw.text((x + 12, y + 8), f"SOLIDWORKS 2026 - {PREVIEW_LABELS[label]}", fill=(30, 40, 50))
                sheet.paste(images[label], (x, y + band))
            sheet_path = review_dir / "cad_contact_sheet.png"
            sheet.save(sheet_path)
            previews.append(sheet_path.name)
        return previews, warnings

    def close_document(self) -> None:
        try:
            if self.doc is None:
                return
            path = self.doc.GetPathName if self.doc is not None else None
            title = self.doc.GetTitle if self.doc is not None else None
            target = path or title
            if target:
                self.sw.CloseDoc(str(target))
        except Exception as exc:
            self.failures.append(f"could not close SOLIDWORKS document: {exc}")


def open_document(sw, path: Path):
    """Open (or activate) a CAD file in SOLIDWORKS.

    SOLIDWORKS refuses to open a second document with the same base name.
    A same-named, unmodified document from another job is closed first; a
    modified one is left alone and reported so no user edits are discarded.
    """
    path = Path(path).expanduser().resolve()
    if not path.exists() or not path.is_file():
        raise ModelError(f"file not found: {path}")
    ext = path.suffix.lower()
    if ext not in (".sldprt", ".sldasm", ".step", ".stp"):
        raise ModelError(f"unsupported SolidWorks file type: {path.suffix}")
    doc_type = 2 if ext == ".sldasm" else 1
    docs = sw.GetDocuments() or ()
    target_path = os.path.normcase(str(path))
    target_name = path.name.lower()
    target = None
    for existing in docs:
        try:
            current = str(existing.GetPathName or "")
        except Exception:
            current = ""
        if current and os.path.normcase(os.path.abspath(current)) == target_path:
            target = existing
            break
        if current and os.path.basename(current).lower() == target_name:
            try:
                flag = existing.GetSaveFlag
                dirty = bool(flag() if callable(flag) else flag)
            except Exception:
                dirty = True
            if dirty:
                raise ModelError(
                    "another document with the same file name is open with unsaved changes: "
                    f"{current}. Save or close it, then try again."
                )
            sw.CloseDoc(current)
    if target is None:
        result = sw.OpenDoc6(str(path), doc_type, 1, "", 0, 0)
        if isinstance(result, tuple) and result:
            target = result[0]
            errors = result[1] if len(result) > 1 else 0
            warnings = result[2] if len(result) > 2 else 0
        else:
            target = result
            errors = warnings = 0
        if target is None:
            raise ModelError(
                f"SOLIDWORKS could not open {path} (errors={errors}, warnings={warnings})"
            )
    try:
        sw.ActivateDoc3(str(path), False, 0, 0)
    except Exception:
        try:
            sw.ActivateDoc2(str(path), False, 0)
        except Exception:
            pass
    try:
        sw.Visible = True
    except Exception:
        pass
    return target


# --------------------------------------------------------------------------- #
# Job integration
# --------------------------------------------------------------------------- #


def _job_context(job_id: str, cfg: dict) -> tuple[Path, dict]:
    job_dir = common.job_dir(job_id, cfg)
    manifest_path = job_dir / "manifest.json"
    if not manifest_path.exists():
        raise ModelError(f"job not found: {job_id} ({job_dir})")
    manifest = common.load_manifest(job_id, cfg)
    if manifest.get("mode") != "solidworks":
        raise ModelError(f"job {job_id} has mode {manifest.get('mode')!r}; solidworks_model.py is for mode 'solidworks'")
    state = manifest.get("state")
    if state not in ("intake", "modeling"):
        raise ModelError(
            f"job {job_id} is in state {state!r}; CAD modeling requires 'intake' or 'modeling'. "
            "Use jobctl reopen --stage model if you intentionally want to rebuild."
        )
    return job_dir, manifest


def _record_start(job_id: str, cfg: dict, spec: dict, spec_path: Path) -> None:
    manifest = common.load_manifest(job_id, cfg)
    before = manifest.get("state")
    manifest["state"] = "modeling"
    common.append_event(
        manifest,
        "cad_started",
        f"SolidWorks build: {spec['name']} ({len(spec['features'])} features) from {spec_path.name}",
        state_before=before,
        state_after="modeling",
    )
    common.save_manifest(job_id, manifest, cfg)


def _record_failure(job_id: str, cfg: dict, message: str) -> None:
    try:
        manifest = common.load_manifest(job_id, cfg)
        common.append_event(manifest, "cad_failed", message[:500])
        if manifest.get("state") in ("intake", "modeling"):
            manifest["state"] = "modeling"
        common.save_manifest(job_id, manifest, cfg)
    except Exception:
        pass


def _record_success(
    job_id: str,
    cfg: dict,
    spec: dict,
    *,
    spec_path: Path,
    spec_copy: Path,
    report_path: Path,
    exports: dict,
    stl_info: dict,
    previews: list[str],
    warnings: list[str],
) -> None:
    manifest = common.load_manifest(job_id, cfg)
    manifest["state"] = "model_review"
    manifest["selected_model"] = None
    manifest["gates"] = {"G1": {"status": "pending"}, "G2": {"status": "pending"}, "G3": {"status": "pending"}}
    files = manifest.setdefault("files", {})
    files.update(
        {
            "cad_sldprt": {"path": "final/model.sldprt", "sha256": exports["sldprt"]["sha256"]},
            "cad_step": {"path": "final/model.step", "sha256": exports["step"]["sha256"]},
            "cad_stl": {"path": "final/model.stl", "sha256": exports["stl"]["sha256"]},
            "cad_spec": {"path": "cad/spec.json", "sha256": common.sha256_file(spec_copy)},
            "cad_report": {"path": "cad/build_report.json", "sha256": common.sha256_file(report_path)},
        }
    )
    common.append_event(
        manifest,
        "cad_model_built",
        (
            f"SolidWorks built {spec['name']}: {len(spec['features'])} features, "
            f"STL {stl_info['extents_mm'][0]}x{stl_info['extents_mm'][1]}x{stl_info['extents_mm'][2]} mm, "
            f"watertight, {stl_info['faces']} faces"
            + (f"; warnings: {'; '.join(warnings)}" if warnings else "")
        ),
        state_before="modeling",
        state_after="model_review",
        files=["final/model.sldprt", "final/model.step", "final/model.stl"],
    )
    common.save_manifest(job_id, manifest, cfg)


def _cleanup_failed_files(paths: list[Path]) -> None:
    for path in paths:
        try:
            if path.is_file():
                path.unlink()
        except OSError:
            pass


def run(args: argparse.Namespace) -> int:
    cfg = common.load_config()
    spec_path = Path(args.spec).expanduser().resolve()
    if not spec_path.exists():
        raise ModelError(f"spec not found: {spec_path}")
    try:
        raw = json.loads(spec_path.read_text(encoding="utf-8-sig"))
    except Exception as exc:
        raise ModelError(f"cannot read spec JSON {spec_path}: {exc}") from exc
    spec = validate_spec(raw)

    if args.job and args.out:
        raise ModelError("use either --job or --out, not both")
    job_id = args.job
    if job_id:
        job_dir, manifest = _job_context(job_id, cfg)
        root = job_dir
    else:
        root = Path(args.out).expanduser().resolve() if args.out else (Path(cfg["paths"].get("root", "D:/AI3D")) / "examples" / f"solidworks-auto-{time.strftime('%Y%m%d-%H%M%S')}")
        if root.exists() and any(root.iterdir()):
            raise ModelError(f"output directory is not empty: {root}")
        job_dir = None
        manifest = None

    if args.dry_run:
        print(f"SPEC_OK name={spec['name']} features={len(spec['features'])} extents_mm={spec['expected_extents_mm']}")
        for feature in spec["features"]:
            extra = f" holes={len(feature.get('holes', []))}" if feature["op"] == "add" else (" through" if feature.get("through") else f" depth={feature['depth']}")
            print(f"  - {feature['id']}: {feature['op']} {feature['profile']['type']} z={feature['z']}{extra}")
        return 0

    exe = Path(cfg["paths"]["solidworks"])
    if not exe.exists():
        raise ModelError(f"SolidWorks executable not found: {exe}")

    if job_id:
        _record_start(job_id, cfg, spec, spec_path)

    created: list[Path] = []
    session = None
    try:
        session = SolidWorksSession(cfg, visible=not args.invisible)
        session.connect()
        session.new_part(args.template)

        # Ensure output directories only once we are about to build.
        final_dir = root / "final"
        review_dir = root / "review"
        cad_dir = root / "cad"
        for directory in (final_dir, review_dir, cad_dir):
            directory.mkdir(parents=True, exist_ok=True)

        built_features = session.build(spec)
        sldprt = final_dir / "model.sldprt"
        step = final_dir / "model.step"
        stl = final_dir / "model.stl"
        created += [sldprt, step, stl]
        exports = session.save_exports(sldprt, step, stl)
        stl_info = session.verify_stl(stl, spec["expected_extents_mm"])

        previews: list[str] = []
        warnings: list[str] = list(session.failures)
        if not args.no_previews:
            with tempfile.TemporaryDirectory(prefix="ai3d-cad-") as tmp:
                previews, preview_warnings = session.capture_previews(review_dir, temporary_dir=Path(tmp))
                warnings.extend(preview_warnings)

        # Copy the spec into the job/standalone folder and write the report.
        spec_copy = cad_dir / "spec.json"
        try:
            if spec_path.resolve() != spec_copy.resolve():
                shutil.copy2(spec_path, spec_copy)
        except Exception as exc:
            raise ModelError(f"could not save spec copy: {exc}") from exc
        report = {
            "schema": 1,
            "name": spec["name"],
            "description": spec["description"],
            "job_id": job_id,
            "generated_at": common.now_iso(),
            "solidworks": {"revision": session.revision, "template": str(session.template)},
            "spec": {"path": "cad/spec.json", "sha256": common.sha256_file(spec_copy), "source_name": spec_path.name},
            "features": built_features,
            "expected_extents_mm": spec["expected_extents_mm"],
            "exports": {
                "sldprt": {**exports["sldprt"], "path": "final/model.sldprt"},
                "step": {**exports["step"], "path": "final/model.step"},
                "stl": {**exports["stl"], "path": "final/model.stl"},
            },
            "stl": stl_info,
            "previews": [f"review/{name}" for name in previews],
            "warnings": warnings,
            "notes": [
                "Profile X/Y are drawn on the Front Plane; all features add or cut along +Z.",
                "The STL is exported in mm with Z as the build direction.",
                "G1 is still pending; user review/approval is required before slicing.",
            ],
        }
        report_path = cad_dir / "build_report.json"
        common.write_json(report_path, report)
        created.append(report_path)

        if job_id:
            _record_success(
                job_id,
                cfg,
                spec,
                spec_path=spec_path,
                spec_copy=spec_copy,
                report_path=report_path,
                exports=exports,
                stl_info=stl_info,
                previews=previews,
                warnings=warnings,
            )
        if args.close:
            session.close_document()

        print(f"CAD_OK job={job_id or '-'} state={'model_review' if job_id else 'standalone'}")
        print(f"  name:    {spec['name']}")
        print(f"  sldprt:  final/model.sldprt")
        print(f"  step:    final/model.step")
        print(f"  stl:     final/model.stl")
        print(f"  extents: {stl_info['extents_mm'][0]} x {stl_info['extents_mm'][1]} x {stl_info['extents_mm'][2]} mm")
        print(f"  stl:     watertight={stl_info['watertight']} faces={stl_info['faces']} volume={stl_info['volume_mm3']} mm^3")
        print(f"  report:  cad/build_report.json")
        if previews:
            print(f"  previews: {', '.join(previews)}")
        if warnings:
            print(f"  warnings: {'; '.join(warnings)}")
        if job_id:
            print("NEXT: review images/report -> user G1 approval -> slice_pack.py")
        return 0
    except Exception as exc:
        # Only remove files this run generated when they are clearly partial exports.
        _cleanup_failed_files(created)
        if job_id:
            _record_failure(job_id, cfg, str(exc))
        if isinstance(exc, ModelError):
            raise
        raise ModelError(str(exc)) from exc


def main() -> int:
    parser = argparse.ArgumentParser(description="Parametric SolidWorks auto-modeling for the fixed 3D-print workflow")
    parser.add_argument("--job", default=None, help="AI3D job id to build into")
    parser.add_argument("--spec", required=True, help="path to CAD spec JSON")
    parser.add_argument("--out", default=None, help="standalone output directory (no job/manifest)")
    parser.add_argument("--template", default=None, help="override SolidWorks part template (.prtdot)")
    parser.add_argument("--dry-run", action="store_true", help="validate the spec without starting SolidWorks")
    parser.add_argument("--no-previews", action="store_true", help="skip SolidWorks review screenshots")
    parser.add_argument("--invisible", action="store_true", help="start SolidWorks without showing its window (previews may be unavailable)")
    parser.add_argument("--close", action="store_true", help="close the generated document after success")
    args = parser.parse_args()
    try:
        return run(args)
    except ModelError as exc:
        common.fail(str(exc))


if __name__ == "__main__":
    raise SystemExit(main())
