//! Local workspace persistence, FiveM folder scanning, and native OS helpers.

use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LocalServer {
    pub name: String,
    pub path: String,
    pub framework: String,
    pub resources: Vec<String>,
    pub has_server_cfg: bool,
}

#[derive(Debug, Clone)]
pub struct AssetPreviewCard {
    pub name: String,
    pub glb_path: PathBuf,
    pub icon_path: Option<PathBuf>,
    pub glb_summary: String,
    pub version: Option<u32>,
    pub bytes: Option<u64>,
    pub meshes: Option<usize>,
    pub primitives: Option<usize>,
    pub materials: Option<usize>,
}

pub fn data_path() -> PathBuf {
    std::env::var_os("APPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir)
        .join("Noxes")
        .join("rust-servers.json")
}

pub fn load_servers() -> Result<Vec<LocalServer>, String> {
    let path = data_path();
    let data = match std::fs::read(&path) {
        Ok(data) => data,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(error) => return Err(format!("Could not read {}: {error}", path.display())),
    };
    serde_json::from_slice(&data)
        .map_err(|error| format!("Saved workspace data is invalid: {error}"))
}

pub fn save_servers(servers: &[LocalServer]) -> Result<(), String> {
    let path = data_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Could not save workspace: {e}"))?;
    }
    let data = serde_json::to_vec_pretty(servers)
        .map_err(|e| format!("Could not save workspace: {e}"))?;
    std::fs::write(path, data).map_err(|e| format!("Could not save workspace: {e}"))
}

pub fn scan_asset_previews(base: &Path) -> Vec<AssetPreviewCard> {
    let candidate_glb_dirs = [
        base.join("fivem_resource").join("preview_glb"),
        base.join("preview_glb"),
        base.to_path_buf(),
    ];
    let candidate_icon_dirs = [
        base.join("fivem_resource").join("icons"),
        base.join("icons"),
        base.to_path_buf(),
    ];
    let mut cards = Vec::new();
    let mut seen_names = std::collections::HashSet::new();
    for glb_dir in candidate_glb_dirs {
        let Ok(entries) = std::fs::read_dir(&glb_dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let p = entry.path();
            if p.extension().and_then(|e| e.to_str()) != Some("glb") {
                continue;
            }
            let stem = p
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("asset")
                .to_string();
            if !seen_names.insert(stem.clone()) {
                continue;
            }
            let icon_path = candidate_icon_dirs
                .iter()
                .map(|d| d.join(format!("{stem}.png")))
                .find(|c| c.is_file());
            let (glb_summary, version, bytes, meshes, primitives, materials) =
                match noxes_core::inspect_glb(&p) {
                    Ok(s) => (
                        format!("{} meshes · {} mats · {} KB", s.meshes, s.materials, s.bytes / 1024),
                        Some(s.version),
                        Some(s.bytes as u64),
                        Some(s.meshes),
                        Some(s.primitives),
                        Some(s.materials),
                    ),
                    Err(e) => (format!("GLB error: {e}"), None, None, None, None, None),
                };
            cards.push(AssetPreviewCard {
                name: stem,
                glb_path: p,
                icon_path,
                glb_summary,
                version,
                bytes,
                meshes,
                primitives,
                materials,
            });
        }
    }
    cards.sort_by(|a, b| a.name.cmp(&b.name));
    cards
}

