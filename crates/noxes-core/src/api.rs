//! Async HTTP client for the NOXES Cloud Orchestrator (`https://api.noxes.dev`).
//!
//! Uses the user's Clerk JWT (`Authorization: Bearer <auth_token>`) separately
//! from the WS agent device pairing token (`session_token`).

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Debug, Clone)]
pub struct ApiError {
    pub status: Option<u16>,
    pub message: String,
}

impl std::fmt::Display for ApiError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{}", self.message)
    }
}

impl std::error::Error for ApiError {}

impl ApiError {
    pub fn is_unauthorized(&self) -> bool {
        self.status == Some(401)
    }

    pub fn is_payment_required(&self) -> bool {
        self.status == Some(402)
    }
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteServer {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub framework: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub resource_count: u64,
    #[serde(default)]
    pub has_agent: bool,
    #[serde(default)]
    pub player_count: u64,
    #[serde(default)]
    pub max_players: u64,
    #[serde(default)]
    pub fps: u64,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreatedServerConnect {
    pub server_id: String,
    pub agent_device_id: String,
    #[serde(default)]
    pub ws_url: String,
    pub session_token: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreatedServer {
    pub server: CreatedServerMeta,
    pub connect: CreatedServerConnect,
}

#[derive(Debug, Clone, Deserialize)]
pub struct CreatedServerMeta {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub status: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionTokenResponse {
    pub server_id: String,
    pub agent_device_id: String,
    pub session_token: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatThread {
    pub id: String,
    #[serde(default)]
    pub server_id: String,
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub status: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessageDto {
    #[serde(default)]
    pub id: String,
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatResponse {
    pub thread_id: String,
    pub response: String,
    #[serde(default)]
    pub tools_used: Vec<String>,
}

#[derive(Debug, Clone)]
pub enum ChatStreamEvent {
    Resolved {
        server_id: String,
        thread_id: String,
    },
    Status(String),
    Thinking(String),
    ToolPreparing(String),
    ToolStart {
        name: String,
        detail: String,
    },
    ToolResult {
        name: String,
        ok: bool,
        summary: String,
    },
    Text(String),
    Done {
        thread_id: String,
        response: String,
        tools_used: Vec<String>,
    },
    Error {
        status: Option<u16>,
        message: String,
    },
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteChange {
    pub id: String,
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub created_at: Option<String>,
    #[serde(default)]
    pub git_checkpoint_sha: Option<String>,
    #[serde(default)]
    pub files_touched: Vec<String>,
    #[serde(default)]
    pub diff: Option<String>,
    #[serde(default)]
    pub apply_result: Option<serde_json::Value>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MeResponse {
    pub user_id: String,
    #[serde(default)]
    pub org_id: String,
    #[serde(default)]
    pub email: Option<String>,
    #[serde(default)]
    pub role: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelOption {
    pub id: String,
    pub label: String,
    #[serde(default)]
    pub tier: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ModelsResponse {
    pub default_model: String,
    #[serde(default)]
    pub models: Vec<ModelOption>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChangeActionResponse {
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub change_id: String,
    #[serde(default)]
    pub message: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanServerResponse {
    #[serde(default)]
    pub ok: bool,
    #[serde(default)]
    pub framework: String,
    #[serde(default)]
    pub resource_count: usize,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StudioGenerateResponse {
    #[serde(default)]
    pub ok: bool,
    pub asset_name: String,
    #[serde(default)]
    pub backend: String,
    #[serde(default)]
    pub note: String,
    #[serde(default)]
    pub glb_base64: Option<String>,
    #[serde(default)]
    pub icon_base64: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RemotePlayer {
    #[serde(default)]
    pub id: String,
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub player_id: String,
    #[serde(default)]
    pub is_banned: bool,
    #[serde(default)]
    pub ban_reason: Option<String>,
}

#[derive(Serialize)]
struct CreateServerBody<'a> {
    name: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    directory: Option<&'a str>,
}

#[derive(Serialize)]
struct CreateThreadBody<'a> {
    #[serde(skip_serializing_if = "Option::is_none")]
    title: Option<&'a str>,
}

#[derive(Serialize)]
struct ChatBody<'a> {
    message: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    model: Option<&'a str>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct StudioGenerateBody<'a> {
    asset_name: &'a str,
    prompt: &'a str,
    #[serde(skip_serializing_if = "Option::is_none")]
    preset: Option<&'a str>,
}

fn normalize_api_base(base_url: &str) -> Result<String, ApiError> {
    let base = base_url.trim().trim_end_matches('/');
    let is_https = base.starts_with("https://");
    let is_loopback = base.starts_with("http://127.0.0.1") || base.starts_with("http://localhost");
    if !is_https && !is_loopback {
        return Err(ApiError {
            status: None,
            message: "Orchestrator URL must use https:// (plain http:// allowed only on loopback)."
                .into(),
        });
    }
    Ok(base.to_string())
}

fn http_client(timeout_secs: u64) -> Result<reqwest::Client, ApiError> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| ApiError {
            status: None,
            message: format!("HTTP client error: {e}"),
        })
}

async fn check_response<T: for<'de> Deserialize<'de>>(res: reqwest::Response) -> Result<T, ApiError> {
    let status = res.status();
    if !status.is_success() {
        let code = status.as_u16();
        let body = res.text().await.unwrap_or_default();
        let detail = serde_json::from_str::<serde_json::Value>(&body)
            .ok()
            .and_then(|v| {
                v.get("error")
                    .or_else(|| v.get("message"))
                    .and_then(|x| x.as_str())
                    .map(|s| s.to_string())
            })
            .unwrap_or_else(|| {
                if body.trim().is_empty() {
                    status.canonical_reason().unwrap_or("Request failed").to_string()
                } else {
                    body.chars().take(240).collect()
                }
            });
        let message = match code {
            401 => "Your session expired or was rejected (401). Sign in again under Account.".into(),
            402 => format!("Monthly usage limit reached (402): {detail}"),
            _ => format!("Cloud API error ({code}): {detail}"),
        };
        return Err(ApiError {
            status: Some(code),
            message,
        });
    }
    res.json::<T>().await.map_err(|e| ApiError {
        status: None,
        message: format!("Invalid JSON response from Cloud API: {e}"),
    })
}

#[derive(Debug, Clone, Deserialize)]
struct DesktopTokenResponse {
    token: String,
    #[serde(default)]
    email: Option<String>,
}

/// Exchange a short-lived Clerk JWT (60s TTL) for a persistent `nox_live_...` desktop token.
pub async fn exchange_desktop_token(base_url: &str, clerk_jwt: &str) -> Result<(String, Option<String>), ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(15)?
        .post(format!("{base}/api/desktop-token"))
        .bearer_auth(clerk_jwt.trim())
        .send()
        .await
        .map_err(net_err)?;
    let parsed: DesktopTokenResponse = check_response(res).await?;
    Ok((parsed.token, parsed.email))
}

pub async fn get_me(base_url: &str, token: &str) -> Result<MeResponse, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(15)?
        .get(format!("{base}/api/me"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn list_models(base_url: &str, token: &str) -> Result<ModelsResponse, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(15)?
        .get(format!("{base}/api/models"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn list_servers(base_url: &str, token: &str) -> Result<Vec<RemoteServer>, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(20)?
        .get(format!("{base}/api/servers"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn create_server(
    base_url: &str,
    token: &str,
    name: &str,
    directory: Option<&str>,
) -> Result<CreatedServer, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(20)?
        .post(format!("{base}/api/servers"))
        .bearer_auth(token.trim())
        .json(&CreateServerBody { name, directory })
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn mint_session_token(
    base_url: &str,
    token: &str,
    server_id: &str,
) -> Result<SessionTokenResponse, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(20)?
        .post(format!("{base}/api/servers/{server_id}/session-token"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn list_threads(
    base_url: &str,
    token: &str,
    server_id: &str,
) -> Result<Vec<ChatThread>, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(20)?
        .get(format!("{base}/api/servers/{server_id}/threads"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn create_thread(
    base_url: &str,
    token: &str,
    server_id: &str,
    title: Option<&str>,
) -> Result<ChatThread, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(20)?
        .post(format!("{base}/api/servers/{server_id}/threads"))
        .bearer_auth(token.trim())
        .json(&CreateThreadBody { title })
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn get_thread_messages(
    base_url: &str,
    token: &str,
    thread_id: &str,
) -> Result<Vec<ChatMessageDto>, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(20)?
        .get(format!("{base}/api/threads/{thread_id}/messages"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn send_chat_message(
    base_url: &str,
    token: &str,
    thread_id: &str,
    message: &str,
    model: Option<&str>,
) -> Result<ChatResponse, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(300)?
        .post(format!("{base}/api/threads/{thread_id}/chat"))
        .bearer_auth(token.trim())
        .json(&ChatBody { message, model })
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn stream_chat_message(
    base_url: &str,
    token: &str,
    thread_id: &str,
    message: &str,
    model: Option<&str>,
    tx: &tokio::sync::mpsc::UnboundedSender<ChatStreamEvent>,
) -> Result<(), ApiError> {
    let base = normalize_api_base(base_url)?;
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(20))
        .read_timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| ApiError {
            status: None,
            message: format!("HTTP client error: {e}"),
        })?;

    let res = client
        .post(format!("{base}/api/threads/{thread_id}/chat/stream"))
        .bearer_auth(token.trim())
        .json(&ChatBody { message, model })
        .send()
        .await
        .map_err(net_err)?;

    let status = res.status();
    if !status.is_success() {
        let code = status.as_u16();
        let body = res.text().await.unwrap_or_default();
        let detail = serde_json::from_str::<serde_json::Value>(&body)
            .ok()
            .and_then(|v| {
                v.get("error")
                    .or_else(|| v.get("message"))
                    .and_then(|x| x.as_str())
                    .map(|s| s.to_string())
            })
            .unwrap_or_else(|| {
                if body.trim().is_empty() {
                    status.canonical_reason().unwrap_or("Request failed").to_string()
                } else {
                    body.chars().take(240).collect()
                }
            });
        let message = match code {
            401 => "Your session expired or was rejected (401). Sign in again under Account.".into(),
            402 => format!("Monthly usage limit reached (402): {detail}"),
            _ => format!("Cloud API error ({code}): {detail}"),
        };
        return Err(ApiError {
            status: Some(code),
            message,
        });
    }

    let mut stream = res.bytes_stream();
    let mut buf = String::new();
    let mut got_done = false;
    let mut acc_text = String::new();
    let mut acc_tools: Vec<String> = Vec::new();

    while let Some(chunk_res) = stream.next().await {
        let chunk = chunk_res.map_err(net_err)?;
        let text = String::from_utf8_lossy(&chunk).replace("\r\n", "\n");
        buf.push_str(&text);

        while let Some(pos) = buf.find("\n\n") {
            let block = buf[..pos].to_string();
            buf.drain(..pos + 2);

            let mut ev_name = String::new();
            let mut data_lines = Vec::new();
            for line in block.lines() {
                if line.starts_with(':') || line.trim().is_empty() {
                    continue;
                }
                if let Some(v) = line.strip_prefix("event:") {
                    ev_name = v.trim().to_string();
                } else if let Some(v) = line.strip_prefix("data:") {
                    data_lines.push(v.trim_start());
                }
            }
            if data_lines.is_empty() {
                continue;
            }
            let payload_str = data_lines.join("\n");
            let Ok(v) = serde_json::from_str::<serde_json::Value>(&payload_str) else {
                continue;
            };
            match ev_name.as_str() {
                "status" => {
                    if let Some(m) = v.get("message").and_then(|x| x.as_str()) {
                        let _ = tx.send(ChatStreamEvent::Status(m.to_string()));
                    }
                }
                "thinking" => {
                    if let Some(c) = v.get("content").and_then(|x| x.as_str()) {
                        let _ = tx.send(ChatStreamEvent::Thinking(c.to_string()));
                    }
                }
                "tool_preparing" => {
                    if let Some(n) = v.get("name").and_then(|x| x.as_str()) {
                        let _ = tx.send(ChatStreamEvent::ToolPreparing(n.to_string()));
                    }
                }
                "tool_start" => {
                    if let Some(n) = v.get("name").and_then(|x| x.as_str()) {
                        if !acc_tools.iter().any(|t| t == n) {
                            acc_tools.push(n.to_string());
                        }
                        let detail = v.get("detail").and_then(|x| x.as_str()).unwrap_or("").to_string();
                        let _ = tx.send(ChatStreamEvent::ToolStart {
                            name: n.to_string(),
                            detail,
                        });
                    }
                }
                "tool_result" => {
                    if let Some(n) = v.get("name").and_then(|x| x.as_str()) {
                        let ok = v.get("ok").and_then(|x| x.as_bool()).unwrap_or(true);
                        let summary = v.get("summary").and_then(|x| x.as_str()).unwrap_or("").to_string();
                        let _ = tx.send(ChatStreamEvent::ToolResult {
                            name: n.to_string(),
                            ok,
                            summary,
                        });
                    }
                }
                "text" => {
                    if let Some(c) = v.get("content").and_then(|x| x.as_str()) {
                        acc_text.push_str(c);
                        let _ = tx.send(ChatStreamEvent::Text(c.to_string()));
                    }
                }
                "error" => {
                    let msg = v
                        .get("message")
                        .and_then(|x| x.as_str())
                        .unwrap_or("Cloud error")
                        .to_string();
                    let _ = tx.send(ChatStreamEvent::Error { status: None, message: msg });
                    got_done = true;
                }
                "done" => {
                    got_done = true;
                    let response = v
                        .get("response")
                        .and_then(|x| x.as_str())
                        .map(|s| s.to_string())
                        .unwrap_or_else(|| acc_text.clone());
                    let tools_used = v
                        .get("toolsUsed")
                        .and_then(|x| x.as_array())
                        .map(|arr| {
                            arr.iter()
                                .filter_map(|i| i.as_str().map(|s| s.to_string()))
                                .collect::<Vec<_>>()
                        })
                        .unwrap_or_else(|| acc_tools.clone());
                    let tid = v
                        .get("threadId")
                        .and_then(|x| x.as_str())
                        .unwrap_or(thread_id)
                        .to_string();
                    let _ = tx.send(ChatStreamEvent::Done {
                        thread_id: tid,
                        response,
                        tools_used,
                    });
                }
                _ => {}
            }
        }
    }

    if !got_done {
        let _ = tx.send(ChatStreamEvent::Done {
            thread_id: thread_id.to_string(),
            response: if acc_text.is_empty() {
                "Stream finished without a response.".into()
            } else {
                acc_text
            },
            tools_used: acc_tools,
        });
    }
    Ok(())
}

pub async fn apply_change(
    base_url: &str,
    token: &str,
    change_id: &str,
) -> Result<ChangeActionResponse, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(90)?
        .post(format!("{base}/api/changes/{change_id}/apply"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn cancel_change(
    base_url: &str,
    token: &str,
    change_id: &str,
) -> Result<ChangeActionResponse, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(30)?
        .post(format!("{base}/api/changes/{change_id}/cancel"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn rollback_change(
    base_url: &str,
    token: &str,
    change_id: &str,
) -> Result<ChangeActionResponse, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(90)?
        .post(format!("{base}/api/changes/{change_id}/rollback"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn scan_server(
    base_url: &str,
    token: &str,
    server_id: &str,
) -> Result<ScanServerResponse, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(60)?
        .post(format!("{base}/api/servers/{server_id}/scan"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn generate_studio_3d(
    base_url: &str,
    token: &str,
    asset_name: &str,
    prompt: &str,
    preset: Option<&str>,
) -> Result<StudioGenerateResponse, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(180)?
        .post(format!("{base}/api/studio/generate"))
        .bearer_auth(token.trim())
        .json(&StudioGenerateBody {
            asset_name,
            prompt,
            preset,
        })
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn list_changes(
    base_url: &str,
    token: &str,
    server_id: &str,
) -> Result<Vec<RemoteChange>, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(20)?
        .get(format!("{base}/api/servers/{server_id}/changes"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

pub async fn list_players(
    base_url: &str,
    token: &str,
    server_id: &str,
) -> Result<Vec<RemotePlayer>, ApiError> {
    let base = normalize_api_base(base_url)?;
    let res = http_client(20)?
        .get(format!("{base}/api/servers/{server_id}/players"))
        .bearer_auth(token.trim())
        .send()
        .await
        .map_err(net_err)?;
    check_response(res).await
}

fn net_err(e: reqwest::Error) -> ApiError {
    ApiError {
        status: None,
        message: if e.is_timeout() {
            "Cloud request timed out — the orchestrator may still be running a tool loop.".into()
        } else {
            format!("Network error reaching Noxes Cloud: {e}")
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_plain_http_for_remote_hosts() {
        assert!(normalize_api_base("https://api.noxes.dev/").is_ok());
        assert!(normalize_api_base("http://127.0.0.1:3001").is_ok());
        assert!(normalize_api_base("http://api.noxes.dev").is_err());
    }
}
