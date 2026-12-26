from __future__ import annotations

import json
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
from engines import detect_hardware_and_rocm, unload_pytorch_cache

app = FastAPI(title="Voice Studio Local GPU Sidecar", version="0.3.0")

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


def _detect_model_family(model_dir: Path, model_id: str | None) -> str:
    cfg_path = model_dir / "config.json"
    if cfg_path.exists():
        try:
            cfg = json.loads(cfg_path.read_text(encoding="utf-8"))
            mt = str(cfg.get("model_type", "")).lower()
            archs = " ".join(str(a).lower() for a in cfg.get("architectures", []))
            if "qwen" in mt or "qwen" in archs:
                return "qwen_tts"
            if "parler" in mt or "parler" in archs:
                return "parler_tts"
            if "chatterbox" in mt or "t3" in mt:
                return "chatterbox"
            if mt in {"bark", "speecht5", "vits", "musicgen"}:
                return f"transformers:{mt}"
        except Exception:
            pass
    mid = (model_id or "").lower()
    if "qwen3" in mid or "qwen" in mid:
        return "qwen_tts"
    if "chatterbox" in mid:
        return "chatterbox"
    if "parler" in mid:
        return "parler_tts"
    return "unknown"


@app.get("/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "voice-studio-local-sidecar",
        "version": "0.3.0",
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

    if not req.model_path or not Path(req.model_path).exists():
        raise HTTPException(
            status_code=400,
            detail=(
                f"Model '{req.model_id or 'selected model'}' is not downloaded locally yet. "
                "Open Model Library to download it first."
            ),
        )

    model_dir = Path(req.model_path)
    family = _detect_model_family(model_dir, req.model_id)
    hw = detect_hardware_and_rocm()

    if not hw["torch_installed"]:
        raise HTTPException(
            status_code=400,
            detail=(
                f"PyTorch is not installed in the active Python environment ({hw['python_version']}). "
                f"To run '{family}' models natively on your GPU, configure a Python 3.12 venv with "
                "PyTorch ROCm (AMD) or CUDA (NVIDIA) in More -> Engine information."
            ),
        )

    import numpy as np
    import soundfile as sf
    import torch  # type: ignore

    device = req.device if (req.device.startswith("cuda") and torch.cuda.is_available()) else "cpu"
    torch_dtype = (
        torch.bfloat16
        if device.startswith("cuda") and req.dtype == "bfloat16" and torch.cuda.is_bf16_supported()
        else (torch.float16 if device.startswith("cuda") else torch.float32)
    )

    out_dir = (
        Path(req.output_dir).expanduser()
        if req.output_dir
        else Path(os.environ.get("LOCALAPPDATA", Path.home())) / "VoiceStudioLocal" / "outputs"
    )
    out_dir.mkdir(parents=True, exist_ok=True)
    timestamp = time.strftime("%Y%m%d_%H%M%S")
    clip_id = str(uuid.uuid4())
    raw_wav = out_dir / f"speech_{timestamp}_{clip_id[:6]}.raw.wav"
    target_fmt = req.output_format.lower().strip().lstrip(".") or "wav"
    final_target = out_dir / f"speech_{timestamp}_{clip_id[:6]}.{target_fmt}"

    try:
        samples: Any = None
        sr: int = 24000
        backend_used = family

        if family == "parler_tts":
            try:
                from parler_tts import ParlerTTSForConditionalGeneration  # type: ignore
                from transformers import AutoTokenizer  # type: ignore
            except ImportError as exc:
                raise HTTPException(
                    status_code=400,
                    detail="Install 'parler-tts' and 'transformers' in your Python 3.12 GPU venv to run Indic Parler-TTS.",
                ) from exc

            model = ParlerTTSForConditionalGeneration.from_pretrained(str(model_dir), torch_dtype=torch_dtype).to(device)
            tok = AutoTokenizer.from_pretrained(str(model_dir))
            desc_tok = AutoTokenizer.from_pretrained(model.config.text_encoder._name_or_path)
            desc = f"{(req.speaker or 'Rohit').split(' (')[0]} speaks clearly with natural expression in {req.language}."
            input_ids = desc_tok(desc, return_tensors="pt").to(device)
            prompt_ids = tok(text, return_tensors="pt").to(device)
            with torch.no_grad():
                gen = model.generate(
                    input_ids=input_ids.input_ids,
                    attention_mask=input_ids.attention_mask,
                    prompt_input_ids=prompt_ids.input_ids,
                    prompt_attention_mask=prompt_ids.attention_mask,
                )
            samples = gen.cpu().numpy().squeeze().astype(np.float32)
            sr = int(model.config.sampling_rate)

        elif family == "chatterbox":
            try:
                from chatterbox.tts import ChatterboxTTS  # type: ignore
            except ImportError as exc:
                raise HTTPException(
                    status_code=400,
                    detail="Install 'chatterbox-tts' in your Python 3.12 GPU venv to run Chatterbox.",
                ) from exc
            model = ChatterboxTTS.from_pretrained(device=device)
            wav_t = model.generate(text)
            samples = wav_t.squeeze().cpu().numpy().astype(np.float32)
            sr = int(model.sr)

        elif family == "qwen_tts":
            try:
                from qwen_tts import Qwen3TTSModel  # type: ignore
            except ImportError as exc:
                raise HTTPException(
                    status_code=400,
                    detail="Install 'qwen-tts' in your Python 3.12 GPU venv to run Qwen3-TTS.",
                ) from exc
            model = Qwen3TTSModel.from_pretrained(str(model_dir), device_map=device, dtype=torch_dtype)
            wavs, sr = model.generate_custom_voice(
                text=text,
                language=req.language.split(" ")[0],
                speaker=(req.speaker or "Vivian").split(" (")[0],
            )
            samples = np.asarray(wavs[0], dtype=np.float32)

        elif family.startswith("transformers:"):
            try:
                from transformers import AutoProcessor, AutoModelForTextToWaveform  # type: ignore
            except ImportError as exc:
                raise HTTPException(
                    status_code=400,
                    detail="Install 'transformers' in your Python 3.12 GPU venv to run this Hugging Face TTS model.",
                ) from exc
            proc = AutoProcessor.from_pretrained(str(model_dir))
            model = AutoModelForTextToWaveform.from_pretrained(str(model_dir), torch_dtype=torch_dtype).to(device)
            inputs = proc(text=text, return_tensors="pt").to(device)
            with torch.no_grad():
                out = model.generate(**inputs)
            samples = out.cpu().numpy().squeeze().astype(np.float32)
            sr = int(getattr(model.config, "sampling_rate", 24000))

        else:
            raise HTTPException(
                status_code=400,
                detail=(
                    f"Unsupported PyTorch model architecture ('{family}') in '{model_dir.name}'. "
                    "Supported families: qwen_tts, chatterbox, parler_tts, transformers (bark/speecht5/vits)."
                ),
            )

        sf.write(str(raw_wav), samples, sr)
        final_path, conv_warning = apply_pitch_and_convert(
            input_wav=raw_wav,
            output_path=final_target,
            output_format=target_fmt,
            pitch_semitones=req.pitch,
            normalize=req.normalize,
        )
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
        "format": final_path.suffix.lstrip(".").lower().upper(),
        "backend_used": backend_used,
        "device_used": f"{device} ({str(torch_dtype).replace('torch.', '')})",
        "elapsed_ms": elapsed_ms,
        "warning": conv_warning,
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
