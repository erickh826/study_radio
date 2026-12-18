"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ask, resolveAudioUrl } from "@/lib/api";
import { insertBoundaryTime, type ScriptCue } from "@/lib/script-timing";
import { ApiError } from "@/lib/types";

export type AskFlowStatus =
  | "idle"
  | "waiting"
  | "arming"
  | "inserting"
  | "done"
  | "error";

export interface AskFlowState {
  status: AskFlowStatus;
  /** Latest answer text to show under the player (optional UX). */
  answerText: string | null;
  /** Status / error copy for the ask panel. */
  message: string | null;
}

const IDLE: AskFlowState = {
  status: "idle",
  answerText: null,
  message: null,
};

const WAITING_COPY = "主持人正在睇你嘅問題…";
const ARMING_COPY = "等到呢句講完先答你…";
const INSERTING_COPY = "主持人答緊你…";

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return "Ask failed. Try again after this line.";
}

export interface UseAskFlowOptions {
  jobId: string | null;
  cues: ScriptCue[];
  getCurrentTime: () => number;
  getActiveScriptId: () => number | null;
  playClip: (url: string) => Promise<void>;
}

/**
 * Phase 2 ask director: submit while main plays → wait for clip → wait for
 * current/hinted line end → pauseMain → playClip → resumeMain (inside playClip).
 */
export function useAskFlow({
  jobId,
  cues,
  getCurrentTime,
  getActiveScriptId,
  playClip,
}: UseAskFlowOptions) {
  const [state, setState] = useState<AskFlowState>(IDLE);
  const generationRef = useRef(0);
  const armingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearArmingTimer = useCallback(() => {
    if (armingTimerRef.current != null) {
      clearInterval(armingTimerRef.current);
      armingTimerRef.current = null;
    }
  }, []);

  const reset = useCallback(() => {
    generationRef.current += 1;
    clearArmingTimer();
    setState(IDLE);
  }, [clearArmingTimer]);

  useEffect(() => () => clearArmingTimer(), [clearArmingTimer]);

  const busy =
    state.status === "waiting" ||
    state.status === "arming" ||
    state.status === "inserting";

  const runInsert = useCallback(
    async (clipUrl: string, answerText: string, gen: number) => {
      if (gen !== generationRef.current) {
        return;
      }
      setState({
        status: "inserting",
        answerText,
        message: INSERTING_COPY,
      });
      try {
        await playClip(clipUrl);
      } catch (error) {
        if (gen !== generationRef.current) {
          return;
        }
        setState({
          status: "error",
          answerText,
          message: errorMessage(error),
        });
        return;
      }
      if (gen !== generationRef.current) {
        return;
      }
      setState({
        status: "done",
        answerText,
        message: null,
      });
    },
    [playClip],
  );

  const armAtBoundary = useCallback(
    (
      clipUrl: string,
      answerText: string,
      insertAfterId: number | null | undefined,
      gen: number,
    ) => {
      const boundary = insertBoundaryTime(
        cues,
        getCurrentTime(),
        insertAfterId,
      );
      const epsilon = 0.08;

      if (getCurrentTime() >= boundary - epsilon) {
        void runInsert(clipUrl, answerText, gen);
        return;
      }

      setState({
        status: "arming",
        answerText,
        message: ARMING_COPY,
      });

      clearArmingTimer();
      armingTimerRef.current = setInterval(() => {
        if (gen !== generationRef.current) {
          clearArmingTimer();
          return;
        }
        if (getCurrentTime() >= boundary - epsilon) {
          clearArmingTimer();
          void runInsert(clipUrl, answerText, gen);
        }
      }, 50);
    },
    [cues, getCurrentTime, clearArmingTimer, runInsert],
  );

  const submit = useCallback(
    async (question: string) => {
      const trimmed = question.trim();
      if (!trimmed || !jobId || busy) {
        return;
      }

      const gen = ++generationRef.current;
      clearArmingTimer();

      const currentTime = getCurrentTime();
      const currentScriptId = getActiveScriptId();

      setState({
        status: "waiting",
        answerText: null,
        message: WAITING_COPY,
      });

      try {
        const response = await ask({
          job_id: jobId,
          question: trimmed,
          current_script_id: currentScriptId,
          current_time_sec: currentTime,
        });

        if (gen !== generationRef.current) {
          return;
        }

        const clipUrl = resolveAudioUrl(response.clip_url);
        const answerText =
          response.answer_text?.trim() ||
          response.text?.trim() ||
          null;

        if (!clipUrl) {
          setState({
            status: "error",
            answerText,
            message: "No answer clip was returned.",
          });
          return;
        }

        armAtBoundary(
          clipUrl,
          answerText ?? "",
          response.insert_after_script_id,
          gen,
        );
      } catch (error) {
        if (gen !== generationRef.current) {
          return;
        }
        setState({
          status: "error",
          answerText: null,
          message: errorMessage(error),
        });
      }
    },
    [
      jobId,
      busy,
      clearArmingTimer,
      getCurrentTime,
      getActiveScriptId,
      armAtBoundary,
    ],
  );

  return {
    state,
    busy,
    submit,
    reset,
  };
}
