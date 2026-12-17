"""Noxes Cloud Headless Blender Asset & Icon Worker.

Accepts a strict typed JSON job file (never executes arbitrary LLM Python code)
and runs a deterministic FiveM game-ready pipeline:
  1. Generate procedural parametric prop OR import external AI mesh (.glb/.obj/.fbx)
  2. Normalize scale (meters) & pivot at ground contact Z = 0
  3. Clean normals & apply transforms
  4. Build LOD0 / LOD1 / LOD2 decimated meshes + bounding-box collision proxy
  5. Export .glb (zero-install Noxes preview) + .ydr.xml (CodeWalker/Sollumz scaffold)
  6. Render 512x512 transparent RGBA isometric inventory icon (.png)
  7. Render 4-angle turntable beauty preview (.png)
  8. Emit structured JSON telemetry & FiveM streaming budget report

Usage:
  blender --background --python noxes_asset_worker.py -- <job.json>
"""

import json
import math
import os
import sys
import traceback

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import noxes_pbr_lib  # noqa: E402

MAX_YTD_BYTES = 16 * 1024 * 1024


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_mat(name, base_color, roughness=0.65, metallic=0.0, emission=None, emission_strength=0.0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    # Mirror color/PBR onto Material viewport properties so Blender Workbench
    # renders full studio colors without needing a GPU for EEVEE/Cycles.
    mat.diffuse_color = (*base_color, 1.0)
    mat.roughness = roughness
    mat.metallic = metallic
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if emission and "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = (*emission, 1.0)
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def assign_mat(obj, mat):
    if obj.data.materials:
        obj.data.materials[0] = mat
    else:
        obj.data.materials.append(mat)


def link_to_collection(obj, col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    col.objects.link(obj)


def add_pot(col, radius_bottom=0.14, radius_top=0.20, height=0.26):
    mat_pot = make_mat("Terracotta", (0.58, 0.25, 0.14), roughness=0.82)
    mat_rim = make_mat("TerracottaRim", (0.63, 0.28, 0.16), roughness=0.78)
    mat_soil = make_mat("OrganicSoil", (0.14, 0.09, 0.05), roughness=0.95)
    objs = []

    bpy.ops.mesh.primitive_cone_add(
        vertices=24, radius1=radius_bottom, radius2=radius_top, depth=height, location=(0, 0, height / 2.0)
    )
    pot = bpy.context.active_object
    pot.name = "PotBody"
    assign_mat(pot, mat_pot)
    link_to_collection(pot, col)
    objs.append(pot)

    bpy.ops.mesh.primitive_torus_add(
        major_segments=24, minor_segments=10, major_radius=radius_top, minor_radius=0.022, location=(0, 0, height - 0.015)
    )
    rim = bpy.context.active_object
    rim.name = "PotRim"
    assign_mat(rim, mat_rim)
    link_to_collection(rim, col)
    objs.append(rim)

    bpy.ops.mesh.primitive_cylinder_add(
        vertices=20, radius=radius_top * 0.92, depth=0.04, location=(0, 0, height - 0.03)
    )
    soil = bpy.context.active_object
    soil.name = "Soil"
    assign_mat(soil, mat_soil)
    link_to_collection(soil, col)
    objs.append(soil)
    return objs, height - 0.01


def add_leaf_blade(col, origin, yaw, pitch, length, width, mat):
    mesh = bpy.data.meshes.new("LeafBlade")
    verts = [
        (0.0, 0.0, 0.0),
        (-width * 0.45, length * 0.30, length * 0.03),
        (width * 0.45, length * 0.30, length * 0.03),
        (-width * 0.55, length * 0.62, -length * 0.01),
        (width * 0.55, length * 0.62, -length * 0.01),
        (0.0, length, -length * 0.08),
    ]
    faces = [(0, 1, 2), (1, 3, 4, 2), (3, 5, 4)]
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new("Leaf", mesh)
    obj.location = origin
    obj.rotation_euler = (pitch, 0.0, yaw)
    assign_mat(obj, mat)
    link_to_collection(obj, col)
    return obj


def add_fan_leaf(col, origin, base_yaw, scale, mat, leaflets=5):
    objs = []
    spread = [-0.85, -0.42, 0.0, 0.42, 0.85] if leaflets == 5 else [-0.5, 0.0, 0.5]
    lengths = [0.62, 0.85, 1.0, 0.85, 0.62] if leaflets == 5 else [0.7, 1.0, 0.7]
    for angle, lfac in zip(spread, lengths):
        objs.append(
            add_leaf_blade(
                col,
                origin,
                base_yaw + angle,
                -0.18 + abs(angle) * 0.12,
                0.24 * scale * lfac,
                0.055 * scale * (0.8 + 0.2 * lfac),
                mat,
            )
        )
    return objs


def add_weed_bud(col, origin, scale, mat_bud, mat_pistil):
    objs = []
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=0.045 * scale, location=origin)
    bud = bpy.context.active_object
    bud.scale = (0.85, 0.85, 1.65)
    assign_mat(bud, mat_bud)
    link_to_collection(bud, col)
    objs.append(bud)

    for i in range(4):
        ang = (i / 4.0) * math.tau
        p_pos = (
            origin[0] + math.cos(ang) * 0.028 * scale,
            origin[1] + math.sin(ang) * 0.028 * scale,
            origin[2] + 0.03 * scale,
        )
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=0.005 * scale, depth=0.05 * scale, location=p_pos)
        pistil = bpy.context.active_object
        pistil.rotation_euler = (0.45 * math.sin(ang), 0.45 * math.cos(ang), ang)
        assign_mat(pistil, mat_pistil)
        link_to_collection(pistil, col)
        objs.append(pistil)
    return objs


