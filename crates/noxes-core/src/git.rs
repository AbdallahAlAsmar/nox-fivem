use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::process::Command;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckpointCommit {
    pub sha: String,
    pub branch: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GitStatus {
    #[serde(rename = "isRepo")]
    pub is_repo: bool,
    pub branch: Option<String>,
    pub clean: Option<bool>,
}

fn ensure_git_scope(server_directory: &Path) -> Result<PathBuf, String> {
    if server_directory.as_os_str().is_empty() {
        return Err("No server directory configured".to_string());
    }
    let canonical = dunce::canonicalize(server_directory)
        .map_err(|e| format!("Server directory not accessible: {e}"))?;
    if !canonical.is_dir() {
        return Err(format!(
            "Server directory is not a directory: {}",
            canonical.display()
        ));
    }
    Ok(canonical)
}

/// Strictly accept 7..=40 ASCII hex characters so user/remote input can never
/// inject git options or unexpected refnames into `reset --hard`.
pub fn is_valid_sha(sha: &str) -> bool {
    let s = sha.trim();
    (7..=40).contains(&s.len()) && s.chars().all(|c| c.is_ascii_hexdigit())
}

pub fn git_status(server_directory: &Path) -> Result<GitStatus, String> {
    let dir = ensure_git_scope(server_directory)?;
    let probe = Command::new("git")
        .args(["rev-parse", "--is-inside-work-tree"])
        .current_dir(&dir)
        .output()
        .map_err(|e| format!("Failed to invoke git: {e}"))?;
    if !probe.status.success() {
        return Ok(GitStatus {
            is_repo: false,
            branch: None,
            clean: None,
        });
    }

    let branch_out = Command::new("git")
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .current_dir(&dir)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string());

    let porcelain = Command::new("git")
        .args(["status", "--porcelain"])
        .current_dir(&dir)
        .output()
        .map_err(|e| format!("Failed to read git status: {e}"))?;

    Ok(GitStatus {
        is_repo: true,
        branch: branch_out,
        clean: Some(String::from_utf8_lossy(&porcelain.stdout).trim().is_empty()),
    })
}

fn ensure_git_identity(dir: &Path) {
    let has_name = Command::new("git")
        .args(["config", "user.name"])
        .current_dir(dir)
        .output()
        .is_ok_and(|o| o.status.success() && !String::from_utf8_lossy(&o.stdout).trim().is_empty());
    if !has_name {
        let _ = Command::new("git")
            .args(["config", "user.name", "NOXES Studio"])
            .current_dir(dir)
            .output();
    }
    let has_email = Command::new("git")
        .args(["config", "user.email"])
        .current_dir(dir)
        .output()
        .is_ok_and(|o| o.status.success() && !String::from_utf8_lossy(&o.stdout).trim().is_empty());
    if !has_email {
        let _ = Command::new("git")
            .args(["config", "user.email", "studio@noxes.local"])
            .current_dir(dir)
            .output();
    }
}

pub fn init_git_repo(server_directory: &Path) -> Result<CheckpointCommit, String> {
    let dir = ensure_git_scope(server_directory)?;
    let init_out = Command::new("git")
        .args(["init"])
        .current_dir(&dir)
        .output()
        .map_err(|e| format!("Failed to initialize git: {e}"))?;
    if !init_out.status.success() {
        return Err(format!(
            "git init failed: {}",
            String::from_utf8_lossy(&init_out.stderr)
        ));
    }

    let gitignore_path = dir.join(".gitignore");
    if !gitignore_path.exists() {
        let _ = std::fs::write(
            &gitignore_path,
            "cache/\n*.log\n*.dmp\nnode_modules/\nfxserver.log\n",
        );
    }

    ensure_git_identity(&dir);
    create_checkpoint(&dir, "initial", Some("noxes initial checkpoint"))
}

