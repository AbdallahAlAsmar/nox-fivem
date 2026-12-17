"""Shared CC0 PBR Material, Alpha Leaf-Card & EEVEE Studio Render Library.

Used by both `noxes_sand3d_worker.py` and `noxes_asset_worker.py` so every
exported FiveM `.glb` carries real UV-mapped PBR albedo/normal/roughness maps,
alpha-cutout foliage cards (not flat ovals), and EEVEE studio previews.
"""

from __future__ import annotations

import glob
import math
import os
from typing import Iterable, Optional, Tuple

import bpy
import numpy as np
from mathutils import Vector

PBR_ROOT_CANDIDATES = (
    os.environ.get("NOXES_PBR_LIBRARY", ""),
    "/opt/noxes/pbr-library",
    r"D:\NoxesTools\pbr-library",
)

MATERIAL_FOLDER_MAP = {
    "metal": "metal",
    "steel": "metal",
    "brushed_steel": "metal",
    "gunmetal": "metal",
    "chrome": "metal",
    "brass": "metal",
    "aluminium": "metal",
    "copper": "metal",
    "painted_metal": "metal",
    "car_metal": "metal",
    "wood": "wood",
    "oak": "wood",
    "walnut": "wood",
    "pine": "wood",
    "birch": "wood",
    "bark": "wood",
    "terracotta": "terracotta",
    "clay": "terracotta",
    "ceramic": "terracotta",
    "soil": "soil",
    "ground": "soil",
    "dirt": "soil",
    "rock": "soil",
    "plastic": "plastic",
    "polymer": "plastic",
    "glossy_plastic": "plastic",
    "rubber": "plastic",
    "fabric": "fabric",
    "cloth": "fabric",
    "burlap": "fabric",
    "velvet": "fabric",
    "leather": "fabric",
}


def find_pbr_root() -> Optional[str]:
    for c in PBR_ROOT_CANDIDATES:
        if c and os.path.isdir(c):
            return c
    return None


def find_hdri_path() -> Optional[str]:
    root = find_pbr_root()
    if not root:
        return None
    hdri_dir = os.path.join(root, "hdri")
    if not os.path.isdir(hdri_dir):
        return None
    for ext in ("*.hdr", "*.exr"):
        matches = sorted(glob.glob(os.path.join(hdri_dir, ext)))
        if matches:
            return matches[0]
    return None


def _find_map(folder: str, suffix: str) -> Optional[str]:
    for pattern in (f"*_{suffix}.jpg", f"*_{suffix}.png", f"*_{suffix.lower()}.jpg", f"*_{suffix.lower()}.png"):
        hits = sorted(glob.glob(os.path.join(folder, pattern)))
        if hits:
            return hits[0]
    return None


def ensure_uvs(obj: bpy.types.Object) -> None:
    """Create clean Smart UV Project coordinates if a mesh lacks UVs."""
    if obj.type != "MESH" or not obj.data or obj.data.uv_layers:
        return
    try:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.mode_set(mode="EDIT")
        bpy.ops.mesh.select_all(action="SELECT")
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
        bpy.ops.object.mode_set(mode="OBJECT")
    except Exception:
        try:
            if bpy.context.mode != "OBJECT":
                bpy.ops.object.mode_set(mode="OBJECT")
        except Exception:
            pass


def _load_image(path: str, colorspace: str = "sRGB") -> Optional[bpy.types.Image]:
    if not path or not os.path.exists(path):
        return None
    img = bpy.data.images.load(path, check_existing=True)
    try:
        img.colorspace_settings.name = colorspace
    except Exception:
        pass
    return img


