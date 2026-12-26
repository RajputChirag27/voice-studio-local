from __future__ import annotations

import os
import platform
import shutil
import subprocess
import sys
from pathlib import Path
from typing import Any


def detect_hardware_and_rocm() -> dict[str, Any]:
    """Probe AMD ROCm SDK presence, PyTorch/HIP availability, and offline TTS engines."""
    rocm_candidates = [
        os.environ.get("ROCM_PATH"),
        r"C:\Program Files\AMD\ROCm\7.2",
        r"C:\Program Files\AMD\ROCm\6.4",
        r"C:\Program Files\AMD\ROCm\6.2",
        r"C:\Program Files\AMD\ROCm",
    ]
    rocm_root: str | None = None
    for candidate in rocm_candidates:
        if candidate and Path(candidate).exists():
            rocm_root = str(Path(candidate))
            break

    torch_installed = False
    torch_version: str | None = None
    torch_hip_version: str | None = None
    gpu_available = False
    gpu_name: str | None = None
    vram_gb: float | None = None
    preferred_dtype = "float32"

    try:
        import torch  # type: ignore

        torch_installed = True
        torch_version = getattr(torch, "__version__", None)
        torch_hip_version = getattr(torch.version, "hip", None)
        if torch.cuda.is_available():
            gpu_available = True
            gpu_name = torch.cuda.get_device_name(0)
            props = torch.cuda.get_device_properties(0)
            vram_gb = round(props.total_memory / (1024**3), 2)
            # AMD Radeon RX 6700 XT / ROCm compatibility target: bfloat16 on cuda:0
            preferred_dtype = "bfloat16" if torch.cuda.is_bf16_supported() else "float16"
    except Exception:
        pass

    if gpu_name is None and platform.system() == "Windows":
        try:
            ps = subprocess.run(
                [
                    "powershell",
                    "-NoProfile",
                    "-Command",
                    "Get-CimInstance Win32_VideoController | "
                    "Select-Object -ExpandProperty Name",
                ],
                capture_output=True,
                text=True,
                timeout=6,
                creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
            )
            names = [line.strip() for line in ps.stdout.splitlines() if line.strip()]
            discrete = [n for n in names if "RX " in n or "Radeon Pro" in n or "RTX" in n]
            gpu_name = discrete[0] if discrete else (names[0] if names else None)
        except Exception:
            pass

    ffmpeg_path = shutil.which("ffmpeg")
    sapi_voices = list_sapi_voices()

    if torch_installed and gpu_available and torch_hip_version:
        backend_mode = "rocm_active"
    elif torch_installed and gpu_available:
        backend_mode = "gpu_active"
    elif rocm_root:
        backend_mode = "rocm_sdk_only"
    else:
        backend_mode = "cpu_sapi"

    return {
        "os": platform.platform(),
        "python_version": sys.version.split()[0],
        "python_executable": sys.executable,
        "rocm_sdk_path": rocm_root,
        "rocm_detected": rocm_root is not None,
        "torch_installed": torch_installed,
        "torch_version": torch_version,
        "hip_version": torch_hip_version,
        "gpu_available": gpu_available,
        "gpu_name": gpu_name,
        "vram_gb": vram_gb,
        "preferred_device": "cuda:0" if gpu_available else "cpu",
        "preferred_dtype": preferred_dtype,
        "backend_mode": backend_mode,
        "ffmpeg_available": ffmpeg_path is not None,
        "ffmpeg_path": ffmpeg_path,
        "sapi_voices": sapi_voices,
    }


def list_sapi_voices() -> list[dict[str, str]]:
    """List installed offline Windows System.Speech voices."""
    if platform.system() != "Windows":
        return []
    script = (
        "Add-Type -AssemblyName System.Speech; "
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        "$s.GetInstalledVoices() | ForEach-Object { "
        "$v = $_.VoiceInfo; "
        "Write-Output ($v.Name + '|' + $v.Culture.Name + '|' + $v.Gender) }; "
        "$s.Dispose()"
    )
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-Command", script],
            capture_output=True,
            text=True,
            timeout=10,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        voices: list[dict[str, str]] = []
        for line in res.stdout.splitlines():
            parts = line.strip().split("|")
            if len(parts) == 3 and parts[0]:
                voices.append(
                    {"name": parts[0], "language": parts[1], "gender": parts[2]}
                )
        return voices
    except Exception:
        return []


def unload_pytorch_cache() -> None:
    """Release loaded PyTorch GPU cache when switching back to ONNX or stopping."""
    try:
        import gc
        import torch  # type: ignore

        gc.collect()
        if torch.cuda.is_available():
            torch.cuda.empty_cache()
    except Exception:
        pass


def synthesize_windows_sapi(
    text: str,
    wav_path: Path,
    voice_name: str | None = None,
    speed: float = 1.0,
    volume_pct: int = 0,
) -> dict[str, Any]:
    """Synthesize speech offline to a PCM WAV file using Windows SAPI."""
    if platform.system() != "Windows":
        raise RuntimeError("Windows SAPI synthesis is only available on Windows.")

    wav_path.parent.mkdir(parents=True, exist_ok=True)
    clamped_speed = max(0.5, min(2.0, float(speed)))
    rate = int(round((clamped_speed - 1.0) * 8.0))
    rate = max(-10, min(10, rate))
    volume = max(10, min(100, int(100 + volume_pct)))

    txt_path = wav_path.with_suffix(".input.txt")
    txt_path.write_text(text, encoding="utf-8")

    safe_out = str(wav_path).replace("'", "''")
    safe_txt = str(txt_path).replace("'", "''")
    voice_stmt = ""
    if voice_name and not any(
        k in voice_name.lower() for k in ("kokoro", "qwen", "chatterbox", "rocm", "piper", "supertonic")
    ):
        safe_voice = voice_name.replace("'", "''")
        voice_stmt = (
            f"try {{ $synth.SelectVoice('{safe_voice}') }} "
            "catch { Write-Output ('WARN:VOICE_NOT_FOUND:' + $_.Exception.Message) }; "
        )

    ps_script = (
        "$ErrorActionPreference = 'Stop'; "
        "Add-Type -AssemblyName System.Speech; "
        "$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
        f"{voice_stmt}"
        f"$synth.Rate = {rate}; "
        f"$synth.Volume = {volume}; "
        f"$text = [System.IO.File]::ReadAllText('{safe_txt}', [System.Text.Encoding]::UTF8); "
        f"$synth.SetOutputToWaveFile('{safe_out}'); "
        "$synth.Speak($text); "
        "$synth.SetOutputToNull(); "
        "$selected = $synth.Voice.Name; "
        "$synth.Dispose(); "
        "Write-Output ('VOICE:' + $selected)"
    )

    try:
        proc = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_script],
            capture_output=True,
            text=True,
            timeout=120,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0,
        )
        if proc.returncode != 0:
            raise RuntimeError(proc.stderr.strip() or proc.stdout.strip() or "SAPI failed")
        used_voice = voice_name or "Windows SAPI Default"
        for line in proc.stdout.splitlines():
            if line.startswith("VOICE:"):
                used_voice = line[len("VOICE:") :].strip()
        if not wav_path.exists() or wav_path.stat().st_size == 0:
            raise RuntimeError("SAPI completed without generating audio data.")
        return {"engine_used": "python_sapi_fallback", "voice_used": used_voice}
    finally:
        try:
            txt_path.unlink(missing_ok=True)
        except Exception:
            pass
