import React, { useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import type { PronunciationEntry } from "../types";

interface PronunciationModalProps {
  entries: PronunciationEntry[];
  onSave: (entries: PronunciationEntry[]) => Promise<void>;
  onClose: () => void;
}

export const PronunciationModal: React.FC<PronunciationModalProps> = ({
  entries,
  onSave,
  onClose,
}) => {
  const [word, setWord] = useState("");
  const [replacement, setReplacement] = useState("");

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!word.trim() || !replacement.trim()) return;
    const next = [
      ...entries.filter((x) => x.word.toLowerCase() !== word.trim().toLowerCase()),
      { word: word.trim(), replacement: replacement.trim() },
    ];
    await onSave(next);
    setWord("");
    setReplacement("");
  };

  const handleRemove = async (target: string) => {
    await onSave(entries.filter((x) => x.word !== target));
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[82vh] w-full max-w-[560px] flex-col border border-vs-borderStrong bg-vs-bg shadow-2xl">
        <div className="flex h-10 items-center justify-between border-b border-vs-border bg-vs-panel px-4">
          <span className="text-[13px] font-semibold text-vs-text">
            Pronunciation Dictionary
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-vs-textMuted hover:text-vs-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleAdd} className="flex gap-2 border-b border-vs-border p-4">
          <input
            value={word}
            onChange={(e) => setWord(e.target.value)}
            placeholder="Word (e.g. ROCm)"
            className="vs-input flex-1"
          />
          <input
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            placeholder="Speak as (e.g. rock M)"
            className="vs-input flex-1"
          />
          <button type="submit" className="vs-btn-accent px-3.5 py-1.5">
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>
        </form>

        <div className="flex-1 space-y-1.5 overflow-y-auto p-4">
          {entries.length === 0 ? (
            <p className="py-8 text-center text-[12px] text-vs-textDim">
              No custom pronunciations yet. Entries are applied automatically before generating speech.
            </p>
          ) : (
            entries.map((entry) => (
              <div
                key={entry.word}
                className="flex items-center justify-between border border-vs-border bg-vs-panel px-3 py-2 text-[12.5px]"
              >
                <div className="font-mono">
                  <span className="text-vs-text">{entry.word}</span>
                  <span className="mx-2 text-vs-textDim">→</span>
                  <span className="text-vs-accent">{entry.replacement}</span>
                </div>
                <button
                  type="button"
                  onClick={() => void handleRemove(entry.word)}
                  className="p-1 text-vs-textMuted hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex h-12 items-center justify-end border-t border-vs-border bg-vs-panel px-4">
          <button type="button" onClick={onClose} className="vs-btn px-5 py-1.5">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
