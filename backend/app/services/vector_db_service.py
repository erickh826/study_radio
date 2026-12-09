"""
Vector DB service for document storage and RAG retrieval (Agent B foundation).
Uses ChromaDB with local persistence.
"""
import re
from dataclasses import dataclass
from typing import List, Optional

import chromadb
from chromadb.utils import embedding_functions


_CHROMA_PATH = "./chroma_db"
_CHUNK_SIZE = 500       # characters per chunk
_CHUNK_OVERLAP = 50     # overlap between consecutive chunks

# Chroma DefaultEmbeddingFunction uses L2 distance by default (lower = closer).
# Chunks farther than this from the query are treated as weak / unrelated RAG.
_MAX_RELEVANT_DISTANCE = 1.15


class VectorStoreError(RuntimeError):
    """Operational failure talking to Chroma / embeddings (not empty retrieval)."""


@dataclass(frozen=True)
class RetrievalResult:
    """RAG hit with optional best (lowest) distance for relevance gating."""
    context: str
    best_distance: Optional[float] = None


def _get_collection(job_id: str):
    client = chromadb.PersistentClient(path=_CHROMA_PATH)
    ef = embedding_functions.DefaultEmbeddingFunction()
    return client.get_or_create_collection(
        name=f"job_{job_id}",
        embedding_function=ef,
    )


def _chunk_text(text: str) -> List[str]:
    """Split text into overlapping chunks on sentence boundaries where possible."""
    sentences = re.split(r"(?<=[。！？.!?])\s*", text)
    chunks, current = [], ""
    for sentence in sentences:
        if len(current) + len(sentence) <= _CHUNK_SIZE:
            current += sentence
        else:
            if current:
                chunks.append(current.strip())
            # Start new chunk with overlap from end of previous chunk
            current = current[-_CHUNK_OVERLAP:] + sentence if current else sentence
    if current.strip():
        chunks.append(current.strip())
    return [c for c in chunks if c]


def store_document(job_id: str, text: str) -> int:
    """
    Chunk and embed document text, persisted under the given job_id namespace.
    Returns the number of chunks stored.
    """
    chunks = _chunk_text(text)
    if not chunks:
        return 0

    collection = _get_collection(job_id)
    collection.add(
        documents=chunks,
        ids=[f"{job_id}_chunk_{i}" for i in range(len(chunks))],
    )
    return len(chunks)


def retrieve_context(job_id: str, query: str, top_k: int = 3) -> RetrievalResult:
    """
    Retrieve the most relevant chunks for a query from the job's document store.

    Empty / zero-count collections return RetrievalResult("", None) so Agent B can
    fall back gracefully. Chroma / embedding failures raise VectorStoreError —
    callers must not treat those as weak RAG.
    """
    if not (query or "").strip():
        return RetrievalResult("", None)

    try:
        collection = _get_collection(job_id)
        count = collection.count()
        if count <= 0:
            return RetrievalResult("", None)
        results = collection.query(
            query_texts=[query],
            n_results=min(top_k, count),
            include=["documents", "distances"],
        )
    except VectorStoreError:
        raise
    except Exception as exc:
        raise VectorStoreError(f"Vector store retrieval failed: {exc}") from exc

    docs = results.get("documents", [[]])[0] or []
    distances = results.get("distances", [[]])[0] or []

    paired: List[tuple[str, Optional[float]]] = []
    for i, doc in enumerate(docs):
        if not isinstance(doc, str) or not doc.strip():
            continue
        dist: Optional[float] = None
        if i < len(distances) and distances[i] is not None:
            dist = float(distances[i])
        paired.append((doc.strip(), dist))

    if not paired:
        return RetrievalResult("", None)

    # Keep only chunks within the relevance budget when distances are present
    relevant = [
        (text, dist)
        for text, dist in paired
        if dist is None or dist <= _MAX_RELEVANT_DISTANCE
    ]
    if not relevant:
        # Nearest neighbors exist but all are too far — weak / unrelated
        best = min(d for _, d in paired if d is not None)
        return RetrievalResult("", best)

    best_distance = None
    distances_present = [d for _, d in relevant if d is not None]
    if distances_present:
        best_distance = min(distances_present)

    context = "\n\n".join(text for text, _ in relevant)
    return RetrievalResult(context, best_distance)


def is_weak_context(
    context: str | RetrievalResult,
    min_chars: int = 40,
    max_distance: float = _MAX_RELEVANT_DISTANCE,
    best_distance: Optional[float] = None,
) -> bool:
    """
    True when RAG returned nothing useful for answering the question.

    Uses both content length and (when available) embedding distance so an
    unrelated nearest neighbor is not treated as strong support.
    """
    if isinstance(context, RetrievalResult):
        best_distance = context.best_distance if best_distance is None else best_distance
        text = context.context
    else:
        text = context

    if len((text or "").strip()) < min_chars:
        return True
    if best_distance is not None and best_distance > max_distance:
        return True
    return False
