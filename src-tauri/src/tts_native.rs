use crate::db::local_app_root;
use ort::{
    environment::Environment,
    session::Session,
    value::Tensor,
};
use serde_json::Value;
use std::collections::HashMap;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::OnceLock;

static ORT_ENV: OnceLock<Result<Environment, String>> = OnceLock::new();

fn get_ort_env() -> Result<&'static Environment, String> {
    ORT_ENV
        .get_or_init(|| {
            ort::init()
                .with_name("voice-studio-local")
                .build()
                .map_err(|e| format!("ORT init failed: {e}"))
        })
        .as_ref()
        .map_err(Clone::clone)
}

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub struct NativeSynthOutput {
    pub samples: Vec<f32>,
    pub sample_rate: u32,
    pub backend_used: String,
    pub device_used: String,
    pub warning: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OnnxFamily {
    Kokoro {
        onnx_path: PathBuf,
        tokenizer_path: PathBuf,
        voices_dir: PathBuf,
    },
    Piper {
        onnx_path: PathBuf,
        config_path: PathBuf,
    },
    Unknown,
}

fn find_files_recursive(dir: &Path, ext: &str, out: &mut Vec<PathBuf>) {
    if let Ok(entries) = std::fs::read_dir(dir) {
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                find_files_recursive(&p, ext, out);
            } else if p
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case(ext))
                .unwrap_or(false)
            {
                out.push(p);
            }
        }
    }
}

pub fn detect_onnx_family(model_dir: &Path) -> OnnxFamily {
    let tokenizer_path = model_dir.join("tokenizer.json");
    let voices_dir = model_dir.join("voices");

    if tokenizer_path.exists() && voices_dir.is_dir() {
        let mut onnx_files = Vec::new();
        find_files_recursive(model_dir, "onnx", &mut onnx_files);
        if !onnx_files.is_empty() {
            // Prefer full-precision model.onnx for highest studio quality, then fp16, then quantized
            let preferred = ["model.onnx", "model_fp16.onnx", "model_quantized.onnx", "model_uint8.onnx"];
            let mut chosen = onnx_files[0].clone();
            'outer: for pref in preferred {
                for cand in &onnx_files {
                    if cand
                        .file_name()
                        .and_then(|n| n.to_str())
                        .map(|n| n.eq_ignore_ascii_case(pref))
                        .unwrap_or(false)
                    {
                        chosen = cand.clone();
                        break 'outer;
                    }
                }
            }
            return OnnxFamily::Kokoro {
                onnx_path: chosen,
                tokenizer_path,
                voices_dir,
            };
        }
    }

    // Piper detection: any *.onnx with matching *.onnx.json containing phoneme_id_map
    let mut onnx_files = Vec::new();
    find_files_recursive(model_dir, "onnx", &mut onnx_files);
    for onnx in onnx_files {
        let cfg = PathBuf::from(format!("{}.json", onnx.display()));
        if cfg.exists() {
            if let Ok(raw) = std::fs::read_to_string(&cfg) {
                if raw.contains("\"phoneme_id_map\"") {
                    return OnnxFamily::Piper {
                        onnx_path: onnx,
                        config_path: cfg,
                    };
                }
            }
        }
    }

    OnnxFamily::Unknown
}

pub fn find_espeak_ng() -> Option<(PathBuf, Option<PathBuf>)> {
    let local_root = local_app_root().join("tools").join("espeak-ng");
    let local_exe = local_root.join("espeak-ng.exe");
    if local_exe.exists() {
        return Some((local_exe, Some(local_root)));
    }

    let pf_root = PathBuf::from(r"C:\Program Files\eSpeak NG");
    let pf_exe = pf_root.join("espeak-ng.exe");
    if pf_exe.exists() {
        return Some((pf_exe, Some(pf_root)));
    }

    let pf86_root = PathBuf::from(r"C:\Program Files (x86)\eSpeak NG");
    let pf86_exe = pf86_root.join("espeak-ng.exe");
    if pf86_exe.exists() {
        return Some((pf86_exe, Some(pf86_root)));
    }

    // Try PATH
    if let Ok(out) = Command::new("espeak-ng")
        .arg("--version")
        .creation_flags(CREATE_NO_WINDOW)
        .output()
    {
        if out.status.success() {
            return Some((PathBuf::from("espeak-ng"), None));
        }
    }
    None
}

