"""
Pydantic models for request/response schemas
"""
from typing import List, Optional
from pydantic import BaseModel, Field


class ScriptItem(BaseModel):
    """Single dialogue item in the radio script"""
    id: int = Field(..., description="Sequential ID of the dialogue item")
    role: str = Field(..., description="Role: 'Host_Male' or 'Host_Female'")
    text: str = Field(..., description="Cantonese dialogue text")
    duration_est: Optional[float] = Field(
        None,
        description="Duration in seconds (LLM estimate, then replaced by measured TTS length)",
    )
    start_sec: Optional[float] = Field(
        None,
        description="Start offset in concatenated audio (seconds), filled after TTS",
    )


class CueItem(BaseModel):
    """Measured timeline cue for one script line (sentence-boundary inserts)."""
    id: int = Field(..., description="Script item id")
    start_sec: float = Field(..., description="Start time in the main MP3 (seconds)")
    duration: float = Field(..., description="Measured TTS segment length (seconds)")
    end_sec: float = Field(..., description="Exclusive end time in the main MP3 (seconds)")


class UploadRequest(BaseModel):
    """Request model for PDF upload (metadata)"""
    course_name: Optional[str] = Field(None, description="Optional course/topic name")


class GenerateRequest(BaseModel):
    """Request model for script generation"""
    text: str = Field(..., description="Source text content to convert to radio script")
    course_name: Optional[str] = Field(None, description="Optional course/topic name")


class GenerateResponse(BaseModel):
    """Response model for script generation"""
    job_id: str = Field(..., description="Unique job identifier")
    script: List[ScriptItem] = Field(..., description="Generated dialogue script")
    audio_url: Optional[str] = Field(None, description="URL to generated audio file")
    status: str = Field(..., description="Status: 'generating', 'completed', 'error'")
    cues: Optional[List[CueItem]] = Field(
        None,
        description="Measured per-line timeline from TTS segment lengths",
    )


class AskRequest(BaseModel):
    """Request model for mid-playback Q&A (Phase 2 / Step 5)."""
    job_id: str = Field(..., description="Job whose document/script to query")
    question: str = Field(..., description="Listener question in natural language")


class AskResponse(BaseModel):
    """Response model for mid-playback Q&A clip (Phase 2 / Step 5)."""
    clip_url: Optional[str] = Field(None, description="URL to answer audio clip")
    text: Optional[str] = Field(None, description="Answer text (Cantonese)")
    status: str = Field(..., description="Status: 'ready', 'error', or stub state")


class TTSRequest(BaseModel):
    """Request model for TTS generation"""
    script: List[ScriptItem] = Field(..., description="Script to convert to audio")
    job_id: str = Field(..., description="Job identifier for file naming")