pub fn install_asset_to_fivem(
    asset_dir: &Path,
    card: &AssetPreviewCard,
    server_path: &Path,
) -> Result<String, String> {
    let resources_root = [server_path.join("resources"), server_path.join("server-data/resources")]
        .into_iter()
        .find(|p| p.is_dir())
        .ok_or_else(|| "Selected server has no resources/ directory.".to_string())?;

    let safe_name: String = card
        .name
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '_' { c.to_ascii_lowercase() } else { '_' })
        .collect();
    let res_name = if safe_name.starts_with("noxes_") {
        safe_name
    } else {
        format!("noxes_{safe_name}")
    };
    let dest_root = resources_root.join(&res_name);
    let stream_dir = dest_root.join("stream");
    let data_dir = dest_root.join("data");
    let img_dir = dest_root.join("web").join("images");
    std::fs::create_dir_all(&stream_dir).map_err(|e| format!("Failed creating stream/: {e}"))?;
    std::fs::create_dir_all(&img_dir).map_err(|e| format!("Failed creating web/images/: {e}"))?;

    // Copy GLB into stream/
    if card.glb_path.is_file() {
        std::fs::copy(&card.glb_path, stream_dir.join(format!("{}.glb", card.name)))
            .map_err(|e| format!("Failed copying GLB: {e}"))?;
    }
    // Copy icon into web/images/
    if let Some(icon) = &card.icon_path {
        if icon.is_file() {
            let _ = std::fs::copy(icon, img_dir.join(format!("{}.png", card.name)));
        }
    }
    // Copy CodeWalker XMLs if present
    for xml_src in [asset_dir.join("fivem_resource").join("stream_xml"), asset_dir.join("stream_xml")] {
        if let Ok(entries) = std::fs::read_dir(&xml_src) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.extension().and_then(|e| e.to_str()) == Some("xml") {
                    if let Some(fname) = p.file_name() {
                        let _ = std::fs::copy(&p, stream_dir.join(fname));
                    }
                }
            }
        }
    }
    // Copy .meta files if present
    let mut has_weapons_meta = false;
    for meta_src in [asset_dir.join("fivem_resource").join("data"), asset_dir.join("data")] {
        if let Ok(entries) = std::fs::read_dir(&meta_src) {
            for entry in entries.flatten() {
                let p = entry.path();
                if p.extension().and_then(|e| e.to_str()) == Some("meta") {
                    let _ = std::fs::create_dir_all(&data_dir);
                    if let Some(fname) = p.file_name() {
                        if fname.to_string_lossy() == "weapons.meta" {
                            has_weapons_meta = true;
                        }
                        let _ = std::fs::copy(&p, data_dir.join(fname));
                    }
                }
            }
        }
    }
    // Copy or generate fxmanifest.lua
    let manifest_src = [
        asset_dir.join("fivem_resource").join("fxmanifest.lua"),
        asset_dir.join("fxmanifest.lua"),
    ]
    .into_iter()
    .find(|p| p.is_file());
    if let Some(src) = manifest_src {
        let _ = std::fs::copy(src, dest_root.join("fxmanifest.lua"));
    } else {
        let data_block = if has_weapons_meta {
            "\nfiles { 'data/weapons.meta', 'web/images/*.png' }\ndata_file 'WEAPONINFO_FILE' 'data/weapons.meta'\n"
        } else {
            "\nfiles { 'web/images/*.png' }\n"
        };
        let manifest = format!(
            "fx_version 'cerulean'\ngame 'gta5'\n\nauthor 'NOXES Studio'\ndescription 'Installed 3D asset: {}'\nversion '1.0.0'\n{}",
            card.name, data_block
        );
        std::fs::write(dest_root.join("fxmanifest.lua"), manifest)
            .map_err(|e| format!("Failed writing fxmanifest.lua: {e}"))?;
    }

    Ok(format!("Installed '{}' -> {} (add `ensure {}` to server.cfg)", card.name, dest_root.display(), res_name))
}

