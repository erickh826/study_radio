"""
FastAPI main application
"""
# Fix for Python 3.13: import audioop fix before any pydub imports
import app.audioop_fix  # noqa: F401

import time
import uuid
from pathlib import Path
from typing import List, Tuple

from fastapi import FastAPI, UploadFile, File, HTTPException, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from app.config import settings
from app.models import (
    AskRequest,
    AskResponse,
    CueItem,
    GenerateRequest,
    GenerateResponse,
    ScriptItem,
)
from app.services.pdf_service import extract_text_from_pdf
from app.services.llm_service import WEAK_RAG_FALLBACK_ANSWER, generate_answer, generate_script
from app.services.tts_service import generate_audio, generate_qna_clip
from app.services.vector_db_service import (
    VectorStoreError,
    is_weak_context,
    retrieve_context,
    store_document,
)
from app.services.job_store_service import (
    enrich_script_timings,
    load_job_script,
    resolve_insert_after_script_id,
    save_job_script,
)
from app.debug_logger import log_debug


def _is_server_config_value_error(exc: ValueError) -> bool:
    """True for missing credentials / unsupported providers (not bad client input)."""
    msg = str(exc).lower()
    return (
        "not configured" in msg
        or msg.startswith("unsupported ")
        or "unsupported llm" in msg
        or "unsupported tts" in msg
    )


def _http_exception_for_value_error(exc: ValueError, *, ask: bool = False) -> HTTPException:
    """Client/input ValueErrors → 400; server config → 503."""
    detail = str(exc) if not ask else f"Ask failed: {exc}"
    if _is_server_config_value_error(exc):
        return HTTPException(status_code=503, detail=detail)
    return HTTPException(status_code=400, detail=detail)


