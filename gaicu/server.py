"""Server de inferenta – improved X-CLIP multi-text, FP16, smoothing, robustness."""
import os, time, threading
from typing import List, Optional
import cv2, numpy as np, torch
from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from transformers import (AutoModel, AutoProcessor,
                          VideoMAEForVideoClassification, VideoMAEImageProcessor)

TOKEN = os.environ["API_TOKEN"]
MODEL_DIR = os.environ.get("MODEL_DIR")
DARK_ENHANCE = os.environ.get("DARK_ENHANCE", "1") == "1"
SMOOTH_ALPHA = float(os.environ.get("SMOOTH_ALPHA", "0.5"))
MAX_CONC = int(os.environ.get("MAX_CONCURENT", "4"))

device = "cuda" if torch.cuda.is_available() else "cpu"

# ============================================================================
# X-CLIP: multiple text prompts per class + hard negatives (not returned)
# ============================================================================
_TEXT_GROUPS: dict[str, list[str]] = {
    "fight": [
        "people fighting aggressively",
        "a physical altercation between people",
        "people punching and kicking each other",
        "two people engaged in a violent fight",
        "a brawl breaking out in a crowd",
    ],
    "mosh": [
        
        "people moshing at a concert",
        "a dense mosh pit at a rock concert",
        "people pushing and shoving in a concert pit",
        "intense dancing in a crowded concert area",
        "headslinging at a heavy metal show",
    ],
    "dance": [
        "people dancing rhythmically on a dance floor",
        "a group of people doing choreographed dance moves",
        "people enjoying a disco or club scene",
        "crowd dancing in a synchronized way",
        "people line dancing at an event",
    ],
    "normal": [
        "a calm crowd at an event",
        "people standing and watching quietly",
        "a relaxed audience at a gathering",
        "bystanders observing something calmly",
        "a peaceful crowd scene",
    ],
}
_HARD_NEGATIVES: list[str] = [
    "people jumping up and down",
    "people hugging each other tightly",
    "people cheering and clapping enthusiastically",
    "people running in different directions",
    "people waving their hands in the air",
    "people doing yoga poses",
    "kids playing tag or chase",
]
TEXT_GROUPS = dict(_TEXT_GROUPS)
ALL_PROMPTS = sum((v for v in TEXT_GROUPS.values()), []) + _HARD_NEGATIVES


def _class_scores_from_logits(logits: torch.Tensor) -> dict[str, float]:
    """Sum probs within each class; hard negatives are not returned."""
    probs = logits.softmax(0)
    idx = 0
    result: dict[str, float] = {}
    for cls_name, prompts in TEXT_GROUPS.items():
        total = probs[idx : idx + len(prompts)].sum().item()
        result[cls_name] = total
        idx += len(prompts)
    # no renormalizing: probability taken by hard negatives stays out of the 4 classes
    return {k: round(v, 7) for k, v in result.items()}


# ============================================================================
# Preprocessing helpers
# ============================================================================
def _clahe_enhance(frame: np.ndarray) -> np.ndarray:
    """Apply CLAHE on L channel (LAB color space)."""
    lab = cv2.cvtColor(frame, cv2.COLOR_RGB2LAB)
    clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
    lab[:, :, 0] = clahe.apply(lab[:, :, 0])
    return np.clip(cv2.cvtColor(lab, cv2.COLOR_LAB2RGB), 0, 255).astype(np.uint8)


def _preprocess(frames: list[np.ndarray], n_frames: int, model_type: str):
    """Sample frames, optionally enhance dark ones, ensure 224x224."""
    if not frames:
        raise ValueError("No valid frames provided")
    # Sample exactly n_frames from available frames (matches client's spacing)
    indices = np.linspace(0, len(frames) - 1, n_frames).astype(int)
    sampled = [frames[i] for i in indices]
    # Dark-enhance when overall batch luminance is low (X-CLIP only)
    if DARK_ENHANCE and model_type == "xclip":
        avg_gray = np.mean([cv2.cvtColor(f, cv2.COLOR_RGB2GRAY).mean() for f in sampled])
        if avg_gray < 60:
            sampled = [_clahe_enhance(f) for f in sampled]
    # Ensure 224x224 (processor crops anyway but avoids its internal resize cost)
    processed = []
    for f in sampled:
        if (f.shape[0], f.shape[1]) != (224, 224):
            f = cv2.resize(f, (224, 224))
        processed.append(f)
    return processed


# ============================================================================
# Model loading + warmup
# ============================================================================
if MODEL_DIR:
    proc = VideoMAEImageProcessor.from_pretrained(MODEL_DIR)
    model = VideoMAEForVideoClassification.from_pretrained(MODEL_DIR)
    ml_type = "videomae"
