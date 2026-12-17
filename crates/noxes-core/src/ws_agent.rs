//! Native Rust WebSocket agent client speaking NOXES protocol `2026-08-12.v1`.
//! Ported from `apps/tauri-agent` into `crates/noxes-core` with hardened path
//! scoping and additive `verify.resource` Studio support.

use crate::config::PROTOCOL_VERSION_V1;
use crate::filesystem::{ensure_scoped, ensure_scoped_allow_missing};
use crate::fivem::tail_console_log;
use crate::git::{create_checkpoint, rollback_files_to_sha};
use crate::scanner::Scanner;
use crate::verifier::verify_resource;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tokio::sync::mpsc;
use tokio_tungstenite::{connect_async, tungstenite::protocol::Message};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AgentStatus {
    Disconnected,
    Connecting,
    Connected,
    Error,
}

#[derive(Debug, Clone)]
pub struct AgentConnectionConfig {
    pub orchestrator_url: String,
    pub server_id: String,
    pub agent_device_id: String,
    pub session_token: Option<String>,
    pub server_directory: PathBuf,
    pub console_log_path: Option<PathBuf>,
}

#[derive(Debug, Clone)]
pub struct WsAgentHandle {
    stop_flag: Arc<AtomicBool>,
    state: Arc<Mutex<(AgentStatus, String)>>,
}

impl WsAgentHandle {
    pub fn disconnect(&self) {
        self.stop_flag.store(true, Ordering::SeqCst);
        if let Ok(mut guard) = self.state.lock() {
            *guard = (AgentStatus::Disconnected, "Agent offline".into());
        }
    }

    pub fn status_snapshot(&self) -> (AgentStatus, String) {
        self.state
            .lock()
            .map(|g| g.clone())
            .unwrap_or((AgentStatus::Disconnected, "Agent offline".into()))
    }

    pub fn is_connected(&self) -> bool {
        self.state
            .lock()
            .is_ok_and(|g| g.0 == AgentStatus::Connected)
    }
}

