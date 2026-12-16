#!/usr/bin/env python
"""State and approval gates for fixed 3D-print jobs.

Commands:
  list                                   list jobs and states
  show --job ID                          show manifest summary
  state --job ID --to STATE              advance non-gate lifecycle state
  approve --job ID --gate G1|G2|G3 ...   record explicit user approval (binds file hash)
  feedback --job ID --gate G1|G2|G3 --note TEXT   record a change request (no approval)
  reopen --job ID --stage model|slice|print   invalidate later gates after a change
  undo --job ID                          step back one state/gate (misclick recovery)
  verify --job ID                        verify approved file hashes still match
"""
from __future__ import annotations

import argparse
import sys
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
    common.save_manifest(args.job, m, cfg)
    print(f"{gate} CHANGES REQUESTED (not approved)")
    print(f"  note: {note[:300]}")
    print(f"STATE {before} (unchanged)")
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

    s = sub.add_parser("verify")
    s.add_argument("--job", required=True)
    s.set_defaults(func=cmd_verify)

    args = p.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