fn espeak_voice_for_lang(language: &str) -> &'static str {
    let l = language.to_lowercase();
    if l.contains("british") || l.contains("uk") || l == "en-gb" {
        "en-gb"
    } else if l.contains("spanish") || l == "es" {
        "es"
    } else if l.contains("french") || l == "fr" {
        "fr-fr"
    } else if l.contains("hindi") || l == "hi" {
        "hi"
    } else if l.contains("italian") || l == "it" {
        "it"
    } else if l.contains("portuguese") || l == "pt" {
        "pt-br"
    } else if l.contains("japanese") || l == "ja" {
        "ja"
    } else if l.contains("chinese") || l.contains("mandarin") || l == "zh" {
        "cmn"
    } else if l.contains("german") || l == "de" {
        "de"
    } else {
        "en-us"
    }
}

pub fn phonemize_espeak(text: &str, espeak_voice: &str) -> Result<String, String> {
    let (exe, root_opt) = find_espeak_ng().ok_or_else(|| {
        "eSpeak NG was not found. Install eSpeak NG (1.52.0) into %LOCALAPPDATA%\\VoiceStudioLocal\\tools\\espeak-ng\\ or C:\\Program Files\\eSpeak NG\\.".to_string()
    })?;

    let mut cmd = Command::new(&exe);
    if let Some(ref root) = root_opt {
        cmd.arg(format!("--path={}", root.display()));
    }
    cmd.args(["--ipa", "-q", "--stdin", "-v", espeak_voice])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd
        .spawn()
        .map_err(|e| format!("Failed launching eSpeak NG ({}): {e}", exe.display()))?;

    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(text.as_bytes())
            .map_err(|e| format!("Failed sending text to eSpeak NG: {e}"))?;
    }

    let out = child
        .wait_with_output()
        .map_err(|e| format!("eSpeak NG wait failed: {e}"))?;
    if !out.status.success() {
        let err = String::from_utf8_lossy(&out.stderr);
        return Err(format!("eSpeak NG error: {}", err.trim()));
    }

    Ok(String::from_utf8_lossy(&out.stdout)
        .replace('\r', " ")
        .replace('\n', " "))
}

fn split_sentences(text: &str, max_chars: usize) -> Vec<String> {
    let mut chunks = Vec::new();
    let mut cur = String::new();

    for ch in text.trim().chars() {
        cur.push(ch);
        if (ch == '.' || ch == '!' || ch == '?' || ch == '\n') && cur.trim().len() >= 12 {
            let trimmed = cur.trim().to_string();
            if !trimmed.is_empty() {
                chunks.push(trimmed);
            }
            cur.clear();
        } else if cur.len() >= max_chars && (ch == ',' || ch == ';' || ch == ':' || ch == ' ') {
            let trimmed = cur.trim().to_string();
            if !trimmed.is_empty() {
                chunks.push(trimmed);
            }
            cur.clear();
        }
    }
    let rem = cur.trim().to_string();
    if !rem.is_empty() {
        chunks.push(rem);
    }
    chunks
}

fn normalize_kokoro_ipa(raw_ipa: &str, trailing_punct: Option<char>) -> String {
    let mut s = raw_ipa.replace('\u{0361}', "").replace('\u{032f}', "");
    // Multi-char affricates / digraphs mapped to single Kokoro vocab symbols
    s = s
        .replace("tʃ", "\u{02a7}")
        .replace("dʒ", "\u{02a4}")
        .replace("ts", "\u{02a6}")
        .replace("dz", "\u{02a3}")
        .replace("tɕ", "\u{02a8}")
        .replace("dʑ", "\u{02a5}")
        .replace("r", "ɹ")
        .replace('g', "\u{0261}");

    // Collapse duplicate whitespace
    let collapsed = s.split_whitespace().collect::<Vec<_>>().join(" ");
    let mut out = collapsed;
    if let Some(p) = trailing_punct {
        if !out.ends_with(p) {
            out.push(p);
        }
    }
    out
}

