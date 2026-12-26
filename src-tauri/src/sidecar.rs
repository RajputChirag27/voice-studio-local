use serde::Serialize;
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

pub struct SidecarState {
    pub child: Mutex<Option<Child>>,
    pub port: Mutex<u16>,
    pub logs: Arc<Mutex<VecDeque<String>>>,
    pub resolved_python: Mutex<Option<String>>,
    pub resolved_backend: Mutex<Option<String>>,
    pub resource_dir: Mutex<Option<PathBuf>>,
    pub app_data_dir: Mutex<Option<PathBuf>>,
}

#[derive(Debug, Clone, Serialize)]
pub struct SidecarStatus {
    pub running: bool,
    pub healthy: bool,
    pub port: u16,
    pub url: String,
    pub pid: Option<u32>,
    pub python_path: Option<String>,
    pub backend_dir: Option<String>,
    pub logs: Vec<String>,
}

impl Default for SidecarState {
    fn default() -> Self {
        Self {
            child: Mutex::new(None),
            port: Mutex::new(8765),
            logs: Arc::new(Mutex::new(VecDeque::with_capacity(200))),
            resolved_python: Mutex::new(None),
            resolved_backend: Mutex::new(None),
            resource_dir: Mutex::new(None),
            app_data_dir: Mutex::new(None),
        }
    }
}

fn push_log(logs: &Arc<Mutex<VecDeque<String>>>, line: String) {
    if let Ok(mut buf) = logs.lock() {
        if buf.len() >= 200 {
            buf.pop_front();
        }
        buf.push_back(line);
    }
}

fn resolve_backend_dir(state: &SidecarState) -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();
    if let Ok(cur) = std::env::current_dir() {
        candidates.push(cur.join("backend"));
        if let Some(parent) = cur.parent() {
            candidates.push(parent.join("backend"));
        }
    }
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            candidates.push(exe_dir.join("backend"));
            candidates.push(exe_dir.join("_up_").join("backend"));
        }
    }
    if let Ok(guard) = state.resource_dir.lock() {
        if let Some(dir) = guard.as_ref() {
            candidates.push(dir.join("backend"));
            candidates.push(dir.join("_up_").join("backend"));
        }
    }
    if let Ok(guard) = state.app_data_dir.lock() {
        if let Some(dir) = guard.as_ref() {
            candidates.push(dir.join("backend"));
        }
    }
    candidates.into_iter().find(|dir| dir.join("main.py").exists())
}

fn resolve_python_path(
    state: &SidecarState,
    backend_dir: &Path,
    configured: Option<&str>,
) -> String {
    if let Some(custom) = configured {
        let trimmed = custom.trim();
        if !trimmed.is_empty() && Path::new(trimmed).exists() {
            return trimmed.to_string();
        }
    }
    let mut venv_candidates: Vec<PathBuf> = vec![
        backend_dir.join(".venv").join("Scripts").join("python.exe"),
        backend_dir.join("venv").join("Scripts").join("python.exe"),
        backend_dir.join(".venv").join("bin").join("python"),
    ];
    if let Ok(guard) = state.app_data_dir.lock() {
        if let Some(dir) = guard.as_ref() {
            venv_candidates.push(dir.join("venv").join("Scripts").join("python.exe"));
        }
    }
    if let Ok(cur) = std::env::current_dir() {
        venv_candidates.push(cur.join("backend").join(".venv").join("Scripts").join("python.exe"));
        if let Some(parent) = cur.parent() {
            venv_candidates.push(parent.join("backend").join(".venv").join("Scripts").join("python.exe"));
        }
    }
    for candidate in venv_candidates {
        if candidate.exists() {
            return candidate.to_string_lossy().to_string();
        }
    }
    "python".to_string()
}

fn http_check_health(port: u16) -> bool {
    let addr: SocketAddr = match format!("127.0.0.1:{port}").parse() {
        Ok(a) => a,
        Err(_) => return false,
    };
    let mut stream = match TcpStream::connect_timeout(&addr, Duration::from_millis(300)) {
        Ok(s) => s,
        Err(_) => return false,
    };
    let _ = stream.set_read_timeout(Some(Duration::from_millis(450)));
    let _ = stream.set_write_timeout(Some(Duration::from_millis(450)));
    let req = format!("GET /health HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n");
    if stream.write_all(req.as_bytes()).is_err() {
        return false;
    }
    let mut resp = String::new();
    let _ = stream.read_to_string(&mut resp);
    resp.contains("200 OK") && resp.contains("voice-studio-local-sidecar")
}

fn http_send_post(port: u16, path: &str) {
    let addr: SocketAddr = match format!("127.0.0.1:{port}").parse() {
        Ok(a) => a,
        Err(_) => return,
    };
    if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(300)) {
        let _ = stream.set_write_timeout(Some(Duration::from_millis(300)));
        let req = format!(
            "POST {path} HTTP/1.1\r\nHost: 127.0.0.1:{port}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        );
        let _ = stream.write_all(req.as_bytes());
    }
}

