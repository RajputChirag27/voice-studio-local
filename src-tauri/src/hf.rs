use crate::db::{
    get_model_by_id, log_activity, mark_model_removed, models_library_dir, upsert_installed_model,
    DbState,
};
use chrono::Utc;
use futures_util::StreamExt;
use reqwest::header::{AUTHORIZATION, USER_AGENT};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::path::{Component, Path, PathBuf};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::AsyncWriteExt;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HfFileEntry {
    pub path: String,
    pub size: u64,
    pub recommended: bool,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HfRepoInspection {
    pub repo_id: String,
    pub detected_runtime: String, // "onnx" | "pytorch"
    pub licence: String,
    pub gated: bool,
    pub model_page_url: String,
    pub files: Vec<HfFileEntry>,
    pub recommended_bytes: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HfDownloadProgress {
    pub repo_id: String,
    pub file: String,
    pub file_index: usize,
    pub total_files: usize,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub speed_bps: u64,
    pub eta_sec: u64,
    pub percent: f64,
    pub status: String, // "downloading" | "verifying" | "completed" | "error"
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DownloadResult {
    pub repo_id: String,
    pub model_id: String,
    pub runtime: String,
    pub install_path: String,
    pub manifest_path: String,
    pub downloaded_files: usize,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct VerifyResult {
    pub model_id: String,
    pub valid: bool,
    pub checked_files: usize,
    pub missing_files: Vec<String>,
    pub install_path: Option<String>,
}

pub fn normalize_repo_id(raw: &str) -> Result<String, String> {
    let mut s = raw.trim().to_string();
    if let Some(stripped) = s.strip_prefix("https://huggingface.co/") {
        s = stripped.to_string();
    } else if let Some(stripped) = s.strip_prefix("http://huggingface.co/") {
        s = stripped.to_string();
    }
    let s = s.trim_matches('/').to_string();
    let parts: Vec<&str> = s.split('/').collect();
    if parts.len() < 2 || parts[0].is_empty() || parts[1].is_empty() || s.contains("..") {
        return Err(
            "Invalid Hugging Face repo ID. Expected format 'owner/model-name' (e.g. hexgrad/Kokoro-82M)."
                .to_string(),
        );
    }
    Ok(format!("{}/{}", parts[0], parts[1]))
}

pub fn sanitize_repo_folder(repo_id: &str) -> String {
    repo_id
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '.' {
                c
            } else {
                '_'
            }
        })
        .collect()
}

pub fn safe_join_rel(base: &Path, rel_path: &str) -> Result<PathBuf, String> {
    let rel = Path::new(rel_path);
    if rel.is_absolute() {
        return Err(format!("Unsafe absolute file path rejected: {rel_path}"));
    }
    for comp in rel.components() {
        match comp {
            Component::Normal(_) => {}
            _ => return Err(format!("Unsafe relative path component rejected: {rel_path}")),
        }
    }
    Ok(base.join(rel))
}

pub fn format_bytes(bytes: u64) -> String {
    if bytes < 1024 {
        format!("{bytes} B")
    } else if bytes < 1024 * 1024 {
        format!("{:.1} KB", bytes as f64 / 1024.0)
    } else if bytes < 1024 * 1024 * 1024 {
        format!("{:.1} MB", bytes as f64 / (1024.0 * 1024.0))
    } else {
        format!("{:.2} GB", bytes as f64 / (1024.0 * 1024.0 * 1024.0))
    }
}

fn classify_file(path: &str) -> (bool, String) {
    let lower = path.to_lowercase();
    if lower.ends_with(".onnx") {
        (true, "ONNX".to_string())
    } else if lower.ends_with(".onnx_data") {
        (true, "ONNX Data".to_string())
    } else if lower.ends_with(".safetensors") {
        (true, "Safetensors".to_string())
    } else if lower.ends_with(".bin") || lower.ends_with(".pt") || lower.ends_with(".pth") {
        (true, "Weights".to_string())
    } else if lower.ends_with(".json") {
        (true, "Config JSON".to_string())
    } else if lower.ends_with(".txt") || lower.ends_with(".model") || lower.ends_with(".vocab") {
        (true, "Tokenizer".to_string())
    } else if lower.ends_with(".yaml") || lower.ends_with(".yml") {
        (true, "YAML".to_string())
    } else {
        (false, "Other".to_string())
    }
}

fn build_client() -> Result<Client, String> {
    Client::builder()
        .user_agent("VoiceStudioLocal/0.2.3")
        .build()
        .map_err(|e| format!("Failed to build HTTP client: {e}"))
}

fn apply_auth(
    req: reqwest::RequestBuilder,
    token: Option<&str>,
) -> reqwest::RequestBuilder {
    let req = req.header(USER_AGENT, "VoiceStudioLocal/0.2.3");
    if let Some(t) = token {
        let trimmed = t.trim();
        if !trimmed.is_empty() {
            return req.header(AUTHORIZATION, format!("Bearer {trimmed}"));
        }
    }
    req
}

pub async fn inspect_hf_repo(
    raw_repo_id: String,
    token: Option<String>,
) -> Result<HfRepoInspection, String> {
    let repo_id = normalize_repo_id(&raw_repo_id)?;
    let client = build_client()?;

    // 1. Metadata (licence / gated status)
    let mut licence = "See model card".to_string();
    let mut gated = false;
    let meta_url = format!("https://huggingface.co/api/models/{repo_id}");
    if let Ok(resp) = apply_auth(client.get(&meta_url), token.as_deref()).send().await {
        if resp.status().is_success() {
            if let Ok(val) = resp.json::<Value>().await {
                if let Some(g) = val.get("gated") {
                    gated = g.as_bool().unwrap_or(false) || g.is_string();
                }
                if let Some(card_lic) = val.pointer("/cardData/license").and_then(|v| v.as_str()) {
                    licence = card_lic.to_string();
                } else if let Some(tags) = val.get("tags").and_then(|v| v.as_array()) {
                    for tag in tags {
                        if let Some(ts) = tag.as_str() {
                            if let Some(lic) = ts.strip_prefix("license:") {
                                licence = lic.to_string();
                                break;
                            }
                        }
                    }
                }
            }
        }
    }

    // 2. Recursive file listing (fallback to non-recursive if needed)
    let tree_rec_url = format!("https://huggingface.co/api/models/{repo_id}/tree/main?recursive=true");
    let tree_url = format!("https://huggingface.co/api/models/{repo_id}/tree/main");

    let resp = apply_auth(client.get(&tree_rec_url), token.as_deref())
        .send()
        .await
        .map_err(|e| format!("Failed to reach Hugging Face API: {e}"))?;

    let resp = if resp.status().is_success() {
        resp
    } else if resp.status().as_u16() == 401 || resp.status().as_u16() == 403 {
        return Err(
            "Access denied by Hugging Face (gated or private repo). Provide a valid HF token and retry."
                .to_string(),
        );
    } else if resp.status().as_u16() == 404 {
        return Err(format!("Repository '{repo_id}' was not found on Hugging Face."));
    } else {
        apply_auth(client.get(&tree_url), token.as_deref())
            .send()
            .await
            .map_err(|e| format!("Failed to list repo files: {e}"))?
    };

    if !resp.status().is_success() {
        return Err(format!(
            "Hugging Face API returned HTTP {} while listing '{repo_id}'.",
            resp.status()
        ));
    }

    let items: Vec<Value> = resp
        .json()
        .await
        .map_err(|e| format!("Invalid JSON from Hugging Face API: {e}"))?;

    let mut files = Vec::new();
    let mut has_onnx = false;
    let mut has_pytorch = false;
    let mut recommended_bytes = 0_u64;
    let mut total_bytes = 0_u64;

    for item in items {
        let item_type = item.get("type").and_then(|v| v.as_str()).unwrap_or("");
        if item_type != "file" {
            continue;
        }
        let path = match item.get("path").and_then(|v| v.as_str()) {
            Some(p) if !p.is_empty() => p.to_string(),
            _ => continue,
        };
        let size = item
            .pointer("/lfs/size")
            .and_then(|v| v.as_u64())
            .or_else(|| item.get("size").and_then(|v| v.as_u64()))
            .unwrap_or(0);

        let lower = path.to_lowercase();
        if lower.ends_with(".onnx") {
            has_onnx = true;
        }
        if lower.ends_with(".safetensors")
            || lower.ends_with(".bin")
            || lower.ends_with(".pt")
            || lower.ends_with(".pth")
        {
            has_pytorch = true;
        }

        let (recommended, kind) = classify_file(&path);
        total_bytes = total_bytes.saturating_add(size);
        if recommended {
            recommended_bytes = recommended_bytes.saturating_add(size);
        }

        files.push(HfFileEntry {
            path,
            size,
            recommended,
            kind,
        });
    }

    files.sort_by(|a, b| b.recommended.cmp(&a.recommended).then_with(|| a.path.cmp(&b.path)));

    let detected_runtime = if has_onnx {
        "onnx".to_string()
    } else if has_pytorch {
        "pytorch".to_string()
    } else {
        "onnx".to_string()
    };

    Ok(HfRepoInspection {
        model_page_url: format!("https://huggingface.co/{repo_id}"),
        repo_id,
        detected_runtime,
        licence,
        gated,
        files,
        recommended_bytes,
        total_bytes,
    })
}

#[derive(Debug, Clone, Deserialize)]
pub struct DownloadHfPayload {
    pub repo_id: String,
    pub files: Vec<HfFileEntry>,
    pub token: Option<String>,
    pub register_as_custom: bool,
    pub model_id: Option<String>,
    pub model_name: Option<String>,
    pub licence: Option<String>,
    pub detected_runtime: Option<String>,
}

pub async fn download_hf_files(
    app: AppHandle,
    payload: DownloadHfPayload,
) -> Result<DownloadResult, String> {
    let repo_id = normalize_repo_id(&payload.repo_id)?;
    if payload.files.is_empty() {
        return Err("Select at least one file to download.".to_string());
    }

    let folder_name = sanitize_repo_folder(&repo_id);
    let install_dir = models_library_dir().join(&folder_name);
    tokio::fs::create_dir_all(&install_dir)
        .await
        .map_err(|e| format!("Failed to create model folder: {e}"))?;

    let client = build_client()?;
    let total_bytes: u64 = payload.files.iter().map(|f| f.size).sum();
    let total_files = payload.files.len();
    let mut overall_downloaded = 0_u64;
    let mut downloaded_manifest_files: Vec<Value> = Vec::new();
    let download_start = std::time::Instant::now();
    let mut window_start = std::time::Instant::now();
    let mut window_bytes = 0_u64;
    let mut smoothed_bps = 0_f64;

    let runtime = payload
        .detected_runtime
        .clone()
        .unwrap_or_else(|| {
            if payload.files.iter().any(|f| f.path.to_lowercase().ends_with(".onnx")) {
                "onnx".to_string()
            } else {
                "pytorch".to_string()
            }
        });

    for (idx, file) in payload.files.iter().enumerate() {
        let dest_path = safe_join_rel(&install_dir, &file.path)?;
        if let Some(parent) = dest_path.parent() {
            tokio::fs::create_dir_all(parent)
                .await
                .map_err(|e| format!("Failed to create subfolder: {e}"))?;
        }

        let encoded_path = file
            .path
            .split('/')
            .map(|seg| seg.replace(' ', "%20"))
            .collect::<Vec<_>>()
            .join("/");
        let url = format!("https://huggingface.co/{repo_id}/resolve/main/{encoded_path}");

        let _ = app.emit(
            "hf-download-progress",
            HfDownloadProgress {
                repo_id: repo_id.clone(),
                file: file.path.clone(),
                file_index: idx + 1,
                total_files,
                downloaded_bytes: overall_downloaded,
                total_bytes,
                speed_bps: smoothed_bps as u64,
                eta_sec: if smoothed_bps > 1.0 && total_bytes > overall_downloaded {
                    ((total_bytes - overall_downloaded) as f64 / smoothed_bps).round() as u64
                } else {
                    0
                },
                percent: if total_bytes > 0 {
                    (overall_downloaded as f64 / total_bytes as f64 * 100.0).min(99.9)
                } else {
                    (idx as f64 / total_files as f64) * 100.0
                },
                status: "downloading".to_string(),
                error: None,
            },
        );

        let resp = apply_auth(client.get(&url), payload.token.as_deref())
            .send()
            .await
            .map_err(|e| format!("Download failed for '{}': {e}", file.path))?;

        if !resp.status().is_success() {
            let err_msg = format!(
                "HTTP {} downloading '{}' from '{repo_id}'.",
                resp.status(),
                file.path
            );
            let _ = app.emit(
                "hf-download-progress",
                HfDownloadProgress {
                    repo_id: repo_id.clone(),
                    file: file.path.clone(),
                    file_index: idx + 1,
                    total_files,
                    downloaded_bytes: overall_downloaded,
                    total_bytes,
                    speed_bps: 0,
                    eta_sec: 0,
                    percent: 0.0,
                    status: "error".to_string(),
                    error: Some(err_msg.clone()),
                },
            );
            return Err(err_msg);
        }

        let tmp_path = dest_path.with_extension("part");
        let mut out_file = tokio::fs::File::create(&tmp_path)
            .await
            .map_err(|e| format!("Failed to create temp file: {e}"))?;

        let mut stream = resp.bytes_stream();
        let mut file_bytes = 0_u64;
        let mut last_emit = std::time::Instant::now();

        while let Some(chunk_res) = stream.next().await {
            let chunk = chunk_res.map_err(|e| format!("Stream error for '{}': {e}", file.path))?;
            out_file
                .write_all(&chunk)
                .await
                .map_err(|e| format!("Disk write error: {e}"))?;
            let n = chunk.len() as u64;
            file_bytes = file_bytes.saturating_add(n);
            overall_downloaded = overall_downloaded.saturating_add(n);
            window_bytes = window_bytes.saturating_add(n);

            if last_emit.elapsed() >= std::time::Duration::from_millis(180) {
                let win_elapsed = window_start.elapsed().as_secs_f64();
                if win_elapsed >= 0.35 {
                    let instant_bps = window_bytes as f64 / win_elapsed;
                    smoothed_bps = if smoothed_bps <= 1.0 {
                        instant_bps
                    } else {
                        smoothed_bps * 0.65 + instant_bps * 0.35
                    };
                    window_bytes = 0;
                    window_start = std::time::Instant::now();
                } else if smoothed_bps <= 1.0 {
                    let total_elapsed = download_start.elapsed().as_secs_f64().max(0.1);
                    smoothed_bps = overall_downloaded as f64 / total_elapsed;
                }
                let effective_total = total_bytes.max(overall_downloaded);
                let eta_sec = if smoothed_bps > 1.0 && effective_total > overall_downloaded {
                    ((effective_total - overall_downloaded) as f64 / smoothed_bps).round() as u64
                } else {
                    0
                };
                last_emit = std::time::Instant::now();
                let pct = if total_bytes > 0 {
                    (overall_downloaded as f64 / total_bytes as f64 * 100.0).min(99.9)
                } else {
                    ((idx as f64 + 0.5) / total_files as f64) * 100.0
                };
                let _ = app.emit(
                    "hf-download-progress",
                    HfDownloadProgress {
                        repo_id: repo_id.clone(),
                        file: file.path.clone(),
                        file_index: idx + 1,
                        total_files,
                        downloaded_bytes: overall_downloaded,
                        total_bytes: effective_total,
                        speed_bps: smoothed_bps as u64,
                        eta_sec,
                        percent: pct,
                        status: "downloading".to_string(),
                        error: None,
                    },
                );
            }
        }

        out_file
            .flush()
            .await
            .map_err(|e| format!("Flush error: {e}"))?;
        drop(out_file);

        let _ = tokio::fs::remove_file(&dest_path).await;
        tokio::fs::rename(&tmp_path, &dest_path)
            .await
            .map_err(|e| format!("Failed finalizing '{}': {e}", file.path))?;

        downloaded_manifest_files.push(serde_json::json!({
            "path": file.path,
            "size": file_bytes,
        }));
    }

    let model_id = payload
        .model_id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("custom-{}", folder_name.to_lowercase()));
    let model_name = payload
        .model_name
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| repo_id.clone());
    let category = if payload.register_as_custom {
        "custom"
    } else {
        "builtin"
    };
    let runs_on = if runtime == "onnx" {
        "CPU / DirectML"
    } else {
        "AMD ROCm / GPU"
    };
    let licence = payload
        .licence
        .unwrap_or_else(|| "See model card".to_string());

    let manifest = serde_json::json!({
        "model_id": model_id,
        "name": model_name,
        "repo_id": repo_id,
        "runtime": runtime,
        "runs_on": runs_on,
        "licence": licence,
        "downloaded_at": Utc::now().to_rfc3339(),
        "total_bytes": overall_downloaded,
        "files": downloaded_manifest_files,
    });
    let manifest_json = serde_json::to_string_pretty(&manifest).map_err(|e| e.to_string())?;
    let manifest_path = install_dir.join("manifest.json");
    tokio::fs::write(&manifest_path, &manifest_json)
        .await
        .map_err(|e| format!("Failed to write manifest.json: {e}"))?;

    let db = app.state::<DbState>();
    upsert_installed_model(
        &db,
        &model_id,
        &model_name,
        &repo_id,
        category,
        &runtime,
        runs_on,
        overall_downloaded as i64,
        &format_bytes(overall_downloaded),
        &licence,
        true,
        &format!("Downloaded directly from Hugging Face ({repo_id})."),
        &install_dir.to_string_lossy(),
        &manifest_json,
    )?;

    let _ = log_activity(
        &db,
        "Model download",
        &model_name,
        if runtime == "onnx" { "hf_rust_onnx" } else { "hf_rust_rocm" },
        "Network",
        0,
        "ok",
        &format!(
            "Downloaded {total_files} files ({}) to {}",
            format_bytes(overall_downloaded),
            install_dir.display()
        ),
    );

    let _ = app.emit(
        "hf-download-progress",
        HfDownloadProgress {
            repo_id: repo_id.clone(),
            file: "manifest.json".to_string(),
            file_index: total_files,
            total_files,
            downloaded_bytes: overall_downloaded,
            total_bytes: overall_downloaded,
            speed_bps: (overall_downloaded as f64 / download_start.elapsed().as_secs_f64().max(0.1)) as u64,
            eta_sec: 0,
            percent: 100.0,
            status: "completed".to_string(),
            error: None,
        },
    );

    Ok(DownloadResult {
        repo_id,
        model_id,
        runtime,
        install_path: install_dir.to_string_lossy().to_string(),
        manifest_path: manifest_path.to_string_lossy().to_string(),
        downloaded_files: total_files,
        total_bytes: overall_downloaded,
    })
}