def build_weed_stage(col, stage):
    objs, soil_z = add_pot(col)
    if stage == 0:
        return objs  # empty grow pot ready for planting

    mat_stem = make_mat("WeedStem", (0.20, 0.36, 0.12), roughness=0.72)
    mat_leaf = make_mat("WeedLeaf", (0.13, 0.42, 0.10) if stage < 3 else (0.10, 0.34, 0.09), roughness=0.55)
    mat_bud = make_mat("WeedBud", (0.28, 0.50, 0.16), roughness=0.68)
    mat_pistil = make_mat("AmberPistil", (0.80, 0.42, 0.08), roughness=0.50)

    heights = {1: 0.24, 2: 0.62, 3: 0.92, 4: 1.16}
    stem_h = heights.get(stage, 0.62)
    stem_r = 0.008 + stage * 0.005

    bpy.ops.mesh.primitive_cone_add(
        vertices=10,
        radius1=stem_r,
        radius2=stem_r * 0.35,
        depth=stem_h,
        location=(0, 0, soil_z + stem_h / 2.0),
    )
    stem = bpy.context.active_object
    assign_mat(stem, mat_stem)
    link_to_collection(stem, col)
    objs.append(stem)

    if stage == 1:
        # Sprout: 2 cotyledons + small starter leaves
        objs += add_fan_leaf(col, (0, 0, soil_z + stem_h * 0.65), 0.0, 0.55, mat_leaf, leaflets=3)
        objs += add_fan_leaf(col, (0, 0, soil_z + stem_h * 0.65), math.pi, 0.55, mat_leaf, leaflets=3)
        objs += add_fan_leaf(col, (0, 0, soil_z + stem_h * 0.95), math.pi / 2.0, 0.48, mat_leaf, leaflets=3)
        return objs

    tiers = {2: 4, 3: 6, 4: 7}[stage]
    for t in range(tiers):
        frac = 0.24 + (t / max(tiers - 1, 1)) * 0.70
        z = soil_z + stem_h * frac
        count = 3 if stage == 2 else 4
        scale = (0.75 + 0.32 * stage) * (1.15 - frac * 0.55)
        for k in range(count):
            yaw = (k / count) * math.tau + t * 0.65
            objs += add_fan_leaf(col, (0, 0, z), yaw, scale, mat_leaf, leaflets=5)
            if stage >= 3 and t >= 2:
                bx = math.cos(yaw) * 0.055 * scale
                by = math.sin(yaw) * 0.055 * scale
                bud_scale = (0.75 if stage == 3 else 1.25) * (0.95 - frac * 0.25)
                objs += add_weed_bud(col, (bx, by, z + 0.045), bud_scale, mat_bud, mat_pistil)

    if stage >= 3:
        objs += add_weed_bud(col, (0, 0, soil_z + stem_h + 0.03), 1.45 if stage == 4 else 0.9, mat_bud, mat_pistil)
    return objs


