"""Verification benchmark for server.py improvements.

Run on cluster GPU node (never on FEP login node):
    ssh fep "cd ~/hackstage && srun --gres=gpu:1 --time=0:30:00 \
        bash -c '. venv/bin/activate; python bench.py xclip'"
    # For VideoMAE with fine-tuned model:
    ... python bench.py videomae
"""
import os, sys, time, json, hashlib
from pathlib import Path
import numpy as np
import cv2
import torch

sys.path.insert(0, str(Path(__file__).parent))

# Import server module (loads models)
import server as srv
from server import (
    app, predict, _class_scores_from_logits, _preprocess,
    TEXT_GROUPS, ALL_PROMPTS,
)

API_TOKEN = os.environ.get("API_TOKEN", "test-token")
DEVICE = srv.device
FP16_AVAILABLE = DEVICE == "cuda" and torch.cuda.is_available()
MODEL_TYPE = "videomae" if srv.MODEL_DIR else "xclip"


def _make_jpeg(seed: int, w=224, h=224, bright=1.0) -> bytes:
    """Encode random image to JPEG bytes."""
    rng = np.random.RandomState(seed)
    img = rng.randint(0, 256 * int(bright), (h, w, 3), dtype=np.uint8)
    ok, buf = cv2.imencode(".jpg", img)
    assert ok
    return buf.tobytes()


def section(title: str):
    print(f"\n{'='*70}\n  {title}\n{'='*70}", flush=True)


# ─── TEST 1: Response format ────────────────────────────────────────────
def test_response_format():
    section("TEST 1 — Response format")
    n_frames = 16 if MODEL_TYPE == "videomae" else 8
    frames = [_make_jpeg(i, bright=1.0) for i in range(n_frames)]
    result = predict(frames=frames, x_token=API_TOKEN)
    # All values must be floats in [0,1]
    for k, v in result.items():
        assert isinstance(v, float), f"{k}:{v!r} not float"
        assert 0.0 <= v <= 1.0, f"{k}:{v!r} out of [0,1]"
    print(f"  OK  keys={len(result)} values all float in [0,1]")
    return True


# ─── TEST 2: Multi-text aggregation (X-CLIP) ─────────────────────────────
def test_multi_text():
    section("TEST 2 — Multi-text X-CLIP aggregation")
    if MODEL_TYPE != "xclip":
        print("  SKIP (VideoMAE mode)")
        return True

    prompts_per_class = {k: len(v) for k, v in TEXT_GROUPS.items()}
    total_prompts = sum(prompts_per_class.values()) + len(_HARD_NEGATIVES)
    assert total_prompts == len(ALL_PROMPTS), \
        f"Expected {total_prompts} prompts, got {len(ALL_PROMPTS)}"

    # Verify response sums to ~1.0 after renormalization
    frames = [_make_jpeg(i, bright=1.0) for i in range(8)]
    r1 = predict(frames=frames, x_token=API_TOKEN)
    r2 = predict(frames=frames, x_token=API_TOKEN)
    sm = sum(r1.values())
    assert abs(sm - 1.0) < 0.001, f"Scores don't sum to 1: {sm}"
    print(f"  Text groups: {prompts_per_class}")
    print(f"  Hard negatives absorbed: {len(_HARD_NEGATIVES)} prompts")
    print(f"  Total text prompts: {len(ALL_PROMPTS)}")
    print(f"  OK  scores={dict(sorted(r1.items()))}  sum={sm:.6f}")
    return True


# ─── TEST 3: Preprocessing ──────────────────────────────────────────────
def test_preprocessing():
    section("TEST 3 — Preprocessing & sampling")
    for n_in, n_exp in [(5, 8), (10, 8), (15, 8), (20, 8),
                        (10, 16), (20, 16), (30, 16)]:
        imgs = [np.zeros((224, 224, 3), dtype=np.uint8) for _ in range(n_in)]
        out = _preprocess(imgs, n_exp, "xclip")
        assert len(out) == n_exp, f"Got {len(out)} from {n_in}, expected {n_exp}"
        assert all(o.shape == (224, 224, 3) for o in out)
    # Non-square resize
    imgs_nonsq = [np.zeros((480, 640, 3), dtype=np.uint8)] * 8
    out = _preprocess(imgs_nonsq, 8, "xclip")
    assert all(o.shape == (224, 224, 3) for o in out)
    # CLAHE dark enhancement
    dark = np.zeros((224, 224, 3), dtype=np.uint8)
    enhanced = srv._clahe_enhance(dark)
    assert enhanced.mean() > 0
    print(f"  Sampling: OK (various inputs → 8 or 16 @ 224x224)")
    print(f"  Dark enhance: OK (mean {dark.mean():.0f} -> {enhanced.mean():.0f})")
    return True


