"use client";

import type { AudioDirectorState } from "@/hooks/useAudioDirector";

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

type AudioPlayerProps = {
  state: AudioDirectorState;
  onTogglePlay: () => void;
  onSeek: (time: number) => void;
  disabled?: boolean;
};

export function AudioPlayer({
  state,
  onTogglePlay,
  onSeek,
  disabled = false,
}: AudioPlayerProps) {
  const { currentTime, duration, playing, ready, inserting, error } = state;
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;
  const controlsDisabled = disabled || !ready || inserting;

  return (
    <div className="w-full" aria-label="Show player">
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={onTogglePlay}
          disabled={controlsDisabled}
          className="min-w-[5.5rem] bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold tracking-wide text-white transition hover:bg-[var(--accent-deep)] disabled:cursor-not-allowed disabled:opacity-50"
          aria-label={playing ? "Pause" : "Play"}
        >
          {playing ? "Pause" : "Play"}
        </button>
        <p className="font-mono text-sm tabular-nums text-[var(--muted)]">
          <span className="text-[var(--ink)]">{formatTime(currentTime)}</span>
          <span className="mx-1 opacity-50">/</span>
          <span>{formatTime(duration)}</span>
        </p>
        {inserting ? (
          <p className="text-sm text-[var(--muted)]" role="status">
            主持人答緊你…
          </p>
        ) : null}
        {!ready && !error ? (
          <p className="text-sm text-[var(--muted)]" role="status">
            Loading audio…
          </p>
        ) : null}
      </div>

      <label className="mt-4 block">
        <span className="sr-only">Seek</span>
        <input
          type="range"
          min={0}
          max={duration > 0 ? duration : 1}
          step={0.05}
          value={duration > 0 ? currentTime : 0}
          disabled={controlsDisabled}
          onChange={(event) => onSeek(Number(event.target.value))}
          className="player-seek w-full accent-[var(--accent)] disabled:opacity-50"
          aria-valuemin={0}
          aria-valuemax={duration > 0 ? duration : 1}
          aria-valuenow={currentTime}
          aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
        />
      </label>

      <div
        className="mt-1 h-1 w-full overflow-hidden bg-[var(--ink)]/10"
        aria-hidden
      >
        <div
          className="h-full bg-[var(--accent)] transition-[width] duration-100 ease-linear"
          style={{ width: `${progress * 100}%` }}
        />
      </div>

      {error ? (
        <p className="mt-3 text-sm text-rose-800" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