fn refresh_child(state: &SidecarState) -> (bool, Option<u32>) {
    if let Ok(mut guard) = state.child.lock() {
        if let Some(child) = guard.as_mut() {
            match child.try_wait() {
                Ok(None) => return (true, Some(child.id())),
                _ => {
                    *guard = None;
                }
            }
        }
    }
    (false, None)
}

pub fn get_status(state: &SidecarState) -> SidecarStatus {
    let port = *state.port.lock().unwrap_or_else(|e| e.into_inner());
    let (child_running, pid) = refresh_child(state);
    let healthy = http_check_health(port);
    let logs = state
        .logs
        .lock()
        .map(|l| l.iter().cloned().collect())
        .unwrap_or_default();
    let python_path = state.resolved_python.lock().ok().and_then(|g| g.clone());
    let backend_dir = state.resolved_backend.lock().ok().and_then(|g| g.clone());

    SidecarStatus {
        running: child_running || healthy,
        healthy,
        port,
        url: format!("http://127.0.0.1:{port}"),
        pid,
        python_path,
        backend_dir,
        logs,
    }
}

pub fn start_sidecar(
    state: &SidecarState,
    port: u16,
    configured_python: Option<&str>,
) -> Result<SidecarStatus, String> {
    if let Ok(mut p) = state.port.lock() {
        *p = port;
    }
    if http_check_health(port) {
        return Ok(get_status(state));
    }

    let backend_dir = resolve_backend_dir(state)
        .ok_or_else(|| "Could not locate backend/main.py.".to_string())?;
    let python_path = resolve_python_path(state, &backend_dir, configured_python);

    if let Ok(mut g) = state.resolved_backend.lock() {
        *g = Some(backend_dir.to_string_lossy().to_string());
    }
    if let Ok(mut g) = state.resolved_python.lock() {
        *g = Some(python_path.clone());
    }

    push_log(
        &state.logs,
        format!(
            "[sidecar] Spawning on-demand PyTorch/ROCm sidecar on 127.0.0.1:{port} via '{python_path}'"
        ),
    );

    let mut cmd = Command::new(&python_path);
    cmd.args([
        "-m",
        "uvicorn",
        "main:app",
        "--host",
        "127.0.0.1",
        "--port",
        &port.to_string(),
        "--log-level",
        "info",
    ])
    .current_dir(&backend_dir)
    .stdout(Stdio::piped())
    .stderr(Stdio::piped())
    .env("PYTHONUNBUFFERED", "1");

    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let mut child = cmd.spawn().map_err(|e| {
        let msg = format!(
            "Failed to spawn Python ROCm sidecar ('{python_path}'): {e}. Configure Python path in More -> Settings."
        );
        push_log(&state.logs, format!("[error] {msg}"));
        msg
    })?;

    if let Some(stdout) = child.stdout.take() {
        let logs = Arc::clone(&state.logs);
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                push_log(&logs, line);
            }
        });
    }
    if let Some(stderr) = child.stderr.take() {
        let logs = Arc::clone(&state.logs);
        std::thread::spawn(move || {
            for line in BufReader::new(stderr).lines().map_while(Result::ok) {
                push_log(&logs, line);
            }
        });
    }

    if let Ok(mut guard) = state.child.lock() {
        *guard = Some(child);
    }

    let deadline = Instant::now() + Duration::from_secs(12);
    while Instant::now() < deadline {
        if http_check_health(port) {
            push_log(
                &state.logs,
                format!("[sidecar] Ready at http://127.0.0.1:{port}"),
            );
            return Ok(get_status(state));
        }
        let (alive, _) = refresh_child(state);
        if !alive {
            let recent = state
                .logs
                .lock()
                .map(|l| l.iter().rev().take(6).cloned().collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join(" | "))
                .unwrap_or_default();
            return Err(format!("Sidecar exited before becoming healthy: {recent}"));
        }
        std::thread::sleep(Duration::from_millis(250));
    }

    Ok(get_status(state))
}

pub fn stop_sidecar(state: &SidecarState) -> SidecarStatus {
    let port = *state.port.lock().unwrap_or_else(|e| e.into_inner());
    http_send_post(port, "/unload");
    http_send_post(port, "/shutdown");

    if let Ok(mut guard) = state.child.lock() {
        if let Some(mut child) = guard.take() {
            let start = Instant::now();
            while start.elapsed() < Duration::from_millis(1200) {
                if let Ok(Some(_)) = child.try_wait() {
                    push_log(&state.logs, "[sidecar] Shut down cleanly (VRAM freed).".to_string());
                    return get_status(state);
                }
                std::thread::sleep(Duration::from_millis(100));
            }
            let _ = child.kill();
            let _ = child.wait();
            push_log(&state.logs, "[sidecar] Terminated.".to_string());
        }
    }
    get_status(state)
}
