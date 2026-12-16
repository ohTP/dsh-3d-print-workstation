#!/usr/bin/env python
"""Bambu Lab LAN print gateway for the AI3D workstation.

Speaks the printer's local FTPS (implicit TLS, port 990) and MQTT (TLS, port
8883) services directly. Required printer state: LAN Only + Developer Mode,
with IP / serial / access code saved via configure_printer.py.

Safety rules:
- send is only allowed after G3 is approved and G2 is valid; it never approves a gate.
- One start publish only; never automatically replay a physical start/stop command.
- access code is never printed, logged, or placed in a URL.
"""
from __future__ import annotations

import argparse
import ftplib
import hashlib
import io
import ipaddress
import json
import os
import re
import socket
import ssl
import sys
import threading
import time
import zipfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import common  # noqa: E402

FTP_PORT = 990
MQTT_PORT = 8883
FTP_USER = "bblp"
ACTIVE_STATES = {"PREPARE", "RUNNING", "PAUSE", "SLICING"}
START_OK_STATES = {"IDLE", "FINISH"}
PACKAGE_REL = "print/job.gcode.3mf"


class GatewayError(RuntimeError):
    pass


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def log(job_dir: Path | None, message: str) -> None:
    line = f"[{now_iso()}] {message}"
    if job_dir is not None:
        try:
            path = job_dir / "print" / "gateway.log"
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("a", encoding="utf-8") as handle:
                handle.write(line + "\n")
        except Exception:
            pass
    print(line, file=sys.stderr)


def _valid_host(value: str) -> str:
    host = (value or "").strip()
    if not host or any(c.isspace() for c in host) or "://" in host or "/" in host:
        raise GatewayError("BAMBU_IP is missing or not a plain host/IP")
    try:
        addr = ipaddress.ip_address(host)
        if not (addr.is_private or addr.is_loopback or addr.is_link_local):
            raise GatewayError("refusing a public printer address; use the LAN IP")
        return host
    except ValueError:
        pass
    if host.endswith(".local") or "." not in host:
        return host
    try:
        infos = socket.getaddrinfo(host, None)
    except Exception as exc:
        raise GatewayError(f"cannot resolve printer host {host}: {exc}") from exc
    for info in infos:
        addr = ipaddress.ip_address(info[4][0])
        if not (addr.is_private or addr.is_loopback or addr.is_link_local):
            raise GatewayError("printer hostname resolves to a public address; use the LAN IP")
    return host


def load_printer(require_mode_a: bool = True) -> dict:
    cfg = common.load_config()
    printer = cfg.get("printer") or {}
    env = os.environ
    ip = env.get(printer.get("ip_env", "BAMBU_IP")) or printer.get("ip") or ""
    serial = env.get(printer.get("serial_env", "BAMBU_SN")) or printer.get("serial") or ""
    code = env.get(printer.get("access_code_env", "BAMBU_ACCESS_CODE")) or ""
    mode = printer.get("mode")
    if require_mode_a and mode != "A":
        raise GatewayError("printer mode is not A; enable LAN Only + Developer Mode and save mode A in the workbench")
    missing = []
    if not ip:
        missing.append("BAMBU_IP")
    if not serial:
        missing.append("BAMBU_SN")
    if not code:
        missing.append("BAMBU_ACCESS_CODE")
    if missing:
        raise GatewayError("printer not configured: missing " + ", ".join(missing))
    if not re.fullmatch(r"[A-Za-z0-9_.-]{4,40}", serial):
        raise GatewayError("BAMBU_SN has an unexpected format")
    return {
        "ip": _valid_host(str(ip)),
        "serial": str(serial).strip(),
        "access_code": str(code),
        "mode": mode,
    }


