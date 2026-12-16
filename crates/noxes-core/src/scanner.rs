use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const MAX_RESOURCES: usize = 500;
const MAX_SCAN_DEPTH: usize = 3;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ResourceInfo {
    pub name: String,
    #[serde(rename = "relativePath")]
    pub relative_path: String,
    #[serde(rename = "manifestPath")]
    pub manifest_path: String,
    pub dependencies: Vec<String>,
    pub provides: Vec<String>,
    pub files: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScanResult {
    pub framework: String,
    pub resources: Vec<ResourceInfo>,
    #[serde(rename = "scannedAt")]
    pub scanned_at: String,
}

pub struct Scanner {
    server_path: PathBuf,
}

impl Scanner {
    pub fn new(server_path: PathBuf) -> Self {
        Self { server_path }
    }

    pub fn scan_all(&self) -> Result<ScanResult, String> {
        let resources = self.scan_resources()?;
        let framework = detect_framework(&resources);
        Ok(ScanResult {
            framework,
            resources,
            scanned_at: chrono::Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true),
        })
    }

    pub fn scan_resources(&self) -> Result<Vec<ResourceInfo>, String> {
        if !self.server_path.exists() {
            return Err(format!(
                "Server path does not exist: {}",
                self.server_path.display()
            ));
        }
        let resources_dir = self.server_path.join("resources");
        if !resources_dir.is_dir() {
            return Ok(Vec::new());
        }
        let mut resources = Vec::new();
        self.scan_dir_children(&resources_dir, &mut resources, 0)?;
        resources.sort_by(|a, b| a.name.cmp(&b.name));
        Ok(resources)
    }

    fn scan_dir_children(
        &self,
        dir: &Path,
        resources: &mut Vec<ResourceInfo>,
        depth: usize,
    ) -> Result<(), String> {
        if depth > MAX_SCAN_DEPTH {
            return Ok(());
        }
        let entries = fs::read_dir(dir)
            .map_err(|e| format!("Failed to read {}: {e}", dir.display()))?;

        for entry in entries.flatten() {
            if resources.len() >= MAX_RESOURCES {
                break;
            }
            let dir_path = entry.path();
            if !dir_path.is_dir() {
                continue;
            }
            let name = dir_path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default();

            let Some(manifest_path) = find_manifest(&dir_path) else {
                if name.starts_with('[') && name.ends_with(']') {
                    self.scan_dir_children(&dir_path, resources, depth + 1)?;
                }
                continue;
            };

            let Ok(content) = fs::read_to_string(&manifest_path) else {
                continue;
            };
            let (dependencies, provides, files) = parse_manifest(&content);
            let rel_dir = dir_path
                .strip_prefix(&self.server_path)
                .map(to_forward_slashes)
                .unwrap_or_else(|_| name.clone());
            let rel_manifest = manifest_path
                .strip_prefix(&self.server_path)
                .map(to_forward_slashes)
                .unwrap_or_else(|_| to_forward_slashes(&manifest_path));

            resources.push(ResourceInfo {
                name,
                relative_path: rel_dir,
                manifest_path: rel_manifest,
                dependencies,
                provides,
                files,
            });
        }
        Ok(())
    }
}

fn find_manifest(dir: &Path) -> Option<PathBuf> {
    let fx = dir.join("fxmanifest.lua");
    if fx.is_file() {
        return Some(fx);
    }
    let legacy = dir.join("__resource.lua");
    if legacy.is_file() {
        return Some(legacy);
    }
    None
}

