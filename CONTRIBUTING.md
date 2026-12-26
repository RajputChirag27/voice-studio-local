# Contributing to Voice Studio Local

Thank you for helping improve **Voice Studio Local**! Contributions — bug reports, new TTS model adapters, UI refinements, and docs — are welcome.

## Local Development Setup

### Prerequisites (Windows 10/11)
- **Node.js 20+** and `npm`
- **Rust & Cargo** (`stable-x86_64-pc-windows-msvc` via `rustup`)
- **Visual Studio C++ Build Tools** (Desktop development with C++, MSVC v143+, Windows 10/11 SDK)
- **Microsoft Edge WebView2 Runtime** (pre-installed on Windows 10/11)
- **eSpeak NG 1.52.0** (for Kokoro 82M & Piper ONNX phonemes): `winget install --id eSpeak-NG.eSpeak-NG --exact`
- **Python 3.11 / 3.12** *(optional — only needed when developing `backend/` GPU sidecar adapters)*

### Clone & Run
```powershell
git clone https://github.com/RajputChirag27/voice-studio-local.git
cd voice-studio-local
npm install

# Run the desktop app with Vite hot-reload
npm run tauri dev
```

## Project Layout
```text
voice-studio-local/
├── src/                      # React 18 + TypeScript + Tailwind UI
│   ├── App.tsx               # Workspace shell, synthesis routing, playback, modals
│   ├── components/           # TopBar, RightSidebar, BottomBar, WaveformCanvas, modals
│   ├── data/                 # Color palettes/fonts, Featured catalog, language voice maps
│   ├── lib/api.ts            # Typed Tauri invoke/event wrappers & formatting helpers
│   └── types.ts              # Shared TypeScript interfaces
├── src-tauri/                # Native Rust backend (Tauri v2)
│   ├── src/db.rs             # Bundled SQLite schema, migrations, CRUD
│   ├── src/hf.rs             # Direct Hugging Face Hub API inspector & streaming downloader
│   ├── src/tts_native.rs     # Native Rust Kokoro 82M & Piper VITS ONNX runners (ort DirectML/CPU)
│   ├── src/onnx_engine.rs    # Synthesis entry point, pitch/volume DSP, WAV/MP3 & waveform peaks
│   ├── src/sidecar.rs        # On-demand FastAPI/Uvicorn sidecar lifecycle manager
│   └── nsis/hooks.nsh        # Bundles & uninstalls DirectML.dll in the NSIS installer
└── backend/                  # On-demand Python GPU sidecar (AMD ROCm / NVIDIA CUDA)
    ├── main.py               # FastAPI server + config.json model family auto-router
    ├── engines.py            # Hardware/ROCm/CUDA probe, cache unload, SAPI helper
    └── audio_utils.py        # soundfile/pydub audio inspection & conversion
```

## Adding a New Model Adapter

### Native ONNX Adapter (`src-tauri/src/tts_native.rs`)
1. Add a new variant to `OnnxFamily`.
2. Update `detect_onnx_family(model_dir)` to recognize the model from its local files (e.g., `config.json`, `*.onnx.json`, or tensor names).
3. Implement `synthesize_<family>_onnx(...)` returning `NativeSynthOutput` (`samples`, `sample_rate`, `backend_used`, `device_used`, `warning`).
4. Handle the new variant inside `generate_speech_onnx` in `src-tauri/src/onnx_engine.rs`.
5. Keep DirectML-to-CPU fallback intact and **never** silently fall back to Windows SAPI for a neural model.

### PyTorch GPU Sidecar Adapter (`backend/main.py`)
1. Update `_detect_model_family(model_dir, model_id)` to detect the architecture from `config.json`.
2. Add an `elif family == "<name>":` branch inside `/synthesize` that checks for the required Python package and returns a clear HTTP `400` error if missing.
3. Respect `device` (`cuda:0` / `cpu`) and `torch_dtype` (`bfloat16` when supported, else `float16` / `float32`).

## Checks & Tests Before Opening a PR
```powershell
# Frontend strict type-check & production bundle
npx tsc --noEmit && npm run build

# Python sidecar syntax check
python -m py_compile backend/main.py backend/engines.py backend/audio_utils.py

# Rust compile check (all targets)
cd src-tauri && cargo check --all-targets

# Optional: run real Kokoro 82M neural synthesis test (requires downloaded Kokoro + eSpeak NG)
cd src-tauri && cargo test --lib test_real_kokoro_synth -- --ignored --nocapture

# Build Windows installers (.exe + .msi)
npm run tauri build
```

## Pull Request Guidelines
- Keep changes focused and modular.
- Update `README.md` if you add a command, setting, or model family.
- Never commit `node_modules/`, `target/`, `.venv/`, model weights, audio outputs, `.db` files, or Hugging Face tokens.
- Verify no compiler errors or TypeScript errors before submitting.