def apply_cc0_pbr_to_material(
    mat: bpy.types.Material,
    tag: str,
    tint_rgb: Optional[Tuple[float, float, float]] = None,
    tint_mix: float = 0.45,
    uv_scale: float = 2.0,
    roughness_bias: Optional[float] = None,
    metallic_override: Optional[float] = None,
) -> bool:
    """Attach cached CC0 1K PBR maps (Color/NormalGL/Roughness/Metalness) to `mat`."""
    root = find_pbr_root()
    if not root:
        return False

    key = tag.strip().lower().replace(" ", "_")
    folder_name = MATERIAL_FOLDER_MAP.get(key)
    if not folder_name:
        for token, mapped in MATERIAL_FOLDER_MAP.items():
            if token in key:
                folder_name = mapped
                break
    if not folder_name:
        return False

    folder = os.path.join(root, folder_name)
    if not os.path.isdir(folder):
        return False

    color_path = _find_map(folder, "Color")
    normal_path = _find_map(folder, "NormalGL")
    rough_path = _find_map(folder, "Roughness")
    metal_path = _find_map(folder, "Metalness")
    if not (color_path or normal_path or rough_path):
        return False

    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    if not bsdf:
        return False

    # Avoid duplicating image nodes if already wired
    if any(n.type == "TEX_IMAGE" for n in nt.nodes):
        return True

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    tex_coord.location = (-850, 0)
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.location = (-660, 0)
    mapping.inputs["Scale"].default_value = (uv_scale, uv_scale, uv_scale)
    nt.links.new(tex_coord.outputs["UV"], mapping.inputs["Vector"])

    if color_path:
        col_img = _load_image(color_path, "sRGB")
        if col_img:
            col_node = nt.nodes.new("ShaderNodeTexImage")
            col_node.image = col_img
            col_node.location = (-420, 260)
            nt.links.new(mapping.outputs["Vector"], col_node.inputs["Vector"])
            if tint_rgb is not None:
                mix = nt.nodes.new("ShaderNodeMix")
                mix.data_type = "RGBA"
                mix.blend_type = "MULTIPLY"
                mix.location = (-160, 260)
                mix.inputs["Factor"].default_value = max(0.0, min(1.0, tint_mix))
                mix.inputs[7].default_value = (*tint_rgb, 1.0)
                nt.links.new(col_node.outputs["Color"], mix.inputs[6])
                nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
                mat.diffuse_color = (*tint_rgb, 1.0)
            else:
                nt.links.new(col_node.outputs["Color"], bsdf.inputs["Base Color"])

    if rough_path:
        r_img = _load_image(rough_path, "Non-Color")
        if r_img:
            r_node = nt.nodes.new("ShaderNodeTexImage")
            r_node.image = r_img
            r_node.location = (-420, -20)
            nt.links.new(mapping.outputs["Vector"], r_node.inputs["Vector"])
            if roughness_bias is not None:
                math_n = nt.nodes.new("ShaderNodeMath")
                math_n.operation = "MULTIPLY_ADD"
                math_n.location = (-160, -20)
                math_n.inputs[1].default_value = 0.65
                math_n.inputs[2].default_value = max(0.0, min(1.0, roughness_bias * 0.35))
                nt.links.new(r_node.outputs["Color"], math_n.inputs[0])
                nt.links.new(math_n.outputs["Value"], bsdf.inputs["Roughness"])
            else:
                nt.links.new(r_node.outputs["Color"], bsdf.inputs["Roughness"])

    if metal_path and metallic_override is None:
        m_img = _load_image(metal_path, "Non-Color")
        if m_img:
            m_node = nt.nodes.new("ShaderNodeTexImage")
            m_node.image = m_img
            m_node.location = (-420, -280)
            nt.links.new(mapping.outputs["Vector"], m_node.inputs["Vector"])
            nt.links.new(m_node.outputs["Color"], bsdf.inputs["Metallic"])
    elif metallic_override is not None:
        bsdf.inputs["Metallic"].default_value = metallic_override

    if normal_path:
        n_img = _load_image(normal_path, "Non-Color")
        if n_img:
            n_node = nt.nodes.new("ShaderNodeTexImage")
            n_node.image = n_img
            n_node.location = (-420, -540)
            nt.links.new(mapping.outputs["Vector"], n_node.inputs["Vector"])
            nmap = nt.nodes.new("ShaderNodeNormalMap")
            nmap.location = (-160, -540)
            nmap.inputs["Strength"].default_value = 0.75
            nt.links.new(n_node.outputs["Color"], nmap.inputs["Color"])
            nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return True


