# Textures: detail finer than the faces

A colour function gives one colour per face; a texture gives detail finer than the faces: relief as a
normal map, roughness and colour, baked into maps over one tile and repeated over the part at the scale
`unwrap` laid it out. The geometry stays as it is. Only the GLB carries the maps; OBJ, USDA, IFC and
URDF get the texture's mean colour, with a warning.

```python
import sand3d as s3d

grain = s3d.pattern("perlin", 9, octaves=2)                    # skin grain, 9 mm apart
pores = s3d.pattern("bubbles", 6, density=0.3)                 # small round pits, 6 mm apart
skin = s3d.texture(36, px=1024,                                # a 36 mm tile, 1024 px a side
                   height=0.3 * grain - 0.4 * pores,           # in program units: shallow
                   roughness=(0.5 + 0.5 * grain, 0.35, 0.7))   # duller where the grain is high
purse = s3d.scale(s3d.sphere("purse", 80), (1.4, 1, 0.6))      # the geometry, finished first
s3d.material(purse, "leather", texture=skin)
s3d.unwrap(purse)                                              # last, once, on the whole object
s3d.export(purse, "purse.glb")
```

## The order

1. Build and place the geometry; finish every edit.
2. `material(part, kind, texture=...)`, on a part or on a group (its parts inherit it).
3. `unwrap` last, once: an edit after it leaves the UVs of what it touches behind. Without UVs a part
   wears its texture's mean colour, as other formats do.

## Unwrap

- `by="shape"` (the default) for made things: planes as they are, walls and cones unrolled, fillets
  on their wall, V up the world on walls.
- `by="build"` for what a `wire`, `sweep`, `loft`, `revolve` or `cylinder` made, even after
  `displace`, `bend` or `twist`: one strip, V along the path, U around, and flat caps; quick on dense
  meshes. Lengthwise detail (fibres, grain, veins) goes along V. A closed path is cut where it
  closes; a hollow profile (a tube, a cup) gets one strip per wall.
- One call puts its parts in one atlas at one scale; a tile covers the same length on every part.

## Patterns

- `perlin`, `ridged`, `turbulence`, `cells`, `creases` and `stripes` run from -1 to 1; `strands` and
  `bubbles` from 0 to 1. `size` is how far features are apart; a pair `(along U, along V)` makes
  them long (brushed metal `(60, 0.2)`, fibres `(2.5, 70)`).
- They add, multiply and mix like numbers: `0.5 + 0.5 * p` maps -1..1 to 0..1; `abs`, `.min`,
  `.max`, `.clip`; `.levels(low, high)` gives 0 below `low`, 1 above `high`; `.warp(other, amount)`
  bends one by another, so cells and veins lose their straight lines.
- In a `roughness` or `color` ramp, values below 0 count as 0.

## The tile

- Hold whole features: for `bubbles`, a tile of `(m × pitch, n × pitch × √3)` keeps the staggered rows
  whole. A tile a quarter to half the object hides its repetition.
- A texel is `tile / px` wide: features under four texels blur. The smallest feature worth drawing is
  about 1/150 of the object; finer relief turns to moiré on screen.
- `height` is in program units: a dimple about a quarter of its radius deep, grain a fraction of a unit.
  Steep relief reads as a crater with a hard rim.

## Make it read as one material

- Use the same pattern in `height`, `roughness` and `color`: what is hollow is also darker or duller.
- `color=(pattern, "#low", …, "#high")` replaces the material's colour; `roughness=(pattern, low,
  high)` replaces its roughness.
- A colour function still colours each face; the texture's relief and roughness lie over it.

## Recipes

| Look | Pattern |
|---|---|
| Skin, leather grain | `perlin(9, octaves=2)`, 0.2 to 0.4 units of height |
| Pebbled leather, cracked paint | `cells(1.6, octaves=2).warp(perlin(3), 0.5)` |
| Brushed metal | `perlin((40, 0.25), octaves=2)`, height 0.004, roughness 0.25 to 0.45 |
| Marble veins | `ridged(30, octaves=3).warp(perlin(20, octaves=2), 1.2).levels(0.55, 0.95)` in a colour ramp |
| Paper, kraft, felt | `strands((3, 0.15), density=3)` plus a slow `perlin` |
| Wood fibres, stalks | `perlin((2.5, 70), octaves=2)`, long along V |
| Bubbles, pores, dots | `bubbles(pitch, density=...)` |
| Corrugation, ribs | `stripes(pitch)` |
