import React, { useMemo, useState } from "react";
import {
  AudioWaveform,
  CheckCircle2,
  ChevronDown,
  ExternalLink,
  FolderOpen,
  Loader2,
  X,
} from "lucide-react";
import type { HfDownloadProgress, ModelRecord } from "../types";
import { api, formatBytes, formatEta, formatSpeed } from "../lib/api";

interface ModelLibraryModalProps {
  models: ModelRecord[];
  modelsDir: string;
  selectedModelId: string;
  downloadProgress: Record<string, HfDownloadProgress>;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  onOpenFeaturedModels: () => void;
  onOpenCustomModels: (initialRepoId?: string) => void;
  onOpenSettings: () => void;
  onSelectForStudio: (model: ModelRecord) => void;
}

type FilterTab = "all" | "installed" | "builtin" | "custom";

export const ModelLibraryModal: React.FC<ModelLibraryModalProps> = ({
  models,
  modelsDir,
  selectedModelId,
  downloadProgress,
  onClose,
  onRefresh,
  onOpenFeaturedModels,
  onOpenCustomModels,
  onOpenSettings,
  onSelectForStudio,
}) => {
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<FilterTab>("all");
  const [focusedId, setFocusedId] = useState<string>(
    selectedModelId || models[0]?.id || ""
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return models.filter((m) => {
      if (tab === "installed" && !m.installed) return false;
      if (tab === "builtin" && m.category !== "builtin") return false;
      if (tab === "custom" && m.category !== "custom") return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.repo_id.toLowerCase().includes(q) ||
        m.languages_json.toLowerCase().includes(q) ||
        m.runs_on.toLowerCase().includes(q)
      );
    });
  }, [models, search, tab]);

  const active =
    filtered.find((m) => m.id === focusedId) ?? filtered[0] ?? null;
  const installedCount = models.filter((m) => m.installed).length;
  const activeProgress = active ? downloadProgress[active.repo_id] : undefined;

  const handleDownloadCatalog = async (model: ModelRecord) => {
    setBusyId(model.id);
    setError(null);
    setNotice(`Inspecting ${model.repo_id} on Hugging Face...`);
    try {
      const inspection = await api.inspectHfRepo(model.repo_id);
      let selectedFiles = inspection.files.filter((f) => f.recommended);
      // Avoid downloading duplicate variants or all 66 languages on one-click install
      if (model.id === "piper-en-ljspeech") {
        const lj = selectedFiles.filter((f) =>
          f.path.toLowerCase().includes("en/en_us/ljspeech/medium/")
        );
        if (lj.length > 0) selectedFiles = lj;
      } else if (model.id === "kokoro-82m-onnx") {
        // Fetch onnx/model.onnx + config/tokenizer + all lightweight voice .bin files (~28 MB), skipping duplicate quantized .onnx variants
        const scoped = selectedFiles.filter((f) => {
          const p = f.path.toLowerCase();
          if (
            p === "onnx/model.onnx" ||
            p === "config.json" ||
            p === "tokenizer.json" ||
            p === "tokenizer_config.json"
          ) {
            return true;
          }
          return p.startsWith("voices/") && p.endsWith(".bin");
        });
        if (scoped.length > 0) selectedFiles = scoped;
      }
      if (selectedFiles.length === 0) {
        throw new Error(
          `No recommended model files detected in '${model.repo_id}'. Use 'Choose files' to pick files manually.`
        );
      }
      const totalSelected = selectedFiles.reduce((acc, f) => acc + f.size, 0);
      setNotice(
        `Downloading ${selectedFiles.length} file(s) (${formatBytes(totalSelected)})...`
      );
      await api.downloadHfFiles({
        repo_id: model.repo_id,
        files: selectedFiles,
        register_as_custom: model.category === "custom",
        model_id: model.id,
        model_name: model.name,
        licence: model.licence,
        detected_runtime: model.runtime,
      });
      await onRefresh();
      setNotice(`Installed ${model.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setNotice(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleVerify = async (model: ModelRecord) => {
    setBusyId(model.id);
    setError(null);
    setNotice(null);
    try {
      const res = await api.verifyModelFiles(model.id);
      if (res.valid) {
        setNotice(`Verified ${res.checked_files} file(s) — all intact.`);
      } else {
        setError(
          `Missing ${res.missing_files.length} file(s): ${res.missing_files.slice(0, 3).join(", ")}`
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (model: ModelRecord) => {
    setBusyId(model.id);
    setError(null);
    setNotice(null);
    try {
      await api.removeModel(model.id);
      await onRefresh();
      setNotice(`Removed ${model.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="flex h-[680px] max-h-[90vh] w-full max-w-[1060px] flex-col border border-vs-borderStrong bg-vs-bg shadow-2xl">
        {/* Modal Title Strip */}
        <div className="flex h-9 items-center justify-between border-b border-vs-border bg-vs-panel px-3">
          <span className="text-[12px] font-medium text-vs-textMuted">
            Model Library
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-vs-textMuted hover:text-vs-text"
            aria-label="Close Model Library"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-vs-border bg-vs-panel/60 px-6 py-4">
          <div className="flex items-center gap-4">
            <div className="flex h-11 w-11 items-center justify-center border border-vs-borderStrong bg-vs-input text-vs-accent">
              <AudioWaveform className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-[20px] font-bold tracking-tight text-vs-text">
                Model Library
              </h2>
              <p className="text-[12.5px] text-vs-textMuted">
                Download voices once, then create speech offline on this PC.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenFeaturedModels}
              className="vs-btn px-4 py-2"
            >
              Featured models
            </button>

            <button
              type="button"
              onClick={() => onOpenCustomModels()}
              className="vs-btn-accent px-5 py-2"
            >
              Custom models
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                className="vs-btn px-3.5 py-2"
              >
                <span>More</span>
                <ChevronDown className="h-3.5 w-3.5" />
              </button>
              {moreOpen && (
                <div className="absolute right-0 top-10 z-20 w-48 border border-vs-borderStrong bg-vs-panel py-1 shadow-xl">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      void onRefresh();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs text-vs-text hover:bg-vs-btn"
                  >
                    Refresh list
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      void api.revealInExplorer(modelsDir);
                    }}
                    className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-xs text-vs-text hover:bg-vs-btn"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Open models folder
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      onOpenSettings();
                    }}
                    className="w-full px-3 py-1.5 text-left text-xs text-vs-text hover:bg-vs-btn"
                  >
                    ROCm sidecar settings
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="px-6 pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search models, voices or languages"
              className="vs-input flex-1"
            />
            <div className="flex shrink-0 border border-vs-borderStrong bg-vs-input">
              {(
                [
                  ["all", "All"],
                  ["installed", "Installed"],
                  ["builtin", "Built in"],
                  ["custom", "Custom"],
                ] as [FilterTab, string][]
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`px-3.5 py-1.5 text-[12px] font-medium transition ${
                    tab === id
                      ? "bg-vs-accentSoft text-vs-text"
                      : "text-vs-textMuted hover:bg-vs-btn hover:text-vs-text"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="mt-2 text-[11.5px] text-vs-textDim">
            {filtered.length} of {models.length} models shown · {installedCount} installed
          </p>
        </div>

        {/* Split Content */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 px-6 py-3 md:grid-cols-12">
          {/* Table */}
          <div className="flex min-h-0 flex-col border border-vs-border bg-vs-panelAlt md:col-span-7">
            <div className="grid grid-cols-12 border-b border-vs-border px-3 py-2 text-[11.5px] font-medium text-vs-textDim">
              <div className="col-span-5">Model</div>
              <div className="col-span-3">Runs on</div>
              <div className="col-span-2 text-right">Size</div>
              <div className="col-span-2 text-right">Status</div>
            </div>
            <div className="flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="p-8 text-center text-xs text-vs-textDim">
                  No models match this filter. Click &ldquo;Custom models&rdquo; to add any Hugging Face repository.
                </div>
              ) : (
                filtered.map((m) => {
                  const selected = active?.id === m.id;
                  const dl = downloadProgress[m.repo_id];
                  const isDownloading = dl?.status === "downloading";
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setFocusedId(m.id);
                        setNotice(null);
                        setError(null);
                      }}
                      className={`grid w-full grid-cols-12 items-center border-b border-vs-border/40 px-3 py-2.5 text-left text-[12.5px] transition ${
                        selected
                          ? "bg-vs-accentSoft text-vs-text"
                          : "text-vs-text hover:bg-vs-btn/60"
                      }`}
                    >
                      <div className="col-span-5 truncate pr-2 font-medium">
                        {m.name}
                      </div>
                      <div
                        className={`col-span-3 truncate pr-2 text-[12px] ${
                          selected ? "text-vs-accent" : "text-vs-textMuted"
                        }`}
                      >
                        {m.runs_on}
                      </div>
                      <div className="col-span-2 pr-2 text-right font-mono text-[12px] text-vs-textMuted">
                        {m.size_label}
                      </div>
                      <div
                        className={`col-span-2 text-right text-[12px] ${
                          m.installed
                            ? "text-vs-accent"
                            : isDownloading
                              ? "text-amber-300"
                              : "text-vs-textMuted"
                        }`}
                      >
                        {isDownloading
                          ? `${Math.round(dl.percent)}%`
                          : m.installed
                            ? "Installed"
                            : "Not installed"}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Detail Card */}
          <div className="flex min-h-0 flex-col overflow-y-auto border border-vs-border bg-vs-panel p-5 md:col-span-5">
            {active ? (
              <>
                <h3 className="text-[16px] font-semibold text-vs-text">
                  {active.name}
                </h3>
                <p className="mt-1 text-[12px] text-vs-textMuted">
                  {active.description}
                </p>

                <div className="mt-3 flex flex-wrap gap-1.5">
                  <span
                    className={`px-2 py-0.5 text-[11px] font-medium ${
                      active.installed
                        ? "bg-vs-accentSoft text-vs-accent"
                        : "bg-vs-btn text-vs-textMuted"
                    }`}
                  >
                    {active.installed ? "Installed" : "Not installed"}
                  </span>
                  {active.commercial_use && (
                    <span className="bg-emerald-950/70 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                      Commercial use
                    </span>
                  )}
                  <span className="bg-vs-accentSoft/80 px-2 py-0.5 text-[11px] font-medium text-vs-accent">
                    {active.runtime === "pytorch"
                      ? "ROCm sidecar"
                      : active.runtime === "onnx"
                        ? "Rust ONNX / DirectML"
                        : "Runs in the app"}
                  </span>
                </div>

                <dl className="mt-4 grid grid-cols-3 gap-y-2 text-[12px]">
                  <dt className="text-vs-textDim">Runs on</dt>
                  <dd className="col-span-2 text-vs-text">{active.runs_on}</dd>
                  <dt className="text-vs-textDim">Download</dt>
                  <dd className="col-span-2 font-mono text-vs-text">
                    {active.size_label}
                  </dd>
                  <dt className="text-vs-textDim">Licence</dt>
                  <dd className="col-span-2 text-vs-text">{active.licence}</dd>
                  <dt className="text-vs-textDim">Repo</dt>
                  <dd className="col-span-2 truncate font-mono text-[11px] text-vs-textMuted">
                    {active.repo_id}
                  </dd>
                </dl>

                {/* Live Download Progress with Speed & ETA */}
                {activeProgress && activeProgress.status === "downloading" && (
                  <div className="mt-4 border border-vs-borderStrong bg-vs-input p-2.5">
                    <div className="mb-1 flex items-center justify-between text-[11px]">
                      <span className="truncate pr-2 font-mono text-vs-textMuted">
                        {activeProgress.file} ({activeProgress.file_index}/
                        {activeProgress.total_files})
                      </span>
                      <span className="shrink-0 font-mono text-vs-accent">
                        {activeProgress.percent.toFixed(1)}%
                      </span>
                    </div>
                    <div className="h-2 w-full bg-vs-border">
                      <div
                        className="h-full bg-vs-accent transition-all"
                        style={{ width: `${Math.min(100, activeProgress.percent)}%` }}
                      />
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-vs-textDim">
                      <span>
                        {formatBytes(activeProgress.downloaded_bytes)} /{" "}
                        {formatBytes(activeProgress.total_bytes)}
                      </span>
                      <span style={{ color: "var(--vs-secondary)" }}>
                        {formatSpeed(activeProgress.speed_bps)}
                        {activeProgress.eta_sec > 0
                          ? ` · ETA ${formatEta(activeProgress.eta_sec)}`
                          : ""}
                      </span>
                    </div>
                  </div>
                )}

                {/* Actions */}
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {!active.installed ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === active.id}
                        onClick={() => handleDownloadCatalog(active)}
                        className="vs-btn-accent px-4 py-1.5"
                      >
                        {busyId === active.id ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            <span>Downloading...</span>
                          </>
                        ) : (
                          <span>Download</span>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCustomModels(active.repo_id)}
                        className="vs-btn px-3 py-1.5"
                      >
                        Choose files
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          onSelectForStudio(active);
                          onClose();
                        }}
                        className="vs-btn-accent px-3.5 py-1.5"
                      >
                        Use in Studio
                      </button>
                      <button
                        type="button"
                        disabled={busyId === active.id}
                        onClick={() => handleVerify(active)}
                        className="vs-btn px-3 py-1.5"
                      >
                        Verify files
                      </button>
                      {active.runtime !== "sapi" && (
                        <button
                          type="button"
                          disabled={busyId === active.id}
                          onClick={() => handleRemove(active)}
                          className="vs-btn border-rose-500/40 px-3 py-1.5 text-rose-400 hover:border-rose-400 hover:bg-rose-950/30"
                        >
                          Remove
                        </button>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => api.openExternalUrl(active.model_page_url)}
                    className="inline-flex items-center gap-1 px-1.5 py-1 text-[12px] font-medium text-vs-accent hover:underline"
                  >
                    <span>Model page</span>
                    <ExternalLink className="h-3 w-3" />
                  </button>
                </div>

                {notice && (
                  <div className="mt-4 flex items-center gap-2 border border-vs-accent/40 bg-vs-accentSoft/60 px-3 py-2 text-[11.5px] text-vs-text">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-vs-accent" />
                    <span>{notice}</span>
                  </div>
                )}

                {error && (
                  <div className="mt-4 border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-[11.5px] text-rose-300">
                    {error}
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-vs-textDim">
                Select a model to inspect details.
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex h-12 items-center justify-between border-t border-vs-border bg-vs-panel px-6">
          <p className="truncate pr-4 font-mono text-[11px] text-vs-textDim">
            Models folder: {modelsDir}
          </p>
          <button type="button" onClick={onClose} className="vs-btn px-6 py-1.5">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
