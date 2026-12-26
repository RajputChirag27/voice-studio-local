mod db;
mod hf;
mod onnx_engine;
mod sidecar;
mod tts_native;

use db::{
    clear_activity, default_outputs_dir, delete_audio_history, delete_project, get_settings,
    init_db, list_activity, list_audio_history, list_models as db_list_models, list_projects,
    log_activity, models_library_dir, register_featured_model, save_audio_history, save_project,
    set_setting, ActivityRecord, AudioHistoryRecord, DbState, ModelRecord, NewAudioHistoryPayload,
    ProjectRecord, SaveProjectPayload,
};
use serde::Deserialize;
use hf::{
    download_hf_files as hf_download_files, inspect_hf_repo as hf_inspect_repo,
    remove_model as hf_remove_model, verify_model_files as hf_verify_model_files,
    DownloadHfPayload, DownloadResult, HfRepoInspection, VerifyResult,
};
use onnx_engine::{
    generate_speech_onnx_with_progress as ort_generate_speech_with_progress, GenerateOnnxPayload,
    GenerateSpeechResult, TtsProgress,
};
use sidecar::{get_status, start_sidecar, stop_sidecar, SidecarState, SidecarStatus};
use std::collections::HashMap;
use std::path::Path;
use std::process::Command;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};

// ---- Required core commands ----

#[derive(Debug, Clone, Deserialize)]
struct AddFeaturedModelPayload {
    id: String,
    name: String,
    repo_id: String,
    runtime: String,
    runs_on: String,
    size_bytes: i64,
    size_label: String,
    licence: String,
    commercial_use: bool,
    description: String,
    languages_json: String,
    speakers_json: String,
}

#[tauri::command]
fn list_models(db: State<'_, DbState>) -> Result<Vec<ModelRecord>, String> {
    db_list_models(&db)
}

#[tauri::command]
fn add_featured_model(
    db: State<'_, DbState>,
    payload: AddFeaturedModelPayload,
) -> Result<ModelRecord, String> {
    register_featured_model(
        &db,
        &payload.id,
        &payload.name,
        &payload.repo_id,
        &payload.runtime,
        &payload.runs_on,
        payload.size_bytes,
        &payload.size_label,
        &payload.licence,
        payload.commercial_use,
        &payload.description,
        &payload.languages_json,
        &payload.speakers_json,
    )
}

#[tauri::command]
async fn inspect_hf_repo(
    repo_id: String,
    token: Option<String>,
) -> Result<HfRepoInspection, String> {
    hf_inspect_repo(repo_id, token).await
}

#[tauri::command]
async fn download_hf_files(
    app: AppHandle,
    payload: DownloadHfPayload,
) -> Result<DownloadResult, String> {
    hf_download_files(app, payload).await
}

#[tauri::command]
async fn generate_speech_onnx(
    app: AppHandle,
    payload: GenerateOnnxPayload,
) -> Result<GenerateSpeechResult, String> {
    let model_name = payload.model_name.clone();
    let app_emit = app.clone();
    let res = tauri::async_runtime::spawn_blocking(move || {
        let mut emit_progress =
            |percent: u8, stage: &str, chunk_index: usize, total_chunks: usize| {
                let _ = app_emit.emit(
                    "tts-progress",
                    TtsProgress {
                        percent,
                        stage: stage.to_string(),
                        chunk_index,
                        total_chunks,
                    },
                );
            };
        ort_generate_speech_with_progress(payload, &mut emit_progress)
    })
    .await
    .map_err(|e| e.to_string())??;

    let db = app.state::<DbState>();
    let _ = log_activity(
        &db,
        "Generate speech",
        &model_name,
        &res.backend_used,
        &res.device_used,
        res.elapsed_ms,
        "ok",
        res.warning.as_deref().unwrap_or(&res.filename),
    );
    Ok(res)
}