class ImplicitFTP_TLS(ftplib.FTP_TLS):
    """Implicit FTPS (port 990) with TLS session reuse on the data channel.

    P1S/X1C vsFTPd requires data-channel TLS session reuse. Certificate
    verification is disabled because the printer presents a device certificate.
    """

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.ssl_context = ssl.create_default_context()
        self.ssl_context.check_hostname = False
        self.ssl_context.verify_mode = ssl.CERT_NONE
        self.ssl_context.minimum_version = ssl.TLSVersion.TLSv1_2

    def connect(self, host="", port=990, timeout=-999, source_address=None):
        if host:
            self.host = host
        if port > 0:
            self.port = port
        if timeout != -999:
            self.timeout = timeout
        if source_address:
            self.source_address = source_address
        self.sock = socket.create_connection((self.host, self.port), self.timeout)
        self.sock = self.ssl_context.wrap_socket(self.sock, server_hostname=self.host)
        self.af = self.sock.family
        self.file = self.sock.makefile("r", encoding=self.encoding)
        self.welcome = self.getresp()
        return self.welcome

    def ntransfercmd(self, cmd, rest=None):
        # Call FTP.ntransfercmd directly: FTP_TLS.ntransfercmd would wrap the data
        # channel with its default context before we can apply session reuse.
        conn, size = ftplib.FTP.ntransfercmd(self, cmd, rest)
        if self._prot_p:
            conn = self.ssl_context.wrap_socket(conn, server_hostname=self.host, session=self.sock.session)
        return conn, size


def ftps_upload(printer: dict, local_path: Path, remote_name: str) -> int:
    if not local_path.exists():
        raise GatewayError(f"package missing: {local_path}")
    ftp = ImplicitFTP_TLS()
    ftp.timeout = 30
    try:
        ftp.connect(host=printer["ip"], port=FTP_PORT)
        ftp.login(user=FTP_USER, passwd=printer["access_code"])
        ftp.prot_p()
        ftp.sendcmd("TYPE I")
        size = local_path.stat().st_size
        try:
            conn = ftp.transfercmd(f"STOR {remote_name}")
            try:
                with local_path.open("rb") as handle:
                    while True:
                        chunk = handle.read(64 * 1024)
                        if not chunk:
                            break
                        conn.sendall(chunk)
            finally:
                try:
                    conn.close()
                except Exception:
                    pass
            try:
                ftp.voidresp()
            except ftplib.Error:
                # Some firmware closes the data channel with a 426 even when the
                # file landed intact; SIZE is the authoritative check below.
                pass
        except ftplib.Error as exc:
            raise GatewayError(f"FTPS upload failed: {exc}") from exc
        remote_size = None
        try:
            remote_size = ftp.size(remote_name)
        except Exception:
            pass
        if remote_size is not None and int(remote_size) != size:
            raise GatewayError(f"FTPS upload size mismatch: local {size}, printer {remote_size}")
        try:
            ftp.quit()
        except Exception:
            try:
                ftp.close()
            except Exception:
                pass
        return size
    except GatewayError:
        raise
    except Exception as exc:
        try:
            ftp.close()
        except Exception:
            pass
        raise GatewayError(f"FTPS connection failed: {exc}") from exc


