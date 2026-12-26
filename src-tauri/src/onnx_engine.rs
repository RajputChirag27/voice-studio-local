use crate::db::default_outputs_dir;
use crate::tts_native::{
    detect_onnx_family, synthesize_kokoro_onnx, synthesize_piper_onnx, OnnxFamily,
};
use chrono::Local;
use hound::{SampleFormat, WavReader, WavSpec, WavWriter};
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
    pub language: String,
    pub speed_pct: i32,     // -50..100
    pub pitch_st: i32,      // -12..12
    pub volume_pct: i32,    // -50..50
    pub processing: String, // "Auto GPU / ROCm" | "DirectML" | "CPU"
    pub format: String,     // "WAV" | "MP3"
    pub output_dir: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TtsProgress {
    pub percent: u8,
    pub stage: String,
    pub chunk_index: usize,
    pub total_chunks: usize,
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

fn synthesize_sapi_wav(
    text: &str,
    wav_path: &Path,
    speaker: &str,
    speed_pct: i32,
) -> Result<(), String> {
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (text, wav_path, speaker, speed_pct);
        return Err("Windows SAPI is only available on Windows.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let txt_path = wav_path.with_extension("input.txt");
        std::fs::write(&txt_path, text).map_err(|e| format!("Write temp script failed: {e}"))?;

        let rate = (((speed_pct as f64) / 100.0 * 8.0).round() as i32).clamp(-10, 10);
        let clean_voice = speaker
            .split(" (")
            .next()
            .unwrap_or(speaker)
            .replace('\'', "''");
        let safe_out = wav_path.to_string_lossy().replace('\'', "''");
        let safe_txt = txt_path.to_string_lossy().replace('\'', "''");

        let voice_stmt = if clean_voice.to_lowercase().contains("microsoft") {
            format!("try {{ $s.SelectVoice('{clean_voice}') }} catch {{}};")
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

fn write_and_analyze_mono(
    samples_in: &[f32],
    sample_rate: u32,
    output_wav: &Path,
    pitch_st: i32,
    volume_pct: i32,
    bins: usize,
) -> Result<(f64, i64, i64, Vec<f32>), String> {
    let gain = (1.0 + (volume_pct as f32 / 100.0)).clamp(0.1, 2.0);
    let pitch_ratio = 2.0_f64.powf(pitch_st.clamp(-12, 12) as f64 / 12.0);
    let frame_count = samples_in.len();

    let processed: Vec<f32> = if (pitch_ratio - 1.0).abs() > 0.01 && frame_count > 1 {
        let out_frames = ((frame_count as f64) / pitch_ratio).max(1.0) as usize;
        let mut out = Vec::with_capacity(out_frames);
        for f in 0..out_frames {
            let src_pos = f as f64 * pitch_ratio;
            let i0 = (src_pos.floor() as usize).min(frame_count - 1);
            let i1 = (i0 + 1).min(frame_count - 1);
            let frac = (src_pos - i0 as f64) as f32;
            let s0 = samples_in[i0];
            let s1 = samples_in[i1];
            out.push(((s0 + (s1 - s0) * frac) * gain).clamp(-1.0, 1.0));
        }
        out
    } else {
        samples_in.iter().map(|s| (*s * gain).clamp(-1.0, 1.0)).collect()
    };

    // Soft peak normalize only if clipping would occur or audio is very quiet
    let peak = processed.iter().map(|s| s.abs()).fold(0.0_f32, f32::max);
    let norm_scale = if peak > 0.98 {
        0.95 / peak
    } else if peak > 0.01 && peak < 0.35 {
        0.85 / peak
    } else {
        1.0
    };

    let spec = WavSpec {
        channels: 1,
        sample_rate,
        bits_per_sample: 16,
        sample_format: SampleFormat::Int,
    };
    let mut writer = WavWriter::create(output_wav, spec)
        .map_err(|e| format!("Failed creating WAV: {e}"))?;
    for s in &processed {
        let v = (s * norm_scale).clamp(-1.0, 1.0);
        writer
            .write_sample((v * 32767.0) as i16)
            .map_err(|e| format!("Failed writing WAV sample: {e}"))?;
    }
    writer.finalize().map_err(|e| format!("WAV finalize error: {e}"))?;

    let mono_len = processed.len();
    let mut raw_peaks = vec![0.0_f32; bins];
    if mono_len > 0 {
        for b in 0..bins {
            let start = b * mono_len / bins;
            let end = ((b + 1) * mono_len / bins).max(start + 1).min(mono_len);
            let mut p = 0.0_f32;
            for s in &processed[start..end] {
                let a = s.abs();
                if a > p {
                    p = a;
                }
            }
            raw_peaks[b] = p;
        }
    }
    let max_p = raw_peaks.iter().cloned().fold(0.0_f32, f32::max);
    let waveform: Vec<f32> = if max_p > 1e-5 {
        raw_peaks
            .into_iter()
            .map(|p| ((p / max_p) * 1000.0).round() / 1000.0)
            .collect()
    } else {
        vec![0.05; bins]
    };

    let duration_sec = if sample_rate > 0 {
        (mono_len as f64) / (sample_rate as f64)
    } else {
        0.0
    };

    Ok((
        (duration_sec * 1000.0).round() / 1000.0,
        sample_rate as i64,
        1,
        waveform,
    ))
}

fn read_wav_mono(input_wav: &Path) -> Result<(Vec<f32>, u32), String> {
    let mut reader = WavReader::open(input_wav).map_err(|e| e.to_string())?;
    let spec = reader.spec();
    let raw: Vec<f32> = match spec.sample_format {
        SampleFormat::Int => {
            let max_val = ((1_i64 << (spec.bits_per_sample - 1)) - 1) as f32;
            reader
                .samples::<i32>()
                .filter_map(Result::ok)
                .map(|s| s as f32 / max_val)
                .collect()
        }
        SampleFormat::Float => reader.samples::<f32>().filter_map(Result::ok).collect(),
    };
    let ch = spec.channels.max(1) as usize;
    if ch == 1 {
        return Ok((raw, spec.sample_rate));
    }
    let mono = raw
        .chunks(ch)
        .map(|frame| frame.iter().sum::<f32>() / frame.len() as f32)
        .collect();
    Ok((mono, spec.sample_rate))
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

#[cfg(test)]
pub fn generate_speech_onnx(payload: GenerateOnnxPayload) -> Result<GenerateSpeechResult, String> {
    generate_speech_onnx_with_progress(payload, &mut |_, _, _, _| {})
}

pub fn generate_speech_onnx_with_progress(
    payload: GenerateOnnxPayload,
    on_progress: &mut dyn FnMut(u8, &str, usize, usize),
) -> Result<GenerateSpeechResult, String> {
    let start = Instant::now();
    let text = payload.text.trim();
    if text.is_empty() {
        return Err("Script text cannot be empty.".to_string());
    }

    on_progress(3, "Preparing output folder...", 0, 0);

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
    let final_wav = out_dir.join(format!("{base_name}.wav"));
    let final_wav = if final_wav.exists() {
        out_dir.join(format!("{base_name}_{}.wav", &id[..6]))
    } else {
        final_wav
    };

    let prefer_dml = payload.processing.to_lowercase().contains("directml")
        || payload.processing.to_lowercase().contains("auto");
    let speed = (1.0 + (payload.speed_pct as f32 / 100.0)).clamp(0.5, 2.0);

    let mut warnings: Vec<String> = Vec::new();
    let (samples, sample_rate, backend_used, device_used) = if payload.model_id == "builtin-windows-sapi" {
        on_progress(15, "Synthesizing via Windows SAPI...", 0, 0);
        let raw_wav = out_dir.join(format!("{base_name}_{}.raw.wav", &id[..6]));
        synthesize_sapi_wav(text, &raw_wav, &payload.speaker, payload.speed_pct)?;
        on_progress(88, "Reading generated audio...", 0, 0);
        let (s, sr) = read_wav_mono(&raw_wav)?;
        let _ = std::fs::remove_file(&raw_wav);
        (s, sr, "windows_sapi".to_string(), "CPU".to_string())
    } else {
        let model_dir_str = payload.model_path.ok_or_else(|| {
            format!(
                "'{}' is not downloaded yet. Open Model Library and click Download (or choose 'System SAPI · Offline voices').",
                payload.model_name
            )
        })?;
        let model_dir = Path::new(&model_dir_str);
        if !model_dir.exists() {
            return Err(format!(
                "Model folder '{}' was not found on disk. Re-download it from Model Library.",
                model_dir.display()
            ));
        }

        match detect_onnx_family(model_dir) {
            OnnxFamily::Kokoro {
                onnx_path,
                tokenizer_path,
                voices_dir,
            } => {
                let res = synthesize_kokoro_onnx(
                    &onnx_path,
                    &tokenizer_path,
                    &voices_dir,
                    text,
                    &payload.language,
                    &payload.speaker,
                    speed,
                    prefer_dml,
                    on_progress,
                )?;
                if let Some(w) = res.warning {
                    warnings.push(w);
                }
                (res.samples, res.sample_rate, res.backend_used, res.device_used)
            }
            OnnxFamily::Piper {
                onnx_path,
                config_path,
            } => {
                let res = synthesize_piper_onnx(
                    &onnx_path,
                    &config_path,
                    text,
                    speed,
                    prefer_dml,
                    on_progress,
                )?;
                if let Some(w) = res.warning {
                    warnings.push(w);
                }
                (res.samples, res.sample_rate, res.backend_used, res.device_used)
            }
            OnnxFamily::Unknown => {
                return Err(format!(
                    "'{}' does not match a built-in native ONNX adapter (Kokoro 82M or Piper VITS). Select a Kokoro/Piper model, a supported PyTorch model via the Python GPU sidecar, or 'System SAPI · Offline voices'.",
                    payload.model_name
                ));
            }
        }
    };

    on_progress(92, "Writing WAV & building waveform...", 0, 0);
    let (duration_sec, sr_out, channels, waveform) = write_and_analyze_mono(
        &samples,
        sample_rate,
        &final_wav,
        payload.pitch_st,
        payload.volume_pct,
        120,
    )?;

    let mut final_path = final_wav.clone();
    let mut final_format = "WAV".to_string();

    if payload.format.eq_ignore_ascii_case("mp3") {
        on_progress(96, "Encoding MP3...", 0, 0);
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

    on_progress(100, "Complete", 0, 0);

    Ok(GenerateSpeechResult {
        id,
        filename,
        output_path: final_path.to_string_lossy().to_string(),
        format: final_format,
        duration_sec,
        sample_rate: sr_out,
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[ignore]
    fn test_real_kokoro_synth() {
        let model_dir = crate::db::models_library_dir().join("onnx-community_Kokoro-82M-v1.0-ONNX");
        assert!(model_dir.exists(), "Kokoro model dir missing: {:?}", model_dir);
        let out_dir = std::env::temp_dir().join("vsl_kokoro_test");
        let mut seen_pcts: Vec<u8> = Vec::new();
        let res = generate_speech_onnx_with_progress(
            GenerateOnnxPayload {
                text: "Hello! This is real twenty four kilohertz neural speech from Kokoro eighty two M, running natively in Rust inside Voice Studio Local.".to_string(),
                model_id: "kokoro-82m-onnx".to_string(),
                model_name: "Kokoro 82M".to_string(),
                model_path: Some(model_dir.to_string_lossy().to_string()),
                speaker: "Bella (Female)".to_string(),
                language: "English (American)".to_string(),
                speed_pct: 0,
                pitch_st: 0,
                volume_pct: 0,
                processing: "Auto GPU / ROCm".to_string(),
                format: "WAV".to_string(),
                output_dir: Some(out_dir.to_string_lossy().to_string()),
            },
            &mut |pct, stage, chunk_idx, total_chunks| {
                println!("  PROGRESS: {pct}% ({chunk_idx}/{total_chunks}) {stage}");
                seen_pcts.push(pct);
            },
        )
        .expect("Real Kokoro synthesis failed");
        assert!(seen_pcts.first().copied() == Some(3));
        assert!(seen_pcts.last().copied() == Some(100));
        assert!(seen_pcts.windows(2).all(|w| w[0] <= w[1]), "Progress regressed: {:?}", seen_pcts);

        println!("KOKORO_TEST_OK:");
        println!("  file: {}", res.output_path);
        println!("  backend: {}", res.backend_used);
        println!("  device: {}", res.device_used);
        println!("  duration: {} s @ {} Hz ({} bytes)", res.duration_sec, res.sample_rate, res.file_size_bytes);
        println!("  elapsed: {} ms", res.elapsed_ms);
        println!("  warning: {:?}", res.warning);
        let max_wave = res.waveform.iter().cloned().fold(0.0_f32, f32::max);
        println!("  max_wave_bar: {}", max_wave);
        assert!(res.sample_rate == 24000);
        assert!(res.duration_sec > 2.0);
        assert!(res.backend_used.contains("kokoro_onnx_rust"));

        // Regression test: switching CPU -> DirectML in the same process must reuse the single ORT Environment
        let res_cpu = generate_speech_onnx(GenerateOnnxPayload {
            text: "CPU mode switch check.".to_string(),
            model_id: "kokoro-82m-onnx".to_string(),
            model_name: "Kokoro 82M".to_string(),
            model_path: Some(model_dir.to_string_lossy().to_string()),
            speaker: "Adam (Male)".to_string(),
            language: "English (American)".to_string(),
            speed_pct: 0,
            pitch_st: 0,
            volume_pct: 0,
            processing: "CPU".to_string(),
            format: "WAV".to_string(),
            output_dir: Some(out_dir.to_string_lossy().to_string()),
        })
        .expect("Switching to CPU mode in same process failed");
        println!("KOKORO_CPU_SWITCH_OK: {} | {} | {}s", res_cpu.backend_used, res_cpu.device_used, res_cpu.duration_sec);
        assert!(res_cpu.device_used.contains("CPU"));

        let res_dml = generate_speech_onnx(GenerateOnnxPayload {
            text: "DirectML switch check.".to_string(),
            model_id: "kokoro-82m-onnx".to_string(),
            model_name: "Kokoro 82M".to_string(),
            model_path: Some(model_dir.to_string_lossy().to_string()),
            speaker: "Bella (Female)".to_string(),
            language: "English (American)".to_string(),
            speed_pct: 0,
            pitch_st: 0,
            volume_pct: 0,
            processing: "DirectML".to_string(),
            format: "WAV".to_string(),
            output_dir: Some(out_dir.to_string_lossy().to_string()),
        })
        .expect("Switching back to DirectML in same process failed");
        println!("KOKORO_DML_SWITCH_OK: {} | {} | {}s", res_dml.backend_used, res_dml.device_used, res_dml.duration_sec);
        assert!(res_dml.duration_sec > 0.5);
    }
}
