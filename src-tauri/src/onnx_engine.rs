use crate::db::default_outputs_dir;
use chrono::Local;
use hound::{SampleFormat, WavReader, WavSpec, WavWriter};
use ort::{ep, session::Session};
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;
use uuid::Uuid;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Deserialize)]
pub struct GenerateOnnxPayload {
    pub text: String,
    pub model_id: String,
    pub model_name: String,
    pub model_path: Option<String>,
    pub speaker: String,
    #[allow(dead_code)]
    pub language: String,
    pub speed_pct: i32,  // -50..100
    pub pitch_st: i32,   // -12..12
    pub volume_pct: i32, // -50..50
    pub processing: String, // "Auto GPU / ROCm" | "DirectML" | "CPU"
    pub format: String,  // "WAV" | "MP3"
    pub output_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct GenerateSpeechResult {
    pub id: String,
    pub filename: String,
    pub output_path: String,
    pub format: String,
    pub duration_sec: f64,
    pub sample_rate: i64,
    pub channels: i64,
    pub file_size_bytes: i64,
    pub elapsed_ms: i64,
    pub backend_used: String,
    pub device_used: String,
    pub waveform: Vec<f32>,
    pub warning: Option<String>,
}

fn find_first_onnx(dir: &Path) -> Option<PathBuf> {
    let entries = std::fs::read_dir(dir).ok()?;
    for entry in entries.flatten() {
        let p = entry.path();
        if p.is_file() {
            if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
                if ext.eq_ignore_ascii_case("onnx") {
                    return Some(p);
                }
            }
        } else if p.is_dir() {
            if let Some(found) = find_first_onnx(&p) {
                return Some(found);
            }
        }
    }
    None
}

/// Probe ONNX Runtime with DirectML execution provider (automatic CPU fallback).
fn probe_ort_session(onnx_path: &Path, prefer_directml: bool) -> (String, Option<String>) {
    let env = match ort::init().with_name("voice-studio-local").build() {
        Ok(e) => e,
        Err(err) => return ("CPU".to_string(), Some(format!("ORT env init note: {err}"))),
    };

    if prefer_directml {
        let dml_res = (|| -> ort::Result<Session> {
            let mut builder = Session::builder(&env)?
                .with_execution_providers([
                    ep::DirectML::default().build(),
                    ep::CPU::default().build(),
                ])?;
            builder.commit_from_file(onnx_path)
        })();

        match dml_res {
            Ok(_session) => return ("DirectML (ONNX RT)".to_string(), None),
            Err(dml_err) => {
                // Automatic CPU fallback
                let cpu_res = (|| -> ort::Result<Session> {
                    let mut builder = Session::builder(&env)?
                        .with_execution_providers([ep::CPU::default().build()])?;
                    builder.commit_from_file(onnx_path)
                })();
                return match cpu_res {
                    Ok(_) => (
                        "CPU (DirectML fallback)".to_string(),
                        Some(format!("DirectML unavailable ({dml_err}); fell back to CPU EP.")),
                    ),
                    Err(cpu_err) => (
                        "CPU".to_string(),
                        Some(format!("Could not load ONNX graph ({cpu_err}).")),
                    ),
                };
            }
        }
    }

    let cpu_res = (|| -> ort::Result<Session> {
        let mut builder = Session::builder(&env)?
            .with_execution_providers([ep::CPU::default().build()])?;
        builder.commit_from_file(onnx_path)
    })();
    match cpu_res {
        Ok(_) => ("CPU (ONNX RT)".to_string(), None),
        Err(err) => (
            "CPU".to_string(),
            Some(format!("Could not load ONNX graph ({err}).")),
        ),
    }
}

fn synthesize_sapi_wav(
    text: &str,
    wav_path: &Path,
    speaker: &str,
    speed_pct: i32,
) -> Result<(), String> {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (text, wav_path, speaker, speed_pct);
        return Err("Windows SAPI fallback is only available on Windows.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let txt_path = wav_path.with_extension("input.txt");
        std::fs::write(&txt_path, text).map_err(|e| format!("Write temp script failed: {e}"))?;

        // Map -50%..+100% cleanly onto SAPI Rate -8..+8
        let rate = ((speed_pct as f64) / 100.0 * 8.0).round() as i32;
        let rate = rate.clamp(-10, 10);

        let clean_voice = speaker
            .split(" (")
            .next()
            .unwrap_or(speaker)
            .replace('\'', "''");
        let safe_out = wav_path.to_string_lossy().replace('\'', "''");
        let safe_txt = txt_path.to_string_lossy().replace('\'', "''");

        let voice_stmt = if clean_voice.to_lowercase().contains("microsoft") {
            format!(
                "try {{ $s.SelectVoice('{clean_voice}') }} catch {{}};"
            )
        } else if speaker.to_lowercase().contains("male")
            && !speaker.to_lowercase().contains("female")
        {
            "try { $s.SelectVoice('Microsoft David Desktop') } catch {};".to_string()
        } else {
            "try { $s.SelectVoice('Microsoft Zira Desktop') } catch {};".to_string()
        };

        let script = format!(
            "$ErrorActionPreference='Stop'; \
             Add-Type -AssemblyName System.Speech; \
             $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; \
             {voice_stmt} \
             $s.Rate = {rate}; \
             $s.Volume = 100; \
             $text = [System.IO.File]::ReadAllText('{safe_txt}', [System.Text.Encoding]::UTF8); \
             $s.SetOutputToWaveFile('{safe_out}'); \
             $s.Speak($text); \
             $s.SetOutputToNull(); \
             $s.Dispose()"
        );

        let out = Command::new("powershell")
            .args(["-NoProfile", "-Command", &script])
            .creation_flags(CREATE_NO_WINDOW)
            .output()
            .map_err(|e| format!("Failed invoking Windows SAPI: {e}"))?;

        let _ = std::fs::remove_file(&txt_path);

        if !out.status.success() {
            let err = String::from_utf8_lossy(&out.stderr);
            return Err(format!("Windows SAPI error: {}", err.trim()));
        }
        if !wav_path.exists() {
            return Err("Windows SAPI finished without writing a WAV file.".to_string());
        }
        Ok(())
    }
}

