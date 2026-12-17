#!/usr/bin/env python
"""State and approval gates for fixed 3D-print jobs.

Commands:
  list                                   list jobs and states
  show --job ID                          show manifest summary
  state --job ID --to STATE              advance non-gate lifecycle state
  approve --job ID --gate G1|G2|G3 ...   record explicit user approval (binds file hash)
  feedback --job ID --gate G1|G2|G3 --note TEXT   record a change request (no approval)
  set-material --job ID --material PLA   change the job material (source of truth for slicing)
  adopt-package --job ID [--note TEXT]   treat the current (user-modified) print package as authoritative
  reopen --job ID --stage model|slice|print   invalidate later gates after a change
  undo --job ID                          step back one state/gate (misclick recovery)
  verify --job ID                        verify approved file hashes still match
"""
from __future__ import annotations

import argparse
import re
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

STATES = [
    "intake", "modeling", "model_review", "slice_ready", "slicing",
    "slice_review", "ready_to_print", "printing_authorized", "printing",
    "done", "failed", "cancelled",
]
GATE_CONTROLLED = {"slice_ready", "ready_to_print", "printing_authorized"}
ALLOWED = {
    "intake": {"modeling", "cancelled"},
    "modeling": {"model_review", "cancelled", "failed"},
    "model_review": {"modeling", "cancelled"},
    "slice_ready": {"slicing", "cancelled"},
    "slicing": {"slice_review", "slice_ready", "cancelled", "failed"},
    "slice_review": {"slicing", "cancelled"},
    "ready_to_print": {"cancelled"},
    "printing_authorized": {"printing", "cancelled"},
    "printing": {"done", "failed", "cancelled"},
    "done": set(),
    "failed": {"modeling", "cancelled"},
    "cancelled": set(),
}
GATE_RULES = {
    "G1": {"state": "model_review", "next": "slice_ready"},
    "G2": {"state": "slice_review", "next": "ready_to_print"},
    "G3": {"state": "ready_to_print", "next": "printing_authorized"},
}


def resolve(job: Path, value: str) -> Path:
    p = Path(value)
    return p if p.is_absolute() else (job / p)


def rel(job: Path, value: Path) -> str:
    try:
        return value.resolve().relative_to(job.resolve()).as_posix()
    except ValueError:
        return str(value.resolve())


def material_options(cfg: dict) -> list[dict]:
    raw = (cfg.get("printer") or {}).get("materials") or []
    out: list[dict] = []
    for item in raw:
        if isinstance(item, str):
            item = {"id": item, "label": item, "preset": item, "filament_type": item}
        if not isinstance(item, dict):
            continue
        mid = str(item.get("id") or item.get("label") or "").strip()
        preset = str(item.get("preset") or "").strip()
        if not mid or not preset:
            continue
        out.append(
            {
                "id": mid,
                "label": str(item.get("label") or mid),
                "preset": preset,
                "filament_type": str(item.get("filament_type") or item.get("label") or mid),
            }
        )
    if not out:
        preset = str((cfg.get("printer") or {}).get("filament_preset") or "Generic PLA")
        out.append({"id": preset.split()[-1], "label": preset.split()[-1], "preset": preset, "filament_type": preset.split()[-1]})
    return out


def find_material(cfg: dict, value: str | None) -> dict | None:
    if not value:
        return None
    wanted = str(value).strip().lower()
    for material in material_options(cfg):
        if wanted in {material["id"].lower(), material["label"].lower(), material["preset"].lower()}:
            return material
    return None


def current_material(cfg: dict, manifest: dict) -> dict:
    options = material_options(cfg)
    choice = manifest.get("material_choice") or {}
    if choice.get("id"):
        for material in options:
            if material["id"].lower() == str(choice["id"]).lower():
                return {**material, **{k: choice[k] for k in ("source", "updated_at", "note") if choice.get(k)}}
    brief_value = str((manifest.get("brief") or {}).get("material") or "").strip().lower()
    if brief_value:
        for material in options:
            if brief_value in {material["id"].lower(), material["label"].lower(), material["preset"].lower()}:
                return material
    default_preset = str((cfg.get("printer") or {}).get("filament_preset") or "")
    for material in options:
        if material["preset"] == default_preset:
            return material
    return options[0]


