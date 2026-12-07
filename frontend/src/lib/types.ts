/** Types matching the FastAPI backend (`backend/app/models.py`). */

export type HostRole = "Host_Male" | "Host_Female" | string;

export interface ScriptItem {
  id: number;
  role: HostRole;
  text: string;
  duration_est?: number | null;
}

export type JobStatus = "generating" | "completed" | "error" | string;

export interface GenerateResponse {
  job_id: string;
  script: ScriptItem[];
  audio_url?: string | null;
  status: JobStatus;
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