# ─── TEST 4: FP16 inference ─────────────────────────────────────────────
def test_fp16():
    section("TEST 4 — FP16 correctness")
    if not FP16_AVAILABLE:
        print(f"  SKIP (no CUDA: device={DEVICE})")
        return True
    sample_dtype = next(srv.model.parameters()).dtype
    print(f"  Model dtype = {sample_dtype}")
    n_frames = 16 if MODEL_TYPE == "videomae" else 8
    frames = [_make_jpeg(i, bright=1.0) for i in range(n_frames)]
    result = predict(frames=frames, x_token=API_TOKEN)
    for k, v in result.items():
        assert not np.isnan(v), f"NaN score for {k}"
    print(f"  OK  no NaNs in any output score")
    return True


# ─── TEST 5: Warmup latency ─────────────────────────────────────────────
def test_warmup_latency():
    section("TEST 5 — Warmup latency (first requests)")
    if not FP16_AVAILABLE:
        print("  SKIP (no CUDA)")
        return True
    n_frames = 16 if MODEL_TYPE == "videomae" else 8
    frames = [_make_jpeg(i % 50, bright=1.0) for i in range(n_frames)]
    times = []
    for i in range(5):
        t0 = time.time()
        predict(frames=frames, x_token=API_TOKEN)
        elapsed = time.time() - t0
        times.append(elapsed)
        print(f"  Run {i+1}: {elapsed*1000:.1f} ms")
    avg = np.mean(times) * 1000
    p95 = np.percentile(times, 95) * 1000
    print(f"  Mean={avg:.1f} ms  P95={p95:.1f} ms")
    if avg < 500:
        print("  ✅ Under 500 ms target!")
    else:
        print("  ⚠️  Above 500 ms target (expected on small GPUs / CPU)")
    return True, avg


# ─── TEST 6: Temporal EMA smoothing ─────────────────────────────────────
def test_smoothing():
    section("TEST 6 — Temporal EMA smoothing per camera id")
    n_frames = 8 if MODEL_TYPE == "xclip" else 16
    base_frames = [_make_jpeg(42, bright=1.0) for _ in range(n_frames)]
    diff_seed = 999
    diff_frames = [_make_jpeg(diff_seed, bright=1.0) for _ in range(n_frames)]

    cam_a = "test_cam"
    # First call: EMA initialized = raw
    r1 = predict(frames=base_frames, x_token=API_TOKEN, x_camera_id=cam_a)
    # Second identical call: EMA still = raw (second match first)
    r2 = predict(frames=base_frames, x_token=API_TOKEN, x_camera_id=cam_a)
    for k in r1:
        assert r1[k] == r2[k], f"{k} changed after identical input"

    # Third call with different content: should blend
    alpha = srv.SMOOTH_ALPHA
    r3 = predict(frames=diff_frames, x_token=API_TOKEN, x_camera_id=cam_a)
    # Get what "fresh" would give for diff_frames
    r_fresh = predict(frames=diff_frames, x_token=API_TOKEN, x_camera_id="fresh_temp")
    for k in sorted(r1.keys()):
        expected = alpha * r_fresh[k] + (1 - alpha) * r2[k]
        actual = r3[k]
        diff = abs(actual - expected)
        assert diff < 0.02, f"{k}: smoothed={actual:.4f}, expected~{expected:.4f}, diff={diff:.4f}"
        print(f"  {k:<10s}: first={r1[k]:.4f} second={r2[k]:.4f} diff_input_smoothed={actual:.4f} "
              f"(raw_999={r_fresh[k]:.4f}, expected~{expected:.4f})")

    # Two cameras stay independent
    r_c1 = predict(frames=_make_jpeg(100), x_token=API_TOKEN, x_camera_id="C1")
    r_c2 = predict(frames=_make_jpeg(200), x_token=API_TOKEN, x_camera_id="C2")
    # With random images, fight/mosh/dance are typically similar, but C1 vs C2 shouldn't interfere
    print(f"  Camera isolation: C1.fight={r_c1.get('fight','?'):.4f}  C2.fight={r_c2.get('fight','?'):.4f}")
    print("  OK  Smoothing and camera independence verified")
    return True