def detect_materials(cfg: dict, text: str) -> list[dict]:
    """Return materials explicitly named in text (longest id first, ASCII boundaries)."""
    found: list[dict] = []
    for material in sorted(material_options(cfg), key=lambda m: max(len(m["id"]), len(m["label"])), reverse=True):
        for token in {material["id"], material["label"]}:
            pattern = re.compile(r"(?<![A-Za-z0-9-])" + re.escape(token) + r"(?![A-Za-z0-9-])", re.I)
            if pattern.search(text or ""):
                if material not in found:
                    found.append(material)
                break
    return found


MATERIAL_REOPEN_STATES = {"slice_review", "ready_to_print", "printing_authorized"}
MATERIAL_ALLOWED_STATES = {
    "intake", "modeling", "model_review", "slice_ready",
    "slice_review", "ready_to_print", "printing_authorized",
}


def apply_material(job: Path, manifest: dict, cfg: dict, material: dict, *, source: str, note: str = "") -> dict:
    """Persist the user's material choice and invalidate stale slice/print gates."""
    state = manifest["state"]
    if state not in MATERIAL_ALLOWED_STATES:
        common.fail(f"Cannot change material in state '{state}'.")
    before = current_material(cfg, manifest)
    choice = {
        "id": material["id"],
        "label": material["label"],
        "preset": material["preset"],
        "filament_type": material.get("filament_type") or material["label"],
        "source": source,
        "updated_at": common.now_iso(),
    }
    if note:
        choice["note"] = note[:500]
    manifest.setdefault("brief", {})["material"] = choice["label"]
    manifest["material_choice"] = choice
    manifest.setdefault("material_history", []).append({**choice, "state_before": state})
    reopened = False
    if state in MATERIAL_REOPEN_STATES:
        for gate in ("G2", "G3"):
            manifest.setdefault("gates", {})[gate] = {"status": "pending"}
        manifest["state"] = "slice_ready"
        reopened = True
    common.append_event(
        manifest,
        "material_changed",
        f"material {before['id']} -> {choice['id']} ({choice['preset']}); source={source}" + (f"; note={note[:200]}" if note else ""),
        state_before=state,
        state_after=manifest["state"],
        material_before=before["id"],
        material_after=choice["id"],
        preset=choice["preset"],
        source=source,
    )
    if reopened:
        common.append_event(
            manifest,
            "reopened",
            "reset G2/G3; return to slice_ready (material changed)",
            stage="slice",
            state_before=state,
            state_after="slice_ready",
        )
    return {"material": choice, "reopened": reopened, "state": manifest["state"], "previous": before["id"]}


def pick_g1_file(job: Path, explicit: str | None) -> Path:
    if explicit:
        p = resolve(job, explicit)
        if not p.exists():
            common.fail(f"G1 file not found: {p}")
        return p
    for name in ("final/model.stl", "final/model.3mf", "final/model.step", "final/model.stp", "final/model.sldprt", "final/model.sldasm"):
        p = job / name
        if p.exists():
            return p
    final_dir = job / "final"
    if final_dir.exists():
        files = sorted(p for p in final_dir.iterdir() if p.is_file())
        if len(files) == 1:
            return files[0]
    common.fail("No model file found for G1. Put it in final/ (e.g. final/model.stl) or pass --file.")