#[tauri::command]
async fn manage_python_sidecar(app: AppHandle, action: String) -> Result<SidecarStatus, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let db = app.state::<DbState>();
        let state = app.state::<SidecarState>();
        match action.to_lowercase().as_str() {
            "start" => {
                let settings = get_settings(&db).unwrap_or_default();
                let port: u16 = settings
                    .get("sidecar_port")
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(8765);
                let py = settings.get("python_path").map(|s| s.as_str());
                start_sidecar(&state, port, py)
            }
            "stop" => Ok(stop_sidecar(&state)),
            "restart" => {
                let _ = stop_sidecar(&state);
                let settings = get_settings(&db).unwrap_or_default();
                let port: u16 = settings
                    .get("sidecar_port")
                    .and_then(|v| v.parse().ok())
                    .unwrap_or(8765);
                let py = settings.get("python_path").map(|s| s.as_str());
                start_sidecar(&state, port, py)
            }
            _ => Ok(get_status(&state)),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

// ---- Model library management ----

#[tauri::command]
fn verify_model_files(db: State<'_, DbState>, model_id: String) -> Result<VerifyResult, String> {
    hf_verify_model_files(&db, &model_id)
}

#[tauri::command]
fn remove_model(db: State<'_, DbState>, model_id: String) -> Result<(), String> {
    hf_remove_model(&db, &model_id)
}

#[tauri::command]
fn get_app_paths(db: State<'_, DbState>) -> HashMap<String, String> {
    let mut map = HashMap::new();
    map.insert(
        "models_dir".to_string(),
        models_library_dir().to_string_lossy().to_string(),
    );
    map.insert(
        "outputs_dir".to_string(),
        default_outputs_dir().to_string_lossy().to_string(),
    );
    map.insert("db_path".to_string(), db.db_path.to_string_lossy().to_string());
    map
}

// ---- Projects, History, Activity & Settings ----

#[tauri::command]
fn db_list_projects(db: State<'_, DbState>) -> Result<Vec<ProjectRecord>, String> {
    list_projects(&db)
}

#[tauri::command]
fn db_save_project(
    db: State<'_, DbState>,
    payload: SaveProjectPayload,
) -> Result<ProjectRecord, String> {
    save_project(&db, payload)
}

#[tauri::command]
fn db_delete_project(db: State<'_, DbState>, id: String) -> Result<(), String> {
    delete_project(&db, &id)
}

#[tauri::command]
fn db_list_audio_history(db: State<'_, DbState>) -> Result<Vec<AudioHistoryRecord>, String> {
    list_audio_history(&db)
}

#[tauri::command]
fn db_save_audio_history(
    db: State<'_, DbState>,
    payload: NewAudioHistoryPayload,
) -> Result<AudioHistoryRecord, String> {
    save_audio_history(&db, payload)
}

#[tauri::command]
fn db_delete_audio_history(
    db: State<'_, DbState>,
    id: String,
    delete_file: bool,
) -> Result<(), String> {
    delete_audio_history(&db, &id, delete_file)
}

#[tauri::command]
fn db_list_activity(db: State<'_, DbState>) -> Result<Vec<ActivityRecord>, String> {
    list_activity(&db)
}

#[tauri::command]
fn db_log_activity(
    db: State<'_, DbState>,
    action: String,
    model_name: String,
    backend_used: String,
    device_used: String,
    elapsed_ms: i64,
    status: String,
    detail: String,
) -> Result<(), String> {
    log_activity(
        &db,
        &action,
        &model_name,
        &backend_used,
        &device_used,
        elapsed_ms,
        &status,
        &detail,
    )
}

#[tauri::command]
fn db_clear_activity(db: State<'_, DbState>) -> Result<(), String> {
    clear_activity(&db)
}

#[tauri::command]
async fn pick_folder(initial_dir: Option<String>) -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            let init_stmt = initial_dir
                .filter(|s| !s.trim().is_empty())
                .map(|d| format!("$dlg.SelectedPath = '{}';", d.replace('\'', "''")))
                .unwrap_or_default();
            let script = format!(
                "Add-Type -AssemblyName System.Windows.Forms; \
                 $dlg = New-Object System.Windows.Forms.FolderBrowserDialog; \
                 $dlg.Description = 'Select output folder for generated speech'; \
                 $dlg.ShowNewFolderButton = $true; \
                 {init_stmt} \
                 if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {{ \
                   Write-Output $dlg.SelectedPath \
                 }}"
            );
            let out = Command::new("powershell")
                .args(["-NoProfile", "-STA", "-Command", &script])
                .creation_flags(CREATE_NO_WINDOW)
                .output()
                .map_err(|e| format!("Failed opening folder picker: {e}"))?;
            let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if path.is_empty() {
                Ok(None)
            } else {
                Ok(Some(path))
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = initial_dir;
            Ok(None)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn db_get_settings(db: State<'_, DbState>) -> Result<HashMap<String, String>, String> {
    get_settings(&db)
}

#[tauri::command]
fn db_set_setting(db: State<'_, DbState>, key: String, value: String) -> Result<(), String> {
    set_setting(&db, &key, &value)
}

// ---- OS helpers ----

#[tauri::command]
fn read_audio_file(path: String) -> Result<Vec<u8>, String> {
    std::fs::read(&path).map_err(|e| format!("Failed reading audio file '{path}': {e}"))
}

#[tauri::command]
fn reveal_in_explorer(path: String) -> Result<(), String> {
    let target = Path::new(&path);
    #[cfg(target_os = "windows")]
    {
        if target.is_file() {
            Command::new("explorer")
                .args(["/select,", &path])
                .spawn()
                .map_err(|e| e.to_string())?;
        } else {
            let folder = if target.exists() {
                target.to_path_buf()
            } else {
                target
                    .parent()
                    .map(|p| p.to_path_buf())
                    .unwrap_or_else(|| target.to_path_buf())
            };
            let _ = std::fs::create_dir_all(&folder);
            Command::new("explorer")
                .arg(folder)
                .spawn()
                .map_err(|e| e.to_string())?;
        }
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = target;
        Err("Only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn open_in_default_player(path: String) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/c", "start", "", &path])
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = path;
        Err("Only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") && !url.starts_with("http://") {
        return Err("Only http/https URLs are allowed.".to_string());
    }
    #[cfg(target_os = "windows")]
    {
        Command::new("cmd")
            .args(["/c", "start", "", &url])
            .spawn()
            .map_err(|e| e.to_string())?;
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = url;
        Err("Only supported on Windows.".to_string())
    }
}

#[tauri::command]
fn export_audio_copy(source_path: String, destination_dir: String) -> Result<String, String> {
    let src = Path::new(&source_path);
    let fname = src
        .file_name()
        .ok_or_else(|| "Invalid source path.".to_string())?;
    let dest_dir = Path::new(&destination_dir);
    std::fs::create_dir_all(dest_dir).map_err(|e| e.to_string())?;
    let dest = dest_dir.join(fname);
    std::fs::copy(src, &dest).map_err(|e| e.to_string())?;
    Ok(dest.to_string_lossy().to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .manage(SidecarState::default())
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| Box::new(e) as Box<dyn std::error::Error>)?;
            let db_state = init_db(&app_data_dir)
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
            app.manage(db_state);

            let sidecar_state = app.state::<SidecarState>();
            if let Ok(res_dir) = app.path().resource_dir() {
                if let Ok(mut g) = sidecar_state.resource_dir.lock() {
                    *g = Some(res_dir);
                }
            }
            if let Ok(mut g) = sidecar_state.app_data_dir.lock() {
                *g = Some(app_data_dir);
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_models,
            add_featured_model,
            inspect_hf_repo,
            download_hf_files,
            generate_speech_onnx,
            manage_python_sidecar,
            verify_model_files,
            remove_model,
            get_app_paths,
            db_list_projects,
            db_save_project,
            db_delete_project,
            db_list_audio_history,
            db_save_audio_history,
            db_delete_audio_history,
            db_list_activity,
            db_log_activity,
            db_clear_activity,
            pick_folder,
            db_get_settings,
            db_set_setting,
            read_audio_file,
            reveal_in_explorer,
            open_in_default_player,
            open_external_url,
            export_audio_copy,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Voice Studio Local");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            let state = app_handle.state::<SidecarState>();
            let _ = stop_sidecar(&state);
        }
    });
}