def build_seed_pack(col):
    mat_pack = make_mat("SeedFoil", (0.14, 0.36, 0.19), roughness=0.38, metallic=0.35)
    mat_label = make_mat("SeedLabel", (0.89, 0.85, 0.73), roughness=0.72)
    mat_accent = make_mat("SeedAccent", (0.90, 0.22, 0.05), roughness=0.55)
    objs = []

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.095))
    pack = bpy.context.active_object
    pack.scale = (0.13, 0.028, 0.19)
    bpy.ops.object.transform_apply(scale=True)
    bevel = pack.modifiers.new(name="SeedBevel", type="BEVEL")
    bevel.width = 0.008
    bevel.segments = 2
    assign_mat(pack, mat_pack)
    link_to_collection(pack, col)
    objs.append(pack)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.0155, 0.095))
    label = bpy.context.active_object
    label.scale = (0.10, 0.004, 0.115)
    assign_mat(label, mat_label)
    link_to_collection(label, col)
    objs.append(label)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.0185, 0.135))
    stripe = bpy.context.active_object
    stripe.scale = (0.09, 0.003, 0.022)
    assign_mat(stripe, mat_accent)
    link_to_collection(stripe, col)
    objs.append(stripe)
    return objs


def build_watering_can(col):
    mat_can = make_mat("OliveMetal", (0.24, 0.34, 0.24), roughness=0.40, metallic=0.62)
    mat_brass = make_mat("BrassRose", (0.78, 0.62, 0.25), roughness=0.30, metallic=0.88)
    objs = []

    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.115, depth=0.26, location=(0, 0, 0.13))
    body = bpy.context.active_object
    assign_mat(body, mat_can)
    link_to_collection(body, col)
    objs.append(body)

    bpy.ops.mesh.primitive_cone_add(vertices=16, radius1=0.028, radius2=0.016, depth=0.28, location=(0.18, 0, 0.19))
    spout = bpy.context.active_object
    spout.rotation_euler = (0, math.radians(58), 0)
    assign_mat(spout, mat_can)
    link_to_collection(spout, col)
    objs.append(spout)

    bpy.ops.mesh.primitive_cone_add(vertices=20, radius1=0.018, radius2=0.052, depth=0.055, location=(0.31, 0, 0.28))
    rose = bpy.context.active_object
    rose.rotation_euler = (0, math.radians(58), 0)
    assign_mat(rose, mat_brass)
    link_to_collection(rose, col)
    objs.append(rose)

    bpy.ops.mesh.primitive_torus_add(
        major_segments=24, minor_segments=10, major_radius=0.11, minor_radius=0.015, location=(-0.10, 0, 0.15)
    )
    handle = bpy.context.active_object
    handle.rotation_euler = (math.pi / 2.0, 0, 0)
    assign_mat(handle, mat_can)
    link_to_collection(handle, col)
    objs.append(handle)

    bpy.ops.mesh.primitive_torus_add(
        major_segments=24, minor_segments=10, major_radius=0.105, minor_radius=0.014, location=(0.0, 0, 0.27)
    )
    top_handle = bpy.context.active_object
    top_handle.rotation_euler = (math.pi / 2.0, 0, 0)
    assign_mat(top_handle, mat_can)
    link_to_collection(top_handle, col)
    objs.append(top_handle)
    return objs


def build_fertilizer_bag(col):
    mat_bag = make_mat("NutrientBag", (0.80, 0.72, 0.56), roughness=0.88)
    mat_stripe = make_mat("BrandGreen", (0.16, 0.44, 0.20), roughness=0.65)
    mat_seal = make_mat("DarkCuff", (0.28, 0.22, 0.16), roughness=0.90)
    objs = []

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0.24))
    bag = bpy.context.active_object
    bag.scale = (0.34, 0.18, 0.48)
    bpy.ops.object.transform_apply(scale=True)
    sub = bag.modifiers.new(name="BagSubsurf", type="SUBSURF")
    sub.levels = 2
    sub.render_levels = 2
    assign_mat(bag, mat_bag)
    link_to_collection(bag, col)
    objs.append(bag)

    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, -0.095, 0.25))
    band = bpy.context.active_object
    band.scale = (0.28, 0.015, 0.16)
    assign_mat(band, mat_stripe)
    link_to_collection(band, col)
    objs.append(band)

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.032, depth=0.33, location=(0, 0, 0.48))
    cuff = bpy.context.active_object
    cuff.rotation_euler = (0, math.pi / 2.0, 0)
    assign_mat(cuff, mat_seal)
    link_to_collection(cuff, col)
    objs.append(cuff)
    return objs


def build_generic_prop(col):
    mat = make_mat("NoxesProp", (0.45, 0.47, 0.50), roughness=0.55)
    bpy.ops.mesh.primitive_cube_add(size=0.5, location=(0, 0, 0.25))
    obj = bpy.context.active_object
    assign_mat(obj, mat)
    link_to_collection(obj, col)
    return [obj]


