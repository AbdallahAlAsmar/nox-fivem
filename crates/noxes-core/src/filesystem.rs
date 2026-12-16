use serde::{Deserialize, Serialize};
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ScopedFileEntry {
    pub name: String,
    pub path: String,
    pub is_directory: bool,
    pub size: u64,
    pub modified_at: i64,
}

fn validate_relative_input(rel_path: &str) -> Result<String, String> {
    let trimmed = rel_path.trim();
    if trimmed.is_empty() {
        return Err("Empty path is not allowed".to_string());
    }
    let looks_absolute = trimmed.starts_with('/')
        || trimmed.starts_with('\\')
        || (trimmed.len() >= 2 && trimmed.as_bytes()[1] == b':');
    if looks_absolute {
        return Err(format!("Absolute paths are not allowed: {trimmed}"));
    }

    let normalized = trimmed.replace('\\', "/");
    for seg in normalized.split('/') {
        if seg == ".." {
            return Err(format!("Path traversal segment '..' rejected: {trimmed}"));
        }
    }
    // Double check with Rust's component parser as well.
    for comp in Path::new(&normalized).components() {
        if matches!(comp, Component::ParentDir | Component::Prefix(_) | Component::RootDir) {
            return Err(format!("Unsafe path component rejected: {trimmed}"));
        }
    }
    Ok(normalized)
}

fn verify_ancestor_within_base(base: &Path, target: &Path) -> Result<PathBuf, String> {
    let canonical_base = dunce::canonicalize(base)
        .map_err(|e| format!("Invalid base path {}: {e}", base.display()))?;

    let mut probe = target.to_path_buf();
    while !probe.exists() {
        match probe.parent() {
            Some(parent) => probe = parent.to_path_buf(),
            None => return Err("Invalid target path: no existing ancestor".to_string()),
        }
    }

    let canonical_probe = dunce::canonicalize(&probe)
        .map_err(|e| format!("Invalid target path {}: {e}", probe.display()))?;
    if !canonical_probe.starts_with(&canonical_base) {
        return Err(format!(
            "Path traversal detected outside root {}",
            canonical_base.display()
        ));
    }
    Ok(target.to_path_buf())
}

/// Validates that `rel_path` stays strictly inside `root` and resolves to an
/// existing path (following symlinks/junctions before prefix checking).
pub fn ensure_scoped(root: &Path, rel_path: &str) -> Result<PathBuf, String> {
    let joined = ensure_scoped_allow_missing(root, rel_path)?;
    if !joined.exists() {
        return Err(format!("Path does not exist: {rel_path}"));
    }
    let canonical_base = dunce::canonicalize(root)
        .map_err(|e| format!("Invalid base path {}: {e}", root.display()))?;
    let canonical_target = dunce::canonicalize(&joined)
        .map_err(|e| format!("Failed to resolve path {}: {e}", joined.display()))?;
    if !canonical_target.starts_with(&canonical_base) {
        return Err("Path traversal detected via symlink".to_string());
    }
    Ok(canonical_target)
}

/// Validates that `rel_path` stays strictly inside `root` even if the final
/// file/directory has not been created yet (used by applyPatch and staging).
pub fn ensure_scoped_allow_missing(root: &Path, rel_path: &str) -> Result<PathBuf, String> {
    let normalized = validate_relative_input(rel_path)?;
    let joined = if normalized == "." || normalized == "./" {
        root.to_path_buf()
    } else {
        root.join(&normalized)
    };
    verify_ancestor_within_base(root, &joined)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn temp_root() -> PathBuf {
        let dir = std::env::temp_dir().join(format!("noxes-fs-test-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(dir.join("resources/demo")).expect("create test root");
        fs::write(dir.join("resources/demo/fxmanifest.lua"), "fx_version 'cerulean'").unwrap();
        dir
    }

    #[test]
    fn rejects_absolute_and_traversal_paths() {
        let root = temp_root();
        assert!(ensure_scoped_allow_missing(&root, "C:\\Windows\\System32").is_err());
        assert!(ensure_scoped_allow_missing(&root, "/etc/passwd").is_err());
        assert!(ensure_scoped_allow_missing(&root, "\\\\server\\share").is_err());
        assert!(ensure_scoped_allow_missing(&root, "../secret.txt").is_err());
        assert!(ensure_scoped_allow_missing(&root, "resources/../config.lua").is_err());
        assert!(ensure_scoped_allow_missing(&root, "resources\\..\\..\\secret").is_err());
        assert!(ensure_scoped_allow_missing(&root, "   ").is_err());
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn accepts_existing_and_new_relative_paths() {
        let root = temp_root();
        let existing = ensure_scoped(&root, "resources/demo/fxmanifest.lua").expect("existing ok");
        assert!(existing.ends_with(Path::new("resources").join("demo").join("fxmanifest.lua")));

        let pending = ensure_scoped_allow_missing(&root, "resources/new_weed/client.lua")
            .expect("missing relative ok");
        assert!(pending.ends_with(Path::new("resources").join("new_weed").join("client.lua")));

        assert!(ensure_scoped(&root, "resources/new_weed/client.lua").is_err());
        let _ = fs::remove_dir_all(&root);
    }
}
