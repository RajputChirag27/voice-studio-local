import React from "react";
import { Loader2 } from "lucide-react";
import type { TtsProgress } from "../types";

interface BottomBarProps {
  statusLine: string;
  subStatusLine: string;
  summary: string;
  busy: boolean;
  canGenerate: boolean;
  progress: TtsProgress | null;
  onGenerate: () => void;
}

export const BottomBar: React.FC<BottomBarProps> = ({
  statusLine,
  subStatusLine,
  summary,
  busy,
  canGenerate,
  progress,
  onGenerate,
}) => {
  const showProgress = progress !== null;
  const pct = showProgress
    ? Math.max(0, Math.min(100, Math.round(progress.percent)))
    : 0;

  return (
    <footer className="flex min-h-[60px] shrink-0 items-center justify-between border-t border-vs-border bg-vs-panelAlt px-4 py-2">
      <div className="min-w-0 flex-1 pr-6">
        <div className="flex items-center gap-2 text-[12px] text-vs-text">
          <span
            className={`inline-block h-2 w-2 shrink-0 ${
              busy ? "animate-pulse bg-amber-400" : "bg-vs-accent"
            }`}
          />
          <span className="truncate">{statusLine}</span>
          {showProgress && (
            <span className="shrink-0 font-mono text-[11px] font-semibold text-vs-accent">
              {pct}%
            </span>
          )}
        </div>
        {showProgress ? (
          <div className="mt-1.5 flex max-w-[560px] items-center gap-2.5 pl-4">
            <div className="h-1.5 flex-1 overflow-hidden border border-vs-border bg-vs-input">
              <div
                className={`h-full bg-vs-accent transition-[width] duration-200 ease-out ${
                  busy && pct < 100 ? "animate-pulse" : ""
                }`}
                style={{ width: `${Math.max(pct, busy ? 2 : 0)}%` }}
              />
            </div>
            <span className="max-w-[240px] truncate text-[10.5px] text-vs-textDim">
              {progress.stage}
            </span>
          </div>
        ) : (
          <p className="mt-0.5 truncate pl-4 text-[11px] text-vs-textDim">
            {subStatusLine}
          </p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-4">
        <span className="hidden text-[12px] text-vs-textMuted sm:inline">
          {summary}
        </span>
        <button
          type="button"
          disabled={busy || !canGenerate}
          onClick={onGenerate}
          className="vs-btn-accent h-10 min-w-[152px] px-5 text-[13px]"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>{showProgress ? `Generating ${pct}%` : "Generating..."}</span>
            </>
          ) : (
            <span>Generate speech</span>
          )}
        </button>
      </div>
    </footer>
  );
};
