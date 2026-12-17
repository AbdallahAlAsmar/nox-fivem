"""Noxes Cloud Headless sand3d (Apache-2.0) Modeling & PBR Worker.

Runs on Python 3.11 + bpy 4.5 LTS (or Python 3.13 + bpy 5.2 LTS) with `sand3d`:
  - Accepts a typed JSON job file (preset OR AST-validated sand3d Python code)
  - NEVER allows raw OS/file/network/subprocess/bpy imports in custom LLM code
  - Generates multi-part named assemblies (bevels, fillets, holes, knurls,
    threads, sweeps, lofts, organic branches, joints)
  - Applies procedural PBR normal + roughness + albedo maps via `s3d.texture(...)`
    and unified `s3d.unwrap(...)` so textures export embedded inside `.glb`
  - Computes triangle counts, bounding boxes, and FiveM streaming budget guards
  - Optionally renders a crisp 512x512 Workbench preview PNG icon

Usage:
  <sand3d-venv>/python noxes_sand3d_worker.py <job.json>
"""

import ast
import json
import math
import os
import sys
import traceback

import bpy
import sand3d as s3d

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import noxes_pbr_lib  # noqa: E402

MAX_YTD_BYTES = 16 * 1024 * 1024
MAX_PROP_LOD0_TRIS = 25_000

# Strictly block dangerous imports/calls inside LLM-generated sand3d programs.
ALLOWED_IMPORTS = {"sand3d", "math", "numpy"}
FORBIDDEN_NAMES = {
    "open",
    "exec",
    "eval",
    "compile",
    "__import__",
    "input",
    "breakpoint",
    "globals",
    "locals",
    "vars",
    "getattr",
    "setattr",
    "delattr",
    "os",
    "sys",
    "subprocess",
    "shutil",
    "socket",
    "urllib",
    "http",
    "pathlib",
    "ctypes",
    "bpy",
    "bmesh",
}


def validate_sand3d_ast(code: str) -> list[str]:
    errors: list[str] = []
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return [f"SyntaxError line {exc.lineno}: {exc.msg}"]

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root not in ALLOWED_IMPORTS:
                    errors.append(f"Disallowed import '{alias.name}' (only sand3d, math, numpy allowed)")
        elif isinstance(node, ast.ImportFrom):
            mod = (node.module or "").split(".")[0]
            if mod not in ALLOWED_IMPORTS:
                errors.append(f"Disallowed from-import '{node.module}'")
        elif isinstance(node, ast.Call):
            if isinstance(node.func, ast.Name) and node.func.id in FORBIDDEN_NAMES:
                errors.append(f"Forbidden call '{node.func.id}()'")
        elif isinstance(node, ast.Name) and node.id in FORBIDDEN_NAMES:
            errors.append(f"Forbidden identifier '{node.id}'")
        elif isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            errors.append(f"Disallowed dunder attribute '{node.attr}'")
    return errors


# =====================================================================
# Reusable Kitbash Sub-Assemblies & High-Craft FiveM PBR Presets
# =====================================================================

def kitbash_holo_optic(steel_tex=None):
    """Compact reflex holographic sight with hooded shroud & tinted lens."""
    base = s3d.extrude("optic_mount", s3d.rect(46, 26, r=2), 10)
    hood = s3d.extrude("optic_hood", s3d.rect(40, 28, r=4), 24)
    hood = s3d.pocket(hood, s3d.rect(32, 22, r=2), depth=28, on=hood.face("+X"))
    hood = s3d.at(hood, z=10)
    lens = s3d.box("optic_lens", 3, 20, 18)
    lens = s3d.at(lens, x=4, z=22)
    s3d.material(base, "brushed_steel", texture=steel_tex)
    s3d.material(hood, "brushed_steel", texture=steel_tex)
    s3d.material(lens, "glass", color="#ff4b2b", roughness=0.05, transmission=0.65)
    return [base, hood, lens]