pub fn create_checkpoint(
    server_directory: &Path,
    change_id: &str,
    message: Option<&str>,
) -> Result<CheckpointCommit, String> {
    let dir = ensure_git_scope(server_directory)?;
    ensure_git_identity(&dir);

    let add_out = Command::new("git")
        .args(["add", "-A"])
        .current_dir(&dir)
        .output()
        .map_err(|e| format!("Failed to stage files: {e}"))?;
    if !add_out.status.success() {
        return Err(format!(
            "Failed to stage files: {}",
            String::from_utf8_lossy(&add_out.stderr)
        ));
    }

    let msg = message
        .map(ToOwned::to_owned)
        .unwrap_or_else(|| format!("noxes checkpoint: {change_id}"));
    let commit_out = Command::new("git")
        .args(["commit", "-m", &msg])
        .current_dir(&dir)
        .output()
        .map_err(|e| format!("Failed to commit checkpoint: {e}"))?;

    if !commit_out.status.success() {
        let stderr = String::from_utf8_lossy(&commit_out.stderr);
        let stdout = String::from_utf8_lossy(&commit_out.stdout);
        if !stderr.contains("nothing to commit") && !stdout.contains("nothing to commit") {
            return Err(format!("Checkpoint commit failed: {stderr}"));
        }
    }

    let sha_out = Command::new("git")
        .args(["rev-parse", "HEAD"])
        .current_dir(&dir)
        .output()
        .map_err(|e| format!("Failed to resolve HEAD: {e}"))?;
    if !sha_out.status.success() {
        return Err(format!(
            "Failed to resolve HEAD: {}",
            String::from_utf8_lossy(&sha_out.stderr)
        ));
    }
    let sha = String::from_utf8_lossy(&sha_out.stdout).trim().to_string();

    let branch = Command::new("git")
        .args(["rev-parse", "--abbrev-ref", "HEAD"])
        .current_dir(&dir)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_string())
        .unwrap_or_else(|| "HEAD".to_string());

    Ok(CheckpointCommit { sha, branch })
}

pub fn rollback_to_sha(server_directory: &Path, sha: &str) -> Result<bool, String> {
    if !is_valid_sha(sha) {
        return Err(format!(
            "Invalid commit SHA '{sha}': expected 7-40 hex characters"
        ));
    }
    let dir = ensure_git_scope(server_directory)?;
    let out = Command::new("git")
        .args(["reset", "--hard", sha.trim()])
        .current_dir(&dir)
        .output()
        .map_err(|e| format!("Failed to rollback: {e}"))?;
    Ok(out.status.success())
}

pub fn rollback_files_to_sha(
    server_directory: &Path,
    sha: &str,
    files: &[String],
) -> Result<Vec<String>, String> {
    if !is_valid_sha(sha) {
        return Err(format!(
            "Invalid commit SHA '{sha}': expected 7-40 hex characters"
        ));
    }
    let dir = ensure_git_scope(server_directory)?;
    let sha_trim = sha.trim();
    if files.is_empty() {
        let ok = rollback_to_sha(&dir, sha_trim)?;
        if !ok {
            return Err(format!("git reset --hard {sha_trim} failed"));
        }
        return Ok(Vec::new());
    }

    let mut restored = Vec::new();
    for rel in files {
        let rel_norm = rel.replace('\\', "/");
        let in_commit = Command::new("git")
            .args(["cat-file", "-e", &format!("{sha_trim}:{rel_norm}")])
            .current_dir(&dir)
            .output()
            .is_ok_and(|o| o.status.success());

        if in_commit {
            let co = Command::new("git")
                .args(["checkout", sha_trim, "--", &rel_norm])
                .current_dir(&dir)
                .output()
                .map_err(|e| format!("Failed restoring {rel_norm}: {e}"))?;
            if !co.status.success() {
                return Err(format!(
                    "Failed restoring {rel_norm}: {}",
                    String::from_utf8_lossy(&co.stderr)
                ));
            }
            restored.push(rel_norm);
        } else if let Ok(scoped) = crate::filesystem::ensure_scoped_allow_missing(&dir, &rel_norm) {
            if scoped.is_file() {
                let _ = std::fs::remove_file(&scoped);
            }
            restored.push(rel_norm);
        }
    }
    Ok(restored)
}

pub fn git_log(server_directory: &Path, limit: usize) -> Result<Vec<String>, String> {
    let dir = ensure_git_scope(server_directory)?;
    let max_count = limit.clamp(1, 1000);
    let out = Command::new("git")
        .args(["log", "--oneline", &format!("--max-count={max_count}")])
        .current_dir(&dir)
        .output()
        .map_err(|e| format!("Failed to get git log: {e}"))?;
    if !out.status.success() {
        return Err(format!(
            "Failed to get git log: {}",
            String::from_utf8_lossy(&out.stderr)
        ));
    }
    Ok(String::from_utf8_lossy(&out.stdout)
        .lines()
        .map(ToOwned::to_owned)
        .collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_hex_shas_only() {
        assert!(is_valid_sha("abcdef0"));
        assert!(is_valid_sha(&"a".repeat(40)));
        assert!(!is_valid_sha("abc"));
        assert!(!is_valid_sha(&"a".repeat(41)));
        assert!(!is_valid_sha("--hard"));
        assert!(!is_valid_sha("HEAD~1"));
        assert!(!is_valid_sha(""));
    }

    #[test]
    fn rejects_empty_server_dir() {
        assert!(ensure_git_scope(Path::new("")).is_err());
    }
}
