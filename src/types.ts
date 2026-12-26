export interface ModelRecord {
  id: string;
  name: string;
  repo_id: string;
  category: "builtin" | "custom" | string;
  runtime: "onnx" | "pytorch" | "sapi" | string;
  runs_on: string;
  size_bytes: number;
  size_label: string;
  licence: string;
  commercial_use: boolean;
  description: string;
  languages_json: string;
  speakers_json: string;
  installed: boolean;
  install_path: string | null;
  manifest_json: string | null;
  model_page_url: string;
  created_at: string;
}

export interface ProjectRecord {
  id: string;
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
  updated_at: string;
  created_at: string;
}

export interface AudioHistoryRecord {
  id: string;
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
  created_at: string;
}

export interface ActivityRecord {
  id: string;
  timestamp: string;
  action: string;
  model_name: string;
  backend_used: string;
  device_used: string;
  elapsed_ms: number;
  status: string;
  detail: string;
}

export interface HfFileEntry {
  path: string;
  size: number;
  recommended: boolean;
  kind: string;
}

export interface HfRepoInspection {
  repo_id: string;
  detected_runtime: "onnx" | "pytorch" | string;
  licence: string;
  gated: boolean;
  model_page_url: string;
  files: HfFileEntry[];
  recommended_bytes: number;
  total_bytes: number;
}

export interface HfDownloadProgress {
  repo_id: string;
  file: string;
  file_index: number;
  total_files: number;
  downloaded_bytes: number;
  total_bytes: number;
  speed_bps: number;
  eta_sec: number;
  percent: number;
  status: "downloading" | "verifying" | "completed" | "error" | string;
  error: string | null;
}

export interface TtsProgress {
  percent: number;
  stage: string;
  chunk_index: number;
  total_chunks: number;
}

export interface PronunciationEntry {
  word: string;
  replacement: string;
}

export interface DownloadResult {
  repo_id: string;
  model_id: string;
  runtime: string;
  install_path: string;
  manifest_path: string;
  downloaded_files: number;
  total_bytes: number;
}

export interface VerifyResult {
  model_id: string;
  valid: boolean;
  checked_files: number;
  missing_files: string[];
  install_path: string | null;
}

export interface SidecarStatus {
  running: boolean;
  healthy: boolean;
  port: number;
  url: string;
  pid: number | null;
  python_path: string | null;
  backend_dir: string | null;
  logs: string[];
}

export interface HardwareStatus {
  gpu_name: string | null;
  rocm_detected: boolean;
  rocm_sdk_path: string | null;
  torch_installed: boolean;
  torch_version: string | null;
  hip_version: string | null;
  preferred_device: string;
  preferred_dtype: string;
  backend_mode: string;
  ffmpeg_available: boolean;
}

export interface GenerateSpeechResult {
  id: string;
  filename: string;
  output_path: string;
  format: string;
  duration_sec: number;
  sample_rate: number;
  channels: number;
  file_size_bytes: number;
  elapsed_ms: number;
  backend_used: string;
  device_used: string;
  waveform: number[];
  warning: string | null;
}
