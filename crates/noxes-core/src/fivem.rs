use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::net::{SocketAddr, UdpSocket};
use std::path::Path;
use std::time::Duration;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum LogLevel {
    Info,
    Warn,
    Error,
    Debug,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConsoleLogEntry {
    pub level: LogLevel,
    pub message: String,
    pub resource: Option<String>,
    pub raw: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TxAdminConfig {
    pub url: String,
    pub api_key: String,
}

impl TxAdminConfig {
    pub fn validate(&self) -> Result<(), String> {
        let url = self.url.trim();
        let key = self.api_key.trim();
        if url.is_empty() || key.is_empty() {
            return Err("txAdmin is not configured (missing URL or API key)".to_string());
        }
        let is_https = url.starts_with("https://");
        let is_loopback_http = url.starts_with("http://127.0.0.1")
            || url.starts_with("http://localhost");
        if !is_https && !is_loopback_http {
            return Err(
                "txAdmin URL must use https:// (plain http:// is only allowed for 127.0.0.1/localhost)".to_string(),
            );
        }
        Ok(())
    }
}

/// Send a real FiveM/Quake3-style UDP RCON command (`\xFF\xFF\xFF\xFFrcon <pass> <cmd>`).
/// Never simulates fake success: returns an error if password is empty, host fails,
/// or server rejects/times out.
pub fn send_rcon_command(
    addr: SocketAddr,
    password: &str,
    command: &str,
    timeout: Duration,
) -> Result<String, String> {
    if password.trim().is_empty() {
        return Err("RCON password is empty".to_string());
    }
    if command.trim().is_empty() {
        return Err("RCON command is empty".to_string());
    }

    let bind_addr = if addr.is_ipv4() {
        "0.0.0.0:0"
    } else {
        "[::]:0"
    };
    let socket = UdpSocket::bind(bind_addr).map_err(|e| format!("Failed to bind UDP socket: {e}"))?;
    socket
        .set_read_timeout(Some(timeout))
        .map_err(|e| format!("Failed to set read timeout: {e}"))?;

    let mut packet = vec![0xFF, 0xFF, 0xFF, 0xFF];
    packet.extend_from_slice(format!("rcon {password} {command}").as_bytes());

    socket
        .send_to(&packet, addr)
        .map_err(|e| format!("Failed to send RCON packet to {addr}: {e}"))?;

    let mut buf = [0u8; 65507];
    let (n, _) = socket
        .recv_from(&mut buf)
        .map_err(|e| format!("Timed out waiting for RCON response from {addr}: {e}"))?;

    let payload = if n >= 4 && buf[..4] == [0xFF, 0xFF, 0xFF, 0xFF] {
        &buf[4..n]
    } else {
        &buf[..n]
    };
    let text = String::from_utf8_lossy(payload)
        .trim_start_matches("print\n")
        .trim()
        .to_string();
    Ok(text)
}

/// Strip FiveM `^0`..`^9` color escape sequences and classify log line severity
/// plus owning resource name (`@resource_name/...`).
pub fn parse_console_line(raw: &str) -> ConsoleLogEntry {
    let cleaned = strip_fivem_colors(raw).trim().to_string();
    let lower = cleaned.to_ascii_lowercase();

    let level = if lower.contains("script error")
        || lower.contains("failed to load")
        || lower.contains("could not find dependency")
        || lower.contains("fatal")
        || lower.contains("error:")
    {
        LogLevel::Error
    } else if lower.contains("warning") || lower.contains("warn:") {
        LogLevel::Warn
    } else if lower.contains("debug") {
        LogLevel::Debug
    } else {
        LogLevel::Info
    };

    let resource = extract_resource_from_log(&cleaned);
    ConsoleLogEntry {
        level,
        message: cleaned,
        resource,
        raw: raw.to_string(),
    }
}

fn strip_fivem_colors(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut chars = s.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '^' {
            if let Some(next) = chars.peek() {
                if next.is_ascii_digit() {
                    chars.next();
                    continue;
                }
            }
        }
        out.push(ch);
    }
    out
}

fn extract_resource_from_log(line: &str) -> Option<String> {
    let idx = line.find('@')?;
    let rest = &line[idx + 1..];
    let name: String = rest
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if name.is_empty() {
        None
    } else {
        Some(name)
    }
}

/// Tail the last `max_lines` entries of a real FXServer console log file.
pub fn tail_console_log(log_path: &Path, max_lines: usize) -> Result<Vec<ConsoleLogEntry>, String> {
    if !log_path.is_file() {
        return Err(format!("Console log file not found: {}", log_path.display()));
    }
    let meta = fs::metadata(log_path).map_err(|e| format!("Failed to stat log: {e}"))?;
    if meta.len() == 0 {
        return Ok(Vec::new());
    }
    let file = File::open(log_path).map_err(|e| format!("Failed to open log: {e}"))?;
    let reader = BufReader::new(file);
    let mut ring: Vec<String> = Vec::new();
    let cap = max_lines.clamp(1, 2000);
    for line in reader.lines().map_while(Result::ok) {
        ring.push(line);
        if ring.len() > cap {
            ring.remove(0);
        }
    }
    Ok(ring.iter().map(|l| parse_console_line(l)).collect())
}

/// Detect whether any post-deploy console errors belong to `touched_resources`
/// (drives automated rollback recommendations in Noxes Desktop).
pub fn find_resource_errors(
    entries: &[ConsoleLogEntry],
    touched_resources: &[&str],
) -> Vec<ConsoleLogEntry> {
    entries
        .iter()
        .filter(|e| e.level == LogLevel::Error)
        .filter(|e| match &e.resource {
            Some(r) => touched_resources
                .iter()
                .any(|t| t.eq_ignore_ascii_case(r)),
            None => false,
        })
        .cloned()
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_fivem_script_error_and_resource_name() {
        let entry = parse_console_line("^1SCRIPT ERROR: @noxes_weed/server/main.lua:42: attempt to index a nil value^7");
        assert_eq!(entry.level, LogLevel::Error);
        assert_eq!(entry.resource.as_deref(), Some("noxes_weed"));
        assert!(!entry.message.contains("^1"));
    }

    #[test]
    fn validates_txadmin_transport_security() {
        let bad = TxAdminConfig {
            url: "http://example.com:40120".into(),
            api_key: "secret".into(),
        };
        assert!(bad.validate().is_err());

        let local = TxAdminConfig {
            url: "http://127.0.0.1:40120".into(),
            api_key: "secret".into(),
        };
        assert!(local.validate().is_ok());
    }

    #[test]
    fn sends_and_parses_real_udp_rcon_roundtrip() {
        let server = UdpSocket::bind("127.0.0.1:0").unwrap();
        let addr = server.local_addr().unwrap();
        let handle = std::thread::spawn(move || {
            let mut buf = [0u8; 1024];
            let (n, peer) = server.recv_from(&mut buf).unwrap();
            assert!(buf[..n].starts_with(&[0xFF, 0xFF, 0xFF, 0xFF]));
            let body = String::from_utf8_lossy(&buf[4..n]);
            assert_eq!(body, "rcon secret123 ensure noxes_weed");
            let reply = b"\xFF\xFF\xFF\xFFprint\nStarted resource noxes_weed\n";
            server.send_to(reply, peer).unwrap();
        });

        let resp = send_rcon_command(addr, "secret123", "ensure noxes_weed", Duration::from_secs(2))
            .expect("RCON roundtrip should succeed");
        assert_eq!(resp, "Started resource noxes_weed");
        handle.join().unwrap();
    }

    #[test]
    fn tails_log_file_and_detects_touched_resource_errors() {
        let path = std::env::temp_dir().join(format!("noxes-fx-{}.log", std::process::id()));
        fs::write(
            &path,
            "[script:core] started ok\n^3Warning: @other_mod/c.lua slow loop\n^1SCRIPT ERROR: @noxes_weed/server/main.lua:19: bad arg\n",
        )
        .unwrap();
        let entries = tail_console_log(&path, 2).unwrap();
        assert_eq!(entries.len(), 2);
        let hits = find_resource_errors(&entries, &["noxes_weed"]);
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].resource.as_deref(), Some("noxes_weed"));
        let _ = fs::remove_file(&path);
    }
}