pub fn resolve_kokoro_voice_bin(
    voices_dir: &Path,
    language: &str,
    speaker: &str,
) -> Result<(PathBuf, String), String> {
    let lang_lower = language.to_lowercase();
    let lang_prefix = if lang_lower.contains("british") || lang_lower.contains("uk") {
        'b'
    } else if lang_lower.contains("spanish") {
        'e'
    } else if lang_lower.contains("french") {
        'f'
    } else if lang_lower.contains("hindi") {
        'h'
    } else if lang_lower.contains("italian") {
        'i'
    } else if lang_lower.contains("portuguese") {
        'p'
    } else if lang_lower.contains("japanese") {
        'j'
    } else if lang_lower.contains("chinese") || lang_lower.contains("mandarin") {
        'z'
    } else {
        'a'
    };

    let spk_lower = speaker.to_lowercase();
    let name_part = spk_lower
        .split(" (")
        .next()
        .unwrap_or(&spk_lower)
        .trim()
        .replace(' ', "_");

    let is_male = spk_lower.contains("(male)")
        || matches!(
            name_part.as_str(),
            "adam"
                | "echo"
                | "eric"
                | "fenrir"
                | "liam"
                | "michael"
                | "onyx"
                | "puck"
                | "santa"
                | "daniel"
                | "fable"
                | "george"
                | "lewis"
                | "alex"
                | "omega"
                | "psi"
                | "nicola"
                | "kumo"
                | "yunjian"
                | "yunxi"
                | "yunxia"
                | "yunyang"
        );
    let gender_ch = if is_male { 'm' } else { 'f' };

    let candidates = [
        format!("{lang_prefix}{gender_ch}_{name_part}.bin"),
        format!("a{gender_ch}_{name_part}.bin"),
        format!("b{gender_ch}_{name_part}.bin"),
        format!("{name_part}.bin"),
        "af_bella.bin".to_string(),
        "af_heart.bin".to_string(),
        "af.bin".to_string(),
    ];

    for c in candidates {
        let p = voices_dir.join(&c);
        if p.exists() {
            return Ok((p, c.trim_end_matches(".bin").to_string()));
        }
    }

    // Fallback to any .bin inside voices/
    if let Ok(entries) = std::fs::read_dir(voices_dir) {
        for e in entries.flatten() {
            let p = e.path();
            if p.extension().and_then(|x| x.to_str()) == Some("bin") {
                let id = p
                    .file_stem()
                    .and_then(|x| x.to_str())
                    .unwrap_or("voice")
                    .to_string();
                return Ok((p, id));
            }
        }
    }

    Err(format!("No voice .bin files found in {}", voices_dir.display()))
}

fn load_kokoro_vocab(tokenizer_path: &Path) -> Result<HashMap<char, i64>, String> {
    let raw = std::fs::read_to_string(tokenizer_path)
        .map_err(|e| format!("Failed reading tokenizer.json: {e}"))?;
    let val: Value = serde_json::from_str(&raw)
        .map_err(|e| format!("Invalid tokenizer.json: {e}"))?;
    let vocab_obj = val
        .pointer("/model/vocab")
        .and_then(|v| v.as_object())
        .ok_or_else(|| "tokenizer.json missing model.vocab".to_string())?;

    let mut map = HashMap::new();
    for (k, v) in vocab_obj {
        let mut chars = k.chars();
        if let (Some(ch), None, Some(id)) = (chars.next(), chars.next(), v.as_i64()) {
            map.insert(ch, id);
        }
    }
    Ok(map)
}

fn load_voice_floats(voice_bin: &Path) -> Result<Vec<f32>, String> {
    let bytes = std::fs::read(voice_bin)
        .map_err(|e| format!("Failed reading voice file {}: {e}", voice_bin.display()))?;
    if bytes.len() < 256 * 4 {
        return Err(format!("Voice file {} is unexpectedly small ({} bytes).", voice_bin.display(), bytes.len()));
    }
    let floats: Vec<f32> = bytes
        .chunks_exact(4)
        .map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]]))
        .collect();
    Ok(floats)
}