def preset_tactical_smg(tex_px: int = 512):
    """Original compact stamped-steel tactical SMG (NOT a clone of any game asset).

    Features chamfered upper/lower receiver, fluted barrel with threaded muzzle
    collar & suppressor-ready crown, Picatinny top rail teeth, curved ribbed
    magazine, knurled charging handle, telescoping wire stock, polymer pistol
    grip with stippled PBR texture, brushed gunmetal PBR normal/roughness maps.
    """
    s3d.units("mm")

    # PBR Textures (tileable relief + roughness + color)
    steel_grain = s3d.pattern("perlin", (36, 0.4), octaves=2, seed=11)
    steel_tex = s3d.texture(
        40,
        px=tex_px,
        height=0.05 * steel_grain,
        color=(0.5 + 0.5 * steel_grain, "#2b2f35", "#434952"),
        roughness=(0.5 + 0.5 * steel_grain, 0.24, 0.42),
    )
    stipple = s3d.pattern("cells", 2.2, octaves=2, seed=7).warp(s3d.pattern("perlin", 4, seed=3), 0.5)
    poly_tex = s3d.texture(
        24,
        px=tex_px,
        height=0.22 * stipple,
        color=(0.5 + 0.5 * stipple, "#1b1d20", "#2a2d32"),
        roughness=(0.5 + 0.5 * stipple, 0.62, 0.86),
    )
    brass_grain = s3d.pattern("perlin", (24, 0.5), octaves=2, seed=19)
    brass_tex = s3d.texture(
        30,
        px=tex_px,
        height=0.04 * brass_grain,
        color=(0.5 + 0.5 * brass_grain, "#9a7633", "#c8a24a"),
        roughness=(0.5 + 0.5 * brass_grain, 0.18, 0.34),
    )

    # Upper receiver
    upper = s3d.extrude("upper_receiver", s3d.rect(240, 38, r=4), 48)
    upper = s3d.chamfer(upper, 3, edges="top")
    s3d.material(upper, "brushed_steel", texture=steel_tex)

    # Lower receiver & magwell
    lower = s3d.extrude("lower_receiver", s3d.rect(190, 34, r=3), 36)
    lower = s3d.at(lower, x=-10, z=-30)
    s3d.material(lower, "plastic", texture=poly_tex)

    # Handguard shroud with cooling slots (cut in local space before placing shroud)
    shroud = s3d.extrude("handguard", s3d.rect(132, 42, r=5), 42)
    shroud = s3d.chamfer(shroud, 3, edges="all")
    slots = [
        s3d.at(s3d.extrude(f"slot_{i}", s3d.slot(22, 7), 56, both=True), x=-34 + i * 32, z=21, rx=90)
        for i in range(3)
    ]
    for sl in slots:
        shroud = s3d.cut(shroud, sl)
    shroud = s3d.at(shroud, x=176, z=2)
    s3d.material(shroud, "brushed_steel", texture=steel_tex)

    # Barrel + threaded muzzle collar + flash hider
    barrel = s3d.cylinder("barrel", d=19, h=140)
    barrel = s3d.at(barrel, x=230, z=24, ry=90)
    s3d.material(barrel, "steel", color="#1e2126", roughness=0.32, metallic=0.92)

    collar = s3d.knurl("muzzle_collar", d=26, h=18, pitch=2.0)
    collar = s3d.at(collar, x=352, z=24, ry=90)
    s3d.material(collar, "brass", texture=brass_tex)

    # Picatinny top rail with repeating cross-teeth
    rail_base = s3d.extrude("rail_base", s3d.rect(280, 21, r=1), 7)
    rail_base = s3d.at(rail_base, x=20, z=48)
    s3d.material(rail_base, "brushed_steel", texture=steel_tex)
    rail_teeth = []
    for i in range(12):
        tooth = s3d.box(f"rail_tooth_{i}", 11, 22, 5)
        tooth = s3d.at(tooth, x=-102 + i * 22, z=55)
        s3d.material(tooth, "steel", color="#202429", roughness=0.35, metallic=0.9)
        rail_teeth.append(tooth)

    # Sights (front post + rear aperture ring)
    front_sight = s3d.extrude("front_sight", s3d.rect(14, 18, r=2), 20)
    front_sight = s3d.at(front_sight, x=228, z=44)
    s3d.material(front_sight, "steel", color="#181a1d", roughness=0.4, metallic=0.85)
    rear_sight = s3d.extrude("rear_sight", s3d.rect(22, 24, r=3), 22)
    rear_sight = s3d.hole(rear_sight, 9, on=s3d.Frame(origin=(0, 0, 12), normal=(1, 0, 0)))
    rear_sight = s3d.at(rear_sight, x=-96, z=54)
    s3d.material(rear_sight, "steel", color="#181a1d", roughness=0.4, metallic=0.85)

    # Ergonomic angled pistol grip
    grip = s3d.loft(
        "pistol_grip",
        s3d.station(0, 42, 28, n=3.2),
        s3d.station(48, 38, 26, x=14, n=3.2),
        s3d.station(102, 42, 27, x=28, n=3.0),
    )
    grip = s3d.at(grip, x=-78, z=-122, ry=0)
    s3d.material(grip, "plastic", texture=poly_tex)

    # Trigger guard + trigger
    guard = s3d.box("trigger_guard", 48, 12, 5)
    guard = s3d.at(guard, x=-34, z=-58)
    s3d.material(guard, "plastic", texture=poly_tex)
    trigger = s3d.box("trigger", 7, 7, 22)
    trigger = s3d.at(trigger, x=-38, z=-48, ry=16)
    s3d.material(trigger, "brass", texture=brass_tex)

    # Curved 30rd magazine with reinforcing ribs
    mag_path = s3d.spline([(0, 0, 0), (16, 0, -56), (42, 0, -118)])
    mag = s3d.sweep("magazine", s3d.rect(42, 24, r=3), mag_path)
    mag = s3d.at(mag, x=18, z=-24)
    s3d.material(mag, "brushed_steel", texture=steel_tex)

    # Charging handle (knurled knob)
    ch_rod = s3d.cylinder("charging_rod", d=8, h=30)
    ch_rod = s3d.at(ch_rod, x=104, y=-18, z=32, rx=90)
    ch_knob = s3d.knurl("charging_knob", d=15, h=14, pitch=1.6)
    ch_knob = s3d.at(ch_knob, x=104, y=-44, z=32, rx=90)
    s3d.material(ch_rod, "steel", color="#2a2d31", roughness=0.35, metallic=0.92)
    s3d.material(ch_knob, "brass", texture=brass_tex)

    # Collapsible stock (rails + rubber buttpad)
    stock_rail_l = s3d.cylinder("stock_rail_l", d=9, h=168)
    stock_rail_l = s3d.at(stock_rail_l, x=-286, y=-18, z=20, ry=90)
    stock_rail_r = s3d.cylinder("stock_rail_r", d=9, h=168)
    stock_rail_r = s3d.at(stock_rail_r, x=-286, y=18, z=20, ry=90)
    s3d.material(stock_rail_l, "steel", color="#25292e", roughness=0.35, metallic=0.9)
    s3d.material(stock_rail_r, "steel", color="#25292e", roughness=0.35, metallic=0.9)

    butt = s3d.extrude("buttpad", s3d.rect(20, 44, r=6), 98)
    butt = s3d.at(butt, x=-294, z=-38)
    s3d.material(butt, "rubber", color="#16171a", roughness=0.88)

    # Tactical vermilion accent plate (NOXES signature stripe)
    accent = s3d.box("accent_plate", 68, 4, 8)
    accent = s3d.at(accent, x=40, y=-20, z=28)
    s3d.material(accent, "painted_metal", color="#e83708", roughness=0.35, metallic=0.35)

    # Kitbashed holographic reflex optic on top Picatinny rail
    optic_parts = [s3d.at(p, x=8, z=60) for p in kitbash_holo_optic(steel_tex)]

    asm = s3d.assembly(
        "noxes_tactical_smg",
        upper,
        lower,
        shroud,
        barrel,
        collar,
        rail_base,
        *rail_teeth,
        front_sight,
        rear_sight,
        *optic_parts,
        grip,
        guard,
        trigger,
        mag,
        ch_rod,
        ch_knob,
        stock_rail_l,
        stock_rail_r,
        butt,
        accent,
    )
    # Place ground contact at Z = 0
    s3d.at(asm, anchor="-Z", z=0)
    s3d.unwrap(asm)
    return asm


