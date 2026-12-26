# Voice Studio Local (v0.3.0)

Offline-first Windows desktop Text-to-Speech (TTS) studio built with **Tauri v2 + Rust + React (TypeScript + Tailwind CSS)**. Features **real native Rust 24 kHz Kokoro 82M & Piper VITS ONNX neural synthesis** on **DirectML GPU / CPU** (zero Python needed!), direct Hugging Face downloads with live speed & ETA, bundled SQLite storage, and an on-demand Python GPU sidecar auto-router for **Qwen3-TTS**, **Chatterbox**, **Indic Parler-TTS**, and `transformers` models on **AMD ROCm** or **NVIDIA CUDA**.

Licensed under the [MIT License](./LICENSE).

---

## Architecture

| Layer | Technology | Responsibility |
| :--- | :--- | :--- |
| **Desktop Shell** | Tauri v2 (WebView2) + React 18 + Vite 6 + TypeScript + Tailwind CSS | Workspace UI, HTML5 Canvas waveform playback, Light/Dark themes, custom palettes & fonts, modals |
| **Native Rust Core (`src-tauri/`)** | `rusqlite` (bundled SQLite), `reqwest` (streaming HTTP), `ort` `2.0.0-rc.15` (`directml`), `hound` | Local DB (`models`, `projects`, `audio_history`, `activity_logs`, `settings`), direct Hugging Face downloader with `hf-download-progress` events, native ONNX Runtime + DirectML (`DirectML.dll` bundled), pitch/volume WAV processing & waveform extraction |
| **On-Demand Python Sidecar (`backend/`)** | FastAPI + Uvicorn + `huggingface_hub` + `soundfile` + `pydub` | Spawned **only** when a PyTorch model (`Qwen3-TTS`, `Chatterbox`, `Indic Parler-TTS`, or custom `pytorch`/`safetensors` repo) is selected; probes `cuda:0` (`bfloat16` when supported) and shuts down automatically when switching back to ONNX/built-in voices or closing the app |

---

## Usage Guide