pub fn verify_model_files(db: &DbState, model_id: &str) -> Result<VerifyResult, String> {
    let model = get_model_by_id(db, model_id)?
        .ok_or_else(|| format!("Model '{model_id}' not found."))?;

    if model.runtime == "sapi" {
        return Ok(VerifyResult {
            model_id: model.id,
            valid: true,
            checked_files: 1,
            missing_files: Vec::new(),
            install_path: Some("Windows System.Speech".to_string()),
        });
    }

    let install_path = match model.install_path {
        Some(ref p) if !p.is_empty() => PathBuf::from(p),
        _ => {
            return Ok(VerifyResult {
                model_id: model.id,
                valid: false,
                checked_files: 0,
                missing_files: vec!["Model folder not installed".to_string()],
                install_path: None,
            })
        }
    };

    let manifest_path = install_path.join("manifest.json");
    if !manifest_path.exists() {
        return Ok(VerifyResult {
            model_id: model.id,
            valid: false,
            checked_files: 0,
            missing_files: vec!["manifest.json".to_string()],
            install_path: Some(install_path.to_string_lossy().to_string()),
        });
    }

    let raw = std::fs::read_to_string(&manifest_path).map_err(|e| e.to_string())?;
    let val: Value = serde_json::from_str(&raw).map_err(|e| e.to_string())?;
    let files = val
        .get("files")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let mut missing = Vec::new();
    for entry in &files {
        if let Some(rel) = entry.get("path").and_then(|v| v.as_str()) {
            let p = install_path.join(rel);
            if !p.exists() {
                missing.push(rel.to_string());
            }
        }
    }

    Ok(VerifyResult {
        model_id: model.id,
        valid: missing.is_empty(),
        checked_files: files.len(),
        missing_files: missing,
        install_path: Some(install_path.to_string_lossy().to_string()),
    })
}

pub fn remove_model(db: &DbState, model_id: &str) -> Result<(), String> {
    let model = get_model_by_id(db, model_id)?
        .ok_or_else(|| format!("Model '{model_id}' not found."))?;
    if model.runtime == "sapi" {
        return Err("Built-in Windows SAPI cannot be removed.".to_string());
    }
    if let Some(path) = model.install_path {
        let p = PathBuf::from(&path);
        if p.exists() && p.starts_with(models_library_dir()) {
            let _ = std::fs::remove_dir_all(&p);
        }
    }
    mark_model_removed(db, model_id, true)?;
    let _ = log_activity(
        db,
        "Model removed",
        &model.name,
        "local_disk",
        "Disk",
        0,
        "ok",
        "Removed model files from library.",
    );
    Ok(())
}
