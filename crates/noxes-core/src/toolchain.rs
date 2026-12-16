use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ToolStatus {
    pub id: String,
    pub label: String,
    pub available: bool,
    pub path: Option<String>,
    pub cloud_managed: bool,
    pub note: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CapabilityReport {
    pub platform: String,
    pub escrow_blocked: bool,
    pub codewalker_bundled: bool,
    pub tools: Vec<ToolStatus>,
}

fn extra_search_dirs() -> Vec<PathBuf> {
    let mut dirs = vec![
        PathBuf::from(r"D:\NoxesTools\bin"),
        PathBuf::from(r"D:\NoxesTools\luals\bin"),
        PathBuf::from(r"D:\NoxesTools\blender"),
    ];
    if let Some(custom) = std::env::var_os("NOXES_TOOLS_DIR") {
        dirs.push(PathBuf::from(custom));
    }
    dirs
}

pub fn find_executable(candidates: &[&str]) -> Option<PathBuf> {
    for name in candidates {
        // Search PATH first via platform locator.
        let locator = if cfg!(windows) { "where" } else { "which" };
        if let Ok(out) = Command::new(locator).arg(name).output() {
            if out.status.success() {
                if let Some(first) = String::from_utf8_lossy(&out.stdout).lines().next() {
                    let trimmed = first.trim();
                    if !trimmed.is_empty() {
                        return Some(PathBuf::from(trimmed));
                    }
                }
            }
        }
        // Check Noxes dev tools directory (keeps C: clean on Windows).
        for dir in extra_search_dirs() {
            let p = dir.join(name);
            if p.is_file() {
                return Some(p);
            }
            if cfg!(windows) {
                let exe = dir.join(format!("{name}.exe"));
                if exe.is_file() {
                    return Some(exe);
                }
            }
        }
    }
    None
}

pub fn detect_capabilities() -> CapabilityReport {
    let specs: &[(&str, &str, &[&str], bool, &str)] = &[
        ("git", "Git checkpoint engine", &["git"], false, "Required for fail-closed checkpoints & rollback"),
        ("selene", "Selene Lua linter", &["selene"], true, "Runs in Noxes Cloud CPU pool (optional local)"),
        ("luac54", "Lua 5.4 / CfxLua compiler", &["luac54", "luac"], true, "Runs in Noxes Cloud CPU pool (optional local)"),
        ("luals", "Lua Language Server", &["lua-language-server"], true, "Runs in Noxes Cloud CPU pool for FiveM native types"),
        ("dotnet", ".NET SDK (C# resources)", &["dotnet"], true, "Compiles C# FiveM scripts in cloud or locally"),
        ("node", "Node.js (NUI / TS builds)", &["node"], true, "Builds & verifies TS/NUI resources in cloud"),
        ("blender", "Blender + Sollumz", &["blender"], true, "Runs headless in Noxes Cloud Blender pool"),
        ("fxserver", "FXServer sandbox", &["FXServer", "FXServer.exe"], true, "Runs ephemerally in Noxes Cloud Sandbox pool"),
        ("codewalker", "CodeWalker (user-installed)", &["CodeWalker", "CodeWalker.exe"], false, "Never bundled; optional local XML companion sync"),
        ("rea", "morluto/rea (optional analysis)", &["rea", "rea-agents"], true, "Read-only analysis; Escrow/.fxap strictly blocked"),
    ];

    let tools = specs
        .iter()
        .map(|(id, label, bins, cloud_managed, note)| {
            let found = find_executable(bins);
            ToolStatus {
                id: (*id).to_string(),
                label: (*label).to_string(),
                available: found.is_some(),
                path: found.map(|p| p.to_string_lossy().to_string()),
                cloud_managed: *cloud_managed,
                note: (*note).to_string(),
            }
        })
        .collect();

    CapabilityReport {
        platform: std::env::consts::OS.to_string(),
        escrow_blocked: true,
        codewalker_bundled: false,
        tools,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn capability_report_enforces_legal_policies() {
        let report = detect_capabilities();
        assert!(report.escrow_blocked);
        assert!(!report.codewalker_bundled);
        assert!(report.tools.iter().any(|t| t.id == "selene" && t.cloud_managed));
        assert!(report.tools.iter().any(|t| t.id == "codewalker" && !t.cloud_managed));
    }
}
