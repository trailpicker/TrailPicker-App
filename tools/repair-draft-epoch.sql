-- Run only if the configured database is missing the Build.draftEpoch column.
-- This additive repair preserves every build and existing epoch value.
ALTER TABLE "Build" ADD COLUMN IF NOT EXISTS "draftEpoch" TEXT NOT NULL DEFAULT '';
