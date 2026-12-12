"""Client local cu fereastra OpenCV (varianta fara interfata web).

    export API_TOKEN=...
    python client.py http://IP_TELEFON:8080/video        # exact ca inainte
    python client.py --source http://IP_TELEFON:8080/video
    python client.py --source clip.mp4 --mock            # fisier video, fara cluster
    python client.py --source synthetic --mock

Pentru interfata web (video in browser + modal de incidente) ruleaza demo_app.py.
Logica de captura / inferenta / alertare vine din pipeline.py, deci pragurile,
cooldown-ul si formatul salvat sunt identice cu cele din demo-ul web.
"""
from __future__ import annotations

import argparse
import os
import sys
import time

import cv2

import config
from pipeline import Pipeline


def parse_args(argv=None):
    parser = argparse.ArgumentParser(
        description="Detectare incidente in timp real, cu fereastra OpenCV.")
    parser.add_argument("source", nargs="?", default=None,
                        help="(compatibil) URL MJPEG sau fisier video")
    parser.add_argument("--source", dest="source_opt", default=None, metavar="SOURCE",
                        help="URL MJPEG (http://IP_TELEFON:8080/video), fisier video "
                             "sau 'synthetic' pentru cadre generate local")
    parser.add_argument("--mock", action="store_true",
                        help="predictii simulate, fara cluster (/predict nu e apelat)")
    parser.add_argument("--server", default=config.PREDICT_URL,
                        help=f"URL-ul endpoint-ului /predict (implicit {config.PREDICT_URL})")
    return parser.parse_args(argv)


def status_line(state: dict) -> str:
    parts = [
        "cam:" + ("ok" if state.get("camera") == "connected" else str(state.get("camera"))),
        "srv:" + str(state.get("server")),
    ]
    for cls in config.CLASS_ORDER:
        if cls in state.get("scores", {}):
            parts.append(f"{cls}:{state['scores'][cls]:.2f}")
    for cls in config.ALERT_CLASSES:
        hits = state.get("hits", {}).get(cls, 0)
        if hits:
            parts.append(f"{cls}x{hits}")
    return "  ".join(parts)


def display_available() -> bool:
    """Fereastra OpenCV are nevoie de un server grafic (X11 / Wayland)."""
    if not hasattr(cv2, "imshow") or not hasattr(cv2, "namedWindow"):
        return False
    if sys.platform.startswith("linux"):
        return bool(os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY"))
    return True


def main(argv=None) -> None:
    args = parse_args(argv)
    source = args.source_opt or args.source or os.environ.get("SOURCE") or "synthetic"
    if not args.mock and not config.API_TOKEN:
        sys.exit("Seteaza API_TOKEN (export API_TOKEN=...) sau ruleaza cu --mock.")

    def on_alert(meta: dict) -> None:
        print(f"!!! ALERTA {meta['label']} {meta['score']:.2f} "
              f"-> alerts/{meta['id']}/", flush=True)

    pipe = Pipeline(source, mock=args.mock, on_alert=on_alert,
                    predict_url=args.server)
    pipe.start()
    print(f"Pornit (mod: {'mock' if args.mock else 'live'}, sursa: {source}). "
          "Apasa 'q' in fereastra pentru iesire.", flush=True)

    window_ok = display_available()
    if not window_ok:
        print("Fara server grafic: rulez in mod consola (scorurile se afiseaza aici).",
              flush=True)
    last_print = 0.0
    try:
        while pipe.running:
            state = pipe.snapshot()
            line = status_line(state)
            if not window_ok:            # fara display (ex. SSH): doar log
                if time.time() - last_print >= 1.0:
                    print(line, flush=True)
                    last_print = time.time()
                time.sleep(0.1)
                continue
            frame = pipe.latest_frame_copy()
            if frame is None:
                time.sleep(0.05)
                continue
            cv2.putText(frame, line, (10, 30), cv2.FONT_HERSHEY_SIMPLEX, 0.6,
                        (0, 0, 255), 2, cv2.LINE_AA)
            try:
                cv2.imshow("camera - detectare incidente", frame)
                if cv2.waitKey(30) & 0xFF == ord("q"):
                    break
            except cv2.error:
                window_ok = False
                print("Fereastra OpenCV indisponibila; rulez fara afisare.", flush=True)
    except KeyboardInterrupt:
        pass
    finally:
        pipe.stop()
        if window_ok:
            try:
                cv2.destroyAllWindows()
            except cv2.error:
                pass
    print("Oprit.", flush=True)


if __name__ == "__main__":
    main()