def preset_watering_can_pro(tex_px: int = 512):
    """High-craft enameled olive watering can with brass rose head & curved handles."""
    s3d.units("mm")

    paint = s3d.pattern("perlin", 18, octaves=2, seed=5)
    olive_tex = s3d.texture(
        60,
        px=tex_px,
        height=0.06 * paint,
        color=(0.5 + 0.5 * paint, "#3a4d32", "#4e6443"),
        roughness=(0.5 + 0.5 * paint, 0.34, 0.54),
    )
    brass_p = s3d.pattern("perlin", (24, 0.6), octaves=2, seed=9)
    brass_tex = s3d.texture(
        32,
        px=tex_px,
        height=0.04 * brass_p,
        color=(0.5 + 0.5 * brass_p, "#a27d36", "#d2ad56"),
        roughness=(0.5 + 0.5 * brass_p, 0.20, 0.36),
    )

    body = s3d.revolve(
        "can_body",
        s3d.poly([
            (0, 0), (95, 0), (98, 12), (96, 175), (86, 200),
            (62, 204), (62, 196), (82, 190), (88, 170), (88, 12), (0, 12),
        ]),
    )
    body = s3d.soften(body, 2.0, angle=35)
    s3d.material(body, "painted_metal", texture=olive_tex)

    rim = s3d.torus("can_rim", d=126, d_wire=10)
    rim = s3d.at(rim, z=199)
    s3d.material(rim, "brass", texture=brass_tex)

    spout_path = s3d.spline([(74, 0, 38), (150, 0, 96), (222, 0, 192)])
    spout = s3d.sweep("spout", s3d.circle(26), spout_path, scale=0.68)
    s3d.material(spout, "painted_metal", texture=olive_tex)

    rose = s3d.cone("rose_head", d=22, d2=66, h=38)
    rose = s3d.at(rose, x=226, z=196, ry=42)
    s3d.material(rose, "brass", texture=brass_tex)

    handle_path = s3d.spline([(-88, 0, 176), (-154, 0, 140), (-156, 0, 62), (-90, 0, 28)])
    side_handle = s3d.wire("side_handle", handle_path, d=14)
    s3d.material(side_handle, "brass", texture=brass_tex)

    top_path = s3d.spline([(-86, 0, 188), (-30, 0, 268), (58, 0, 260), (92, 0, 186)])
    top_handle = s3d.wire("top_handle", top_path, d=14)
    s3d.material(top_handle, "brass", texture=brass_tex)

    asm = s3d.assembly("noxes_watering_can_pro", body, rim, spout, rose, side_handle, top_handle)
    s3d.at(asm, anchor="-Z", z=0)
    s3d.unwrap(asm)
    return asm