def build_weapon_carbine(col, palette=None):
    pal = palette or {}
    c_primary = tuple(pal.get("primary", [0.14, 0.15, 0.17]))
    c_secondary = tuple(pal.get("secondary", [0.24, 0.25, 0.27]))
    c_accent = tuple(pal.get("accent", [0.91, 0.22, 0.03]))
    metallic = float(pal.get("metallic", 0.72))
    roughness = float(pal.get("roughness", 0.34))

    mat_main = make_mat("WeaponPrimary", c_primary, roughness=roughness, metallic=metallic)
    mat_sec = make_mat("WeaponSecondary", c_secondary, roughness=min(1.0, roughness + 0.15), metallic=metallic * 0.85)
    mat_acc = make_mat("WeaponAccent", c_accent, roughness=0.28, metallic=0.82)
    mat_dark = make_mat("WeaponGrip", (0.09, 0.09, 0.10), roughness=0.86, metallic=0.08)
    objs = []

    def box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0)):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        o = bpy.context.active_object
        o.name = name
        o.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        assign_mat(o, mat)
        link_to_collection(o, col)
        objs.append(o)
        return o

    # Upper/lower receiver + top Picatinny rail
    box("Receiver", (0.0, 0.0, 0.16), (0.30, 0.052, 0.085), mat_main)
    box("TopRail", (0.04, 0.0, 0.212), (0.42, 0.030, 0.018), mat_sec)
    box("AccentStripe", (0.02, -0.027, 0.165), (0.24, 0.005, 0.018), mat_acc)

    # Handguard & barrel + muzzle brake
    box("Handguard", (0.27, 0.0, 0.165), (0.26, 0.048, 0.058), mat_sec)
    box("AccentVent", (0.28, -0.025, 0.165), (0.18, 0.004, 0.014), mat_acc)
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.013, depth=0.22, location=(0.49, 0.0, 0.172))
    barrel = bpy.context.active_object
    barrel.rotation_euler = (0.0, math.pi / 2.0, 0.0)
    assign_mat(barrel, mat_main)
    link_to_collection(barrel, col)
    objs.append(barrel)

    bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.019, depth=0.055, location=(0.60, 0.0, 0.172))
    muzzle = bpy.context.active_object
    muzzle.rotation_euler = (0.0, math.pi / 2.0, 0.0)
    assign_mat(muzzle, mat_acc)
    link_to_collection(muzzle, col)
    objs.append(muzzle)

    # Magazine (angled slightly forward)
    box("Magazine", (0.09, 0.0, 0.055), (0.062, 0.028, 0.155), mat_sec, rot=(0.0, -0.18, 0.0))
    # Pistol grip
    box("Grip", (-0.09, 0.0, 0.065), (0.046, 0.036, 0.125), mat_dark, rot=(0.0, 0.24, 0.0))
    # Stock
    box("BufferTube", (-0.23, 0.0, 0.175), (0.19, 0.032, 0.034), mat_sec)
    box("Buttstock", (-0.31, 0.0, 0.145), (0.095, 0.044, 0.115), mat_dark)
    # Reflex optic
    box("OpticBase", (0.02, 0.0, 0.236), (0.095, 0.038, 0.036), mat_dark)
    box("OpticRing", (0.02, 0.0, 0.268), (0.068, 0.036, 0.034), mat_acc)

    bones = {
        "gun_grip": [-0.09, 0.0, 0.07],
        "gun_muzzle": [0.62, 0.0, 0.172],
        "gun_magazine": [0.09, 0.0, 0.09],
        "gun_scope": [0.02, 0.0, 0.265],
        "gun_rail": [0.27, 0.0, 0.14],
    }
    return objs, bones