fn to_forward_slashes(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

pub fn parse_manifest(content: &str) -> (Vec<String>, Vec<String>, Vec<String>) {
    let mut dependencies = Vec::new();
    let mut provides = Vec::new();
    let mut files = Vec::new();

    for line in join_lua_blocks(content).lines() {
        let line = line.trim();
        if line.is_empty() || line.starts_with("--") {
            continue;
        }
        if line.starts_with("dependencies") || line.starts_with("dependency ") {
            if let Some(items) = extract_list_or_string(line) {
                dependencies.extend(items);
            }
        } else if line.starts_with("provide ") {
            if let Some(val) = extract_quoted_string(line) {
                provides.push(val);
            }
        } else if line.starts_with("files")
            || line.starts_with("client_scripts")
            || line.starts_with("server_scripts")
            || line.starts_with("shared_scripts")
            || line.starts_with("client_script ")
            || line.starts_with("server_script ")
            || line.starts_with("shared_script ")
        {
            if let Some(items) = extract_list_or_string(line) {
                files.extend(items);
            }
        }
    }

    (dependencies, provides, files)
}

fn join_lua_blocks(content: &str) -> String {
    let mut out = Vec::new();
    let mut pending = String::new();
    let mut brace_depth: i32 = 0;

    for raw in content.lines() {
        let line = strip_line_comment(raw).trim();
        if line.is_empty() && pending.is_empty() {
            continue;
        }
        if !pending.is_empty() {
            pending.push(' ');
        }
        pending.push_str(line);
        for ch in line.chars() {
            if ch == '{' {
                brace_depth += 1;
            } else if ch == '}' {
                brace_depth -= 1;
            }
        }
        if brace_depth <= 0 {
            out.push(std::mem::take(&mut pending));
            brace_depth = 0;
        }
    }
    if !pending.is_empty() {
        out.push(pending);
    }
    out.join("\n")
}

pub fn strip_line_comment(line: &str) -> &str {
    let bytes = line.as_bytes();
    let mut quote: Option<u8> = None;
    let mut i = 0;
    while i < bytes.len() {
        let b = bytes[i];
        if let Some(q) = quote {
            if b == b'\\' {
                i += 2;
                continue;
            }
            if b == q {
                quote = None;
            }
        } else if b == b'"' || b == b'\'' {
            quote = Some(b);
        } else if b == b'-' && i + 1 < bytes.len() && bytes[i + 1] == b'-' {
            return &line[..i];
        }
        i += 1;
    }
    line
}

fn extract_list_or_string(line: &str) -> Option<Vec<String>> {
    if let (Some(start), Some(end)) = (line.find('{'), line.rfind('}')) {
        if end > start {
            return Some(extract_all_quoted(&line[start + 1..end]));
        }
    }
    extract_quoted_string(line).map(|s| vec![s])
}

pub fn extract_quoted_string(s: &str) -> Option<String> {
    extract_all_quoted(s).into_iter().next()
}

pub fn extract_all_quoted(s: &str) -> Vec<String> {
    let mut items = Vec::new();
    let bytes = s.as_bytes();
    let mut i = 0;
    while i < bytes.len() {
        let b = bytes[i];
        if b == b'\'' || b == b'"' {
            let quote = b;
            i += 1;
            let start = i;
            let mut buf = String::new();
            while i < bytes.len() && bytes[i] != quote {
                if bytes[i] == b'\\' && i + 1 < bytes.len() {
                    buf.push(bytes[i + 1] as char);
                    i += 2;
                } else {
                    buf.push(bytes[i] as char);
                    i += 1;
                }
            }
            if i < bytes.len() && (buf.len() > 0 || i > start) {
                items.push(buf);
            }
        }
        i += 1;
    }
    items
}

fn detect_framework(resources: &[ResourceInfo]) -> String {
    let mut names: Vec<String> = resources.iter().map(|r| r.name.to_lowercase()).collect();
    names.extend(
        resources
            .iter()
            .flat_map(|r| r.dependencies.iter().map(|d| d.to_lowercase())),
    );
    if names.iter().any(|n| n.contains("qbx_core") || n.contains("qbox")) {
        return "qbcore".to_string(); // Keep wire compat with v1 ScanResourcesResultSchema
    }
    if names
        .iter()
        .any(|n| n == "qb-core" || n.starts_with("qb-") || n.contains("qbcore"))
    {
        return "qbcore".to_string();
    }
    if names
        .iter()
        .any(|n| n.contains("es_extended") || n.contains("esx"))
    {
        return "esx".to_string();
    }
    if names.iter().any(|n| n.contains("vrp")) {
        return "vrp".to_string();
    }
    "unknown".to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_multiline_fxmanifest() {
        let manifest = r#"
fx_version 'cerulean'
game 'gta5'

dependencies {
    'ox_lib',
    'oxmysql',
}
client_scripts {
    'client/main.lua',
}
server_script 'server/main.lua'
provide 'my-weed-api'
"#;
        let (deps, provides, files) = parse_manifest(manifest);
        assert_eq!(deps, vec!["ox_lib", "oxmysql"]);
        assert_eq!(provides, vec!["my-weed-api"]);
        assert_eq!(files, vec!["client/main.lua", "server/main.lua"]);
    }
}
