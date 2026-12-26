import React from "react";
import { Loader2 } from "lucide-react";

interface BottomBarProps {
  statusLine: string;
  subStatusLine: string;
  summary: string;
  busy: boolean;
  canGenerate: boolean;
  onGenerate: () => void;
}

export const BottomBar: React.FC<BottomBarProps> = ({
  statusLine,
  subStatusLine,
  summary,
  busy,
  canGenerate,
  onGenerate,
}) => {
  return (
    <footer className="flex h-[58px] shrink-0 items-center justify-between border-t border-vs-border bg-vs-panelAlt px-4">
      <div className="min-w-0 pr-4">
        <div className="flex items-center gap-2 text-[12px] text-vs-text">
          <span
            className={`inline-block h-2 w-2 shrink-0 ${
              busy ? "animate-pulse bg-amber-400" : "bg-vs-accent"
            }`}
          />
          <span className="truncate">{statusLine}</span>
        </div>
        <p className="mt-0.5 truncate pl-4 text-[11px] text-vs-textDim">
          {subStatusLine}
        </p>
      </div>

      <div className="flex shrink-0 items-center gap-4">
        <span className="hidden text-[12px] text-vs-textMuted sm:inline">
          {summary}
        </span>
        <button
          type="button"
          disabled={busy || !canGenerate}
          onClick={onGenerate}
          className="vs-btn-accent h-10 min-w-[144px] px-5 text-[13px]"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Generating...</span>
            </>
          ) : (
            <span>Generate speech</span>
          )}
        </button>
      </div>
    </footer>
  );
};
