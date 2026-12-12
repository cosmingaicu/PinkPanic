"""Captura video + inferenta + detectia incidentelor.

O singura implementare a logicii, folosita de:
  - client.py     (fereastra OpenCV, ca inainte)
  - demo_app.py   (interfata web: stream, scoruri, alerte)

Alertele se salveaza in  alerts/<id>/  cu:
  frames/frame_000.jpg ...  (cele ~3 s inghetate la momentul alertei)
  snapshot.jpg              (ultimul cadru al incidentului)
  meta.json                 (scoruri, praguri, verdict uman)
"""
from __future__ import annotations

import json
import os
import queue
import re
import threading
import time
import uuid
from collections import deque
from datetime import datetime

import cv2
import numpy as np
import requests

import config

_INCIDENT_ID_RE = re.compile(r"^[A-Za-z0-9._-]+$")
_VERDICTS = ("confirmed", "false_alarm")


# ============================================================================
# Utilitare
# ============================================================================
def safe_incident_dir(incident_id: str) -> str:
    """Directorul unui incident, cu protectie impotriva path traversal."""
    if not _INCIDENT_ID_RE.match(incident_id or "") or ".." in incident_id:
        raise ValueError(f"Identificator de incident invalid: {incident_id!r}")
    return os.path.join(config.ALERTS_DIR, incident_id)


def incident_frame_path(incident_id: str, index: int) -> str:
    return os.path.join(safe_incident_dir(incident_id), config.FRAMES_DIRNAME,
                        config.FRAME_NAME.format(index))


def incident_snapshot_path(incident_id: str) -> str:
    return os.path.join(safe_incident_dir(incident_id), config.SNAPSHOT_NAME)


def load_meta(incident_id: str) -> dict:
    path = os.path.join(safe_incident_dir(incident_id), config.META_NAME)
    with open(path, "r", encoding="utf-8") as fh:
        return json.load(fh)


def load_incidents() -> list[dict]:
    """Toate incidentele de pe disc (cele mai noi primele). Ignora fisierele rele."""
    root = config.ALERTS_DIR
    if not os.path.isdir(root):
        return []
    incidents = []
    for name in os.listdir(root):
        meta_path = os.path.join(root, name, config.META_NAME)
        if not os.path.isfile(meta_path):
            continue
        try:
            with open(meta_path, "r", encoding="utf-8") as fh:
                incidents.append(json.load(fh))
        except (OSError, ValueError):
            continue
    incidents.sort(key=lambda m: m.get("epoch", 0), reverse=True)
    return incidents


def update_verdict(incident_id: str, verdict: str) -> dict:
    """Scrie verdictul uman in meta.json. Ridica FileNotFoundError / ValueError."""
    if verdict not in _VERDICTS:
        raise ValueError(f"Verdict invalid: {verdict!r} (acceptat: {', '.join(_VERDICTS)})")
    meta = load_meta(incident_id)          # ridica FileNotFoundError
    meta["verdict"] = verdict
    meta["verdict_at"] = datetime.now().astimezone().isoformat(timespec="seconds")
    _write_json(os.path.join(safe_incident_dir(incident_id), config.META_NAME), meta)
    return meta


def _write_json(path: str, data: dict) -> None:
    tmp = f"{path}.tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(data, fh, indent=2, ensure_ascii=False)
        fh.write("\n")
    os.replace(tmp, path)


# ============================================================================
# Predictie mock (testarea interfetei fara cluster)
# ============================================================================
_MOCK_RNG = np.random.RandomState(1234)


