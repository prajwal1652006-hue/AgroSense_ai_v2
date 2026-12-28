from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path

import numpy as np

BASE_DIR = Path(__file__).resolve().parents[1]
MODEL_PATH = BASE_DIR / "disease_model.keras"
CLASS_NAMES_PATH = BASE_DIR / "class_names.json"


class DiseaseModelError(Exception):
    def __init__(self, message: str, status_code: int = 400, error_code: str = "IMAGE_INVALID"):
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.error_code = error_code


@lru_cache(maxsize=1)
def _load_model():
    if not MODEL_PATH.is_file() or not CLASS_NAMES_PATH.is_file():
        raise DiseaseModelError("Disease model artifacts are missing.", 503, "MODEL_UNAVAILABLE")
    try:
        import tensorflow as tf
        with CLASS_NAMES_PATH.open("r", encoding="utf-8") as handle:
            names = json.load(handle)
        if not isinstance(names, list) or not names or not all(isinstance(item, str) for item in names):
            raise ValueError("class_names.json must contain a non-empty list of strings")
        model = tf.keras.models.load_model(MODEL_PATH, compile=False)
        output_size = int(model.output_shape[-1])
        if output_size != len(names):
            raise ValueError(f"Model outputs {output_size} classes, but class_names.json contains {len(names)}")
        return model, names
    except DiseaseModelError:
        raise
    except Exception as exc:
        raise DiseaseModelError(f"Could not load local disease model: {exc}", 503, "MODEL_LOAD_FAILED") from exc


def _humanize(value: str) -> str:
    return value.replace("_", " ").strip()


def predict_disease(upload) -> dict:
    if upload is None:
        raise DiseaseModelError("Upload a current leaf photo.", 400, "IMAGE_REQUIRED")
    model, names = _load_model()
    try:
        import tensorflow as tf

        # Keep this byte decode/resize path identical to train_disease_model.py.
        decoded = tf.io.decode_image(upload.read(), channels=3, expand_animations=False)
        resized = tf.image.resize(decoded, (224, 224))
        pixels = np.asarray(resized, dtype=np.float32)[None, ...]  # RGB, 224x224, 0-255; model handles rescaling.
    except Exception as exc:
        if isinstance(exc, DiseaseModelError):
            raise
        raise DiseaseModelError("The uploaded file is not a readable image.", 400, "IMAGE_INVALID") from exc
    try:
        probabilities = np.asarray(model.predict(pixels, verbose=0))[0]
    except Exception as exc:
        raise DiseaseModelError(f"Disease model inference failed: {exc}", 500, "INFERENCE_FAILED") from exc
    if probabilities.ndim != 1 or len(probabilities) != len(names) or not np.all(np.isfinite(probabilities)):
        raise DiseaseModelError("Disease model returned invalid class probabilities.", 500, "INVALID_MODEL_OUTPUT")
    index = int(np.argmax(probabilities))
    label = names[index]
    crop_raw, separator, disease_raw = label.partition("___")
    if not separator:
        crop_raw, disease_raw = "Unknown crop", label
    confidence = float(probabilities[index])
    return {
        "class_name": label,
        "crop": _humanize(crop_raw),
        "disease": _humanize(disease_raw),
        "confidence": confidence,
        "not_sure": confidence < 0.7,
    }
