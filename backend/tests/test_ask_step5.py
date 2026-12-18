"""Unit tests for Step 5 Agent B / POST /ask (no live LLM/TTS required)."""
import sys
from pathlib import Path
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi.testclient import TestClient

# Allow `from app...` when running from backend/
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.main import app
from app.services.job_store_service import resolve_insert_after_script_id
from app.services.llm_service import WEAK_RAG_FALLBACK_ANSWER
from app.services.vector_db_service import (
    RetrievalResult,
    VectorStoreError,
    is_weak_context,
    retrieve_context,
    store_document,
)


client = TestClient(app)


def test_is_weak_context_length_and_distance():
    assert is_weak_context("") is True
    assert is_weak_context("短") is True
    assert is_weak_context("x" * 40) is False
    # Long text but poor similarity → weak
    assert is_weak_context("x" * 80, best_distance=1.5) is True
    assert is_weak_context(RetrievalResult("x" * 80, best_distance=0.4)) is False
    assert is_weak_context(RetrievalResult("x" * 80, best_distance=1.4)) is True
    assert is_weak_context(RetrievalResult("", best_distance=0.2)) is True


def test_retrieve_context_empty_job(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "app.services.vector_db_service._CHROMA_PATH",
        str(tmp_path / "chroma"),
    )
    result = retrieve_context("missing-job", "ROI")
    assert isinstance(result, RetrievalResult)
    assert result.context == ""
    assert is_weak_context(result)


def test_store_and_retrieve(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "app.services.vector_db_service._CHROMA_PATH",
        str(tmp_path / "chroma"),
    )
    job_id = "job-rag-1"
    n = store_document(
        job_id,
        "ROI 係 Return on Investment。即係投資回報率，用嚟衡量投入同回報嘅比例。",
    )
    assert n >= 1
    result = retrieve_context(job_id, "咩係 ROI")
    assert "ROI" in result.context or "回報" in result.context
    assert result.best_distance is not None
    assert not is_weak_context(result)


def test_retrieve_unrelated_treated_as_weak(tmp_path, monkeypatch):
    """Nearest chunks that are far in embedding space count as weak RAG."""
    monkeypatch.setattr(
        "app.services.vector_db_service._CHROMA_PATH",
        str(tmp_path / "chroma"),
    )
    job_id = "job-unrelated"
    store_document(
        job_id,
        "本文件只講咖啡豆烘焙溫度同手沖比例，完全唔涉及金融投資概念。",
    )
    result = retrieve_context(job_id, "What is the capital of Mars in quantum finance?")
    # Either empty after distance filter, or still weak via distance/length
    assert is_weak_context(result)


def test_retrieve_context_propagates_infra_failure(monkeypatch):
    def boom(_job_id: str):
        raise RuntimeError("chroma disk full")

    monkeypatch.setattr(
        "app.services.vector_db_service._get_collection",
        boom,
    )
    with pytest.raises(VectorStoreError, match="Vector store retrieval failed"):
        retrieve_context("any-job", "question")


def test_resolve_insert_after_script_id():
    job = {
        "cues": [
            {"id": 1, "start_sec": 0.0, "duration": 3.0, "end_sec": 3.0},
            {"id": 2, "start_sec": 3.0, "duration": 4.0, "end_sec": 7.0},
        ]
    }
    assert resolve_insert_after_script_id(job, current_script_id=2) == 2
    assert resolve_insert_after_script_id(job, current_time_sec=1.5) == 1
    assert resolve_insert_after_script_id(job, current_time_sec=5.0) == 2
    assert resolve_insert_after_script_id(job, current_time_sec=99.0) == 2
    assert resolve_insert_after_script_id(None, current_time_sec=1.0) is None


def test_ask_validation():
    r = client.post("/ask", json={"job_id": "", "question": "hi"})
    assert r.status_code == 400
    r = client.post("/ask", json={"job_id": "abc", "question": "  "})
    assert r.status_code == 400


