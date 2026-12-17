---
name: bambu-print-workflow
description: "Run the fixed image-to-3D-print workflow on a Bambu Lab P1S: intake, route (AI/SolidWorks/replica), G1 review, CLI slice + .gcode.3mf, G2 review, G3 preflight, upload/monitor. Use for 3D打印/建模/切片/拓竹/Bambu/P1S/打印 or /bambu-print-workflow."
whenToUse: "用户发来图片/模型要做 3D 打印，或说“按3D打印流程做”“打印/建模/切片/拓竹/Bambu/P1S”，或输入 /bambu-print-workflow。"
---

# 固定 3D 打印工作流（Bambu Lab P1S）

Fixed pipeline in `D:\AI3D`; keep 3 gates and an auditable manifest. Never invent processes or skip gates.

## Pinned environment (verified 2026-12-15)

- Bambu Studio **02.08.02.61** (`D:\拓竹\Bambu Studio\bambu-studio.exe`); P1S 0.4mm; `0.20mm Standard @BBL X1C`; `Generic PETG`; `Textured PEI Plate`.
- **SOLIDWORKS 2026 SP0 + COM auto-modeling OK**; **Blender NOT installed**; printer not configured; gateway ready (untested); cloud keys missing; `cloud_upload_consent=false`.
- Root `D:\AI3D` (ASCII paths, never Chinese cwd); Python `D:\AI3D\.venv\Scripts\python.exe`; guide `D:\AI3D\README.md`; state `D:\AI3D\jobs\<id>\manifest.json`.
- Scripts enforce gates/hashes. Never bypass by editing manifest directly.
- **SolidWorks edits win**: `final/model.sldprt` edits (saved/unsaved) take precedence. Before G1 run `solidworks_sync.py --job <id> --auto` (re-export STL/STEP, previews, baselines); after G1, sync/reopen + re-approve.
- **Slice edits win**: material is per-job (`jobctl set-material --job <id> --material PLA`); slice uses it; changes reopen. Modified `print/job.gcode.3mf`: `jobctl adopt-package --job <id>` (updates hash; G2 still needs approval).

## Start every run

1. Read guide/config; run `doctor.py`; report gaps honestly.
2. Use current attachments/paths; if none, ask for files or `D:\AI3D\inbox\`. Never guess/reuse unrelated files.
3. Route by intent (details in README §路线分流):
   - Appearance/figurine/decor → `ai`: cloud image-to-3D (Hy3D 3.6 / Rodin 2.5 / Tripo H3.5) + Blender/Python post; ask for real back/side/top views.
   - Functional/fits/load-bearing → `solidworks`: require dimensions/tolerances or `SLDPRT/SLDASM/STEP/图纸`; single image is not enough; do not fake precision with AI.
   - Real-object replica → `replica`: photogrammetry/scan + Blender cleanup.
   - Hybrid: SolidWorks interfaces + AI/Blender shell; join or split. If intent unclear, ask one routing question first.
4. Cloud upload needs consent (currently false); budgets ¥30/round, max 2; stop before exceeding.
5. If user says “继续”, resume the existing job from manifest; otherwise create one:

```powershell
& 'D:\AI3D\.venv\Scripts\python.exe' D:\AI3D\scripts\intake.py `
  --title "<title>" --mode ai|solidworks|replica --images "<p1>" "<p2>" `
  --notes "<requirements>" --material "PLA" --color "white" --target-size "120mm"