def verify_gate(job: Path, manifest: dict, gate: str, quiet: bool = False) -> bool:
    g = manifest.get("gates", {}).get(gate, {})
    if g.get("status") != "approved":
        if not quiet:
            print(f"{gate}: NOT APPROVED ({g.get('status', 'missing')})")
        return False
    f = g.get("file")
    if f:
        p = resolve(job, f)
        if not p.exists():
            if not quiet:
                print(f"{gate}: file MISSING: {f}")
            return False
        actual = common.sha256_file(p)
        if actual != g.get("sha256"):
            if not quiet:
                print(f"{gate}: hash MISMATCH for {f}\n  approved={g.get('sha256')}\n  current ={actual}")
            return False
    if not quiet:
        print(f"{gate}: approved" + (f" file={f} sha256={g.get('sha256', '')[:16]}…" if f else " (no file)"))
    return True


def load(args):
    cfg = common.load_config()
    job = common.job_dir(args.job, cfg)
    if not job.exists():
        common.fail(f"Job not found: {args.job}")
    manifest = common.read_json(job / "manifest.json")
    if not manifest:
        common.fail(f"Manifest missing in {job}")
    return cfg, job, manifest


def cmd_list(args) -> int:
    cfg = common.load_config()
    jobs_root = common.jobs_dir(cfg)
    rows = []
    if jobs_root.exists():
        for d in sorted(p for p in jobs_root.iterdir() if p.is_dir()):
            m = common.read_json(d / "manifest.json", {}) or {}
            rows.append((m.get("job_id", d.name), m.get("state", "?"), m.get("mode", "?"), m.get("title", "")))
    if not rows:
        print("No jobs yet.")
        return 0
    print(f"{'JOB':40} {'STATE':20} {'MODE':10} TITLE")
    for jid, state, mode, title in rows:
        print(f"{jid:40} {state:20} {mode:10} {title}")
    return 0


def cmd_show(args) -> int:
    cfg, job, m = load(args)
    print(f"Job:    {m['job_id']}")
    print(f"Title:  {m['title']}")
    print(f"Route:  {m['mode']}")
    print(f"State:  {m['state']}")
    print(f"Dir:    {job}")
    mat = current_material(cfg, m)
    print(f"Material: {mat['id']} (preset={mat['preset']})")
    b = m.get("brief", {})
    if any(b.values()):
        print("Brief:  " + "; ".join(f"{k}={v}" for k, v in b.items() if v))
    print("Inputs:")
    for it in m.get("inputs", []):
        print(f"  - {it['file']}  ({it.get('bytes')} bytes, sha256={it.get('sha256', '')[:16]}…)")
    print("Gates:")
    for gate in ("G1", "G2", "G3"):
        g = m.get("gates", {}).get(gate, {})
        line = f"  {gate}: {g.get('status', 'pending')}"
        if g.get("status") == "approved":
            line += f"  at={g.get('approved_at')}  file={g.get('file') or '-'}  sha256={(g.get('sha256') or '')[:16]}"
        print(line)
    print("Events (last 5):")
    for ev in m.get("events", [])[-5:]:
        print(f"  {ev.get('at')}  {ev.get('type')}: {ev.get('detail')}")
    return 0


def cmd_state(args) -> int:
    cfg, job, m = load(args)
    target = args.to
    if target not in STATES:
        common.fail(f"Unknown state: {target}")
    if target in GATE_CONTROLLED:
        common.fail(f"State '{target}' is gate-controlled. Use `approve --gate ...` or `reopen`.")
    current = m["state"]
    if target == current:
        print(f"Already in state {target}.")
        return 0
    if target not in ALLOWED.get(current, set()):
        common.fail(f"Transition not allowed: {current} -> {target}. Allowed: {sorted(ALLOWED.get(current, set()))}")
    before = current
    m["state"] = target
    common.append_event(m, "state_changed", f"{before} -> {target}", state_before=before, state_after=target)
    common.save_manifest(args.job, m, cfg)
    print(f"STATE {before} -> {target}")
    return 0