fn build_ort_session(onnx_path: &Path, prefer_directml: bool) -> Result<(Session, String, Option<String>), String> {
    let env = get_ort_env()?;

    if prefer_directml {
        let dml_res = (|| -> ort::Result<Session> {
            let mut b = Session::builder(env)?
                .with_execution_providers([
                    ort::ep::DirectML::default().build(),
                    ort::ep::CPU::default().build(),
                ])?;
            b.commit_from_file(onnx_path)
        })();

        match dml_res {
            Ok(session) => return Ok((session, "DirectML (ONNX RT)".to_string(), None)),
            Err(dml_err) => {
                let cpu_session = (|| -> ort::Result<Session> {
                    let mut b = Session::builder(env)?
                        .with_execution_providers([ort::ep::CPU::default().build()])?;
                    b.commit_from_file(onnx_path)
                })()
                .map_err(|e| format!("ONNX CPU load failed: {e}"))?;
                return Ok((
                    cpu_session,
                    "CPU (DirectML fallback)".to_string(),
                    Some(format!("DirectML failed ({dml_err}); running on CPU EP.")),
                ));
            }
        }
    }

    let cpu_session = (|| -> ort::Result<Session> {
        let mut b = Session::builder(env)?
            .with_execution_providers([ort::ep::CPU::default().build()])?;
        b.commit_from_file(onnx_path)
    })()
    .map_err(|e| format!("ONNX CPU load failed: {e}"))?;

    Ok((cpu_session, "CPU (ONNX RT)".to_string(), None))
}

