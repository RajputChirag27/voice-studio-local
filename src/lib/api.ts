import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  ActivityRecord,
  AudioHistoryRecord,
  DownloadResult,
  GenerateSpeechResult,
  HardwareStatus,
  HfDownloadProgress,
  HfFileEntry,
  HfRepoInspection,
  ModelRecord,
  ProjectRecord,
  SidecarStatus,
  TtsProgress,
  VerifyResult,
} from "../types";

export const api = {
  // Core required Tauri commands
  listModels: () => invoke<ModelRecord[]>("list_models"),
  addFeaturedModel: (payload: {
    id: string;
    name: string;
    repo_id: string;
    runtime: string;
    runs_on: string;
    size_bytes: number;
    size_label: string;
    licence: string;
    commercial_use: boolean;
    description: string;
    languages_json: string;
    speakers_json: string;
  }) => invoke<ModelRecord>("add_featured_model", { payload }),
  inspectHfRepo: (repoId: string, token?: string) =>
    invoke<HfRepoInspection>("inspect_hf_repo", {
      repoId,
      token: token?.trim() || null,
    }),
  downloadHfFiles: (payload: {
    repo_id: string;
    files: HfFileEntry[];
    token?: string;
    register_as_custom: boolean;
    model_id?: string;
    model_name?: string;
    licence?: string;
    detected_runtime?: string;
  }) => invoke<DownloadResult>("download_hf_files", { payload }),
  generateSpeechOnnx: (payload: {
    text: string;
    model_id: string;
    model_name: string;
    model_path?: string | null;
    speaker: string;
    language: string;
    speed_pct: number;
    pitch_st: number;
    volume_pct: number;
    processing: string;
    format: string;
    output_dir?: string;
  }) => invoke<GenerateSpeechResult>("generate_speech_onnx", { payload }),
  managePythonSidecar: (action: "start" | "stop" | "status" | "restart") =>
    invoke<SidecarStatus>("manage_python_sidecar", { action }),

  onHfDownloadProgress: (
    handler: (progress: HfDownloadProgress) => void
  ): Promise<UnlistenFn> =>
    listen<HfDownloadProgress>("hf-download-progress", (e) =>
      handler(e.payload)
    ),
  onTtsProgress: (
    handler: (progress: TtsProgress) => void
  ): Promise<UnlistenFn> =>
    listen<TtsProgress>("tts-progress", (e) => handler(e.payload)),

  // Model library helpers
  verifyModelFiles: (modelId: string) =>
    invoke<VerifyResult>("verify_model_files", { modelId }),
  removeModel: (modelId: string) => invoke<void>("remove_model", { modelId }),
  getAppPaths: () => invoke<Record<string, string>>("get_app_paths"),

  // SQLite projects, history, activity, settings
  listProjects: () => invoke<ProjectRecord[]>("db_list_projects"),
  saveProject: (payload: {
    id?: string;
    title: string;
    script: string;
    model_id: string;
    language: string;
    speaker: string;
    speed_pct: number;
    pitch_st: number;
    volume_pct: number;
    processing: string;
    format: string;
  }) => invoke<ProjectRecord>("db_save_project", { payload }),
  deleteProject: (id: string) => invoke<void>("db_delete_project", { id }),

  listAudioHistory: () => invoke<AudioHistoryRecord[]>("db_list_audio_history"),
  saveAudioHistory: (payload: {
    id?: string;
    project_id: string;
    title: string;
    filename: string;
    text: string;
    model_id: string;
    model_name: string;
    speaker: string;
    language: string;
    backend_used: string;
    device_used: string;
    output_path: string;
    format: string;
    duration_sec: number;
    sample_rate: number;
    channels: number;
    file_size_bytes: number;
    elapsed_ms: number;
    waveform_json: string;
  }) => invoke<AudioHistoryRecord>("db_save_audio_history", { payload }),
  deleteAudioHistory: (id: string, deleteFile: boolean) =>
    invoke<void>("db_delete_audio_history", { id, deleteFile }),

  listActivity: () => invoke<ActivityRecord[]>("db_list_activity"),
  clearActivity: () => invoke<void>("db_clear_activity"),
  pickFolder: (initialDir?: string) =>
    invoke<string | null>("pick_folder", {
      initialDir: initialDir?.trim() || null,
    }),
  logActivity: (payload: {
    action: string;
    modelName: string;
    backendUsed: string;
    deviceUsed: string;
    elapsedMs: number;
    status: string;
    detail: string;
  }) => invoke<void>("db_log_activity", payload),

  getSettings: () => invoke<Record<string, string>>("db_get_settings"),
  setSetting: (key: string, value: string) =>
    invoke<void>("db_set_setting", { key, value }),

  // OS helpers
  readAudioFile: (path: string) => invoke<number[]>("read_audio_file", { path }),
  revealInExplorer: (path: string) => invoke<void>("reveal_in_explorer", { path }),
  openInDefaultPlayer: (path: string) =>
    invoke<void>("open_in_default_player", { path }),
  openExternalUrl: (url: string) => invoke<void>("open_external_url", { url }),
  exportAudioCopy: (sourcePath: string, destinationDir: string) =>
    invoke<string>("export_audio_copy", { sourcePath, destinationDir }),
};