def preset_weapon_crate(tex_px: int = 512):
    """Chamfered tactical supply case with corner bumpers, ribs & knurled latches."""
    s3d.units("mm")
    poly = s3d.pattern("cells", 3.0, octaves=2, seed=4).warp(s3d.pattern("perlin", 5), 0.6)
    case_tex = s3d.texture(
        80,
        px=tex_px,
        height=0.25 * poly,
        color=(0.5 + 0.5 * poly, "#262b26", "#373f36"),
        roughness=(0.5 + 0.5 * poly, 0.55, 0.80),
    )

    base = s3d.extrude("crate_base", s3d.rect(760, 380, r=18), 160)
    base = s3d.chamfer(base, 10, edges="bottom")
    base = s3d.pocket(base, s3d.rect(700, 320, r=10), depth=120, on=base.face("top"))
    s3d.material(base, "plastic", texture=case_tex)

    lid = s3d.extrude("crate_lid", s3d.rect(760, 380, r=18), 64)
    lid = s3d.chamfer(lid, 10, edges="top")
    lid = s3d.at(lid, z=160)
    s3d.material(lid, "plastic", texture=case_tex)

    ribs = [
        s3d.at(s3d.extrude(f"rib_{i}", s3d.rect(28, 300, r=6), 12), x=-240 + i * 160, z=224)
        for i in range(4)
    ]
    for rb in ribs:
        s3d.material(rb, "rubber", color="#16171a", roughness=0.88)

    latches = [
        s3d.at(s3d.extrude(f"latch_{i}", s3d.rect(54, 18, r=4), 68), x=lx, y=-198, z=132)
        for i, lx in enumerate([-210, 210])
    ]
    for lt in latches:
        s3d.material(lt, "painted_metal", color="#e83708", roughness=0.35, metallic=0.4)

    asm = s3d.assembly("noxes_weapon_crate", base, lid, *ribs, *latches)
    s3d.at(asm, anchor="-Z", z=0)
    s3d.unwrap(asm)
    return asm


