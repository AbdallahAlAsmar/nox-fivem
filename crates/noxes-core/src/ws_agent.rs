//! Native Rust WebSocket agent client speaking NOXES protocol `2026-08-12.v1`.
//! Ported from `apps/tauri-agent` into `crates/noxes-core` with hardened path
//! scoping and additive `verify.resource` Studio support.

use crate::config::PROTOCOL_VERSION_V1;
use crate::filesystem::{ensure_scoped, ensure_scoped_allow_missing};
use crate::fivem::tail_console_log;
use crate::git::{create_checkpoint, rollback_to_sha};
use crate::scanner::Scanner;
use crate::verifier::verify_resource;
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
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
}

impl WsAgentHandle {
    pub fn disconnect(&self) {
        self.stop_flag.store(true, Ordering::SeqCst);
    }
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
            let ok = rollback_to_sha(server_directory, sha)
                .map_err(|e| ("GIT_ROLLBACK_FAILED", e))?;
            Ok(serde_json::json!({
                "sha": sha,
                "rolledBackFiles": [],
                "success": ok,
            }))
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
/// heartbeats every 30s, and dispatch scoped requests until `disconnect()`.
pub async fn connect_ws_agent(
    cfg: AgentConnectionConfig,
    on_status: impl Fn(AgentStatus, String) + Send + Sync + 'static,
) -> Result<WsAgentHandle, String> {
    let ws_url = orchestrator_ws_url(&cfg.orchestrator_url);
    on_status(AgentStatus::Connecting, format!("Connecting to {ws_url}..."));

    let (ws_stream, _) = connect_async(&ws_url)
        .await
        .map_err(|e| format!("Failed to connect to {ws_url}: {e}"))?;

    let (mut write, mut read) = ws_stream.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<Message>();
    let stop_flag = Arc::new(AtomicBool::new(false));
    let stop_writer = Arc::clone(&stop_flag);

    tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if stop_writer.load(Ordering::SeqCst) {
                break;
            }
            if write.send(msg).await.is_err() {
                break;
            }
        }
    });

    let mut hello_payload = serde_json::json!({
        "agentDeviceId": cfg.agent_device_id,
        "serverId": cfg.server_id,
        "agentVersion": env!("CARGO_PKG_VERSION"),
        "platform": if cfg!(target_os = "windows") { "windows" } else { "linux" },
        "capabilities": [
            "fs.read", "fs.list", "fs.applyPatch",
            "git.checkpoint", "git.rollback",
            "scan.resources", "verify.resource", "fivem.tailConsole",
        ],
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
    tx.send(Message::Text(hello.to_string()))
        .map_err(|e| e.to_string())?;

    let started = Instant::now();
    let stop_hb = Arc::clone(&stop_flag);
    let tx_hb = tx.clone();
    let srv_id_hb = cfg.server_id.clone();
    let dev_id_hb = cfg.agent_device_id.clone();
    tokio::spawn(async move {
        let mut ticker = tokio::time::interval(Duration::from_secs(30));
        loop {
            ticker.tick().await;
            if stop_hb.load(Ordering::SeqCst) {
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

    let stop_reader = Arc::clone(&stop_flag);
    let cb = Arc::new(on_status);
    let srv_dir = cfg.server_directory.clone();
    let srv_id = cfg.server_id.clone();
    let dev_id = cfg.agent_device_id.clone();
    let log_path = cfg.console_log_path.clone();

    tokio::spawn(async move {
        while let Some(msg) = read.next().await {
            if stop_reader.load(Ordering::SeqCst) {
                break;
            }
            let Ok(Message::Text(text)) = msg else { continue };
            let Ok(raw) = serde_json::from_str::<serde_json::Value>(&text) else { continue };
            match raw.get("type").and_then(|v| v.as_str()).unwrap_or("") {
                "agent.authenticated" => {
                    cb(AgentStatus::Connected, "Authenticated with Noxes Cloud".into());
                }
                "agent.rejected" => {
                    let msg = raw
                        .get("payload")
                        .and_then(|p| p.get("message"))
                        .and_then(|m| m.as_str())
                        .unwrap_or("Rejected by orchestrator")
                        .to_string();
                    cb(AgentStatus::Error, msg);
                    break;
                }
                "agent.request" => {
                    let req_id = raw.get("requestId").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let payload = raw.get("payload").cloned().unwrap_or(serde_json::json!({}));
                    let action = payload.get("action").and_then(|v| v.as_str()).unwrap_or("").to_string();
                    let args = payload.get("args").cloned().unwrap_or(serde_json::json!({}));
                    let reply_payload = match dispatch_agent_action(
                        &action,
                        &args,
                        &srv_dir,
                        log_path.as_deref(),
                    ) {
                        Ok(result) => serde_json::json!({
                            "ok": true, "action": action, "result": result
                        }),
                        Err((code, message)) => serde_json::json!({
                            "ok": false,
                            "action": action,
                            "error": { "code": code, "message": message, "retryable": false }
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
                    if tx.send(Message::Text(env.to_string())).is_err() {
                        break;
                    }
                }
                _ => {}
            }
        }
        cb(AgentStatus::Disconnected, "Disconnected".into());
    });

    Ok(WsAgentHandle { stop_flag })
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
