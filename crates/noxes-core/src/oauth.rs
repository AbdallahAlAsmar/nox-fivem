//! Localhost OAuth loopback server for Clerk browser sign-in.
//!
//! Opens the system default browser (no embedded WebView / Tauri needed) and
//! captures the single callback redirected to:
//!   http://127.0.0.1:18234/callback

use std::process::Command;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

pub const DEFAULT_OAUTH_PORT: u16 = 18234;

pub fn build_sign_in_url(orchestrator_or_web_url: &str, port: u16) -> Result<String, String> {
    let base = orchestrator_or_web_url.trim().trim_end_matches('/');
    let is_https = base.starts_with("https://");
    let is_loopback = base.starts_with("http://127.0.0.1") || base.starts_with("http://localhost");
    if !is_https && !is_loopback {
        return Err("Sign-in URL must use https:// (plain http:// allowed only on loopback)".into());
    }
    let callback = format!("http%3A%2F%2F127.0.0.1%3A{port}%2Fcallback");
    Ok(format!("{base}/sign-in?redirect_url={callback}"))
}

pub fn open_system_browser(url: &str) -> Result<(), String> {
    if !url.starts_with("https://")
        && !url.starts_with("http://127.0.0.1")
        && !url.starts_with("http://localhost")
    {
        return Err("Refusing to open non-HTTPS external URL".into());
    }
    #[cfg(target_os = "windows")]
    let status = Command::new("rundll32")
        .args(["url.dll,FileProtocolHandler", url])
        .spawn()
        .map_err(|e| format!("Failed to open browser: {e}"));
    #[cfg(target_os = "macos")]
    let status = Command::new("open")
        .arg(url)
        .spawn()
        .map_err(|e| format!("Failed to open browser: {e}"));
    #[cfg(all(unix, not(target_os = "macos")))]
    let status = Command::new("xdg-open")
        .arg(url)
        .spawn()
        .map_err(|e| format!("Failed to open browser: {e}"));
    status.map(|_| ())
}

/// Bind `127.0.0.1:<port>` and wait up to `timeout` for a single Clerk OAuth
/// callback request.
pub async fn await_oauth_callback(port: u16, timeout: Duration) -> Result<String, String> {
    let listener = TcpListener::bind(("127.0.0.1", port))
        .await
        .map_err(|e| {
            format!(
                "Could not bind OAuth callback on 127.0.0.1:{port} — is another NOXES instance running? ({e})"
            )
        })?;

    let (mut socket, _) = tokio::time::timeout(timeout, listener.accept())
        .await
        .map_err(|_| "Timed out waiting for browser sign-in callback".to_string())?
        .map_err(|e| format!("OAuth accept failed: {e}"))?;

    let mut buf = vec![0u8; 8192];
    let n = socket
        .read(&mut buf)
        .await
        .map_err(|e| format!("OAuth read failed: {e}"))?;
    let req = String::from_utf8_lossy(&buf[..n]);
    let path_and_query = req
        .lines()
        .next()
        .and_then(|line| line.split_whitespace().nth(1))
        .unwrap_or("/")
        .to_string();

    let body = r#"<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>NOXES</title>
<style>
  body{font-family:system-ui,sans-serif;background:#111315;color:#f4f1e9;display:flex;
  align-items:center;justify-content:center;min-height:100vh;margin:0}
  .box{text-align:center;max-width:360px;padding:2rem;border:1px solid #414548;background:#181a1d}
  h1{font-size:14px;letter-spacing:.2em;text-transform:uppercase;margin:0 0 .75rem;color:#e83708}
  p{color:#b6b0a4;font-size:13px;line-height:1.5;margin:0}
</style></head>
<body><div class="box">
  <h1>Signed in</h1>
  <p>You can close this tab and return to NOXES for FiveM.</p>
</div></body></html>"#;

    let response = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
        body.len(),
        body
    );
    let _ = socket.write_all(response.as_bytes()).await;
    let _ = socket.shutdown().await;

    Ok(format!("http://127.0.0.1:{port}{path_and_query}"))
}

/// Extract a query parameter (e.g. `token` or `__clerk_status`) from callback URL.
pub fn extract_query_param(url: &str, key: &str) -> Option<String> {
    let query = url.split_once('?')?.1;
    let query = query.split('#').next().unwrap_or(query);
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(v.to_string());
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builds_safe_sign_in_url_and_rejects_insecure_http() {
        let ok = build_sign_in_url("https://app.noxes.dev", 18234).unwrap();
        assert!(ok.contains("redirect_url=http%3A%2F%2F127.0.0.1%3A18234%2Fcallback"));
        assert!(build_sign_in_url("http://insecure.example.com", 18234).is_err());
        assert!(build_sign_in_url("http://127.0.0.1:3000", 18234).is_ok());
    }

    #[test]
    fn extracts_callback_query_params() {
        let url = "http://127.0.0.1:18234/callback?__clerk_status=verified&session=abc123";
        assert_eq!(extract_query_param(url, "__clerk_status").as_deref(), Some("verified"));
        assert_eq!(extract_query_param(url, "session").as_deref(), Some("abc123"));
        assert_eq!(extract_query_param(url, "missing"), None);
    }
}