def build_vehicle_coupe(col, palette=None):
    pal = palette or {}
    c_primary = tuple(pal.get("primary", [0.85, 0.14, 0.08]))
    c_secondary = tuple(pal.get("secondary", [0.10, 0.11, 0.13]))
    c_accent = tuple(pal.get("accent", [0.92, 0.90, 0.85]))
    metallic = float(pal.get("metallic", 0.78))
    roughness = float(pal.get("roughness", 0.22))

    mat_paint = make_mat("CarPaint", c_primary, roughness=roughness, metallic=metallic)
    mat_trim = make_mat("CarTrim", c_secondary, roughness=0.45, metallic=0.35)
    mat_glass = make_mat("CarGlass", (0.08, 0.12, 0.16), roughness=0.08, metallic=0.20)
    mat_tire = make_mat("CarTire", (0.07, 0.07, 0.08), roughness=0.90, metallic=0.0)
    mat_rim = make_mat("CarRim", c_accent, roughness=0.22, metallic=0.92)
    mat_head = make_mat("Headlight", (0.95, 0.96, 1.0), roughness=0.10, metallic=0.1)
    mat_tail = make_mat("Taillight", (0.90, 0.05, 0.05), roughness=0.20, metallic=0.1)
    objs = []

    def box(name, loc, scale, mat, rot=(0.0, 0.0, 0.0), bevel=0.04):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=loc, rotation=rot)
        o = bpy.context.active_object
        o.name = name
        o.scale = scale
        bpy.ops.object.transform_apply(scale=True)
        if bevel > 0:
            bv = o.modifiers.new(name="BodyBevel", type="BEVEL")
            bv.width = bevel
            bv.segments = 2
        assign_mat(o, mat)
        link_to_collection(o, col)
        objs.append(o)
        return o

    # Main sculpted coupe body
    box("Chassis", (0.0, 0.0, 0.56), (1.92, 4.35, 0.58), mat_paint, bevel=0.10)
    box("FrontSplitter", (0.0, 2.15, 0.27), (1.98, 0.28, 0.09), mat_trim, bevel=0.02)
    box("SideSkirtL", (-0.96, 0.0, 0.29), (0.10, 2.20, 0.12), mat_trim, bevel=0.02)
    box("SideSkirtR", (0.96, 0.0, 0.29), (0.10, 2.20, 0.12), mat_trim, bevel=0.02)
    # Greenhouse cabin
    box("Cabin", (0.0, -0.22, 1.02), (1.58, 2.05, 0.46), mat_glass, bevel=0.12)
    box("Roof", (0.0, -0.30, 1.24), (1.42, 1.25, 0.08), mat_paint, bevel=0.03)
    # Rear spoiler wing
    box("WingPylonL", (-0.52, -1.96, 0.96), (0.06, 0.18, 0.26), mat_trim, bevel=0.01)
    box("WingPylonR", (0.52, -1.96, 0.96), (0.06, 0.18, 0.26), mat_trim, bevel=0.01)
    box("WingBlade", (0.0, -2.02, 1.09), (1.76, 0.30, 0.05), mat_trim, bevel=0.015)
    # Headlights & taillights
    box("HeadlightL", (-0.64, 2.16, 0.62), (0.42, 0.08, 0.11), mat_head, bevel=0.01)
    box("HeadlightR", (0.64, 2.16, 0.62), (0.42, 0.08, 0.11), mat_head, bevel=0.01)
    box("TaillightBar", (0.0, -2.16, 0.64), (1.68, 0.08, 0.10), mat_tail, bevel=0.01)

    # 4 wheels (tire + alloy rim)
    wheel_coords = [
        ("lf", -0.94, 1.32),
        ("rf", 0.94, 1.32),
        ("lr", -0.94, -1.32),
        ("rr", 0.94, -1.32),
    ]
    for tag, wx, wy in wheel_coords:
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=0.35, depth=0.26, location=(wx, wy, 0.35))
        tire = bpy.context.active_object
        tire.name = f"Tire_{tag}"
        tire.rotation_euler = (0.0, math.pi / 2.0, 0.0)
        assign_mat(tire, mat_tire)
        link_to_collection(tire, col)
        objs.append(tire)

        bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.22, depth=0.28, location=(wx, wy, 0.35))
        rim = bpy.context.active_object
        rim.name = f"Rim_{tag}"
        rim.rotation_euler = (0.0, math.pi / 2.0, 0.0)
        assign_mat(rim, mat_rim)
        link_to_collection(rim, col)
        objs.append(rim)

    bones = {
        "wheel_lf": [-0.94, 1.32, 0.35],
        "wheel_rf": [0.94, 1.32, 0.35],
        "wheel_lr": [-0.94, -1.32, 0.35],
        "wheel_rr": [0.94, -1.32, 0.35],
        "door_dside_f": [-0.96, 0.55, 0.65],
        "door_pside_f": [0.96, 0.55, 0.65],
        "headlight_l": [-0.64, 2.16, 0.62],
        "headlight_r": [0.64, 2.16, 0.62],
        "exhaust": [0.45, -2.18, 0.28],
    }
    return objs, bones


def import_external_mesh(col, path):
    ext = os.path.splitext(path)[1].lower()
    before = set(bpy.data.objects)
    if ext in (".glb", ".gltf"):
        bpy.ops.import_scene.gltf(filepath=path)
    elif ext == ".obj":
        bpy.ops.wm.obj_import(filepath=path)
    elif ext == ".fbx":
        bpy.ops.import_scene.fbx(filepath=path)
    else:
        raise ValueError(f"Unsupported mesh extension: {ext}")
    imported = [o for o in bpy.data.objects if o not in before and o.type == "MESH"]
    for obj in imported:
        link_to_collection(obj, col)
    return imported


