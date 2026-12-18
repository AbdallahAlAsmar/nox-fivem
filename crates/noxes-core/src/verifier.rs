use crate::scanner::{extract_all_quoted, extract_quoted_string, strip_line_comment};
use crate::toolchain::find_executable;
use serde::{Deserialize, Serialize};
use std::collections::{BTreeSet, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::Instant;

/// FiveM warns / drops textures ("city bug") when individual texture dictionaries grow past 16 MiB.
pub const MAX_YTD_BYTES: u64 = 16 * 1024 * 1024;

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Error,
    Warning,
    Info,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Diagnostic {
    pub tool: String,
    pub file: String,
    pub line: Option<usize>,
    pub column: Option<usize>,
    pub rule: String,
    pub severity: Severity,
    pub message: String,
    pub suggested_fix: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CheckResult {
    pub name: String,
    pub passed: bool,
    pub skipped: bool,
    pub duration_ms: u64,
    pub summary: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VerificationReport {
    pub resource_path: String,
    pub passed: bool,
    pub escrow_protected: bool,
    pub error_signature: Option<String>,
    pub checks: Vec<CheckResult>,
    pub diagnostics: Vec<Diagnostic>,
    pub summary: String,
    pub duration_ms: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ScriptSide {
    Client,
    Server,
    Shared,
}

pub fn verify_resource(resource_dir: &Path) -> VerificationReport {
    let started = Instant::now();
    let mut diagnostics = Vec::new();
    let mut checks = Vec::new();

    if !resource_dir.is_dir() {
        diagnostics.push(Diagnostic {
            tool: "noxes-verify".into(),
            file: resource_dir.display().to_string(),
            line: None,
            column: None,
            rule: "resource.missing".into(),
            severity: Severity::Error,
            message: "Resource directory does not exist".into(),
            suggested_fix: Some("Verify the resource folder path before running checks.".into()),
        });
        return VerificationReport {
            resource_path: resource_dir.display().to_string(),
            passed: false,
            escrow_protected: false,
            error_signature: Some("resource.missing".into()),
            checks,
            diagnostics,
            summary: "Resource directory missing".into(),
            duration_ms: started.elapsed().as_millis() as u64,
        };
    }

    // Hard policy check: detect FiveM Cfx Asset Escrow (.fxap) markers.
    let escrow_protected = resource_dir.join(".fxap").is_file();
    if escrow_protected {
        diagnostics.push(Diagnostic {
            tool: "noxes-policy".into(),
            file: ".fxap".into(),
            line: None,
            column: None,
            rule: "policy.escrow_blocked".into(),
            severity: Severity::Info,
            message: "Escrow-protected (.fxap) resource detected; encrypted files are skipped and never decrypted.".into(),
            suggested_fix: None,
        });
    }

    // 1. Manifest & streaming budget check.
    let t1 = Instant::now();
    let before = diagnostics.len();
    let (client_scripts, server_scripts, shared_scripts) =
        check_manifest_and_stream(resource_dir, &mut diagnostics);
    let manifest_errors = diagnostics[before..]
        .iter()
        .filter(|d| d.severity == Severity::Error)
        .count();
    checks.push(CheckResult {
        name: "manifest_and_stream".into(),
        passed: manifest_errors == 0,
        skipped: false,
        duration_ms: t1.elapsed().as_millis() as u64,
        summary: if manifest_errors == 0 {
            "fxmanifest and stream/ budget OK".into()
        } else {
            format!("{manifest_errors} manifest/stream error(s)")
        },
    });

    // 2. Built-in CfxLua syntax, boundary, security & contract check.
    let t2 = Instant::now();
    let before = diagnostics.len();
    let mut lua_files = collect_files_with_ext(resource_dir, &["lua"]);
    lua_files.sort();
    let mut registered_events: BTreeSet<String> = BTreeSet::new();
    let mut triggered_events: Vec<(String, String, usize)> = Vec::new();
    let mut nui_callbacks: BTreeSet<String> = BTreeSet::new();

    for path in &lua_files {
        let Ok(content) = fs::read_to_string(path) else {
            continue;
        };
        let rel = rel_slash(resource_dir, path);
        let side = classify_script(&rel, &client_scripts, &server_scripts, &shared_scripts);
        analyze_lua_file(
            &rel,
            &content,
            side,
            &mut diagnostics,
            &mut registered_events,
            &mut triggered_events,
            &mut nui_callbacks,
        );
    }

    // Cross-file internal event contract verification (skip known external namespaces).
    for (event_name, file, line) in triggered_events {
        if !registered_events.contains(&event_name) && !is_external_event(&event_name) {
            diagnostics.push(Diagnostic {
                tool: "noxes-contracts".into(),
                file,
                line: Some(line),
                column: None,
                rule: "contract.unregistered_event".into(),
                severity: Severity::Warning,
                message: format!(
                    "Event '{event_name}' is triggered but never registered in this resource"
                ),
                suggested_fix: Some(
                    "Confirm another resource registers this event or fix a typo in the event name."
                        .into(),
                ),
            });
        }
    }

    let lua_errors = diagnostics[before..]
        .iter()
        .filter(|d| d.severity == Severity::Error)
        .count();
    checks.push(CheckResult {
        name: "cfxlua_static".into(),
        passed: lua_errors == 0,
        skipped: lua_files.is_empty(),
        duration_ms: t2.elapsed().as_millis() as u64,
        summary: format!(
            "Checked {} Lua file(s), {lua_errors} error(s)",
            lua_files.len()
        ),
    });

    // 3. SQL migration & oxmysql safety checks.
    checks.push(check_sql_files(resource_dir, &mut diagnostics));

    // 4. NUI frontend & Lua<->NUI callback contract check.
    checks.push(check_nui_contracts(resource_dir, &nui_callbacks, &mut diagnostics));

    // 5. Optional external tool: luac54 / luac (skipped gracefully if not installed locally).
    checks.push(run_optional_luac(resource_dir, &lua_files, &mut diagnostics));

    // 6. Optional external tool: Selene linter.
    checks.push(run_optional_selene(resource_dir, &mut diagnostics));

    // 7. Optional external tool: .NET build for C# resources.
    checks.push(run_optional_dotnet(resource_dir, &mut diagnostics));

    let total_errors = diagnostics
        .iter()
        .filter(|d| d.severity == Severity::Error)
        .count();
    let total_warnings = diagnostics
        .iter()
        .filter(|d| d.severity == Severity::Warning)
        .count();
    let passed = total_errors == 0;
    let error_signature = compute_error_signature(&diagnostics);

    VerificationReport {
        resource_path: resource_dir.display().to_string(),
        passed,
        escrow_protected,
        error_signature,
        checks,
        diagnostics,
        summary: format!(
            "{} — {total_errors} error(s), {total_warnings} warning(s)",
            if passed { "PASS" } else { "FAIL" }
        ),
        duration_ms: started.elapsed().as_millis() as u64,
    }
}

fn manifest_starts_key(line: &str, key: &str) -> bool {
    line.starts_with(key)
        && matches!(
            line.as_bytes().get(key.len()),
            None | Some(b' ' | b'\t' | b'{' | b'(' | b'\'' | b'"')
        )
}

fn check_manifest_and_stream(
    dir: &Path,
    diags: &mut Vec<Diagnostic>,
) -> (HashSet<String>, HashSet<String>, HashSet<String>) {
    let mut clients = HashSet::new();
    let mut servers = HashSet::new();
    let mut shared = HashSet::new();

    let manifest_path = if dir.join("fxmanifest.lua").is_file() {
        dir.join("fxmanifest.lua")
    } else if dir.join("__resource.lua").is_file() {
        dir.join("__resource.lua")
    } else {
        diags.push(Diagnostic {
            tool: "noxes-manifest".into(),
            file: "fxmanifest.lua".into(),
            line: None,
            column: None,
            rule: "manifest.missing".into(),
            severity: Severity::Error,
            message: "No fxmanifest.lua or __resource.lua found in resource directory".into(),
            suggested_fix: Some("Add an fxmanifest.lua declaring fx_version and game.".into()),
        });
        return (clients, servers, shared);
    };

    let manifest_name = rel_slash(dir, &manifest_path);
    let Ok(content) = fs::read_to_string(&manifest_path) else {
        return (clients, servers, shared);
    };

    let mut has_fx_version = false;
    let mut has_game = false;
    let mut has_ityp_request = false;
    let mut block_key: Option<String> = None;
    let mut brace_depth: i32 = 0;
    let mut file_refs: Vec<(String, String, usize)> = Vec::new();

    for (idx, raw) in content.lines().enumerate() {
        let line_no = idx + 1;
        let line = strip_line_comment(raw).trim();
        if line.is_empty() {
            continue;
        }

        if manifest_starts_key(line, "fx_version") {
            has_fx_version = true;
        } else if manifest_starts_key(line, "game") || manifest_starts_key(line, "games") {
            has_game = true;
        } else if line.contains("DLC_ITYP_REQUEST") {
            has_ityp_request = true;
        }

        if let Some(ref key) = block_key {
            for item in extract_all_quoted(line) {
                file_refs.push((key.clone(), item, line_no));
            }
            brace_depth += line.chars().filter(|&c| c == '{').count() as i32;
            brace_depth -= line.chars().filter(|&c| c == '}').count() as i32;
            if brace_depth <= 0 {
                block_key = None;
                brace_depth = 0;
            }
            continue;
        }

        for key in [
            "client_scripts",
            "server_scripts",
            "shared_scripts",
            "files",
            "client_script",
            "server_script",
            "shared_script",
            "ui_page",
        ] {
            if manifest_starts_key(line, key) {
                let items = extract_all_quoted(line);
                for item in items {
                    file_refs.push((key.to_string(), item, line_no));
                }
                let opens = line.chars().filter(|&c| c == '{').count() as i32;
                let closes = line.chars().filter(|&c| c == '}').count() as i32;
                if opens > closes {
                    block_key = Some(key.to_string());
                    brace_depth = opens - closes;
                }
                break;
            }
        }
    }

    if manifest_name == "fxmanifest.lua" {
        if !has_fx_version {
            diags.push(Diagnostic {
                tool: "noxes-manifest".into(),
                file: manifest_name.clone(),
                line: Some(1),
                column: None,
                rule: "manifest.missing_fx_version".into(),
                severity: Severity::Error,
                message: "fxmanifest.lua is missing fx_version".into(),
                suggested_fix: Some("Add `fx_version 'cerulean'` at the top.".into()),
            });
        }
        if !has_game {
            diags.push(Diagnostic {
                tool: "noxes-manifest".into(),
                file: manifest_name.clone(),
                line: Some(1),
                column: None,
                rule: "manifest.missing_game".into(),
                severity: Severity::Error,
                message: "fxmanifest.lua is missing game directive".into(),
                suggested_fix: Some("Add `game 'gta5'`.".into()),
            });
        }
    }

    for (key, reference, line_no) in file_refs {
        let normalized = reference.replace('\\', "/");
        if key.starts_with("client_script") {
            clients.insert(normalized.clone());
        } else if key.starts_with("server_script") {
            servers.insert(normalized.clone());
        } else if key.starts_with("shared_script") {
            shared.insert(normalized.clone());
        }

        // Ignore external @resource/file imports and wildcard globs for direct existence checks.
        if normalized.starts_with('@') || normalized.contains('*') {
            continue;
        }
        let target = dir.join(&normalized);
        if !target.exists() {
            diags.push(Diagnostic {
                tool: "noxes-manifest".into(),
                file: manifest_name.clone(),
                line: Some(line_no),
                column: None,
                rule: "manifest.missing_file".into(),
                severity: Severity::Error,
                message: format!("{key} references missing file '{normalized}'"),
                suggested_fix: Some(format!("Create '{normalized}' or remove it from {key}.")),
            });
        }
    }

    // Stream asset & FiveM 16 MiB YTD streaming budget checks.
    let stream_dir = dir.join("stream");
    if stream_dir.is_dir() {
        let mut has_ytyp = false;
        let mut stack = vec![stream_dir];
        while let Some(cur) = stack.pop() {
            let Ok(entries) = fs::read_dir(cur) else {
                continue;
            };
            for entry in entries.flatten() {
                let p = entry.path();
                if p.is_dir() {
                    stack.push(p);
                    continue;
                }
                let ext = p
                    .extension()
                    .and_then(|e| e.to_str())
                    .map(|e| e.to_ascii_lowercase())
                    .unwrap_or_default();
                if ext == "ytyp" {
                    has_ytyp = true;
                }
                if ext == "ytd" {
                    if let Ok(meta) = entry.metadata() {
                        if meta.len() > MAX_YTD_BYTES {
                            let mb = meta.len() as f64 / (1024.0 * 1024.0);
                            diags.push(Diagnostic {
                                tool: "noxes-budget".into(),
                                file: rel_slash(dir, &p),
                                line: None,
                                column: None,
                                rule: "stream.ytd_over_budget".into(),
                                severity: Severity::Warning,
                                message: format!(
                                    "Texture dictionary is {mb:.1} MiB (> 16.0 MiB FiveM streaming warning threshold)"
                                ),
                                suggested_fix: Some(
                                    "Downscale oversized 4K/8K textures to 1K/2K DXT1/DXT5 with mipmaps.".into(),
                                ),
                            });
                        }
                    }
                }
            }
        }
        if has_ytyp && !has_ityp_request {
            diags.push(Diagnostic {
                tool: "noxes-manifest".into(),
                file: manifest_name,
                line: None,
                column: None,
                rule: "stream.missing_ityp_request".into(),
                severity: Severity::Error,
                message: "stream/ contains a .ytyp file but fxmanifest.lua has no data_file 'DLC_ITYP_REQUEST'".into(),
                suggested_fix: Some("Register `data_file 'DLC_ITYP_REQUEST' 'stream/<name>.ytyp'`.".into()),
            });
        }
    }

    (clients, servers, shared)
}

fn classify_script(
    rel: &str,
    clients: &HashSet<String>,
    servers: &HashSet<String>,
    shared: &HashSet<String>,
) -> ScriptSide {
    if servers.contains(rel) || rel.starts_with("server/") || rel.contains("/server/") || rel.ends_with("server.lua") {
        return ScriptSide::Server;
    }
    if clients.contains(rel) || rel.starts_with("client/") || rel.contains("/client/") || rel.ends_with("client.lua") {
        return ScriptSide::Client;
    }
    if shared.contains(rel) || rel.starts_with("shared/") || rel.contains("config") {
        return ScriptSide::Shared;
    }
    ScriptSide::Shared
}

fn analyze_lua_file(
    rel: &str,
    content: &str,
    side: ScriptSide,
    diags: &mut Vec<Diagnostic>,
    registered_events: &mut BTreeSet<String>,
    triggered_events: &mut Vec<(String, String, usize)>,
    nui_callbacks: &mut BTreeSet<String>,
) {
    // Strip strings/comments before balancing delimiters/keywords.
    let mut paren = 0i32;
    let mut brace = 0i32;
    let mut bracket = 0i32;
    // Third tuple item marks whether `for`/`while` is still waiting for its `do` keyword,
    // so standalone `do ... end` blocks are tracked without double-pushing loop headers.
    let mut block_stack: Vec<(&'static str, usize, bool)> = Vec::new();
    let mut in_block_comment = false;
    let mut in_long_string = false;

    let mut has_net_event = false;
    let mut has_economy_mutation = false;
    let mut has_validation_hint = false;

    for (idx, raw) in content.lines().enumerate() {
        let line_no = idx + 1;
        let code = sanitize_lua_line(raw, &mut in_block_comment, &mut in_long_string);
        let trimmed = code.trim();
        if trimmed.is_empty() {
            continue;
        }

        // Security/boundary rules operate on raw line minus comments so strings are inspectable.
        let uncommented = strip_line_comment(raw);
        if uncommented.contains("discord.com/api/webhooks/")
            || uncommented.contains("discordapp.com/api/webhooks/")
        {
            diags.push(Diagnostic {
                tool: "noxes-security".into(),
                file: rel.into(),
                line: Some(line_no),
                column: None,
                rule: "security.hardcoded_webhook".into(),
                severity: Severity::Error,
                message: "Hardcoded Discord webhook URL detected".into(),
                suggested_fix: Some("Move webhook URLs to server convars (GetConvar).".into()),
            });
        }

        if uncommented.contains("Wait(0)") || uncommented.contains("Citizen.Wait(0)") {
            diags.push(Diagnostic {
                tool: "noxes-perf".into(),
                file: rel.into(),
                line: Some(line_no),
                column: None,
                rule: "perf.wait_zero".into(),
                severity: Severity::Warning,
                message: "Wait(0) loop found — ensure it only runs when player is nearby to keep resmon low".into(),
                suggested_fix: Some("Use dynamic sleep (e.g. Wait(1000) when far away, Wait(0) only in range).".into()),
            });
        }

        if side == ScriptSide::Client && uncommented.contains("TriggerClientEvent(") {
            diags.push(Diagnostic {
                tool: "noxes-boundary".into(),
                file: rel.into(),
                line: Some(line_no),
                column: None,
                rule: "boundary.server_native_in_client".into(),
                severity: Severity::Error,
                message: "TriggerClientEvent is a server-only function called in a client script".into(),
                suggested_fix: Some("Use TriggerEvent locally or move broadcast logic to server/.".into()),
            });
        }
        if side == ScriptSide::Server
            && (uncommented.contains("RegisterNUICallback(") || uncommented.contains("SendNUIMessage("))
        {
            diags.push(Diagnostic {
                tool: "noxes-boundary".into(),
                file: rel.into(),
                line: Some(line_no),
                column: None,
                rule: "boundary.client_native_in_server".into(),
                severity: Severity::Error,
                message: "NUI APIs (RegisterNUICallback/SendNUIMessage) are client-only".into(),
                suggested_fix: Some("Move NUI calls to a client script and trigger them from server.".into()),
            });
        }

        // Collect NUI callback registrations for HTML/JS <-> Lua contract matching.
        if uncommented.contains("RegisterNUICallback(") {
            if let Some(cb) = extract_call_first_string(uncommented, "RegisterNUICallback(") {
                nui_callbacks.insert(cb);
            }
        }

        // Flag SQL string interpolation smell in oxmysql queries.
        if (uncommented.contains("MySQL.") || uncommented.contains("oxmysql"))
            && (uncommented.contains("string.format(") || uncommented.contains(".."))
        {
            diags.push(Diagnostic {
                tool: "noxes-security".into(),
                file: rel.into(),
                line: Some(line_no),
                column: None,
                rule: "security.sql_injection_risk".into(),
                severity: Severity::Warning,
                message: "Dynamic SQL concatenation/formatting detected near oxmysql call".into(),
                suggested_fix: Some("Use parameterized queries (`?` placeholders with value table).".into()),
            });
        }

        // Collect event contract literals.
        if uncommented.contains("RegisterNetEvent(") || uncommented.contains("AddEventHandler(") {
            if let Some(ev) = extract_call_first_string(uncommented, "RegisterNetEvent(")
                .or_else(|| extract_call_first_string(uncommented, "AddEventHandler("))
            {
                registered_events.insert(ev);
            }
            if uncommented.contains("RegisterNetEvent(") {
                has_net_event = true;
            }
        }
        for call in ["TriggerServerEvent(", "TriggerClientEvent("] {
            if let Some(ev) = extract_call_first_string(uncommented, call) {
                triggered_events.push((ev, rel.into(), line_no));
            }
        }

        if side == ScriptSide::Server {
            if uncommented.contains("AddItem") || uncommented.contains("AddMoney") {
                has_economy_mutation = true;
            }
            if uncommented.contains("GetEntityCoords")
                || uncommented.contains("#(")
                || uncommented.contains("tonumber(")
                || uncommented.contains("cooldown")
                || uncommented.contains("job.name")
            {
                has_validation_hint = true;
            }
        }

        // Delimiter balance on string-stripped code.
        for ch in code.chars() {
            match ch {
                '(' => paren += 1,
                ')' => paren -= 1,
                '{' => brace += 1,
                '}' => brace -= 1,
                '[' => bracket += 1,
                ']' => bracket -= 1,
                _ => {}
            }
        }

        // Lua keyword block balance (approximate but catches real unclosed blocks cleanly).
        let tokens: Vec<&str> = code
            .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
            .filter(|t| !t.is_empty())
            .collect();
        for tok in tokens {
            match tok {
                "function" => block_stack.push(("function", line_no, false)),
                "if" => block_stack.push(("if", line_no, false)),
                "for" => block_stack.push(("for", line_no, true)),
                "while" => block_stack.push(("while", line_no, true)),
                "repeat" => block_stack.push(("repeat", line_no, false)),
                "do" => {
                    if block_stack.last().is_some_and(|(_, _, awaiting_do)| *awaiting_do) {
                        if let Some(top) = block_stack.last_mut() {
                            top.2 = false;
                        }
                    } else {
                        block_stack.push(("do", line_no, false));
                    }
                }
                "until" => {
                    if let Some((last, _, _)) = block_stack.last() {
                        if *last == "repeat" {
                            block_stack.pop();
                        }
                    }
                }
                "end" => {
                    if block_stack.pop().is_none() {
                        diags.push(Diagnostic {
                            tool: "noxes-lua".into(),
                            file: rel.into(),
                            line: Some(line_no),
                            column: None,
                            rule: "lua.unexpected_end".into(),
                            severity: Severity::Error,
                            message: "Unexpected 'end' with no matching opening block".into(),
                            suggested_fix: Some("Check for an extra 'end' or missing function/if/for/while.".into()),
                        });
                    }
                }
                _ => {}
            }
        }
    }

    if paren != 0 || brace != 0 || bracket != 0 {
        diags.push(Diagnostic {
            tool: "noxes-lua".into(),
            file: rel.into(),
            line: None,
            column: None,
            rule: "lua.unbalanced_delimiters".into(),
            severity: Severity::Error,
            message: format!(
                "Unbalanced delimiters in Lua file (paren delta={paren}, brace delta={brace}, bracket delta={bracket})"
            ),
            suggested_fix: Some("Close all open (), {}, and [] delimiters.".into()),
        });
    }

    if let Some((kw, line_no, _)) = block_stack.last() {
        let closer = if *kw == "repeat" { "until" } else { "end" };
        diags.push(Diagnostic {
            tool: "noxes-lua".into(),
            file: rel.into(),
            line: Some(*line_no),
            column: None,
            rule: "lua.unclosed_block".into(),
            severity: Severity::Error,
            message: format!("Unclosed '{kw}' block starting at line {line_no} (missing '{closer}')"),
            suggested_fix: Some(format!("Add matching '{closer}' to close the '{kw}' block.")),
        });
    }

    if side == ScriptSide::Server && has_net_event && has_economy_mutation && !has_validation_hint {
        diags.push(Diagnostic {
            tool: "noxes-security".into(),
            file: rel.into(),
            line: None,
            column: None,
            rule: "security.unvalidated_economy_event".into(),
            severity: Severity::Warning,
            message: "Server net event mutates inventory/money without obvious distance, cooldown, job, or tonumber validation".into(),
            suggested_fix: Some("Validate player distance, cooldown, role, and server-side quantities before rewarding items/money.".into()),
        });
    }
}

fn sanitize_lua_line(line: &str, in_block_comment: &mut bool, in_long_string: &mut bool) -> String {
    let mut out = String::with_capacity(line.len());
    let bytes = line.as_bytes();
    let mut i = 0;

    while i < bytes.len() {
        if *in_block_comment {
            if i + 1 < bytes.len() && bytes[i] == b']' && bytes[i + 1] == b']' {
                *in_block_comment = false;
                i += 2;
            } else {
                i += 1;
            }
            continue;
        }
        if *in_long_string {
            if i + 1 < bytes.len() && bytes[i] == b']' && bytes[i + 1] == b']' {
                *in_long_string = false;
                i += 2;
            } else {
                i += 1;
            }
            continue;
        }

        let b = bytes[i];
        if b == b'-' && i + 1 < bytes.len() && bytes[i + 1] == b'-' {
            if i + 3 < bytes.len() && bytes[i + 2] == b'[' && bytes[i + 3] == b'[' {
                *in_block_comment = true;
                i += 4;
                continue;
            }
            break; // rest of line is comment
        }
        if b == b'[' && i + 1 < bytes.len() && bytes[i + 1] == b'[' {
            *in_long_string = true;
            out.push(' ');
            i += 2;
            continue;
        }
        if b == b'"' || b == b'\'' || b == b'`' {
            let quote = b;
            out.push(' ');
            i += 1;
            while i < bytes.len() {
                if bytes[i] == b'\\' {
                    i += 2;
                    continue;
                }
                if bytes[i] == quote {
                    i += 1;
                    break;
                }
                i += 1;
            }
            continue;
        }
        out.push(b as char);
        i += 1;
    }
    out
}

fn extract_call_first_string(line: &str, needle: &str) -> Option<String> {
    let idx = line.find(needle)?;
    extract_quoted_string(&line[idx + needle.len()..])
}

fn is_external_event(name: &str) -> bool {
    const PREFIXES: &[&str] = &[
        "QBCore:",
        "esx:",
        "esx_",
        "ox_lib:",
        "ox_inventory:",
        "chat:",
        "onResource",
        "onClient",
        "playerConnecting",
        "playerDropped",
        "hospital:",
        "hud:",
        "inventory:",
        "qb-",
    ];
    PREFIXES.iter().any(|p| name.starts_with(p))
}

fn collect_files_with_ext(root: &Path, exts: &[&str]) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let mut stack = vec![root.to_path_buf()];
    while let Some(dir) = stack.pop() {
        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.is_dir() {
                let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                if matches!(
                    name,
                    "node_modules" | ".git" | "stream" | "dist" | "build" | "out" | "target" | ".next" | ".vite"
                ) {
                    continue;
                }
                stack.push(p);
            } else if let Some(ext) = p.extension().and_then(|e| e.to_str()) {
                let fname = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
                if fname.ends_with(".min.js")
                    || fname.ends_with(".min.css")
                    || fname.ends_with(".bundle.js")
                {
                    continue;
                }
                if exts.iter().any(|wanted| ext.eq_ignore_ascii_case(wanted)) {
                    files.push(p);
                }
            }
        }
    }
    files
}

fn check_sql_files(root: &Path, diags: &mut Vec<Diagnostic>) -> CheckResult {
    let started = Instant::now();
    let sql_files = collect_files_with_ext(root, &["sql"]);
    if sql_files.is_empty() {
        return CheckResult {
            name: "sql_static".into(),
            passed: true,
            skipped: true,
            duration_ms: 0,
            summary: "No SQL files".into(),
        };
    }

    let before = diags.len();
    for file in &sql_files {
        let Ok(content) = fs::read_to_string(file) else {
            continue;
        };
        let rel = rel_slash(root, file);
        let mut parens = 0i32;
        for (idx, raw) in content.lines().enumerate() {
            let line_no = idx + 1;
            let trimmed = raw.trim();
            if trimmed.starts_with("--") || trimmed.is_empty() {
                continue;
            }
            let upper = trimmed.to_ascii_uppercase();
            if upper.contains("DROP TABLE") || upper.contains("TRUNCATE TABLE") {
                diags.push(Diagnostic {
                    tool: "noxes-sql".into(),
                    file: rel.clone(),
                    line: Some(line_no),
                    column: None,
                    rule: "sql.destructive_ddl".into(),
                    severity: Severity::Warning,
                    message: "Destructive SQL statement (DROP/TRUNCATE) detected".into(),
                    suggested_fix: Some("Avoid destructive DDL in production migrations or guard behind explicit backup/confirmation.".into()),
                });
            }
            if upper.starts_with("CREATE TABLE") && !upper.contains("IF NOT EXISTS") {
                diags.push(Diagnostic {
                    tool: "noxes-sql".into(),
                    file: rel.clone(),
                    line: Some(line_no),
                    column: None,
                    rule: "sql.missing_if_not_exists".into(),
                    severity: Severity::Warning,
                    message: "CREATE TABLE without IF NOT EXISTS may fail on re-run".into(),
                    suggested_fix: Some("Use `CREATE TABLE IF NOT EXISTS ...` for idempotent migrations.".into()),
                });
            }
            for ch in trimmed.chars() {
                if ch == '(' {
                    parens += 1;
                } else if ch == ')' {
                    parens -= 1;
                }
            }
        }
        if parens != 0 {
            diags.push(Diagnostic {
                tool: "noxes-sql".into(),
                file: rel,
                line: None,
                column: None,
                rule: "sql.unbalanced_parens".into(),
                severity: Severity::Error,
                message: format!("Unbalanced parentheses in SQL file (delta={parens})"),
                suggested_fix: Some("Check CREATE/INSERT column and value parentheses.".into()),
            });
        }
    }

    let errors = diags[before..]
        .iter()
        .filter(|d| d.severity == Severity::Error)
        .count();
    CheckResult {
        name: "sql_static".into(),
        passed: errors == 0,
        skipped: false,
        duration_ms: started.elapsed().as_millis() as u64,
        summary: format!("Checked {} SQL file(s), {errors} error(s)", sql_files.len()),
    }
}

fn check_nui_contracts(
    root: &Path,
    nui_callbacks: &BTreeSet<String>,
    diags: &mut Vec<Diagnostic>,
) -> CheckResult {
    let started = Instant::now();
    let web_files = collect_files_with_ext(root, &["js", "ts", "jsx", "tsx", "html"]);
    if web_files.is_empty() {
        return CheckResult {
            name: "nui_contracts".into(),
            passed: true,
            skipped: true,
            duration_ms: 0,
            summary: "No NUI frontend files".into(),
        };
    }

    let before = diags.len();
    for file in &web_files {
        let Ok(content) = fs::read_to_string(file) else {
            continue;
        };
        let rel = rel_slash(root, file);
        for (idx, raw) in content.lines().enumerate() {
            let line_no = idx + 1;
            if raw.contains("innerHTML") && raw.contains('=') {
                diags.push(Diagnostic {
                    tool: "noxes-nui".into(),
                    file: rel.clone(),
                    line: Some(line_no),
                    column: None,
                    rule: "nui.xss_inner_html".into(),
                    severity: Severity::Warning,
                    message: "Direct innerHTML assignment risks XSS with untrusted player strings".into(),
                    suggested_fix: Some("Use textContent or escaped framework rendering.".into()),
                });
            }
            if raw.contains("eval(") {
                diags.push(Diagnostic {
                    tool: "noxes-nui".into(),
                    file: rel.clone(),
                    line: Some(line_no),
                    column: None,
                    rule: "nui.unsafe_eval".into(),
                    severity: Severity::Error,
                    message: "eval() is forbidden in FiveM NUI code".into(),
                    suggested_fix: Some("Replace eval() with safe JSON parsing or structured dispatch.".into()),
                });
            }
            // Match fetch("https://<resource>/<callback>") against RegisterNUICallback('<callback>').
            if let Some(pos) = raw.find("GetParentResourceName()") {
                let tail = &raw[pos..];
                if let Some(cb) = extract_nui_callback_suffix(tail) {
                    if !nui_callbacks.is_empty() && !nui_callbacks.contains(&cb) {
                        diags.push(Diagnostic {
                            tool: "noxes-nui".into(),
                            file: rel.clone(),
                            line: Some(line_no),
                            column: None,
                            rule: "nui.unregistered_callback".into(),
                            severity: Severity::Error,
                            message: format!(
                                "NUI calls callback '{cb}', but no RegisterNUICallback('{cb}', ...) was found in Lua"
                            ),
                            suggested_fix: Some(format!("Register `RegisterNUICallback('{cb}', ...)` in client/ or fix the endpoint name.")),
                        });
                    }
                }
            }
        }
    }

    let errors = diags[before..]
        .iter()
        .filter(|d| d.severity == Severity::Error)
        .count();
    CheckResult {
        name: "nui_contracts".into(),
        passed: errors == 0,
        skipped: false,
        duration_ms: started.elapsed().as_millis() as u64,
        summary: format!("Checked {} NUI file(s), {errors} error(s)", web_files.len()),
    }
}

fn extract_nui_callback_suffix(tail: &str) -> Option<String> {
    let slash = tail.find('/')?;
    let after = &tail[slash + 1..];
    let name: String = after
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if name.is_empty() {
        None
    } else {
        Some(name)
    }
}

fn run_optional_dotnet(root: &Path, diags: &mut Vec<Diagnostic>) -> CheckResult {
    let started = Instant::now();
    let csprojs = collect_files_with_ext(root, &["csproj"]);
    if csprojs.is_empty() {
        return CheckResult {
            name: "dotnet_build".into(),
            passed: true,
            skipped: true,
            duration_ms: 0,
            summary: "No C# .csproj files".into(),
        };
    }
    let Some(dotnet) = find_executable(&["dotnet"]) else {
        return CheckResult {
            name: "dotnet_build".into(),
            passed: true,
            skipped: true,
            duration_ms: 0,
            summary: "dotnet SDK not installed locally (runs in Noxes Cloud)".into(),
        };
    };
    let mut errors = 0usize;
    for proj in &csprojs {
        if let Ok(out) = Command::new(&dotnet)
            .args(["build", "--no-restore", "-v", "q"])
            .arg(proj)
            .output()
        {
            if !out.status.success() {
                errors += 1;
                diags.push(Diagnostic {
                    tool: "dotnet".into(),
                    file: rel_slash(root, proj),
                    line: None,
                    column: None,
                    rule: "csharp.build_error".into(),
                    severity: Severity::Error,
                    message: String::from_utf8_lossy(&out.stdout)
                        .lines()
                        .chain(String::from_utf8_lossy(&out.stderr).lines())
                        .take(5)
                        .collect::<Vec<_>>()
                        .join(" | "),
                    suggested_fix: Some("Restore SDK packages and fix C# compiler errors.".into()),
                });
            }
        }
    }
    CheckResult {
        name: "dotnet_build".into(),
        passed: errors == 0,
        skipped: false,
        duration_ms: started.elapsed().as_millis() as u64,
        summary: format!("Built {} C# project(s), {errors} error(s)", csprojs.len()),
    }
}

fn compute_error_signature(diags: &[Diagnostic]) -> Option<String> {
    let mut keys: Vec<String> = diags
        .iter()
        .filter(|d| d.severity == Severity::Error)
        .map(|d| format!("{}:{}:{}", d.file, d.line.unwrap_or(0), d.rule))
        .collect();
    if keys.is_empty() {
        return None;
    }
    keys.sort();
    Some(keys.join("|"))
}

fn rel_slash(base: &Path, path: &Path) -> String {
    path.strip_prefix(base)
        .unwrap_or(path)
        .to_string_lossy()
        .replace('\\', "/")
}

fn run_optional_luac(root: &Path, lua_files: &[PathBuf], diags: &mut Vec<Diagnostic>) -> CheckResult {
    let started = Instant::now();
    let Some(luac) = find_executable(&["luac54", "luac"]) else {
        return CheckResult {
            name: "luac54".into(),
            passed: true,
            skipped: true,
            duration_ms: 0,
            summary: "luac54 not installed locally (runs in Noxes Cloud)".into(),
        };
    };

    let mut errors = 0usize;
    for file in lua_files {
        // CfxLua extensions (`prop_foo`, +=/-=/?. , vec3/vector3) are valid in FiveM
        // but rejected by vanilla luac 5.4; skip vanilla luac for those files.
        if let Ok(content) = fs::read_to_string(file) {
            if uses_cfxlua_syntax_str(&content) {
                continue;
            }
        }
        if let Ok(out) = Command::new(&luac).arg("-p").arg(file).output() {
            if !out.status.success() {
                errors += 1;
                diags.push(Diagnostic {
                    tool: "luac54".into(),
                    file: rel_slash(root, file),
                    line: None,
                    column: None,
                    rule: "lua.syntax_error".into(),
                    severity: Severity::Error,
                    message: String::from_utf8_lossy(&out.stderr).trim().to_string(),
                    suggested_fix: Some("Fix the reported Lua syntax error.".into()),
                });
            }
        }
    }
    CheckResult {
        name: "luac54".into(),
        passed: errors == 0,
        skipped: false,
        duration_ms: started.elapsed().as_millis() as u64,
        summary: format!("luac54 checked Lua files: {errors} error(s)"),
    }
}

fn ensure_cfxlua_selene_config() -> Option<PathBuf> {
    let dir = std::env::temp_dir().join("noxes-selene-std");
    fs::create_dir_all(&dir).ok()?;
    let yml_path = dir.join("cfxlua.yml");
    let toml_path = dir.join("selene.toml");

    const CFXLUA_YML: &str = r#"---
base: lua54
name: cfxlua
globals:
  fx_version:
    any: true
  game:
    any: true
  games:
    any: true
  name:
    any: true
  author:
    any: true
  description:
    any: true
  version:
    any: true
  repository:
    any: true
  lua54:
    any: true
  use_experimental_fxv2_oal:
    any: true
  client_script:
    any: true
  client_scripts:
    any: true
  server_script:
    any: true
  server_scripts:
    any: true
  shared_script:
    any: true
  shared_scripts:
    any: true
  files:
    any: true
  ui_page:
    any: true
  loadscreen:
    any: true
  dependencies:
    any: true
  dependency:
    any: true
  provides:
    any: true
  data_file:
    any: true
  server_only:
    any: true
  exports:
    any: true
  lib:
    any: true
  cache:
    any: true
  MySQL:
    any: true
  oxmysql:
    any: true
  QBCore:
    any: true
  ESX:
    any: true
  Config:
    any: true
  LocalPlayer:
    any: true
  GlobalState:
    any: true
  Entity:
    any: true
  State:
    any: true
  Citizen:
    any: true
  CreateThread:
    any: true
  Wait:
    any: true
  SetTimeout:
    any: true
  RegisterNetEvent:
    any: true
  RegisterServerEvent:
    any: true
  AddEventHandler:
    any: true
  RemoveEventHandler:
    any: true
  TriggerEvent:
    any: true
  TriggerServerEvent:
    any: true
  TriggerClientEvent:
    any: true
  TriggerLatentClientEvent:
    any: true
  TriggerLatentServerEvent:
    any: true
  RegisterCommand:
    any: true
  RegisterKeyMapping:
    any: true
  RegisterNUICallback:
    any: true
  SendNUIMessage:
    any: true
  SetNuiFocus:
    any: true
  SetNuiFocusKeepInput:
    any: true
  GetCurrentResourceName:
    any: true
  GetInvokingResource:
    any: true
  GetResourceState:
    any: true
  IsDuplicityVersion:
    any: true
  PlayerPedId:
    any: true
  PlayerId:
    any: true
  GetPlayerServerId:
    any: true
  GetPlayerFromServerId:
    any: true
  GetPlayers:
    any: true
  joaat:
    any: true
  vec2:
    any: true
  vec3:
    any: true
  vec4:
    any: true
  vector2:
    any: true
  vector3:
    any: true
  vector4:
    any: true
  json:
    any: true
  promise:
    any: true
  await:
    any: true
  quat:
    any: true
  mat2:
    any: true
  mat3:
    any: true
  mat4:
    any: true
"#;
    const SELENE_TOML: &str = "std = \"cfxlua\"\n";
    let _ = fs::write(&yml_path, CFXLUA_YML);
    let _ = fs::write(&toml_path, SELENE_TOML);
    Some(toml_path)
}

fn uses_cfxlua_syntax_str(content: &str) -> bool {
    content.contains("+=")
        || content.contains("-=")
        || content.contains("*=")
        || content.contains("/=")
        || content.contains("?.")
        || content.contains("?[")
        || content.contains("?(")
        || content.contains("?{")
        || content.contains('`')
        || content.contains("vec3(")
        || content.contains("vector3(")
}

fn file_uses_cfxlua_syntax(root: &Path, rel_file: &str) -> bool {
    let p = root.join(rel_file);
    let Ok(content) = fs::read_to_string(p) else {
        return false;
    };
    uses_cfxlua_syntax_str(&content)
}

fn run_optional_selene(root: &Path, diags: &mut Vec<Diagnostic>) -> CheckResult {
    let started = Instant::now();
    let Some(selene) = find_executable(&["selene"]) else {
        return CheckResult {
            name: "selene".into(),
            passed: true,
            skipped: true,
            duration_ms: 0,
            summary: "selene not installed locally (runs in Noxes Cloud)".into(),
        };
    };
    let mut cmd = Command::new(selene);
    cmd.arg("--display-style").arg("quiet");
    if !root.join("selene.toml").is_file() {
        if let Some(cfg) = ensure_cfxlua_selene_config() {
            cmd.arg("--config").arg(cfg);
        }
    }
    let out = cmd.arg(".").current_dir(root).output();
    match out {
        Ok(res) if res.status.success() => CheckResult {
            name: "selene".into(),
            passed: true,
            skipped: false,
            duration_ms: started.elapsed().as_millis() as u64,
            summary: "Selene passed".into(),
        },
        Ok(res) => {
            let text = String::from_utf8_lossy(&res.stdout);
            let mut kept = 0usize;
            for raw in text.lines() {
                let trimmed = raw.trim();
                if trimmed.is_empty() {
                    continue;
                }
                let mut rel_file = ".".to_string();
                let mut line_num: Option<usize> = None;
                let mut msg = trimmed.to_string();
                if let Some((path_part, rest)) = trimmed.split_once(':') {
                    rel_file = path_part.replace('\\', "/");
                    if let Some((ln, rest2)) = rest.split_once(':') {
                        line_num = ln.trim().parse::<usize>().ok();
                        if let Some((_col, detail)) = rest2.split_once(':') {
                            msg = detail.trim().to_string();
                        }
                    }
                }
                // Selene cannot parse CfxLua compound operators (+=, -=, ?., backtick hashes).
                if msg.contains("error[parse_error]") && file_uses_cfxlua_syntax(root, &rel_file) {
                    continue;
                }
                diags.push(Diagnostic {
                    tool: "selene".into(),
                    file: rel_file,
                    line: line_num,
                    column: None,
                    rule: "selene.lint".into(),
                    severity: Severity::Warning,
                    message: msg,
                    suggested_fix: None,
                });
                kept += 1;
                if kept >= 25 {
                    break;
                }
            }
            CheckResult {
                name: "selene".into(),
                passed: kept == 0,
                skipped: false,
                duration_ms: started.elapsed().as_millis() as u64,
                summary: if kept == 0 {
                    "Selene passed (CfxLua extensions allowed)".into()
                } else {
                    format!("Selene reported {kept} warning(s)")
                },
            }
        }
        Err(err) => CheckResult {
            name: "selene".into(),
            passed: true,
            skipped: true,
            duration_ms: started.elapsed().as_millis() as u64,
            summary: format!("Failed to invoke selene: {err}"),
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_resource(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("noxes-verify-{name}-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(dir.join("client")).unwrap();
        fs::create_dir_all(dir.join("server")).unwrap();
        dir
    }

    #[test]
    fn catches_broken_manifest_boundary_webhook_and_unclosed_block() {
        let dir = temp_resource("broken");
        fs::write(
            dir.join("fxmanifest.lua"),
            "fx_version 'cerulean'\ngame 'gta5'\nclient_script 'client/missing.lua'\n",
        )
        .unwrap();
        fs::write(
            dir.join("client/main.lua"),
            "CreateThread(function()\n  Wait(0)\n  TriggerClientEvent('foo:bar', -1)\n",
        )
        .unwrap();
        fs::write(
            dir.join("server/main.lua"),
            "local hook = 'https://discord.com/api/webhooks/123/abc'\nRegisterNetEvent('weed:harvest', function()\n  exports.ox_inventory:AddItem(source, 'weed_bud', 1)\nend)\n",
        )
        .unwrap();
        fs::create_dir_all(dir.join("stream")).unwrap();
        fs::write(dir.join("stream/weed_props.ytyp"), "dummy").unwrap();

        let report = verify_resource(&dir);
        assert!(!report.passed);
        let rules: HashSet<&str> = report.diagnostics.iter().map(|d| d.rule.as_str()).collect();
        assert!(rules.contains("manifest.missing_file"));
        assert!(rules.contains("stream.missing_ityp_request"));
        assert!(rules.contains("boundary.server_native_in_client"));
        assert!(rules.contains("lua.unclosed_block"));
        assert!(rules.contains("security.hardcoded_webhook"));
        assert!(rules.contains("security.unvalidated_economy_event"));
        assert!(rules.contains("perf.wait_zero"));
        assert!(report.error_signature.is_some());

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn catches_sql_errors_and_broken_nui_callbacks() {
        let dir = temp_resource("sql-nui");
        fs::create_dir_all(dir.join("web")).unwrap();
        fs::write(
            dir.join("fxmanifest.lua"),
            "fx_version 'cerulean'\ngame 'gta5'\nclient_script 'client/main.lua'\nui_page 'web/index.html'\nfiles { 'web/index.html', 'web/app.js' }\n",
        )
        .unwrap();
        fs::write(
            dir.join("client/main.lua"),
            "RegisterNUICallback('closeUI', function(_, cb) cb('ok') end)\n",
        )
        .unwrap();
        fs::write(dir.join("web/index.html"), "<html><body></body></html>").unwrap();
        fs::write(
            dir.join("web/app.js"),
            "fetch(`https://${GetParentResourceName()}/harvestNow`, { method: 'POST' });\neval('1+1');\n",
        )
        .unwrap();
        fs::write(
            dir.join("install.sql"),
            "CREATE TABLE weed_plants (id INT PRIMARY KEY\n",
        )
        .unwrap();

        let report = verify_resource(&dir);
        assert!(!report.passed);
        let rules: HashSet<&str> = report.diagnostics.iter().map(|d| d.rule.as_str()).collect();
        assert!(rules.contains("nui.unregistered_callback"));
        assert!(rules.contains("nui.unsafe_eval"));
        assert!(rules.contains("sql.missing_if_not_exists"));
        assert!(rules.contains("sql.unbalanced_parens"));

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn passes_clean_resource_and_flags_escrow_policy() {
        let dir = temp_resource("clean");
        fs::write(
            dir.join("fxmanifest.lua"),
            "fx_version 'cerulean'\ngame 'gta5'\nclient_script 'client/main.lua'\nserver_script 'server/main.lua'\n",
        )
        .unwrap();
        fs::write(
            dir.join("client/main.lua"),
            "local function ping()\n  TriggerServerEvent('weed:water', 1)\nend\nping()\n",
        )
        .unwrap();
        fs::write(
            dir.join("server/main.lua"),
            "RegisterNetEvent('weed:water', function(id)\n  local src = source\n  local ped = GetPlayerPed(src)\n  local coords = GetEntityCoords(ped)\n  if coords and tonumber(id) then\n    exports.ox_inventory:AddItem(src, 'weed_bud', 1)\n  end\nend)\n",
        )
        .unwrap();
        fs::write(dir.join(".fxap"), "encrypted-marker").unwrap();

        let report = verify_resource(&dir);
        assert!(report.passed, "expected pass, got {:?}", report.diagnostics);
        assert!(report.escrow_protected);

        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn accepts_lua_do_blocks_paren_manifests_cfxlua_safe_index_and_skips_bundles() {
        let dir = temp_resource("cfxlua-compat");
        fs::create_dir_all(dir.join("client")).unwrap();
        fs::create_dir_all(dir.join("build")).unwrap();
        fs::write(
            dir.join("fxmanifest.lua"),
            "fx_version(\"cerulean\")\ngame(\"gta5\")\nclient_script(\"client/main.lua\")\n",
        )
        .unwrap();
        fs::write(
            dir.join("client/main.lua"),
            "do\n  local x = Shared[ns]?[item]\n  if x then print(x) end\nend\nfor i = 1, 2 do print(i) end\n",
        )
        .unwrap();
        fs::write(
            dir.join("build/index.js"),
            "var a=GetParentResourceName()+'/json';",
        )
        .unwrap();

        let report = verify_resource(&dir);
        assert!(report.passed, "expected zero false positives, got {:?}", report.diagnostics);

        let _ = fs::remove_dir_all(&dir);
    }
}
