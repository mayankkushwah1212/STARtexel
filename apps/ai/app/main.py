import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Annotated

import numpy as np
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field, StringConstraints

from app.embedding import (
    MODEL_NAME,
    DIMENSIONS,
    get_model,
    generate_embeddings,
)

logger = logging.getLogger(__name__)

TextInput = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        min_length=1,
        max_length=10000,
    ),
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    get_model()
    logger.info("STARtexel AI model loaded")
    yield


app = FastAPI(
    title="STARtexel AI Service",
    version="0.2.0",
    description="Semantic embeddings and similarity matching",
    lifespan=lifespan,
)


class EmbedRequest(BaseModel):
    texts: list[TextInput] = Field(
        min_length=1,
        max_length=32,
    )


class SimilarityRequest(BaseModel):
    query: TextInput
    candidates: list[TextInput] = Field(
        min_length=1,
        max_length=32,
    )


@app.get("/")
def read_root():
    return {"message": "Hello from STARtexel AI Service!"}


@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "ai",
        "modelReady": True,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/model")
def model_information():
    return {
        "model": MODEL_NAME,
        "dimensions": DIMENSIONS,
        "device": "cpu",
        "normalized": True,
        "similarity": "cosine",
        "maxSequenceLength": get_model().max_seq_length,
    }


@app.post("/embed")
def embed(request: EmbedRequest):
    try:
        vectors = generate_embeddings(request.texts)

        return {
            "model": MODEL_NAME,
            "dimensions": DIMENSIONS,
            "count": len(request.texts),
            "embeddings": vectors.tolist(),
        }

    except Exception:
        logger.exception("Embedding generation failed")
        raise HTTPException(
            status_code=503,
            detail="Embedding service unavailable",
        )


@app.post("/similarity")
def similarity(request: SimilarityRequest):
    try:
        vectors = generate_embeddings(
            [request.query, *request.candidates]
        )

        scores = np.clip(
            vectors[1:] @ vectors[0],
            -1.0,
            1.0,
        )

        results = [
            {
                "index": index,
                "text": text,
                "score": round(float(scores[index]), 6),
            }
            for index, text in enumerate(request.candidates)
        ]

        results.sort(
            key=lambda item: item["score"],
            reverse=True,
        )

        return {
            "model": MODEL_NAME,
            "dimensions": DIMENSIONS,
            "results": results,
        }

    except Exception:
        logger.exception("Similarity calculation failed")
        raise HTTPException(
            status_code=503,
            detail="Similarity service unavailable",
        )