fn encode_base64(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b0 = chunk[0] as usize;
        let b1 = *chunk.get(1).unwrap_or(&0) as usize;
        let b2 = *chunk.get(2).unwrap_or(&0) as usize;
        out.push(TABLE[b0 >> 2] as char);
        out.push(TABLE[((b0 & 0x03) << 4) | (b1 >> 4)] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((b1 & 0x0F) << 2) | (b2 >> 6)] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[b2 & 0x3F] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn find_sand3d_worker() -> Option<(PathBuf, PathBuf)> {
    let py = [
        std::env::var("NOXES_SAND3D_PYTHON").ok().map(PathBuf::from),
        Some(PathBuf::from(r"D:\NoxesTools\sand3d-venv\Scripts\python.exe")),
    ]
    .into_iter()
    .flatten()
    .find(|p| p.is_file())?;

    let worker = [
        std::env::var("NOXES_SAND3D_WORKER").ok().map(PathBuf::from),
        std::env::current_exe()
            .ok()
            .and_then(|e| e.parent().map(|d| d.join("noxes_sand3d_worker.py"))),
        Some(PathBuf::from(
            r"c:\Users\2026\Desktop\Noxes\Noxes-app\apps\cloud-worker\blender\noxes_sand3d_worker.py",
        )),
    ]
    .into_iter()
    .flatten()
    .find(|p| p.is_file())?;

    Some((py, worker))
}

pub fn sha256_hex(bytes: &[u8]) -> String {
    let mut hasher = Sha256::new();
    hasher.update(bytes);
    format!("{:x}", hasher.finalize())
}

pub fn orchestrator_ws_url(base_url: &str) -> String {
    let trimmed = base_url.trim().trim_end_matches('/');
    let ws = if let Some(rest) = trimmed.strip_prefix("https://") {
        format!("wss://{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("http://") {
        format!("ws://{rest}")
    } else {
        trimmed.to_string()
    };
    format!("{ws}/ws/agent")
}

/// Dispatch a single orchestrator `agent.request` action strictly scoped inside
/// `server_directory`. Shared between the live WS loop and unit tests.
pub fn dispatch_agent_action(
    action: &str,
    args: &serde_json::Value,
    server_directory: &Path,
    console_log_path: Option<&Path>,
) -> Result<serde_json::Value, (&'static str, String)> {
    match action {
        "scan.resources" => {
            let result = Scanner::new(server_directory.to_path_buf())
                .scan_all()
                .map_err(|e| ("SCAN_FAILED", e))?;
            Ok(serde_json::to_value(result).map_err(|e| ("INTERNAL_ERROR", e.to_string()))?)
        }
        "verify.resource" => {
            let rel = args.get("path").and_then(|v| v.as_str()).unwrap_or(".");
            let target = ensure_scoped(server_directory, rel)
                .map_err(|e| ("PATH_OUTSIDE_ROOT", e))?;
            let report = verify_resource(&target);
            Ok(serde_json::to_value(report).map_err(|e| ("INTERNAL_ERROR", e.to_string()))?)
        }
        "fs.read" => {
            let rel = args.get("path").and_then(|v| v.as_str()).unwrap_or("");
            let full = ensure_scoped(server_directory, rel)
                .map_err(|e| ("PATH_OUTSIDE_ROOT", e))?;
            let content = fs::read_to_string(&full)
                .map_err(|e| ("FILE_NOT_FOUND", e.to_string()))?;
            let sha = sha256_hex(content.as_bytes());
            let size = content.len() as u64;
            let modified_at = fs::metadata(&full)
                .and_then(|m| m.modified())
                .map(|t| {
                    let dt: chrono::DateTime<chrono::Utc> = t.into();
                    dt.to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
                })
                .unwrap_or_else(|_| {
                    chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true)
                });
            Ok(serde_json::json!({
                "path": rel,
                "content": content,
                "sha256": sha,
                "size": size,
                "modifiedAt": modified_at,
            }))
        }
        "fs.list" => {
            let rel = args.get("path").and_then(|v| v.as_str()).unwrap_or(".");
            let full = ensure_scoped(server_directory, rel)
                .map_err(|e| ("PATH_OUTSIDE_ROOT", e))?;
            let max_entries = args
                .get("maxEntries")
                .and_then(|v| v.as_u64())
                .unwrap_or(1000)
                .clamp(1, 2000) as usize;
            let mut entries = Vec::new();
            if let Ok(rd) = fs::read_dir(&full) {
                for entry in rd.flatten().take(max_entries) {
                    let p = entry.path();
                    let is_dir = p.is_dir();
                    let meta = fs::metadata(&p).ok();
                    let name = entry.file_name().to_string_lossy().to_string();
                    let entry_rel = p
                        .strip_prefix(server_directory)
                        .map(|r| r.to_string_lossy().replace('\\', "/"))
                        .unwrap_or_else(|_| name.clone());
                    let mut item = serde_json::json!({
                        "name": name,
                        "path": entry_rel,
                        "type": if is_dir { "directory" } else { "file" },
                    });
                    if !is_dir {
                        if let Some(m) = &meta {
                            item["size"] = serde_json::json!(m.len());
                        }
                    }
                    entries.push(item);
                }
            }
            Ok(serde_json::json!({ "path": rel, "entries": entries }))
        }
        "git.checkpoint" => {
            let change_id = args
                .get("changeId")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            if change_id.is_empty() {
                return Err(("INVALID_REQUEST", "Missing changeId".into()));
            }
            let message = args.get("message").and_then(|v| v.as_str());
            let commit = create_checkpoint(server_directory, change_id, message)
                .map_err(|e| ("GIT_CHECKPOINT_FAILED", e))?;
            Ok(serde_json::json!({
                "changeId": change_id,
                "sha": commit.sha,
                "branch": commit.branch,
            }))
        }
        "git.rollback" => {
            let sha = args.get("sha").and_then(|v| v.as_str()).unwrap_or("");
            let files: Vec<String> = args
                .get("files")
                .and_then(|v| v.as_array())
                .map(|arr| {
                    arr.iter()
                        .filter_map(|item| {
                            item.as_str()
                                .or_else(|| item.get("path").and_then(|p| p.as_str()))
                                .map(|s| s.to_string())
                        })
                        .collect()
                })
                .unwrap_or_default();
            let restored = rollback_files_to_sha(server_directory, sha, &files)
                .map_err(|e| ("GIT_ROLLBACK_FAILED", e))?;
            Ok(serde_json::json!({
                "sha": sha,
                "rolledBackFiles": restored,
                "success": true,
            }))
        }
        "3d.sand3d" => {
            let Some((py, worker)) = find_sand3d_worker() else {
                return Err(("NOT_CONFIGURED", "sand3d runtime not installed locally".into()));
            };
            let asset_name = args
                .get("assetName")
                .and_then(|v| v.as_str())
                .unwrap_or("noxes_sand3d_asset");
            let safe_name: String = asset_name
                .chars()
                .map(|c| if c.is_ascii_alphanumeric() || c == '_' || c == '-' { c } else { '_' })
                .collect();
            let out_dir = PathBuf::from(r"D:\NoxesTools\demo-sand3d").join(&safe_name);
            let _ = fs::create_dir_all(&out_dir);
            let job_path = out_dir.join("sand3d_job.json");
            let mut job = args.clone();
            job["outputDir"] = serde_json::json!(out_dir.display().to_string());
            fs::write(&job_path, serde_json::to_string_pretty(&job).unwrap_or_default())
                .map_err(|e| ("SAND3D_WRITE_FAILED", e.to_string()))?;
            let out = std::process::Command::new(&py)
                .arg(&worker)
                .arg(&job_path)
                .output()
                .map_err(|e| ("SAND3D_EXEC_FAILED", e.to_string()))?;
            if !out.status.success() {
                return Err((
                    "SAND3D_FAILED",
                    String::from_utf8_lossy(&out.stderr).trim().to_string(),
                ));
            }
            let report_raw = fs::read_to_string(out_dir.join("sand3d_report.json"))
                .map_err(|e| ("SAND3D_REPORT_MISSING", e.to_string()))?;
            let mut report: serde_json::Value = serde_json::from_str(&report_raw)
                .map_err(|e| ("SAND3D_REPORT_INVALID", e.to_string()))?;
            report["skipped"] = serde_json::json!(false);
            if let Some(glb_p) = report.get("glbPath").and_then(|v| v.as_str()) {
                if let Ok(bytes) = fs::read(glb_p) {
                    report["glbBase64"] = serde_json::json!(encode_base64(&bytes));
                }
            }
            if let Some(icon_p) = report.get("iconPath").and_then(|v| v.as_str()) {
                if let Ok(bytes) = fs::read(icon_p) {
                    report["iconBase64"] = serde_json::json!(encode_base64(&bytes));
                }
            }
            Ok(report)
        }
        "fs.applyPatch" => {
            let change_id = args
                .get("changeId")
                .and_then(|v| v.as_str())
                .unwrap_or("");
            let files = args
                .get("files")
                .and_then(|v| v.as_array())
                .ok_or(("INVALID_REQUEST", "Missing files array".into()))?;
            if files.is_empty() {
                return Err(("INVALID_REQUEST", "Empty files array".into()));
            }

            // All-or-nothing pre-validation before touching disk.
            let mut planned: Vec<(String, PathBuf, String)> = Vec::new();
            for f in files {
                let rel = f.get("path").and_then(|v| v.as_str()).unwrap_or("");
                let content = f
                    .get("newContent")
                    .and_then(|v| v.as_str())
                    .ok_or(("INVALID_REQUEST", format!("Missing newContent for {rel}")))?;
                let full = ensure_scoped_allow_missing(server_directory, rel)
                    .map_err(|e| ("PATH_OUTSIDE_ROOT", e))?;
                if let Some(expected) = f.get("expectedSha256").and_then(|v| v.as_str()) {
                    if let Ok(existing) = fs::read_to_string(&full) {
                        let actual = sha256_hex(existing.as_bytes());
                        if !actual.eq_ignore_ascii_case(expected) {
                            return Err((
                                "FILE_CHANGED_SINCE_STAGED",
                                format!("{rel}: expected sha256 {expected}, got {actual}"),
                            ));
                        }
                    }
                }
                planned.push((rel.to_string(), full, content.to_string()));
            }

            let mut applied = Vec::new();
            let mut all_ok = true;
            for (rel, full, content) in planned {
                if let Some(parent) = full.parent() {
                    let _ = fs::create_dir_all(parent);
                }
                match fs::write(&full, content) {
                    Ok(()) => applied.push(serde_json::json!({ "path": rel, "success": true })),
                    Err(e) => {
                        all_ok = false;
                        applied.push(serde_json::json!({
                            "path": rel,
                            "success": false,
                            "error": e.to_string(),
                        }));
                    }
                }
            }
            Ok(serde_json::json!({
                "changeId": change_id,
                "appliedFiles": applied,
                "allSucceeded": all_ok,
            }))
        }
        "fivem.tailConsole" => {
            let max_lines = args
                .get("maxLines")
                .and_then(|v| v.as_u64())
                .unwrap_or(100) as usize;
            let Some(log_path) = console_log_path else {
                return Err((
                    "NOT_CONFIGURED",
                    "Console log path is not configured on this agent".into(),
                ));
            };
            let entries = tail_console_log(log_path, max_lines)
                .map_err(|e| ("LOG_READ_FAILED", e))?;
            let now = chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true);
            let lines: Vec<serde_json::Value> = entries
                .into_iter()
                .map(|e| {
                    serde_json::json!({
                        "timestamp": now,
                        "level": e.level,
                        "message": e.message,
                        "resource": e.resource,
                    })
                })
                .collect();
            Ok(serde_json::json!({ "lines": lines }))
        }
        other => Err(("NOT_IMPLEMENTED", format!("Action '{other}' not implemented"))),
    }
}

