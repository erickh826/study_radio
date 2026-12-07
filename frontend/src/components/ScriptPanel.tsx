"use client";

import { useEffect, useRef } from "react";
import { hostDisplayName } from "@/lib/hosts";
import type { ScriptItem } from "@/lib/types";

type ScriptPanelProps = {
  script: ScriptItem[];
  activeId: number | null;
};

export function ScriptPanel({ script, activeId }: ScriptPanelProps) {
  const activeRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    if (!activeRef.current) {
      return;
    }
    activeRef.current.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  }, [activeId]);

  if (script.length === 0) {
    return (
      <p className="text-sm text-[var(--muted)]">No script lines returned.</p>
    );
  }

  return (
    <ol
      className="max-h-[28rem] space-y-1 overflow-y-auto pr-1"
      aria-label="Show script"
    >
      {script.map((item) => {
        const active = item.id === activeId;
        const host = hostDisplayName(item.role);
        return (
          <li
            key={item.id}
            ref={active ? activeRef : undefined}
            aria-current={active ? "true" : undefined}
            className={`border-l-2 px-3 py-2.5 transition-colors duration-200 ${
              active
                ? "border-[var(--accent)] bg-[var(--accent)]/10"
                : "border-transparent hover:bg-[var(--surface)]"
            }`}
          >
            <p
              className={`text-xs font-semibold tracking-wide ${
                active ? "text-[var(--accent)]" : "text-[var(--muted)]"
              }`}
            >
              {host}
            </p>
            <p
              className={`mt-1 text-sm leading-relaxed ${
                active ? "text-[var(--ink)]" : "text-[var(--muted)]"
              }`}
            >
              {item.text}
            </p>
          </li>
        );
      })}
    </ol>
  );
}