def test_ask_weak_rag_graceful(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "app.services.vector_db_service._CHROMA_PATH",
        str(tmp_path / "chroma"),
    )
    clip_path = tmp_path / "static" / "audio"
    clip_path.mkdir(parents=True)
    monkeypatch.setattr("app.config.settings.audio_storage_path", str(clip_path))
    monkeypatch.setattr("app.config.settings.jobs_storage_path", str(tmp_path / "jobs"))

    with patch(
        "app.main.generate_qna_clip",
        new_callable=AsyncMock,
        return_value=str(clip_path / "x.mp3"),
    ) as mock_tts:
        # Unknown job → empty RAG → fallback answer, still 200 ready
        r = client.post(
            "/ask",
            json={
                "job_id": "no-vectors",
                "question": "咩係 ROI？",
                "current_script_id": 3,
            },
        )
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "ready"
        assert body["text"] == WEAK_RAG_FALLBACK_ANSWER
        assert body["answer_text"] == WEAK_RAG_FALLBACK_ANSWER
        assert body["clip_url"].startswith("/static/audio/no-vectors_qna_")
        assert body["insert_after_script_id"] == 3
        assert isinstance(body["latency_ms"], int)
        mock_tts.assert_awaited_once()
        # Should not call LLM on weak RAG
        assert "希望解答到你啦" in body["text"]


def test_ask_vector_store_failure_is_503(monkeypatch):
    monkeypatch.setattr(
        "app.main.retrieve_context",
        MagicMock(side_effect=VectorStoreError("chroma unavailable")),
    )
    r = client.post(
        "/ask",
        json={"job_id": "job-x", "question": "咩係 ROI？"},
    )
    assert r.status_code == 503
    assert "vector store" in r.json()["detail"].lower()


def test_ask_config_value_error_is_503():
    with (
        patch(
            "app.main.retrieve_context",
            return_value=RetrievalResult("ROI 係投資回報率。" * 5, best_distance=0.3),
        ),
        patch(
            "app.main.generate_answer",
            new_callable=AsyncMock,
            side_effect=ValueError("Azure OpenAI API key or endpoint not configured"),
        ),
    ):
        r = client.post(
            "/ask",
            json={"job_id": "job-cfg", "question": "咩係 ROI？"},
        )
        assert r.status_code == 503
        assert "not configured" in r.json()["detail"].lower()


def test_ask_client_value_error_is_400():
    with (
        patch(
            "app.main.retrieve_context",
            return_value=RetrievalResult("ROI 係投資回報率。" * 5, best_distance=0.3),
        ),
        patch(
            "app.main.generate_answer",
            new_callable=AsyncMock,
            side_effect=ValueError("Question is empty"),
        ),
    ):
        r = client.post(
            "/ask",
            json={"job_id": "job-client", "question": "咩係 ROI？"},
        )
        assert r.status_code == 400


def test_ask_with_rag_calls_agent_b(tmp_path, monkeypatch):
    monkeypatch.setattr(
        "app.services.vector_db_service._CHROMA_PATH",
        str(tmp_path / "chroma"),
    )
    clip_path = tmp_path / "static" / "audio"
    clip_path.mkdir(parents=True)
    monkeypatch.setattr("app.config.settings.audio_storage_path", str(clip_path))
    monkeypatch.setattr("app.config.settings.jobs_storage_path", str(tmp_path / "jobs"))

    job_id = "job-with-rag"
    store_document(
        job_id,
        "ROI 係 Return on Investment。即係投資回報率，用嚟衡量投入同回報嘅比例。" * 2,
    )
    canned = (
        "哇，有位聽眾 Peter 問得好，ROI 就係投資回報率。"
        "簡單嚟講就係睇你投資得唔值得。"
        "好，希望解答到你啦，我哋繼續聽 Miss Chan 講落去。"
    )

    with (
        patch("app.main.generate_answer", new_callable=AsyncMock, return_value=canned) as mock_llm,
        patch(
            "app.main.generate_qna_clip",
            new_callable=AsyncMock,
            return_value=str(clip_path / "y.mp3"),
        ),
    ):
        r = client.post(
            "/ask",
            json={"job_id": job_id, "question": "咩係 ROI？", "current_time_sec": 0.5},
        )
        assert r.status_code == 200
        body = r.json()
        assert body["status"] == "ready"
        assert body["text"] == canned
        assert body["answer_text"] == canned
        mock_llm.assert_awaited_once()