export async function sidecarSynthesize(
  baseUrl: string,
  payload: {
    text: string;
    model_id: string;
    model_path: string | null;
    speaker: string;
    language: string;
    speed: number;
    pitch: number;
    volume_pct: number;
    device: string;
    dtype: string;
    output_format: string;
    output_dir?: string;
  }
): Promise<GenerateSpeechResult> {
  const resp = await fetch(`${baseUrl}/synthesize`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!resp.ok) {
    let msg = `Sidecar HTTP ${resp.status}`;
    try {
      const data = (await resp.json()) as { detail?: string };
      if (data.detail) msg = data.detail;
    } catch {
      // ignore
    }
    throw new Error(msg);
  }
  return (await resp.json()) as GenerateSpeechResult;
}

export async function sidecarHardwareStatus(
  baseUrl: string
): Promise<HardwareStatus> {
  const resp = await fetch(`${baseUrl}/system/status`);
  if (!resp.ok) throw new Error(`Sidecar status HTTP ${resp.status}`);
  return (await resp.json()) as HardwareStatus;
}

export async function createAudioBlobUrl(
  filePath: string,
  format: string
): Promise<string> {
  const bytes = await api.readAudioFile(filePath);
  const mime =
    format.toLowerCase() === "mp3"
      ? "audio/mpeg"
      : format.toLowerCase() === "flac"
        ? "audio/flac"
        : "audio/wav";
  return URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: mime }));
}

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatSpeed(bps: number): string {
  if (!bps || bps <= 0) return "calculating...";
  if (bps < 1024) return `${Math.round(bps)} B/s`;
  if (bps < 1024 * 1024) return `${(bps / 1024).toFixed(0)} KB/s`;
  return `${(bps / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function formatEta(sec: number): string {
  if (!sec || sec <= 0) return "--";
  if (sec < 60) return `${sec}s`;
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

export function parseStringArray(json: string, fallback: string[]): string[] {
  try {
    const parsed = JSON.parse(json) as unknown;
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed.map((v) => String(v));
    }
  } catch {
    // ignore
  }
  return fallback;
}

export function splitIntoChunks(text: string, maxChars = 280): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  const sentences = trimmed
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let buf = "";
  for (const s of sentences) {
    if (!buf) {
      buf = s;
    } else if (buf.length + 1 + s.length <= maxChars) {
      buf += " " + s;
    } else {
      chunks.push(buf);
      buf = s;
    }
  }
  if (buf) chunks.push(buf);
  return chunks;
}
