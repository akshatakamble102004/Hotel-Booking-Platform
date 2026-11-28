"""Loads offline-trained model bundles once and keeps them in memory (no retraining per request)."""
import json
import threading

import joblib

from settings import EVAL_DIR, MODELS_DIR


class ModelNotTrained(RuntimeError):
    pass


_cache = {}
_lock = threading.Lock()

MODEL_NAMES = ["cancellation", "adr", "demand", "reviews", "pricing", "growth"]


def get(name):
    if name not in _cache:
        with _lock:
            if name not in _cache:
                path = MODELS_DIR / f"{name}.joblib"
                if not path.exists():
                    raise ModelNotTrained(f"Model '{name}' is not trained. Run: python -m training.train_all")
                _cache[name] = joblib.load(path)
    return _cache[name]


def status():
    return {n: (MODELS_DIR / f"{n}.joblib").exists() for n in MODEL_NAMES}


def metrics():
    out = {}
    for n in MODEL_NAMES:
        p = EVAL_DIR / f"{n}_metrics.json"
        if p.exists():
            out[n] = json.loads(p.read_text())
    return out


def clear():
    _cache.clear()
