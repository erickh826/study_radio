import type { CueItem, ScriptItem } from "./types";

export interface ScriptCue {
  id: number;
  start: number;
  end: number;
}

/** Fallback when a line has no duration_est (rough speaking-rate estimate). */
function fallbackDuration(text: string): number {
  const chars = text.trim().length;
  return Math.max(1.5, chars * 0.12);
}

/**
 * Build a best-effort timeline from cumulative `duration_est`.
 * When `audioDuration` is known, cues are scaled to match the real MP3 length
 * so highlight drift stays smaller than raw estimates alone.
 */
export function buildScriptCues(
  script: ScriptItem[],
  audioDuration?: number | null,
): ScriptCue[] {
  let t = 0;
  const raw = script.map((item) => {
    const dur =
      typeof item.duration_est === "number" && item.duration_est > 0
        ? item.duration_est
        : fallbackDuration(item.text);
    const cue: ScriptCue = { id: item.id, start: t, end: t + dur };
    t += dur;
    return cue;
  });

  const estimatedTotal = t;
  if (
    !audioDuration ||
    !Number.isFinite(audioDuration) ||
    audioDuration <= 0 ||
    estimatedTotal <= 0
  ) {
    return raw;
  }

  const scale = audioDuration / estimatedTotal;
  return raw.map((cue) => ({
    id: cue.id,
    start: cue.start * scale,
    end: cue.end * scale,
  }));
}

/** Map playback `currentTime` → script line id (best-effort). */
export function scriptIdAtTime(
  cues: ScriptCue[],
  currentTime: number,
): number | null {
  if (cues.length === 0) {
    return null;
  }
  if (currentTime < 0) {
    return cues[0].id;
  }
  for (const cue of cues) {
    if (currentTime >= cue.start && currentTime < cue.end) {
      return cue.id;
    }
  }
  // Past the last estimated end (or seek near end): keep last line.
  return cues[cues.length - 1].id;
}

/**
 * Prefer measured server `cues[]` when present; otherwise fall back to
 * cumulative `duration_est` (scaled to real MP3 length when known).
 */
export function resolveScriptCues(
  script: ScriptItem[],
  serverCues?: CueItem[] | null,
  audioDuration?: number | null,
): ScriptCue[] {
  if (serverCues && serverCues.length > 0) {
    return serverCues.map((cue) => ({
      id: cue.id,
      start: cue.start_sec,
      end: cue.end_sec,
    }));
  }
  return buildScriptCues(script, audioDuration);
}

/** End time (seconds) of the cue for `scriptId`, or null if unknown. */
export function cueEndForScriptId(
  cues: ScriptCue[],
  scriptId: number | null | undefined,
): number | null {
  if (scriptId == null || cues.length === 0) {
    return null;
  }
  const match = cues.find((cue) => cue.id === scriptId);
  return match ? match.end : null;
}

/**
 * Boundary time to wait for before inserting: end of `insertAfterId` when
 * known, else end of the line currently under `currentTime`.
 */
export function insertBoundaryTime(
  cues: ScriptCue[],
  currentTime: number,
  insertAfterId?: number | null,
): number {
  if (cues.length === 0) {
    return currentTime;
  }
  const hinted = cueEndForScriptId(cues, insertAfterId);
  if (hinted != null) {
    return hinted;
  }
  const activeId = scriptIdAtTime(cues, currentTime);
  const end = cueEndForScriptId(cues, activeId);
  return end ?? currentTime;
}
