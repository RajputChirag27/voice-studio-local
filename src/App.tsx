import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FolderOpen, Trash2, X } from "lucide-react";
import { TopBar } from "./components/TopBar";
import { RightSidebar } from "./components/RightSidebar";
import { BottomBar } from "./components/BottomBar";
import { WaveformCanvas } from "./components/WaveformCanvas";
import { ModelLibraryModal } from "./components/ModelLibraryModal";
import { FeaturedModelsModal } from "./components/FeaturedModelsModal";
import { CustomModelsModal } from "./components/CustomModelsModal";
import { ProjectsModal } from "./components/ProjectsModal";
import { SettingsModal } from "./components/SettingsModal";
import { AppearanceModal } from "./components/AppearanceModal";
import { PronunciationModal } from "./components/PronunciationModal";
import {
  applyAppearance,
  DEFAULT_APPEARANCE,
  type AppearanceConfig,
} from "./data/themes";
import { getSpeakersForModelLanguage } from "./data/voicesByLanguage";
import {
  api,
  createAudioBlobUrl,
  formatBytes,
  formatTime,
  parseStringArray,
  sidecarHardwareStatus,
  sidecarSynthesize,
  splitIntoChunks,
} from "./lib/api";
import type {
  ActivityRecord,
  AudioHistoryRecord,
  HardwareStatus,
  HfDownloadProgress,
  ModelRecord,
  ProjectRecord,
  PronunciationEntry,
  SidecarStatus,
  TtsProgress,
} from "./types";

type PrimaryTab = "script" | "audio";
type AudioSubTab = "playback" | "recent" | "activity";

const SAMPLE_SCRIPT =
  "Welcome to Voice Studio Local. Your scripts stay completely offline on this PC with native Rust ONNX Runtime acceleration, direct Hugging Face downloads, and an on-demand AMD ROCm sidecar.";

function applyPronunciations(
  text: string,
  entries: PronunciationEntry[]
): string {
  let out = text;
  for (const e of entries) {
    if (!e.word.trim()) continue;
    const escaped = e.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`\\b${escaped}\\b`, "gi"), e.replacement);
  }
  return out;
}

