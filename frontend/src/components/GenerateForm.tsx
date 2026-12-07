"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { generate, resolveAudioUrl, upload } from "@/lib/api";
import { ApiError, type GenerateResponse } from "@/lib/types";

type Mode = "upload" | "paste";

type FormState =
  | { kind: "idle" }
  | { kind: "submitting"; mode: Mode }
  | { kind: "success"; result: GenerateResponse; audioUrl: string | null }
  | { kind: "error"; message: string };

const ACCEPTED_TYPES = ".pdf,.txt,application/pdf,text/plain";

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Something went wrong while generating the show.";
}

export function GenerateForm() {
  const courseId = useId();
  const fileId = useId();
  const textId = useId();

  const [mode, setMode] = useState<Mode>("upload");
  const [courseName, setCourseName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [state, setState] = useState<FormState>({ kind: "idle" });

  const busy = state.kind === "submitting";

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) {
      return;
    }

    if (mode === "upload") {
      if (!file) {
        setState({ kind: "error", message: "Choose a PDF or TXT file to upload." });
        return;
      }
      setState({ kind: "submitting", mode: "upload" });
      try {
        const result = await upload(file, courseName);
        setState({
          kind: "success",
          result,
          audioUrl: resolveAudioUrl(result.audio_url),
        });
      } catch (error) {
        setState({ kind: "error", message: errorMessage(error) });
      }
      return;
    }

    const trimmed = text.trim();
    if (!trimmed) {
      setState({ kind: "error", message: "Paste some study notes before generating." });
      return;
    }
    setState({ kind: "submitting", mode: "paste" });
    try {
      const result = await generate(trimmed, courseName);
      setState({
        kind: "success",
        result,
        audioUrl: resolveAudioUrl(result.audio_url),
      });
    } catch (error) {
      setState({ kind: "error", message: errorMessage(error) });
    }
  }

  function resetToIdle() {
    setState({ kind: "idle" });
  }

  return (
    <section className="mt-12 w-full max-w-xl" aria-labelledby="generate-heading">
      <h2
        id="generate-heading"
        className="font-display text-2xl text-[var(--ink)] sm:text-3xl"
      >
        Generate a show
      </h2>
      <p className="mt-2 text-base leading-relaxed text-[var(--muted)]">
        Upload notes or paste text. Generation is synchronous and can take tens
        of seconds — keep this tab open while it runs.
      </p>

      <div
        className="mt-6 flex gap-1 border-b border-[var(--ink)]/10"
        role="tablist"
        aria-label="Input method"
      >
        <ModeTab
          selected={mode === "upload"}
          disabled={busy}
          onSelect={() => {
            setMode("upload");
            if (state.kind === "error" || state.kind === "success") {
              resetToIdle();
            }
          }}
        >
          Upload file
        </ModeTab>
        <ModeTab
          selected={mode === "paste"}
          disabled={busy}
          onSelect={() => {
            setMode("paste");
            if (state.kind === "error" || state.kind === "success") {
              resetToIdle();
            }
          }}
        >
          Paste text
        </ModeTab>
      </div>

      <form className="mt-6 space-y-5" onSubmit={onSubmit} noValidate>
        <div>
          <label
            htmlFor={courseId}
            className="block text-sm font-medium text-[var(--ink)]"
          >
            Course name{" "}
            <span className="font-normal text-[var(--muted)]">(optional)</span>
          </label>
          <input
            id={courseId}
            type="text"
            name="course_name"
            value={courseName}
            onChange={(event) => setCourseName(event.target.value)}
            disabled={busy}
            placeholder="e.g. Marketing 101"
            autoComplete="off"
            className="mt-2 w-full border-0 border-b border-[var(--ink)]/25 bg-transparent px-0 py-2 text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)]/70 focus:border-[var(--accent)] disabled:opacity-60"
          />
        </div>

        {mode === "upload" ? (
          <div>
            <label
              htmlFor={fileId}
              className="block text-sm font-medium text-[var(--ink)]"
            >
              PDF or TXT file
            </label>
            <input
              id={fileId}
              type="file"
              name="file"
              accept={ACCEPTED_TYPES}
              disabled={busy}
              onChange={(event) => {
                const next = event.target.files?.[0] ?? null;
                setFile(next);
                if (state.kind !== "idle") {
                  resetToIdle();
                }
              }}
              className="mt-2 block w-full text-sm text-[var(--muted)] file:mr-4 file:cursor-pointer file:border-0 file:bg-[var(--accent)] file:px-4 file:py-2 file:font-medium file:text-white file:transition hover:file:bg-[var(--accent-deep)] disabled:opacity-60"
            />
            {file ? (
              <p className="mt-2 text-sm text-[var(--muted)]">
                Selected: {file.name} ({formatBytes(file.size)})
              </p>
            ) : null}
          </div>
        ) : (
          <div>
            <label
              htmlFor={textId}
              className="block text-sm font-medium text-[var(--ink)]"
            >
              Study notes
            </label>
            <textarea
              id={textId}
              name="text"
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                if (state.kind !== "idle") {
                  resetToIdle();
                }
              }}
              disabled={busy}
              rows={8}
              placeholder="Paste lecture notes or textbook excerpts…"
              className="mt-2 w-full resize-y border border-[var(--ink)]/15 bg-[var(--surface)] px-3 py-3 text-[var(--ink)] outline-none transition placeholder:text-[var(--muted)]/70 focus:border-[var(--accent)] disabled:opacity-60"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center gap-4 pt-1">
          <button
            type="submit"
            disabled={busy}
            className="bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold tracking-wide text-white transition hover:bg-[var(--accent-deep)] disabled:cursor-wait disabled:opacity-70"
          >
            {busy ? "Generating…" : "Generate show"}
          </button>
          {busy ? (
            <p
              className="text-sm text-[var(--muted)]"
              role="status"
              aria-live="polite"
            >
              Calling the API — script + TTS can take a while. Please wait…
            </p>
          ) : null}
        </div>
      </form>

      {busy ? (
        <div
          className="mt-8 overflow-hidden border border-[var(--accent)]/25 bg-[var(--surface)] px-4 py-5"
          role="status"
          aria-live="polite"
          aria-busy="true"
        >
          <div className="flex items-center gap-3">
            <span
              className="inline-block h-3 w-3 animate-pulse rounded-full bg-[var(--accent)]"
              aria-hidden
            />
            <p className="font-medium text-[var(--ink)]">
              Generating Cantonese radio show…
            </p>
          </div>
          <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
            {state.mode === "upload"
              ? "Uploading your file, drafting the dual-host script, then synthesizing audio."
              : "Drafting the dual-host script from your paste, then synthesizing audio."}{" "}
            This request stays open until the backend finishes — often 30–90
            seconds.
          </p>
          <div
            className="mt-4 h-1 w-full overflow-hidden bg-[var(--ink)]/10"
            aria-hidden
          >
            <div className="h-full w-1/3 animate-[shimmer_1.4s_ease-in-out_infinite] bg-[var(--accent)]" />
          </div>
        </div>
      ) : null}

      {state.kind === "error" ? (
        <div
          className="mt-8 border border-rose-500/30 bg-rose-50/80 px-4 py-4 text-[var(--ink)]"
          role="alert"
        >
          <p className="font-medium text-rose-800">Generation failed</p>
          <p className="mt-1 text-sm leading-relaxed text-rose-900/80">
            {state.message}
          </p>
          <button
            type="button"
            onClick={resetToIdle}
            className="mt-3 text-sm font-medium text-[var(--accent)] underline-offset-2 hover:underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      {state.kind === "success" ? (
        <div
          className="mt-8 border border-[var(--accent)]/20 bg-[var(--surface)] px-4 py-5"
          role="status"
          aria-live="polite"
        >
          <p className="font-medium text-[var(--ink)]">Show ready</p>
          <dl className="mt-3 space-y-2 text-sm text-[var(--muted)]">
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-medium text-[var(--ink)]">Job ID</dt>
              <dd className="font-mono text-[var(--ink)]">{state.result.job_id}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-medium text-[var(--ink)]">Script lines</dt>
              <dd>{state.result.script.length}</dd>
            </div>
            <div className="flex flex-wrap gap-x-2">
              <dt className="font-medium text-[var(--ink)]">Status</dt>
              <dd>{state.result.status}</dd>
            </div>
            <div className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-2">
              <dt className="font-medium text-[var(--ink)]">Audio URL</dt>
              <dd className="break-all">
                {state.audioUrl ? (
                  <a
                    href={state.audioUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--accent)] underline-offset-2 hover:underline"
                  >
                    {state.audioUrl}
                  </a>
                ) : (
                  <span>Not returned by API</span>
                )}
              </dd>
            </div>
          </dl>
          <p className="mt-4 text-sm text-[var(--muted)]">
            Open the audio link to listen. In-app player lands in the next step.
          </p>
          <button
            type="button"
            onClick={resetToIdle}
            className="mt-3 text-sm font-medium text-[var(--accent)] underline-offset-2 hover:underline"
          >
            Generate another
          </button>
        </div>
      ) : null}
    </section>
  );
}

function ModeTab({
  selected,
  disabled,
  onSelect,
  children,
}: {
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium transition disabled:opacity-60 ${
        selected
          ? "border-[var(--accent)] text-[var(--ink)]"
          : "border-transparent text-[var(--muted)] hover:text-[var(--ink)]"
      }`}
    >
      {children}
    </button>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
