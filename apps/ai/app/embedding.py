from threading import Lock

import numpy as np
from sentence_transformers import SentenceTransformer

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
DIMENSIONS = 384

_model = None
_model_lock = Lock()
_inference_lock = Lock()


def get_model():
    global _model

    with _model_lock:
        if _model is None:
            model = SentenceTransformer(
                MODEL_NAME,
                device="cpu",
                trust_remote_code=False,
                local_files_only=True,
            )

            if model.get_embedding_dimension() != DIMENSIONS:
                raise RuntimeError("Unexpected embedding dimensions")

            _model = model

    return _model


def generate_embeddings(texts: list[str]) -> np.ndarray:
    model = get_model()

    with _inference_lock:
        vectors = model.encode(
            texts,
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        )

    if vectors.shape != (len(texts), DIMENSIONS):
        raise RuntimeError("Invalid embedding shape")

    if not np.isfinite(vectors).all():
        raise RuntimeError("Invalid embedding values")

    return vectors
