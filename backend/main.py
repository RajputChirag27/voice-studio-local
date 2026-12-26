from __future__ import annotations

import os
import threading
import time
import uuid
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from audio_utils import analyze_and_waveform, apply_pitch_and_convert
from engines import (
    detect_hardware_and_rocm,
    synthesize_windows_sapi,
    unload_pytorch_cache,
)

app = FastAPI(title="Voice Studio Local ROCm Sidecar", version="0.2.3")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:1420",
        "http://127.0.0.1:1420",
        "http://tauri.localhost",
        "https://tauri.localhost",
        "tauri://localhost",
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SynthesizeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=20000)
    model_id: str | None = None
    model_path: str | None = None
    voice_id: str | None = None
    speaker: str | None = None
    language: str = "en-US"
    speed: float = Field(1.0, ge=0.5, le=2.0)
    pitch: float = Field(0.0, ge=-12.0, le=12.0)
    volume_pct: int = Field(0, ge=-50, le=50)
    device: str = "cuda:0"
    dtype: str = "bfloat16"
    output_format: str = "wav"
    output_dir: str | None = None
    normalize: bool = True


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "voice-studio-local-sidecar",
        "version": "0.2.3",
        "pid": os.getpid(),
    }


@app.get("/system/status")
def system_status() -> dict[str, Any]:
    return detect_hardware_and_rocm()


@app.post("/unload")
def unload() -> dict[str, str]:
    unload_pytorch_cache()
    return {"status": "unloaded"}


@app.post("/synthesize")
def synthesize(req: SynthesizeRequest) -> dict[str, Any]:
    t0 = time.perf_counter()
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Input text cannot be empty.")

    if req.output_dir:
        out_dir = Path(req.output_dir).expanduser()
    else:
        out_dir = Path(os.environ.get("LOCALAPPDATA", Path.home())) / "VoiceStudioLocal" / "outputs"
    out_dir.mkdir(parents=True, exist_ok=True)

    timestamp = time.strftime("%Y%m%d_%H%M%S")
    clip_id = str(uuid.uuid4())
    raw_wav = out_dir / f"speech_{timestamp}_{clip_id[:6]}.raw.wav"
    target_fmt = req.output_format.lower().strip().lstrip(".") or "wav"
    final_target = out_dir / f"speech_{timestamp}_{clip_id[:6]}.{target_fmt}"

    hw = detect_hardware_and_rocm()
    warning: str | None = None
    device_used = f"{req.device} ({req.dtype})" if hw["gpu_available"] else "CPU"

    # Attempt real PyTorch/ROCm model path notice (full Qwen3-TTS / Chatterbox adapters require
    # installing PyTorch ROCm + model weights + transformers in the configured Python venv).
    if not (hw["torch_installed"] and hw["gpu_available"]):
        warning = (
            "PyTorch/ROCm (device=cuda:0, bfloat16) is not installed in the active Python venv. "
            "Synthesized locally via offline Windows SAPI fallback."
        )
        device_used = "CPU (SAPI fallback)"
    elif not req.model_path or not Path(req.model_path).exists():
        warning = (
            "Model weights are not downloaded locally yet; synthesized via Windows SAPI fallback."
        )
        device_used = "CPU (SAPI fallback)"
    else:
        warning = (
            f"ROCm {req.device}/{req.dtype} environment ready; using offline SAPI synthesis until a "
            f"dedicated runner adapter for '{req.model_id or 'custom model'}' is installed."
        )
        device_used = f"{req.device} ({req.dtype}) -> SAPI fallback"

    try:
        synth_meta = synthesize_windows_sapi(
            text=text,
            wav_path=raw_wav,
            voice_name=req.speaker or req.voice_id,
            speed=req.speed,
            volume_pct=req.volume_pct,
        )
        final_path, conv_warning = apply_pitch_and_convert(
            input_wav=raw_wav,
            output_path=final_target,
            output_format=target_fmt,
            pitch_semitones=req.pitch,
            normalize=req.normalize,
        )
        if conv_warning:
            warning = f"{warning} {conv_warning}".strip() if warning else conv_warning
        audio_meta = analyze_and_waveform(final_path, bins=120)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc)) from exc
    finally:
        raw_wav.unlink(missing_ok=True)

    elapsed_ms = int(round((time.perf_counter() - t0) * 1000))
    return {
        "id": clip_id,
        "filename": final_path.name,
        "output_path": str(final_path),
        "format": final_path.suffix.lstrip(".").lower(),
        "backend_used": synth_meta["engine_used"],
        "device_used": device_used,
        "voice_used": synth_meta["voice_used"],
        "elapsed_ms": elapsed_ms,
        "warning": warning,
        **audio_meta,
    }


@app.get("/audio")
def serve_audio(path: str) -> FileResponse:
    target = Path(path)
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="Audio file not found.")
    ext = target.suffix.lower().lstrip(".")
    media_types = {
        "wav": "audio/wav",
        "mp3": "audio/mpeg",
        "flac": "audio/flac",
        "ogg": "audio/ogg",
    }
    return FileResponse(
        path=str(target),
        media_type=media_types.get(ext, "application/octet-stream"),
        filename=target.name,
    )


@app.post("/shutdown")
def shutdown() -> dict[str, str]:
    unload_pytorch_cache()

    def _delayed_exit() -> None:
        time.sleep(0.2)
        os._exit(0)

    threading.Thread(target=_delayed_exit, daemon=True).start()
    return {"status": "shutting_down"}