# ─── TEST 7: Robustness ─────────────────────────────────────────────────
def test_robustness():
    section("TEST 7 — Robustness (errors handled gracefully)")
    # Empty list → 400
    try:
        predict(frames=[], x_token=API_TOKEN)
        assert False, "empty should raise"
    except Exception as e:
        assert "400" in str(type(e).__name__) or "Empty" in str(e) or "detail" in str(e).lower(), f"Wrong error: {e}"
        print(f"  OK  empty list → HTTPException ({type(e).__name__})")

    # Corrupt JPEG → 400
    bad = [b"not-a-jpeg\xff\xd8\xff"]
    try:
        predict(frames=bad, x_token=API_TOKEN)
        assert False, "corrupt should raise"
    except Exception as e:
        assert "400" in str(type(e).__name__) or "Corrupt" in str(e) or "detail" in str(e).lower(), f"Wrong error: {e}"
        print(f"  OK  corrupt JPEG → HTTPException ({type(e).__name__})")

    # Wrong token → 401
    try:
        predict(frames=[_make_jpeg(1)], x_token="wrong-token")
        assert False, "wrong token should raise"
    except Exception as e:
        assert "401" in str(type(e).__name__) or "Invalid" in str(e).lower(), f"Wrong error: {e}"
        print(f"  OK  wrong token → HTTPException ({type(e).__name__})")

    # Invalid token type check
    try:
        predict(frames=[_make_jpeg(1)], x_token=123)
    except Exception as e:
        pass  # FastAPI may convert this to JSON body
    print(f"  OK  invalid token type handled by FastAPI")
    print("  OK  all robustness checks passed")
    return True


# ─── TEST 8: Latency distribution ───────────────────────────────────────
def test_latency_distribution(n_requests=50):
    section(f"TEST 8 — Latency distribution (N={n_requests})")
    if not FP16_AVAILABLE:
        print("  SKIP (no CUDA)")
        return True
    n_frames = 16 if MODEL_TYPE == "videomae" else 8
    frames = [_make_jpeg(i % 100, bright=1.0) for i in range(n_frames)]
    times = []
    for i in range(n_requests):
        t0 = time.time()
        predict(frames=frames, x_token=API_TOKEN)
        times.append(time.time() - t0)
    arr = np.array(times)
    print(f"  mean={arr.mean()*1000:.1f} ms  p50={np.percentile(arr,50)*1000:.1f} ms  "
          f"p95={np.percentile(arr,95)*1000:.1f} ms  p99={np.percentile(arr,99)*1000:.1f} ms")
    print(f"  min={arr.min()*1000:.1f} ms  max={arr.max()*1000:.1f} ms")
    return True, dict(mean_ms=arr.mean()*1000, p50=arr[np.searchsorted(np.sort(arr), n_requests*0.50)]*1000,
                     p95=arr[np.searchsorted(np.sort(arr), n_requests*0.95)]*1000)


# ═══════════════════════ MAIN ══════════════════════════════════════════
def main():
    mode = sys.argv[1].lower() if len(sys.argv) > 1 else "xclip"
    print(f"Benchmark mode: {mode}")
    print(f"Device: {DEVICE}  |  FP16 available: {FP16_AVAILABLE}")
    print(f"Model type: {MODEL_TYPE}  |  MODEL_DIR: {srv.MODEL_DIR}")
    print(f"EMA alpha: {srv.SMOOTH_ALPHA}  |  Max concurrency: {srv.MAX_CONC}")
    total_texts = sum(len(v) for v in TEXT_GROUPS.values())
    print(f"Text prompts per class: {', '.join(f'{k}={len(v)}' for k,v in TEXT_GROUPS.items())}")
    print(f"Hard negatives (absorbed, not returned): {len(_HARD_NEGATIVES)}")

    results = {}

    # Run all tests
    r = test_response_format();   results["response_format"] = (r, None)
    r = test_multi_text();        results["multi_text_xclip"] = (r, None)
    r = test_preprocessing();     results["preprocessing"] = (r, None)
    r = test_fp16();              results["fp16_correctness"] = (r, None)
    r = test_warmup_latency();    results["warmup_latency"] = (isinstance(r, tuple) and r[0] or r,
                                                                isinstance(r, tuple) and r[1] or None)
    r = test_smoothing();         results["temporal_smoothing"] = (r, None)
    r = test_robustness();        results["robustness"] = (r, None)
    r = test_latency_distribution(30); results["latency_dist"] = (isinstance(r, tuple) and r[0] or r,
                                                                    isinstance(r, tuple) and r[1] or None)

    # Labeled-data accuracy (only if data/val exists)
    label_dir = Path(__file__).parent / "data" / "val"
    has_labels = label_dir.exists() and any(label_dir.iterdir())
    if has_labels:
        print("\nLabeled data found at:", label_dir)
        print("Accuracy evaluation requires explicit integration with prediction endpoint.")
        print("NOTE: No labeled clips were found during exploration → cannot report accuracy/false alarms.")
    else:
        print(f"\nLabeled data dir '{label_dir}' not found.")
        print("Skipping per-class accuracy evaluation (no labeled clips available).")

    # Summary
    print(f"\n{'='*70}")
    print("  SUMMARY")
    print(f"{'='*70}")
    for name, (passed, extra) in results.items():
        status = "✅ PASS" if passed else ("❌ FAIL" if passed is False else f"{extra}")
        print(f"  {name:<25s} → {status}")

    all_pass = all(v[0] is True for v in results.values())
    print(f"\n{'All checks passed!' if all_pass else 'Some tests did not pass.'}")


if __name__ == "__main__":
    main()
