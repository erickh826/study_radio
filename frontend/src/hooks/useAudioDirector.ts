"use client";

import {
  useCallback,
  useImperativeHandle,
  useRef,
  useState,
  type Ref,
} from "react";

/**
 * Extensible director API for Phase 2 insert playback.
 * Step 3 wires main-track controls; `playClip` is available for Step 6.
 */
export interface AudioDirectorHandle {
  getCurrentTime: () => number;
  pauseMain: () => void;
  resumeMain: (from?: number) => void;
  /** Phase 2: pause main, play insertion clip, then resume. */
  playClip: (url: string) => Promise<void>;
}

export interface AudioDirectorState {
  currentTime: number;
  duration: number;
  playing: boolean;
  ready: boolean;
  /** True while an insertion clip is playing (Phase 2). */
  inserting: boolean;
  error: string | null;
}

const INITIAL_STATE: AudioDirectorState = {
  currentTime: 0,
  duration: 0,
  playing: false,
  ready: false,
  inserting: false,
  error: null,
};

export interface UseAudioDirectorOptions {
  src: string | null;
  /** Optional imperative handle for parent / future Q&A director. */
  directorRef?: Ref<AudioDirectorHandle | null>;
  onDurationChange?: (duration: number) => void;
}

export function useAudioDirector({
  src,
  directorRef,
  onDurationChange,
}: UseAudioDirectorOptions) {
  const mainRef = useRef<HTMLAudioElement | null>(null);
  const clipRef = useRef<HTMLAudioElement | null>(null);
  const resumeAtRef = useRef<number | null>(null);

  const [state, setState] = useState<AudioDirectorState>(INITIAL_STATE);
  const [trackedSrc, setTrackedSrc] = useState(src);

  // Reset playback state when the main track URL changes (render-time adjust).
  if (src !== trackedSrc) {
    setTrackedSrc(src);
    setState(INITIAL_STATE);
  }

  const getCurrentTime = useCallback(() => {
    return mainRef.current?.currentTime ?? 0;
  }, []);

  const pauseMain = useCallback(() => {
    const el = mainRef.current;
    if (!el) {
      return;
    }
    el.pause();
    setState((prev) => ({ ...prev, playing: false }));
  }, []);

  const resumeMain = useCallback((from?: number) => {
    const el = mainRef.current;
    if (!el) {
      return;
    }
    if (typeof from === "number" && Number.isFinite(from)) {
      el.currentTime = Math.max(0, from);
    }
    void el.play().catch(() => {
      setState((prev) => ({
        ...prev,
        playing: false,
        error: "Playback was blocked. Press play to continue.",
      }));
    });
  }, []);

  const playClip = useCallback(
    async (url: string) => {
      const main = mainRef.current;
      if (!main || !url) {
        return;
      }
      // T1: pause at sentence boundary (caller waits for cue end first).
      resumeAtRef.current = main.currentTime;
      main.pause();
      setState((prev) => ({
        ...prev,
        playing: false,
        inserting: true,
        error: null,
      }));

      let clip = clipRef.current;
      if (!clip) {
        clip = new Audio();
        clipRef.current = clip;
      }
      clip.pause();
      clip.src = url;
      try {
        await clip.play();
        await new Promise<void>((resolve) => {
          const done = () => {
            clip?.removeEventListener("ended", done);
            clip?.removeEventListener("error", done);
            resolve();
          };
          clip?.addEventListener("ended", done);
          clip?.addEventListener("error", done);
        });
      } catch {
        setState((prev) => ({
          ...prev,
          inserting: false,
          error: "Could not play the answer clip.",
        }));
      }

      const resumeFrom = resumeAtRef.current ?? 0;
      resumeAtRef.current = null;
      setState((prev) => ({ ...prev, inserting: false }));
      resumeMain(resumeFrom);
    },
    [resumeMain],
  );

  useImperativeHandle(
    directorRef,
    () => ({
      getCurrentTime,
      pauseMain,
      resumeMain,
      playClip,
    }),
    [getCurrentTime, pauseMain, resumeMain, playClip],
  );

  const bindMainRef = useCallback((el: HTMLAudioElement | null) => {
    mainRef.current = el;
  }, []);

  const onLoadedMetadata = useCallback(() => {
    const el = mainRef.current;
    if (!el) {
      return;
    }
    const duration = Number.isFinite(el.duration) ? el.duration : 0;
    setState((prev) => ({ ...prev, duration, ready: true, error: null }));
    onDurationChange?.(duration);
  }, [onDurationChange]);

  const onTimeUpdateNative = useCallback(() => {
    const el = mainRef.current;
    if (!el) {
      return;
    }
    const currentTime = el.currentTime;
    setState((prev) =>
      prev.currentTime === currentTime ? prev : { ...prev, currentTime },
    );
  }, []);

  const onPlay = useCallback(() => {
    setState((prev) => ({ ...prev, playing: true, error: null }));
  }, []);

  const onPause = useCallback(() => {
    setState((prev) => ({ ...prev, playing: false }));
  }, []);

  const onEnded = useCallback(() => {
    setState((prev) => ({ ...prev, playing: false }));
  }, []);

  const onError = useCallback(() => {
    setState((prev) => ({
      ...prev,
      ready: false,
      playing: false,
      error: "Could not load audio. Check the API URL and CORS.",
    }));
  }, []);

  const togglePlay = useCallback(() => {
    const el = mainRef.current;
    if (!el) {
      return;
    }
    if (el.paused) {
      resumeMain();
    } else {
      pauseMain();
    }
  }, [pauseMain, resumeMain]);

  const seek = useCallback((time: number) => {
    const el = mainRef.current;
    if (!el) {
      return;
    }
    const next = Math.min(
      Math.max(0, time),
      Number.isFinite(el.duration) ? el.duration : time,
    );
    el.currentTime = next;
    setState((prev) => ({ ...prev, currentTime: next }));
  }, []);

  return {
    state,
    audioProps: {
      ref: bindMainRef,
      src: src ?? undefined,
      preload: "metadata" as const,
      onLoadedMetadata,
      onTimeUpdate: onTimeUpdateNative,
      onPlay,
      onPause,
      onEnded,
      onError,
    },
    togglePlay,
    seek,
    pauseMain,
    resumeMain,
    getCurrentTime,
    playClip,
  };
}