pub fn synthesize_kokoro_onnx(
    onnx_path: &Path,
    tokenizer_path: &Path,
    voices_dir: &Path,
    text: &str,
    language: &str,
    speaker: &str,
    speed: f32,
    prefer_directml: bool,
    on_progress: &mut dyn FnMut(u8, &str, usize, usize),
) -> Result<NativeSynthOutput, String> {
    on_progress(5, "Preparing voice & tokenizer...", 0, 0);
    let vocab = load_kokoro_vocab(tokenizer_path)?;
    let (voice_bin, voice_id) = resolve_kokoro_voice_bin(voices_dir, language, speaker)?;
    let voice_floats = load_voice_floats(&voice_bin)?;
    let max_style_rows = voice_floats.len() / 256;
    if max_style_rows == 0 {
        return Err("Invalid Kokoro voice style tensor.".to_string());
    }

    let espeak_voice = espeak_voice_for_lang(language);
    let chunks = split_sentences(text, 240);
    if chunks.is_empty() {
        return Err("Script text cannot be empty.".to_string());
    }
    let total_chunks = chunks.len();

    on_progress(12, "Loading Kokoro ONNX session...", 0, total_chunks);
    let (mut session, mut device_used, mut warning) = build_ort_session(onnx_path, prefer_directml)?;

    let mut input_names: Vec<String> = session.inputs().iter().map(|i| i.name().to_string()).collect();
    let token_key = input_names
        .iter()
        .find(|n| n.contains("token") || n.contains("input_id"))
        .cloned()
        .unwrap_or_else(|| "input_ids".to_string());
    let style_key = input_names
        .iter()
        .find(|n| n.contains("style"))
        .cloned()
        .unwrap_or_else(|| "style".to_string());
    let speed_key = input_names
        .iter()
        .find(|n| n.contains("speed"))
        .cloned()
        .unwrap_or_else(|| "speed".to_string());
    input_names.clear();

    let speed_clamped = speed.clamp(0.5, 2.0);
    let mut all_samples: Vec<f32> = Vec::new();
    let pause_samples = vec![0.0_f32; 4320]; // 0.18s at 24 kHz

    for (idx, chunk) in chunks.iter().enumerate() {
        let start_pct = (18 + (idx * 70) / total_chunks).min(88) as u8;
        let done_pct = (18 + ((idx + 1) * 70) / total_chunks).min(88) as u8;
        on_progress(
            start_pct,
            &format!("Synthesizing chunk {}/{}...", idx + 1, total_chunks),
            idx + 1,
            total_chunks,
        );

        let trailing_punct = chunk.chars().last().filter(|c| matches!(c, '.' | '!' | '?' | ',' | ';'));
        let raw_ipa = phonemize_espeak(chunk, espeak_voice)?;
        let norm_ipa = normalize_kokoro_ipa(&raw_ipa, trailing_punct);

        let mut token_ids: Vec<i64> = Vec::with_capacity(norm_ipa.len() + 2);
        for ch in norm_ipa.chars() {
            if let Some(&id) = vocab.get(&ch) {
                if token_ids.len() < 508 {
                    token_ids.push(id);
                }
            }
        }
        if token_ids.is_empty() {
            continue;
        }

        let style_row = token_ids.len().min(max_style_rows - 1);
        let style_slice = voice_floats[style_row * 256..(style_row + 1) * 256].to_vec();

        // Kokoro expects leading & trailing 0 ($) tokens
        let mut padded_ids = Vec::with_capacity(token_ids.len() + 2);
        padded_ids.push(0);
        padded_ids.extend_from_slice(&token_ids);
        padded_ids.push(0);

        let seq_len = padded_ids.len();
        let ids_tensor = Tensor::from_array((vec![1usize, seq_len], padded_ids))
            .map_err(|e| format!("Failed creating input_ids tensor: {e}"))?;
        let style_tensor = Tensor::from_array((vec![1usize, 256usize], style_slice))
            .map_err(|e| format!("Failed creating style tensor: {e}"))?;
        let speed_tensor = Tensor::from_array((vec![1usize], vec![speed_clamped]))
            .map_err(|e| format!("Failed creating speed tensor: {e}"))?;

        let mut need_cpu_fallback: Option<String> = None;
        let maybe_audio: Result<Vec<f32>, String> = {
            let run_res = session.run(ort::inputs![
                token_key.as_str() => ids_tensor,
                style_key.as_str() => style_tensor,
                speed_key.as_str() => speed_tensor,
            ]);
            match run_res {
                Ok(outputs) => outputs[0]
                    .try_extract_tensor::<f32>()
                    .map(|(_shape, data)| data.to_vec())
                    .map_err(|e| format!("Failed extracting Kokoro waveform tensor: {e}")),
                Err(run_err) if prefer_directml && device_used.starts_with("DirectML") => {
                    need_cpu_fallback = Some(run_err.to_string());
                    Ok(Vec::new())
                }
                Err(e) => Err(format!("Kokoro ONNX inference failed: {e}")),
            }
        };

        let chunk_audio: Vec<f32> = if let Some(dml_err) = need_cpu_fallback {
            // Runtime DirectML fallback (some GPU drivers reject dynamic STFT ops)
            on_progress(
                start_pct,
                &format!("DirectML unsupported op — retrying chunk {}/{} on CPU...", idx + 1, total_chunks),
                idx + 1,
                total_chunks,
            );
            let (cpu_sess, _, _) = build_ort_session(onnx_path, false)?;
            session = cpu_sess;
            device_used = "CPU (DirectML runtime fallback)".to_string();
            warning = Some(format!(
                "DirectML hit an unsupported op ({dml_err}); automatically switched to CPU EP."
            ));

            let mut padded_retry = Vec::with_capacity(token_ids.len() + 2);
            padded_retry.push(0);
            padded_retry.extend_from_slice(&token_ids);
            padded_retry.push(0);
            let style_retry = voice_floats[style_row * 256..(style_row + 1) * 256].to_vec();
            let t_ids = Tensor::from_array((vec![1usize, seq_len], padded_retry))
                .map_err(|e| e.to_string())?;
            let t_style = Tensor::from_array((vec![1usize, 256usize], style_retry))
                .map_err(|e| e.to_string())?;
            let t_speed = Tensor::from_array((vec![1usize], vec![speed_clamped]))
                .map_err(|e| e.to_string())?;
            let outputs = session
                .run(ort::inputs![
                    token_key.as_str() => t_ids,
                    style_key.as_str() => t_style,
                    speed_key.as_str() => t_speed,
                ])
                .map_err(|e| format!("Kokoro CPU inference failed: {e}"))?;
            let (_shape, data) = outputs[0]
                .try_extract_tensor::<f32>()
                .map_err(|e| e.to_string())?;
            data.to_vec()
        } else {
            maybe_audio?
        };

        all_samples.extend_from_slice(&chunk_audio);
        if idx + 1 < chunks.len() {
            all_samples.extend_from_slice(&pause_samples);
        }
        on_progress(
            done_pct,
            &format!("Synthesized chunk {}/{}", idx + 1, total_chunks),
            idx + 1,
            total_chunks,
        );
    }

    if all_samples.is_empty() {
        return Err("Kokoro produced no audio samples for this text.".to_string());
    }

    let model_file = onnx_path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("model.onnx");

    Ok(NativeSynthOutput {
        samples: all_samples,
        sample_rate: 24_000,
        backend_used: format!("kokoro_onnx_rust ({model_file}, {voice_id})"),
        device_used,
        warning,
    })
}

