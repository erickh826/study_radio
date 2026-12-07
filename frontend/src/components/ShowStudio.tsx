"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { AudioPlayer } from "@/components/AudioPlayer";
import { GenerateForm, type GenerateMode } from "@/components/GenerateForm";
import { ScriptPanel } from "@/components/ScriptPanel";
import {
  useAudioDirector,
  type AudioDirectorHandle,
} from "@/hooks/useAudioDirector";
import { buildScriptCues, scriptIdAtTime } from "@/lib/script-timing";
import type { GenerateResponse, ScriptItem } from "@/lib/types";

/** One composition state machine for upload + player (Step 3). */
export type StudioPhase =
  | { kind: "loading" }
  | { kind: "generating"; mode: GenerateMode }
  | {
      kind: "playing";
      result: GenerateResponse;
      audioUrl: string;
    };

export function ShowStudio() {
  const [phase, setPhase] = useState<StudioPhase>({ kind: "loading" });
  const [error, setError] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState<number | null>(null);

  const directorRef = useRef<AudioDirectorHandle | null>(null);

  const audioUrl = phase.kind === "playing" ? phase.audioUrl : null;
  const script: ScriptItem[] =
    phase.kind === "playing" ? phase.result.script : EMPTY_SCRIPT;

  const onDurationChange = useCallback((duration: number) => {
    setAudioDuration(duration > 0 ? duration : null);
  }, []);

  const director = useAudioDirector({
    src: audioUrl,
    directorRef,
    onDurationChange,
  });

  const cues = useMemo(
    () => buildScriptCues(script, audioDuration),
    [script, audioDuration],
  );

  const activeScriptId = useMemo(() => {
    if (phase.kind !== "playing") {
      return null;
    }
    return scriptIdAtTime(cues, director.state.currentTime);
  }, [phase.kind, cues, director.state.currentTime]);

  function handleGenerating(mode: GenerateMode) {
    setError(null);
    setPhase({ kind: "generating", mode });
    setAudioDuration(null);
  }

  function handleSuccess(result: GenerateResponse, resolvedAudioUrl: string) {
    setError(null);
    setPhase({ kind: "playing", result, audioUrl: resolvedAudioUrl });
  }

  function handleError(message: string) {
    setError(message);
    setPhase({ kind: "loading" });
  }

  function handleReset() {
    director.pauseMain();
    setError(null);
    setPhase({ kind: "loading" });
    setAudioDuration(null);
  }

  const busy = phase.kind === "generating";
  const showPlayer = phase.kind === "playing";

  return (
    <section className="mt-12 w-full" aria-labelledby="studio-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="studio-heading"
            className="font-display text-2xl text-[var(--ink)] sm:text-3xl"
          >
            {showPlayer ? "Now playing" : "Generate a show"}
          </h2>
          <p className="mt-2 max-w-xl text-base leading-relaxed text-[var(--muted)]">
            {showPlayer
              ? "Dual-host Cantonese audio with a best-effort script highlight."
              : "Upload notes or paste text. Generation is synchronous and can take tens of seconds — keep this tab open while it runs."}
          </p>
        </div>
        <PhaseBadge phase={phase} />
      </div>

      {!showPlayer ? (
        <GenerateForm
          busy={busy}
          generatingMode={phase.kind === "generating" ? phase.mode : null}
          error={error}
          onGenerating={handleGenerating}
          onSuccess={handleSuccess}
          onError={handleError}
          onDismissError={() => setError(null)}
        />
      ) : (
        <div className="mt-8 grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-start">
          <div className="space-y-6">
            <div className="border border-[var(--accent)]/20 bg-[var(--surface)] px-4 py-5 sm:px-5">
              <dl className="space-y-2 text-sm text-[var(--muted)]">
                <div className="flex flex-wrap gap-x-2">
                  <dt className="font-medium text-[var(--ink)]">Job ID</dt>
                  <dd className="font-mono text-[var(--ink)]">
                    {phase.result.job_id}
                  </dd>
                </div>
                <div className="flex flex-wrap gap-x-2">
                  <dt className="font-medium text-[var(--ink)]">Script lines</dt>
                  <dd>{phase.result.script.length}</dd>
                </div>
              </dl>

              {/* Hidden main track — director owns playback */}
              <audio {...director.audioProps} className="hidden" />

              <div className="mt-5">
                <AudioPlayer
                  state={director.state}
                  onTogglePlay={director.togglePlay}
                  onSeek={director.seek}
                />
              </div>
            </div>

            <button
              type="button"
              onClick={handleReset}
              className="text-sm font-medium text-[var(--accent)] underline-offset-2 hover:underline"
            >
              Generate another
            </button>
          </div>

          <div>
            <h3 className="font-display text-xl text-[var(--ink)]">Script</h3>
            <p className="mt-1 text-sm text-[var(--muted)]">
              Highlight follows cumulative line timing (may drift vs real TTS).
            </p>
            <div className="mt-4">
              <ScriptPanel script={script} activeId={activeScriptId} />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

const EMPTY_SCRIPT: ScriptItem[] = [];

function PhaseBadge({ phase }: { phase: StudioPhase }) {
  const label =
    phase.kind === "loading"
      ? "loading"
      : phase.kind === "generating"
        ? "generating"
        : "playing";

  return (
    <p
      className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]"
      role="status"
      aria-live="polite"
    >
      <span className="mr-2 inline-block h-1.5 w-1.5 rounded-full bg-[var(--accent)] align-middle" />
      {label}
    </p>
  );
}