else:
    name = "microsoft/xclip-base-patch32"
    proc, model = AutoProcessor.from_pretrained(name), AutoModel.from_pretrained(name)
    ml_type = "xclip"

model.to(device).eval()
fp16 = device == "cuda"
torch.backends.cudnn.benchmark = True

n_target = 16 if MODEL_DIR else 8
semaphore = threading.Semaphore(MAX_CONC)

# Warmup: dummy forward pass so cuDNN autotune happens before real requests
try:
    with torch.no_grad():
        if ml_type == "videomae":
            d = proc(
                [np.zeros((224, 224, 3), dtype=np.uint8) for _ in range(16)],
                return_tensors="pt",
            ).to(device)
            model(**d)
        else:
            d = proc(
                text=ALL_PROMPTS,
                videos=[[np.zeros((224, 224, 3), dtype=np.uint8)] * 8],
                return_tensors="pt",
                padding=True,
            ).to(device)
            model(**d)
except Exception:
    pass  # warmup best-effort

app = FastAPI()


# ============================================================================
# POST /predict  (request/response format unchanged)
# ============================================================================
@app.post("/predict")
def predict(
    frames: List[UploadFile] = File(...),
    x_token: str = Header(""),
    x_camera_id: Optional[str] = Header(None),
):
    # --- auth ---
    if x_token != TOKEN:
        raise HTTPException(401, detail="Invalid token")

    camera_id = (x_camera_id or "default").strip() or "default"
    model_type = "videomae" if MODEL_DIR else "xclip"
    nt = 16 if MODEL_DIR else 8

    # --- decode JPEGs robustly ---
    raw_imgs: list[np.ndarray] = []
    for idx, fobj in enumerate(frames):
        data = fobj.file.read()
        arr = np.frombuffer(data, np.uint8)
        decoded = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if decoded is None:
            raise HTTPException(400, detail=f"Corrupt frame #{idx}: cannot decode JPEG")
        img = cv2.cvtColor(decoded, cv2.COLOR_BGR2RGB)
        raw_imgs.append(img)
        fobj.file.seek(0)

    if not raw_imgs:
        raise HTTPException(400, detail="Empty frame list")

    # --- preprocess ---
    try:
        processed = _preprocess(raw_imgs, nt, model_type)
    except ValueError as exc:
        raise HTTPException(400, detail=str(exc))

    # --- inference (concurrency-limited) ---
    semaphore.acquire()
    try:
        with torch.inference_mode():
            if fp16:
                with torch.autocast(device, enabled=True, dtype=torch.float16):
                    scores_dict = _forward(processed, model_type)
            else:
                scores_dict = _forward(processed, model_type)
    finally:
        semaphore.release()

    # --- temporal EMA smoothing per camera id ---
    score_key = f"ema_{camera_id}"
    ema = _ema_buffers.setdefault(score_key, {k: None for k in sorted(scores_dict)})
    smoothed = {}
    for k in sorted(scores_dict.keys()):
        v = scores_dict[k]
        if ema[k] is None:
            ema[k] = v
        else:
            ema[k] = SMOOTH_ALPHA * v + (1 - SMOOTH_ALPHA) * ema[k]
        smoothed[k] = round(float(ema[k]), 7)
    _ema_buffers[score_key] = ema
    _camera_ts[score_key] = time.time()
    _prune_stale()
    return smoothed


def _forward(processed: list[np.ndarray], model_type: str) -> dict[str, float]:
    """Run one forward pass, return {label: score}.  Expects inference_mode active."""
    if model_type == "videomae":
        inp = proc(processed, return_tensors="pt").to(device)
        logits = model(**inp).logits
        labels = [model.config.id2label[i].lower()
                  for i in range(len(logits.softmax(1)[0]))]
        return {l: float(p) for l, p in zip(labels, logits.softmax(1)[0])}
    else:
        inp = proc(text=ALL_PROMPTS, videos=[processed],
                   return_tensors="pt", padding=True).to(device)
        raw = model(**inp).logits_per_video[0].float()
        return _class_scores_from_logits(raw)


# ============================================================================
# Temporal EMA buffers
# ============================================================================
_ema_buffers: dict[str, dict[str, float]] = {}
_camera_ts: dict[str, float] = {}


def _prune_stale():
    """Remove camera EMA state idle for ~6 s to avoid unbounded growth."""
    cutoff = time.time() - 6
    stale = [k for k, t in _camera_ts.items() if t < cutoff]
    for k in stale:
        _ema_buffers.pop(k, None)
        _camera_ts.pop(k, None)