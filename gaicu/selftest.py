"""Verificare automata cap-coada a demo-ului web, fara telefon si fara cluster.

    source .venv/bin/activate
    python selftest.py

Porneste demo_app.py in mod mock pe un port liber, verifica pagina, stream-ul MJPEG,
WebSocket-ul (hello / state / alert), fisierele incidentului, servirea cadrelor si
scrierea verdictului in meta.json, apoi opreste serverul.

Incidentele generate raman pe disc (in /tmp/demo_selftest_*) ca sa poti inspecta
meta.json dupa rulare.
"""
from __future__ import annotations

import base64
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import time
import urllib.parse

import cv2
import numpy as np
import requests

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SERVER_SCRIPT = os.path.join(BASE_DIR, "demo_app.py")

failures: list[str] = []


def check(name: str, condition: bool, detail=None) -> None:
    line = ("PASS  " if condition else "FAIL  ") + name
    if detail is not None and not condition:
        line += f"  -> {detail}"
    print(line, flush=True)
    if not condition:
        failures.append(name)


# --------------------------------------------------------------- server local
def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def start_server(port: int, alerts_dir: str) -> subprocess.Popen:
    env = dict(os.environ)
    env.update({
        "ALERTS_DIR": alerts_dir,
        "MOCK_CYCLE": "40",       # alerta fight in ~13-16 s
        "COOLDOWN": "6",
    })
    log_path = os.path.join(alerts_dir, "server.log")
    log = open(log_path, "w", encoding="utf-8")
    process = subprocess.Popen(
        [sys.executable, SERVER_SCRIPT, "--mock", "--source", "synthetic",
         "--port", str(port), "--ignore-existing"],
        cwd=BASE_DIR, env=env, stdout=log, stderr=subprocess.STDOUT, text=True)
    process.log_path = log_path          # ca sa-l putem afisa daca pornirea esueaza
    return process


def wait_ready(base: str, process: subprocess.Popen, timeout: float = 30.0) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        if process.poll() is not None:
            with open(process.log_path, encoding="utf-8") as log:
                raise SystemExit("Serverul s-a oprit la pornire.\n" + log.read())
        try:
            with requests.get(base + "/healthz", timeout=1) as response:
                if response.status_code == 200:
                    return
        except requests.RequestException:
            pass
        time.sleep(0.25)
    raise SystemExit("Serverul nu a raspuns in timpul dat")


# ---------------------------------------------------------------- WS minimal
def ws_connect(host: str, port: int):
    sock = socket.create_connection((host, port), timeout=10)
    key = base64.b64encode(os.urandom(16)).decode()
    sock.sendall((
        f"GET /ws HTTP/1.1\r\nHost: {host}:{port}\r\n"
        "Upgrade: websocket\r\nConnection: Upgrade\r\n"
        f"Sec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n"
    ).encode())
    stream = sock.makefile("rb")
    status = stream.readline()
    if b"101" not in status:
        raise RuntimeError(f"Handshake WebSocket esuat: {status!r}")
    while True:
        line = stream.readline()
        if line in (b"\r\n", b""):
            break
    return sock, stream


def ws_read_json(stream):
    header = stream.read(2)
    if len(header) < 2:
        return None
    first, second = header
    opcode = first & 0x0F
    length = second & 0x7F
    if length == 126:
        length = struct.unpack(">H", stream.read(2))[0]
    elif length == 127:
        length = struct.unpack(">Q", stream.read(8))[0]
    payload = stream.read(length)
    if opcode == 8:              # close
        return None
    if opcode == 9:              # ping -> sarim peste
        return ws_read_json(stream)
    try:
        return json.loads(payload.decode("utf-8"))
    except ValueError:
        return {}


# ------------------------------------------------------------------- verificari
def check_page_and_api(base: str) -> dict:
    page = requests.get(base + "/", timeout=5)
    check("pagina / raspunde 200", page.status_code == 200, page.status_code)
    check("pagina are titlul si modalul in romana",
          "Detectare incidente" in page.text and 'id="modal"' in page.text
          and "Incident confirmat" in page.text and "Alarmă falsă" in page.text)

    health = requests.get(base + "/healthz", timeout=5).json()
    check("/healthz ok", health.get("ok") is True, health)

    info = requests.get(base + "/api/info", timeout=5).json()
    check("/api/info contine pragurile", "fight" in info["config"]["thresholds"], info["config"])
    check("/api/info raporteaza modul mock", info["config"].get("mode") == "mock")
    return info


