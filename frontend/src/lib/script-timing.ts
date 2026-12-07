import type { ScriptItem } from "./types";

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