def _build_weed_stage(stage: int, tex_px: int = 512, leaf_tex_dir: str = ""):
    """Shared parametric grow-plant builder for stages 1 (sprout) through 4 (mature)."""
    s3d.units("mm")
    stage = max(1, min(4, int(stage)))
    clay = s3d.pattern("perlin", 9, octaves=3, seed=2)
    clay_tex = s3d.texture(
        60,
        px=tex_px,
        height=0.35 * clay,
        color=(0.5 + 0.5 * clay, "#7c3822", "#aa5635"),
        roughness=(0.5 + 0.5 * clay, 0.72, 0.92),
    )
    soil_p = s3d.pattern("turbulence", 6, octaves=2, seed=8)
    soil_tex = s3d.texture(
        50,
        px=tex_px,
        height=0.45 * soil_p,
        color=(0.5 + 0.5 * soil_p, "#1d140c", "#312316"),
        roughness=(0.5 + 0.5 * soil_p, 0.88, 0.98),
    )

    stem_top = {1: 370, 2: 640, 3: 930, 4: 1180}[stage]
    stem_d = {1: 10, 2: 14, 3: 19, 4: 24}[stage]
    tiers_by_stage = {
        1: [340],
        2: [380, 510, 610],
        3: [400, 560, 720, 860],
        4: [440, 620, 800, 970, 1110],
    }

    leaf_sites = []
    with s3d.facets(16, smooth=True):
        pot = s3d.revolve(
            "grow_pot",
            s3d.poly([(0, 0), (130, 0), (175, 240), (190, 240), (190, 265), (158, 265), (150, 235), (118, 16), (0, 16)]),
        )
        s3d.material(pot, "ceramic", texture=clay_tex)

        soil = s3d.cylinder("soil_bed", d=312, h=36)
        soil = s3d.displace(soil, 6, 40, faces="top", direction="+Z", seed=5, step=40)
        soil = s3d.at(soil, z=212)
        s3d.material(soil, "soil", texture=soil_tex)

        stem = s3d.wire(
            "main_stem",
            s3d.spline([(0, 0, 235), (8, -6, 235 + (stem_top - 235) * 0.45), (2, 0, stem_top)]),
            d=stem_d,
        )
        s3d.material(stem, "bark", color="#365c20", roughness=0.72)

        parts = [pot, soil, stem]
        leaf_idx = 0
        for tier, z_pos in enumerate(tiers_by_stage[stage]):
            n_leaves = 2 if stage == 1 else (3 if stage == 2 else (4 if tier < 4 else 4))
            if stage == 4:
                n_leaves = 5 if tier < 4 else 4
            radius = (110 if stage == 1 else 155 if stage == 2 else 195) - tier * 22
            for j in range(n_leaves):
                ang = math.radians(j * (360.0 / n_leaves) + tier * 33.0)
                tip_x = math.cos(ang) * radius * 0.42
                tip_y = math.sin(ang) * radius * 0.42
                twig = s3d.wire(
                    f"twig_{leaf_idx}",
                    [(0, 0, z_pos - 22), (tip_x, tip_y, z_pos - 2)],
                    d=5 if stage <= 2 else 6,
                )
                s3d.material(twig, "bark", color="#365c20", roughness=0.72)
                parts.append(twig)
                card_size = (115 if stage == 1 else 150 if stage == 2 else 195) - tier * 18
                leaf_sites.append((leaf_idx, tip_x, tip_y, z_pos, ang, max(85, card_size)))
                leaf_idx += 1

        if stage >= 3:
            buds = [(0, 0, stem_top - 10, 52 if stage == 3 else 74)]
            if stage == 4:
                buds += [(58, 42, 990, 52), (-62, 34, 960, 48), (24, -66, 940, 48)]
            else:
                buds += [(44, 30, 820, 38), (-42, -26, 780, 36)]
            for bi, (bx, by, bz, bd) in enumerate(buds):
                if bi > 0:
                    branch = s3d.wire(f"cola_stem_{bi}", [(0, 0, bz - 95), (bx, by, bz + 6)], d=9)
                    s3d.material(branch, "bark", color="#365c20", roughness=0.72)
                    parts.append(branch)
                bud = s3d.sphere(f"cola_bud_{bi}", d=bd)
                bud = s3d.scale(bud, (0.8, 0.8, 1.55))
                bud = s3d.displace(bud, 4, 16, seed=20 + bi, step=18)
                bud = s3d.at(bud, x=bx, y=by, z=bz)
                s3d.material(bud, "moss", color="#4f7c2c", roughness=0.68)
                parts.append(bud)

    asm = s3d.assembly(f"noxes_weed_stage{stage}", *parts)
    s3d.at(asm, anchor="-Z", z=0)
    s3d.unwrap(asm)

    if leaf_tex_dir:
        leaf_mat = noxes_pbr_lib.make_leaf_card_material("NoxesSerratedLeafCard", leaf_tex_dir)
        for idx, lx, ly, lz, ang, card_len in leaf_sites:
            card = noxes_pbr_lib.create_leaf_card_mesh(
                f"serrated_leaf_{idx}",
                length=float(card_len),
                width=float(card_len) * 0.92,
                arch=float(card_len) * 0.14,
            )
            card.location = (lx, ly, lz - 2)
            card.rotation_euler = (math.radians(-14.0), 0.0, ang - math.pi * 0.5)
            card.data.materials.append(leaf_mat)

    return asm


def preset_weed_stage1(tex_px: int = 512, leaf_tex_dir: str = ""):
    return _build_weed_stage(1, tex_px=tex_px, leaf_tex_dir=leaf_tex_dir)


def preset_weed_stage2(tex_px: int = 512, leaf_tex_dir: str = ""):
    return _build_weed_stage(2, tex_px=tex_px, leaf_tex_dir=leaf_tex_dir)


def preset_weed_stage3(tex_px: int = 512, leaf_tex_dir: str = ""):
    return _build_weed_stage(3, tex_px=tex_px, leaf_tex_dir=leaf_tex_dir)


