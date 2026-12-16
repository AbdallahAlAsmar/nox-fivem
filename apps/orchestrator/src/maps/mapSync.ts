export interface MapEntity {
  archetypeName: string;
  x: number;
  y: number;
  z: number;
  headingDeg?: number;
  scaleXY?: number;
  scaleZ?: number;
  lodDist?: number;
  flags?: number;
}

export interface PlacementIssue {
  rule: 'map.out_of_bounds' | 'map.overlap' | 'map.floating_outlier' | 'map.invalid_coord';
  severity: 'error' | 'warning';
  archetypeName: string;
  message: string;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function yawDegToQuat(deg: number): { x: number; y: number; z: number; w: number } {
  const rad = (deg * Math.PI) / 180;
  return { x: 0, y: 0, z: Math.sin(rad / 2), w: Math.cos(rad / 2) };
}

function quatToYawDeg(z: number, w: number): number {
  const yaw = 2 * Math.atan2(z, w);
  const deg = (yaw * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/**
 * Clean-room CodeWalker/Sollumz-compatible `.ymap.xml` generator.
 * Allows power users to inspect/reposition generated props in their own local
 * CodeWalker install and sync updated coordinates straight back into config.lua.
 */
export function generateYmapXml(mapName: string, entities: MapEntity[]): string {
  const safeName = escapeXml(mapName);
  const xs = entities.map((e) => e.x);
  const ys = entities.map((e) => e.y);
  const zs = entities.map((e) => e.z);
  const minX = entities.length ? Math.min(...xs) - 5 : 0;
  const minY = entities.length ? Math.min(...ys) - 5 : 0;
  const minZ = entities.length ? Math.min(...zs) - 5 : 0;
  const maxX = entities.length ? Math.max(...xs) + 5 : 0;
  const maxY = entities.length ? Math.max(...ys) + 5 : 0;
  const maxZ = entities.length ? Math.max(...zs) + 5 : 0;

  const items = entities
    .map((e) => {
      const q = yawDegToQuat(e.headingDeg ?? 0);
      const scaleXY = e.scaleXY ?? 1.0;
      const scaleZ = e.scaleZ ?? 1.0;
      const lodDist = e.lodDist ?? 120.0;
      const flags = e.flags ?? 32;
      return `    <Item type="CEntityDef">
      <archetypeName>${escapeXml(e.archetypeName)}</archetypeName>
      <flags value="${flags}" />
      <guid value="0" />
      <position x="${e.x.toFixed(4)}" y="${e.y.toFixed(4)}" z="${e.z.toFixed(4)}" />
      <rotation x="${q.x.toFixed(6)}" y="${q.y.toFixed(6)}" z="${q.z.toFixed(6)}" w="${q.w.toFixed(6)}" />
      <scaleXY value="${scaleXY.toFixed(4)}" />
      <scaleZ value="${scaleZ.toFixed(4)}" />
      <parentIndex value="-1" />
      <lodDist value="${lodDist.toFixed(1)}" />
      <childLodDist value="0.0" />
      <lodLevel>LODTYPES_DEPTH_ORPHANHD</lodLevel>
      <numChildren value="0" />
      <priorityLevel>PRI_REQUIRED</priorityLevel>
      <extensions />
      <ambientOcclusionMultiplier value="255" />
      <artificialAmbientOcclusion value="255" />
      <tintValue value="0" />
    </Item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<CMapData>
  <name>${safeName}</name>
  <parent />
  <flags value="0" />
  <contentFlags value="0" />
  <streamingExtentsMin x="${(minX - 150).toFixed(4)}" y="${(minY - 150).toFixed(4)}" z="${(minZ - 50).toFixed(4)}" />
  <streamingExtentsMax x="${(maxX + 150).toFixed(4)}" y="${(maxY + 150).toFixed(4)}" z="${(maxZ + 50).toFixed(4)}" />
  <entitiesExtentsMin x="${minX.toFixed(4)}" y="${minY.toFixed(4)}" z="${minZ.toFixed(4)}" />
  <entitiesExtentsMax x="${maxX.toFixed(4)}" y="${maxY.toFixed(4)}" z="${maxZ.toFixed(4)}" />
  <entities>
${items}
  </entities>
  <containerLods />
  <boxOccluders />
  <occludeModels />
  <physicsDictionaries />
  <instancedData />
  <timeCycleModifiers />
  <carGenerators />
  <LODLightsSOA />
  <DistantLODLightsSOA />
  <block />
</CMapData>
`;
}

/**
 * Generates a companion `.cwproj` XML project referencing local `.ymap.xml` and
 * `.ytyp.xml` files. Never bundles or invokes proprietary CodeWalker binaries.
 */
export function generateCwprojXml(
  projectName: string,
  ymapRelativePaths: string[],
  ytypRelativePaths: string[],
): string {
  const ymaps = ymapRelativePaths
    .map((p) => `    <Item>${escapeXml(p)}</Item>`)
    .join('\n');
  const ytyps = ytypRelativePaths
    .map((p) => `    <Item>${escapeXml(p)}</Item>`)
    .join('\n');

  return `<CodeWalkerProject>
  <Name>${escapeXml(projectName)}</Name>
  <Version value="1" />
  <YmapFilenames>
${ymaps}
  </YmapFilenames>
  <YtypFilenames>
${ytyps}
  </YtypFilenames>
  <YbnFilenames />
  <YndFilenames />
  <YnvFilenames />
  <TrainsFilenames />
  <ScenarioFilenames />
  <AudioRelFilenames />
</CodeWalkerProject>
`;
}

/**
 * Parse entities back out of a CodeWalker-edited `.ymap.xml` file so Noxes can
 * update `config.lua` coordinates after the user repositions props in 3D.
 */
export function parseYmapXml(xml: string): MapEntity[] {
  const entities: MapEntity[] = [];
  const itemRegex = /<Item\s+type="CEntityDef">([\s\S]*?)<\/Item>/g;
  let match: RegExpExecArray | null;

  while ((match = itemRegex.exec(xml)) !== null) {
    const block = match[1];
    const archMatch = block.match(/<archetypeName>([^<]+)<\/archetypeName>/);
    const posMatch = block.match(
      /<position\s+x="([-\d.]+)"\s+y="([-\d.]+)"\s+z="([-\d.]+)"\s*\/>/,
    );
    if (!archMatch || !posMatch) continue;

    const rotMatch = block.match(
      /<rotation\s+x="([-\d.]+)"\s+y="([-\d.]+)"\s+z="([-\d.]+)"\s+w="([-\d.]+)"\s*\/>/,
    );
    const scaleXYMatch = block.match(/<scaleXY\s+value="([-\d.]+)"\s*\/>/);
    const scaleZMatch = block.match(/<scaleZ\s+value="([-\d.]+)"\s*\/>/);
    const lodMatch = block.match(/<lodDist\s+value="([-\d.]+)"\s*\/>/);

    const headingDeg = rotMatch
      ? quatToYawDeg(Number(rotMatch[3]), Number(rotMatch[4]))
      : 0;

    entities.push({
      archetypeName: archMatch[1].trim(),
      x: Number(posMatch[1]),
      y: Number(posMatch[2]),
      z: Number(posMatch[3]),
      headingDeg: Math.round(headingDeg * 100) / 100,
      scaleXY: scaleXYMatch ? Number(scaleXYMatch[1]) : 1.0,
      scaleZ: scaleZMatch ? Number(scaleZMatch[1]) : 1.0,
      lodDist: lodMatch ? Number(lodMatch[1]) : 120.0,
    });
  }
  return entities;
}

export function validateMapPlacements(entities: MapEntity[]): {
  passed: boolean;
  issues: PlacementIssue[];
} {
  const issues: PlacementIssue[] = [];
  const validZs: number[] = [];

  for (const e of entities) {
    if (![e.x, e.y, e.z].every((n) => Number.isFinite(n))) {
      issues.push({
        rule: 'map.invalid_coord',
        severity: 'error',
        archetypeName: e.archetypeName,
        message: `Non-finite coordinates on '${e.archetypeName}'`,
      });
      continue;
    }
    if (Math.abs(e.x) > 6000 || Math.abs(e.y) > 8000 || e.z < -200 || e.z > 1500) {
      issues.push({
        rule: 'map.out_of_bounds',
        severity: 'error',
        archetypeName: e.archetypeName,
        message: `'${e.archetypeName}' at (${e.x}, ${e.y}, ${e.z}) is outside playable GTA V map bounds`,
      });
    }
    validZs.push(e.z);
  }

  // Detect overlapping props (< 0.4m separation)
  for (let i = 0; i < entities.length; i++) {
    for (let j = i + 1; j < entities.length; j++) {
      const a = entities[i];
      const b = entities[j];
      const dist = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
      if (dist < 0.4) {
        issues.push({
          rule: 'map.overlap',
          severity: 'warning',
          archetypeName: b.archetypeName,
          message: `'${a.archetypeName}' and '${b.archetypeName}' overlap (${dist.toFixed(2)}m apart)`,
        });
      }
    }
  }

  // Flag floating/sunken outlier props (> 5m from cluster median Z)
  if (validZs.length >= 3) {
    const sorted = [...validZs].sort((a, b) => a - b);
    const medianZ = sorted[Math.floor(sorted.length / 2)];
    for (const e of entities) {
      if (Number.isFinite(e.z) && Math.abs(e.z - medianZ) > 5.0) {
        issues.push({
          rule: 'map.floating_outlier',
          severity: 'warning',
          archetypeName: e.archetypeName,
          message: `'${e.archetypeName}' Z=${e.z.toFixed(2)} deviates ${(e.z - medianZ).toFixed(2)}m from cluster median ${medianZ.toFixed(2)} (check ground snap)`,
        });
      }
    }
  }

  return {
    passed: !issues.some((i) => i.severity === 'error'),
    issues,
  };
}

export function syncEntitiesToLuaConfig(entities: MapEntity[]): string {
  return entities
    .map(
      (e) =>
        `    { model = '${e.archetypeName}', coords = vector4(${e.x.toFixed(2)}, ${e.y.toFixed(2)}, ${e.z.toFixed(2)}, ${(e.headingDeg ?? 0).toFixed(2)}) },`,
    )
    .join('\n');
}
