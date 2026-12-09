/** Types matching the FastAPI backend (`backend/app/models.py`). */

export type HostRole = "Host_Male" | "Host_Female" | string;

export interface ScriptItem {
  id: number;
  role: HostRole;
  text: string;
  duration_est?: number | null;
  /** Measured start offset in the concatenated MP3 (seconds). */
  start_sec?: number | null;
}

/** Measured per-line timeline from TTS segment lengths (Step 4+). */
export interface CueItem {
  id: number;
  start_sec: number;
  duration: number;
  end_sec: number;
}

export type JobStatus = "generating" | "completed" | "error" | string;

export interface GenerateResponse {
  job_id: string;
  script: ScriptItem[];
  audio_url?: string | null;
  status: JobStatus;
  cues?: CueItem[] | null;
}

export interface AskRequest {
  job_id: string;
  question: string;
  /** Optional line currently playing — used for insert_after_script_id hint. */
  current_script_id?: number | null;
  /** Optional main-track position (seconds) — used for insert_after_script_id hint. */
  current_time_sec?: number | null;
}

export interface AskResponse {
  clip_url?: string | null;
  text?: string | null;
  /** Same Cantonese answer as `text` (Step 5). */
  answer_text?: string | null;
  status: string;
  /** Hint: play insertion after this script line ends. */
  insert_after_script_id?: number | null;
  /** Server-side sync latency in ms (POC; often multi-second). */
  latency_ms?: number | null;
}

export interface HealthResponse {
  status: string;
  llm_provider?: string;
  tts_provider?: string;
  llm_configured?: boolean;
  tts_configured?: boolean;
}

export class ApiError extends Error {
  readonly status: number;
  readonly detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}