/// Connect to the orchestrator WebSocket gateway, complete `agent.hello`, emit
/// heartbeats every 30s, dispatch scoped requests on blocking worker threads, and
/// automatically reconnect until `disconnect()` or an auth rejection occurs.
pub async fn connect_ws_agent(
    cfg: AgentConnectionConfig,
    on_status: impl Fn(AgentStatus, String) + Send + Sync + 'static,
) -> Result<WsAgentHandle, String> {
    let ws_url = orchestrator_ws_url(&cfg.orchestrator_url);
    let state = Arc::new(Mutex::new((AgentStatus::Connecting, "Connecting…".to_string())));
    let cb = Arc::new(on_status);
    let set_status = {
        let state = Arc::clone(&state);
        let cb = Arc::clone(&cb);
        move |st: AgentStatus, msg: String| {
            if let Ok(mut guard) = state.lock() {
                *guard = (st.clone(), msg.clone());
            }
            cb(st, msg);
        }
    };

    set_status(AgentStatus::Connecting, "Connecting…".into());

    let (ws_stream, _) = connect_async(&ws_url)
        .await
        .map_err(|e| format!("Failed to connect to {ws_url}: {e}"))?;

    let stop_flag = Arc::new(AtomicBool::new(false));
    let handle = WsAgentHandle {
        stop_flag: Arc::clone(&stop_flag),
        state: Arc::clone(&state),
    };

    let mut initial_stream = Some(ws_stream);
    tokio::spawn(async move {
        let mut backoff_secs = 2u64;
        while !stop_flag.load(Ordering::SeqCst) {
            let stream = match initial_stream.take() {
                Some(s) => s,
                None => {
                    set_status(AgentStatus::Connecting, "Reconnecting…".into());
                    match connect_async(&ws_url).await {
                        Ok((s, _)) => s,
                        Err(err) => {
                            set_status(AgentStatus::Error, format!("Reconnect failed: {err}"));
                            tokio::time::sleep(Duration::from_secs(backoff_secs)).await;
                            backoff_secs = (backoff_secs * 2).min(30);
                            continue;
                        }
                    }
                }
            };

            let (mut write, mut read) = stream.split();
            let (tx, mut rx) = mpsc::unbounded_channel::<Message>();
            let stop_writer = Arc::clone(&stop_flag);
            let conn_closed = Arc::new(AtomicBool::new(false));
            let conn_closed_w = Arc::clone(&conn_closed);

            tokio::spawn(async move {
                while let Some(msg) = rx.recv().await {
                    if stop_writer.load(Ordering::SeqCst) || conn_closed_w.load(Ordering::SeqCst) {
                        break;
                    }
                    if write.send(msg).await.is_err() {
                        break;
                    }
                }
            });

            let mut caps = vec![
                "fs.read",
                "fs.list",
                "fs.applyPatch",
                "git.checkpoint",
                "git.rollback",
                "scan.resources",
                "verify.resource",
                "fivem.tailConsole",
            ];
            if find_sand3d_worker().is_some() {
                caps.push("3d.sand3d");
            }
            let mut hello_payload = serde_json::json!({
                "agentDeviceId": cfg.agent_device_id,
                "serverId": cfg.server_id,
                "agentVersion": env!("CARGO_PKG_VERSION"),
                "platform": if cfg!(target_os = "windows") { "windows" } else { "linux" },
                "capabilities": caps,
            });
            if let Some(tok) = &cfg.session_token {
                hello_payload["sessionToken"] = serde_json::json!(tok);
            }
            let hello = serde_json::json!({
                "protocolVersion": PROTOCOL_VERSION_V1,
                "messageId": Uuid::new_v4().to_string(),
                "type": "agent.hello",
                "sentAt": chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
                "payload": hello_payload,
            });
            if tx.send(Message::Text(hello.to_string())).is_err() {
                conn_closed.store(true, Ordering::SeqCst);
                tokio::time::sleep(Duration::from_secs(backoff_secs)).await;
                continue;
            }

            let started = Instant::now();
            let stop_hb = Arc::clone(&stop_flag);
            let conn_closed_hb = Arc::clone(&conn_closed);
            let tx_hb = tx.clone();
            let srv_id_hb = cfg.server_id.clone();
            let dev_id_hb = cfg.agent_device_id.clone();
            tokio::spawn(async move {
                let mut ticker = tokio::time::interval(Duration::from_secs(30));
                loop {
                    ticker.tick().await;
                    if stop_hb.load(Ordering::SeqCst) || conn_closed_hb.load(Ordering::SeqCst) {
                        break;
                    }
                    let env = serde_json::json!({
                        "protocolVersion": PROTOCOL_VERSION_V1,
                        "messageId": Uuid::new_v4().to_string(),
                        "type": "agent.heartbeat",
                        "sentAt": chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
                        "serverId": srv_id_hb,
                        "agentDeviceId": dev_id_hb,
                        "payload": { "uptimeSeconds": started.elapsed().as_secs() },
                    });
                    if tx_hb.send(Message::Text(env.to_string())).is_err() {
                        break;
                    }
                }
            });

            let mut rejected = false;
            while let Some(msg) = read.next().await {
                if stop_flag.load(Ordering::SeqCst) {
                    break;
                }
                let Ok(Message::Text(text)) = msg else { continue };
                let Ok(raw) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
                match raw.get("type").and_then(|v| v.as_str()).unwrap_or("") {
                    "agent.authenticated" => {
                        backoff_secs = 2;
                        set_status(AgentStatus::Connected, "Agent online".into());
                    }
                    "agent.rejected" => {
                        let msg = raw
                            .get("payload")
                            .and_then(|p| p.get("message"))
                            .and_then(|m| m.as_str())
                            .unwrap_or("Rejected by orchestrator")
                            .to_string();
                        set_status(AgentStatus::Error, msg);
                        rejected = true;
                        break;
                    }
                    "agent.request" => {
                        let req_id = raw.get("requestId").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let payload = raw.get("payload").cloned().unwrap_or(serde_json::json!({}));
                        let action = payload.get("action").and_then(|v| v.as_str()).unwrap_or("").to_string();
                        let args = payload.get("args").cloned().unwrap_or(serde_json::json!({}));
                        let srv_dir = cfg.server_directory.clone();
                        let log_path = cfg.console_log_path.clone();
                        let tx_resp = tx.clone();
                        let srv_id = cfg.server_id.clone();
                        let dev_id = cfg.agent_device_id.clone();
                        tokio::spawn(async move {
                            let res = tokio::task::spawn_blocking(move || {
                                dispatch_agent_action(&action, &args, &srv_dir, log_path.as_deref())
                                    .map(|r| (action.clone(), Ok(r)))
                                    .unwrap_or_else(|e| (action, Err(e)))
                            })
                            .await;
                            let reply_payload = match res {
                                Ok((act, Ok(result))) => serde_json::json!({
                                    "ok": true, "action": act, "result": result
                                }),
                                Ok((act, Err((code, message)))) => serde_json::json!({
                                    "ok": false,
                                    "action": act,
                                    "error": { "code": code, "message": message, "retryable": false }
                                }),
                                Err(join_err) => serde_json::json!({
                                    "ok": false,
                                    "action": "unknown",
                                    "error": { "code": "INTERNAL_ERROR", "message": join_err.to_string(), "retryable": false }
                                }),
                            };
                            let env = serde_json::json!({
                                "protocolVersion": PROTOCOL_VERSION_V1,
                                "messageId": Uuid::new_v4().to_string(),
                                "type": "agent.response",
                                "sentAt": chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
                                "requestId": req_id,
                                "serverId": srv_id,
                                "agentDeviceId": dev_id,
                                "payload": reply_payload,
                            });
                            let _ = tx_resp.send(Message::Text(env.to_string()));
                        });
                    }
                    _ => {}
                }
            }

            conn_closed.store(true, Ordering::SeqCst);
            if stop_flag.load(Ordering::SeqCst) || rejected {
                if !rejected {
                    set_status(AgentStatus::Disconnected, "Agent offline".into());
                }
                break;
            }
            set_status(AgentStatus::Connecting, "Reconnecting…".into());
            tokio::time::sleep(Duration::from_secs(backoff_secs)).await;
            backoff_secs = (backoff_secs * 2).min(30);
        }
    });

    Ok(handle)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_http_urls_to_ws_agent_endpoint() {
        assert_eq!(orchestrator_ws_url("https://api.noxes.dev/"), "wss://api.noxes.dev/ws/agent");
        assert_eq!(orchestrator_ws_url("http://127.0.0.1:3001"), "ws://127.0.0.1:3001/ws/agent");
    }

    #[test]
    fn dispatches_scoped_read_apply_and_blocks_traversal() {
        let root = std::env::temp_dir().join(format!("noxes-ws-test-{}", Uuid::new_v4()));
        fs::create_dir_all(root.join("resources/demo")).unwrap();
        let bad = dispatch_agent_action("fs.read", &serde_json::json!({ "path": "../secret" }), &root, None);
        assert!(bad.is_err());

        let applied = dispatch_agent_action(
            "fs.applyPatch",
            &serde_json::json!({
                "changeId": "chg_1",
                "files": [{ "path": "resources/demo/fxmanifest.lua", "newContent": "fx_version 'cerulean'\ngame 'gta5'\n" }],
            }),
            &root,
            None,
        )
        .expect("applyPatch should succeed");
        assert_eq!(applied["allSucceeded"], true);

        let read = dispatch_agent_action(
            "fs.read",
            &serde_json::json!({ "path": "resources/demo/fxmanifest.lua" }),
            &root,
            None,
        )
        .expect("fs.read should succeed");
        assert!(read["content"].as_str().unwrap().contains("cerulean"));
        assert!(read["sha256"].as_str().unwrap().len() == 64);

        let _ = fs::remove_dir_all(&root);
    }
}
