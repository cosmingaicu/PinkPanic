"""CONFIGURARE UNICA pentru demo-ul de detectare a incidentelor.

Modifica doar acest fisier ca sa schimbi pragurile, cooldown-ul sau caile.
Toate valorile pot fi suprascrise din mediu (vezi os.environ.get mai jos),
de exemplu:  THRESHOLD_FIGHT=0.55 COOLDOWN=10 python demo_app.py --mock
"""
import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))


def _env_float(name: str, default: float) -> float:
    try:
        return float(os.environ[name])
    except (KeyError, ValueError):
        return default


def _env_int(name: str, default: int) -> int:
    try:
        return int(os.environ[name])
    except (KeyError, ValueError):
        return default


# ============================================================================
# Clase si praguri
# ============================================================================
# Ordinea de mai jos este si ordinea afisata in interfata web.
CLASS_ORDER = ["fight", "mosh", "dance", "normal"]

# Prag pe clasa. Doar clasele din ALERT_CLASSES pot declansa o alerta.
THRESHOLDS = {
    "fight": _env_float("THRESHOLD_FIGHT", 0.45),
    "mosh": _env_float("THRESHOLD_MOSH", 0.45),
    "dance": _env_float("THRESHOLD_DANCE", 0.90),
    "normal": _env_float("THRESHOLD_NORMAL", 0.90),
}
# Prag folosit pentru clasele care nu apar in THRESHOLDS (ex. model VideoMAE
# antrenat cu alte etichete). Astfel de clase nu declanseaza niciodata alerte.
THRESHOLD_DEFAULT = _env_float("THRESHOLD_DEFAULT", 0.45)

# Clasele pentru care se declanseaza alerte (si pentru care se numara "hits").
ALERT_CLASSES = ("fight", "mosh")

# ============================================================================
# Detectie
# ============================================================================
CONSECUTIVE = _env_int("CONSECUTIVE", 3)          # ferestre consecutive peste prag
COOLDOWN_SECONDS = _env_float("COOLDOWN", 20.0)   # pauza globala dupa o alerta
WINDOW_SECONDS = _env_float("WINDOW_SECONDS", 3.0)  # cate secunde intra in predictie
N_FRAMES = _env_int("N_FRAMES", 16)               # cate cadre se trimit la /predict
PREDICT_INTERVAL = _env_float("PREDICT_INTERVAL", 1.0)  # secunde intre inferente

# ============================================================================
# Captura video
# ============================================================================
DISPLAY_SIZE = (640, 360)      # rezolutia folosita in buffer / stream / clip
BUFFER_MAXLEN = 400            # ~13 s la 30 fps; buffer-ul de cadre
SYNTHETIC_FPS = 15.0           # fps pentru sursa sintetica (fara camera)
FILE_FPS_DEFAULT = 25.0        # fallback daca fisierul video nu raporteaza fps
RECONNECT_DELAY = 2.0          # secunde intre reincercarile de deschidere a sursei

# ============================================================================
# Serverul de inferenta (cluster, prin tunel SSH) - format neschimbat
# ============================================================================
PREDICT_URL = os.environ.get("PREDICT_URL", "http://localhost:8000/predict")
API_TOKEN = os.environ.get("API_TOKEN")      # header x-token
REQUEST_TIMEOUT = _env_float("REQUEST_TIMEOUT", 10.0)

# ============================================================================
# Incidente salvate pe disc
# ============================================================================
# Cale relativa -> relativa la directorul acestui fisier (gaicu/).
ALERTS_DIR = os.environ.get("ALERTS_DIR") or os.path.join(BASE_DIR, "alerts")
META_NAME = "meta.json"
SNAPSHOT_NAME = "snapshot.jpg"
FRAMES_DIRNAME = "frames"
FRAME_NAME = "frame_{:03d}.jpg"
CLIP_MIN_FPS = 5.0             # limitele fps-ului folosit de reluarea in browser
CLIP_MAX_FPS = 20.0

# ============================================================================
# Aplicatia web locala (pagina + WebSocket). NU folosim 8000: acolo e tunelul
# catre /predict de pe cluster.
# ============================================================================
WEB_DIR = os.path.join(BASE_DIR, "web")
DEMO_HOST = os.environ.get("DEMO_HOST", "127.0.0.1")
DEMO_PORT = _env_int("DEMO_PORT", 8081)
STREAM_FPS = _env_float("STREAM_FPS", 20.0)   # limita fps pentru stream-ul MJPEG
JPEG_QUALITY = _env_int("JPEG_QUALITY", 80)

# ============================================================================
# Modul mock (predictii simulate, fara cluster)
# ============================================================================
# Durata unui ciclu complet de scenariu simulat (secunde).
MOCK_CYCLE_SECONDS = _env_float("MOCK_CYCLE", 60.0)
MOCK_LATENCY = _env_float("MOCK_LATENCY", 0.15)   # latenta simulata la "inferenta"

for _cls in ALERT_CLASSES:  # o clasa de alerta trebuie sa aiba prag
    assert _cls in THRESHOLDS, f"Lipseste pragul pentru clasa de alerta {_cls!r}"