/// Pure-Rust pitch shift (resampling) + volume gain + waveform extraction using hound.
fn process_wav_and_waveform(
    input_wav: &Path,
    output_wav: &Path,
    pitch_st: i32,
    volume_pct: i32,
    bins: usize,
) -> Result<(f64, i64, i64, Vec<f32>), String> {
    let mut reader = WavReader::open(input_wav)
        .map_err(|e| format!("Failed reading WAV: {e}"))?;
    let spec = reader.spec();

    let samples_f32: Vec<f32> = match spec.sample_format {
        SampleFormat::Int => {
            let max_val = ((1_i64 << (spec.bits_per_sample - 1)) - 1) as f32;
            reader
                .samples::<i32>()
                .filter_map(Result::ok)
                .map(|s| s as f32 / max_val)
                .collect()
        }
        SampleFormat::Float => reader
            .samples::<f32>()
            .filter_map(Result::ok)
            .collect(),
    };

    let channels = spec.channels as usize;
    let frame_count = if channels > 0 {
        samples_f32.len() / channels
    } else {
        0
    };

    let gain = (1.0 + (volume_pct as f32 / 100.0)).clamp(0.1, 2.0);
    let pitch_ratio = 2.0_f64.powf(pitch_st.clamp(-12, 12) as f64 / 12.0);

    let out_frames = if (pitch_ratio - 1.0).abs() > 0.01 && frame_count > 1 {
        ((frame_count as f64) / pitch_ratio).max(1.0) as usize
    } else {
        frame_count
    };

    let mut processed = Vec::with_capacity(out_frames * channels);
    if (pitch_ratio - 1.0).abs() > 0.01 && frame_count > 1 {
        for f in 0..out_frames {
            let src_pos = f as f64 * pitch_ratio;
            let i0 = (src_pos.floor() as usize).min(frame_count - 1);
            let i1 = (i0 + 1).min(frame_count - 1);
            let frac = (src_pos - i0 as f64) as f32;
            for ch in 0..channels {
                let s0 = samples_f32[i0 * channels + ch];
                let s1 = samples_f32[i1 * channels + ch];
                processed.push(((s0 + (s1 - s0) * frac) * gain).clamp(-1.0, 1.0));
            }
        }
    } else {
        for s in samples_f32 {
            processed.push((s * gain).clamp(-1.0, 1.0));
        }
    }

    let out_spec = WavSpec {
        channels: spec.channels,
        sample_rate: spec.sample_rate,
        bits_per_sample: 16,
        sample_format: SampleFormat::Int,
    };
    let mut writer = WavWriter::create(output_wav, out_spec)
        .map_err(|e| format!("Failed creating output WAV: {e}"))?;
    for s in &processed {
        writer
            .write_sample((s.clamp(-1.0, 1.0) * 32767.0) as i16)
            .map_err(|e| format!("Failed writing WAV sample: {e}"))?;
    }
    writer.finalize().map_err(|e| format!("WAV finalize error: {e}"))?;

    // Compute normalized peak bars for HTML5 Canvas waveform
    let mono_len = if channels > 0 { processed.len() / channels } else { 0 };
    let mut raw_peaks = vec![0.0_f32; bins];
    if mono_len > 0 {
        for b in 0..bins {
            let start = b * mono_len / bins;
            let end = ((b + 1) * mono_len / bins).max(start + 1).min(mono_len);
            let mut peak = 0.0_f32;
            for f in start..end {
                let mut sum = 0.0_f32;
                for ch in 0..channels {
                    sum += processed[f * channels + ch].abs();
                }
                let amp = sum / channels as f32;
                if amp > peak {
                    peak = amp;
                }
            }
            raw_peaks[b] = peak;
        }
    }
    let max_peak = raw_peaks.iter().cloned().fold(0.0_f32, f32::max);
    let waveform: Vec<f32> = if max_peak > 1e-5 {
        raw_peaks
            .into_iter()
            .map(|p| ((p / max_peak) * 1000.0).round() / 1000.0)
            .collect()
    } else {
        vec![0.05; bins]
    };

    let duration_sec = if spec.sample_rate > 0 {
        (mono_len as f64) / (spec.sample_rate as f64)
    } else {
        0.0
    };

    Ok((
        (duration_sec * 1000.0).round() / 1000.0,
        spec.sample_rate as i64,
        spec.channels as i64,
        waveform,
    ))
}

