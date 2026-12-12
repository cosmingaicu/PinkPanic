"""Backend local pentru demo-ul web: pagina + stream video + scoruri si alerte.

Ruleaza pe laptop, legat doar pe 127.0.0.1:

    cd ~/PinkPanic/gaicu
    source .venv/bin/activate
    python demo_app.py --source http://IP_TELEFON:8080/video        # camera + cluster
    python demo_app.py --mock                                       # fara cluster
    python demo_app.py --source clip.mp4 --mock                     # fisier video

Apoi deschide http://127.0.0.1:8081 (portul 8000 este al tunelului catre /predict).

Nu se schimba nimic in server.py sau in formatul cererii catre /predict; logica de
captura / inferenta / alertare vine din pipeline.py, aceeasi folosita de client.py.
"""
from __future__ import annotations

import argparse
import asyncio
import contextlib
import os
import sys
import threading
from collections import deque

import uvicorn
from fastapi import FastAPI, HTTPException, WebSocket
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel

import config
import pipeline as pl


class VerdictIn(BaseModel):
    verdict: str          # "confirmed" sau "false_alarm"


# ============================================================================
# Difuzare catre clientii WebSocket (thread-safe)
# ============================================================================
class Broadcaster:
    """Coada per client; publish() poate fi apelat si din firele pipeline-ului."""

    def __init__(self) -> None:
        self._clients: set[asyncio.Queue] = set()
        self._loop: asyncio.AbstractEventLoop | None = None
        self._lock = threading.Lock()

    def bind(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop

    def register(self) -> asyncio.Queue:
        client: asyncio.Queue = asyncio.Queue(maxsize=200)
        with self._lock:
            self._clients.add(client)
        return client

    def unregister(self, client: asyncio.Queue) -> None:
        with self._lock:
            self._clients.discard(client)

    def publish(self, message: dict) -> None:
        loop = self._loop
        if loop is None or loop.is_closed():
            return
        loop.call_soon_threadsafe(self._fanout, message)

    def _fanout(self, message: dict) -> None:
        with self._lock:
            clients = list(self._clients)
        for client in clients:
            try:
                client.put_nowait(message)
            except asyncio.QueueFull:
                # client lent: aruncam cel mai vechi mesaj si punem alertele oricum
                with contextlib.suppress(asyncio.QueueEmpty):
                    client.get_nowait()
                with contextlib.suppress(asyncio.QueueFull):
                    client.put_nowait(message)



# ============================================================================
# Aplicatia
# ============================================================================
def create_app(args) -> FastAPI:
    broadcaster = Broadcaster()
    pending_lock = threading.Lock()
    pending_order: deque[str] = deque()      # id-uri in ordinea aparitiei
    pending_meta: dict[str, dict] = {}

    def remember(meta: dict) -> None:
        """Adauga incidentul in coada celor fara verdict (nu se pierde nimic)."""
        with pending_lock:
            if meta["id"] in pending_meta:
                return
            pending_meta[meta["id"]] = meta
            pending_order.append(meta["id"])

    def forget(incident_id: str) -> None:
        with pending_lock:
            pending_meta.pop(incident_id, None)
            with contextlib.suppress(ValueError):
                pending_order.remove(incident_id)

    def pending_list() -> list[dict]:
        with pending_lock:
            return [pending_meta[i] for i in pending_order if i in pending_meta]

    def on_state(state: dict) -> None:
        broadcaster.publish({"type": "state", "state": state})

    def on_alert(meta: dict) -> None:
        remember(meta)
        broadcaster.publish({"type": "alert", "incident": meta})

    # incidente fara verdict ramase de la o rulare anterioara (opt-out cu --ignore-existing);
    # cele mai vechi primele, in aceeasi ordine ca alertele live
    if not args.ignore_existing:
        for meta in reversed(pl.load_incidents()):
            if not meta.get("verdict"):
                remember(meta)

    pipe = pl.Pipeline(args.source, mock=args.mock,
                       on_state=on_state, on_alert=on_alert)

    async def heartbeat() -> None:
        while True:
            await asyncio.sleep(1.0)
            broadcaster.publish({"type": "state", "state": pipe.snapshot()})

    @contextlib.asynccontextmanager
    async def lifespan(_app: FastAPI):
        broadcaster.bind(asyncio.get_running_loop())
        pipe.start()
        task = asyncio.create_task(heartbeat())
        try:
            yield
        finally:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await task
            pipe.stop()

    app = FastAPI(title="Demo detectare incidente", lifespan=lifespan)

    # ----------------------------------------------------------------- pagina
    @app.get("/")
    def index() -> FileResponse:
        return FileResponse(os.path.join(config.WEB_DIR, "index.html"))

    # ------------------------------------------------------------ stream MJPEG
    async def mjpeg_frames():
        last_seq = -1
        while True:
            data, seq = pipe.encode_jpeg()
            if data is None:
                await asyncio.sleep(0.2)
                continue
            if seq == last_seq:            # niciun cadru nou
                await asyncio.sleep(1.0 / 60.0)
                continue
            last_seq = seq
            yield (b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
                   + str(len(data)).encode() + b"\r\n\r\n" + data + b"\r\n")
            await asyncio.sleep(1.0 / max(config.STREAM_FPS, 1.0))

    @app.get("/video")
    async def video() -> StreamingResponse:
        return StreamingResponse(
            mjpeg_frames(),
            media_type="multipart/x-mixed-replace; boundary=frame",
            headers={"Cache-Control": "no-store, no-cache, must-revalidate"},
        )

    # ---------------------------------------------------------------- WebSocket
    @app.websocket("/ws")
    async def websocket_endpoint(ws: WebSocket) -> None:
        await ws.accept()
        client = broadcaster.register()
        try:
            await ws.send_json({
                "type": "hello",
                "state": pipe.snapshot(),
                "config": {
                    "classes": config.CLASS_ORDER,
                    "thresholds": dict(config.THRESHOLDS),
                    "threshold_default": config.THRESHOLD_DEFAULT,
                    "alert_classes": list(config.ALERT_CLASSES),
                    "consecutive": config.CONSECUTIVE,
                    "cooldown": config.COOLDOWN_SECONDS,
                    "window_seconds": config.WINDOW_SECONDS,
                    "mode": "mock" if args.mock else "live",
                    "source": args.source,
                    "predict_url": None if args.mock else config.PREDICT_URL,
                },
                "pending": pending_list(),
            })
            while True:
                message = await client.get()
                await ws.send_json(message)
        except Exception:            # WebSocketDisconnect, client disparut etc.
            pass
        finally:
            broadcaster.unregister(client)

    # ------------------------------------------------------------------- REST
    @app.get("/api/info")
    def api_info() -> dict:
        return {
            "config": {
                "classes": config.CLASS_ORDER,
                "thresholds": dict(config.THRESHOLDS),
                "threshold_default": config.THRESHOLD_DEFAULT,
                "alert_classes": list(config.ALERT_CLASSES),
                "consecutive": config.CONSECUTIVE,
                "cooldown": config.COOLDOWN_SECONDS,
                "window_seconds": config.WINDOW_SECONDS,
                "mode": "mock" if args.mock else "live",
                "source": args.source,
                "predict_url": None if args.mock else config.PREDICT_URL,
            },
            "state": pipe.snapshot(),
            "pending": pending_list(),
        }

    @app.get("/api/incidents")
    def api_incidents() -> dict:
        return {"pending": pending_list()}

    @app.get("/api/incidents/{incident_id}")
    def api_incident(incident_id: str) -> dict:
        try:
            return pl.load_meta(incident_id)
        except ValueError as exc:
            raise HTTPException(400, str(exc))
        except (OSError, FileNotFoundError):
            raise HTTPException(404, "Incident inexistent")

    @app.get("/api/incidents/{incident_id}/snapshot.jpg")
    def api_snapshot(incident_id: str) -> FileResponse:
        try:
            path = pl.incident_snapshot_path(incident_id)
        except ValueError as exc:
            raise HTTPException(400, str(exc))
        if not os.path.isfile(path):
            raise HTTPException(404, "Instantaneu inexistent")
        return FileResponse(path, media_type="image/jpeg",
                            headers={"Cache-Control": "public, max-age=3600"})

    @app.get("/api/incidents/{incident_id}/frames/{index}.jpg")
    def api_frame(incident_id: str, index: int) -> FileResponse:
        try:
            path = pl.incident_frame_path(incident_id, index)
        except ValueError as exc:
            raise HTTPException(400, str(exc))
        if not os.path.isfile(path):
            raise HTTPException(404, "Cadru inexistent")
        return FileResponse(path, media_type="image/jpeg",
                            headers={"Cache-Control": "public, max-age=3600"})

    @app.post("/api/incidents/{incident_id}/verdict")
    def api_verdict(incident_id: str, body: VerdictIn) -> dict:
        try:
            meta = pl.update_verdict(incident_id, body.verdict)
        except ValueError as exc:
            raise HTTPException(400, str(exc))
        except (OSError, FileNotFoundError):
            raise HTTPException(404, "Incident inexistent")
        forget(incident_id)
        broadcaster.publish({"type": "verdict", "incident": meta})
        return meta

    @app.get("/healthz")
    def healthz() -> dict:
        return {"ok": True, "running": pipe.running}

    return app


# ============================================================================
# Pornire
# ============================================================================
def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Demo web: video live, scoruri pe clase si alerte de incidente.")
    parser.add_argument(
        "--source", default=os.environ.get("SOURCE", "synthetic"),
        help="sursa video: URL MJPEG (http://IP_TELEFON:8080/video), fisier video "
             "sau 'synthetic' pentru cadre generate local")
    parser.add_argument("--mock", action="store_true",
                        help="predictii simulate, fara cluster (/predict nu e apelat)")
    parser.add_argument("--ignore-existing", action="store_true",
                        help="nu reincarca incidentele fara verdict de la rulari anterioare")
    parser.add_argument("--host", default=config.DEMO_HOST,
                        help=f"adresa de ascultare (implicit {config.DEMO_HOST})")
    parser.add_argument("--port", type=int, default=config.DEMO_PORT,
                        help=f"portul paginii (implicit {config.DEMO_PORT})")
    return parser.parse_args(argv)


def main(argv=None) -> None:
    args = parse_args(argv)
    if not args.mock and not config.API_TOKEN:
        sys.exit("Seteaza API_TOKEN (export API_TOKEN=...) sau ruleaza cu --mock.")
    app = create_app(args)
    print(f"Deschide http://{args.host}:{args.port}  "
          f"(mod: {'mock' if args.mock else 'live'}, sursa: {args.source})", flush=True)
    uvicorn.run(app, host=args.host, port=args.port, log_level="info")


if __name__ == "__main__":
    main()