const App: React.FC = () => {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [appearance, setAppearance] =
    useState<AppearanceConfig>(DEFAULT_APPEARANCE);
  const [safeCpuMode, setSafeCpuMode] = useState(false);
  const [pronunciations, setPronunciations] = useState<PronunciationEntry[]>(
    []
  );
  const [ready, setReady] = useState(false);

  // Persistent data
  const [models, setModels] = useState<ModelRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);
  const [history, setHistory] = useState<AudioHistoryRecord[]>([]);
  const [activity, setActivity] = useState<ActivityRecord[]>([]);
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [paths, setPaths] = useState<Record<string, string>>({});

  // Runtime state
  const [sidecar, setSidecar] = useState<SidecarStatus | null>(null);
  const [hardware, setHardware] = useState<HardwareStatus | null>(null);
  const [sidecarBusy, setSidecarBusy] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<
    Record<string, HfDownloadProgress>
  >({});

  // Active editor state
  const [activeProjectId, setActiveProjectId] = useState("project-default");
  const [title, setTitle] = useState("Untitled script");
  const [script, setScript] = useState("");
  const [selectedModelId, setSelectedModelId] = useState("builtin-windows-sapi");
  const [language, setLanguage] = useState("English (US)");
  const [speaker, setSpeaker] = useState("Microsoft Zira Desktop (Female)");
  const [speedPct, setSpeedPct] = useState(0);
  const [pitchSt, setPitchSt] = useState(0);
  const [volumePct, setVolumePct] = useState(0);
  const [processing, setProcessing] = useState("Auto GPU / ROCm");
  const [format, setFormat] = useState("WAV");
  const [outputDir, setOutputDir] = useState("");

  // Tabs & modals
  const [primaryTab, setPrimaryTab] = useState<PrimaryTab>("script");
  const [audioSubTab, setAudioSubTab] = useState<AudioSubTab>("playback");
  const [showModelsModal, setShowModelsModal] = useState(false);
  const [showFeaturedModal, setShowFeaturedModal] = useState(false);
  const [showCustomModal, setShowCustomModal] = useState(false);
  const [customRepoPrefill, setCustomRepoPrefill] = useState<string | undefined>(
    undefined
  );
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showAppearanceModal, setShowAppearanceModal] = useState(false);
  const [showPronunciationModal, setShowPronunciationModal] = useState(false);
  const [showReportAi, setShowReportAi] = useState(false);
  const [infoDialog, setInfoDialog] = useState<{
    title: string;
    body: string;
  } | null>(null);

  // Generation & Playback
  const [generating, setGenerating] = useState(false);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [ttsProgress, setTtsProgress] = useState<TtsProgress | null>(null);
  const progressClearTimerRef = useRef<number | null>(null);
  const [statusLine, setStatusLine] = useState("Ready · local processing");
  const [subStatusLine, setSubStatusLine] = useState(
    "Select a voice and click Generate speech"
  );
  const [activeAudio, setActiveAudio] = useState<AudioHistoryRecord | null>(
    null
  );
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackVolume, setPlaybackVolume] = useState(0.85);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const manuscriptInputRef = useRef<HTMLInputElement | null>(null);

  const activeModel = useMemo(
    () => models.find((m) => m.id === selectedModelId) ?? models[0] ?? null,
    [models, selectedModelId]
  );

  // Apply theme class & appearance tokens
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove("dark", "light");
    html.classList.add(theme);
    applyAppearance(theme, appearance);
  }, [theme, appearance]);

  const refreshAll = useCallback(async () => {
    const [m, p, h, a, s, ap, sc] = await Promise.all([
      api.listModels(),
      api.listProjects(),
      api.listAudioHistory(),
      api.listActivity(),
      api.getSettings(),
      api.getAppPaths(),
      api.managePythonSidecar("status"),
    ]);
    setModels(m);
    setProjects(p);
    setHistory(h);
    setActivity(a);
    setSettings(s);
    setPaths(ap);
    setSidecar(sc);
    setOutputDir(s.output_dir || ap.outputs_dir || "");
    if (s.theme === "light" || s.theme === "dark") {
      setTheme(s.theme);
    }
    if (s.safe_cpu_mode === "true") {
      setSafeCpuMode(true);
    }
    if (s.appearance_json) {
      try {
        setAppearance({
          ...DEFAULT_APPEARANCE,
          ...(JSON.parse(s.appearance_json) as Partial<AppearanceConfig>),
        });
      } catch {
        // keep defaults
      }
    }
    if (s.pronunciations_json) {
      try {
        setPronunciations(
          JSON.parse(s.pronunciations_json) as PronunciationEntry[]
        );
      } catch {
        // keep defaults
      }
    }
    return { m, p, h, sc };
  }, []);

  // Boot & subscribe to Hugging Face streaming download and TTS synthesis progress
  useEffect(() => {
    let unlistenHf: (() => void) | undefined;
    let unlistenTts: (() => void) | undefined;
    (async () => {
      try {
        const { p, h } = await refreshAll();
        if (p[0]) {
          setActiveProjectId(p[0].id);
          setTitle(p[0].title);
          setScript(p[0].script);
          setSelectedModelId(p[0].model_id);
          setLanguage(p[0].language);
          setSpeaker(p[0].speaker);
          setSpeedPct(p[0].speed_pct);
          setPitchSt(p[0].pitch_st);
          setVolumePct(p[0].volume_pct);
          setProcessing(p[0].processing);
          setFormat(p[0].format);
        }
        if (h[0]) {
          setActiveAudio(h[0]);
          setDuration(h[0].duration_sec);
        }
      } catch (err) {
        setStatusLine(
          `Startup notice: ${err instanceof Error ? err.message : String(err)}`
        );
      } finally {
        setReady(true);
      }

      unlistenHf = await api.onHfDownloadProgress((prog) => {
        setDownloadProgress((prev) => ({ ...prev, [prog.repo_id]: prog }));
      });
      unlistenTts = await api.onTtsProgress((prog) => {
        setTtsProgress(prog);
      });
    })();

    return () => {
      if (unlistenHf) unlistenHf();
      if (unlistenTts) unlistenTts();
      if (progressClearTimerRef.current !== null) {
        window.clearTimeout(progressClearTimerRef.current);
      }
    };
  }, [refreshAll]);

  // Load audio blob whenever activeAudio changes
  useEffect(() => {
    let active = true;
    let urlToRevoke: string | null = null;
    setPlaying(false);
    setCurrentTime(0);

    if (!activeAudio) {
      setBlobUrl(null);
      return;
    }

    setDuration(activeAudio.duration_sec);
    createAudioBlobUrl(activeAudio.output_path, activeAudio.format)
      .then((url) => {
        if (!active) {
          URL.revokeObjectURL(url);
          return;
        }
        urlToRevoke = url;
        setBlobUrl(url);
      })
      .catch(() => {
        if (active) setBlobUrl(null);
      });

    return () => {
      active = false;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [activeAudio]);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.volume = playbackVolume;
    }
  }, [playbackVolume, blobUrl]);

  // Persist active project changes debounced
  useEffect(() => {
    if (!ready) return;
    const t = window.setTimeout(() => {
      void api.saveProject({
        id: activeProjectId,
        title: title || "Untitled script",
        script,
        model_id: selectedModelId,
        language,
        speaker,
        speed_pct: speedPct,
        pitch_st: pitchSt,
        volume_pct: volumePct,
        processing,
        format,
      });
    }, 600);
    return () => window.clearTimeout(t);
  }, [
    ready,
    activeProjectId,
    title,
    script,
    selectedModelId,
    language,
    speaker,
    speedPct,
    pitchSt,
    volumePct,
    processing,
    format,
  ]);

  const handleSelectModel = useCallback(
    async (modelId: string) => {
      const next = models.find((m) => m.id === modelId);
      setSelectedModelId(modelId);
      if (next) {
        const langs = parseStringArray(next.languages_json, ["English (US)"]);
        const fallbackSpks = parseStringArray(next.speakers_json, ["Default Voice"]);
        const spks = getSpeakersForModelLanguage(
          next.id,
          next.repo_id,
          langs[0],
          fallbackSpks
        );
        setLanguage(langs[0]);
        setSpeaker(spks[0]);

        if (next.runtime !== "pytorch" && sidecar?.healthy) {
          setSubStatusLine("Stopping Python ROCm sidecar to free VRAM/RAM...");
          try {
            const stopped = await api.managePythonSidecar("stop");
            setSidecar(stopped);
            setSubStatusLine("Switched to native Rust runtime (sidecar stopped).");
          } catch {
            // ignore
          }
        }
      }
    },
    [models, sidecar]
  );

  const handleToggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    void api.setSetting("theme", next);
  };

  const handleChangeAppearance = (next: AppearanceConfig) => {
    setAppearance(next);
    void api.setSetting("appearance_json", JSON.stringify(next));
  };

  const handleToggleSafeCpu = () => {
    const next = !safeCpuMode;
    setSafeCpuMode(next);
    void api.setSetting("safe_cpu_mode", next ? "true" : "false");
    setStatusLine(next ? "Safe CPU mode enabled" : "Safe CPU mode disabled");
  };

  const handleChangeOutputDir = (dir: string) => {
    setOutputDir(dir);
    void api.setSetting("output_dir", dir);
  };

  const handleChooseOutputFolder = async () => {
    const chosen = await api.pickFolder(outputDir || paths.outputs_dir);
    if (chosen) {
      handleChangeOutputDir(chosen);
      setStatusLine(`Output folder set to ${chosen}`);
    }
  };

  const handleSidecarAction = async (action: "start" | "stop" | "restart") => {
    setSidecarBusy(true);
    try {
      const sc = await api.managePythonSidecar(action);
      setSidecar(sc);
      if (sc.healthy) {
        try {
          setHardware(await sidecarHardwareStatus(sc.url));
        } catch {
          // ignore
        }
      }
    } finally {
      setSidecarBusy(false);
    }
  };

  const runSynthesis = async (rawText: string, isPreview: boolean) => {
    const textToSpeak = applyPronunciations(rawText.trim(), pronunciations);
    if (!textToSpeak || !activeModel) return;
    if (progressClearTimerRef.current !== null) {
      window.clearTimeout(progressClearTimerRef.current);
      progressClearTimerRef.current = null;
    }
    if (isPreview) setPreviewBusy(true);
    else setGenerating(true);

    const effectiveProc = safeCpuMode ? "CPU" : processing;
    const effectiveOut = outputDir || settings.output_dir || paths.outputs_dir;
    const useSidecar = activeModel.runtime === "pytorch" && !safeCpuMode;

    setTtsProgress({
      percent: 2,
      stage: useSidecar
        ? "Starting Python GPU sidecar..."
        : "Preparing synthesis...",
      chunk_index: 0,
      total_chunks: 0,
    });
    setStatusLine(
      isPreview ? "Generating voice preview..." : "Generating speech locally..."
    );
    setSubStatusLine(
      useSidecar
        ? "Routing to on-demand Python ROCm sidecar (device=cuda:0, bfloat16)..."
        : `Processing on ${effectiveProc} via native Rust runtime...`
    );

    try {
      let result;
      if (useSidecar) {
        setSidecarBusy(true);
        setTtsProgress({
          percent: 15,
          stage: "Starting Python GPU sidecar...",
          chunk_index: 0,
          total_chunks: 0,
        });
        const sc = await api.managePythonSidecar("start");
        setSidecar(sc);
        setSidecarBusy(false);
        if (!sc.healthy) {
          throw new Error(
            "Python ROCm sidecar failed to start. Check More -> Engine information."
          );
        }
        try {
          setHardware(await sidecarHardwareStatus(sc.url));
        } catch {
          // ignore
        }
        setTtsProgress({
          percent: 35,
          stage: "Synthesizing on GPU sidecar...",
          chunk_index: 0,
          total_chunks: 0,
        });
        const speedMul = Math.max(0.5, Math.min(2.0, 1 + speedPct / 100));
        result = await sidecarSynthesize(sc.url, {
          text: textToSpeak,
          model_id: activeModel.id,
          model_path: activeModel.install_path,
          speaker,
          language,
          speed: speedMul,
          pitch: pitchSt,
          volume_pct: volumePct,
          device: effectiveProc === "CPU" ? "cpu" : "cuda:0",
          dtype: "bfloat16",
          output_format: format,
          output_dir: effectiveOut,
        });
        await api.logActivity({
          action: isPreview ? "Voice preview" : "Generate speech",
          modelName: activeModel.name,
          backendUsed: result.backend_used,
          deviceUsed: result.device_used,
          elapsedMs: result.elapsed_ms,
          status: "ok",
          detail: result.warning || result.filename,
        });
      } else {
        result = await api.generateSpeechOnnx({
          text: textToSpeak,
          model_id: activeModel.id,
          model_name: activeModel.name,
          model_path: activeModel.install_path,
          speaker,
          language,
          speed_pct: speedPct,
          pitch_st: pitchSt,
          volume_pct: volumePct,
          processing: effectiveProc,
          format,
          output_dir: effectiveOut,
        });
      }

      const saved = await api.saveAudioHistory({
        id: result.id,
        project_id: activeProjectId,
        title: title || "Untitled script",
        filename: result.filename,
        text: rawText.trim(),
        model_id: activeModel.id,
        model_name: activeModel.name,
        speaker,
        language,
        backend_used: result.backend_used,
        device_used: result.device_used,
        output_path: result.output_path,
        format: result.format,
        duration_sec: result.duration_sec,
        sample_rate: result.sample_rate,
        channels: result.channels,
        file_size_bytes: result.file_size_bytes,
        elapsed_ms: result.elapsed_ms,
        waveform_json: JSON.stringify(result.waveform),
      });

      setActiveAudio(saved);
      setPrimaryTab("audio");
      setAudioSubTab("playback");
      setTtsProgress({
        percent: 100,
        stage: `Saved in ${(result.elapsed_ms / 1000).toFixed(1)} s`,
        chunk_index: 0,
        total_chunks: 0,
      });
      progressClearTimerRef.current = window.setTimeout(() => {
        setTtsProgress(null);
        progressClearTimerRef.current = null;
      }, 1800);
      setStatusLine(`Saved ${saved.filename}`);
      setSubStatusLine(
        result.warning
          ? `Saved in ${(result.elapsed_ms / 1000).toFixed(1)} s · ${result.warning}`
          : `Saved in ${(result.elapsed_ms / 1000).toFixed(1)} s (${result.device_used})`
      );

      const [h, a] = await Promise.all([
        api.listAudioHistory(),
        api.listActivity(),
      ]);
      setHistory(h);
      setActivity(a);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setTtsProgress(null);
      setStatusLine(`Error: ${msg}`);
      setSubStatusLine("Check More -> Engine information or Model Library.");
    } finally {
      setGenerating(false);
      setPreviewBusy(false);
      setSidecarBusy(false);
    }
  };

  const handleSelectProject = (proj: ProjectRecord) => {
    setActiveProjectId(proj.id);
    setTitle(proj.title);
    setScript(proj.script);
    setSelectedModelId(proj.model_id);
    setLanguage(proj.language);
    setSpeaker(proj.speaker);
    setSpeedPct(proj.speed_pct);
    setPitchSt(proj.pitch_st);
    setVolumePct(proj.volume_pct);
    setProcessing(proj.processing);
    setFormat(proj.format);
  };

  const handleCreateProject = async () => {
    const created = await api.saveProject({
      title: `Untitled script ${projects.length + 1}`,
      script: "",
      model_id: selectedModelId,
      language,
      speaker,
      speed_pct: 0,
      pitch_st: 0,
      volume_pct: 0,
      processing,
      format,
    });
    const list = await api.listProjects();
    setProjects(list);
    handleSelectProject(created);
    setShowProjectsModal(false);
    setPrimaryTab("script");
  };

  const handleOpenCopy = async (proj: ProjectRecord) => {
    const copy = await api.saveProject({
      title: `${proj.title || "Untitled script"} (copy)`,
      script: proj.script,
      model_id: proj.model_id,
      language: proj.language,
      speaker: proj.speaker,
      speed_pct: proj.speed_pct,
      pitch_st: proj.pitch_st,
      volume_pct: proj.volume_pct,
      processing: proj.processing,
      format: proj.format,
    });
    setProjects(await api.listProjects());
    handleSelectProject(copy);
  };

  const handleImportProject = async (file: File) => {
    const raw = await file.text();
    let payload = {
      title: file.name.replace(/\.(json|txt|md)$/i, "") || "Imported script",
      script: raw,
      model_id: selectedModelId,
      language,
      speaker,
      speed_pct: speedPct,
      pitch_st: pitchSt,
      volume_pct: volumePct,
      processing,
      format,
    };
    if (file.name.toLowerCase().endsWith(".json")) {
      try {
        const parsed = JSON.parse(raw) as Partial<ProjectRecord>;
        payload = {
          ...payload,
          title: parsed.title || payload.title,
          script: parsed.script ?? raw,
          model_id: parsed.model_id || payload.model_id,
          language: parsed.language || payload.language,
          speaker: parsed.speaker || payload.speaker,
          speed_pct: parsed.speed_pct ?? payload.speed_pct,
          pitch_st: parsed.pitch_st ?? payload.pitch_st,
          volume_pct: parsed.volume_pct ?? payload.volume_pct,
          processing: parsed.processing || payload.processing,
          format: parsed.format || payload.format,
        };
      } catch {
        // fallback to raw text
      }
    }
    const created = await api.saveProject(payload);
    setProjects(await api.listProjects());
    handleSelectProject(created);
    setStatusLine(`Imported project "${created.title}"`);
  };

  const handleExportCurrentProject = () => {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            title,
            script,
            model_id: selectedModelId,
            language,
            speaker,
            speed_pct: speedPct,
            pitch_st: pitchSt,
            volume_pct: volumePct,
            processing,
            format,
          },
          null,
          2
        ),
      ],
      { type: "application/json" }
    );
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(title || "untitled_script").replace(/[^a-z0-9_-]+/gi, "_")}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDeleteProject = async (id: string) => {
    await api.deleteProject(id);
    const list = await api.listProjects();
    setProjects(list);
    if (activeProjectId === id && list[0]) {
      handleSelectProject(list[0]);
    }
  };

  const handleDeleteAudio = async (id: string) => {
    await api.deleteAudioHistory(id, true);
    const list = await api.listAudioHistory();
    setHistory(list);
    if (activeAudio?.id === id) {
      setActiveAudio(list[0] ?? null);
    }
  };

  const handlePasteScript = async () => {
    try {
      const txt = await navigator.clipboard.readText();
      if (txt) {
        setScript((prev) => (prev ? `${prev}\n${txt}` : txt));
        setPrimaryTab("script");
        setStatusLine("Pasted script from clipboard");
      }
    } catch {
      setStatusLine("Clipboard access denied — paste directly inside the Script box (Ctrl+V).");
    }
  };

  const handleImportManuscript = async (file: File) => {
    const content = await file.text();
    setScript(content);
    setTitle(file.name.replace(/\.(txt|md)$/i, "") || title);
    setPrimaryTab("script");
    setStatusLine(`Imported manuscript "${file.name}"`);
  };

  const activeWaveform = useMemo(() => {
    if (!activeAudio) return [];
    try {
      return JSON.parse(activeAudio.waveform_json) as number[];
    } catch {
      return [];
    }
  }, [activeAudio]);

  const chunks = useMemo(() => splitIntoChunks(script), [script]);
  const wordCount = script.trim() ? script.trim().split(/\s+/).length : 0;
  const progress = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  if (!ready) {
    return (
      <div className="flex h-full items-center justify-center bg-vs-bg text-vs-textMuted">
        Loading Voice Studio Local...
      </div>
    );
  }

  const effectiveProcLabel = safeCpuMode ? "CPU" : processing;
  const bottomSummary = `${activeModel?.name.split(" · ")[0] || "Engine"} · ${effectiveProcLabel} · ${format}`;

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-vs-bg text-vs-text">
      {/* Hidden file input for Import manuscript */}
      <input
        ref={manuscriptInputRef}
        type="file"
        accept=".txt,.md"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleImportManuscript(f);
          e.target.value = "";
        }}
      />

      {/* Hidden shared audio element for Playback */}
      {blobUrl && (
        <audio
          ref={audioRef}
          src={blobUrl}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setCurrentTime(0);
          }}
          onLoadedMetadata={(e) => {
            if (
              Number.isFinite(e.currentTarget.duration) &&
              e.currentTarget.duration > 0
            ) {
              setDuration(e.currentTarget.duration);
            }
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        />
      )}

      <TopBar
        theme={theme}
        textSize={appearance.textSize}
        safeCpuMode={safeCpuMode}
        onToggleTheme={handleToggleTheme}
        onChangeTextSize={(size) =>
          handleChangeAppearance({ ...appearance, textSize: size })
        }
        onToggleSafeCpuMode={handleToggleSafeCpu}
        onOpenProjects={() => setShowProjectsModal(true)}
        onOpenModels={() => setShowModelsModal(true)}
        onOpenFeatured={() => setShowFeaturedModal(true)}
        onOpenCustomModels={() => setShowCustomModal(true)}
        onOpenAppearance={() => setShowAppearanceModal(true)}
        onOpenPronunciation={() => setShowPronunciationModal(true)}
        onOpenSettings={() => setShowSettingsModal(true)}
        onOpenOutputs={() =>
          void api.revealInExplorer(outputDir || paths.outputs_dir || "")
        }
        onOpenLogs={() => {
          setPrimaryTab("audio");
          setAudioSubTab("activity");
        }}
        onPasteScript={() => void handlePasteScript()}
        onImportManuscript={() => manuscriptInputRef.current?.click()}
        onTrySampleScript={() => {
          setScript(SAMPLE_SCRIPT);
          setPrimaryTab("script");
        }}
        onClearScript={() => {
          setScript("");
          setPrimaryTab("script");
        }}
        onOpenReportAi={() => setShowReportAi(true)}
        onOpenInfoDialog={(dlgTitle, body) =>
          setInfoDialog({ title: dlgTitle, body })
        }
      />

      {/* Workspace Body */}
      <main className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden px-4 pb-2.5 pt-2.5">
        {/* Editable Script Title */}
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Untitled script"
          className="vs-input shrink-0 py-1.5 text-[14px] font-semibold"
        />

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left/Center Pane */}
          <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
            {/* Primary Tabs */}
            <div className="mb-2.5 flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPrimaryTab("script")}
                className={`border px-4 py-1.5 font-semibold transition ${
                  primaryTab === "script"
                    ? "border-vs-accent/70 bg-vs-accentSoft text-vs-accent"
                    : "border-transparent bg-transparent text-vs-textMuted hover:bg-vs-panel hover:text-vs-text"
                }`}
              >
                Script
              </button>
              <button
                type="button"
                onClick={() => setPrimaryTab("audio")}
                className={`border px-4 py-1.5 font-semibold transition ${
                  primaryTab === "audio"
                    ? "border-vs-accent/70 bg-vs-accentSoft text-vs-accent"
                    : "border-transparent bg-transparent text-vs-textMuted hover:bg-vs-panel hover:text-vs-text"
                }`}
              >
                Audio &amp; history
              </button>
            </div>

            {primaryTab === "script" ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden">
                <div className="vs-panel flex min-h-0 flex-1 flex-col p-3">
                  <textarea
                    value={script}
                    onChange={(e) => setScript(e.target.value)}
                    placeholder="Type or paste your script here. Everything stays offline on this PC."
                    className="vs-input flex-1 resize-none border-vs-border bg-vs-input p-3 leading-relaxed"
                  />
                  <div className="mt-2 flex items-center justify-between text-[11.5px] text-vs-textDim">
                    <span className="font-mono">
                      {wordCount} words · {script.length} characters · {chunks.length} chunk
                      {chunks.length === 1 ? "" : "s"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setScript("")}
                      className="text-vs-textDim hover:text-vs-text"
                    >
                      Clear
                    </button>
                  </div>
                </div>

                <div className="vs-panel max-h-[150px] shrink-0 overflow-y-auto p-3">
                  <div className="mb-1.5 flex items-center justify-between">
                    <h3 className="text-[12px] font-semibold text-vs-textMuted">
                      Auto-chunk preview (sentence boundaries)
                    </h3>
                    <span className="font-mono text-[11px] text-vs-textDim">
                      {chunks.length} segment{chunks.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  {chunks.length === 0 ? (
                    <p className="text-[11.5px] text-vs-textDim">
                      Enter text above to preview how sentences will be chunked for synthesis.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {chunks.map((chunk, idx) => (
                        <div
                          key={idx}
                          className="flex gap-2.5 border border-vs-border bg-vs-input px-2.5 py-1.5"
                        >
                          <span className="shrink-0 font-mono text-[11px] text-vs-accent">
                            #{idx + 1}
                          </span>
                          <span className="flex-1 text-vs-textMuted">{chunk}</span>
                          <span className="shrink-0 font-mono text-[10.5px] text-vs-textDim">
                            {chunk.length}c
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* Audio & history sub-tabs */
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
                <div className="flex shrink-0 items-end gap-0.5">
                  {(
                    [
                      ["playback", "Playback"],
                      ["recent", "Recent audio"],
                      ["activity", "Activity"],
                    ] as [AudioSubTab, string][]
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setAudioSubTab(id)}
                      className={`border px-3.5 py-1.5 font-medium transition ${
                        audioSubTab === id
                          ? "border-b-vs-panel border-vs-borderStrong bg-vs-panel text-vs-text"
                          : "border-transparent bg-vs-panelAlt text-vs-textMuted hover:text-vs-text"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="vs-panel -mt-px flex min-h-0 flex-1 flex-col overflow-y-auto p-4">
                  {audioSubTab === "playback" && (
                    <div className="flex flex-col gap-3">
                      <div>
                        <h3 className="text-[15px] font-semibold text-vs-text">
                          Playback
                        </h3>
                        <p className="mt-1 text-[12px] text-vs-textMuted">
                          {activeAudio
                            ? `Playing: ${activeAudio.filename}`
                            : "No generated audio yet. Click Generate speech to render your script."}
                        </p>
                      </div>

                      <WaveformCanvas
                        waveform={activeWaveform}
                        progress={progress}
                        onSeek={(ratio) => {
                          if (audioRef.current && duration > 0) {
                            audioRef.current.currentTime = ratio * duration;
                            setCurrentTime(ratio * duration);
                          }
                        }}
                      />

                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          disabled={!blobUrl}
                          onClick={() => void audioRef.current?.play()}
                          className="vs-btn px-4 py-1.5"
                        >
                          Play
                        </button>
                        <button
                          type="button"
                          disabled={!blobUrl || !playing}
                          onClick={() => audioRef.current?.pause()}
                          className="vs-btn px-4 py-1.5"
                        >
                          Pause
                        </button>
                        <button
                          type="button"
                          disabled={!blobUrl}
                          onClick={() => {
                            if (audioRef.current) {
                              audioRef.current.pause();
                              audioRef.current.currentTime = 0;
                            }
                            setPlaying(false);
                            setCurrentTime(0);
                          }}
                          className="vs-btn px-4 py-1.5"
                        >
                          Stop
                        </button>
                        <button
                          type="button"
                          disabled={!activeAudio}
                          onClick={() =>
                            activeAudio &&
                            void api.openInDefaultPlayer(activeAudio.output_path)
                          }
                          className="vs-btn px-4 py-1.5"
                        >
                          Open in player
                        </button>
                      </div>

                      <p className="font-mono text-[12px] text-vs-text">
                        {formatTime(currentTime)} / {formatTime(duration)}
                      </p>

                      <div>
                        <label className="mb-1.5 block text-[12px] text-vs-textMuted">
                          Playback volume
                        </label>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={playbackVolume}
                          onChange={(e) => setPlaybackVolume(Number(e.target.value))}
                          className="vs-slider w-full"
                        />
                      </div>

                      <div className="mt-1 space-y-2 border-t border-vs-border pt-3">
                        <p className="text-[11.5px] text-vs-textMuted">
                          Speech in this app is generated by AI voice models. Results can be unexpected or inappropriate.
                        </p>
                        <button
                          type="button"
                          onClick={() => setShowReportAi(true)}
                          className="vs-btn px-3.5 py-1.5"
                        >
                          Report AI content
                        </button>
                      </div>
                    </div>
                  )}

                  {audioSubTab === "recent" && (
                    <div className="space-y-2">
                      {history.length === 0 ? (
                        <p className="py-8 text-center text-xs text-vs-textDim">
                          Generated audio files will appear here.
                        </p>
                      ) : (
                        history.map((item) => (
                          <div
                            key={item.id}
                            className={`flex items-center justify-between gap-3 border px-3 py-2.5 ${
                              activeAudio?.id === item.id
                                ? "border-vs-accent bg-vs-accentSoft/35"
                                : "border-vs-border bg-vs-input"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-mono text-[12px] font-semibold text-vs-text">
                                {item.filename}
                              </p>
                              <p className="mt-0.5 truncate text-[11.5px] text-vs-textMuted">
                                {item.text}
                              </p>
                              <p className="mt-0.5 font-mono text-[10.5px] text-vs-textDim">
                                {item.model_name} · {formatTime(item.duration_sec)} ·{" "}
                                {formatBytes(item.file_size_bytes)} ·{" "}
                                {(item.elapsed_ms / 1000).toFixed(1)}s
                              </p>
                            </div>
                            <div className="flex shrink-0 items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveAudio(item);
                                  setAudioSubTab("playback");
                                }}
                                className="vs-btn px-2.5 py-1"
                              >
                                Load
                              </button>
                              <button
                                type="button"
                                onClick={() => void api.revealInExplorer(item.output_path)}
                                className="vs-btn px-2 py-1"
                                title="Show in Explorer / Export"
                              >
                                <FolderOpen className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteAudio(item.id)}
                                className="vs-btn border-rose-500/30 px-2 py-1 text-rose-400 hover:border-rose-400"
                                title="Delete audio"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  )}

                  {audioSubTab === "activity" && (
                    <div className="flex min-h-0 flex-1 flex-col gap-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            void api.clearActivity().then(async () => {
                              setActivity(await api.listActivity());
                            });
                          }}
                          className="vs-btn px-3.5 py-1.5"
                        >
                          Clear log
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowSettingsModal(true)}
                          className="vs-btn px-3.5 py-1.5"
                        >
                          Open logs
                        </button>
                      </div>

                      <div className="flex-1 overflow-y-auto border border-vs-border bg-vs-input p-3 font-mono text-[11.5px] leading-relaxed">
                        {activity.length === 0 ? (
                          <p className="text-vs-textDim">
                            [ready] Select an engine and voice, enter text, then click &apos;Generate speech&apos;.
                          </p>
                        ) : (
                          activity.map((log) => {
                            const t = new Date(log.timestamp).toLocaleTimeString(
                              undefined,
                              { hour12: false }
                            );
                            return (
                              <div key={log.id} className="mb-1 text-vs-textMuted">
                                <span style={{ color: "var(--vs-secondary)" }}>
                                  [{t}]
                                </span>{" "}
                                <span className="text-vs-text">{log.action}</span> ·{" "}
                                {log.model_name} | backend={log.backend_used} | device=
                                {log.device_used} | {(log.elapsed_ms / 1000).toFixed(2)}s
                                {log.detail ? ` | ${log.detail}` : ""}
                              </div>
                            );
                          })
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <RightSidebar
            models={models}
            selectedModelId={selectedModelId}
            language={language}
            speaker={speaker}
            speedPct={speedPct}
            pitchSt={pitchSt}
            volumePct={volumePct}
            processing={processing}
            safeCpuMode={safeCpuMode}
            format={format}
            outputDir={outputDir}
            sidecar={sidecar}
            previewBusy={previewBusy}
            onSelectModel={(id) => void handleSelectModel(id)}
            onChangeLanguage={setLanguage}
            onChangeSpeaker={setSpeaker}
            onChangeSpeed={setSpeedPct}
            onChangePitch={setPitchSt}
            onChangeVolume={setVolumePct}
            onResetDelivery={() => {
              setSpeedPct(0);
              setPitchSt(0);
              setVolumePct(0);
            }}
            onChangeProcessing={setProcessing}
            onChangeFormat={setFormat}
            onChangeOutputDir={handleChangeOutputDir}
            onChooseOutputFolder={() => void handleChooseOutputFolder()}
            onOpenOutputFolder={() =>
              void api.revealInExplorer(outputDir || paths.outputs_dir || "")
            }
            onPreview={() =>
              void runSynthesis(
                "Hello, this is a quick voice preview from Voice Studio Local.",
                true
              )
            }
            onBrowseVoices={() => setShowModelsModal(true)}
          />
        </div>
      </main>

      <BottomBar
        statusLine={statusLine}
        subStatusLine={subStatusLine}
        summary={bottomSummary}
        busy={generating || previewBusy}
        canGenerate={Boolean(script.trim() && activeModel)}
        progress={ttsProgress}
        onGenerate={() => void runSynthesis(script, false)}
      />

      {/* Modals */}
      {showModelsModal && (
        <ModelLibraryModal
          models={models}
          modelsDir={paths.models_dir || ""}
          selectedModelId={selectedModelId}
          downloadProgress={downloadProgress}
          onClose={() => setShowModelsModal(false)}
          onRefresh={async () => {
            const [m, a] = await Promise.all([
              api.listModels(),
              api.listActivity(),
            ]);
            setModels(m);
            setActivity(a);
          }}
          onOpenFeaturedModels={() => {
            setShowModelsModal(false);
            setShowFeaturedModal(true);
          }}
          onOpenCustomModels={(repo) => {
            setCustomRepoPrefill(repo);
            setShowCustomModal(true);
          }}
          onOpenSettings={() => setShowSettingsModal(true)}
          onSelectForStudio={(m) => void handleSelectModel(m.id)}
        />
      )}

      {showFeaturedModal && (
        <FeaturedModelsModal
          libraryModels={models}
          onClose={() => setShowFeaturedModal(false)}
          onModelAdded={async () => {
            const [m, a] = await Promise.all([
              api.listModels(),
              api.listActivity(),
            ]);
            setModels(m);
            setActivity(a);
          }}
          onOpenModelLibrary={() => {
            setShowFeaturedModal(false);
            setShowModelsModal(true);
          }}
          onOpenCustomDownloader={(repo) => {
            setCustomRepoPrefill(repo);
            setShowCustomModal(true);
          }}
        />
      )}

      {showCustomModal && (
        <CustomModelsModal
          initialRepoId={customRepoPrefill}
          downloadProgress={downloadProgress}
          onClose={() => {
            setShowCustomModal(false);
            setCustomRepoPrefill(undefined);
          }}
          onDownloaded={async () => {
            const [m, a] = await Promise.all([
              api.listModels(),
              api.listActivity(),
            ]);
            setModels(m);
            setActivity(a);
          }}
        />
      )}

      {showProjectsModal && (
        <ProjectsModal
          projects={projects}
          activeProjectId={activeProjectId}
          onClose={() => setShowProjectsModal(false)}
          onSelectProject={handleSelectProject}
          onCreateNew={() => void handleCreateProject()}
          onOpenCopy={(p) => void handleOpenCopy(p)}
          onImportProject={handleImportProject}
          onExportCurrent={handleExportCurrentProject}
          onDeleteProject={(id) => void handleDeleteProject(id)}
        />
      )}

      {showAppearanceModal && (
        <AppearanceModal
          theme={theme}
          appearance={appearance}
          onToggleTheme={handleToggleTheme}
          onChange={handleChangeAppearance}
          onClose={() => setShowAppearanceModal(false)}
        />
      )}

      {showPronunciationModal && (
        <PronunciationModal
          entries={pronunciations}
          onSave={async (next) => {
            setPronunciations(next);
            await api.setSetting("pronunciations_json", JSON.stringify(next));
          }}
          onClose={() => setShowPronunciationModal(false)}
        />
      )}

      {showSettingsModal && (
        <SettingsModal
          settings={settings}
          paths={paths}
          sidecar={sidecar}
          hardware={hardware}
          sidecarBusy={sidecarBusy}
          onClose={() => setShowSettingsModal(false)}
          onSaveSetting={async (key, value) => {
            await api.setSetting(key, value);
            if (key === "output_dir") setOutputDir(value);
            setSettings(await api.getSettings());
          }}
          onSidecarAction={handleSidecarAction}
        />
      )}

      {showReportAi && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-vs-borderStrong bg-vs-panel p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-vs-text">
                Local AI Content Notice
              </h3>
              <button
                type="button"
                onClick={() => setShowReportAi(false)}
                className="text-vs-textMuted hover:text-vs-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 text-[12.5px] leading-relaxed text-vs-textMuted">
              All speech synthesis in Voice Studio Local runs locally on your PC — no scripts or audio leave your machine. If a downloaded third-party Hugging Face model produces unexpected or inappropriate output, report the issue directly on that model&rsquo;s Hugging Face card.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setShowReportAi(false)}
                className="vs-btn-accent px-4 py-1.5"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {infoDialog && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md border border-vs-borderStrong bg-vs-panel p-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-semibold text-vs-text">
                {infoDialog.title}
              </h3>
              <button
                type="button"
                onClick={() => setInfoDialog(null)}
                className="text-vs-textMuted hover:text-vs-text"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-3 whitespace-pre-line text-[12.5px] leading-relaxed text-vs-textMuted">
              {infoDialog.body}
            </p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setInfoDialog(null)}
                className="vs-btn-accent px-4 py-1.5"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
