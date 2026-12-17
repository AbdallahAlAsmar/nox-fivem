/**
 * Curated CC0-1.0 3D Resource & Tool Catalog derived from `agmmnn/awesome-blender`
 * (Public Domain / CC0-1.0). Helps the agent recommend or fetch real CC0 PBR
 * texture maps, HDRIs, base meshes, and automated UV tools instead of flat colors.
 */

export interface AwesomeBlenderEntry {
  id: string;
  title: string;
  category: 'pbr_texture' | 'hdri' | '3d_model' | 'uv_tool' | 'modeling_tool';
  url: string;
  license: string;
  bestFor: string;
}

export const AWESOME_BLENDER_CC0_CATALOG: AwesomeBlenderEntry[] = [
  {
    id: 'poly-haven-textures',
    title: 'Poly Haven Textures',
    category: 'pbr_texture',
    url: 'https://polyhaven.com/textures',
    license: 'CC0-1.0',
    bestFor: 'Scanned metal, concrete, wood, brick, soil, and foliage PBR maps (up to 4K/8K).',
  },
  {
    id: 'ambientcg',
    title: 'ambientCG',
    category: 'pbr_texture',
    url: 'https://ambientcg.com/',
    license: 'CC0-1.0',
    bestFor: 'Seamless albedo/normal/roughness/metallic/AO texture sets for FiveM props and weapons.',
  },
  {
    id: 'cgbookcase',
    title: 'cgbookcase',
    category: 'pbr_texture',
    url: 'https://www.cgbookcase.com/textures',
    license: 'CC0-1.0',
    bestFor: 'Clean architectural, fabric, metal, and wood PBR texture maps.',
  },
  {
    id: 'cc0-materials',
    title: 'CC0 Materials',
    category: 'pbr_texture',
    url: 'https://cc0materials.com/',
    license: 'CC0-1.0',
    bestFor: '4K PBR materials with both OpenGL and DirectX normal maps (ideal for GTA V/FiveM).',
  },
  {
    id: 'texturecan',
    title: 'TextureCan',
    category: 'pbr_texture',
    url: 'https://www.texturecan.com/',
    license: 'CC0-1.0',
    bestFor: 'Game-dev ready weathered metal, gun grip, fabric, and industrial surface textures.',
  },
  {
    id: '3dtexturesme',
    title: '3DTextures.me',
    category: 'pbr_texture',
    url: 'https://3dtextures.me/',
    license: 'CC0-1.0',
    bestFor: 'Seamless stylized and realistic PBR materials.',
  },
  {
    id: 'textureninja',
    title: 'Texture.Ninja',
    category: 'pbr_texture',
    url: 'https://texture.ninja/',
    license: 'CC0-1.0',
    bestFor: 'Photographic decals, cutouts, and weathering reference sheets.',
  },
  {
    id: 'poly-haven-hdris',
    title: 'Poly Haven HDRIs',
    category: 'hdri',
    url: 'https://polyhaven.com/hdris',
    license: 'CC0-1.0',
    bestFor: 'Studio and outdoor lookdev HDRIs for rendering realistic metallic weapon/car previews.',
  },
  {
    id: 'grab3d',
    title: 'Grab3D',
    category: '3d_model',
    url: 'https://grab3d.com',
    license: 'CC0-1.0',
    bestFor: '3,000+ CC0 3D models in .blend/GLB/FBX/OBJ/USDZ for prop kitbashing.',
  },
  {
    id: 'foil-uv',
    title: 'foil (Auto-UV & Atlas Packing)',
    category: 'uv_tool',
    url: 'https://github.com/codepawl/foil',
    license: 'Open Source',
    bestFor: 'Fast Rust CLI/library automatic UV unwrapping and atlas packing for game assets.',
  },
  {
    id: 'sculta-brep',
    title: 'Sculta',
    category: 'modeling_tool',
    url: 'https://github.com/wrong-nebula/sculta',
    license: 'Open Source',
    bestFor: 'Lightweight headless Rust B-rep 3D modeling reference.',
  },
];

export function queryAwesomeBlenderCatalog(
  category?: AwesomeBlenderEntry['category'],
  keyword?: string,
): AwesomeBlenderEntry[] {
  const kw = (keyword || '').trim().toLowerCase();
  return AWESOME_BLENDER_CC0_CATALOG.filter((e) => {
    if (category && e.category !== category) return false;
    if (!kw) return true;
    return (
      e.title.toLowerCase().includes(kw) ||
      e.bestFor.toLowerCase().includes(kw) ||
      e.id.toLowerCase().includes(kw)
    );
  });
}
