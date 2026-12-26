import React from "react";
import type { ModelRecord, SidecarStatus } from "../types";
import { parseStringArray } from "../lib/api";
import { getSpeakersForModelLanguage } from "../data/voicesByLanguage";
import { ThemedSelect, type SelectOptionGroup } from "./ThemedSelect";

interface RightSidebarProps {
  models: ModelRecord[];
  selectedModelId: string;
  language: string;
  speaker: string;
  speedPct: number;
  pitchSt: number;
  volumePct: number;
  processing: string;
  safeCpuMode: boolean;
  format: string;
  outputDir: string;
  sidecar: SidecarStatus | null;
  previewBusy: boolean;
  onSelectModel: (id: string) => void;
  onChangeLanguage: (lang: string) => void;
  onChangeSpeaker: (spk: string) => void;
  onChangeSpeed: (v: number) => void;
  onChangePitch: (v: number) => void;
  onChangeVolume: (v: number) => void;
  onResetDelivery: () => void;
  onChangeProcessing: (p: string) => void;
  onChangeFormat: (f: string) => void;
  onChangeOutputDir: (dir: string) => void;
  onChooseOutputFolder: () => void;
  onOpenOutputFolder: () => void;
  onPreview: () => void;
  onBrowseVoices: () => void;
}

export const RightSidebar: React.FC<RightSidebarProps> = ({
  models,
  selectedModelId,
  language,
  speaker,
  speedPct,
  pitchSt,
  volumePct,
  processing,
  safeCpuMode,
  format,
  outputDir,
  sidecar,
  previewBusy,
  onSelectModel,
  onChangeLanguage,
  onChangeSpeaker,
  onChangeSpeed,
  onChangePitch,
  onChangeVolume,
  onResetDelivery,
  onChangeProcessing,
  onChangeFormat,
  onChangeOutputDir,
  onChooseOutputFolder,
  onOpenOutputFolder,
  onPreview,
  onBrowseVoices,
}) => {
  const activeModel =
    models.find((m) => m.id === selectedModelId) ?? models[0] ?? null;
  const languages = activeModel
    ? parseStringArray(activeModel.languages_json, ["English (US)"])
    : ["English (US)"];
  const activeLanguage = languages.includes(language) ? language : languages[0];
  const fallbackSpeakers = activeModel
    ? parseStringArray(activeModel.speakers_json, ["Default Voice"])
    : ["Default Voice"];
  const speakers = activeModel
    ? getSpeakersForModelLanguage(
        activeModel.id,
        activeModel.repo_id,
        activeLanguage,
        fallbackSpeakers
      )
    : fallbackSpeakers;

  const installedModels = models.filter((m) => m.installed);
  const notInstalledModels = models.filter((m) => !m.installed);
  const engineGroups: SelectOptionGroup[] = [];
  if (installedModels.length > 0) {
    engineGroups.push({
      label: "Installed (ready offline)",
      options: installedModels.map((m) => ({ value: m.id, label: m.name })),
    });
  }
  if (notInstalledModels.length > 0) {
    engineGroups.push({
      label: "Catalog (download in Models)",
      options: notInstalledModels.map((m) => ({
        value: m.id,
        label: `${m.name} [${m.runtime === "pytorch" ? "ROCm" : "ONNX"}]`,
      })),
    });
  }

  const fmtPct = (v: number) => (v > 0 ? `+${v}%` : `${v}%`);
  const fmtSt = (v: number) => (v > 0 ? `+${v} st` : `${v} st`);

  return (
    <aside className="flex h-full w-[296px] shrink-0 flex-col gap-2.5 overflow-y-auto pl-3 pr-0.5">
      {/* Voice Card */}
      <section className="vs-panel p-3">
        <h2 className="mb-2.5 text-[14.5px] font-semibold text-vs-text">Voice</h2>

        <div className="space-y-2.5">
          <div>
            <label className="mb-1 block text-[11.5px] text-vs-textMuted">
              Voice engine
            </label>
            <ThemedSelect
              value={activeModel?.id ?? ""}
              groups={engineGroups}
              accentBorder
              onChange={onSelectModel}
            />
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] text-vs-textMuted">
              Language
            </label>
            <ThemedSelect
              value={activeLanguage}
              groups={[
                { options: languages.map((l) => ({ value: l, label: l })) },
              ]}
              onChange={(lang) => {
                onChangeLanguage(lang);
                if (activeModel) {
                  const nextSpks = getSpeakersForModelLanguage(
                    activeModel.id,
                    activeModel.repo_id,
                    lang,
                    fallbackSpeakers
                  );
                  if (!nextSpks.includes(speaker) && nextSpks[0]) {
                    onChangeSpeaker(nextSpks[0]);
                  }
                }
              }}
            />
          </div>

          <div>
            <label className="mb-1 flex items-center justify-between text-[11.5px] text-vs-textMuted">
              <span>Speaker</span>
              <span className="font-mono text-[10px] text-vs-textDim">
                {speakers.length} voices
              </span>
            </label>
            <ThemedSelect
              value={speakers.includes(speaker) ? speaker : speakers[0]}
              groups={[
                { options: speakers.map((s) => ({ value: s, label: s })) },
              ]}
              onChange={onChangeSpeaker}
            />
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              disabled={previewBusy}
              onClick={onPreview}
              className="vs-btn flex-1 py-1.5"
            >
              {previewBusy ? "Previewing..." : "Preview"}
            </button>
            <button
              type="button"
              onClick={onBrowseVoices}
              className="vs-btn flex-1 py-1.5"
            >
              Browse voices
            </button>
          </div>

          <p className="text-[11px] text-vs-textDim">
            Local processing · your script stays on this PC.
            {activeModel?.runtime === "pytorch" && (
              <span className="mt-0.5 block text-vs-accent">
                {sidecar?.healthy
                  ? "Python ROCm sidecar active (:8765)"
                  : "Starts Python ROCm sidecar on demand"}
              </span>
            )}
          </p>
        </div>
      </section>

      {/* Delivery Card */}
      <section className="vs-panel p-3">
        <h2 className="mb-2.5 text-[14.5px] font-semibold text-vs-text">Delivery</h2>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[11.5px] text-vs-textMuted">
              Speed
            </label>
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                min={-50}
                max={100}
                step={5}
                value={speedPct}
                onChange={(e) => onChangeSpeed(Number(e.target.value))}
                className="vs-slider flex-1"
              />
              <span className="w-11 text-right font-mono text-[11px] text-vs-text">
                {fmtPct(speedPct)}
              </span>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] text-vs-textMuted">
              Pitch
            </label>
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                min={-12}
                max={12}
                step={1}
                value={pitchSt}
                onChange={(e) => onChangePitch(Number(e.target.value))}
                className="vs-slider flex-1"
              />
              <span className="w-11 text-right font-mono text-[11px] text-vs-text">
                {fmtSt(pitchSt)}
              </span>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] text-vs-textMuted">
              Volume
            </label>
            <div className="flex items-center gap-2.5">
              <input
                type="range"
                min={-50}
                max={50}
                step={5}
                value={volumePct}
                onChange={(e) => onChangeVolume(Number(e.target.value))}
                className="vs-slider flex-1"
              />
              <span className="w-11 text-right font-mono text-[11px] text-vs-text">
                {fmtPct(volumePct)}
              </span>
            </div>
          </div>

          <button type="button" onClick={onResetDelivery} className="vs-btn py-1.5">
            Reset delivery
          </button>
        </div>
      </section>

      {/* Output Card — matches screenshot with radio buttons & Output folder */}
      <section className="vs-panel p-3">
        <h2 className="mb-2.5 text-[14.5px] font-semibold text-vs-text">Output</h2>

        <div className="space-y-3">
          <div>
            <label className="mb-1 block text-[11.5px] text-vs-textMuted">
              Processing
            </label>
            <ThemedSelect
              value={safeCpuMode ? "CPU" : processing}
              disabled={safeCpuMode}
              groups={[
                {
                  options: [
                    { value: "CPU", label: "CPU" },
                    { value: "DirectML", label: "DirectML" },
                    { value: "Auto GPU / ROCm", label: "Auto GPU / ROCm" },
                  ],
                },
              ]}
              onChange={onChangeProcessing}
            />
            {safeCpuMode && (
              <p className="mt-1 text-[10.5px] text-vs-accent">
                Safe CPU mode is on.
              </p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-[11.5px] text-vs-textMuted">
              File format
            </label>
            <div className="flex items-center gap-5">
              <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-vs-text">
                <input
                  type="radio"
                  name="output-format"
                  value="WAV"
                  checked={format === "WAV"}
                  onChange={() => onChangeFormat("WAV")}
                  className="vs-radio"
                />
                <span>WAV</span>
              </label>
              <label className="inline-flex cursor-pointer items-center gap-2 text-[12.5px] font-medium text-vs-text">
                <input
                  type="radio"
                  name="output-format"
                  value="MP3"
                  checked={format === "MP3"}
                  onChange={() => onChangeFormat("MP3")}
                  className="vs-radio"
                />
                <span>MP3</span>
              </label>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11.5px] text-vs-textMuted">
              Output folder
            </label>
            <input
              value={outputDir}
              onChange={(e) => onChangeOutputDir(e.target.value)}
              title={outputDir}
              className="vs-input py-1.5 font-mono text-[11.5px]"
            />
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={onChooseOutputFolder}
                className="vs-btn flex-1 py-1.5"
              >
                Choose folder
              </button>
              <button
                type="button"
                onClick={onOpenOutputFolder}
                className="vs-btn flex-1 py-1.5"
              >
                Open folder
              </button>
            </div>
          </div>
        </div>
      </section>
    </aside>
  );
};