def enrich_scene_materials_with_cc0_pbr(objects: Optional[Iterable[bpy.types.Object]] = None) -> int:
    """Apply CC0 PBR maps to untextured materials across scene meshes and ensure UVs."""
    targets = list(objects) if objects is not None else [o for o in bpy.data.objects if o.type == "MESH"]
    enriched = 0
    seen_mats = set()
    for obj in targets:
        if obj.type != "MESH":
            continue
        ensure_uvs(obj)
        for mat in obj.data.materials:
            if not mat or mat.name in seen_mats:
                continue
            seen_mats.add(mat.name)
            bsdf = mat.node_tree.nodes.get("Principled BSDF") if mat.use_nodes and mat.node_tree else None
            tint = tuple(bsdf.inputs["Base Color"].default_value[:3]) if bsdf else tuple(mat.diffuse_color[:3])
            metallic = float(bsdf.inputs["Metallic"].default_value) if bsdf else float(mat.metallic)
            roughness = float(bsdf.inputs["Roughness"].default_value) if bsdf else float(mat.roughness)
            if apply_cc0_pbr_to_material(
                mat,
                mat.name,
                tint_rgb=tint,
                tint_mix=0.90,
                uv_scale=2.5,
                roughness_bias=roughness,
                metallic_override=metallic if metallic > 0.05 else None,
            ):
                enriched += 1
    return enriched


def ensure_leaf_card_textures(out_dir: str, px: int = 512) -> Tuple[str, str, str]:
    """Generate a high-detail 7-leaflet serrated cannabis fan-leaf RGBA + normal + roughness set."""
    os.makedirs(out_dir, exist_ok=True)
    albedo_p = os.path.join(out_dir, "noxes_leaf_card_albedo.png")
    normal_p = os.path.join(out_dir, "noxes_leaf_card_normal.png")
    rough_p = os.path.join(out_dir, "noxes_leaf_card_roughness.png")
    if os.path.exists(albedo_p) and os.path.exists(normal_p) and os.path.exists(rough_p):
        return albedo_p, normal_p, rough_p

    yy, xx = np.mgrid[0:px, 0:px].astype(np.float32)
    # Normalized space: stem base at (0.5, 0.08), leaflets radiate upward (+Y)
    u = (xx / (px - 1)) * 2.0 - 1.0  # -1..1
    v = (yy / (px - 1)) * 1.15 - 0.12  # -0.12..1.03

    alpha = np.zeros((px, px), dtype=np.float32)
    vein_mask = np.zeros((px, px), dtype=np.float32)
    blade_t = np.zeros((px, px), dtype=np.float32)

    # 7 radiating leaflets: (angle_deg, length, width)
    leaflets = [
        (0.0, 0.88, 0.135),
        (30.0, 0.78, 0.120),
        (-30.0, 0.78, 0.120),
        (60.0, 0.58, 0.095),
        (-60.0, 0.58, 0.095),
        (92.0, 0.36, 0.068),
        (-92.0, 0.36, 0.068),
    ]

    for ang_deg, length, width in leaflets:
        rad = math.radians(ang_deg)
        ca, sa = math.cos(rad), math.sin(rad)
        # Rotate (u, v) into leaflet local coords: along=t, perp=s
        t = (-u * sa + v * ca) / max(length, 1e-4)
        s = (u * ca + v * sa) / max(width, 1e-4)
        # Tapered lance profile + sawtooth serration along margin
        in_len = (t >= 0.03) & (t <= 1.0)
        envelope = np.sin(np.clip(t, 0.0, 1.0) * math.pi) ** 0.72
        serration = 1.0 + 0.14 * np.sin(t * 44.0) * np.clip(1.0 - t, 0.15, 1.0)
        half_w = np.clip(envelope * serration, 0.0, 1.5)
        inside = in_len & (np.abs(s) <= half_w)

        # Midrib + herringbone lateral veins
        midrib = in_len & (np.abs(s) <= 0.065 * (1.0 - 0.6 * np.clip(t, 0.0, 1.0)))
        lat_phase = np.abs(np.sin((t - np.abs(s) * 0.24) * 38.0))
        lat_vein = inside & (lat_phase > 0.94) & (t > 0.1) & (t < 0.92)

        alpha = np.where(inside, 1.0, alpha)
        vein_mask = np.where(midrib, 1.0, np.where(lat_vein, np.maximum(vein_mask, 0.65), vein_mask))
        blade_t = np.where(inside, np.maximum(blade_t, np.clip(t, 0.0, 1.0)), blade_t)

    # Central petiole stem at base
    stem = (v >= -0.10) & (v <= 0.06) & (np.abs(u) <= 0.022)
    alpha = np.where(stem, 1.0, alpha)

    # Rich chlorophyll gradient + lighter veins
    r = 0.13 + 0.09 * blade_t + 0.16 * vein_mask
    g = 0.30 + 0.15 * blade_t + 0.20 * vein_mask
    b = 0.08 + 0.04 * blade_t + 0.06 * vein_mask
    rgba = np.stack([np.clip(r, 0, 1), np.clip(g, 0, 1), np.clip(b, 0, 1), alpha], axis=-1).astype(np.float32)

    # Normal map from vein height gradient
    height = vein_mask * 0.8 + alpha * 0.2
    dy, dx = np.gradient(height)
    nx = np.clip(-dx * 2.2 * 0.5 + 0.5, 0.0, 1.0)
    ny = np.clip(-dy * 2.2 * 0.5 + 0.5, 0.0, 1.0)
    nz = np.ones_like(nx) * 0.95
    norm_rgba = np.stack([nx, ny, nz, np.ones_like(nx)], axis=-1).astype(np.float32)

    # Waxy leaf roughness (glossy cuticle ~0.40, veins ~0.58)
    rough = np.clip(0.40 + 0.18 * vein_mask + 0.05 * blade_t, 0.25, 0.85)
    rough_rgba = np.stack([rough, rough, rough, np.ones_like(rough)], axis=-1).astype(np.float32)

    for name, path, data, cs in [
        ("leaf_alb", albedo_p, rgba, "sRGB"),
        ("leaf_nrm", normal_p, norm_rgba, "Non-Color"),
        ("leaf_rgh", rough_p, rough_rgba, "Non-Color"),
    ]:
        img = bpy.data.images.new(name, width=px, height=px, alpha=(data is rgba))
        try:
            img.colorspace_settings.name = cs
        except Exception:
            pass
        img.pixels.foreach_set(data.ravel())
        img.filepath_raw = path
        img.file_format = "PNG"
        img.save()

    return albedo_p, normal_p, rough_p


