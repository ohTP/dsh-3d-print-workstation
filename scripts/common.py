"""Shared helpers for the fixed 3D-print workflow (D:\\AI3D)."""
from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import sys
import time
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONFIG_PATH = ROOT / "config" / "workflow.json"
ENV_PATH = ROOT / ".env"

IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
MODEL_EXTS = {".stl", ".3mf", ".obj", ".glb", ".gltf", ".fbx", ".step", ".stp", ".sldprt", ".sldasm"}
ACCEPTED_EXTS = IMAGE_EXTS | MODEL_EXTS


def load_env_file(path: Path = ENV_PATH) -> None:
    """Load KEY=VALUE lines into os.environ without overriding existing env vars."""
    if not path.exists():
        return
    try:
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, value = line.split("=", 1)
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            if key and key not in os.environ:
                os.environ[key] = value
    except OSError:
        pass


def load_config() -> dict:
    load_env_file()
    return json.loads(CONFIG_PATH.read_text(encoding="utf-8"))


def now_iso() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_json(path: Path, default=None):
    if not path.exists():
        return default
    return json.loads(path.read_text(encoding="utf-8"))


def jobs_dir(config: dict | None = None) -> Path:
    cfg = config or load_config()
    return Path(cfg["paths"]["jobs"])


def job_dir(job_id: str, config: dict | None = None) -> Path:
    return jobs_dir(config) / job_id


def manifest_path(job_id: str, config: dict | None = None) -> Path:
    return job_dir(job_id, config) / "manifest.json"


def load_manifest(job_id: str, config: dict | None = None) -> dict:
    path = manifest_path(job_id, config)
    if not path.exists():
        raise SystemExit(f"Job not found: {job_id} (expected {path})")
    return read_json(path)


def save_manifest(job_id: str, manifest: dict, config: dict | None = None) -> None:
    manifest["updated_at"] = now_iso()
    write_json(manifest_path(job_id, config), manifest)


def append_event(manifest: dict, event_type: str, detail: str, **extra) -> None:
    event = {"at": now_iso(), "type": event_type, "detail": detail}
    event.update(extra)
    manifest.setdefault("events", []).append(event)


def sniff_image_ext(path: Path) -> str | None:
    try:
        head = path.read_bytes()[:16]
    except OSError:
        return None
    if head.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if head.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if head.startswith(b"GIF87a") or head.startswith(b"GIF89a"):
        return ".gif"
    if head[:4] == b"RIFF" and head[8:12] == b"WEBP":
        return ".webp"
    if head.startswith(b"PK\x03\x04"):
        return ".3mf"
    return None


def safe_slug(text: str, fallback: str = "job", max_len: int = 24) -> str:
    ascii_text = re.sub(r"[^a-zA-Z0-9]+", "-", text or "").strip("-").lower()
    return (ascii_text or fallback)[:max_len]


def new_job_id(title: str, config: dict | None = None) -> str:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    base = f"{stamp}-{safe_slug(title)}"
    candidate = base
    n = 2
    while job_dir(candidate, config).exists():
        candidate = f"{base}-{n}"
        n += 1
    return candidate


def copy_input(src: Path, dest_dir: Path) -> tuple[Path, str]:
    """Copy one attachment/model into the job input directory with a safe name."""
    src = src.expanduser().resolve()
    if not src.exists() or not src.is_file():
        raise SystemExit(f"Input file not found: {src}")
    ext = src.suffix.lower()
    if ext not in ACCEPTED_EXTS:
        inferred = sniff_image_ext(src)
        if inferred:
            ext = inferred
        else:
            raise SystemExit(
                f"Unsupported input type: {src.name}. Accepted: "
                + ", ".join(sorted(ACCEPTED_EXTS))
            )
    stem = safe_slug(src.stem, fallback="input", max_len=40)
    dest = dest_dir / f"{stem}{ext}"
    n = 2
    while dest.exists():
        dest = dest_dir / f"{stem}-{n}{ext}"
        n += 1
    shutil.copy2(src, dest)
    return dest, ext


def find_existing(*candidates: Path) -> Path | None:
    for p in candidates:
        if p.exists():
            return p
    return None


def fail(message: str, code: int = 1) -> "NoReturn":
    print(f"ERROR: {message}", file=sys.stderr)
    raise SystemExit(code)


def short(text: str, n: int = 12) -> str:
    return text[:n] + ("…" if len(text) > n else "")
