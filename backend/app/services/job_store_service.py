"""
Filesystem persistence for per-job script + cues (Phase 2 /ask prep).
"""
import json
from pathlib import Path
from typing import List, Optional, Tuple

from app.config import settings
from app.models import CueItem, ScriptItem


def _jobs_dir() -> Path:
    path = Path(settings.jobs_storage_path)
    path.mkdir(parents=True, exist_ok=True)
    return path


def job_script_path(job_id: str) -> Path:
    return _jobs_dir() / f"{job_id}.json"


def enrich_script_timings(
    script: List[ScriptItem],
    durations: List[float],
) -> Tuple[List[ScriptItem], List[CueItem]]:
    """
    Fill measured TTS durations into script items and build cue timeline.
    """
    if len(durations) != len(script):
        raise ValueError(
            f"Duration count ({len(durations)}) does not match script length ({len(script)})"
        )

    enriched: List[ScriptItem] = []
    cues: List[CueItem] = []
    t = 0.0
    for item, dur in zip(script, durations):
        start = round(t, 3)
        length = round(float(dur), 3)
        end = round(t + length, 3)
        enriched.append(
            item.model_copy(update={"duration_est": length, "start_sec": start})
        )
        cues.append(
            CueItem(id=item.id, start_sec=start, duration=length, end_sec=end)
        )
        t += length
    return enriched, cues


def save_job_script(
    job_id: str,
    script: List[ScriptItem],
    cues: Optional[List[CueItem]] = None,
) -> Path:
    """
    Persist script (and optional cues) as JSON keyed by job_id.
    """
    path = job_script_path(job_id)
    payload = {
        "job_id": job_id,
        "script": [item.model_dump() for item in script],
        "cues": [cue.model_dump() for cue in (cues or [])],
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def load_job_script(job_id: str) -> Optional[dict]:
    """Load persisted job JSON, or None if missing."""
    path = job_script_path(job_id)
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def resolve_insert_after_script_id(
    job_data: Optional[dict],
    current_script_id: Optional[int] = None,
    current_time_sec: Optional[float] = None,
) -> Optional[int]:
    """
    Best-effort hint for where to insert a Q&A clip (after current sentence ends).

    Preference: explicit current_script_id → map from current_time_sec via cues → None.
    """
    if current_script_id is not None:
        return current_script_id

    if job_data is None or current_time_sec is None:
        return None

    cues = job_data.get("cues") or []
    if not cues:
        # Fall back to script start_sec / duration_est if cues missing
        script = job_data.get("script") or []
        for item in script:
            start = item.get("start_sec")
            dur = item.get("duration_est")
            if start is None or dur is None:
                continue
            if float(start) <= current_time_sec < float(start) + float(dur):
                return int(item["id"])
        return None

    for cue in cues:
        start = float(cue["start_sec"])
        end = float(cue["end_sec"])
        if start <= current_time_sec < end:
            return int(cue["id"])

    # Past the last cue → insert after last line
    if cues and current_time_sec >= float(cues[-1]["end_sec"]):
        return int(cues[-1]["id"])
    return None
