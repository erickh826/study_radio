"use client";

import { useId, useState, type FormEvent } from "react";
import type { AskFlowState } from "@/hooks/useAskFlow";

type AskPanelProps = {
  state: AskFlowState;
  busy: boolean;
  disabled?: boolean;
  onSubmit: (question: string) => void | Promise<void>;
};

export function AskPanel({
  state,
  busy,
  disabled = false,
  onSubmit,
}: AskPanelProps) {
  const inputId = useId();
  const [question, setQuestion] = useState("");
  const locked = busy || disabled;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked || !question.trim()) {
      return;
    }
    const next = question.trim();
    setQuestion("");
    await onSubmit(next);
  }

  return (
    <div className="border border-[var(--accent)]/20 bg-[var(--surface)] px-4 py-5 sm:px-5">
      <h3 className="font-display text-xl text-[var(--ink)]">Ask mid-show</h3>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Submit while the show plays. Main audio keeps going until the current
        line ends, then the host answers and resumes.
      </p>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <label htmlFor={inputId} className="sr-only">
          Your question
        </label>
        <textarea
          id={inputId}
          rows={2}
          value={question}
          onChange={(event) => setQuestion(event.target.value)}
          disabled={locked}
          placeholder="例如：咩係 ROI？"
          className="w-full resize-y border border-[var(--ink)]/15 bg-white/70 px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--muted)]/70 focus:border-[var(--accent)] focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
        />
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={locked || !question.trim()}
            className="bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold tracking-wide text-white transition hover:bg-[var(--accent-deep)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Waiting…" : "Ask"}
          </button>
          {state.message ? (
            <p
              className={
                state.status === "error"
                  ? "text-sm text-rose-800"
                  : "text-sm text-[var(--muted)]"
              }
              role={state.status === "error" ? "alert" : "status"}
              aria-live="polite"
            >
              {state.message}
            </p>
          ) : null}
        </div>
      </form>

      {state.answerText ? (
        <div className="mt-5 border-t border-[var(--ink)]/10 pt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--muted)]">
            Host answer
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink)]">
            {state.answerText}
          </p>
        </div>
      ) : null}
    </div>
  );
}