def preset_weed_plant_mature(tex_px: int = 512, leaf_tex_dir: str = ""):
    """Organic mature grow plant in textured terracotta pot with alpha-cutout 7-leaflet leaf cards."""
    return _build_weed_stage(4, tex_px=tex_px, leaf_tex_dir=leaf_tex_dir)


def preset_seed_pack(tex_px: int = 512):
    """Foil cannabis seed pouch with crimped seals and NOXES vermilion label band."""
    s3d.units("mm")
    foil_p = s3d.pattern("perlin", 12, octaves=2, seed=4)
    foil_tex = s3d.texture(
        40, px=tex_px, height=0.04 * foil_p,
        color=(0.5 + 0.5 * foil_p, "#1d2226", "#2c333a"),
        roughness=(0.5 + 0.5 * foil_p, 0.25, 0.42),
    )
    pouch = s3d.loft(
        "seed_pouch",
        s3d.station(0, 120, 28, n=3.2),
        s3d.station(80, 118, 22, n=2.8),
        s3d.station(170, 116, 6, n=3.6),
    )
    s3d.material(pouch, "plastic", texture=foil_tex)
    crimp_top = s3d.extrude("crimp_top", s3d.rect(120, 8, r=1), 16)
    crimp_top = s3d.at(crimp_top, z=170)
    s3d.material(crimp_top, "brushed_steel", color="#3a4048", roughness=0.35, metallic=0.8)
    label = s3d.box("front_label", 92, 3, 64)
    label = s3d.at(label, y=-11.5, z=84)
    s3d.material(label, "painted_metal", color="#e83708", roughness=0.38, metallic=0.25)
    asm = s3d.assembly("noxes_seed_pack", pouch, crimp_top, label)
    s3d.at(asm, anchor="-Z", z=0)
    s3d.unwrap(asm)
    return asm


def preset_fertilizer_bag(tex_px: int = 512):
    """Puffed standing nutrient fertilizer bag with rolled cuff and printed panel."""
    s3d.units("mm")
    sack_p = s3d.pattern("cells", 2.8, octaves=2, seed=9)
    sack_tex = s3d.texture(
        70, px=tex_px, height=0.14 * sack_p,
        color=(0.5 + 0.5 * sack_p, "#2b3b24", "#3c5233"),
        roughness=(0.5 + 0.5 * sack_p, 0.65, 0.85),
    )
    bag = s3d.loft(
        "fertilizer_sack",
        s3d.station(0, 310, 165, n=2.8),
        s3d.station(200, 295, 145, n=2.4),
        s3d.station(430, 265, 42, n=3.4),
    )
    s3d.material(bag, "fabric", texture=sack_tex)
    cuff = s3d.extrude("top_cuff", s3d.rect(275, 48, r=12), 28)
    cuff = s3d.at(cuff, z=430)
    s3d.material(cuff, "fabric", color="#222e1d", roughness=0.82)
    band = s3d.box("nutrient_band", 220, 6, 135)
    band = s3d.at(band, y=-72, z=235)
    s3d.material(band, "painted_metal", color="#e83708", roughness=0.42, metallic=0.2)
    asm = s3d.assembly("noxes_fertilizer_bag", bag, cuff, band)
    s3d.at(asm, anchor="-Z", z=0)
    s3d.unwrap(asm)
    return asm


def preset_grow_rack(tex_px: int = 512):
    """Modular MLO interior steel hydroponic grow rack with 3 shelves & LED grow light bar."""
    s3d.units("mm")
    steel_p = s3d.pattern("perlin", 24, octaves=2, seed=15)
    rack_tex = s3d.texture(
        60, px=tex_px, height=0.05 * steel_p,
        color=(0.5 + 0.5 * steel_p, "#25292e", "#363c44"),
        roughness=(0.5 + 0.5 * steel_p, 0.30, 0.48),
    )
    parts = []
    for px in (-620, 620):
        for py in (-270, 270):
            post = s3d.extrude(f"post_{px}_{py}", s3d.rect(36, 36, r=4), 1820)
            post = s3d.at(post, x=px, y=py)
            s3d.material(post, "brushed_steel", texture=rack_tex)
            parts.append(post)
    for si, sz in enumerate((160, 880, 1680)):
        shelf = s3d.extrude(f"shelf_{si}", s3d.rect(1280, 580, r=8), 28)
        shelf = s3d.at(shelf, z=sz)
        s3d.material(shelf, "brushed_steel", texture=rack_tex)
        parts.append(shelf)
    for ti, tx in enumerate((-300, 300)):
        tray = s3d.extrude(f"drip_tray_{ti}", s3d.rect(540, 480, r=14), 48)
        tray = s3d.pocket(tray, s3d.rect(500, 440, r=8), depth=36, on=tray.face("top"))
        tray = s3d.at(tray, x=tx, z=188)
        s3d.material(tray, "plastic", color="#181b1e", roughness=0.58)
        parts.append(tray)
    hood = s3d.extrude("led_hood", s3d.rect(1080, 220, r=10), 42)
    hood = s3d.at(hood, z=1620)
    s3d.material(hood, "brushed_steel", texture=rack_tex)
    parts.append(hood)
    uv_bar = s3d.box("uv_led_bar", 1020, 160, 10)
    uv_bar = s3d.at(uv_bar, z=1614)
    s3d.material(uv_bar, "light", color="#d86bff", emission=6.0)
    parts.append(uv_bar)
    asm = s3d.assembly("noxes_grow_rack", *parts)
    s3d.at(asm, anchor="-Z", z=0)
    s3d.unwrap(asm)
    return asm


