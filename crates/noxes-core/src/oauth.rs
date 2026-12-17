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

pub fn build_sign_in_url(web_url: &str, port: u16) -> Result<String, String> {
    let base = validate_web_base(web_url)?;
    let callback = format!("http%3A%2F%2F127.0.0.1%3A{port}%2Fcallback");
    Ok(format!("{base}/sign-in?redirect_url={callback}"))
}

/// Build the Clerk desktop auth bridge URL on the web app (NOT the API host).
/// `www.noxes.dev/desktop-auth` handles Clerk sign-in and bounces back a JWT
/// + echoed CSRF `state` to `http://127.0.0.1:<port>/callback`.
pub fn build_desktop_auth_url(web_url: &str, port: u16, state: &str) -> Result<String, String> {
    let base = validate_web_base(web_url)?;
    if state.trim().is_empty() {
        return Err("Desktop auth state nonce must not be empty".into());
    }
    Ok(format!(
        "{base}/desktop-auth?port={port}&state={}",
        percent_encode(state.trim())
    ))
}

fn validate_web_base(web_url: &str) -> Result<String, String> {
    let base = web_url.trim().trim_end_matches('/');
    let is_https = base.starts_with("https://");
    let is_loopback = base.starts_with("http://127.0.0.1") || base.starts_with("http://localhost");
    if !is_https && !is_loopback {
        return Err("Sign-in URL must use https:// (plain http:// allowed only on loopback)".into());
    }
    Ok(base.to_string())
}

fn percent_encode(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.bytes() {
        if b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.' | b'~') {
            out.push(b as char);
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let (Some(hi), Some(lo)) = (hex_val(bytes[i + 1]), hex_val(bytes[i + 2])) {
                out.push((hi << 4) | lo);
                i += 3;
                continue;
            }
        }
        if bytes[i] == b'+' {
            out.push(b' ');
        } else {
            out.push(bytes[i]);
        }
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn hex_val(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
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

    let deadline = tokio::time::Instant::now() + timeout;
    loop {
        let remaining = deadline.saturating_duration_since(tokio::time::Instant::now());
        if remaining.is_zero() {
            return Err("Timed out waiting for browser sign-in callback".to_string());
        }
        let (mut socket, _) = tokio::time::timeout(remaining, listener.accept())
            .await
            .map_err(|_| "Timed out waiting for browser sign-in callback".to_string())?
            .map_err(|e| format!("OAuth accept failed: {e}"))?;

        let mut buf = vec![0u8; 8192];
        let n = socket
            .read(&mut buf)
            .await
            .map_err(|e| format!("OAuth read failed: {e}"))?;
        if n == 0 {
            continue; // ignore speculative browser preconnects
        }
        let req = String::from_utf8_lossy(&buf[..n]);
        let path_and_query = req
            .lines()
            .next()
            .and_then(|line| line.split_whitespace().nth(1))
            .unwrap_or("/")
            .to_string();

        if !path_and_query.starts_with("/callback") {
            let _ = socket
                .write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
                .await;
            let _ = socket.shutdown().await;
            continue;
        }

        let body = r##"<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>NOXES Desktop</title>
<style>
  body{font-family:'Inter',system-ui,sans-serif;background:#111315;color:#F4F1E9;display:flex;
  align-items:center;justify-content:center;min-height:100vh;margin:0}
  .box{max-width:400px;padding:28px 32px;border:1px solid #414548;background:#181A1D;border-radius:8px}
  .brand{display:flex;align-items:center;gap:10px;margin-bottom:16px;font-weight:700;letter-spacing:.10em;font-size:14px;color:#E83708}
  h1{font-size:18px;font-weight:600;margin:0 0 8px;color:#F4F1E9}
  p{color:#E2DCCE;font-size:13px;line-height:1.55;margin:0}
</style></head>
<body><div class="box">
  <div class="brand">NOXES &middot; WORLDS IN MOTION</div>
  <h1>Signed in to Desktop</h1>
  <p>Your session was handed back to NOXES for FiveM. You can safely close this browser tab.</p>
</div></body></html>"##;

        let response = format!(
            "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
            body.len(),
            body
        );
        let _ = socket.write_all(response.as_bytes()).await;
        let _ = socket.shutdown().await;

        return Ok(format!("http://127.0.0.1:{port}{path_and_query}"));
    }
}

/// Extract a query parameter (e.g. `token` or `__clerk_status`) from callback URL.
pub fn extract_query_param(url: &str, key: &str) -> Option<String> {
    let query = url.split_once('?')?.1;
    let query = query.split('#').next().unwrap_or(query);
    for pair in query.split('&') {
        if let Some((k, v)) = pair.split_once('=') {
            if k == key {
                return Some(percent_decode(v));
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
        let ok = build_sign_in_url("https://www.noxes.dev", 18234).unwrap();
        assert!(ok.contains("redirect_url=http%3A%2F%2F127.0.0.1%3A18234%2Fcallback"));
        let bridge = build_desktop_auth_url("https://www.noxes.dev", 18234, "nonce_abc").unwrap();
        assert_eq!(bridge, "https://www.noxes.dev/desktop-auth?port=18234&state=nonce_abc");
        assert!(build_desktop_auth_url("http://insecure.example.com", 18234, "x").is_err());
        assert!(build_desktop_auth_url("https://www.noxes.dev", 18234, "").is_err());
        assert!(build_sign_in_url("http://insecure.example.com", 18234).is_err());
        assert!(build_sign_in_url("http://127.0.0.1:3000", 18234).is_ok());
    }

    #[test]
    fn extracts_callback_query_params() {
        let url = "http://127.0.0.1:18234/callback?__clerk_status=verified&email=user%40noxes.dev&session=abc123";
        assert_eq!(extract_query_param(url, "__clerk_status").as_deref(), Some("verified"));
        assert_eq!(extract_query_param(url, "email").as_deref(), Some("user@noxes.dev"));
        assert_eq!(extract_query_param(url, "session").as_deref(), Some("abc123"));
        assert_eq!(extract_query_param(url, "missing"), None);
    }
}