class MqttSession:
    def __init__(self, printer: dict, job_dir: Path | None = None):
        try:
            import paho.mqtt.client as mqtt
        except Exception as exc:
            raise GatewayError(f"paho-mqtt is required: {exc}") from exc
        self.mqtt_mod = mqtt
        self.printer = printer
        self.job_dir = job_dir
        self.serial = printer["serial"]
        self.report_topic = f"device/{self.serial}/report"
        self.request_topic = f"device/{self.serial}/request"
        self.connected = threading.Event()
        self.connect_error: str | None = None
        self.messages: list[dict] = []
        self.lock = threading.Lock()
        self.client = mqtt.Client(
            mqtt.CallbackAPIVersion.VERSION2,
            client_id=f"ai3d-{os.getpid()}-{int(time.time() * 1000) % 100000}",
            protocol=mqtt.MQTTv311,
            clean_session=True,
        )
        self.client.username_pw_set(FTP_USER, printer["access_code"])
        ctx = ssl.create_default_context()
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        ctx.minimum_version = ssl.TLSVersion.TLSv1_2
        self.client.tls_set_context(ctx)
        self.client.tls_insecure_set(True)
        self.client.on_connect = self._on_connect
        self.client.on_disconnect = self._on_disconnect
        self.client.on_message = self._on_message

    def _on_connect(self, client, userdata, flags, reason_code, *args):
        try:
            ok = int(reason_code) == 0
        except Exception:
            ok = str(reason_code).lower() in ("0", "success")
        if ok:
            self.connected.set()
        else:
            self.connect_error = f"MQTT connect refused: {reason_code}"
            self.connected.set()

    def _on_disconnect(self, client, userdata, *args):
        if not self.connected.is_set():
            self.connect_error = "MQTT disconnected before connect"
            self.connected.set()

    def _on_message(self, client, userdata, msg):
        try:
            payload = json.loads(msg.payload.decode("utf-8", errors="replace"))
        except Exception:
            return
        if isinstance(payload, dict):
            with self.lock:
                self.messages.append(payload)

    def connect(self, timeout: float = 12.0) -> None:
        try:
            self.client.connect(self.printer["ip"], MQTT_PORT, keepalive=30)
            self.client.loop_start()
        except Exception as exc:
            raise GatewayError(
                f"MQTT connection failed: {exc}. Check LAN Only, Developer Mode, IP, and that Bambu Studio/Handy is not holding the single local MQTT slot."
            ) from exc
        if not self.connected.wait(timeout):
            self.close()
            raise GatewayError("MQTT connection timed out (is the printer in LAN Only + Developer Mode?)")
        if self.connect_error:
            err = self.connect_error
            self.close()
            raise GatewayError(f"{err}. Check the access code and LAN Only/Developer Mode.")
        self.client.subscribe(self.report_topic, qos=0)

    def publish(self, payload: dict, qos: int = 1) -> None:
        info = self.client.publish(self.request_topic, json.dumps(payload), qos=qos)
        try:
            info.wait_for_publish(timeout=8)
        except Exception as exc:
            raise GatewayError(f"MQTT publish failed: {exc}") from exc
        try:
            if info.rc != self.mqtt_mod.MQTT_ERR_SUCCESS:
                raise GatewayError(f"MQTT publish returned rc={info.rc}")
        except GatewayError:
            raise
        except Exception:
            pass

    def push_all(self) -> None:
        self.publish(
            {
                "pushing": {
                    "sequence_id": str(int(time.time() * 1000) % 2_147_483_647),
                    "command": "pushall",
                    "version": 1,
                    "push_target": 1,
                }
            },
            qos=1,
        )

    def snapshot(self) -> dict:
        with self.lock:
            messages = list(self.messages)
        print_data: dict[str, Any] = {}
        for message in messages:
            if isinstance(message.get("print"), dict):
                print_data.update(message["print"])
        # Reports are deltas; the latest non-empty values win. Also capture HMS.
        return print_data

    def mark(self) -> int:
        with self.lock:
            return len(self.messages)

    def messages_since(self, index: int) -> list[dict]:
        with self.lock:
            return list(self.messages[index:])

    def wait_for(self, predicate, timeout: float = 10.0):
        deadline = time.time() + timeout
        while time.time() < deadline:
            snap = self.snapshot()
            if predicate(snap):
                return snap
            time.sleep(0.25)
        return self.snapshot()

    def close(self) -> None:
        try:
            self.client.loop_stop()
        except Exception:
            pass
        try:
            self.client.disconnect()
        except Exception:
            pass


