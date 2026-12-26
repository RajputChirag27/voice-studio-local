from __future__ import annotations

import shutil
from pathlib import Path
from typing import Any

import numpy as np
import soundfile as sf
from pydub import AudioSegment


def analyze_and_waveform(file_path: Path, bins: int = 96) -> dict[str, Any]:
    """Read WAV/FLAC/OGG metadata and compute normalized peak waveform bars using soundfile."""
    info = sf.info(str(file_path))
    data, sample_rate = sf.read(str(file_path), dtype="float32", always_2d=True)
    mono = np.mean(np.abs(data), axis=1)

    if len(mono) == 0:
        peaks = [0.0] * bins
    else:
        chunk_edges = np.linspace(0, len(mono), bins + 1, dtype=int)
        raw_peaks = []
        for idx in range(bins):
            start, end = chunk_edges[idx], chunk_edges[idx + 1]
            if end <= start:
                raw_peaks.append(0.0)
            else:
                raw_peaks.append(float(np.max(mono[start:end])))
        max_peak = max(raw_peaks) if raw_peaks else 0.0
        if max_peak > 1e-6:
            peaks = [round(p / max_peak, 4) for p in raw_peaks]
        else:
            peaks = [0.0] * bins

    return {
        "duration_sec": round(float(info.duration), 3),
        "sample_rate": int(sample_rate),
        "channels": int(info.channels),
        "waveform": peaks,
        "file_size_bytes": int(file_path.stat().st_size),
    }


def apply_pitch_and_convert(
    input_wav: Path,
    output_path: Path,
    output_format: str = "wav",
    pitch_semitones: float = 0.0,
    normalize: bool = True,
) -> tuple[Path, str | None]:
    """Apply optional pitch shift, normalization, and format conversion via pydub + soundfile."""
    fmt = output_format.lower().strip().lstrip(".")
    warning: str | None = None

    segment = AudioSegment.from_wav(str(input_wav))

    if abs(pitch_semitones) >= 0.15:
        factor = 2.0 ** (max(-6.0, min(6.0, pitch_semitones)) / 12.0)
        new_rate = int(segment.frame_rate * factor)
        pitched = segment._spawn(segment.raw_data, overrides={"frame_rate": new_rate})
        segment = pitched.set_frame_rate(segment.frame_rate)

    if normalize:
        segment = segment.normalize(headroom=1.0)

    output_path.parent.mkdir(parents=True, exist_ok=True)

    if fmt == "wav":
        segment.export(str(output_path), format="wav")
        return output_path, warning

    if fmt in {"flac", "ogg"}:
        # Export WAV first then write FLAC/OGG directly with soundfile (no ffmpeg needed!)
        tmp_wav = output_path.with_suffix(".tmp.wav")
        segment.export(str(tmp_wav), format="wav")
        try:
            data, sr = sf.read(str(tmp_wav))
            sf.write(str(output_path), data, sr, format=fmt.upper())
            return output_path, warning
        finally:
            tmp_wav.unlink(missing_ok=True)

    if fmt == "mp3":
        if shutil.which("ffmpeg") is None:
            fallback = output_path.with_suffix(".wav")
            segment.export(str(fallback), format="wav")
            warning = (
                "ffmpeg was not found on PATH for MP3 encoding; saved as WAV instead."
            )
            return fallback, warning
        segment.export(str(output_path), format="mp3", bitrate="192k")
        return output_path, warning

    fallback = output_path.with_suffix(".wav")
    segment.export(str(fallback), format="wav")
    return fallback, f"Unsupported format '{fmt}'; saved as WAV instead."