app = FastAPI(
    title="Cantonese Radio Show Generator",
    description="Phase 1–2: Dual-host Cantonese radio show + mid-playback Q&A clips",
    version="1.1.0"
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount static files for audio serving
# Ensure audio storage directory exists
audio_storage_dir = Path(settings.audio_storage_path)
audio_storage_dir.mkdir(parents=True, exist_ok=True)
# Ensure jobs storage directory exists (script/cues JSON)
Path(settings.jobs_storage_path).mkdir(parents=True, exist_ok=True)
# Mount static directory (relative to backend root when running from backend/)
static_dir = Path("static")
static_dir.mkdir(exist_ok=True)
app.mount("/static", StaticFiles(directory=str(static_dir)), name="static")


async def _synthesize_persist_and_respond(
    job_id: str,
    script: List[ScriptItem],
) -> Tuple[List[ScriptItem], List[CueItem], str]:
    """Run TTS, enrich timings from measured lengths, persist job JSON, return audio URL."""
    _, durations = await generate_audio(script, job_id)
    enriched, cues = enrich_script_timings(script, durations)
    save_job_script(job_id, enriched, cues)
    audio_url = f"/static/audio/{job_id}.mp3"
    return enriched, cues, audio_url


@app.get("/")
async def root():
    """Health check endpoint"""
    return {
        "status": "ok",
        "message": "Cantonese Radio Show Generator API",
        "phase": 1
    }


@app.post("/upload", response_model=GenerateResponse)
async def upload_file(
    file: UploadFile = File(...),
    course_name: str = Form(None)
):
    """
    Upload PDF or TXT file and generate radio show.
    
    Supported file types: PDF (.pdf), Text (.txt)
    
    This endpoint:
    1. Extracts text from PDF or reads TXT file
    2. Stores text in Vector DB for Phase 2 RAG
    3. Generates script using LLM (Agent A)
    4. Generates audio using TTS (with measured cues)
    5. Persists script JSON and returns script, cues, and audio URL
    """
    job_id = str(uuid.uuid4())
    
    try:
        # #region agent log
        log_debug("debug-session", "run1", "F", "main.py:73", "Upload endpoint entry", {
            "job_id": job_id,
            "filename": file.filename,
            "content_type": file.content_type,
            "has_course_name": bool(course_name)
        })
        # #endregion
        
        # Read file
        file_bytes = await file.read()
        file_extension = Path(file.filename).suffix.lower() if file.filename else ""
        
        # #region agent log
        log_debug("debug-session", "run1", "F", "main.py:79", "File read complete", {
            "file_size_bytes": len(file_bytes),
            "file_extension": file_extension,
            "content_type": file.content_type
        })
        # #endregion
        
        # Extract text based on file type
        if file_extension == ".txt" or (file.content_type and "text/plain" in file.content_type):
            # Handle TXT file
            try:
                # Try UTF-8 first
                text_content = file_bytes.decode("utf-8")
            except UnicodeDecodeError:
                # Fallback to other encodings
                try:
                    text_content = file_bytes.decode("latin-1")
                except UnicodeDecodeError:
                    text_content = file_bytes.decode("utf-8", errors="replace")
            
            # #region agent log
            log_debug("debug-session", "run1", "F", "main.py:95", "TXT file decoded", {
                "text_length": len(text_content),
                "encoding": "utf-8"
            })
            # #endregion
        elif file_extension == ".pdf" or (file.content_type and "pdf" in file.content_type):
            # Handle PDF file
            text_content = extract_text_from_pdf(file_bytes)
            
            # #region agent log
            log_debug("debug-session", "run1", "F", "main.py:103", "PDF text extracted", {
                "text_length": len(text_content)
            })
            # #endregion
        else:
            raise HTTPException(
                status_code=400, 
                detail=f"Unsupported file type. Supported: PDF (.pdf) or Text (.txt). Got: {file_extension or file.content_type}"
            )
        
        # #region agent log
        log_debug("debug-session", "run1", "F", "main.py:85", "Text extracted", {
            "text_length": len(text_content),
            "text_preview": text_content[:200] if text_content else None
        })
        # #endregion
        
        if not text_content.strip():
            raise HTTPException(status_code=400, detail="No text extracted from file")

        # Store document in Vector DB for Phase 2 RAG (Agent B)
        store_document(job_id, text_content)

        # Generate script
        script = await generate_script(text_content, course_name)

        # TTS + measured cues + persist job script
        script, cues, audio_url = await _synthesize_persist_and_respond(job_id, script)
        
        return GenerateResponse(
            job_id=job_id,
            script=script,
            audio_url=audio_url,
            status="completed",
            cues=cues,
        )
    
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@app.post("/generate", response_model=GenerateResponse)
async def generate_from_text(request: GenerateRequest):
    """
    Generate radio show from plain text (no PDF upload).
    
    This endpoint:
    1. Stores text in Vector DB for Phase 2 RAG (same as /upload)
    2. Generates script using LLM (Agent A)
    3. Generates audio using TTS (with measured cues)
    4. Persists script JSON and returns script, cues, and audio URL
    """
    job_id = str(uuid.uuid4())
    
    try:
        if not request.text.strip():
            raise HTTPException(status_code=400, detail="Text content is empty")

        # Store document in Vector DB so paste path supports RAG
        store_document(job_id, request.text)

        # Generate script
        script = await generate_script(request.text, request.course_name)
        
        # TTS + measured cues + persist job script
        script, cues, audio_url = await _synthesize_persist_and_respond(job_id, script)
        
        return GenerateResponse(
            job_id=job_id,
            script=script,
            audio_url=audio_url,
            status="completed",
            cues=cues,
        )
    
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Internal error: {str(e)}")


@app.post("/ask", response_model=AskResponse)
async def ask_question(request: AskRequest):
    """
    Mid-playback Q&A (Phase 2 Step 5): RAG → Agent B → Ah Ming TTS clip.

    Synchronous for the POC — expect multi-second latency (LLM + TTS).
    Empty/weak RAG returns a graceful Cantonese hand-back clip (HTTP 200, not 500).
    """
    started = time.perf_counter()
    job_id = (request.job_id or "").strip()
    question = (request.question or "").strip()

    if not job_id:
        raise HTTPException(status_code=400, detail="job_id is required")
    if not question:
        raise HTTPException(status_code=400, detail="question is required")

    job_data = load_job_script(job_id)
    insert_after = resolve_insert_after_script_id(
        job_data,
        current_script_id=request.current_script_id,
        current_time_sec=request.current_time_sec,
    )

    try:
        retrieval = retrieve_context(job_id, question)
        if is_weak_context(retrieval):
            answer_text = WEAK_RAG_FALLBACK_ANSWER
        else:
            answer_text = await generate_answer(question, retrieval.context)

        clip_id = str(uuid.uuid4())
        await generate_qna_clip(answer_text, job_id, clip_id)
        clip_url = f"/static/audio/{job_id}_qna_{clip_id}.mp3"
        latency_ms = int((time.perf_counter() - started) * 1000)

        return AskResponse(
            clip_url=clip_url,
            text=answer_text,
            answer_text=answer_text,
            status="ready",
            insert_after_script_id=insert_after,
            latency_ms=latency_ms,
        )
    except VectorStoreError as e:
        raise HTTPException(
            status_code=503,
            detail=f"Ask failed: vector store unavailable ({e})",
        )
    except ValueError as e:
        raise _http_exception_for_value_error(e, ask=True)
    except Exception as e:
        # Real infra failures — still avoid leaking stack traces
        raise HTTPException(status_code=500, detail=f"Ask failed: {str(e)}")


@app.get("/audio/{job_id}")
async def get_audio(job_id: str):
    """
    Serve audio file by job ID.
    """
    audio_file = audio_storage_dir / f"{job_id}.mp3"
    
    if not audio_file.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")
    
    return FileResponse(
        path=str(audio_file),
        media_type="audio/mpeg",
        filename=f"{job_id}.mp3"
    )


@app.get("/health")
async def health():
    """Health check with configuration status"""
    return {
        "status": "ok",
        "llm_provider": settings.llm_provider,
        "tts_provider": settings.tts_provider,
        "llm_configured": bool(
            (settings.llm_provider == "azure_openai" and settings.azure_openai_api_key and settings.azure_openai_endpoint and settings.azure_openai_deployment) or
            (settings.llm_provider == "anthropic" and settings.anthropic_api_key)
        ),
        "tts_configured": bool(
            settings.tts_provider == "azure" and settings.azure_speech_key
        )
    }
