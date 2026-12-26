import React, { useEffect, useMemo, useState } from "react";
import { CheckCircle2, Download, Loader2, Search, X } from "lucide-react";
import type { HfDownloadProgress, HfRepoInspection } from "../types";
import { api, formatBytes, formatEta, formatSpeed } from "../lib/api";

interface CustomModelsModalProps {
  initialRepoId?: string;
  downloadProgress: Record<string, HfDownloadProgress>;
  onClose: () => void;
  onDownloaded: () => Promise<void>;
}

const EXAMPLE_REPOS = [
  "onnx-community/Kokoro-82M-v1.0-ONNX",
  "hexgrad/Kokoro-82M",
  "Qwen/Qwen3-TTS-12Hz-1.7B-Base",
  "rhasspy/piper-voices",
];

export const CustomModelsModal: React.FC<CustomModelsModalProps> = ({
  initialRepoId,
  downloadProgress,
  onClose,
  onDownloaded,
}) => {
  const [repoId, setRepoId] = useState(initialRepoId || "");
  const [token, setToken] = useState("");
  const [customName, setCustomName] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [inspection, setInspection] = useState<HfRepoInspection | null>(null);
  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleInspect = async (overrideRepo?: string) => {
    const target = (overrideRepo ?? repoId).trim();
    if (!target) return;
    if (overrideRepo) setRepoId(overrideRepo);
    setInspecting(true);
    setError(null);
    setSuccessMsg(null);
    setInspection(null);

    try {
      const res = await api.inspectHfRepo(target, token || undefined);
      setInspection(res);
      setCustomName(res.repo_id.split("/")[1] || res.repo_id);
      const rec = new Set(res.files.filter((f) => f.recommended).map((f) => f.path));
      setSelectedPaths(rec);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setInspecting(false);
    }
  };

  useEffect(() => {
    if (initialRepoId && initialRepoId.trim()) {
      void handleInspect(initialRepoId.trim());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialRepoId]);

  const toggleFile = (path: string) => {
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  const selectedFiles = useMemo(() => {
    if (!inspection) return [];
    return inspection.files.filter((f) => selectedPaths.has(f.path));
  }, [inspection, selectedPaths]);

  const selectedSize = useMemo(
    () => selectedFiles.reduce((sum, f) => sum + f.size, 0),
    [selectedFiles]
  );

  const liveProgress = inspection
    ? downloadProgress[inspection.repo_id]
    : undefined;

  const handleDownload = async () => {
    if (!inspection || selectedFiles.length === 0) return;
    setDownloading(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const res = await api.downloadHfFiles({
        repo_id: inspection.repo_id,
        files: selectedFiles,
        token: token || undefined,
        register_as_custom: true,
        model_name: customName.trim() || inspection.repo_id,
        licence: inspection.licence,
        detected_runtime: inspection.detected_runtime,
      });
      await onDownloaded();
      setSuccessMsg(
        `Downloaded ${res.downloaded_files} file(s) (${formatBytes(res.total_bytes)}) as ${res.runtime.toUpperCase()} model and registered under Custom.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-[820px] flex-col border border-vs-borderStrong bg-vs-bg shadow-2xl">
        {/* Title bar */}
        <div className="flex h-10 items-center justify-between border-b border-vs-border bg-vs-panel px-4">
          <span className="text-[13px] font-semibold text-vs-text">
            Custom Models — Direct Hugging Face Downloader
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-vs-textMuted hover:text-vs-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-5">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="md:col-span-2">
              <label className="mb-1 block text-[11.5px] text-vs-textMuted">
                Hugging Face Repository ID or URL
              </label>
              <input
                value={repoId}
                onChange={(e) => setRepoId(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleInspect();
                }}
                placeholder="e.g. hexgrad/Kokoro-82M or Qwen/Qwen3-TTS-12Hz-1.7B-Base"
                className="vs-input font-mono text-[12px]"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11.5px] text-vs-textMuted">
                HF Token (optional, gated repos)
              </label>
              <input
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                placeholder="hf_..."
                className="vs-input font-mono text-[12px]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-vs-textDim">Quick fill:</span>
              {EXAMPLE_REPOS.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => void handleInspect(ex)}
                  className="border border-vs-border bg-vs-panel px-2 py-0.5 font-mono text-[10.5px] text-vs-textMuted hover:border-vs-accent hover:text-vs-accent"
                >
                  {ex}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={inspecting || !repoId.trim()}
              onClick={() => void handleInspect()}
              className="vs-btn-accent px-4 py-1.5"
            >
              {inspecting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Inspecting...</span>
                </>
              ) : (
                <>
                  <Search className="h-3.5 w-3.5" />
                  <span>Inspect repo</span>
                </>
              )}
            </button>
          </div>

          {error && (
            <div className="border border-rose-500/40 bg-rose-950/30 px-3 py-2 text-[12px] text-rose-300">
              {error}
            </div>
          )}

          {successMsg && (
            <div className="flex items-center gap-2 border border-vs-accent/40 bg-vs-accentSoft/60 px-3 py-2 text-[12px] text-vs-text">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-vs-accent" />
              <span>{successMsg}</span>
            </div>
          )}

          {inspection && (
            <div className="flex min-h-0 flex-1 flex-col gap-3 border border-vs-border bg-vs-panel p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[13px] font-semibold text-vs-text">
                    {inspection.repo_id}
                  </span>
                  <span className="bg-vs-accentSoft px-2 py-0.5 text-[11px] font-semibold text-vs-accent">
                    {inspection.detected_runtime === "onnx"
                      ? "Auto-detected: Native ONNX (DirectML / CPU)"
                      : "Auto-detected: PyTorch / ROCm Sidecar"}
                  </span>
                  <span className="bg-vs-btn px-2 py-0.5 text-[11px] text-vs-textMuted">
                    {inspection.licence}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-vs-textMuted">
                  {inspection.files.length} files · Selected{" "}
                  <strong className="text-vs-accent">
                    {formatBytes(selectedSize)}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="flex-1">
                  <input
                    value={customName}
                    onChange={(e) => setCustomName(e.target.value)}
                    placeholder="Display name in Model Library"
                    className="vs-input py-1.5 text-[12px]"
                  />
                </div>
                <div className="flex gap-1.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedPaths(
                        new Set(
                          inspection.files
                            .filter((f) => f.recommended)
                            .map((f) => f.path)
                        )
                      )
                    }
                    className="vs-btn px-2.5 py-1 text-[11px]"
                  >
                    Recommended
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedPaths(new Set(inspection.files.map((f) => f.path)))
                    }
                    className="vs-btn px-2.5 py-1 text-[11px]"
                  >
                    All
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPaths(new Set())}
                    className="vs-btn px-2.5 py-1 text-[11px]"
                  >
                    None
                  </button>
                </div>
              </div>

              {/* Files table */}
              <div className="max-h-[260px] overflow-y-auto border border-vs-border bg-vs-input">
                {inspection.files.map((file) => {
                  const checked = selectedPaths.has(file.path);
                  return (
                    <label
                      key={file.path}
                      className={`flex cursor-pointer items-center gap-3 border-b border-vs-border/40 px-3 py-2 text-[12px] hover:bg-vs-btn/50 ${
                        checked ? "bg-vs-accentSoft/35" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFile(file.path)}
                        className="h-3.5 w-3.5 accent-teal-400"
                      />
                      <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-vs-text">
                        {file.path}
                      </span>
                      <span className="shrink-0 bg-vs-panel px-1.5 py-0.5 text-[10px] text-vs-textMuted">
                        {file.kind}
                      </span>
                      <span className="w-20 shrink-0 text-right font-mono text-[11px] text-vs-textMuted">
                        {formatBytes(file.size)}
                      </span>
                    </label>
                  );
                })}
              </div>

              {/* Streaming progress */}
              {liveProgress && (
                <div className="border border-vs-borderStrong bg-vs-input p-3">
                  <div className="mb-1 flex items-center justify-between text-[11.5px]">
                    <span className="truncate pr-2 font-mono text-vs-textMuted">
                      {liveProgress.status === "completed"
                        ? "Download complete · manifest.json written"
                        : `${liveProgress.file} (${liveProgress.file_index}/${liveProgress.total_files})`}
                    </span>
                    <span className="font-mono text-vs-accent">
                      {liveProgress.percent.toFixed(1)}% ·{" "}
                      {formatBytes(liveProgress.downloaded_bytes)}
                    </span>
                  </div>
                  <div className="h-2 w-full bg-vs-border">
                    <div
                      className="h-full bg-vs-accent transition-all"
                      style={{
                        width: `${Math.min(100, liveProgress.percent)}%`,
                      }}
                    />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-vs-textDim">
                    <span>
                      {formatBytes(liveProgress.downloaded_bytes)} /{" "}
                      {formatBytes(liveProgress.total_bytes)}
                    </span>
                    <span style={{ color: "var(--vs-secondary)" }}>
                      {liveProgress.status === "completed"
                        ? `Avg ${formatSpeed(liveProgress.speed_bps)}`
                        : `${formatSpeed(liveProgress.speed_bps)}${
                            liveProgress.eta_sec > 0
                              ? ` · ETA ${formatEta(liveProgress.eta_sec)}`
                              : ""
                          }`}
                    </span>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex h-12 items-center justify-between border-t border-vs-border bg-vs-panel px-5">
          <span className="font-mono text-[11px] text-vs-textDim">
            Saves to %LOCALAPPDATA%\VoiceStudioLocal\models\library\
          </span>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="vs-btn px-4 py-1.5">
              Close
            </button>
            <button
              type="button"
              disabled={downloading || !inspection || selectedFiles.length === 0}
              onClick={() => void handleDownload()}
              className="vs-btn-accent px-5 py-1.5"
            >
              {downloading ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Downloading...</span>
                </>
              ) : (
                <>
                  <Download className="h-3.5 w-3.5" />
                  <span>Download selected ({selectedFiles.length})</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
