"""Demo camere PINK PANIC, cu alerta la comanda (fara cluster).

Ruleaza aceeasi pagina ca demo_app.py (http://127.0.0.1:8081), dar:
  * camera arata o multime calma (demo_clips/calm.mp4) in bucla;
  * alerta vine DOAR cand o ceri tu:
      - in terminal:  b + Enter = bataie,  m + Enter = mosh pit
      - sau in browser: http://127.0.0.1:8081/demo/bataie  /  /demo/mosh
  * dupa alerta camera revine singura la multimea calma.

    cd E:\\PinkPanic\\gaicu
    python camera_demo.py

Optional: AUTO_MIN=5 face singur o alerta la fiecare 5 minute (implicit oprit).
Nu modifica demo_app.py / pipeline.py; doar inlocuieste sursa video si
predictia mock la rulare.
"""
from __future__ import annotations

import os
import sys
import threading
import time

import cv2
import numpy as np

import config
import pipeline as pl
import demo_app

HERE = os.path.dirname(os.path.abspath(__file__))
CLIPS = {
    "calm": os.path.join(HERE, "demo_clips", "calm.mp4"),
    "fight": os.path.join(HERE, "demo_clips", "bataie.mp4"),
    "mosh": os.path.join(HERE, "demo_clips", "mosh.mp4"),
}
LEAD_SECONDS = 3.5     # cat ruleaza clipul inainte sa urce scorul (fereastra = 3 s)
HIGH_SECONDS = 9.0     # cat timp scorul sta peste prag (=> exact o alerta)
SHOW_SECONDS = 16.0    # cat se vede clipul de incident inainte de revenire
_rng = np.random.RandomState(7)


class Director:
    def __init__(self) -> None:
        self.lock = threading.Lock()
        self.kind = "calm"
        self.since = time.time()

    def trigger(self, kind: str) -> None:
        with self.lock:
            self.kind, self.since = kind, time.time()
        name = "BATAIE" if kind == "fight" else "MOSH PIT"
        print(f"\n>>> {name}: alerta vine in ~{LEAD_SECONDS + 3:.0f} s", flush=True)

    def current(self) -> tuple[str, float]:
        with self.lock:
            if self.kind != "calm" and time.time() - self.since > SHOW_SECONDS:
                self.kind, self.since = "calm", time.time()
            return self.kind, time.time() - self.since


director = Director()


def demo_scores(_now: float | None = None) -> dict[str, float]:
    kind, age = director.current()
    base = {"normal": 0.84, "dance": 0.10, "fight": 0.03, "mosh": 0.03}
    if kind != "calm" and LEAD_SECONDS <= age < LEAD_SECONDS + HIGH_SECONDS:
        base = {"normal": 0.04, "dance": 0.06, "fight": 0.03, "mosh": 0.03}
        base[kind] = 0.86
    noisy = {k: max(0.0, v + float(_rng.normal(0.0, 0.008))) for k, v in base.items()}
    total = sum(noisy.values()) or 1.0
    return {k: round(v / total, 6) for k, v in noisy.items()}


class DemoPipeline(pl.Pipeline):
    """Citeste clipul corespunzator starii regizorului, in timp real."""

    def _capture_loop(self) -> None:
        cap, playing, fps, next_at = None, None, 25.0, None
        self._update_state(camera="connected", error=None)
        try:
            while self._running.is_set():
                kind, _ = director.current()
                if cap is None or kind != playing:
                    if cap is not None:
                        cap.release()
                    cap = cv2.VideoCapture(CLIPS[kind])
                    if not cap.isOpened():
                        self._update_state(camera="disconnected",
                                           error=f"Lipseste {CLIPS[kind]}")
                        cap = None
                        self._stop.wait(1.0)
                        continue
                    playing = kind
                    f = float(cap.get(cv2.CAP_PROP_FPS) or 0)
                    fps = f if 1.0 <= f <= 120.0 else 25.0
                    next_at = None
                ok, frame = cap.read()
                if not ok or frame is None:        # capat de clip -> bucla
                    cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                    continue
                now = time.time()
                next_at = (next_at or now) + 1.0 / fps
                if next_at > now:
                    self._stop.wait(min(next_at - now, 1.0))
                else:
                    next_at = now
                self._push_frame(frame)
        finally:
            if cap is not None:
                cap.release()


def keyboard_loop() -> None:
    print("\nComenzi:  b + Enter = BATAIE   |   m + Enter = MOSH PIT\n", flush=True)
    for line in sys.stdin:
        key = line.strip().lower()
        if key.startswith("b") or key.startswith("f"):
            director.trigger("fight")
        elif key.startswith("m"):
            director.trigger("mosh")


def auto_loop(minutes: float) -> None:
    kinds = ["fight", "mosh"]
    i = 0
    while True:
        time.sleep(minutes * 60)
        director.trigger(kinds[i % 2])
        i += 1


def main() -> None:
    missing = [p for p in CLIPS.values() if not os.path.exists(p)]
    if missing:
        sys.exit("Lipsesc clipurile: " + ", ".join(missing))
    pl.mock_scores = demo_scores
    pl.Pipeline = DemoPipeline
    args = demo_app.parse_args(["--mock", "--source", CLIPS["calm"], "--ignore-existing"])
    app = demo_app.create_app(args)

    @app.get("/demo/bataie")
    def demo_bataie() -> dict:
        director.trigger("fight")
        return {"ok": True, "alerta": "bataie", "in_secunde": LEAD_SECONDS + 3}

    @app.get("/demo/mosh")
    def demo_mosh() -> dict:
        director.trigger("mosh")
        return {"ok": True, "alerta": "mosh", "in_secunde": LEAD_SECONDS + 3}

    threading.Thread(target=keyboard_loop, daemon=True).start()
    auto = float(os.environ.get("AUTO_MIN", "0") or 0)
    if auto > 0:
        threading.Thread(target=auto_loop, args=(auto,), daemon=True).start()
        print(f"Alerta automata la fiecare {auto:g} minute.", flush=True)
    print(f"Deschide http://{args.host}:{args.port}  (camera demo, alerta la comanda)",
          flush=True)
    import uvicorn
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
