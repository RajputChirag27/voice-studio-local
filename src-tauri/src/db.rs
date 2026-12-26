use chrono::Utc;
use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use uuid::Uuid;

pub struct DbState {
    pub conn: Mutex<Connection>,
    pub db_path: PathBuf,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelRecord {
    pub id: String,
    pub name: String,
    pub repo_id: String,
    pub category: String, // "builtin" | "custom"
    pub runtime: String,  // "onnx" | "pytorch" | "sapi"
    pub runs_on: String,
    pub size_bytes: i64,
    pub size_label: String,
    pub licence: String,
    pub commercial_use: bool,
    pub description: String,
    pub languages_json: String,
    pub speakers_json: String,
    pub installed: bool,
    pub install_path: Option<String>,
    pub manifest_json: Option<String>,
    pub model_page_url: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProjectRecord {
    pub id: String,
    pub title: String,
    pub script: String,
    pub model_id: String,
    pub language: String,
    pub speaker: String,
    pub speed_pct: i64,
    pub pitch_st: i64,
    pub volume_pct: i64,
    pub processing: String,
    pub format: String,
    pub updated_at: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SaveProjectPayload {
    pub id: Option<String>,
    pub title: String,
    pub script: String,
    pub model_id: String,
    pub language: String,
    pub speaker: String,
    pub speed_pct: i64,
    pub pitch_st: i64,
    pub volume_pct: i64,
    pub processing: String,
    pub format: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AudioHistoryRecord {
    pub id: String,
    pub project_id: String,
    pub title: String,
    pub filename: String,
    pub text: String,
    pub model_id: String,
    pub model_name: String,
    pub speaker: String,
    pub language: String,
    pub backend_used: String,
    pub device_used: String,
    pub output_path: String,
    pub format: String,
    pub duration_sec: f64,
    pub sample_rate: i64,
    pub channels: i64,
    pub file_size_bytes: i64,
    pub elapsed_ms: i64,
    pub waveform_json: String,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NewAudioHistoryPayload {
    pub id: Option<String>,
    pub project_id: String,
    pub title: String,
    pub filename: String,
    pub text: String,
    pub model_id: String,
    pub model_name: String,
    pub speaker: String,
    pub language: String,
    pub backend_used: String,
    pub device_used: String,
    pub output_path: String,
    pub format: String,
    pub duration_sec: f64,
    pub sample_rate: i64,
    pub channels: i64,
    pub file_size_bytes: i64,
    pub elapsed_ms: i64,
    pub waveform_json: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ActivityRecord {
    pub id: String,
    pub timestamp: String,
    pub action: String,
    pub model_name: String,
    pub backend_used: String,
    pub device_used: String,
    pub elapsed_ms: i64,
    pub status: String,
    pub detail: String,
}

pub fn local_app_root() -> PathBuf {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local).join("VoiceStudioLocal")
    } else if let Ok(profile) = std::env::var("USERPROFILE") {
        PathBuf::from(profile)
            .join("AppData")
            .join("Local")
            .join("VoiceStudioLocal")
    } else {
        std::env::temp_dir().join("VoiceStudioLocal")
    }
}

pub fn models_library_dir() -> PathBuf {
    let dir = local_app_root().join("models").join("library");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn default_outputs_dir() -> PathBuf {
    let dir = local_app_root().join("outputs");
    let _ = std::fs::create_dir_all(&dir);
    dir
}

pub fn init_db(app_data_dir: &Path) -> Result<DbState, String> {
    std::fs::create_dir_all(app_data_dir)
        .map_err(|e| format!("Failed to create app data dir: {e}"))?;

    let db_path = app_data_dir.join("voice_studio_v2.db");
    let conn = Connection::open(&db_path)
        .map_err(|e| format!("Failed to open SQLite database at {:?}: {e}", db_path))?;

    conn.execute_batch(
        "PRAGMA journal_mode = WAL;
         PRAGMA foreign_keys = ON;

         CREATE TABLE IF NOT EXISTS models (
             id TEXT PRIMARY KEY,
             name TEXT NOT NULL,
             repo_id TEXT NOT NULL,
             category TEXT NOT NULL,
             runtime TEXT NOT NULL,
             runs_on TEXT NOT NULL,
             size_bytes INTEGER NOT NULL DEFAULT 0,
             size_label TEXT NOT NULL,
             licence TEXT NOT NULL,
             commercial_use INTEGER NOT NULL DEFAULT 1,
             description TEXT NOT NULL DEFAULT '',
             languages_json TEXT NOT NULL,
             speakers_json TEXT NOT NULL,
             installed INTEGER NOT NULL DEFAULT 0,
             install_path TEXT,
             manifest_json TEXT,
             model_page_url TEXT NOT NULL,
             created_at TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS projects (
             id TEXT PRIMARY KEY,
             title TEXT NOT NULL,
             script TEXT NOT NULL,
             model_id TEXT NOT NULL,
             language TEXT NOT NULL,
             speaker TEXT NOT NULL,
             speed_pct INTEGER NOT NULL DEFAULT 0,
             pitch_st INTEGER NOT NULL DEFAULT 0,
             volume_pct INTEGER NOT NULL DEFAULT 0,
             processing TEXT NOT NULL DEFAULT 'Auto GPU / ROCm',
             format TEXT NOT NULL DEFAULT 'WAV',
             updated_at TEXT NOT NULL,
             created_at TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS audio_history (
             id TEXT PRIMARY KEY,
             project_id TEXT NOT NULL,
             title TEXT NOT NULL,
             filename TEXT NOT NULL,
             text TEXT NOT NULL,
             model_id TEXT NOT NULL,
             model_name TEXT NOT NULL,
             speaker TEXT NOT NULL,
             language TEXT NOT NULL,
             backend_used TEXT NOT NULL,
             device_used TEXT NOT NULL,
             output_path TEXT NOT NULL,
             format TEXT NOT NULL,
             duration_sec REAL NOT NULL,
             sample_rate INTEGER NOT NULL,
             channels INTEGER NOT NULL,
             file_size_bytes INTEGER NOT NULL,
             elapsed_ms INTEGER NOT NULL,
             waveform_json TEXT NOT NULL,
             created_at TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS activity_logs (
             id TEXT PRIMARY KEY,
             timestamp TEXT NOT NULL,
             action TEXT NOT NULL,
             model_name TEXT NOT NULL,
             backend_used TEXT NOT NULL,
             device_used TEXT NOT NULL,
             elapsed_ms INTEGER NOT NULL,
             status TEXT NOT NULL,
             detail TEXT NOT NULL
         );

         CREATE TABLE IF NOT EXISTS settings (
             key TEXT PRIMARY KEY,
             value TEXT NOT NULL
         );",
    )
    .map_err(|e| format!("Failed to initialize SQLite schema: {e}"))?;

    seed_defaults(&conn)?;

    Ok(DbState {
        conn: Mutex::new(conn),
        db_path,
    })
}

fn seed_defaults(conn: &Connection) -> Result<(), String> {
    let now = Utc::now().to_rfc3339();
    let _ = models_library_dir();
    let out_dir = default_outputs_dir();

    let model_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM models", [], |r| r.get(0))
        .unwrap_or(0);

    if model_count == 0 {
        let seeds: Vec<(&str, &str, &str, &str, &str, &str, i64, &str, &str, i64, &str, &str, &str, i64, &str)> = vec![
            (
                "builtin-windows-sapi",
                "System SAPI · Offline voices",
                "local/windows-sapi",
                "builtin",
                "sapi",
                "CPU",
                0,
                "Built-in",
                "Windows OS Speech API",
                1,
                "Instant zero-download offline Windows speech synthesizer (works immediately out of the box).",
                r#"["English (US)"]"#,
                r#"["Microsoft Zira Desktop (Female)","Microsoft David Desktop (Male)"]"#,
                1,
                "https://learn.microsoft.com/en-us/dotnet/api/system.speech.synthesis",
            ),
            (
                "kokoro-82m-onnx",
                "Kokoro 82M · starter voices",
                "onnx-community/Kokoro-82M-v1.0-ONNX",
                "builtin",
                "onnx",
                "CPU / DirectML",
                332_398_592,
                "317 MB",
                "Apache 2.0 model",
                1,
                "Built-in ONNX voice pack with natural studio prosody. Runs natively via Rust ONNX Runtime + DirectML.",
                r#"["English (American)","English (British)","Spanish","French","Hindi","Italian","Portuguese","Japanese"]"#,
                r#"["Bella (Female)","Heart (Female)","Sarah (Female)","Adam (Male)","Michael (Male)","Emma (British)"]"#,
                0,
                "https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX",
            ),
            (
                "supertonic-3-onnx",
                "Supertonic 3 · 31 languages",
                "Supertone/supertonic",
                "builtin",
                "onnx",
                "CPU / DirectML",
                401_604_608,
                "383 MB",
                "OpenRAIL / Check card",
                1,
                "Multilingual ultra-fast ONNX speech synthesis covering 31 languages via native Rust runtime.",
                r#"["English (American)","Spanish","French","German","Hindi","Japanese","Korean","Portuguese"]"#,
                r#"["Nova (Female)","Atlas (Male)","Clara (Female)","Marcus (Male)"]"#,
                0,
                "https://huggingface.co/Supertone/supertonic",
            ),
            (
                "piper-en-ljspeech",
                "Piper EN · LJ Speech",
                "rhasspy/piper-voices",
                "builtin",
                "onnx",
                "CPU / DirectML",
                67_108_864,
                "64 MB",
                "MIT model",
                1,
                "Lightweight neural VITS ONNX voice optimized for instant low-latency CPU synthesis.",
                r#"["English (American)"]"#,
                r#"["LJ Speech (Female)"]"#,
                0,
                "https://huggingface.co/rhasspy/piper-voices",
            ),
            (
                "qwen3-tts-1.7b",
                "Qwen3-TTS 1.7B · CustomVoice",
                "Qwen/Qwen3-TTS-12Hz-1.7B-Base",
                "builtin",
                "pytorch",
                "AMD ROCm / GPU 8 GB+",
                3_650_722_201,
                "3.40 GB",
                "Apache 2.0 model",
                1,
                "High-fidelity neural speech model executed by the on-demand Python ROCm sidecar (device=cuda:0, bfloat16).",
                r#"["English (American)","Chinese","Japanese","Korean","German","French","Spanish"]"#,
                r#"["Vivian (Female)","Serena (Female)","Ryan (Male)","Dylan (Male)"]"#,
                0,
                "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-1.7B-Base",
            ),
            (
                "qwen3-tts-0.6b",
                "Qwen3-TTS 0.6B · CustomVoice",
                "Qwen/Qwen3-TTS-12Hz-0.6B-Base",
                "builtin",
                "pytorch",
                "AMD ROCm / GPU 6 GB+",
                2_501_818_449,
                "2.33 GB",
                "Apache 2.0 model",
                1,
                "Compact Qwen3-TTS variant tuned for 6–12 GB GPUs via the on-demand Python ROCm sidecar.",
                r#"["English (American)","Chinese","Japanese","Korean","French","Spanish"]"#,
                r#"["Vivian (Female)","Ryan (Male)","Aiden (Male)"]"#,
                0,
                "https://huggingface.co/Qwen/Qwen3-TTS-12Hz-0.6B-Base",
            ),
            (
                "chatterbox-tts",
                "Chatterbox · Expressive TTS",
                "ResembleAI/chatterbox",
                "builtin",
                "pytorch",
                "AMD ROCm / GPU 6 GB+",
                2_254_857_830,
                "2.10 GB",
                "MIT model",
                1,
                "Expressive voice cloning and emotion-controlled TTS executed via the Python ROCm sidecar.",
                r#"["English (American)"]"#,
                r#"["Default Studio (Neutral)","Expressive Host (Female)"]"#,
                0,
                "https://huggingface.co/ResembleAI/chatterbox",
            ),
        ];

        for (id, name, repo_id, category, runtime, runs_on, size_bytes, size_label, licence, commercial, desc, langs, speakers, installed, page_url) in seeds {
            conn.execute(
                "INSERT INTO models
                 (id, name, repo_id, category, runtime, runs_on, size_bytes, size_label, licence, commercial_use, description, languages_json, speakers_json, installed, install_path, manifest_json, model_page_url, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, NULL, NULL, ?15, ?16)",
                params![id, name, repo_id, category, runtime, runs_on, size_bytes, size_label, licence, commercial, desc, langs, speakers, installed, page_url, now],
            )
            .map_err(|e| e.to_string())?;
        }
    }

    let proj_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM projects", [], |r| r.get(0))
        .unwrap_or(0);

    if proj_count == 0 {
        conn.execute(
            "INSERT INTO projects
             (id, title, script, model_id, language, speaker, speed_pct, pitch_st, volume_pct, processing, format, updated_at, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
            params![
                "project-default",
                "Untitled script",
                "Welcome to Voice Studio Local. Your scripts stay on this PC with native Rust ONNX acceleration, direct Hugging Face model downloads, and an on-demand AMD ROCm sidecar.",
                "builtin-windows-sapi",
                "English (US)",
                "Microsoft Zira Desktop (Female)",
                0,
                0,
                0,
                "Auto GPU / ROCm",
                "WAV",
                now,
                now
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    let default_settings = [
        ("output_dir", out_dir.to_string_lossy().to_string()),
        ("python_path", "".to_string()),
        ("sidecar_port", "8765".to_string()),
        ("theme", "dark".to_string()),
        ("models_dir", models_library_dir().to_string_lossy().to_string()),
    ];

    // Keep Kokoro 82M languages synced with all 54 verified voices even on upgraded DBs
    let _ = conn.execute(
        "UPDATE models SET languages_json = ?1, speakers_json = ?2 WHERE id = 'kokoro-82m-onnx'",
        params![
            r#"["English (American)","English (British)","Spanish","French","Hindi","Italian","Portuguese","Japanese","Chinese"]"#,
            r#"["Bella (Female)","Sarah (Female)","Nicole (Female)","Sky (Female)","Adam (Male)","Michael (Male)","Heart (Female)","Alloy (Female)","Aoede (Female)","Jessica (Female)","Kore (Female)","Nova (Female)","River (Female)","Echo (Male)","Eric (Male)","Fenrir (Male)","Liam (Male)","Onyx (Male)","Puck (Male)","Santa (Male)"]"#
        ],
    );

    for (key, value) in default_settings {
        conn.execute(
            "INSERT OR IGNORE INTO settings (key, value) VALUES (?1, ?2)",
            params![key, value],
        )
        .map_err(|e| e.to_string())?;
    }

    Ok(())
}

pub fn list_models(db: &DbState) -> Result<Vec<ModelRecord>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, name, repo_id, category, runtime, runs_on, size_bytes, size_label, licence,
                    commercial_use, description, languages_json, speakers_json, installed, install_path,
                    manifest_json, model_page_url, created_at
             FROM models ORDER BY
               CASE WHEN id = 'builtin-windows-sapi' THEN 0 WHEN category = 'builtin' THEN 1 ELSE 2 END,
               created_at ASC",
        )
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok(ModelRecord {
                id: row.get(0)?,
                name: row.get(1)?,
                repo_id: row.get(2)?,
                category: row.get(3)?,
                runtime: row.get(4)?,
                runs_on: row.get(5)?,
                size_bytes: row.get(6)?,
                size_label: row.get(7)?,
                licence: row.get(8)?,
                commercial_use: row.get::<_, i64>(9)? != 0,
                description: row.get(10)?,
                languages_json: row.get(11)?,
                speakers_json: row.get(12)?,
                installed: row.get::<_, i64>(13)? != 0,
                install_path: row.get(14)?,
                manifest_json: row.get(15)?,
                model_page_url: row.get(16)?,
                created_at: row.get(17)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn get_model_by_id(db: &DbState, id: &str) -> Result<Option<ModelRecord>, String> {
    let all = list_models(db)?;
    Ok(all.into_iter().find(|m| m.id == id))
}

#[allow(clippy::too_many_arguments)]
pub fn register_featured_model(
    db: &DbState,
    id: &str,
    name: &str,
    repo_id: &str,
    runtime: &str,
    runs_on: &str,
    size_bytes: i64,
    size_label: &str,
    licence: &str,
    commercial_use: bool,
    description: &str,
    languages_json: &str,
    speakers_json: &str,
) -> Result<ModelRecord, String> {
    if let Some(existing) = get_model_by_id(db, id)? {
        return Ok(existing);
    }
    let all = list_models(db)?;
    if let Some(existing_repo) = all
        .into_iter()
        .find(|m| m.repo_id.eq_ignore_ascii_case(repo_id))
    {
        return Ok(existing_repo);
    }

    let now = Utc::now().to_rfc3339();
    let page_url = format!("https://huggingface.co/{repo_id}");
    {
        let conn = db.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO models
             (id, name, repo_id, category, runtime, runs_on, size_bytes, size_label, licence, commercial_use, description, languages_json, speakers_json, installed, install_path, manifest_json, model_page_url, created_at)
             VALUES (?1, ?2, ?3, 'builtin', ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, 0, NULL, NULL, ?13, ?14)",
            params![
                id,
                name,
                repo_id,
                runtime,
                runs_on,
                size_bytes,
                size_label,
                licence,
                if commercial_use { 1 } else { 0 },
                description,
                languages_json,
                speakers_json,
                page_url,
                now
            ],
        )
        .map_err(|e| e.to_string())?;
    }

    let _ = log_activity(
        db,
        "Featured model added",
        name,
        "catalog",
        runs_on,
        0,
        "ok",
        &format!("Added {repo_id} to your Model Library."),
    );

    get_model_by_id(db, id)?
        .ok_or_else(|| "Failed to retrieve newly added model.".to_string())
}

#[allow(clippy::too_many_arguments)]
pub fn upsert_installed_model(
    db: &DbState,
    id: &str,
    name: &str,
    repo_id: &str,
    category: &str,
    runtime: &str,
    runs_on: &str,
    size_bytes: i64,
    size_label: &str,
    licence: &str,
    commercial_use: bool,
    description: &str,
    install_path: &str,
    manifest_json: &str,
) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    let page_url = format!("https://huggingface.co/{repo_id}");

    let exists: i64 = conn
        .query_row("SELECT COUNT(*) FROM models WHERE id = ?1", params![id], |r| r.get(0))
        .unwrap_or(0);

    if exists > 0 {
        conn.execute(
            "UPDATE models
             SET installed = 1, install_path = ?2, manifest_json = ?3, size_bytes = ?4, size_label = ?5, runtime = ?6, runs_on = ?7
             WHERE id = ?1",
            params![id, install_path, manifest_json, size_bytes, size_label, runtime, runs_on],
        )
        .map_err(|e| e.to_string())?;
    } else {
        conn.execute(
            "INSERT INTO models
             (id, name, repo_id, category, runtime, runs_on, size_bytes, size_label, licence, commercial_use, description, languages_json, speakers_json, installed, install_path, manifest_json, model_page_url, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, 1, ?14, ?15, ?16, ?17)",
            params![
                id,
                name,
                repo_id,
                category,
                runtime,
                runs_on,
                size_bytes,
                size_label,
                licence,
                if commercial_use { 1 } else { 0 },
                description,
                r#"["Auto / Multilingual"]"#,
                r#"["Default Voice"]"#,
                install_path,
                manifest_json,
                page_url,
                now
            ],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn mark_model_removed(db: &DbState, id: &str, delete_row_if_custom: bool) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let category: Option<String> = conn
        .query_row("SELECT category FROM models WHERE id = ?1", params![id], |r| r.get(0))
        .ok();
    if delete_row_if_custom && category.as_deref() == Some("custom") {
        conn.execute("DELETE FROM models WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
    } else {
        conn.execute(
            "UPDATE models SET installed = 0, install_path = NULL, manifest_json = NULL WHERE id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(())
}

pub fn list_projects(db: &DbState) -> Result<Vec<ProjectRecord>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, title, script, model_id, language, speaker, speed_pct, pitch_st, volume_pct,
                    processing, format, updated_at, created_at
             FROM projects ORDER BY updated_at DESC",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(ProjectRecord {
                id: row.get(0)?,
                title: row.get(1)?,
                script: row.get(2)?,
                model_id: row.get(3)?,
                language: row.get(4)?,
                speaker: row.get(5)?,
                speed_pct: row.get(6)?,
                pitch_st: row.get(7)?,
                volume_pct: row.get(8)?,
                processing: row.get(9)?,
                format: row.get(10)?,
                updated_at: row.get(11)?,
                created_at: row.get(12)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn save_project(db: &DbState, payload: SaveProjectPayload) -> Result<ProjectRecord, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let now = Utc::now().to_rfc3339();
    let id = payload
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("proj-{}", Uuid::new_v4()));

    let existing_created: Option<String> = conn
        .query_row("SELECT created_at FROM projects WHERE id = ?1", params![id], |r| r.get(0))
        .ok();
    let created_at = existing_created.unwrap_or_else(|| now.clone());

    conn.execute(
        "INSERT OR REPLACE INTO projects
         (id, title, script, model_id, language, speaker, speed_pct, pitch_st, volume_pct, processing, format, updated_at, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
        params![
            id,
            payload.title,
            payload.script,
            payload.model_id,
            payload.language,
            payload.speaker,
            payload.speed_pct,
            payload.pitch_st,
            payload.volume_pct,
            payload.processing,
            payload.format,
            now,
            created_at
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(ProjectRecord {
        id,
        title: payload.title,
        script: payload.script,
        model_id: payload.model_id,
        language: payload.language,
        speaker: payload.speaker,
        speed_pct: payload.speed_pct,
        pitch_st: payload.pitch_st,
        volume_pct: payload.volume_pct,
        processing: payload.processing,
        format: payload.format,
        updated_at: now,
        created_at,
    })
}

pub fn delete_project(db: &DbState, id: &str) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM projects WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn list_audio_history(db: &DbState) -> Result<Vec<AudioHistoryRecord>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, project_id, title, filename, text, model_id, model_name, speaker, language,
                    backend_used, device_used, output_path, format, duration_sec, sample_rate,
                    channels, file_size_bytes, elapsed_ms, waveform_json, created_at
             FROM audio_history ORDER BY created_at DESC LIMIT 200",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(AudioHistoryRecord {
                id: row.get(0)?,
                project_id: row.get(1)?,
                title: row.get(2)?,
                filename: row.get(3)?,
                text: row.get(4)?,
                model_id: row.get(5)?,
                model_name: row.get(6)?,
                speaker: row.get(7)?,
                language: row.get(8)?,
                backend_used: row.get(9)?,
                device_used: row.get(10)?,
                output_path: row.get(11)?,
                format: row.get(12)?,
                duration_sec: row.get(13)?,
                sample_rate: row.get(14)?,
                channels: row.get(15)?,
                file_size_bytes: row.get(16)?,
                elapsed_ms: row.get(17)?,
                waveform_json: row.get(18)?,
                created_at: row.get(19)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn save_audio_history(
    db: &DbState,
    rec: NewAudioHistoryPayload,
) -> Result<AudioHistoryRecord, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let id = rec.id.unwrap_or_else(|| Uuid::new_v4().to_string());
    let created_at = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT OR REPLACE INTO audio_history
         (id, project_id, title, filename, text, model_id, model_name, speaker, language,
          backend_used, device_used, output_path, format, duration_sec, sample_rate,
          channels, file_size_bytes, elapsed_ms, waveform_json, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)",
        params![
            id,
            rec.project_id,
            rec.title,
            rec.filename,
            rec.text,
            rec.model_id,
            rec.model_name,
            rec.speaker,
            rec.language,
            rec.backend_used,
            rec.device_used,
            rec.output_path,
            rec.format,
            rec.duration_sec,
            rec.sample_rate,
            rec.channels,
            rec.file_size_bytes,
            rec.elapsed_ms,
            rec.waveform_json,
            created_at
        ],
    )
    .map_err(|e| e.to_string())?;

    Ok(AudioHistoryRecord {
        id,
        project_id: rec.project_id,
        title: rec.title,
        filename: rec.filename,
        text: rec.text,
        model_id: rec.model_id,
        model_name: rec.model_name,
        speaker: rec.speaker,
        language: rec.language,
        backend_used: rec.backend_used,
        device_used: rec.device_used,
        output_path: rec.output_path,
        format: rec.format,
        duration_sec: rec.duration_sec,
        sample_rate: rec.sample_rate,
        channels: rec.channels,
        file_size_bytes: rec.file_size_bytes,
        elapsed_ms: rec.elapsed_ms,
        waveform_json: rec.waveform_json,
        created_at,
    })
}

pub fn delete_audio_history(db: &DbState, id: &str, delete_file: bool) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    if delete_file {
        let path: Option<String> = conn
            .query_row("SELECT output_path FROM audio_history WHERE id = ?1", params![id], |r| {
                r.get(0)
            })
            .ok();
        if let Some(p) = path {
            let _ = std::fs::remove_file(p);
        }
    }
    conn.execute("DELETE FROM audio_history WHERE id = ?1", params![id])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn log_activity(
    db: &DbState,
    action: &str,
    model_name: &str,
    backend_used: &str,
    device_used: &str,
    elapsed_ms: i64,
    status: &str,
    detail: &str,
) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let id = Uuid::new_v4().to_string();
    let timestamp = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO activity_logs
         (id, timestamp, action, model_name, backend_used, device_used, elapsed_ms, status, detail)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)",
        params![id, timestamp, action, model_name, backend_used, device_used, elapsed_ms, status, detail],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn list_activity(db: &DbState) -> Result<Vec<ActivityRecord>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, timestamp, action, model_name, backend_used, device_used, elapsed_ms, status, detail
             FROM activity_logs ORDER BY timestamp DESC LIMIT 150",
        )
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| {
            Ok(ActivityRecord {
                id: row.get(0)?,
                timestamp: row.get(1)?,
                action: row.get(2)?,
                model_name: row.get(3)?,
                backend_used: row.get(4)?,
                device_used: row.get(5)?,
                elapsed_ms: row.get(6)?,
                status: row.get(7)?,
                detail: row.get(8)?,
            })
        })
        .map_err(|e| e.to_string())?;
    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| e.to_string())?);
    }
    Ok(out)
}

pub fn clear_activity(db: &DbState) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute("DELETE FROM activity_logs", [])
        .map_err(|e| e.to_string())?;
    Ok(())
}

pub fn get_settings(db: &DbState) -> Result<HashMap<String, String>, String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    let mut stmt = conn
        .prepare("SELECT key, value FROM settings")
        .map_err(|e| e.to_string())?;
    let rows = stmt
        .query_map([], |row| Ok((row.get::<_, String>(0)?, row.get::<_, String>(1)?)))
        .map_err(|e| e.to_string())?;
    let mut map = HashMap::new();
    for row in rows {
        let (k, v) = row.map_err(|e| e.to_string())?;
        map.insert(k, v);
    }
    Ok(map)
}

pub fn set_setting(db: &DbState, key: &str, value: &str) -> Result<(), String> {
    let conn = db.conn.lock().map_err(|e| e.to_string())?;
    conn.execute(
        "INSERT INTO settings (key, value) VALUES (?1, ?2)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        params![key, value],
    )
    .map_err(|e| e.to_string())?;
    Ok(())
}