PRESETS = {
    "tactical_smg": preset_tactical_smg,
    "watering_can_pro": preset_watering_can_pro,
    "weapon_crate": preset_weapon_crate,
    "weed_stage1": preset_weed_stage1,
    "weed_stage2": preset_weed_stage2,
    "weed_stage3": preset_weed_stage3,
    "weed_plant_mature": preset_weed_plant_mature,
    "seed_pack": preset_seed_pack,
    "fertilizer_bag": preset_fertilizer_bag,
    "grow_rack": preset_grow_rack,
}


def compute_scene_stats():
    from mathutils import Vector
    tris = 0
    meshes = 0
    mats = set()
    xs, ys, zs = [], [], []
    for obj in bpy.data.objects:
        if obj.type != "MESH":
            continue
        meshes += 1
        obj.data.calc_loop_triangles()
        tris += len(obj.data.loop_triangles)
        for m in obj.data.materials:
            if m:
                mats.add(m.name)
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            xs.append(wc.x)
            ys.append(wc.y)
            zs.append(wc.z)
    if not xs:
        return 0, 0, 0, [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
    return (
        tris,
        meshes,
        len(mats),
        [round(min(xs), 4), round(min(ys), 4), round(min(zs), 4)],
        [round(max(xs), 4), round(max(ys), 4), round(max(zs), 4)],
    )


def render_preview_png(out_png: str, size: int = 512):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_WORKBENCH"
    scene.display.shading.light = "STUDIO"
    scene.display.shading.color_type = "TEXTURE"
    scene.display.shading.show_specular_highlight = True
    scene.view_settings.exposure = 0.65
    scene.render.resolution_x = size
    scene.render.resolution_y = size
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = out_png

    # Frame all mesh objects from 3/4 isometric hero angle
    from mathutils import Vector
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

    cam_data = bpy.data.cameras.new("PreviewCam")
    cam_data.lens = 50.0
    dist = radius * 2.9
    cam_data.clip_start = max(0.1, dist * 0.01)
    cam_data.clip_end = max(10000.0, dist * 10.0)
    cam = bpy.data.objects.new("PreviewCam", cam_data)
    scene.collection.objects.link(cam)
    cam.location = center + Vector((dist * 0.72, -dist * 0.78, dist * 0.42))
    direction = center - cam.location
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam
    bpy.ops.render.render(write_still=True)


def run_job(job_path: str):
    with open(job_path, "r", encoding="utf-8-sig") as f:
        job = json.load(f)

    asset_name = "".join(c if c.isalnum() or c == "_" else "_" for c in str(job.get("assetName", "noxes_asset")))
    output_dir = str(job["outputDir"])
    os.makedirs(output_dir, exist_ok=True)
    tex_px = int(job.get("texturePx", 512))
    preset = job.get("preset")
    custom_code = job.get("code")
    render_icon = bool(job.get("renderIcon", True))

    s3d.empty_scene()

    if preset:
        if preset not in PRESETS:
            raise ValueError(f"Unknown sand3d preset '{preset}'. Valid: {sorted(PRESETS.keys())}")
        if preset in ("weed_stage1", "weed_stage2", "weed_stage3", "weed_plant_mature"):
            result = PRESETS[preset](tex_px=tex_px, leaf_tex_dir=output_dir)
        else:
            result = PRESETS[preset](tex_px=tex_px)
    elif custom_code:
        errs = validate_sand3d_ast(str(custom_code))
        if errs:
            raise ValueError("Unsafe sand3d program rejected: " + "; ".join(errs))
        def _safe_import(name, globals=None, locals=None, fromlist=(), level=0):
            root = name.split(".")[0]
            if root not in ALLOWED_IMPORTS:
                raise ImportError(f"Disallowed import '{name}'")
            if root == "sand3d":
                return s3d
            if root == "math":
                return math
            return __import__(name, globals, locals, fromlist, level)

        safe_builtins = {
            "__import__": _safe_import,
            "range": range, "len": len, "min": min, "max": max, "abs": abs,
            "round": round, "enumerate": enumerate, "zip": zip, "sum": sum,
            "list": list, "tuple": tuple, "dict": dict, "int": int, "float": float,
            "str": str, "bool": bool, "sorted": sorted,
        }
        ns = {"__builtins__": safe_builtins, "s3d": s3d, "math": math}
        exec(compile(str(custom_code), "<sand3d_job>", "exec"), ns, ns)
        build_fn = ns.get("build")
        if callable(build_fn):
            result = build_fn()
        else:
            # First user-defined callable follows sand3d guidelines Rule 1
            callables = [v for k, v in ns.items() if callable(v) and not k.startswith("_") and k not in safe_builtins]
            if not callables:
                raise ValueError("Custom sand3d program must define a build() or top-level assembly function.")
            result = callables[0]()
    else:
        raise ValueError("Job must provide either 'preset' or 'code'.")

    # Enrich any untextured materials with cached CC0 1K PBR maps (Metal/Wood/Plastic/Soil/Fabric/Terracotta)
    noxes_pbr_lib.enrich_scene_materials_with_cc0_pbr()

    glb_path = os.path.join(output_dir, f"{asset_name}.glb")
    if preset in ("weed_stage1", "weed_stage2", "weed_stage3", "weed_plant_mature"):
        # Export entire scene (including alpha-cutout leaf cards) scaled from mm -> metres
        scale_factor = 0.001 if s3d.units() == "mm" else 1.0
        for obj in bpy.data.objects:
            if obj.parent is None and obj.type == "MESH":
                obj.scale = (obj.scale.x * scale_factor, obj.scale.y * scale_factor, obj.scale.z * scale_factor)
                obj.location = (obj.location.x * scale_factor, obj.location.y * scale_factor, obj.location.z * scale_factor)
        bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", export_materials="EXPORT")
        inv = 1.0 / scale_factor
        for obj in bpy.data.objects:
            if obj.parent is None and obj.type == "MESH":
                obj.scale = (obj.scale.x * inv, obj.scale.y * inv, obj.scale.z * inv)
                obj.location = (obj.location.x * inv, obj.location.y * inv, obj.location.z * inv)
    else:
        s3d.export(result, glb_path)

    icon_path = None
    front_icon_path = None
    if render_icon:
        icon_path = os.path.join(output_dir, f"{asset_name}.png")
        front_icon_path = os.path.join(output_dir, f"{asset_name}_front.png")
        try:
            noxes_pbr_lib.render_eevee_studio_views(icon_path, front_icon_path, size=512)
        except Exception as exc:
            print(f"SAND3D_PREVIEW_WARN {exc}", file=sys.stderr)
            icon_path = None
            front_icon_path = None

    tris, meshes, mat_count, bmin, bmax = compute_scene_stats()
    glb_bytes = os.path.getsize(glb_path) if os.path.exists(glb_path) else 0
    budget = {
        "assetName": asset_name,
        "engine": "sand3d",
        "sand3dVersion": s3d.__version__,
        "bpyVersion": bpy.app.version_string,
        "lod0Triangles": tris,
        "meshCount": meshes,
        "materialCount": mat_count,
        "glbBytes": glb_bytes,
        "maxPropLod0Tris": MAX_PROP_LOD0_TRIS,
        "withinPolyBudget": tris <= MAX_PROP_LOD0_TRIS,
        "withinYtdBudget": glb_bytes <= MAX_YTD_BYTES,
        "bboxMin": bmin,
        "bboxMax": bmax,
    }
    report = {
        "passed": True,
        "assetName": asset_name,
        "preset": preset,
        "glbPath": glb_path,
        "iconPath": icon_path,
        "frontIconPath": front_icon_path,
        "budget": budget,
    }
    report_path = os.path.join(output_dir, "sand3d_report.json")
    with open(report_path, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print("SAND3D_JOB_OK", json.dumps(report))


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python noxes_sand3d_worker.py <job.json>", file=sys.stderr)
        sys.exit(2)
    try:
        run_job(sys.argv[1])
    except Exception as exc:
        traceback.print_exc()
        print(f"SAND3D_JOB_ERR {exc}", file=sys.stderr)
        sys.exit(1)