def mock_scores(now: float | None = None) -> dict[str, float]:
    """Scenariu determinist care produce periodic alerte fight / mosh.

    Fazele sunt fractiuni din ciclu; faza "sus" tine suficient de mult incat sa
    adune CONSECUTIVE ferestre peste prag (inferenta ruleaza la ~1 s).
    """
    phase = ((time.time() if now is None else now) % config.MOCK_CYCLE_SECONDS) \
        / config.MOCK_CYCLE_SECONDS

    def between(a: float, b: float) -> bool:
        return a <= phase < b

    if between(0.00, 0.15):
        base = {"normal": 0.86, "dance": 0.09, "fight": 0.03, "mosh": 0.02}
    elif between(0.15, 0.30):
        base = {"normal": 0.05, "dance": 0.90, "fight": 0.03, "mosh": 0.02}
    elif between(0.30, 0.38):
        p = (phase - 0.30) / 0.08
        base = {"normal": 0.20 - 0.15 * p, "dance": 0.60 - 0.50 * p,
                "fight": 0.12 + 0.76 * p, "mosh": 0.02}
    elif between(0.38, 0.55):
        base = {"normal": 0.04, "dance": 0.07, "fight": 0.86, "mosh": 0.03}
    elif between(0.55, 0.60):
        base = {"normal": 0.80, "dance": 0.12, "fight": 0.05, "mosh": 0.03}
    elif between(0.60, 0.68):
        p = (phase - 0.60) / 0.08
        base = {"normal": 0.20 - 0.15 * p, "dance": 0.12,
                "fight": 0.03, "mosh": 0.12 + 0.76 * p}
    elif between(0.68, 0.85):
        base = {"normal": 0.04, "dance": 0.07, "fight": 0.03, "mosh": 0.86}
    else:
        base = {"normal": 0.84, "dance": 0.10, "fight": 0.03, "mosh": 0.03}

    noisy = {k: max(0.0, v + float(_MOCK_RNG.normal(0.0, 0.008)))
             for k, v in base.items()}
    total = sum(noisy.values()) or 1.0
    return {k: round(v / total, 6) for k, v in noisy.items()}



# ============================================================================
# Salvare incident
# ============================================================================
def save_incident(label: str, score: float, scores: dict, frames: list,
                  thresholds: dict, source: str, mode: str) -> dict:
    """Scrie alerts/<id>/ (cadre + snapshot + meta.json) si intoarce meta."""
    if not frames:
        raise ValueError("Incident fara cadre - nimic de salvat")
    frames = list(frames)                      # (timestamp, cadru BGR) inghetate

    span = max(frames[-1][0] - frames[0][0], 0.0)
    fps = len(frames) / span if span > 0 else config.SYNTHETIC_FPS
    fps = max(config.CLIP_MIN_FPS, min(config.CLIP_MAX_FPS, fps))

    stamp = datetime.now()
    incident_id = f"{stamp:%Y%m%d-%H%M%S}-{label}-{uuid.uuid4().hex[:6]}"
    incident_dir = safe_incident_dir(incident_id)
    frames_dir = os.path.join(incident_dir, config.FRAMES_DIRNAME)
    os.makedirs(frames_dir, exist_ok=True)

    saved = 0
    last_bytes = None
    for index, (_, frame) in enumerate(frames):
        ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
        if not ok:
            continue
        last_bytes = buf.tobytes()
        with open(os.path.join(frames_dir, config.FRAME_NAME.format(index)), "wb") as fh:
            fh.write(last_bytes)
        saved += 1
    if saved == 0:
        raise RuntimeError("Nu am putut codifica niciun cadru din incident")

    # instantaneul = ultimul cadru al incidentului (aceiasi octeti ca ultimul cadru)
    with open(os.path.join(incident_dir, config.SNAPSHOT_NAME), "wb") as fh:
        fh.write(last_bytes)

    meta = {
        "id": incident_id,
        "label": label,
        "score": round(float(score), 6),
        "threshold": thresholds.get(label, config.THRESHOLD_DEFAULT),
        "scores": {k: round(float(v), 6) for k, v in scores.items()},
        "thresholds": dict(thresholds),
        "timestamp": stamp.astimezone().isoformat(timespec="seconds"),
        "epoch": time.time(),
        "source": source,
        "mode": mode,
        "window_seconds": config.WINDOW_SECONDS,
        "clip_duration": round(span, 2),
        "frames": saved,
        "fps": round(fps, 2),
        "consecutive": config.CONSECUTIVE,
        "cooldown": config.COOLDOWN_SECONDS,
        "verdict": None,
        "verdict_at": None,
    }
    _write_json(os.path.join(incident_dir, config.META_NAME), meta)
    return meta



