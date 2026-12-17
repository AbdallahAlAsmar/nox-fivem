use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};

pub const DEFAULT_ORCHESTRATOR_URL: &str = "https://api.noxes.dev";
pub const DEFAULT_WEB_URL: &str = "https://www.noxes.dev";
pub const PROTOCOL_VERSION_V1: &str = "2026-08-12.v1";
pub const STUDIO_PROTOCOL_VERSION_V2: &str = "2026-12.v2";

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum ComputePreference {
    /// Default for paying customers: zero heavy local installs; run builds,
    /// FXServer sandbox, Blender/Sollumz, and AI 3D jobs in Noxes Cloud.
    Cloud,
    /// Power-user opt-in: prefer local Blender/CodeWalker/FXServer if installed.
    Hybrid,
}

impl Default for ComputePreference {
    fn default() -> Self {
        Self::Cloud
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct NoxesConfig {
    #[serde(default = "default_orchestrator_url")]
    pub orchestrator_url: String,
    #[serde(default = "default_web_url")]
    pub web_url: String,
    /// Clerk user JWT used for HTTP API calls (servers, threads, chat, changes).
    #[serde(default)]
    pub auth_token: Option<String>,
    #[serde(default)]
    pub auth_email: Option<String>,
    /// Cloud server ID backing the desktop Chat workbench.
    #[serde(default)]
    pub cloud_server_id: Option<String>,
    #[serde(default)]
    pub active_thread_id: Option<String>,
    #[serde(default)]
    pub server_directory: String,
    #[serde(default)]
    pub server_id: Option<String>,
    #[serde(default)]
    pub agent_device_id: String,
    #[serde(default)]
    pub session_token: Option<String>,
    #[serde(default)]
    pub session_token_server_id: Option<String>,
    #[serde(default)]
    pub compute_preference: ComputePreference,
    /// Optional power-user path to a locally installed CodeWalker.exe.
    /// Never bundled or redistributed by Noxes.
    #[serde(default)]
    pub local_codewalker_path: Option<String>,
    /// Optional power-user path to a locally installed Blender executable.
    #[serde(default)]
    pub local_blender_path: Option<String>,
    /// Hard safety policy: never inspect or decrypt FiveM Escrow (.fxap) assets.
    #[serde(default = "default_true")]
    pub block_escrow_inspection: bool,
    /// Preferred Cloud AI model id (defaults to orchestrator `auto/best-coding`).
    #[serde(default)]
    pub chat_model: Option<String>,
}

fn default_orchestrator_url() -> String {
    DEFAULT_ORCHESTRATOR_URL.to_string()
}

fn default_web_url() -> String {
    DEFAULT_WEB_URL.to_string()
}

fn default_true() -> bool {
    true
}

impl Default for NoxesConfig {
    fn default() -> Self {
        Self {
            orchestrator_url: default_orchestrator_url(),
            web_url: default_web_url(),
            auth_token: None,
            auth_email: None,
            cloud_server_id: None,
            active_thread_id: None,
            server_directory: String::new(),
            server_id: None,
            agent_device_id: String::new(),
            session_token: None,
            session_token_server_id: None,
            compute_preference: ComputePreference::Cloud,
            local_codewalker_path: None,
            local_blender_path: None,
            block_escrow_inspection: true,
            chat_model: None,
        }
    }
}

pub fn default_config_path() -> PathBuf {
    if let Some(app_data) = std::env::var_os("APPDATA") {
        return PathBuf::from(app_data).join("noxes").join("config.json");
    }
    if let Some(home) = std::env::var_os("HOME") {
        return PathBuf::from(home)
            .join(".config")
            .join("noxes")
            .join("config.json");
    }
    PathBuf::from("noxes-config.json")
}

pub fn load_config(path: &Path) -> NoxesConfig {
    let mut cfg = std::fs::read_to_string(path)
        .ok()
        .and_then(|raw| serde_json::from_str::<NoxesConfig>(&raw).ok())
        .unwrap_or_default();

    if let Ok(url) = std::env::var("NOXES_ORCHESTRATOR_URL") {
        let trimmed = url.trim();
        if !trimmed.is_empty() {
            cfg.orchestrator_url = trimmed.to_string();
        }
    }
    if let Ok(url) = std::env::var("NOXES_WEB_URL") {
        let trimmed = url.trim();
        if !trimmed.is_empty() {
            cfg.web_url = trimmed.to_string();
        }
    }
    cfg
}

/// Atomic write via same-directory temp file + rename so a crash mid-write
/// cannot truncate saved session tokens.
pub fn save_config(path: &Path, cfg: &NoxesConfig) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed to create config dir {}: {e}", parent.display()))?;
    }
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Failed to serialize config: {e}"))?;

    static TMP_SEQ: AtomicU64 = AtomicU64::new(0);
    let tmp = path.with_extension(format!(
        "json.tmp.{}.{}",
        std::process::id(),
        TMP_SEQ.fetch_add(1, Ordering::SeqCst)
    ));
    std::fs::write(&tmp, json).map_err(|e| format!("Failed to write {}: {e}", tmp.display()))?;
    if let Err(err) = std::fs::rename(&tmp, path) {
        let _ = std::fs::remove_file(&tmp);
        return Err(format!(
            "Failed to promote {} over {}: {err}",
            tmp.display(),
            path.display()
        ));
    }
    Ok(())
}

impl NoxesConfig {
    /// Returns the persisted session token only if it was minted for `server_id`.
    pub fn token_for_server(&self, server_id: &str) -> Option<&str> {
        if self.session_token_server_id.as_deref() == Some(server_id) {
            self.session_token.as_deref()
        } else {
            None
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_to_cloud_compute_and_blocks_escrow() {
        let cfg = NoxesConfig::default();
        assert_eq!(cfg.compute_preference, ComputePreference::Cloud);
        assert!(cfg.block_escrow_inspection);
    }

    #[test]
    fn token_is_strictly_bound_to_server_id() {
        let cfg = NoxesConfig {
            session_token: Some("tok-123".into()),
            session_token_server_id: Some("srv-a".into()),
            ..Default::default()
        };
        assert_eq!(cfg.token_for_server("srv-a"), Some("tok-123"));
        assert_eq!(cfg.token_for_server("srv-b"), None);
    }

    #[test]
    fn config_roundtrips_atomically() {
        let dir = std::env::temp_dir().join(format!("noxes-cfg-test-{}", uuid::Uuid::new_v4()));
        let path = dir.join("config.json");
        let cfg = NoxesConfig {
            server_directory: "C:/fx/server-data".into(),
            compute_preference: ComputePreference::Cloud,
            ..Default::default()
        };
        save_config(&path, &cfg).expect("save should succeed");
        let loaded = load_config(&path);
        assert_eq!(loaded.server_directory, "C:/fx/server-data");
        assert!(loaded.block_escrow_inspection);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