pub fn inspect_server(path: &Path, cancel: &AtomicBool) -> Result<LocalServer, String> {
    if !path.is_dir() {
        return Err("Choose a folder that still exists and is accessible.".into());
    }
    if cancel.load(Ordering::Relaxed) {
        return Err("Folder scan cancelled.".into());
    }
    let resource_dir = [path.join("resources"), path.join("server-data/resources")]
        .into_iter()
        .find(|p| p.is_dir());
    let cfg_path = [path.join("server.cfg"), path.join("server-data/server.cfg")]
        .into_iter()
        .find(|p| p.is_file());
    if resource_dir.is_none() && cfg_path.is_none() {
        return Err("This folder has no server.cfg or resources directory.".into());
    }
    let mut resources = Vec::new();
    if let Some(dir) = resource_dir.as_ref() {
        let entries = std::fs::read_dir(dir)
            .map_err(|error| format!("Could not read resources folder: {error}"))?;
        for entry in entries {
            if cancel.load(Ordering::Relaxed) {
                return Err("Folder scan cancelled.".into());
            }
            let entry = entry.map_err(|e| format!("Could not inspect resource: {e}"))?;
            if entry
                .file_type()
                .map_err(|e| format!("Could not inspect resource: {e}"))?
                .is_dir()
            {
                if let Some(name) = entry.file_name().to_str() {
                    resources.push(name.to_owned());
                }
            }
        }
        resources.sort_unstable_by_key(|name| name.to_lowercase());
    }
    let has_server_cfg = cfg_path.is_some();
    let cfg = cfg_path
        .map(|p| std::fs::read_to_string(p).map_err(|e| format!("Could not read server.cfg: {e}")))
        .transpose()?
        .unwrap_or_default()
        .to_lowercase();
    let framework = if cfg.contains("qbx_core") {
        "QBox"
    } else if cfg.contains("qb-core") || cfg.contains("qbcore") {
        "QBCore"
    } else if cfg.contains("es_extended") {
        "ESX"
    } else {
        "Custom"
    };
    let name = path
        .file_name()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or("FiveM server")
        .to_owned();
    Ok(LocalServer {
        name,
        path: path.to_string_lossy().into_owned(),
        framework: framework.into(),
        resources,
        has_server_cfg,
    })
}

#[cfg(windows)]
pub fn open_in_explorer(path: &Path) -> Result<(), String> {
    std::process::Command::new("explorer.exe")
        .arg(path)
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Could not open folder in File Explorer: {error}"))
}

#[cfg(not(windows))]
pub fn open_in_explorer(_path: &Path) -> Result<(), String> {
    Err("File Explorer is available in the Windows build.".into())
}

#[cfg(windows)]
pub fn choose_server_folder() -> Result<Option<PathBuf>, String> {
    // Run on a dedicated STA thread so COM never collides with wgpu/DX12's MTA UI thread.
    std::thread::spawn(|| {
        use windows_sys::Win32::System::Com::{
            CoInitializeEx, CoTaskMemFree, CoUninitialize, COINIT_APARTMENTTHREADED,
        };
        use windows_sys::Win32::UI::Shell::{
            SHBrowseForFolderW, SHGetPathFromIDListW, BIF_NEWDIALOGSTYLE, BIF_RETURNONLYFSDIRS,
            BROWSEINFOW,
        };
        unsafe {
            let hr = CoInitializeEx(std::ptr::null(), COINIT_APARTMENTTHREADED as u32);
            let title: Vec<u16> = "Choose the FiveM server data folder"
                .encode_utf16()
                .chain(Some(0))
                .collect();
            let mut display = [0u16; 260];
            let mut info = BROWSEINFOW {
                pszDisplayName: display.as_mut_ptr(),
                lpszTitle: title.as_ptr(),
                ulFlags: BIF_NEWDIALOGSTYLE | BIF_RETURNONLYFSDIRS,
                ..Default::default()
            };
            let pidl = SHBrowseForFolderW(&mut info);
            let res = if pidl.is_null() {
                Ok(None)
            } else {
                let mut buffer = [0u16; 32768];
                let ok = SHGetPathFromIDListW(pidl, buffer.as_mut_ptr());
                CoTaskMemFree(pidl.cast());
                if ok == 0 {
                    Err("Windows could not read that folder path.".into())
                } else {
                    let len = buffer.iter().position(|c| *c == 0).unwrap_or(buffer.len());
                    Ok(Some(PathBuf::from(String::from_utf16_lossy(&buffer[..len]))))
                }
            };
            if hr >= 0 {
                CoUninitialize();
            }
            res
        }
    })
    .join()
    .map_err(|_| "Folder picker thread crashed.".to_string())?
}

#[cfg(not(windows))]
pub fn choose_server_folder() -> Result<Option<PathBuf>, String> {
    Err("The native folder picker is available in the Windows build.".into())
}

#[cfg(windows)]
pub fn system_animations_enabled() -> bool {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPI_GETCLIENTAREAANIMATION,
    };
    let mut enabled = 1u32;
    unsafe {
        SystemParametersInfoW(
            SPI_GETCLIENTAREAANIMATION,
            0,
            (&mut enabled as *mut u32).cast(),
            0,
        );
    }
    enabled != 0
}

#[cfg(not(windows))]
pub fn system_animations_enabled() -> bool {
    true
}
