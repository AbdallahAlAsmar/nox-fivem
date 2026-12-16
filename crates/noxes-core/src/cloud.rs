use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum ComputeTarget {
    CloudCpu,
    CloudFxServer,
    CloudBlender,
    CloudGpu3d,
    LocalOptional,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub enum CloudJobKind {
    #[serde(rename = "verify.bundle")]
    VerifyBundle,
    #[serde(rename = "sandbox.boot")]
    SandboxBoot,
    #[serde(rename = "sandbox.test")]
    SandboxTest,
    #[serde(rename = "sandbox.fuzz")]
    SandboxFuzz,
    #[serde(rename = "nui.verify")]
    NuiVerify,
    #[serde(rename = "blender.prop")]
    BlenderProp,
    #[serde(rename = "blender.weapon_skin")]
    BlenderWeaponSkin,
    #[serde(rename = "blender.weapon")]
    BlenderWeapon,
    #[serde(rename = "blender.vehicle")]
    BlenderVehicle,
    #[serde(rename = "blender.icon")]
    BlenderIcon,
    #[serde(rename = "asset3d.generate")]
    Asset3dGenerate,
    #[serde(rename = "asset3d.multiview")]
    Asset3dMultiview,
    #[serde(rename = "map.export_cwproj")]
    MapExportCwproj,
    #[serde(rename = "map.validate_ymap")]
    MapValidateYmap,
    #[serde(rename = "rea.inspect")]
    ReaInspect,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum CloudJobStatus {
    Queued,
    Running,
    Succeeded,
    Failed,
    Cancelled,
    BlockedPolicy,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloudJobRequest {
    pub job_id: String,
    pub server_id: String,
    pub kind: CloudJobKind,
    pub target: ComputeTarget,
    pub payload: serde_json::Value,
    #[serde(default)]
    pub max_cost_usd: Option<f64>,
}
