import React, { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";
import { TEXT_SIZES } from "../data/themes";

interface TopBarProps {
  theme: "dark" | "light";
  textSize: number;
  safeCpuMode: boolean;
  onToggleTheme: () => void;
  onChangeTextSize: (size: number) => void;
  onToggleSafeCpuMode: () => void;
  onOpenProjects: () => void;
  onOpenModels: () => void;
  onOpenFeatured: () => void;
  onOpenCustomModels: () => void;
  onOpenAppearance: () => void;
  onOpenPronunciation: () => void;
  onOpenSettings: () => void;
  onOpenOutputs: () => void;
  onOpenLogs: () => void;
  onPasteScript: () => void;
  onImportManuscript: () => void;
  onTrySampleScript: () => void;
  onClearScript: () => void;
  onOpenReportAi: () => void;
  onOpenInfoDialog: (title: string, body: string) => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  theme,
  textSize,
  safeCpuMode,
  onToggleTheme,
  onChangeTextSize,
  onToggleSafeCpuMode,
  onOpenProjects,
  onOpenModels,
  onOpenFeatured,
  onOpenCustomModels,
  onOpenAppearance,
  onOpenPronunciation,
  onOpenSettings,
  onOpenOutputs,
  onOpenLogs,
  onPasteScript,
  onImportManuscript,
  onTrySampleScript,
  onClearScript,
  onOpenReportAi,
  onOpenInfoDialog,
}) => {
  const [moreOpen, setMoreOpen] = useState(false);
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
        setSizeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);

  const act = (fn: () => void) => {
    setMoreOpen(false);
    setSizeMenuOpen(false);
    fn();
  };

  return (
    <header className="flex h-11 shrink-0 items-center gap-6 border-b border-vs-border bg-vs-panel px-4">
      <div className="flex items-center gap-2">
        <span className="text-[16px] font-bold tracking-tight text-vs-text">
          Voice Studio
        </span>
      </div>

      <nav className="flex items-center gap-5 text-[13px] font-medium text-vs-textMuted">
        <button
          type="button"
          onClick={onOpenProjects}
          className="transition hover:text-vs-accent"
        >
          Projects
        </button>

        <button
          type="button"
          onClick={onOpenModels}
          className="transition hover:text-vs-accent"
        >
          Models
        </button>

        <button
          type="button"
          onClick={onOpenFeatured}
          className="transition hover:text-vs-accent"
        >
          Featured
        </button>

        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMoreOpen((v) => !v)}
            className="inline-flex items-center gap-1 transition hover:text-vs-accent"
          >
            <span>More</span>
            <ChevronDown className="h-3.5 w-3.5" />
          </button>

          {moreOpen && (
            <div className="absolute left-0 top-7 z-50 w-56 border border-vs-borderStrong bg-vs-panel py-1 text-[12.5px] shadow-2xl">
              {/* Group 1 */}
              <button
                type="button"
                onClick={() => act(onOpenProjects)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Projects
              </button>
              <button
                type="button"
                onClick={() => act(onOpenModels)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Model Library
              </button>
              <button
                type="button"
                onClick={() => act(onOpenFeatured)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Featured models
              </button>
              <button
                type="button"
                onClick={() => act(onOpenCustomModels)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Custom Hugging Face
              </button>
              <button
                type="button"
                onClick={() => act(onPasteScript)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Paste script
              </button>
              <button
                type="button"
                onClick={() => act(onImportManuscript)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Import manuscript
              </button>
              <button
                type="button"
                onClick={() => act(onTrySampleScript)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Try sample script
              </button>
              <button
                type="button"
                onClick={() => act(onClearScript)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Clear script
              </button>
              <button
                type="button"
                onClick={() => act(onOpenPronunciation)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Pronunciation dictionary
              </button>
              <button
                type="button"
                onClick={() => act(onOpenProjects)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Jobs &amp; recovery
              </button>
              <button
                type="button"
                onClick={() => act(onOpenOutputs)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Output folder
              </button>

              <div className="my-1 border-t border-vs-borderStrong" />

              {/* Group 2 */}
              <div
                className="relative"
                onMouseEnter={() => setSizeMenuOpen(true)}
                onMouseLeave={() => setSizeMenuOpen(false)}
              >
                <button
                  type="button"
                  onClick={() => setSizeMenuOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
                >
                  <span>Interface text size</span>
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                {sizeMenuOpen && (
                  <div className="absolute left-full top-0 z-50 w-44 border border-vs-borderStrong bg-vs-panel py-1 shadow-2xl">
                    {TEXT_SIZES.map((s) => (
                      <button
                        key={s.value}
                        type="button"
                        onClick={() => act(() => onChangeTextSize(s.value))}
                        className="flex w-full items-center justify-between px-3.5 py-1.5 text-left text-xs text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
                      >
                        <span>{s.label}</span>
                        {textSize === s.value && (
                          <Check className="h-3.5 w-3.5 text-vs-accent" />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => act(onOpenAppearance)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Appearance &amp; fonts...
              </button>
              <button
                type="button"
                onClick={() => act(onToggleTheme)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Switch light / dark
              </button>
              <button
                type="button"
                onClick={() => act(onOpenReportAi)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Report AI Content...
              </button>
              <button
                type="button"
                onClick={() => act(onToggleSafeCpuMode)}
                className="flex w-full items-center justify-between px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                <span>Safe CPU mode</span>
                {safeCpuMode && <Check className="h-3.5 w-3.5 text-vs-accent" />}
              </button>

              <div className="my-1 border-t border-vs-borderStrong" />

              {/* Group 3 */}
              <button
                type="button"
                onClick={() =>
                  act(() =>
                    onOpenInfoDialog(
                      "How to use Voice Studio Local",
                      "1. Open Models (or Featured) to download a TTS model once from Hugging Face.\n2. Type or import your script in the Script tab.\n3. Choose Voice engine, Speaker, Speed, Pitch, Volume, Format (WAV/MP3), and Output folder on the right.\n4. Click Generate speech to synthesize offline and inspect waveforms in Audio & history."
                    )
                  )
                }
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                How to use
              </button>
              <button
                type="button"
                onClick={() => act(onOpenSettings)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Engine information
              </button>
              <button
                type="button"
                onClick={() =>
                  act(() =>
                    onOpenInfoDialog(
                      "Privacy",
                      "Voice Studio Local is offline-first. Your scripts, projects, pronunciation rules, and generated audio are stored strictly on this PC in SQLite and your local output folder. Internet access is used only when you inspect or download models from Hugging Face."
                    )
                  )
                }
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Privacy
              </button>
              <button
                type="button"
                onClick={() =>
                  act(() =>
                    onOpenInfoDialog(
                      "Data disclosure",
                      "No telemetry, analytics, or script text is transmitted anywhere. When downloading gated Hugging Face repos, your optional HF token is sent only in the Authorization header to huggingface.co and is not saved to SQLite."
                    )
                  )
                }
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Data disclosure
              </button>
              <button
                type="button"
                onClick={() =>
                  act(() =>
                    onOpenInfoDialog(
                      "Disclaimer",
                      "Audio produced by Voice Studio Local is generated by AI speech models and offline Windows Speech API. Verify third-party model licences before commercial distribution and obtain consent before cloning any person's voice."
                    )
                  )
                }
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Disclaimer
              </button>
              <button
                type="button"
                onClick={() =>
                  act(() =>
                    onOpenInfoDialog(
                      "Support",
                      "Check Audio & history -> Activity for generation logs, and More -> Engine information for ROCm / Python sidecar diagnostics and local file paths."
                    )
                  )
                }
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Support
              </button>
              <button
                type="button"
                onClick={() => act(onOpenLogs)}
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                Open logs
              </button>
              <button
                type="button"
                onClick={() =>
                  act(() =>
                    onOpenInfoDialog(
                      "About Voice Studio Local",
                      "Voice Studio Local v0.2.3\nHybrid Tauri v2 + Rust (ONNX Runtime / DirectML + SQLite) + On-demand Python/ROCm or CUDA sidecar."
                    )
                  )
                }
                className="flex w-full px-4 py-1.5 text-left text-vs-text hover:bg-vs-accentSoft hover:text-vs-accent"
              >
                About
              </button>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="transition hover:text-vs-accent"
        >
          {theme === "dark" ? "Light mode" : "Dark mode"}
        </button>

        <button
          type="button"
          onClick={onOpenReportAi}
          className="transition hover:text-vs-accent"
        >
          Report AI
        </button>
      </nav>
    </header>
  );
};