def selected_live(print_data: dict) -> dict:
    def num(key):
        value = print_data.get(key)
        try:
            return int(value) if value is not None and float(value).is_integer() else value
        except Exception:
            return value

    live = {
        "gcode_state": print_data.get("gcode_state"),
        "mc_percent": num("mc_percent"),
        "mc_remaining_time": num("mc_remaining_time"),
        "layer_num": num("layer_num"),
        "total_layer_num": num("total_layer_num"),
        "nozzle_temper": num("nozzle_temper"),
        "nozzle_target_temper": num("nozzle_target_temper"),
        "bed_temper": num("bed_temper"),
        "bed_target_temper": num("bed_target_temper"),
        "subtask_name": print_data.get("subtask_name"),
        "gcode_file": print_data.get("gcode_file"),
        "print_error": print_data.get("print_error"),
        "hms": print_data.get("hms") or [],
    }
    return live


def write_status(job_dir: Path, patch: dict) -> dict:
    path = job_dir / "print" / "status.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    current: dict = {}
    if path.exists():
        try:
            current = json.loads(path.read_text(encoding="utf-8"))
        except Exception:
            current = {}
    current.update(patch)
    current["updated_at"] = now_iso()
    tmp = path.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(current, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp, path)
    return current


def load_launch(job_dir: Path) -> dict:
    path = job_dir / "print" / "launch.json"
    if not path.exists():
        return {}
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return {}


def matches_job(live: dict, launch: dict, job_id: str) -> bool:
    if not launch:
        return False
    fname = str(launch.get("filename") or "").lower()
    subtask = str(launch.get("subtask_name") or job_id).lower()
    current_file = str(live.get("gcode_file") or "").lower()
    current_subtask = str(live.get("subtask_name") or "").lower()
    if fname and (fname in current_file or current_file.endswith(fname)):
        return True
    if subtask and (subtask == current_subtask or subtask in current_subtask):
        return True
    if subtask and subtask in current_file:
        return True
    return False


def inspect_package(package: Path) -> tuple[int, str]:
    if not package.exists():
        raise GatewayError(f"print package missing: {package}")
    try:
        with zipfile.ZipFile(package) as archive:
            plates = []
            for name in archive.namelist():
                match = re.fullmatch(r"Metadata/plate_(\d+)\.gcode", name)
                if match:
                    plates.append((int(match.group(1)), name))
            if not plates:
                raise GatewayError("print package has no Metadata/plate_N.gcode")
            plate, member = sorted(plates)[0]
            return plate, member
    except zipfile.BadZipFile as exc:
        raise GatewayError(f"print package is not a valid 3MF: {exc}") from exc


def build_payload(job_id: str, filename: str, plate_id: int, package: Path) -> dict:
    submission_id = str(int(time.time() * 1000) % 2_147_483_647 or 1)
    subtask = filename.replace(".3mf", "").replace(".gcode", "")
    return {
        "print": {
            "sequence_id": "20000",
            "command": "project_file",
            "param": f"Metadata/plate_{plate_id}.gcode",
            "url": f"ftp://{filename}",
            "file": filename,
            "md5": "",
            "bed_type": "auto",
            "timelapse": False,
            "bed_leveling": False,
            "auto_bed_leveling": 2,
            "flow_cali": False,
            "extrude_cali_flag": 2,
            "extrude_cali_manual_mode": 0,
            "vibration_cali": True,
            "layer_inspect": False,
            "use_ams": False,
            "subtask_name": subtask,
            "profile_id": "0",
            "project_id": submission_id,
            "subtask_id": submission_id,
            "task_id": submission_id,
        }
    }


def require_job(job_id: str) -> tuple[Path, dict, dict]:
    cfg = common.load_config()
    job_dir = common.job_dir(job_id, cfg)
    manifest = common.load_manifest(job_id, cfg)
    return job_dir, manifest, cfg


