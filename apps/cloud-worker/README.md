# Noxes Cloud Worker Pools

Paying customers only install the thin native Windows `noxes-rust-desktop` app. Heavy build, test, rendering, and AI 3D tasks execute here:

1. **CPU Verify Pool** (`Dockerfile.cpu-verify`) — Runs `noxes-verify`, `luac54`, Selene, LuaLS (FiveM natives), `tsc`/`esbuild`, `dotnet build`, SQL checks, and Playwright NUI verification.
2. **FXServer Sandbox Pool** *(Phase 2)* — Ephemeral isolated FXServer instances on loopback ports for smoke boot tests, CfxLua scenario tests, and exploit/economy fuzz replay.
3. **Blender + Sollumz Pool** (`Dockerfile.blender-studio`) — Headless `bpy` + Sollumz + `szio` (MIT) worker for props, multi-stage weed/farm assets, weapon skins, LODs, collisions, DDS mipmaps, GLB previews, and 512x512 transparent inventory icons.
4. **GPU 3D & Texture Pool** *(Phase 3/5)* — Open-weights **TRELLIS** (MIT) / **Hunyuan3D** or cost-capped cloud 3D APIs + multi-view reference sheet generator.
5. **Optional `morluto/rea` Read-Only Analysis Worker** *(Phase 6)* — Inspects authorized compiled `.net.dll` scripts and crash dumps only; strictly blocks FiveM Cfx Asset Escrow (`.fxap`).

## Legal Guardrails
- No GTA V / Rockstar game assets hosted in Noxes Cloud.
- No bundled or reverse-engineered `dexyfex/CodeWalker` binaries (power users sync locally via `.cwproj`/XML).
- Verify Cfx.re `PyMateria` commercial server-side license terms before enabling direct binary export in paid cloud workers.