pub fn synthesize_piper_onnx(
    onnx_path: &Path,
    config_path: &Path,
    text: &str,
    speed: f32,
    prefer_directml: bool,
    on_progress: &mut dyn FnMut(u8, &str, usize, usize),
) -> Result<NativeSynthOutput, String> {
    on_progress(5, "Reading Piper config...", 0, 0);
    let raw = std::fs::read_to_string(config_path)
        .map_err(|e| format!("Failed reading Piper config JSON: {e}"))?;
    let cfg: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;

    let sample_rate = cfg
        .pointer("/audio/sample_rate")
        .and_then(|v| v.as_u64())
        .unwrap_or(22_050) as u32;
    let espeak_voice = cfg
        .pointer("/espeak/voice")
        .and_then(|v| v.as_str())
        .unwrap_or("en-us");
    let noise_scale = cfg
        .pointer("/inference/noise_scale")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.667) as f32;
    let base_length_scale = cfg
        .pointer("/inference/length_scale")
        .and_then(|v| v.as_f64())
        .unwrap_or(1.0) as f32;
    let noise_w = cfg
        .pointer("/inference/noise_w")
        .and_then(|v| v.as_f64())
        .unwrap_or(0.8) as f32;
    let length_scale = (base_length_scale / speed.clamp(0.5, 2.0)).clamp(0.4, 2.5);

    let id_map_obj = cfg
        .get("phoneme_id_map")
        .and_then(|v| v.as_object())
        .ok_or_else(|| "Piper config missing phoneme_id_map".to_string())?;
    let mut id_map: HashMap<char, Vec<i64>> = HashMap::new();
    for (k, v) in id_map_obj {
        let mut cs = k.chars();
        if let (Some(ch), None, Some(arr)) = (cs.next(), cs.next(), v.as_array()) {
            let ids: Vec<i64> = arr.iter().filter_map(|x| x.as_i64()).collect();
            id_map.insert(ch, ids);
        }
    }

    on_progress(12, "Loading Piper ONNX session...", 0, 0);
    let (mut session, device_used, warning) = build_ort_session(onnx_path, prefer_directml)?;
    let chunks = split_sentences(text, 280);
    let total_chunks = chunks.len().max(1);
    let mut all_samples = Vec::new();
    let pause = vec![0.0_f32; (sample_rate / 5) as usize];

    for (idx, chunk) in chunks.iter().enumerate() {
        let start_pct = (18 + (idx * 70) / total_chunks).min(88) as u8;
        let done_pct = (18 + ((idx + 1) * 70) / total_chunks).min(88) as u8;
        on_progress(
            start_pct,
            &format!("Synthesizing chunk {}/{}...", idx + 1, chunks.len()),
            idx + 1,
            chunks.len(),
        );
        let ipa = phonemize_espeak(chunk, espeak_voice)?;
        let mut ids: Vec<i64> = Vec::new();
        if let Some(bos) = id_map.get(&'^') {
            ids.extend(bos);
            ids.push(0);
        }
        for ch in ipa.chars() {
            if let Some(mapped) = id_map.get(&ch) {
                ids.extend(mapped);
                ids.push(0);
            }
        }
        if let Some(eos) = id_map.get(&'$') {
            ids.extend(eos);
        }
        if ids.is_empty() {
            continue;
        }
        let len = ids.len() as i64;
        let t_in = Tensor::from_array((vec![1usize, ids.len()], ids)).map_err(|e| e.to_string())?;
        let t_len = Tensor::from_array((vec![1usize], vec![len])).map_err(|e| e.to_string())?;
        let t_scales = Tensor::from_array((vec![3usize], vec![noise_scale, length_scale, noise_w]))
            .map_err(|e| e.to_string())?;

        let outputs = session
            .run(ort::inputs![
                "input" => t_in,
                "input_lengths" => t_len,
                "scales" => t_scales,
            ])
            .map_err(|e| format!("Piper ONNX inference failed: {e}"))?;
        let (_shape, data) = outputs[0]
            .try_extract_tensor::<f32>()
            .map_err(|e| e.to_string())?;
        all_samples.extend_from_slice(data);
        if idx + 1 < chunks.len() {
            all_samples.extend_from_slice(&pause);
        }
        on_progress(
            done_pct,
            &format!("Synthesized chunk {}/{}", idx + 1, chunks.len()),
            idx + 1,
            chunks.len(),
        );
    }

    if all_samples.is_empty() {
        return Err("Piper produced no audio samples.".to_string());
    }

    Ok(NativeSynthOutput {
        samples: all_samples,
        sample_rate,
        backend_used: "piper_onnx_rust".to_string(),
        device_used,
        warning,
    })
}