def assert_sendable(job_id: str, job_dir: Path, manifest: dict) -> Path:
    if manifest.get("state") != "printing_authorized":
        raise GatewayError(
            f"job state is '{manifest.get('state')}', not 'printing_authorized'; G3 must be approved first"
        )
    gates = manifest.get("gates") or {}
    if (gates.get("G2") or {}).get("status") != "approved" or (gates.get("G3") or {}).get("status") != "approved":
        raise GatewayError("G2/G3 are not approved; refusing to send")
    package = job_dir / PACKAGE_REL
    if not package.exists():
        raise GatewayError(f"print package missing: {package}")
    bound = (gates.get("G2") or {}).get("sha256")
    actual = common.sha256_file(package)
    if bound and bound != actual:
        raise GatewayError("print package no longer matches the G2-approved hash; re-slice/re-approve G2")
    return package


def status_snapshot(printer: dict, job_id: str | None, timeout: float = 10.0) -> dict:
    job_dir = None
    launch: dict = {}
    manifest_state = None
    if job_id:
        job_dir, manifest, _ = require_job(job_id)
        manifest_state = manifest.get("state")
        launch = load_launch(job_dir)
    session = MqttSession(printer, job_dir)
    session.connect()
    try:
        session.push_all()
        snap = session.wait_for(
            lambda data: bool(data.get("gcode_state")) or bool(data.get("mc_percent") is not None),
            timeout=timeout,
        )
        if not snap.get("gcode_state"):
            raise GatewayError("no status report received from the printer (check serial and MQTT access)")
        live = selected_live(snap)
        result = {
            "ok": True,
            "online": True,
            "live": live,
            "matches_job": matches_job(live, launch, job_id) if job_id else None,
            "job_state": manifest_state,
            "updated_at": now_iso(),
        }
        if job_dir is not None:
            stage = "printing"
            state = str(live.get("gcode_state") or "").upper()
            if state == "PAUSE":
                stage = "paused"
            elif state == "FINISH":
                stage = "finished"
            elif state == "FAILED":
                stage = "failed"
            elif state in ("IDLE", ""):
                stage = "idle"
            write_status(job_dir, {"stage": stage, **live, "matches_job": result["matches_job"], "online": True})
        return result
    finally:
        session.close()


def cmd_probe(args) -> int:
    printer = load_printer(require_mode_a=False)
    result = status_snapshot(printer, None, timeout=args.timeout)
    print(json.dumps(result, ensure_ascii=False))
    return 0


def cmd_status(args) -> int:
    printer = load_printer(require_mode_a=False)
    result = status_snapshot(printer, args.job, timeout=args.timeout)
    print(json.dumps(result, ensure_ascii=False))
    return 0


