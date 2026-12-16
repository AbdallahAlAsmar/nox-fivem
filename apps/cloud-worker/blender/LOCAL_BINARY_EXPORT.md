# Binary RAGE Export & PyMateria Licensing Guide

## Verified License Finding (Cfx.re PyMateria Section 2.2)
Cfx.re's **PyMateria License Agreement** (`https://static.cfx.re/PyMateria-License-Agreement.pdf`) prohibits bundling/redistributing the `pymateria` wheel OR exposing it as a third-party commercial SaaS backend.

## Compliant Architecture Used by Noxes
1. **Noxes Cloud Blender Pool**: Uses **Blender (GPL) + Sollumz (GPL) + `Sollumz/szio` (MIT)** to generate `.glb` previews, `512x512` transparent PNG icons, and CodeWalker/Sollumz XML files (`.ydr.xml`, `.ytyp.xml`, `.ymap.xml`). **Zero `pymateria` runs on Noxes Cloud servers.**
2. **Optional Local User Opt-In**: If a creator wants direct binary `.ydr`/`.ybn`/`.yft` export on their own Windows PC, they install `pymateria` directly from Cfx.re under their own license agreement:
   ```powershell
   pip install --extra-index-url https://static.cfx.re/whl/ pymateria
   set NOXES_LOCAL_PYMATERIA_USER_OPT_IN=1
   ```
   Alternatively, open the generated `.cwproj` directly inside your own locally installed CodeWalker to import XML and save binaries.