def cmd_approve(args) -> int:
    cfg, job, m = load(args)
    gate = args.gate
    if gate not in GATE_RULES:
        common.fail("Gate must be G1, G2 or G3")
    rule = GATE_RULES[gate]
    if m["state"] != rule["state"]:
        common.fail(f"{gate} approval requires state '{rule['state']}', current is '{m['state']}'.")

    if gate == "G1":
        p = pick_g1_file(job, args.file)
        h = common.sha256_file(p)
        file_rel = rel(job, p)
        m["selected_model"] = file_rel
    else:
        prior_gates = ("G1",) if gate == "G2" else ("G1", "G2")
        for prior in prior_gates:
            if not verify_gate(job, m, prior):
                common.fail(f"{gate} blocked: {prior} is not valid (file changed or missing). Re-review/re-approve first.")
        if gate == "G2":
            p = resolve(job, args.file) if args.file else (job / "print" / "job.gcode.3mf")
            if not p.exists():
                common.fail(f"G2 file not found: {p}")
            h = common.sha256_file(p)
            file_rel = rel(job, p)
        else:
            p = None
            h = None
            file_rel = None

    before = m["state"]
    record = {"status": "approved", "approved_at": common.now_iso(), "note": args.note or ""}
    if file_rel:
        record["file"] = file_rel
        record["sha256"] = h
    m["gates"][gate] = record
    m["state"] = rule["next"]
    common.append_event(m, "gate_approved", f"{gate} approved: {args.note or '(no note)'}", gate=gate, state_before=before, state_after=rule["next"], file=file_rel, sha256=h)
    common.save_manifest(args.job, m, cfg)
    print(f"{gate} APPROVED")
    if file_rel:
        print(f"  file:   {file_rel}")
        print(f"  sha256: {h}")
    print(f"STATE {before} -> {rule['next']}")
    return 0


def cmd_reopen(args) -> int:
    cfg, job, m = load(args)
    stage = args.stage
    before = m["state"]
    if stage == "model":
        for gate in ("G1", "G2", "G3"):
            m["gates"][gate] = {"status": "pending"}
        m["state"] = "model_review"
        detail = "reset G1/G2/G3; return to model review"
    elif stage == "slice":
        if not verify_gate(job, m, "G1"):
            common.fail("Cannot reopen slicing: G1 is not valid. Use --stage model.")
        for gate in ("G2", "G3"):
            m["gates"][gate] = {"status": "pending"}
        m["state"] = "slice_ready"
        detail = "reset G2/G3; return to slice_ready"
    elif stage == "print":
        if not verify_gate(job, m, "G2"):
            common.fail("Cannot reopen print gate: G2 is not valid. Use --stage slice/model.")
        m["gates"]["G3"] = {"status": "pending"}
        m["state"] = "ready_to_print"
        detail = "reset G3; return to ready_to_print"
    else:
        common.fail("--stage must be model, slice or print")
    common.append_event(m, "reopened", detail, stage=stage, state_before=before, state_after=m["state"])
    common.save_manifest(args.job, m, cfg)
    print(f"REOPENED {stage}: {before} -> {m['state']}")
    return 0