fn try_encode_mp3(wav_path: &Path, mp3_path: &Path) -> Result<(), String> {
    let mut cmd = Command::new("ffmpeg");
    cmd.args([
        "-y",
        "-i",
        &wav_path.to_string_lossy(),
        "-b:a",
        "192k",
        &mp3_path.to_string_lossy(),
    ]);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|_| "ffmpeg is not installed on PATH".to_string())?;
    if !out.status.success() || !mp3_path.exists() {
        return Err("ffmpeg failed to encode MP3".to_string());
    }
    Ok(())
}

pub fn generate_speech_onnx(payload: GenerateOnnxPayload) -> Result<GenerateSpeechResult, String> {
    let start = Instant::now();
    let text = payload.text.trim();
    if text.is_empty() {
        return Err("Script text cannot be empty.".to_string());
    }

    let out_dir = payload
        .output_dir
        .filter(|s| !s.trim().is_empty())
        .map(PathBuf::from)
        .unwrap_or_else(default_outputs_dir);
    std::fs::create_dir_all(&out_dir)
        .map_err(|e| format!("Failed creating output directory: {e}"))?;

    let stamp = Local::now().format("%Y%m%d_%H%M%S");
    let id = Uuid::new_v4().to_string();
    let base_name = format!("speech_{stamp}");
    let raw_wav = out_dir.join(format!("{base_name}_{}.raw.wav", &id[..6]));
    let final_wav = out_dir.join(format!("{base_name}.wav"));
    let final_wav = if final_wav.exists() {
        out_dir.join(format!("{base_name}_{}.wav", &id[..6]))
    } else {
        final_wav
    };

    let prefer_dml = payload.processing.to_lowercase().contains("directml")
        || payload.processing.to_lowercase().contains("auto");

    let mut device_used = if payload.processing == "CPU" {
        "CPU".to_string()
    } else {
        "CPU (native)".to_string()
    };
    let mut warnings: Vec<String> = Vec::new();
    let mut backend_used = "rust_sapi_offline".to_string();

    if payload.model_id != "builtin-windows-sapi" {
        if let Some(ref model_dir_str) = payload.model_path {
            let model_dir = Path::new(model_dir_str);
            if let Some(onnx_file) = find_first_onnx(model_dir) {
                let (ep_label, ort_note) = probe_ort_session(&onnx_file, prefer_dml);
                device_used = ep_label;
                if let Some(n) = ort_note {
                    warnings.push(n);
                }
                backend_used = "ort_session_verified+sapi".to_string();
                warnings.push(format!(
                    "Loaded '{}' via native Rust ONNX Runtime; phoneme synthesis adapter not bundled yet, rendered audio offline with Windows SAPI.",
                    onnx_file.file_name().unwrap_or_default().to_string_lossy()
                ));
            } else {
                warnings.push(
                    "Model folder contains no .onnx file yet; rendered offline with Windows SAPI."
                        .to_string(),
                );
            }
        } else {
            warnings.push(format!(
                "'{}' is not downloaded yet — download it in Model Library; rendered offline with Windows SAPI.",
                payload.model_name
            ));
        }
    }

    synthesize_sapi_wav(text, &raw_wav, &payload.speaker, payload.speed_pct)?;
    let (duration_sec, sample_rate, channels, waveform) =
        process_wav_and_waveform(&raw_wav, &final_wav, payload.pitch_st, payload.volume_pct, 120)?;
    let _ = std::fs::remove_file(&raw_wav);

    let mut final_path = final_wav.clone();
    let mut final_format = "WAV".to_string();

    if payload.format.eq_ignore_ascii_case("mp3") {
        let mp3_path = final_wav.with_extension("mp3");
        match try_encode_mp3(&final_wav, &mp3_path) {
            Ok(()) => {
                let _ = std::fs::remove_file(&final_wav);
                final_path = mp3_path;
                final_format = "MP3".to_string();
            }
            Err(_) => {
                warnings.push("ffmpeg not found on PATH for MP3 encoding; saved as WAV instead.".to_string());
            }
        }
    }

    let file_size_bytes = std::fs::metadata(&final_path)
        .map(|m| m.len() as i64)
        .unwrap_or(0);
    let elapsed_ms = start.elapsed().as_millis() as i64;
    let filename = final_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "speech.wav".to_string());

    Ok(GenerateSpeechResult {
        id,
        filename,
        output_path: final_path.to_string_lossy().to_string(),
        format: final_format,
        duration_sec,
        sample_rate,
        channels,
        file_size_bytes,
        elapsed_ms,
        backend_used,
        device_used,
        waveform,
        warning: if warnings.is_empty() {
            None
        } else {
            Some(warnings.join(" "))
        },
    })
}
