"""Helpers shared by the offline training scripts."""
import json
from datetime import datetime, timezone

import joblib

from settings import EVAL_DIR, MODELS_DIR


def model_version(name):
    return f"{name}-{datetime.now(timezone.utc).strftime('%Y%m%d%H%M%S')}"


def save_bundle(name, bundle):
    path = MODELS_DIR / f"{name}.joblib"
    joblib.dump(bundle, path, compress=3)
    print(f"Saved {path}")
    return path


def save_metrics(name, report):
    """Writes evaluation/<name>_metrics.json: the ACTUAL locally evaluated results."""
    report = {**report, "trained_at": datetime.now(timezone.utc).isoformat()}
    path = EVAL_DIR / f"{name}_metrics.json"
    path.write_text(json.dumps(report, indent=2, default=float))
    print(f"Saved {path}")
    return report


def rounded(d, n=4):
    return {k: (round(float(v), n) if isinstance(v, (int, float)) else v) for k, v in d.items()}