def cmd_undo(args) -> int:
    """Step back one step. Expensive artifact generation is preserved; gates are reset."""
    cfg, job, m = load(args)
    state = m["state"]
    gates = m.setdefault("gates", {})
    before = state
    gate_undone = None
    target = None
    detail = None

    if state == "slicing":
        common.fail("Cannot undo while slicing is in progress. Wait for slice_pack to finish.")
    if state == "slice_review":
        target = "slice_ready"
        for gate in ("G2", "G3"):
            gates[gate] = {"status": "pending"}
        detail = "undo slicing; back to slice_ready"
    elif state == "slice_ready":
        if gates.get("G1", {}).get("status") != "approved":
            common.fail("Cannot undo: G1 is not approved.")
        target = "model_review"
        for gate in ("G1", "G2", "G3"):
            gates[gate] = {"status": "pending"}
        gate_undone = "G1"
        detail = "undo G1 approval; back to model_review"
    elif state == "ready_to_print":
        if gates.get("G2", {}).get("status") != "approved":
            common.fail("Cannot undo: G2 is not approved.")
        target = "slice_review"
        for gate in ("G2", "G3"):
            gates[gate] = {"status": "pending"}
        gate_undone = "G2"
        detail = "undo G2 approval; back to slice_review"
    elif state == "printing_authorized":
        if gates.get("G3", {}).get("status") != "approved":
            common.fail("Cannot undo: G3 is not approved.")
        target = "ready_to_print"
        gates["G3"] = {"status": "pending"}
        gate_undone = "G3"
        detail = "undo G3 approval; back to ready_to_print"
    elif state == "printing":
        previous = None
        for event in reversed(m.get("events", [])):
            if event.get("type") == "state_changed" and event.get("state_after") == state:
                previous = event.get("state_before")
                break
        if previous != "printing_authorized":
            common.fail(f"Cannot undo state '{state}': previous state was {previous!r}, not 'printing_authorized'.")
        target = "printing_authorized"
        detail = "undo manual printing mark; back to printing_authorized"
    elif state in ("done", "failed"):
        previous = None
        for event in reversed(m.get("events", [])):
            if event.get("type") == "state_changed" and event.get("state_after") == state:
                previous = event.get("state_before")
                break
        if previous != "printing":
            common.fail(f"Cannot undo state '{state}': previous state was {previous!r}, not 'printing'.")
        target = "printing"
        detail = f"undo {state} mark; back to printing"
    elif state == "cancelled":
        previous = None
        for event in reversed(m.get("events", [])):
            if event.get("type") == "state_changed" and event.get("state_after") == state:
                previous = event.get("state_before")
                break
        if not previous:
            common.fail("Cannot undo cancellation: no previous state recorded.")
        if previous == "slicing":
            common.fail("Cannot restore cancellation because slicing was in progress.")
        target = previous
        detail = f"undo cancel; restore {previous}"
    else:
        common.fail(f"Nothing to undo in state '{state}'.")

    m["state"] = target
    if gate_undone:
        common.append_event(
            m,
            "gate_unapproved",
            detail,
            gate=gate_undone,
            state_before=before,
            state_after=target,
        )
    else:
        common.append_event(m, "undo", detail, state_before=before, state_after=target)
    common.save_manifest(args.job, m, cfg)
    print(f"UNDO {before} -> {target}: {detail}")
    return 0


def cmd_feedback(args) -> int:
    """Record a reviewer's change request without approving any gate."""
    cfg, job, m = load(args)
    gate = args.gate
    if gate not in GATE_RULES:
        common.fail("Gate must be G1, G2 or G3")
    note = (args.note or "").strip()
    if not note:
        common.fail("Change request note must not be empty.")
    expected_state = GATE_RULES[gate]["state"]
    if m["state"] != expected_state:
        common.fail(f"{gate} change request requires state '{expected_state}', current is '{m['state']}'.")
    if (m.get("gates", {}).get(gate) or {}).get("status") == "approved":
        common.fail(f"{gate} is already approved; reopen it before requesting changes.")
    before = m["state"]
    feedback = {"gate": gate, "note": note[:1000], "at": common.now_iso(), "state": before}
    m["review_feedback"] = feedback
    m.setdefault("review_feedback_history", []).append(feedback)
    common.append_event(
        m,
        "changes_requested",
        f"{gate} changes requested: {note[:300]}",
        gate=gate,
        note=note[:1000],
        state_before=before,
        state_after=before,
    )
    # If the reviewer named exactly one material (e.g. "换成PLA材料"), the
    # requested material becomes authoritative immediately. A stale slice is
    # invalidated so the next slice uses it; ambiguous notes stay manual.
    detected = detect_materials(cfg, note)
    auto_material = None
    if len(detected) == 1:
        wanted = detected[0]
        active = current_material(cfg, m)
        if wanted["id"] != active["id"] or (m.get("material_choice") or {}).get("id") != wanted["id"]:
            auto_material = apply_material(job, m, cfg, wanted, source="feedback", note=note)
        elif before in MATERIAL_REOPEN_STATES:
            # Already using that material: the normal reopen path still invalidates the stale slice.
            auto_material = {"material": wanted, "reopened": False, "state": before, "previous": wanted["id"]}
    elif len(detected) > 1:
        print("Multiple materials mentioned in feedback; material left unchanged. Choose one explicitly with set-material.")
    common.save_manifest(args.job, m, cfg)
    print(f"{gate} CHANGES REQUESTED (not approved)")
    print(f"  note: {note[:300]}")
    if auto_material:
        print(f"MATERIAL {auto_material['previous']} -> {auto_material['material']['id']} ({auto_material['material']['preset']}) [source=feedback]")
    print(f"STATE {m['state']}" + ("" if m["state"] != before else " (unchanged)"))
    return 0


