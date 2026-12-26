import React, { useMemo, useState } from "react";
import { Check, ExternalLink, Loader2, X } from "lucide-react";
import {
  FEATURED_MODELS,
  type FeaturedModelItem,
} from "../data/featuredModels";
import type { ModelRecord } from "../types";
import { api } from "../lib/api";

interface FeaturedModelsModalProps {
  libraryModels: ModelRecord[];
  onClose: () => void;
  onModelAdded: () => Promise<void>;
  onOpenModelLibrary: () => void;
  onOpenCustomDownloader: (repoId?: string) => void;
}

type FeaturedFilter = "all" | "builtin" | "engines" | "commercial";

export const FeaturedModelsModal: React.FC<FeaturedModelsModalProps> = ({
  libraryModels,
  onClose,
  onModelAdded,
  onOpenModelLibrary,
  onOpenCustomDownloader,
}) => {
  const [filter, setFilter] = useState<FeaturedFilter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; repoId?: string } | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    return FEATURED_MODELS.filter((m) => {
      if (filter === "builtin") return m.kind === "builtin";
      if (filter === "engines") return m.kind === "engine";
      if (filter === "commercial") return m.commercialUse;
      return true;
    });
  }, [filter]);

  const isInLibrary = (item: FeaturedModelItem) =>
    libraryModels.some(
      (m) =>
        m.id === item.id ||
        m.repo_id.toLowerCase() === item.repoId.toLowerCase()
    );

  const handleAdd = async (item: FeaturedModelItem) => {
    setBusyId(item.id);
    setError(null);
    setNotice(null);
    try {
      await api.addFeaturedModel({
        id: item.id,
        name: item.name,
        repo_id: item.repoId,
        runtime: item.runtime,
        runs_on: item.runsOn,
        size_bytes: item.sizeBytes,
        size_label: item.sizeLabel,
        licence: item.licence,
        commercial_use: item.commercialUse,
        description: item.description,
        languages_json: JSON.stringify(item.languages),
        speakers_json: JSON.stringify(item.speakers),
      });
      await onModelAdded();
      setNotice({
        text: item.requiresToken
          ? `Added "${item.name}" to your library. It requires a free Hugging Face token to download.`
          : `Added "${item.name}" to your Model Library.`,
        repoId: item.repoId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-[58] flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]">
      <div className="flex h-[670px] max-h-[90vh] w-full max-w-[1040px] flex-col border border-vs-borderStrong bg-vs-bg shadow-2xl">
        {/* Title strip */}
        <div className="flex h-9 items-center justify-between border-b border-vs-border bg-vs-panel px-3">
          <span className="text-[12px] font-medium text-vs-textMuted">
            Featured models
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-vs-textMuted hover:text-vs-text"
            aria-label="Close Featured models"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Header + Filter pills */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-vs-border bg-vs-panel/40 px-6 py-4">
          <div className="min-w-0 max-w-[640px]">
            <h2 className="text-[19px] font-bold tracking-tight text-vs-text">
              Featured models
            </h2>
            <p className="mt-1 text-[12px] leading-relaxed text-vs-textMuted">
              Trending text-to-speech models on Hugging Face. Each licence was checked against the model&rsquo;s Hugging Face metadata. Engine models run via the on-demand Python ROCm sidecar when selected.
            </p>
          </div>

          <div className="flex shrink-0 border border-vs-borderStrong bg-vs-input">
            {(
              [
                ["all", "All"],
                ["builtin", "Built in"],
                ["engines", "Engines"],
                ["commercial", "Commercial use"],
              ] as [FeaturedFilter, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`px-3.5 py-1.5 text-[12px] font-medium transition ${
                  filter === id
                    ? "bg-vs-btnHover text-vs-text"
                    : "text-vs-textMuted hover:bg-vs-btn hover:text-vs-text"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Optional status strip */}
        {(notice || error) && (
          <div className="px-6 pt-3">
            {notice && (
              <div className="flex flex-wrap items-center justify-between gap-2 border border-vs-accent/40 bg-vs-accentSoft/60 px-3 py-2 text-[12px] text-vs-text">
                <span className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-vs-accent" />
                  {notice.text}
                </span>
                {notice.repoId && (
                  <button
                    type="button"
                    onClick={() => onOpenCustomDownloader(notice.repoId)}
                    className="font-semibold text-vs-accent hover:underline"
                  >
                    Download files now →
                  </button>
                )}
              </div>
            )}
            {error && (
              <div className="border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-[12px] text-rose-300">
                {error}
              </div>
            )}
          </div>
        )}

        {/* 2-Column Card Grid */}
        <div className="flex-1 overflow-y-auto px-6 py-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {filtered.map((item) => {
              const added = isInLibrary(item);
              const busy = busyId === item.id;
              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between border border-vs-border bg-vs-panel p-4 transition hover:border-vs-borderStrong"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-[15.5px] font-semibold text-vs-text">
                          {item.name}
                        </h3>
                        <p className="mt-0.5 text-[11.5px] text-vs-textMuted">
                          {item.publisher} · {item.tagline}
                        </p>
                      </div>
                      {item.commercialUse && (
                        <span className="shrink-0 bg-emerald-950/80 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                          Commercial use
                        </span>
                      )}
                    </div>

                    <p className="mt-3 text-[12.5px] leading-relaxed text-vs-text/90">
                      {item.description}
                    </p>

                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      <span
                        className={`px-2 py-0.5 text-[11px] font-medium ${
                          item.kind === "builtin"
                            ? "bg-vs-accentSoft text-vs-accent"
                            : "bg-vs-btn text-vs-textMuted"
                        }`}
                      >
                        {item.kind === "builtin" ? "Built in" : "One-click engine"}
                      </span>
                      <span className="bg-vs-btn px-2 py-0.5 text-[11px] text-vs-textMuted">
                        {item.languageBadge}
                      </span>
                      <span className="bg-vs-btn px-2 py-0.5 font-mono text-[11px] text-vs-textMuted">
                        {item.sizeLabel}
                      </span>
                      <span className="bg-vs-btn px-2 py-0.5 text-[11px] text-vs-textMuted">
                        {item.hardwareBadge}
                      </span>
                      {item.requiresToken && (
                        <span className="bg-amber-950/80 px-2 py-0.5 text-[11px] font-medium text-amber-300">
                          Free token needed
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-3 pt-1">
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={added || busy}
                        onClick={() => void handleAdd(item)}
                        className={
                          added
                            ? "vs-btn min-w-[96px] py-1.5 opacity-60"
                            : "vs-btn-accent min-w-[104px] py-1.5"
                        }
                      >
                        {busy ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Adding...</span>
                          </>
                        ) : added ? (
                          <span>Added</span>
                        ) : (
                          <span>Add model</span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          void api.openExternalUrl(
                            `https://huggingface.co/${item.repoId}`
                          )
                        }
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-vs-accent hover:underline"
                      >
                        <span>Model page</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>

                    {added && (
                      <span className="bg-emerald-950/80 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300">
                        In your library
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="flex h-12 items-center justify-between border-t border-vs-border bg-vs-panel px-6">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenModelLibrary}
              className="vs-btn px-3.5 py-1.5"
            >
              Model Library...
            </button>
            <button
              type="button"
              onClick={() => onOpenCustomDownloader()}
              className="vs-btn px-3.5 py-1.5"
            >
              Custom Hugging Face...
            </button>
          </div>
          <button type="button" onClick={onClose} className="vs-btn px-6 py-1.5">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
