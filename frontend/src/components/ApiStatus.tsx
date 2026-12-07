"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL, health } from "@/lib/api";
import type { HealthResponse } from "@/lib/types";

type StatusState =
  | { kind: "loading" }
  | { kind: "ok"; data: HealthResponse }
  | { kind: "down"; message: string };

export function ApiStatus() {
  const [state, setState] = useState<StatusState>({ kind: "loading" });

  useEffect(() => {
    let cancelled = false;

    async function check() {
      try {
        const data = await health();
        if (!cancelled) {
          setState({ kind: "ok", data });
        }
      } catch (error) {
        if (!cancelled) {
          setState({
            kind: "down",
            message:
              error instanceof Error ? error.message : "Unable to reach API",
          });
        }
      }
    }

    void check();
    return () => {
      cancelled = true;
    };
  }, []);

  const indicatorClass =
    state.kind === "ok"
      ? "bg-emerald-500"
      : state.kind === "down"
        ? "bg-rose-500"
        : "bg-amber-400 animate-pulse";

  const label =
    state.kind === "ok"
      ? "API online"
      : state.kind === "down"
        ? "API offline"
        : "Checking API…";

  return (
    <div className="mt-10 max-w-md text-left">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-[var(--muted)]">
        API status
      </p>
      <div className="mt-3 flex items-center gap-3">
        <span
          className={`inline-block h-3 w-3 rounded-full ${indicatorClass}`}
          aria-hidden
        />
        <span className="text-lg font-medium text-[var(--ink)]">{label}</span>
      </div>
      <p className="mt-2 text-sm text-[var(--muted)]">
        {API_BASE_URL}
        {state.kind === "ok" && state.data.llm_provider
          ? ` · LLM ${state.data.llm_provider}`
          : null}
        {state.kind === "ok" && state.data.tts_provider
          ? ` · TTS ${state.data.tts_provider}`
          : null}
        {state.kind === "down" ? ` · ${state.message}` : null}
      </p>
    </div>
  );
}