def check_video_stream(base: str) -> None:
    with requests.get(base + "/video", stream=True, timeout=15) as stream:
        prefix = next(stream.iter_content(chunk_size=8192))
        check("/video este multipart/x-mixed-replace", b"--frame" in prefix, prefix[:60])

    with requests.get(base + "/video", stream=True, timeout=15) as stream:
        blob = b""
        for chunk in stream.iter_content(chunk_size=8192):
            blob += chunk
            if b"\xff\xd8" in blob and b"\xff\xd9" in blob and len(blob) > 20000:
                break
        start = blob.find(b"\xff\xd8")
        end = blob.find(b"\xff\xd9", start)
        image = None
        if start != -1 and end != -1:
            image = cv2.imdecode(np.frombuffer(blob[start:end + 2], np.uint8),
                                 cv2.IMREAD_COLOR)
    check("/video trimite un cadru JPEG 640x360",
          image is not None and image.shape == (360, 640, 3),
          None if image is None else image.shape)


def wait_for_alert(host: str, port: int, timeout: float = 45.0) -> dict | None:
    """Asteapta pe WebSocket primul mesaj de tip alert (hello / state / alert)."""
    sock, stream = ws_connect(host, port)
    sock.settimeout(timeout)
    try:
        first = ws_read_json(stream)
        check("WS primul mesaj este hello",
              bool(first) and first.get("type") == "hello", first)
        check("hello contine config si lista de incidente in asteptare",
              bool(first) and "config" in first and "pending" in first)
        seen_state = False
        deadline = time.time() + timeout
        while time.time() < deadline:
            message = ws_read_json(stream)
            if message is None:
                break
            if message.get("type") == "state":
                seen_state = True
            elif message.get("type") == "alert":
                check("WS trimite state", seen_state)
                check("WS trimite alerta", True)
                return message["incident"]
    finally:
        sock.close()
    check("WS trimite state", False, "timeout")
    check("WS trimite alerta", False, "timeout")
    return None


def check_incident_files(alerts_dir: str, incident: dict) -> str | None:
    incident_id = incident["id"]
    incident_dir = os.path.join(alerts_dir, incident_id)
    meta_path = os.path.join(incident_dir, "meta.json")
    check("alerts/<id>/meta.json exista", os.path.isfile(meta_path), meta_path)
    if not os.path.isfile(meta_path):
        return None
    with open(meta_path, encoding="utf-8") as handle:
        meta = json.load(handle)

    check("meta are label, score si threshold",
          meta["label"] in ("fight", "mosh") and isinstance(meta["score"], float)
          and isinstance(meta["threshold"], float), meta)
    check("meta are scores + thresholds", isinstance(meta["scores"], dict)
          and isinstance(meta["thresholds"], dict))
    check("meta are verdict gol inainte de decizia umana", meta["verdict"] is None,
          meta["verdict"])
    check("clipul inghetat acopera ~3 s", 2.0 <= float(meta["clip_duration"]) <= 4.0,
          meta["clip_duration"])
    check("fps pentru reluare intre 5 si 20", 5 <= meta["fps"] <= 20, meta["fps"])
    check("snapshot.jpg exista",
          os.path.getsize(os.path.join(incident_dir, "snapshot.jpg")) > 500)

    frames_dir = os.path.join(incident_dir, "frames")
    frame_files = sorted(os.listdir(frames_dir))
    check("numarul de cadre salvate = meta.frames", len(frame_files) == meta["frames"],
          (len(frame_files), meta["frames"]))
    first_frame = cv2.imread(os.path.join(frames_dir, frame_files[0]))
    last_frame = cv2.imread(os.path.join(frames_dir, frame_files[-1]))
    snapshot = cv2.imread(os.path.join(incident_dir, "snapshot.jpg"))
    check("cadrele sunt JPEG 640x360",
          first_frame is not None and first_frame.shape == (360, 640, 3),
          None if first_frame is None else first_frame.shape)
    check("snapshot = ultimul cadru al incidentului",
          snapshot is not None and last_frame is not None
          and np.array_equal(snapshot, last_frame))
    check("cadrele sunt distincte (clip real, nu cadru inghetat)",
          first_frame is not None and last_frame is not None
          and not np.array_equal(first_frame, last_frame))
    return incident_id