def cmd_set_material(args) -> int:
    """Change the job's material; any existing slice/G2/G3 become invalid."""
    cfg, job, m = load(args)
    material = find_material(cfg, args.material)
    if not material:
        available = ", ".join(x["id"] for x in material_options(cfg))
        common.fail(f"Unknown material '{args.material}'. Available: {available}")
    state = m["state"]
    if state not in MATERIAL_ALLOWED_STATES:
        common.fail(f"Cannot change material in state '{state}'.")
    current = current_material(cfg, m)
    same_explicit = (m.get("material_choice") or {}).get("id", "").lower() == material["id"].lower()
    if current["id"].lower() == material["id"].lower() and same_explicit:
        print(f"MATERIAL {material['id']} (unchanged)")
        return 0
    info = apply_material(job, m, cfg, material, source=args.source or "workbench", note=args.note or "")
    common.save_manifest(args.job, m, cfg)
    print(f"MATERIAL {info['previous']} -> {info['material']['id']} ({info['material']['preset']})")
    if info["reopened"]:
        print("REOPENED slice: stale G2/G3 reset; state=slice_ready")
    print(f"STATE {info['state']}")
    return 0


def cmd_adopt_package(args) -> int:
    """Adopt a user-modified print package, updating report/manifest hashes."""
    cfg, job, m = load(args)
    if m["state"] != "slice_review":
        common.fail(f"Adopting a modified print package requires state 'slice_review', current is '{m['state']}'.")
    package = job / "print" / "job.gcode.3mf"
    if not package.exists():
        common.fail("Print package missing: print/job.gcode.3mf")
    report_path = job / "slice" / "report.json"
    report = common.read_json(report_path)
    if not report:
        common.fail("Slice report is missing; re-slice before adopting a print package.")
    try:
        with zipfile.ZipFile(package) as zf:
            bad = zf.testzip()
            names = set(zf.namelist())
    except zipfile.BadZipFile as exc:
        common.fail(f"Not a valid 3MF/zip package: {exc}")
    except OSError as exc:
        common.fail(f"Cannot read print package: {exc}")
    if bad:
        common.fail(f"Print package is corrupt (first bad entry: {bad})")
    if not any(re.fullmatch(r"Metadata/plate_\d+\.gcode", name) for name in names):
        common.fail("Print package has no Metadata/plate_<n>.gcode; export a sliced .gcode.3mf from Bambu Studio.")
    new_sha = common.sha256_file(package)
    size = package.stat().st_size
    old_sha = (report.get("print") or {}).get("package_sha256")
    if old_sha == new_sha:
        print("Print package already matches the slice report; nothing to adopt.")
        return 0
    report.setdefault("print", {})["package_sha256"] = new_sha
    report["print"]["package_bytes"] = size
    report["print"]["stats_note"] = "package replaced by user; time/filament stats are from the original slice"
    report["adopted_package"] = {
        "at": common.now_iso(),
        "original_sha256": old_sha,
        "adopted_sha256": new_sha,
        "bytes": size,
        "note": (args.note or "").strip()[:500],
        "stats_source": "original_slice",
    }
    common.write_json(report_path, report)
    m["state"] = "slice_review"
    m.setdefault("gates", {})["G2"] = {"status": "pending"}
    m.setdefault("files", {})["print_package"] = {"path": "print/job.gcode.3mf", "sha256": new_sha, "bytes": size}
    m["files"]["slice_report"] = {"path": "slice/report.json", "sha256": common.sha256_file(report_path)}
    m.setdefault("package_adoptions", []).append(
        {
            "at": common.now_iso(),
            "original_sha256": old_sha,
            "adopted_sha256": new_sha,
            "bytes": size,
            "note": (args.note or "").strip()[:500],
        }
    )
    common.append_event(
        m,
        "print_package_adopted",
        f"user-modified print package adopted: {str(old_sha)[:16]}… -> {new_sha[:16]}… ({size} bytes)" + (f"; note={args.note[:200]}" if args.note else ""),
        state_before="slice_review",
        state_after="slice_review",
        package_sha256=new_sha,
        previous_package_sha256=old_sha,
        bytes=size,
    )
    common.save_manifest(args.job, m, cfg)
    print("PRINT PACKAGE ADOPTED (user-modified version is now authoritative)")
    print(f"  package: print/job.gcode.3mf ({size} bytes)")
    print(f"  old sha: {old_sha}")
    print(f"  new sha: {new_sha}")
    print("  note: time/filament stats are from the original slice; G2 is still pending and must be approved.")
    return 0