def make_leaf_card_material(name: str, tex_dir: str) -> bpy.types.Material:
    """Create an alpha-clipped PBR botanical leaf-card material for glTF & EEVEE."""
    existing = bpy.data.materials.get(name)
    if existing:
        return existing
    albedo_p, normal_p, rough_p = ensure_leaf_card_textures(tex_dir, px=512)
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = False
    if hasattr(mat, "blend_method"):
        mat.blend_method = "CLIP"
    if hasattr(mat, "alpha_threshold"):
        mat.alpha_threshold = 0.45

    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    alb_img = _load_image(albedo_p, "sRGB")
    nrm_img = _load_image(normal_p, "Non-Color")
    rgh_img = _load_image(rough_p, "Non-Color")

    if bsdf and alb_img:
        alb_node = nt.nodes.new("ShaderNodeTexImage")
        alb_node.image = alb_img
        alb_node.location = (-360, 220)
        nt.links.new(alb_node.outputs["Color"], bsdf.inputs["Base Color"])
        nt.links.new(alb_node.outputs["Alpha"], bsdf.inputs["Alpha"])

    if bsdf and rgh_img:
        rgh_node = nt.nodes.new("ShaderNodeTexImage")
        rgh_node.image = rgh_img
        rgh_node.location = (-360, -40)
        nt.links.new(rgh_node.outputs["Color"], bsdf.inputs["Roughness"])

    if bsdf and nrm_img:
        nrm_node = nt.nodes.new("ShaderNodeTexImage")
        nrm_node.image = nrm_img
        nrm_node.location = (-360, -300)
        nmap = nt.nodes.new("ShaderNodeNormalMap")
        nmap.location = (-130, -300)
        nmap.inputs["Strength"].default_value = 0.6
        nt.links.new(nrm_node.outputs["Color"], nmap.inputs["Color"])
        nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    return mat


