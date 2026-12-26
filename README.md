# Voice Studio Local (v0.3.0)

[![License: MIT](https://img.shields.io/badge/License-MIT-2dd4bf.svg)](./LICENSE)
[![Release](https://img.shields.io/github/v/release/RajputChirag27/voice-studio-local?color=2dd4bf)](https://github.com/RajputChirag27/voice-studio-local/releases/latest)
[![Platform](https://img.shields.io/badge/Platform-Windows%2010%2F11%20x64-0ea5e9)](#1-install--launch-windows)
[![Stack](https://img.shields.io/badge/Built%20with-Tauri%20v2%20%7C%20Rust%20%7C%20React-11222b)](#architecture)

Offline-first Windows desktop Text-to-Speech (TTS) studio built with **Tauri v2 + Rust + React (TypeScript + Tailwind CSS)**. Features **real native Rust 24 kHz Kokoro 82M & Piper VITS ONNX neural synthesis** on **DirectML GPU / CPU** (zero Python needed!), direct Hugging Face downloads with live speed & ETA, bundled SQLite storage, and an on-demand Python GPU sidecar auto-router for **Qwen3-TTS**, **Chatterbox**, **Indic Parler-TTS**, and `transformers` models on **AMD ROCm** or **NVIDIA CUDA**.

---

## Screenshots

| Dark Studio — Playback & Waveform | Light Mode — Script & Auto-Chunking |
| :---: | :---: |
| ![Voice Studio Local Dark Mode Playback](./docs/screenshots/studio-dark.png) | ![Voice Studio Local Light Mode Script](./docs/screenshots/studio-light.png) |

| Model Library & Live Downloads | Featured Models |
| :---: | :---: |
| ![Model Library](./docs/screenshots/model-library.png) | ![Featured Models](./docs/screenshots/featured-models.png) |

---

## Architecture

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Desktop Shell** | Tauri v2 (WebView2) + React 18 + Vite 6 + TypeScript + Tailwind CSS | Workspace UI, HTML5 Canvas waveform playback, Light/Dark themes, custom palettes & fonts, modals |
| **Native Rust Core (`src-tauri/`)** | `rusqlite` (bundled SQLite), `reqwest` (streaming HTTP), `ort` `2.0.0-rc.15` (`directml`), `hound` | Local DB (`models`, `projects`, `audio_history`, `activity_logs`, `settings`), direct Hugging Face downloader with `hf-download-progress` events, native **Kokoro 82M & Piper VITS** ONNX Runtime + DirectML (`DirectML.dll` bundled), pitch/volume WAV processing & waveform extraction |
| **On-Demand Python Sidecar (`backend/`)** | FastAPI + Uvicorn + `huggingface_hub` + `soundfile` + `pydub` | Spawned **only** when a PyTorch model (`Qwen3-TTS`, `Chatterbox`, `Indic Parler-TTS`, or custom `pytorch`/`safetensors` repo) is selected; probes `cuda:0` (`bfloat16` when supported) and shuts down automatically when switching back to ONNX/built-in voices or closing the app |

---

## Usage Guide

### 1. Install & Launch (Windows)
1. Download and run **`Voice Studio Local_0.3.0_x64-setup.exe`** from the [GitHub Releases](https://github.com/RajputChirag27/voice-studio-local/releases/latest) page (current-user NSIS installer — no admin UAC prompt required; includes `DirectML.dll`). An `.msi` installer is also available.
2. **Required for Kokoro 82M / Piper ONNX phonemes:** install **eSpeak NG** (`winget install --id eSpeak-NG.eSpeak-NG --exact`) or extract `espeak-ng.exe` + `espeak-ng-data\` into `%LOCALAPPDATA%\VoiceStudioLocal\tools\espeak-ng\`. The app auto-detects `eSpeak NG` from `%LOCALAPPDATA%\VoiceStudioLocal\tools\espeak-ng\`, `C:\Program Files\eSpeak NG\`, and `PATH`.
3. Launch **Voice Studio Local** from the Start Menu or desktop shortcut.
4. On first launch, the app automatically initializes:
   - SQLite database: `%APPDATA%\com.voicestudiolocal.desktop\voice_studio_v2.db`
   - Models library: `%LOCALAPPDATA%\VoiceStudioLocal\models\library\`
   - Default outputs folder: `%LOCALAPPDATA%\VoiceStudioLocal\outputs\`

### 2. Write & Generate Speech
1. Edit the script title at the top of the workspace.
2. In the **Script** tab, type/paste your script — or use **More ▾ → Import manuscript** (`.txt` / `.md`) or **Paste script**.
   - Live word/character counts and **Auto-chunk preview (sentence boundaries)** update automatically.
3. In the **Voice** panel on the right:
   - Pick a **Voice engine** (`Kokoro 82M · starter voices`, `Piper EN · LJ Speech`, or the built-in zero-download `System SAPI · Offline voices`).
   - Pick a **Language** and **Speaker** (for `Kokoro 82M`, all **54 named voices** filter dynamically across American English, British English, Spanish, French, Hindi, Italian, Portuguese, Japanese, and Chinese).
   - Click **Preview** for a quick test clip, or **Browse voices** to open the Model Library.
4. Adjust **Delivery** sliders (**Speed** `-50%`..`+100%`, **Pitch** `-12`..`+12` st, **Volume** `-50%`..`+50%`, or **Reset delivery**).
5. Configure **Output**:
   - **Processing:** `CPU`, `DirectML` (NVIDIA / AMD / Intel DirectX 12 GPU), or `Auto GPU / ROCm`.
   - **File format:** `WAV` or `MP3` *(MP3 uses `ffmpeg` if on `PATH`; otherwise saves safely as WAV with a notice).*
   - **Output folder:** **Choose folder** (native Windows picker) or **Open folder**.
6. Click **Generate speech**. Playback loads automatically in **Audio & history → Playback**.

### 3. Model Library, Featured Models & Custom Hugging Face Repos
- **Model Library (`Models`):** Filter by **All | Installed | Built in | Custom**, inspect license/runtime/size, download with **live `%`, `downloaded / total`, `MB/s`, and ETA**, verify files, or remove.
- **Featured Models (`Featured`):** Browse curated trending TTS repos (**Kitten TTS 2 Mini**, **Libra TTS**, **Chatterbox Multilingual**, **Indic Parler-TTS** with gated token badge, **Chatterbox Multilingual ONNX**, **Kokoro 82M**, **Qwen3-TTS 1.7B**, **Piper EN LJ Speech**) and add them directly to your library.
- **Custom Hugging Face Downloader (`Models → Custom models`):** Paste any Hugging Face repo ID or URL (+ optional read-only `hf_...` token for gated repos), inspect files and auto-detected runtime (`ONNX` vs `PyTorch / ROCm`), select files, stream progress with speed/ETA, and register under **Custom**.

### 4. Projects, Pronunciation Dictionary & Customization
- **Projects & script recovery (`Projects`):** Auto-saved in SQLite; supports **New script**, **Open copy**, **Import project** (`.json`, `.txt`, `.md`), and **Export current project** (`.json`).
- **Pronunciation dictionary (`More ▾ → Pronunciation dictionary`):** Custom word → spoken replacement rules applied automatically before synthesis.
- **Appearance & fonts (`More ▾ → Appearance & fonts...`):** Light/Dark mode (white text on selection highlights in light mode), 6 preset color palettes, custom primary/secondary accent colors, primary/secondary font selectors, and interface text size (`12px`–`15px`).
- **Safe CPU mode (`More ▾ → Safe CPU mode`):** Forces CPU-only processing.

### 5. GPU Setup (AMD ROCm & NVIDIA CUDA)
- **ONNX models (Kokoro 82M, Piper VITS):** Use **DirectML** via bundled `DirectML.dll` — works on **NVIDIA GeForce/RTX**, **AMD Radeon**, and **Intel Arc/Iris** GPUs on Windows 10/11 with automatic CPU fallback (no CUDA Toolkit or ROCm install needed).
- **PyTorch sidecar models (`Qwen3-TTS`, `Chatterbox`, `Indic Parler-TTS`, `transformers`):**
  1. Use a **Python 3.12** venv with **PyTorch ROCm** (AMD) or **PyTorch CUDA** (NVIDIA) — do **not** overwrite an existing PyTorch venv.
  2. Install the sidecar packages (`pip install -r backend\requirements.txt`) plus the engine package you need (`qwen-tts`, `chatterbox-tts`, `parler-tts`, or `transformers`).
  3. Set **More ▾ → Engine information → Python executable** to `<your-venv>\Scripts\python.exe`.

### 6. Real Neural Inference Notes
- **Kokoro 82M ONNX (all 54 voices, 24 kHz):** Verified native Rust `ort` inference on `DirectML (ONNX RT)` — zero Python, zero SAPI fallback (`10.15s @ 24000 Hz`, `peak=0.721`, `rms=0.073`, generated in `7.22s` in debug mode including initial model load).
- **Piper VITS ONNX:** Auto-detected for any `*.onnx` + `*.onnx.json` (`phoneme_id_map`) voice pack and executed natively in Rust (`ort` DirectML/CPU) + `eSpeak NG`.
- **System SAPI (`System SAPI · Offline voices`):** Explicit zero-download option only — never disguised under neural models.
- **PyTorch GPU sidecar (`backend/main.py`):** Auto-detects `qwen_tts`, `chatterbox`, `parler_tts`, and `transformers` (`bark`, `speecht5`, `vits`) from `config.json` and surfaces a clear error if a required package isn't installed yet.

---

## Development Guide

See **[CONTRIBUTING.md](./CONTRIBUTING.md)** for full contributor guidelines, repo layout, and steps for adding new ONNX or PyTorch model adapters.

### Prerequisites
- Node.js 20+ & npm
- Rust & Cargo (`stable-x86_64-pc-windows-msvc`)
- Visual Studio C++ Build Tools (MSVC v143+, Windows 10/11 SDK)
- Microsoft Edge WebView2 Runtime
- eSpeak NG 1.52.0 *(for Kokoro / Piper phonemes)*
- Python 3.11 / 3.12 *(optional, only for `backend/` sidecar)*

### Commands
```powershell
# 1. Install frontend dependencies
npm install

# 2. (Optional) Set up Python sidecar venv
python -m venv backend\.venv
backend\.venv\Scripts\pip install -r backend\requirements.txt

# 3. Run in dev mode with hot-reload
npm run tauri dev

# 4. Run checks & tests
npx tsc --noEmit && npm run build
python -m py_compile backend/main.py backend/engines.py backend/audio_utils.py
cd src-tauri && cargo check --all-targets

# 5. Optional: test real Kokoro 82M neural synthesis (requires downloaded Kokoro + eSpeak NG)
cd src-tauri && cargo test --lib test_real_kokoro_synth -- --ignored --nocapture

# 6. Build release Windows installers (.exe & .msi)
npm run tauri build
```

Generated installers:
- `src-tauri/target/release/bundle/nsis/Voice Studio Local_0.3.0_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/Voice Studio Local_0.3.0_x64_en-US.msi`

### Core Tauri Commands
`list_models`, `add_featured_model`, `inspect_hf_repo`, `download_hf_files`, `verify_model_files`, `remove_model`, `generate_speech_onnx`, `manage_python_sidecar`, `pick_folder`, `db_clear_activity`.

---

## Troubleshooting
- **eSpeak NG not found:** Install via `winget install --id eSpeak-NG.eSpeak-NG --exact` or place `espeak-ng.exe` + `espeak-ng-data\` in `%LOCALAPPDATA%\VoiceStudioLocal\tools\espeak-ng\`.
- **Missing `DirectML.dll`:** Use the NSIS `.exe` or `.msi` installer (both bundle `DirectML.dll` beside `voice-studio-local.exe`).
- **MP3 saves as WAV:** Install `ffmpeg` on `PATH` and restart the app.
- **Gated model returns HTTP 401/403:** Accept the model licence on Hugging Face and paste a read-only `hf_...` token in **Custom models**.
- **Third-party model licences:** Always check individual model cards before commercial use and obtain consent before cloning any voice.
