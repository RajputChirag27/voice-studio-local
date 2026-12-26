import React from "react";
import { Palette, RotateCcw, Sun, Moon, X } from "lucide-react";
import {
  COLOR_PALETTES,
  DEFAULT_APPEARANCE,
  PRIMARY_FONTS,
  SECONDARY_FONTS,
  TEXT_SIZES,
  type AppearanceConfig,
} from "../data/themes";

interface AppearanceModalProps {
  theme: "dark" | "light";
  appearance: AppearanceConfig;
  onToggleTheme: () => void;
  onChange: (next: AppearanceConfig) => void;
  onClose: () => void;
}

export const AppearanceModal: React.FC<AppearanceModalProps> = ({
  theme,
  appearance,
  onToggleTheme,
  onChange,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]">
      <div className="flex max-h-[88vh] w-full max-w-[700px] flex-col border border-vs-borderStrong bg-vs-bg shadow-2xl">
        <div className="flex h-10 items-center justify-between border-b border-vs-border bg-vs-panel px-4">
          <span className="flex items-center gap-2 text-[13px] font-semibold text-vs-text">
            <Palette className="h-4 w-4 text-vs-accent" />
            Appearance, Color Palette &amp; Fonts
          </span>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-vs-textMuted hover:text-vs-text"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {/* Mode toggle */}
          <div className="flex items-center justify-between border border-vs-border bg-vs-panel p-3.5">
            <div>
              <h3 className="text-[13px] font-semibold text-vs-text">
                Color mode
              </h3>
              <p className="text-[11.5px] text-vs-textMuted">
                Light mode uses white text on selected highlights for clear contrast.
              </p>
            </div>
            <button
              type="button"
              onClick={onToggleTheme}
              className="vs-btn px-3.5 py-1.5"
            >
              {theme === "dark" ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-vs-accent" />
                  <span>Switch to Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-vs-accent" />
                  <span>Switch to Dark</span>
                </>
              )}
            </button>
          </div>

          {/* Preset palettes */}
          <section className="space-y-2.5">
            <h3 className="text-[12px] font-semibold uppercase tracking-wider text-vs-textMuted">
              Color Palette Presets
            </h3>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {COLOR_PALETTES.map((p) => {
                const selected = appearance.paletteId === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      onChange({
                        ...appearance,
                        paletteId: p.id,
                        primaryColor: theme === "light" ? p.primaryLight : p.primary,
                        secondaryColor: p.secondary,
                      })
                    }
                    className={`flex items-center gap-2.5 border p-2.5 text-left transition ${
                      selected
                        ? "border-vs-accent bg-vs-accentSoft"
                        : "border-vs-border bg-vs-panel hover:border-vs-borderStrong"
                    }`}
                  >
                    <div className="flex shrink-0 overflow-hidden border border-white/10">
                      <span className="h-6 w-4" style={{ backgroundColor: p.darkBg }} />
                      <span className="h-6 w-4" style={{ backgroundColor: p.primary }} />
                      <span className="h-6 w-4" style={{ backgroundColor: p.secondary }} />
                    </div>
                    <span className="truncate text-[12px] font-medium text-vs-text">
                      {p.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Primary & Secondary Custom Colors */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="border border-vs-border bg-vs-panel p-3.5">
              <label className="mb-2 block text-[12px] font-medium text-vs-textMuted">
                Primary Accent Color
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={appearance.primaryColor}
                  onChange={(e) =>
                    onChange({
                      ...appearance,
                      primaryColor: e.target.value,
                    })
                  }
                  className="h-9 w-12 cursor-pointer border border-vs-borderStrong bg-transparent p-0.5"
                />
                <input
                  value={appearance.primaryColor}
                  onChange={(e) =>
                    onChange({ ...appearance, primaryColor: e.target.value })
                  }
                  className="vs-input font-mono text-[12px]"
                />
              </div>
            </div>

            <div className="border border-vs-border bg-vs-panel p-3.5">
              <label className="mb-2 block text-[12px] font-medium text-vs-textMuted">
                Secondary Accent Color
              </label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={appearance.secondaryColor}
                  onChange={(e) =>
                    onChange({
                      ...appearance,
                      secondaryColor: e.target.value,
                    })
                  }
                  className="h-9 w-12 cursor-pointer border border-vs-borderStrong bg-transparent p-0.5"
                />
                <input
                  value={appearance.secondaryColor}
                  onChange={(e) =>
                    onChange({ ...appearance, secondaryColor: e.target.value })
                  }
                  className="vs-input font-mono text-[12px]"
                />
              </div>
            </div>
          </section>

          {/* Primary & Secondary Fonts + Text Size */}
          <section className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="border border-vs-border bg-vs-panel p-3.5">
              <label className="mb-1.5 block text-[12px] font-medium text-vs-textMuted">
                Primary Font (UI &amp; Script editor)
              </label>
              <select
                value={appearance.primaryFont}
                onChange={(e) =>
                  onChange({ ...appearance, primaryFont: e.target.value })
                }
                className="vs-input"
              >
                {PRIMARY_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="border border-vs-border bg-vs-panel p-3.5">
              <label className="mb-1.5 block text-[12px] font-medium text-vs-textMuted">
                Secondary Font (Logs, Timestamps &amp; Code)
              </label>
              <select
                value={appearance.secondaryFont}
                onChange={(e) =>
                  onChange({ ...appearance, secondaryFont: e.target.value })
                }
                className="vs-input"
              >
                {SECONDARY_FONTS.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
          </section>

          <section className="border border-vs-border bg-vs-panel p-3.5">
            <label className="mb-2 block text-[12px] font-medium text-vs-textMuted">
              Interface text size
            </label>
            <div className="grid grid-cols-4 gap-2">
              {TEXT_SIZES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  onClick={() => onChange({ ...appearance, textSize: s.value })}
                  className={`border py-1.5 text-[12px] font-medium transition ${
                    appearance.textSize === s.value
                      ? "border-vs-accent bg-vs-accentSoft text-vs-text"
                      : "border-vs-border bg-vs-input text-vs-textMuted hover:border-vs-borderStrong"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </section>

          {/* Live preview */}
          <div className="border border-vs-border bg-vs-input p-3.5">
            <p className="text-[12px] text-vs-text">
              Live preview — try highlighting this sentence to verify selection contrast!
            </p>
            <p className="mt-1 font-mono text-[11px]" style={{ color: "var(--vs-secondary)" }}>
              [15:10:04] secondary_font · speed 14.2 MB/s · primary={appearance.primaryColor}
            </p>
          </div>
        </div>

        <div className="flex h-12 items-center justify-between border-t border-vs-border bg-vs-panel px-5">
          <button
            type="button"
            onClick={() => onChange(DEFAULT_APPEARANCE)}
            className="vs-btn px-3.5 py-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset defaults</span>
          </button>
          <button type="button" onClick={onClose} className="vs-btn-accent px-5 py-1.5">
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
