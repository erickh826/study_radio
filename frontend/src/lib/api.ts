/**
 * Thin typed client for the study_radio FastAPI backend.
 * Base URL comes from NEXT_PUBLIC_API_BASE_URL (default http://localhost:8000).
 */

import {
  ApiError,
  type AskRequest,
  type AskResponse,
  type GenerateResponse,
  type HealthResponse,
} from "./types";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/$/, "") ||
  "http://localhost:8000";

function joinUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

async function parseError(response: Response): Promise<ApiError> {
  let detail: unknown;
  try {
    detail = await response.json();
  } catch {
    detail = await response.text().catch(() => undefined);
  }
  const message =
    typeof detail === "object" &&
    detail !== null &&
    "detail" in detail &&
    typeof (detail as { detail: unknown }).detail === "string"
      ? (detail as { detail: string }).detail
      : `Request failed (${response.status})`;
  return new ApiError(message, response.status, detail);
}

/** GET /health — connectivity / config check. */
export async function health(): Promise<HealthResponse> {
  const response = await fetch(joinUrl("/health"), {
    method: "GET",
    cache: "no-store",
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  return response.json() as Promise<HealthResponse>;
}

/**
 * POST /upload — multipart PDF/TXT upload (+ optional course_name).
 * Generation is synchronous and may take tens of seconds.
 */
export async function upload(
  file: File,
  courseName?: string,
): Promise<GenerateResponse> {
  const form = new FormData();
  form.append("file", file);
  if (courseName?.trim()) {
    form.append("course_name", courseName.trim());
  }

  const response = await fetch(joinUrl("/upload"), {
    method: "POST",
    body: form,
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  return response.json() as Promise<GenerateResponse>;
}

/**
 * POST /generate — JSON body with pasted text (+ optional course_name).
 * Generation is synchronous and may take tens of seconds.
 */
export async function generate(
  text: string,
  courseName?: string,
): Promise<GenerateResponse> {
  const body: { text: string; course_name?: string } = { text };
  if (courseName?.trim()) {
    body.course_name = courseName.trim();
  }

  const response = await fetch(joinUrl("/generate"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  return response.json() as Promise<GenerateResponse>;
}

/**
 * POST /ask — mid-playback Q&A (RAG → Agent B → TTS clip).
 * Synchronous; expect multi-second latency. Keep main audio playing while waiting.
 */
export async function ask(request: AskRequest): Promise<AskResponse> {
  const body: AskRequest = {
    job_id: request.job_id,
    question: request.question,
  };
  if (
    typeof request.current_script_id === "number" &&
    Number.isFinite(request.current_script_id)
  ) {
    body.current_script_id = request.current_script_id;
  }
  if (
    typeof request.current_time_sec === "number" &&
    Number.isFinite(request.current_time_sec)
  ) {
    body.current_time_sec = request.current_time_sec;
  }

  const response = await fetch(joinUrl("/ask"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw await parseError(response);
  }
  return response.json() as Promise<AskResponse>;
}

/** Resolve a relative or absolute audio_url against the API base. */
export function resolveAudioUrl(audioUrl: string | null | undefined): string | null {
  if (!audioUrl) {
    return null;
  }
  return joinUrl(audioUrl);
}

/** Convenience helper for GET /audio/{job_id} (or static MP3 path). */
export function audioUrlForJob(jobId: string): string {
  return joinUrl(`/audio/${encodeURIComponent(jobId)}`);
}

/** Static file path used by the backend today: /static/audio/{job_id}.mp3 */
export function staticAudioUrlForJob(jobId: string): string {
  return joinUrl(`/static/audio/${encodeURIComponent(jobId)}.mp3`);
}