### 1. Install & Launch (Windows)
1. Download and run **`Voice Studio Local_0.3.0_x64-setup.exe`** from the GitHub Releases page (current-user NSIS installer — no admin UAC prompt required; includes `DirectML.dll`). An `.msi` installer is also available.
2. **Required for Kokoro 82M / Piper ONNX phonemes:** install **eSpeak NG** (`winget install --id eSpeak-NG.eSpeak-NG --exact` or place `espeak-ng.exe` + `espeak-ng-data\` in `%LOCALAPPDATA%\VoiceStudioLocal\tools\espeak-ng\`). The app auto-detects `eSpeak NG` from `%LOCALAPPDATA%\VoiceStudioLocal\tools\espeak-ng\`, `C:\Program Files\eSpeak NG\`, and `PATH`.
3. Launch **Voice Studio Local** from the Start Menu or desktop shortcut.
3. On first launch, the app automatically initializes:
   - SQLite database: `%APPDATA%\com.voicestudiolocal.desktop\voice_studio_v2.db`
   - Models library: `%LOCALAPPDATA%\VoiceStudioLocal\models\library\`
   - Default outputs folder: `%LOCALAPPDATA%\VoiceStudioLocal\outputs\`

### 2. Write & Generate Speech
1. Edit the script title (`Untitled script`) at the top of the workspace.
2. In the **Script** tab, type/paste your script — or use **More ▾ → Import manuscript** (`.txt` / `.md`) or **Paste script**.
   - Live word/character counts and **Auto-chunk preview (sentence boundaries)** update automatically as you type.
3. In the **Voice** panel on the right:
   - Pick a **Voice engine** (the built-in offline `System SAPI · Offline voices` works instantly with zero downloads).
   - Pick a **Language** and **Speaker** (for `Kokoro 82M`, all **54 named voices** filter dynamically across American English, British English, Spanish, French, Hindi, Italian, Portuguese, Japanese, and Chinese).
   - Click **Preview** for a quick test clip, or **Browse voices** to open the Model Library.
4. Adjust **Delivery** sliders:
   - **Speed** (`-50%` to `+100%`)
   - **Pitch** (`-12` to `+12` semitones)
   - **Volume** (`-50%` to `+50%`)
   - Click **Reset delivery** to return to defaults.
5. Configure **Output**:
   - **Processing:** `CPU`, `DirectML` (NVIDIA / AMD / Intel DirectX 12 GPU), or `Auto GPU / ROCm`.
   - **File format:** `WAV` or `MP3` *(MP3 uses `ffmpeg` if on `PATH`; otherwise saves safely as WAV with a notice).*
   - **Output folder:** Click **Choose folder** (native Windows folder picker) or **Open folder** (opens File Explorer).
6. Click **Generate speech** in the bottom-right bar. Playback loads automatically in **Audio & history → Playback**.

### 3. Playback, History & Activity Logs
- **Playback:** Interactive HTML5 `<canvas>` waveform (click anywhere to seek), **Play / Pause / Stop / Open in player**, timestamp readout, and playback volume slider.
- **Recent audio:** Browse past clips stored in SQLite, **Load** back into the waveform player, reveal in Explorer, or delete.
- **Activity:** Console-style timestamped log (`[HH:MM:SS]`) showing the exact backend, device, elapsed time, and any fallback notices, with **Clear log** and **Open logs**.

### 4. Model Library & Featured Models
- Click **Models** in the top bar to open **Model Library**.
  - Filter by **All | Installed | Built in | Custom** or search by name/language/hardware.
  - Select any model to view license, size, runtime, repo ID, and actions (**Download**, **Choose files**, **Verify files**, **Remove**, **Model page**).
  - Live progress bars display **% complete, `downloaded / total`, `MB/s` speed, and ETA**.
  - One-click `Kokoro 82M · starter voices` downloads `onnx/model.onnx`, config/tokenizer files, and all 54 `voices/*.bin` files (skipping duplicate quantized `.onnx` variants).
  - One-click `Piper EN · LJ Speech` scopes the download to `en/en_US/ljspeech/medium/`.
- Click **Featured** in the top bar (or **Featured models** inside Model Library) to browse trending Hugging Face models (**Kitten TTS 2 Mini**, **Libra TTS**, **Chatterbox Multilingual**, **Indic Parler-TTS**, **Chatterbox Multilingual ONNX**, **Kokoro 82M**, **Qwen3-TTS 1.7B**, **Piper EN LJ Speech**) and add them straight to your library.

### 5. Download Any Model from Hugging Face (Custom Models)
1. Click **Models → Custom models** (or **More ▾ → Custom Hugging Face**).
2. Paste any Hugging Face repo ID or full URL (e.g., `onnx-community/Kokoro-82M-v1.0-ONNX`, `hexgrad/Kokoro-82M`, `Qwen/Qwen3-TTS-12Hz-1.7B-Base`, `ai4bharat/indic-parler-tts`).
3. For gated repos (marked **Free token needed**, such as `ai4bharat/indic-parler-tts`), enter a read-only Hugging Face token (`hf_...`). The token is sent only in the `Authorization` header to `huggingface.co` and is **never saved to SQLite**.
4. Click **Inspect repo** to list files, sizes, license, and auto-detected runtime (`ONNX` vs `PyTorch / ROCm`), select the files you want (or click **Recommended**), and click **Download selected**.
5. Files save under `%LOCALAPPDATA%\VoiceStudioLocal\models\library\<repo>\` with a generated `manifest.json` and appear under the **Custom** tab.

### 6. Projects, Pronunciation Dictionary & Customization
- **Projects & script recovery (`Projects`):** Projects auto-save to SQLite. Open directly, duplicate with **Open copy**, **Import project** (`.json`, `.txt`, `.md`), or **Export current project** (`.json`).
- **Pronunciation dictionary (`More ▾ → Pronunciation dictionary`):** Map acronyms or tricky terms (e.g. `ROCm` → `rock M`, `ONNX` → `onyx`) to spoken replacements applied automatically before synthesis.
- **Appearance & fonts (`More ▾ → Appearance & fonts...`):**
  - Switch between **Dark mode** and **Light mode** (white text on selection highlights in light mode).
  - Choose from 6 preset palettes (`Teal Slate`, `Ocean Indigo`, `Emerald Forest`, `Amber Carbon`, `Crimson Studio`, `Monochrome Pro`) or pick custom **Primary** and **Secondary** accent colors.
  - Customize **Primary font** (UI & script editor), **Secondary font** (logs/timestamps/monospace), and **Interface text size** (`12px`–`15px`).
- **Safe CPU mode (`More ▾ → Safe CPU mode`):** Forces CPU-only processing for maximum stability.

### 7. GPU Setup (AMD ROCm & NVIDIA CUDA)
- **ONNX models (Kokoro, Piper, Supertonic, custom `.onnx`):** Use **DirectML** via the bundled `DirectML.dll` — works out of the box on **NVIDIA GeForce/RTX**, **AMD Radeon**, and **Intel Arc/Iris** GPUs on Windows 10/11 with automatic CPU fallback (no CUDA Toolkit or ROCm install needed).
- **PyTorch sidecar models (Qwen3-TTS, Chatterbox, Indic Parler-TTS):**
  1. Keep your existing **PyTorch ROCm** (AMD) or **PyTorch CUDA** (NVIDIA) virtual environment — do **not** overwrite it.
  2. Install the lightweight sidecar packages inside it:
     ```powershell
     <your-venv>\Scripts\pip install -r backend\requirements.txt
     ```
  3. Open **More ▾ → Engine information**, set **Python / ROCm Venv Executable** to `<your-venv>\Scripts\python.exe`, and click **Save settings**.
  4. Selecting a PyTorch model spawns the sidecar on demand on `127.0.0.1:8765` (`cuda:0`, `bfloat16` when supported); switching back to an ONNX/built-in voice or exiting cleanly unloads and stops it.

### 8. Real Neural Inference & Implementation Notes
- **Kokoro 82M ONNX (all 54 voices, 24 kHz):** Runs **natively in Rust** (`src-tauri/src/tts_native.rs`) via `ort` **DirectML GPU** (automatic CPU fallback) + `eSpeak NG` IPA phonemes + `tokenizer.json` + `voices/*.bin` style vectors. Zero Python and zero SAPI fallback.
- **Piper VITS ONNX:** Auto-detected for any `*.onnx` + `*.onnx.json` (`phoneme_id_map`) voice pack and executed natively in Rust (`ort` DirectML/CPU) + `eSpeak NG`.
- **System SAPI (`System SAPI · Offline voices`):** Explicit zero-download fallback option — no longer disguised under neural models.
- **PyTorch GPU sidecar (`backend/main.py`):** Auto-detects `qwen_tts`, `chatterbox`, `parler_tts` (Indic Parler-TTS), and `transformers` (`bark`, `speecht5`, `vits`) from `config.json` on `cuda:0` (`bfloat16` when supported). Install the corresponding engine package (`qwen-tts`, `chatterbox-tts`, `parler-tts`, or `transformers`) inside a Python 3.12 PyTorch ROCm/CUDA venv; if missing, the app surfaces a clear error instead of silently falling back to SAPI.
- To enable native `MP3` encoding, install `ffmpeg` and ensure it is on your Windows `PATH`.

---

## Building from Source (Windows)

### Prerequisites
- Node.js & npm
- Rust & Cargo (`stable-x86_64-pc-windows-msvc`)
- Visual Studio C++ Build Tools (MSVC + Windows 10/11 SDK)
- Microsoft Edge WebView2 Runtime
- Python 3.11+ *(optional, only for `backend/` sidecar)*

### Commands
```powershell
npm install
npm run tauri dev     # Run in development mode
npm run tauri build   # Build release binary + NSIS .exe & MSI .msi installers
```

Generated installers:
- `src-tauri/target/release/bundle/nsis/Voice Studio Local_0.3.0_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/Voice Studio Local_0.3.0_x64_en-US.msi`

## Core Tauri Commands
`list_models`, `add_featured_model`, `inspect_hf_repo`, `download_hf_files`, `verify_model_files`, `remove_model`, `generate_speech_onnx`, `manage_python_sidecar`, `pick_folder`, `db_clear_activity`.

## Troubleshooting
- **Missing `DirectML.dll`:** Use the official NSIS `.exe` or `.msi` installer (both bundle `DirectML.dll` beside `voice-studio-local.exe`). If running the portable exe directly, keep `DirectML.dll` in the same folder.
- **MP3 saves as WAV:** Install `ffmpeg` and add it to `PATH`, then restart the app.
- **Sidecar won't start:** Check **More ▾ → Engine information** for the exact Python executable path and live uvicorn logs.
- **Gated model returns HTTP 401/403:** Accept the model licence on Hugging Face and paste a read-only `hf_...` token in **Custom models**.
- **Third-party model licences:** Always verify individual model licences on Hugging Face before commercial use and obtain consent before cloning any voice.