def cmd_verify(args) -> int:
    cfg, job, m = load(args)
    ok = True
    for gate in ("G1", "G2", "G3"):
        if not verify_gate(job, m, gate):
            ok = False
    return 0 if ok else 1


def main() -> int:
    p = argparse.ArgumentParser(description="Fixed 3D-print job gate controller")
    sub = p.add_subparsers(dest="cmd", required=True)

    s = sub.add_parser("list")
    s.set_defaults(func=cmd_list)

    s = sub.add_parser("show")
    s.add_argument("--job", required=True)
    s.set_defaults(func=cmd_show)

    s = sub.add_parser("state")
    s.add_argument("--job", required=True)
    s.add_argument("--to", required=True, choices=STATES)
    s.set_defaults(func=cmd_state)

    s = sub.add_parser("approve")
    s.add_argument("--job", required=True)
    s.add_argument("--gate", required=True, choices=["G1", "G2", "G3"])
    s.add_argument("--note", default="")
    s.add_argument("--file", default=None, help="relative to job; G1 default final/model.stl|.3mf; G2 default print/job.gcode.3mf")
    s.set_defaults(func=cmd_approve)

    s = sub.add_parser("reopen")
    s.add_argument("--job", required=True)
    s.add_argument("--stage", required=True, choices=["model", "slice", "print"])
    s.set_defaults(func=cmd_reopen)

    s = sub.add_parser("undo")
    s.add_argument("--job", required=True)
    s.set_defaults(func=cmd_undo)

    s = sub.add_parser("feedback")
    s.add_argument("--job", required=True)
    s.add_argument("--gate", required=True, choices=["G1", "G2", "G3"])
    s.add_argument("--note", default="")
    s.set_defaults(func=cmd_feedback)

    s = sub.add_parser("set-material")
    s.add_argument("--job", required=True)
    s.add_argument("--material", required=True, help="material id/label/preset from config printer.materials")
    s.add_argument("--source", default="workbench", help="workbench, feedback, cli, ...")
    s.add_argument("--note", default="")
    s.set_defaults(func=cmd_set_material)

    s = sub.add_parser("adopt-package")
    s.add_argument("--job", required=True)
    s.add_argument("--note", default="")
    s.set_defaults(func=cmd_adopt_package)

    s = sub.add_parser("verify")
    s.add_argument("--job", required=True)
    s.set_defaults(func=cmd_verify)

    args = p.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