def cmd_send(args) -> int:
    job_id = args.job
    job_dir, manifest, cfg = require_job(job_id)
    package = assert_sendable(job_id, job_dir, manifest)
    plate_id, plate_member = inspect_package(package)
    filename = f"{job_id}.gcode.3mf"
    payload = build_payload(job_id, filename, plate_id, package)
    package_sha = common.sha256_file(package)
    if args.dry_run:
        print(
            json.dumps(
                {
                    "ok": True,
                    "dry_run": True,
                    "job": job_id,
                    "package": PACKAGE_REL,
                    "package_sha256": package_sha,
                    "filename": filename,
                    "plate": plate_id,
                    "plate_member": plate_member,
                    "payload": payload,
                },
                ensure_ascii=False,
            )
        )
        return 0
    printer = load_printer(require_mode_a=True)

    session = MqttSession(printer, job_dir)
    session.connect()
    try:
        session.push_all()
        before = session.wait_for(lambda data: bool(data.get("gcode_state")), timeout=8.0)
        before_live = selected_live(before)
        state = str(before_live.get("gcode_state") or "").upper()
        printer_error = before_live.get("print_error")
        if str(printer_error or "0") not in ("0", "None", ""):
            raise GatewayError(
                f"printer reports an existing error (print_error={printer_error}); clear it before sending"
            )
        if state not in START_OK_STATES:
            raise GatewayError(f"printer is not ready to start (state={state or 'unknown'}); resolve the current job/error first")
        log(job_dir, f"printer idle before upload ({state}); uploading {package.name} as {filename}")
        size = ftps_upload(printer, package, filename)
        log(job_dir, f"uploaded {size} bytes to printer root; checking state again")
        # Let any stale report settle and re-check before the single start publish.
        time.sleep(1.5)
        current = selected_live(session.snapshot())
        state = str(current.get("gcode_state") or "").upper()
        if state not in START_OK_STATES:
            raise GatewayError(f"printer became busy before start (state={state}); refusing to publish project_file")
        start_index = session.mark()
        session.publish(payload, qos=1)
        log(job_dir, f"project_file published for {filename}")
        deadline = time.time() + args.timeout
        started = False
        ack = None
        failure = None
        while time.time() < deadline:
            for message in session.messages_since(start_index):
                print_data = message.get("print") if isinstance(message, dict) else None
                if not isinstance(print_data, dict):
                    continue
                if print_data.get("command") == "project_file" and print_data.get("result"):
                    result = str(print_data.get("result")).upper()
                    ack = print_data
                    if result != "SUCCESS":
                        failure = f"printer refused project_file: {print_data.get('reason') or result}"
                current_state = str(print_data.get("gcode_state") or "").upper()
                if current_state in ACTIVE_STATES:
                    started = True
                if current_state == "FAILED" and print_data.get("print_error"):
                    failure = f"printer reported FAILED (print_error={print_data.get('print_error')})"
            if failure:
                break
            if started or ack is not None:
                # Give the state a moment to advance; acceptance is ack SUCCESS or active state.
                if acks_ok(ack) or started:
                    started = True
                    break
            time.sleep(0.4)
        live = selected_live(session.snapshot())
        if failure or not started:
            message = failure or "no known-good start acknowledgement within timeout; check printer state before retrying"
            write_status(job_dir, {"stage": "send_failed", "error": message, "filename": filename, **live})
            raise GatewayError(message)
        launch = {
            "job_id": job_id,
            "filename": filename,
            "remote_path": filename,
            "plate": plate_id,
            "plate_member": plate_member,
            "package_sha256": package_sha,
            "subtask_name": payload["print"]["subtask_name"],
            "started_at": now_iso(),
        }
        common.write_json(job_dir / "print" / "launch.json", launch)
        write_status(
            job_dir,
            {
                "stage": "printing",
                "job_id": job_id,
                "filename": filename,
                "package_sha256": package_sha,
                "plate": plate_id,
                "ack": ack,
                "matches_job": True,
                "online": True,
                **live,
            },
        )
        log(job_dir, f"print accepted (state={live.get('gcode_state')})")
        print(
            json.dumps(
                {
                    "ok": True,
                    "job": job_id,
                    "filename": filename,
                    "plate": plate_id,
                    "live": live,
                    "ack": ack,
                    "package_sha256": package_sha,
                },
                ensure_ascii=False,
            )
        )
        return 0
    except GatewayError as exc:
        try:
            write_status(job_dir, {"stage": "send_failed", "error": str(exc), "filename": filename})
        except Exception:
            pass
        raise
    finally:
        session.close()


def acks_ok(ack: dict | None) -> bool:
    return bool(ack and str(ack.get("result") or "").upper() == "SUCCESS")