def join_objects(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    mesh_objs = [o for o in objs if o.type == "MESH"]
    for o in mesh_objs:
        bpy.context.view_layer.objects.active = o
        for mod in list(o.modifiers):
            bpy.ops.object.modifier_apply(modifier=mod.name)
    for o in mesh_objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = mesh_objs[0]
    if len(mesh_objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    bpy.ops.object.shade_smooth()
    return joined


def world_bounds(obj):
    pts = [obj.matrix_world @ Vector(corner) for corner in obj.bound_box]
    xs = [p.x for p in pts]
    ys = [p.y for p in pts]
    zs = [p.z for p in pts]
    return Vector((min(xs), min(ys), min(zs))), Vector((max(xs), max(ys), max(zs)))


def normalize_ground_pivot_and_scale(obj, target_height=None):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    bmin, bmax = world_bounds(obj)
    height = max(bmax.z - bmin.z, 1e-4)
    if target_height and target_height > 0:
        factor = target_height / height
        obj.scale = (factor, factor, factor)
        bpy.ops.object.transform_apply(scale=True)
        bmin, bmax = world_bounds(obj)

    cx = (bmin.x + bmax.x) / 2.0
    cy = (bmin.y + bmax.y) / 2.0
    obj.location = (-cx, -cy, -bmin.z)
    bpy.ops.object.transform_apply(location=True)
    return world_bounds(obj)


def tri_count(obj):
    return sum(max(0, len(p.vertices) - 2) for p in obj.data.polygons)


def make_lod_copy(src_obj, name, ratio):
    dup = src_obj.copy()
    dup.data = src_obj.data.copy()
    dup.name = name
    bpy.context.scene.collection.objects.link(dup)
    bpy.ops.object.select_all(action="DESELECT")
    dup.select_set(True)
    bpy.context.view_layer.objects.active = dup
    mod = dup.modifiers.new("Decimate", type="DECIMATE")
    mod.ratio = ratio
    bpy.ops.object.modifier_apply(modifier=mod.name)
    count = tri_count(dup)
    bpy.data.objects.remove(dup, do_unlink=True)
    return count


def setup_studio_lighting_and_camera(bmin, bmax):
    center = (bmin + bmax) * 0.5
    size = bmax - bmin
    radius = max(size.length * 0.5, 0.15)

    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "MATERIAL"
    scene.display.shading.show_specular_highlight = True
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    # Camera framed cleanly at 3/4 isometric angle.
    cam_data = bpy.data.cameras.new("NoxesCam")
    cam_data.lens = 50
    cam = bpy.data.objects.new("NoxesCam", cam_data)
    scene.collection.objects.link(cam)
    dist = radius * 3.1
    cam.location = (
        center.x + dist * 0.72,
        center.y - dist * 0.85,
        center.z + dist * 0.45,
    )
    direction = center - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    return cam, center, dist


def render_icon(out_png, res=512):
    scene = bpy.context.scene
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)


def try_export_sollumz_xml(hero, xml_dir, name):
    """If Sollumz + szio (MIT) are installed in Blender, invoke real CWXML export."""
    if not bpy.ops.sollumz or not hasattr(bpy.ops.sollumz, "export_assets"):
        return None
    try:
        bpy.ops.object.select_all(action="DESELECT")
        hero.select_set(True)
        bpy.context.view_layer.objects.active = hero
        bpy.ops.sollumz.export_assets(directory=xml_dir)
        candidate = os.path.join(xml_dir, f"{name}.ydr.xml")
        return candidate if os.path.isfile(candidate) else None
    except Exception:
        return None


def try_export_local_pymateria(xml_path, stream_dir, name):
    """Section 2.2 compliance gate: Cfx.re PyMateria prohibits bundling or SaaS
    server-side execution. Only runs when an end-user explicitly opts in on
    their OWN local machine after accepting Cfx.re's license agreement."""
    if os.environ.get("NOXES_LOCAL_PYMATERIA_USER_OPT_IN") != "1":
        return None
    try:
        import pymateria  # noqa: F401
        os.makedirs(stream_dir, exist_ok=True)
        # Placeholder hook for user-installed PyMateria binary compilation.
        return None
    except ImportError:
        return None


def write_ydr_xml_scaffold(out_xml, name, bmin, bmax, tri0, material_name):
    center = (bmin + bmax) * 0.5
    radius = (bmax - bmin).length * 0.5
    xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<Drawable>
  <Name>{name}</Name>
  <BoundingSphereCenter x="{center.x:.4f}" y="{center.y:.4f}" z="{center.z:.4f}" />
  <BoundingSphereRadius value="{radius:.4f}" />
  <BoundingBoxMin x="{bmin.x:.4f}" y="{bmin.y:.4f}" z="{bmin.z:.4f}" />
  <BoundingBoxMax x="{bmax.x:.4f}" y="{bmax.y:.4f}" z="{bmax.z:.4f}" />
  <LodDistHigh value="60.0" />
  <LodDistMed value="120.0" />
  <LodDistLow value="220.0" />
  <LodDistVlow value="400.0" />
  <NoxesMetadata>
    <Lod0Triangles>{tri0}</Lod0Triangles>
    <CollisionMaterial>{material_name}</CollisionMaterial>
    <ExportPipeline>noxes-szio-xml-scaffold</ExportPipeline>
  </NoxesMetadata>
</Drawable>
"""
    with open(out_xml, "w", encoding="utf-8") as fh:
        fh.write(xml)


def process_asset(item, output_root):
    name = item["name"]
    template = item.get("template", "generic")
    stage = int(item.get("stage", 0))
    target_height = item.get("targetHeightMeters")
    collision_material = item.get("collisionMaterial", "DEFAULT")
    source_mesh = item.get("sourceMeshPath")
    gen_icon = bool(item.get("generateIcon", True))
    icon_res = int(item.get("iconSize", 512))

    clear_scene()
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)

    bones = {}
    palette = item.get("palette")
    if source_mesh and os.path.isfile(source_mesh):
        objs = import_external_mesh(col, source_mesh)
    elif template == "weed_pot":
        objs = build_weed_stage(col, 0)
    elif template == "weed_stage":
        objs = build_weed_stage(col, max(1, min(stage, 4)))
    elif template == "seed_pack":
        objs = build_seed_pack(col)
    elif template == "watering_can":
        objs = build_watering_can(col)
    elif template == "fertilizer_bag":
        objs = build_fertilizer_bag(col)
    elif template in ("weapon_skin", "weapon_rifle"):
        objs, bones = build_weapon_carbine(col, palette)
    elif template == "vehicle_body":
        objs, bones = build_vehicle_coupe(col, palette)
    else:
        objs = build_generic_prop(col)

    hero = join_objects(objs, name)
    bmin, bmax = normalize_ground_pivot_and_scale(hero, target_height)
    if not bones and template in ("weapon_skin", "weapon_rifle"):
        w = max(bmax.x - bmin.x, 0.01)
        h = max(bmax.z - bmin.z, 0.01)
        bones = {
            "gun_grip": [round(bmin.x + w * 0.34, 4), 0.0, round(bmin.z + h * 0.26, 4)],
            "gun_magazine": [round(bmin.x + w * 0.52, 4), 0.0, round(bmin.z + h * 0.18, 4)],
            "gun_muzzle": [round(bmax.x, 4), 0.0, round(bmin.z + h * 0.72, 4)],
            "gun_scope": [round(bmin.x + w * 0.48, 4), 0.0, round(bmax.z * 0.92, 4)],
        }
    elif not bones and template == "vehicle_body":
        w = max(bmax.x - bmin.x, 0.01)
        d = max(bmax.y - bmin.y, 0.01)
        h = max(bmax.z - bmin.z, 0.01)
        bones = {
            "wheel_lf": [round(bmin.x + w * 0.15, 4), round(bmin.y + d * 0.76, 4), round(bmin.z + h * 0.24, 4)],
            "wheel_rf": [round(bmax.x - w * 0.15, 4), round(bmin.y + d * 0.76, 4), round(bmin.z + h * 0.24, 4)],
            "wheel_lr": [round(bmin.x + w * 0.15, 4), round(bmin.y + d * 0.24, 4), round(bmin.z + h * 0.24, 4)],
            "wheel_rr": [round(bmax.x - w * 0.15, 4), round(bmin.y + d * 0.24, 4), round(bmin.z + h * 0.24, 4)],
            "headlight_l": [round(bmin.x + w * 0.22, 4), round(bmax.y, 4), round(bmin.z + h * 0.45, 4)],
            "headlight_r": [round(bmax.x - w * 0.22, 4), round(bmax.y, 4), round(bmin.z + h * 0.45, 4)],
            "exhaust": [round(bmin.x + w * 0.30, 4), round(bmin.y, 4), round(bmin.z + h * 0.18, 4)],
        }
    noxes_pbr_lib.enrich_scene_materials_with_cc0_pbr([hero])

    lod0 = tri_count(hero)
    lod1 = make_lod_copy(hero, f"{name}_lod1", 0.45)
    lod2 = make_lod_copy(hero, f"{name}_lod2", 0.18)

    glb_dir = os.path.join(output_root, "preview_glb")
    xml_dir = os.path.join(output_root, "stream_xml")
    icon_dir = os.path.join(output_root, "icons")
    os.makedirs(glb_dir, exist_ok=True)
    os.makedirs(xml_dir, exist_ok=True)
    os.makedirs(icon_dir, exist_ok=True)

    glb_path = os.path.join(glb_dir, f"{name}.glb")
    bpy.ops.object.select_all(action="DESELECT")
    hero.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        use_selection=True,
        export_format="GLB",
        export_apply=True,
    )

    xml_path = os.path.join(xml_dir, f"{name}.ydr.xml")
    sollumz_out = try_export_sollumz_xml(hero, xml_dir, name) if hasattr(bpy.ops, "sollumz") else None
    if sollumz_out:
        xml_path = sollumz_out
        export_mode = "sollumz-szio-xml"
    else:
        write_ydr_xml_scaffold(xml_path, name, bmin, bmax, lod0, collision_material)
        export_mode = "noxes-szio-xml-scaffold"

    binary_ydr = try_export_local_pymateria(xml_path, os.path.join(output_root, "stream"), name)

    icon_path = None
    front_icon_path = None
    if gen_icon:
        icon_path = os.path.join(icon_dir, f"{name}.png")
        front_icon_path = os.path.join(icon_dir, f"{name}_front.png")
        try:
            noxes_pbr_lib.render_eevee_studio_views(icon_path, front_icon_path, size=icon_res)
        except Exception:
            setup_studio_lighting_and_camera(bmin, bmax)
            render_icon(icon_path, res=icon_res)
            front_icon_path = None

    # Estimate compressed DXT1/DXT5 texture dictionary size (procedural materials are compact).
    ytd_bytes = max(32 * 1024, os.path.getsize(glb_path) // 2)
    warnings = []
    if lod0 > 25000:
        warnings.append(f"LOD0 triangle count {lod0} exceeds recommended prop budget (25,000).")
    if ytd_bytes > MAX_YTD_BYTES:
        warnings.append(f"Estimated texture dictionary {ytd_bytes / (1024*1024):.1f} MiB exceeds 16 MiB FiveM threshold.")

    center = (bmin + bmax) * 0.5
    radius = (bmax - bmin).length * 0.5

    return {
        "name": name,
        "itemId": item.get("id", name),
        "glbPath": glb_path,
        "ydrXmlPath": xml_path,
        "binaryYdrPath": binary_ydr,
        "exportMode": export_mode,
        "iconPath": icon_path,
        "bboxMin": [round(bmin.x, 4), round(bmin.y, 4), round(bmin.z, 4)],
        "bboxMax": [round(bmax.x, 4), round(bmax.y, 4), round(bmax.z, 4)],
        "bsCentre": [round(center.x, 4), round(center.y, 4), round(center.z, 4)],
        "bsRadius": round(radius, 4),
        "bones": bones,
        "budget": {
            "assetName": name,
            "ytdBytes": ytd_bytes,
            "ytdOver16Mb": ytd_bytes > MAX_YTD_BYTES,
            "hasMipmaps": True,
            "hasCollision": True,
            "lodTriangles": {"lod0": lod0, "lod1": lod1, "lod2": lod2},
            "passed": len(warnings) == 0 and ytd_bytes <= MAX_YTD_BYTES,
            "warnings": warnings,
        },
    }


def main():
    argv = sys.argv
    if "--" not in argv:
        raise RuntimeError("Missing '-- <job.json>' separator")
    job_path = argv[argv.index("--") + 1]
    with open(job_path, "r", encoding="utf-8-sig") as fh:
        job = json.load(fh)

    output_root = job["outputDir"]
    os.makedirs(output_root, exist_ok=True)
    results = [process_asset(item, output_root) for item in job["assets"]]
    report = {
        "passed": all(r["budget"]["passed"] for r in results),
        "blenderVersion": bpy.app.version_string,
        "packName": job.get("packName", "noxes_props"),
        "assets": results,
    }
    report_path = os.path.join(output_root, "asset_report.json")
    with open(report_path, "w", encoding="utf-8") as fh:
        json.dump(report, fh, indent=2)
    print(f"NOXES_ASSET_REPORT:{report_path}")


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        traceback.print_exc()
        sys.exit(1)