```

For `solidworks`, images may be omitted when `--notes/--target-size` carry dimensions.

## Gates (hard)

| Gate | User trigger | Required before approval | Command |
|---|---|---|---|
| **G1 模型** | selects candidate / `模型通过` | model in `final/model.stl` (or `.3mf/.step`); review artifacts; state `model_review` | `jobctl approve --job <id> --gate G1 --note "<user words>"` |
| **G2 切片** | `切片通过` | G1 valid; state `slice_review`; `print/job.gcode.3mf` | `jobctl approve --job <id> --gate G2 --note "<user words>"` |
| **G3 开打** | `开始打印` | G2 valid; state `ready_to_print`; preflight done | `jobctl approve --job <id> --gate G3 --note "<user words>"` |

- Never approve on the user's behalf. Approvals must come from the user in this job.
- Approval note optional. "Needs changes" logs `review_feedback` (not approval): G1 stays pending; G2 reopens slice; G3 stays ready.
- File changes invalidate approvals (`jobctl verify`). After edits use `solidworks_sync.py` or `reopen --stage model|slice|print`, then re-run/re-approve.
- G3 authorizes upload/start, not proof of printing; state `printing` only after gateway/GUI confirms.
- **G3 auto-send (Plan A)**: `print_gateway.py` ready, untested on hardware. After user G3: FTPS+MQTT start; mark `printing` only on ack; Plan B fallback; never auto-start before G3 or replay start/stop.

## Essential commands

```powershell
$py = 'D:\AI3D\.venv\Scripts\python.exe'
& $py D:\AI3D\scripts\jobctl.py state --job <id> --to model_review   # before G1
& $py D:\AI3D\scripts\jobctl.py approve --job <id> --gate G1 --note "用户选 A"
& $py D:\AI3D\scripts\slice_pack.py --job <id>                      # enforces G1; sets slice_review
& $py D:\AI3D\scripts\solidworks_model.py --job <id> --spec D:\AI3D\templates\cad\adapter_plate.json  # functional parts; sets G1 pending
& $py D:\AI3D\scripts\solidworks_sync.py --job <id> --auto   # adopt edited SLDPRT before G1
& $py D:\AI3D\scripts\jobctl.py approve --job <id> --gate G2 --note "用户确认切片"
& $py D:\AI3D\scripts\jobctl.py verify --job <id>                   # before G3
& $py D:\AI3D\scripts\jobctl.py approve --job <id> --gate G3 --note "用户确认开始打印"
& $py D:\AI3D\scripts\print_gateway.py send --job <id>        # Plan A after G3; then state printing
& $py D:\AI3D\scripts\jobctl.py show --job <id>
& $py D:\AI3D\scripts\jobctl.py undo --job <id>                     # misclick: step back one state/gate
```

- `slice_pack.py` builds presets → project 3MF → gcode/result/settings → packs/validates `print/job.gcode.3mf`. Close Bambu Studio GUI; read files, not stdout.
- Material via workbench/`set-material`; bed/process via flags/config; re-slice + G2.

## Stage notes

- **AI route**: call provider APIs with env keys; 3 candidates (A=Hy3D 3.6, B=Rodin 2.5, C=Tripo H3.5); raw outputs under `candidates/`; record provider/params/credits. No local generative models on 4GB A400; missing keys → tell user env vars.
- **SolidWorks route**: dimension-driven prismatic parts → write CAD spec (`D:\AI3D\docs\solidworks-automation.md`), run `solidworks_model.py --job <id> --spec <json>`; builds SLDPRT/STEP/STL + `review/cad_*.png` + build report, sets `model_review`/G1 pending (never approve G1). Supports Front Plane rect/circle/polygon + Z add/cut + holes/bosses/pockets/through cuts; no fillets/chamfers/threads/side holes/freeform/assemblies/drawings (complex → manual).
- **Review (G1)**: contact sheet/turntable/health/risks; check watertight, manifold, thin walls, overhang, base, size; scale before judging thin walls; templates in `D:\AI3D\templates\`; Blender missing → Python render and say so; don't skip G1.
- **G2**: present time, filament g, material/bed/nozzle, warnings, changes, package SHA-256, project 3MF path; use `templates\slice_review.md`.
- **G3 preflight**: printer online/idle/no errors; bed clear + plate match; filament type/color/amount + AMS; nozzle; microSD writable; verify gates; explicit user start. Plan A: LAN Only+Dev Mode, Bambu Studio/Handy closed; Plan B: GUI send.

## User commands

`选 A` / `选 B，修改：…` / `模型通过` / `撤销上一步` → record choice, iterate, G1/undo. `切片通过` / `改参数：…` / `换材料：…` / `重新摆向` → G2 or `reopen --stage slice`. `开始打印` → preflight + G3 → auto-send (Plan A) or GUI (Plan B). `暂停/继续/停止打印` → only while printing. `改用 SolidWorks/CAD` → dimensions/files. `换方案：方案 B` → GUI send.

## Safety

- Never reveal/write API keys, access codes, tokens, env values; secrets live in `D:\AI3D\.env` or system env.
- Close Bambu Studio GUI before CLI; ASCII paths; no cloud upload without consent; no print without explicit G3; never claim sent/started without printer confirmation.
- Single-image AI has inferred geometry; flag it. Functional parts need CAD dimensions. Complex sculpt/industrial design may need the user/specialist; be honest about limits.
- Workbench plugin installed; don't add plugins/change presets without telling.

## References

`D:\AI3D\README.md` (ops, scripts, pending setup) · `D:\AI3D\config\workflow.json` · `D:\AI3D\templates\*` · `C:\Users\admin\Desktop\AI工作站\3D打印全流程方案.pdf` (costs/auth/risks).