def cmd_control(args) -> int:
    command = args.command
    job_id = args.job
    job_dir, manifest, _ = require_job(job_id)
    printer = load_printer(require_mode_a=True)
    if command in ("pause", "resume", "stop"):
        if manifest.get("state") != "printing":
            raise GatewayError(f"job state is '{manifest.get('state')}', not 'printing'")
    if command == "stop" and args.confirm != "stop":
        raise GatewayError("stop requires --confirm stop")
    payloads = {
        "pause": {"print": {"sequence_id": str(int(time.time() * 1000) % 2_147_483_647), "command": "pause"}},
        "resume": {"print": {"sequence_id": str(int(time.time() * 1000) % 2_147_483_647), "command": "resume"}},
        "stop": {"print": {"sequence_id": str(int(time.time() * 1000) % 2_147_483_647), "command": "stop"}},
        "clear-error": {"print": {"sequence_id": str(int(time.time() * 1000) % 2_147_483_647), "command": "clean_print_error"}},
    }
    if command not in payloads:
        raise GatewayError("unsupported control command")
    session = MqttSession(printer, job_dir)
    session.connect()
    try:
        session.push_all()
        time.sleep(1.0)
        before = selected_live(session.snapshot())
        session.publish(payloads[command], qos=1)
        log(job_dir, f"control command sent: {command}")
        target = {"pause": "PAUSE", "resume": "RUNNING", "stop": "FAILED"}.get(command)
        deadline = time.time() + args.timeout
        state = str(before.get("gcode_state") or "").upper()
        while time.time() < deadline:
            time.sleep(0.4)
            live = selected_live(session.snapshot())
            state = str(live.get("gcode_state") or "").upper()
            if command == "clear-error":
                break
            if command == "stop":
                if state in ("FAILED", "IDLE", "FINISH"):
                    break
            elif state == target:
                break
        if command == "pause" and state != "PAUSE":
            raise GatewayError(f"pause was not acknowledged (printer state={state}); check printer")
        if command == "resume" and state != "RUNNING":
            raise GatewayError(f"resume was not acknowledged (printer state={state}); check printer")
        if command == "stop" and state not in ("FAILED", "IDLE", "FINISH"):
            raise GatewayError(f"stop was not acknowledged (printer state={state}); check printer")
        stage = {"pause": "paused", "resume": "printing", "stop": "stopped", "clear-error": "idle"}.get(command, "unknown")
        write_status(job_dir, {"stage": stage, **live, "online": True})
        print(
            json.dumps(
                {
                    "ok": True,
                    "job": job_id,
                    "command": command,
                    "live": live,
                    "stage": stage,
                },
                ensure_ascii=False,
            )
        )
        return 0
    finally:
        session.close()


def cmd_init(args) -> int:
    printer = load_printer(require_mode_a=False)
    print(json.dumps({"ok": True, "printer": {"ip": printer["ip"], "serial_configured": True, "access_code_configured": True}}, ensure_ascii=False))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Bambu Lab LAN print gateway")
    sub = parser.add_subparsers(dest="command", required=True)

    p = sub.add_parser("probe", help="read printer status without a job")
    p.add_argument("--timeout", type=float, default=10.0)
    p.set_defaults(func=cmd_probe)

    p = sub.add_parser("status", help="read printer status and update a job's print/status.json")
    p.add_argument("--job", required=True)
    p.add_argument("--timeout", type=float, default=10.0)
    p.set_defaults(func=cmd_status)

    p = sub.add_parser("send", help="upload the G3-approved package and start the print")
    p.add_argument("--job", required=True)
    p.add_argument("--timeout", type=float, default=60.0)
    p.add_argument("--dry-run", action="store_true")
    p.set_defaults(func=cmd_send)

    p = sub.add_parser("control", help="pause/resume/stop/clear-error")
    p.add_argument("--job", required=True)
    p.add_argument("--command", required=True, choices=["pause", "resume", "stop", "clear-error"])
    p.add_argument("--confirm", default="")
    p.add_argument("--timeout", type=float, default=25.0)
    p.set_defaults(func=cmd_control)

    p = sub.add_parser("init", help="validate that printer settings are present")
    p.set_defaults(func=cmd_init)

    args = parser.parse_args()
    try:
        return int(args.func(args))
    except GatewayError as exc:
        print(json.dumps({"ok": False, "error": str(exc)}, ensure_ascii=False))
        return 2
    except Exception as exc:
        print(json.dumps({"ok": False, "error": f"gateway error: {exc}"}, ensure_ascii=False))
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
