//! Zero-dependency binary GLB header & JSON chunk inspector for native
//! asset previews inside `noxes-rust-desktop`.

use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GlbSummary {
    pub path: String,
    pub bytes: u64,
    pub version: u32,
    pub meshes: usize,
    pub nodes: usize,
    pub materials: usize,
    pub primitives: usize,
}

const GLTF_MAGIC: u32 = 0x4654_6C67; // "glTF"
const JSON_CHUNK: u32 = 0x4E4F_534A; // "JSON"

pub fn inspect_glb(path: &Path) -> Result<GlbSummary, String> {
    let data = fs::read(path).map_err(|e| format!("Failed reading GLB {}: {e}", path.display()))?;
    if data.len() < 20 {
        return Err("GLB file too small (< 20 bytes)".into());
    }
    let magic = u32::from_le_bytes(data[0..4].try_into().unwrap());
    if magic != GLTF_MAGIC {
        return Err("Invalid GLB magic header (expected glTF)".into());
    }
    let version = u32::from_le_bytes(data[4..8].try_into().unwrap());
    let chunk_len = u32::from_le_bytes(data[12..16].try_into().unwrap()) as usize;
    let chunk_type = u32::from_le_bytes(data[16..20].try_into().unwrap());
    if chunk_type != JSON_CHUNK || 20 + chunk_len > data.len() {
        return Err("GLB missing valid leading JSON chunk".into());
    }

    let json: serde_json::Value = serde_json::from_slice(&data[20..20 + chunk_len])
        .map_err(|e| format!("Invalid GLB JSON chunk: {e}"))?;
    let meshes_arr = json.get("meshes").and_then(|v| v.as_array());
    let primitives = meshes_arr
        .map(|arr| {
            arr.iter()
                .map(|m| m.get("primitives").and_then(|p| p.as_array()).map_or(0, Vec::len))
                .sum()
        })
        .unwrap_or(0);

    Ok(GlbSummary {
        path: path.display().to_string(),
        bytes: data.len() as u64,
        version,
        meshes: meshes_arr.map_or(0, Vec::len),
        nodes: json.get("nodes").and_then(|v| v.as_array()).map_or(0, Vec::len),
        materials: json.get("materials").and_then(|v| v.as_array()).map_or(0, Vec::len),
        primitives,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_real_blender_glb_if_present() {
        let sample = Path::new(r"D:\NoxesTools\demo-weed-pack\preview_glb\prop_noxes_weed_ready.glb");
        if sample.is_file() {
            let s = inspect_glb(sample).expect("Blender GLB should parse cleanly");
            assert_eq!(s.version, 2);
            assert!(s.meshes >= 1);
            assert!(s.bytes > 1000);
        }
    }

    #[test]
    fn rejects_invalid_glb_header() {
        let p = std::env::temp_dir().join("noxes-bad-glb.glb");
        fs::write(&p, b"not-a-glb-file-at-all-12345").unwrap();
        assert!(inspect_glb(&p).is_err());
        let _ = fs::remove_file(&p);
    }
}