# ============================================================================
# Pipeline
# ============================================================================
class Pipeline:
    """Captura + inferenta in fire separate, cu alertare si salvare de incidente.

    Callback-uri (apelate din firele interne ale pipeline-ului!):
      on_state(state: dict)  - dupa fiecare inferenta sau schimbare de status
      on_alert(meta: dict)   - dupa ce incidentul a fost scris pe disc
    """

    def __init__(self, source: str | None, mock: bool = False,
                 on_state=None, on_alert=None, predict_url: str | None = None):
        self.source = (source or "synthetic").strip()
        self.mock = bool(mock)
        self.on_state = on_state or (lambda state: None)
        self.on_alert = on_alert or (lambda meta: None)
        self.predict_url = predict_url or config.PREDICT_URL

        self.lock = threading.Lock()                      # buffer + ultimul cadru
        self.state_lock = threading.Lock()                # self.state
        self.buffer: deque = deque(maxlen=config.BUFFER_MAXLEN)
        self._latest_frame = None
        self._frame_seq = 0
        self._jpeg_cache: tuple[int, bytes] | None = None
        self._frame_times: deque = deque(maxlen=120)

        self._running = threading.Event()
        self._stop = threading.Event()        # setat la stop(); wait() se trezeste imediat
        self._threads: list[threading.Thread] = []
        self._save_queue: queue.Queue = queue.Queue()

        self.hits = {cls: 0 for cls in config.ALERT_CLASSES}
        self._last_alert_at = 0.0
        self._mock_t0 = time.time()          # faza mock porneste de la 0 la fiecare rulare

        self.state = {
            "mode": "mock" if self.mock else "live",
            "source": self.source,
            "predict_url": None if self.mock else self.predict_url,
            "camera": "starting",
            "server": "mock" if self.mock else "unknown",
            "scores": {},
            "thresholds": dict(config.THRESHOLDS),
            "alert_classes": list(config.ALERT_CLASSES),
            "consecutive": config.CONSECUTIVE,
            "cooldown": config.COOLDOWN_SECONDS,
            "hits": dict(self.hits),
            "last_alert_at": None,
            "predictions": 0,
            "error": None,
            "updated_at": time.time(),
        }

    # ---------------------------------------------------------------- control
    def start(self) -> None:
        if self._running.is_set():
            return
        self._stop.clear()
        self._running.set()
        for target in (self._capture_loop, self._infer_loop, self._saver_loop):
            thread = threading.Thread(target=target, daemon=True)
            thread.start()
            self._threads.append(thread)

    def stop(self) -> None:
        self._running.clear()
        self._stop.set()

    @property
    def running(self) -> bool:
        return self._running.is_set()

    # ------------------------------------------------------------------ stare
    def snapshot(self) -> dict:
        """Copie a starii curente, sigura pentru thread-uri / JSON."""
        with self.lock:
            times = list(self._frame_times)
        fps = 0.0
        if len(times) > 1 and times[-1] > times[0]:
            fps = round((len(times) - 1) / (times[-1] - times[0]), 1)
        with self.state_lock:
            state = dict(self.state)
            state["scores"] = dict(self.state["scores"])
            state["hits"] = dict(self.hits)
        state["fps"] = fps
        state["updated_at"] = time.time()
        state["running"] = self.running
        return state

    def _update_state(self, notify: bool = True, **changes) -> None:
        with self.state_lock:
            self.state.update(changes)
            self.state["updated_at"] = time.time()
        if notify:
            self.on_state(self.snapshot())

    # ------------------------------------------------------------- cadre/jpeg
    def latest_frame_copy(self):
        with self.lock:
            return None if self._latest_frame is None else self._latest_frame.copy()

    def encode_jpeg(self, quality: int | None = None) -> tuple[bytes | None, int]:
        """Ultimul cadru ca JPEG (cache-uit) + numarul lui de secventa."""
        quality = config.JPEG_QUALITY if quality is None else quality
        with self.lock:
            frame, seq, cached = self._latest_frame, self._frame_seq, self._jpeg_cache
        if cached is not None and cached[0] == seq:
            return cached[1], seq
        if frame is None:
            return None, seq
        ok, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
        if not ok:
            return None, seq
        data = buf.tobytes()
        with self.lock:
            self._jpeg_cache = (seq, data)
        return data, seq

    def _push_frame(self, frame: np.ndarray) -> None:
        if frame.shape[1] != config.DISPLAY_SIZE[0] or frame.shape[0] != config.DISPLAY_SIZE[1]:
            frame = cv2.resize(frame, config.DISPLAY_SIZE)
        with self.lock:
            now = time.time()
            self.buffer.append((now, frame))
            self._latest_frame = frame
            self._frame_seq += 1
            self._frame_times.append(now)

    # --------------------------------------------------------------- captura
    def _is_synthetic(self) -> bool:
        return self.source.lower() in ("", "synthetic", "mock", "none")

    def _open_capture(self):
        """Deschide sursa video; None daca nu se poate (reincearca dupa o pauza)."""
        if not self._running.is_set():
            return None
        if self._is_synthetic():
            return None
        if self._camera_state() != "connecting":
            self._update_state(camera="connecting", error=None)
        try:
            cap = cv2.VideoCapture(self.source)
            opened = cap.isOpened()
        except cv2.error as exc:
            cap, opened = None, False
        if not opened:
            if cap is not None:
                cap.release()
            self._update_state(camera="disconnected",
                               error=f"Nu pot deschide sursa video ({self.source})")
            self._stop.wait(config.RECONNECT_DELAY)
            return None
        self._update_state(camera="connected", error=None)
        return cap

    def _camera_state(self) -> str:
        with self.state_lock:
            return str(self.state.get("camera"))

    def _source_fps(self, cap) -> float | None:
        """Fps-ul sursei, doar pentru fisiere locale (ca sa redam in timp real)."""
        if "://" in self.source or not os.path.exists(self.source):
            return None
        try:
            fps = float(cap.get(cv2.CAP_PROP_FPS))
        except (cv2.error, TypeError):
            return None
        return fps if 1.0 <= fps <= 120.0 else config.FILE_FPS_DEFAULT

    def _capture_loop(self) -> None:
        if self._is_synthetic():
            self._synthetic_loop()
            return
        cap, source_fps, next_at = None, None, None
        try:
            while self._running.is_set():
                if cap is None:
                    cap = self._open_capture()
                    if cap is None:
                        continue
                    source_fps = self._source_fps(cap)
                    next_at = None
                try:
                    ok, frame = cap.read()
                except cv2.error:
                    ok, frame = False, None
                if not ok or frame is None:
                    cap.release()
                    cap = None
                    self._update_state(camera="disconnected",
                                       error="Semnal video pierdut - reincerc...")
                    self._stop.wait(1.0)
                    continue
                if source_fps:      # fisiere: redam la fps-ul original
                    now = time.time()
                    next_at = (next_at if next_at else now) + 1.0 / source_fps
                    if next_at > now:
                        self._stop.wait(min(next_at - now, 1.0))
                    else:
                        next_at = now
                self._push_frame(frame)
        finally:
            if cap is not None:
                cap.release()

    # -------------------------------------------------------- sursa sintetica
    def _synthetic_loop(self) -> None:
        """Cadre generate local, ca demo-ul sa mearga si fara camera."""
        interval = 1.0 / config.SYNTHETIC_FPS
        theta = 0.0
        self._update_state(camera="connected", error=None)
        while self._running.is_set():
            started = time.time()
            self._push_frame(self._synthetic_frame(theta))
            theta += 0.09
            self._stop.wait(max(0.0, interval - (time.time() - started)))

    def _synthetic_frame(self, theta: float) -> np.ndarray:
        width, height = config.DISPLAY_SIZE
        frame = np.zeros((height, width, 3), np.uint8)
        ramp = np.linspace(18, 64, width, dtype=np.uint8)
        frame[:, :, 0] = ramp
        frame[:, :, 1] = ramp // 2
        frame[:, :, 2] = ramp // 3
        cx = int(width / 2 + (width / 3.2) * np.sin(theta))
        cy = int(height / 2 + (height / 4.0) * np.cos(theta * 0.7))
        cv2.circle(frame, (cx, cy), 44, (40, 180, 240), -1)
        cv2.circle(frame, (cx, cy), 44, (255, 255, 255), 2)
        cv2.putText(frame, "FLUX SINTETIC (demo)", (16, height - 18),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2, cv2.LINE_AA)
        cv2.putText(frame, time.strftime("%H:%M:%S"), (width - 118, 34),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.7, (200, 230, 255), 2, cv2.LINE_AA)
        return frame

    # -------------------------------------------------------------- inferenta
    def _infer_loop(self) -> None:
        while not self._stop.wait(config.PREDICT_INTERVAL):
            now = time.time()
            with self.lock:
                window = [(t, f) for t, f in self.buffer
                          if t > now - config.WINDOW_SECONDS]
            if len(window) < config.N_FRAMES:
                continue
            try:
                scores = self._predict(self._build_request(window))
            except Exception as exc:      # server cazut / token lipsa / JSON invalid
                self._update_state(server="error",
                                   error=f"{type(exc).__name__}: {exc}")
                continue
            self._update_state(notify=False,
                               server="mock" if self.mock else "connected", error=None)
            self._evaluate(scores, window)

    @staticmethod
    def _build_request(window: list) -> list:
        """N_FRAMES cadre de 224x224, exact ca in clientul original."""
        step = np.linspace(0, len(window) - 1, config.N_FRAMES).astype(int)
        files = []
        for index in step:
            small = cv2.resize(window[index][1], (224, 224))
            ok, buf = cv2.imencode(".jpg", small)
            if ok:
                files.append(("frames", ("f.jpg", buf.tobytes())))
        return files

    def _predict(self, files: list) -> dict:
        if self.mock:
            time.sleep(config.MOCK_LATENCY)
            return mock_scores(time.time() - self._mock_t0)
        if not config.API_TOKEN:
            raise RuntimeError("API_TOKEN nu este setat")
        response = requests.post(self.predict_url, files=files,
                                 headers={"x-token": config.API_TOKEN},
                                 timeout=config.REQUEST_TIMEOUT)
        response.raise_for_status()
        payload = response.json()
        if not isinstance(payload, dict):
            raise ValueError("Raspuns neasteptat de la /predict")
        return {str(k): float(v) for k, v in payload.items()}

    # --------------------------------------------------------------- detectie
    def _evaluate(self, scores: dict, window: list) -> None:
        """Numara ferestrele consecutive peste prag si declanseaza cel mult o alerta."""
        now = time.time()
        hits = dict(self.hits)
        alert_cls = None
        for cls in config.ALERT_CLASSES:
            threshold = config.THRESHOLDS.get(cls, config.THRESHOLD_DEFAULT)
            hits[cls] = hits[cls] + 1 if scores.get(cls, 0.0) > threshold else 0
            if (alert_cls is None and hits[cls] >= config.CONSECUTIVE
                    and now - self._last_alert_at >= config.COOLDOWN_SECONDS):
                alert_cls = cls
        with self.state_lock:
            self.hits = hits
            self.state["scores"] = dict(scores)
            self.state["hits"] = dict(hits)
            self.state["predictions"] = int(self.state.get("predictions", 0)) + 1
            if alert_cls is not None:
                self._last_alert_at = now
                self.state["last_alert_at"] = now
            self.state["updated_at"] = now
        if alert_cls is not None:
            # `window` e o lista detasata de buffer, iar cadrele nu sunt modificate
            # niciodata => exact cele 3 s de la momentul alertei sunt inghetate.
            self._save_queue.put({
                "label": alert_cls,
                "score": scores.get(alert_cls, 0.0),
                "scores": dict(scores),
                "frames": list(window),
            })
        self.on_state(self.snapshot())

    # ----------------------------------------------------------------- salvare
    def _saver_loop(self) -> None:
        while self._running.is_set() or not self._save_queue.empty():
            try:
                item = self._save_queue.get(timeout=0.5)
            except queue.Empty:
                continue
            try:
                meta = save_incident(item["label"], item["score"], item["scores"],
                                     item["frames"], config.THRESHOLDS,
                                     self.source, "mock" if self.mock else "live")
            except Exception as exc:
                print(f"[pipeline] Salvare incident esuata: {exc}", flush=True)
                continue
            try:
                self.on_alert(meta)
            except Exception as exc:
                print(f"[pipeline] Callback alerta esuat: {exc}", flush=True)

