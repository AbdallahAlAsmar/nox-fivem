-- Studio Bundles Schema Sync (additive, zero data loss)
ALTER TABLE "changes"
  ADD COLUMN IF NOT EXISTS "bundleId" TEXT,
  ADD COLUMN IF NOT EXISTS "verificationReport" JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS "artifacts" JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE INDEX IF NOT EXISTS "changes_bundleId_idx" ON "changes"("bundleId");

CREATE TABLE IF NOT EXISTS "studio_assets" (
  "id" TEXT NOT NULL,
  "serverId" TEXT NOT NULL,
  "bundleId" TEXT,
  "name" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "tags" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "glbUrl" TEXT,
  "ydrXmlUrl" TEXT,
  "iconUrl" TEXT,
  "budgetReport" JSONB NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "studio_assets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "studio_assets_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "studio_assets_serverId_kind_idx" ON "studio_assets"("serverId", "kind");
CREATE INDEX IF NOT EXISTS "studio_assets_bundleId_idx" ON "studio_assets"("bundleId");

CREATE TABLE IF NOT EXISTS "verification_runs" (
  "id" TEXT NOT NULL,
  "serverId" TEXT NOT NULL,
  "changeId" TEXT,
  "resourcePath" TEXT NOT NULL,
  "engine" TEXT NOT NULL,
  "passed" BOOLEAN NOT NULL,
  "escrowProtected" BOOLEAN NOT NULL DEFAULT false,
  "errorSignature" TEXT,
  "checks" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "diagnostics" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "summary" TEXT NOT NULL,
  "durationMs" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "verification_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "verification_runs_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "verification_runs_changeId_fkey" FOREIGN KEY ("changeId") REFERENCES "changes"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "verification_runs_serverId_createdAt_idx" ON "verification_runs"("serverId", "createdAt");
CREATE INDEX IF NOT EXISTS "verification_runs_changeId_idx" ON "verification_runs"("changeId");

CREATE TABLE IF NOT EXISTS "sandbox_runs" (
  "id" TEXT NOT NULL,
  "serverId" TEXT NOT NULL,
  "changeId" TEXT,
  "mode" TEXT NOT NULL,
  "passed" BOOLEAN NOT NULL,
  "testsPassed" INTEGER NOT NULL DEFAULT 0,
  "testsFailed" INTEGER NOT NULL DEFAULT 0,
  "fuzzedEvents" INTEGER NOT NULL DEFAULT 0,
  "exploitFindings" INTEGER NOT NULL DEFAULT 0,
  "diagnostics" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "summary" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "sandbox_runs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "sandbox_runs_serverId_fkey" FOREIGN KEY ("serverId") REFERENCES "servers"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "sandbox_runs_changeId_fkey" FOREIGN KEY ("changeId") REFERENCES "changes"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "sandbox_runs_serverId_createdAt_idx" ON "sandbox_runs"("serverId", "createdAt");
CREATE INDEX IF NOT EXISTS "sandbox_runs_changeId_idx" ON "sandbox_runs"("changeId");
