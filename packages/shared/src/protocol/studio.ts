import { z } from 'zod';

/**
 * Additive Studio v2 contract for Noxes Cloud Workers & Pure Rust Desktop.
 * Wire envelope v1 (`PROTOCOL_VERSION = '2026-08-12.v1'`) remains untouched
 * for backward compatibility with deployed orchestrators and agents.
 */
export const STUDIO_PROTOCOL_VERSION = '2026-12.v2' as const;

export const DiagnosticSeveritySchema = z.enum(['error', 'warning', 'info']);

export const DiagnosticSchema = z.object({
  tool: z.string(),
  file: z.string(),
  line: z.number().int().positive().nullable().optional(),
  column: z.number().int().positive().nullable().optional(),
  rule: z.string(),
  severity: DiagnosticSeveritySchema,
  message: z.string(),
  suggestedFix: z.string().nullable().optional(),
});

export const CheckResultSchema = z.object({
  name: z.string(),
  passed: z.boolean(),
  skipped: z.boolean().default(false),
  durationMs: z.number().int().nonnegative(),
  summary: z.string(),
});

export const VerificationReportSchema = z.object({
  resourcePath: z.string(),
  passed: z.boolean(),
  escrowProtected: z.boolean().default(false),
  checks: z.array(CheckResultSchema),
  diagnostics: z.array(DiagnosticSchema),
  summary: z.string(),
  durationMs: z.number().int().nonnegative(),
});

export const ComputeTargetSchema = z.enum([
  'cloud_cpu',
  'cloud_fx_server',
  'cloud_blender',
  'cloud_gpu3d',
  'local_optional',
]);

export const CloudJobKindSchema = z.enum([
  'verify.bundle',
  'sandbox.boot',
  'sandbox.test',
  'sandbox.fuzz',
  'nui.verify',
  'blender.prop',
  'blender.weapon_skin',
  'blender.weapon',
  'blender.vehicle',
  'blender.icon',
  'asset3d.generate',
  'asset3d.multiview',
  'map.export_cwproj',
  'map.validate_ymap',
  'rea.inspect',
]);

export const CloudJobStatusSchema = z.enum([
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
  'blocked_policy',
]);

export const CloudJobRequestSchema = z.object({
  jobId: z.string().min(1),
  serverId: z.string().min(1),
  kind: CloudJobKindSchema,
  target: ComputeTargetSchema,
  payload: z.record(z.unknown()),
  maxCostUsd: z.number().nonnegative().optional(),
});

export const AssetKindSchema = z.enum([
  'prop',
  'prop_stage',
  'weapon_skin',
  'weapon',
  'vehicle_livery',
  'vehicle',
  'icon',
  'ymap',
]);

export const AssetManifestItemSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  kind: AssetKindSchema,
  description: z.string(),
  stage: z.number().int().nonnegative().optional(),
  referenceImageUrl: z.string().url().optional(),
  targetHeightMeters: z.number().positive().optional(),
  lodTargets: z.tuple([z.number().int().positive(), z.number().int().positive(), z.number().int().positive()]).optional(),
  generateIcon: z.boolean().default(true),
  collisionMaterial: z.string().default('DEFAULT'),
});

export const StreamingBudgetReportSchema = z.object({
  assetName: z.string(),
  ytdBytes: z.number().int().nonnegative(),
  ytdOver16Mb: z.boolean(),
  hasMipmaps: z.boolean(),
  hasCollision: z.boolean(),
  lodTriangles: z.object({
    lod0: z.number().int().nonnegative(),
    lod1: z.number().int().nonnegative().optional(),
    lod2: z.number().int().nonnegative().optional(),
  }),
  passed: z.boolean(),
  warnings: z.array(z.string()),
});

export const BundleChangeSchema = z.object({
  bundleId: z.string().min(1),
  serverId: z.string().min(1),
  title: z.string().min(1),
  filesTouched: z.array(z.string()),
  assets: z.array(AssetManifestItemSchema).default([]),
  verification: VerificationReportSchema.optional(),
  budgets: z.array(StreamingBudgetReportSchema).default([]),
  gitCheckpointSha: z.string().regex(/^[0-9a-fA-F]{7,40}$/).optional(),
  previewGlbUrls: z.array(z.string().url()).default([]),
  iconUrls: z.array(z.string().url()).default([]),
  codewalkerProjectPath: z.string().optional(),
});

export type Diagnostic = z.infer<typeof DiagnosticSchema>;
export type CheckResult = z.infer<typeof CheckResultSchema>;
export type VerificationReport = z.infer<typeof VerificationReportSchema>;
export type ComputeTarget = z.infer<typeof ComputeTargetSchema>;
export type CloudJobKind = z.infer<typeof CloudJobKindSchema>;
export type CloudJobStatus = z.infer<typeof CloudJobStatusSchema>;
export type CloudJobRequest = z.infer<typeof CloudJobRequestSchema>;
export type AssetManifestItem = z.infer<typeof AssetManifestItemSchema>;
export type StreamingBudgetReport = z.infer<typeof StreamingBudgetReportSchema>;
export type BundleChange = z.infer<typeof BundleChangeSchema>;