def check_serving_and_verdict(base: str, incident_id: str, meta_path: str) -> None:
    response = requests.get(f"{base}/api/incidents/{incident_id}", timeout=5)
    check("GET /api/incidents/<id>", response.status_code == 200
          and response.json()["id"] == incident_id)

    frame = requests.get(f"{base}/api/incidents/{incident_id}/frames/0.jpg", timeout=5)
    check("cadrele se servesc ca image/jpeg", frame.status_code == 200
          and frame.headers["content-type"] == "image/jpeg")
    snapshot = requests.get(f"{base}/api/incidents/{incident_id}/snapshot.jpg", timeout=5)
    check("instantaneul se serveste ca image/jpeg", snapshot.status_code == 200
          and snapshot.headers["content-type"] == "image/jpeg")
    missing_frame = requests.get(f"{base}/api/incidents/{incident_id}/frames/9999.jpg",
                                timeout=5)
    check("cadru inexistent -> 404", missing_frame.status_code == 404,
          missing_frame.status_code)

    verdict = requests.post(f"{base}/api/incidents/{incident_id}/verdict",
                            json={"verdict": "confirmed"}, timeout=5)
    check("POST verdict -> 200", verdict.status_code == 200, verdict.text[:200])
    with open(meta_path, encoding="utf-8") as handle:
        meta = json.load(handle)
    check("verdictul se scrie in meta.json",
          meta["verdict"] == "confirmed" and bool(meta.get("verdict_at")), meta)

    pending = requests.get(base + "/api/incidents", timeout=5).json()["pending"]
    check("incidentul iese din coada dupa verdict",
          all(item["id"] != incident_id for item in pending))

    bad = requests.post(f"{base}/api/incidents/{incident_id}/verdict",
                        json={"verdict": "poate"}, timeout=5)
    check("verdict invalid -> 400", bad.status_code == 400, bad.status_code)
    unknown = requests.get(base + "/api/incidents/00000000-inexistent", timeout=5)
    check("incident inexistent -> 404", unknown.status_code == 404, unknown.status_code)
    traversal = requests.get(base + "/api/incidents/..%2F..%2Fetc%2Fpasswd", timeout=5)
    check("path traversal respins", traversal.status_code in (400, 404),
          traversal.status_code)


def main() -> int:
    port = free_port()
    alerts_dir = tempfile.mkdtemp(prefix="demo_selftest_")
    base = f"http://127.0.0.1:{port}"
    print(f"Pornesc demo_app.py --mock pe {base} (alerts: {alerts_dir})", flush=True)
    process = start_server(port, alerts_dir)
    try:
        wait_ready(base, process)
        info = check_page_and_api(base)
        check_video_stream(base)
        parsed = urllib.parse.urlparse(base)
        incident = wait_for_alert(parsed.hostname, parsed.port)
        if incident is None:
            return finish()
        print(f"  incident: {incident['id']} {incident['label']} "
              f"{incident['score']:.2f}, {incident['frames']} cadre", flush=True)
        incident_id = check_incident_files(alerts_dir, incident)
        if incident_id:
            meta_path = os.path.join(alerts_dir, incident_id, "meta.json")
            check_serving_and_verdict(base, incident_id, meta_path)
        return finish(alerts_dir)
    finally:
        process.terminate()
        try:
            process.wait(timeout=5)
        except subprocess.TimeoutExpired:
            process.kill()


def finish(alerts_dir: str | None = None) -> int:
    print()
    if failures:
        print(f"ESUAT ({len(failures)}): " + ", ".join(failures))
        return 1
    if alerts_dir:
        print(f"Incidentele de test sunt in: {alerts_dir}")
    print("TOATE VERIFICARILE AU TRECUT")
    return 0


if __name__ == "__main__":
    sys.exit(main())