def create_leaf_card_mesh(name: str, length: float, width: float, arch: float = 0.025) -> bpy.types.Object:
    """Create a 4x4 arched quad card with 0..1 UVs (units in current scene units)."""
    mesh = bpy.data.meshes.new(name)
    nx, ny = 4, 4
    verts = []
    uvs = []
    faces = []
    for iy in range(ny + 1):
        v = iy / ny
        for ix in range(nx + 1):
            u = ix / nx
            x = (u - 0.5) * width
            y = v * length
            # Gentle natural arch + slight V-cupping along midrib
            z = math.sin(v * math.pi) * arch + abs(u - 0.5) * arch * 0.45 - (v * v) * arch * 0.65
            verts.append((x, y, z))
            uvs.append((u, v))
    for iy in range(ny):
        for ix in range(nx):
            i0 = iy * (nx + 1) + ix
            i1 = i0 + 1
            i2 = i1 + (nx + 1)
            i3 = i0 + (nx + 1)
            faces.append((i0, i1, i2, i3))

    mesh.from_pydata(verts, [], faces)
    uv_layer = mesh.uv_layers.new(name="UVMap")
    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            v_idx = mesh.loops[loop_idx].vertex_index
            uv_layer.data[loop_idx].uv = uvs[v_idx]
    for p in mesh.polygons:
        p.use_smooth = True
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def render_eevee_studio_views(
    out_hero_png: str,
    out_front_png: Optional[str] = None,
    size: int = 512,
) -> None:
    """Render 3/4 hero + optional front orthographic/perspective PNG using EEVEE + Studio HDRI."""
    scene = bpy.context.scene
    for engine in ("BLENDER_EEVEE_NEXT", "BLENDER_EEVEE", "BLENDER_WORKBENCH"):
        try:
            scene.render.engine = engine
            break
        except Exception:
            continue

    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.exposure = 0.25
    if hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 16

    # World HDRI / studio ambient
    if not scene.world:
        scene.world = bpy.data.worlds.new("NoxesStudioWorld")
    scene.world.use_nodes = True
    w_nodes = scene.world.node_tree.nodes
    w_links = scene.world.node_tree.links
    bg = w_nodes.get("Background")
    hdri_path = find_hdri_path()
    if bg and hdri_path and not any(n.type == "TEX_ENVIRONMENT" for n in w_nodes):
        env_img = _load_image(hdri_path, "Linear")
        if env_img:
            env = w_nodes.new("ShaderNodeTexEnvironment")
            env.image = env_img
            env.location = (-300, 0)
            w_links.new(env.outputs["Color"], bg.inputs["Color"])
            bg.inputs["Strength"].default_value = 0.85
    elif bg:
        bg.inputs["Color"].default_value = (0.14, 0.15, 0.17, 1.0)
        bg.inputs["Strength"].default_value = 0.7

    # Compute mesh bounding box
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        for c in obj.bound_box:
            wc = obj.matrix_world @ Vector(c)
            mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
    center = (mins + maxs) * 0.5
    radius = max((maxs - mins).length * 0.5, 0.05)
    dist = radius * 2.85

    # Clean 3-point area lights scaled to object radius
    lights_added = []
    for l_name, pos_offset, energy_scale, color in [
        ("NoxesKeyLight", (dist * 1.1, -dist * 1.2, dist * 1.1), 18.0, (1.0, 0.98, 0.94)),
        ("NoxesFillLight", (-dist * 1.3, -dist * 0.7, dist * 0.5), 7.5, (0.78, 0.86, 1.0)),
        ("NoxesRimLight", (-dist * 0.4, dist * 1.3, dist * 0.9), 11.0, (1.0, 0.95, 0.90)),
    ]:
        if bpy.data.objects.get(l_name):
            continue
        ld = bpy.data.lights.new(l_name, type="AREA")
        ld.size = radius * 1.8
        ld.energy = energy_scale * max(radius * radius, 0.25)
        ld.color = color
        lo = bpy.data.objects.new(l_name, ld)
        lo.location = center + Vector(pos_offset)
        lo.rotation_euler = (center - lo.location).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(lo)
        lights_added.append(lo)

    cam_data = bpy.data.cameras.new("NoxesPreviewCam")
    cam_data.lens = 50.0
    cam_data.clip_start = max(0.01, dist * 0.005)
    cam_data.clip_end = max(10000.0, dist * 12.0)
    cam = bpy.data.objects.new("NoxesPreviewCam", cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam

    # 1. 3/4 Hero view
    cam.location = center + Vector((dist * 0.72, -dist * 0.78, dist * 0.42))
    cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = out_hero_png
    bpy.ops.render.render(write_still=True)

    # 2. Optional Front/Profile inspection view
    if out_front_png:
        cam.location = center + Vector((0.0, -dist * 1.05, dist * 0.14))
        cam.rotation_euler = (center - cam.location).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = out_front_png
        bpy.ops.render.render(write_still=True)

    # Remove temporary lights & camera so scene stays clean
    bpy.data.objects.remove(cam, do_unlink=True)
    for lo in lights_added:
        bpy.data.objects.remove(lo, do_unlink=True)
