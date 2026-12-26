import React, { useEffect, useState } from "react";
import { FolderOpen, Power, Save, Terminal, X } from "lucide-react";
import type { HardwareStatus, SidecarStatus } from "../types";
import { api } from "../lib/api";

interface SettingsModalProps {
  settings: Record<string, string>;
  paths: Record<string, string>;
  sidecar: SidecarStatus | null;
  hardware: HardwareStatus | null;
  sidecarBusy: boolean;
  onClose: () => void;
  onSaveSetting: (key: string, value: string) => Promise<void>;
  onSidecarAction: (action: "start" | "stop" | "restart") => Promise<void>;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  paths,
  sidecar,
  hardware,
  sidecarBusy,
  onClose,
  onSaveSetting,
  onSidecarAction,
}) => {
  const [pythonPath, setPythonPath] = useState(settings.python_path || "");
  const [outputDir, setOutputDir] = useState(
    settings.output_dir || paths.outputs_dir || ""
  );
  const [port, setPort] = useState(settings.sidecar_port || "8765");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    setPythonPath(settings.python_path || "");
    setOutputDir(settings.output_dir || paths.outputs_dir || "");
    setPort(settings.sidecar_port || "8765");
  }, [settings, paths]);

  const handleSave = async () => {
    await onSaveSetting("python_path", pythonPath.trim());
    await onSaveSetting("output_dir", outputDir.trim());
    await onSaveSetting("sidecar_port", port.trim() || "8765");
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-[55] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-[760px] flex-col border border-vs-borderStrong bg-vs-bg shadow-2xl">
        <div className="flex h-10 items-center justify-between border-b border-vs-border bg-vs-panel px-4">
          <span className="text-[13px] font-semibold text-vs-text">
            ROCm Sidecar &amp; Engine Settings
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-vs-textMuted hover:text-vs-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          <section className="vs-panel space-y-3 p-4">
            <h3 className="text-[13px] font-semibold text-vs-accent">
              Paths &amp; Python ROCm Environment
            </h3>
            <div>
              <label className="mb-1 block text-[12px] text-vs-textMuted">
                Python / ROCm Venv Executable (used ONLY for Qwen3-TTS / Chatterbox)
              </label>
              <input
                value={pythonPath}
                onChange={(e) => setPythonPath(e.target.value)}
                placeholder="Auto-detect backend\.venv\Scripts\python.exe"
                className="vs-input font-mono text-[12px]"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[12px] text-vs-textMuted">
                  Outputs Directory
                </label>
                <div className="flex gap-2">
                  <input
                    value={outputDir}
                    onChange={(e) => setOutputDir(e.target.value)}
                    className="vs-input font-mono text-[12px]"
                  />
                  <button
                    type="button"
                    onClick={() => outputDir && api.revealInExplorer(outputDir)}
                    className="vs-btn px-3"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-vs-textMuted">
                  Sidecar Port
                </label>
                <input
                  value={port}
                  onChange={(e) => setPort(e.target.value)}
                  className="vs-input font-mono text-[12px]"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-[11.5px] text-vs-accent">
                {saved ? "Saved to SQLite." : ""}
              </span>
              <button
                type="button"
                onClick={() => void handleSave()}
                className="vs-btn-accent px-4 py-1.5"
              >
                <Save className="h-3.5 w-3.5" />
                <span>Save settings</span>
              </button>
            </div>
          </section>

          <section className="vs-panel space-y-3 p-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[13px] font-semibold text-vs-accent">
                On-Demand Sidecar Status
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={sidecarBusy}
                  onClick={() =>
                    void onSidecarAction(sidecar?.healthy ? "stop" : "start")
                  }
                  className="vs-btn px-3 py-1.5"
                >
                  <Power className="h-3.5 w-3.5 text-vs-accent" />
                  <span>{sidecar?.healthy ? "Stop sidecar" : "Start sidecar"}</span>
                </button>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[12px] sm:grid-cols-3">
              <dt className="text-vs-textDim">Sidecar</dt>
              <dd className="col-span-1 font-mono text-vs-text sm:col-span-2">
                {sidecar?.healthy
                  ? `Running (${sidecar.url}, PID ${sidecar.pid ?? "?"})`
                  : "Stopped (zero VRAM/RAM used)"}
              </dd>
              <dt className="text-vs-textDim">GPU / ROCm</dt>
              <dd className="col-span-1 font-mono text-vs-text sm:col-span-2">
                {hardware
                  ? `${hardware.gpu_name || "Unknown"} · ${hardware.rocm_sdk_path || "no ROCm SDK"} · ${
                      hardware.torch_installed
                        ? `PyTorch ${hardware.torch_version} (${hardware.preferred_device}, ${hardware.preferred_dtype})`
                        : "PyTorch not installed"
                    }`
                  : "Start sidecar to probe ROCm & PyTorch"}
              </dd>
              <dt className="text-vs-textDim">Models library</dt>
              <dd className="col-span-1 truncate font-mono text-[11px] text-vs-textMuted sm:col-span-2">
                {paths.models_dir}
              </dd>
              <dt className="text-vs-textDim">SQLite DB</dt>
              <dd className="col-span-1 truncate font-mono text-[11px] text-vs-textMuted sm:col-span-2">
                {paths.db_path}
              </dd>
            </dl>

            <div className="pt-2">
              <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium text-vs-textMuted">
                <Terminal className="h-3.5 w-3.5 text-vs-accent" />
                <span>Sidecar Logs</span>
              </div>
              <pre className="max-h-36 overflow-y-auto border border-vs-border bg-vs-input p-2.5 font-mono text-[11px] text-vs-textMuted">
                {sidecar && sidecar.logs.length > 0
                  ? sidecar.logs.join("\n")
                  : "[idle] Sidecar is launched on demand only when PyTorch/ROCm models are used."}
              </pre>
            </div>
          </section>
        </div>

        <div className="flex h-12 items-center justify-end border-t border-vs-border bg-vs-panel px-5">
          <button type="button" onClick={onClose} className="vs-btn px-5 py-1.5">
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
