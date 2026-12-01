ALTER TABLE "Build" ADD COLUMN "draftEpoch" TEXT NOT NULL DEFAULT '';

-- Preserve historical snapshots and backfill the lightweight list metadata.
ALTER TABLE "BuildRevision"
  ADD COLUMN "itemCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "dayCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "buildName" TEXT NOT NULL DEFAULT 'Build';
UPDATE "BuildRevision" SET
  "itemCount" = CASE WHEN jsonb_typeof(snapshot->'items') = 'array' THEN jsonb_array_length(snapshot->'items') ELSE 0 END,
  "dayCount" = CASE WHEN jsonb_typeof(snapshot->'days') = 'array' THEN jsonb_array_length(snapshot->'days') ELSE 0 END,
  "buildName" = CASE WHEN jsonb_typeof(snapshot->'name') = 'string' THEN snapshot->>'name' ELSE 'Build' END;

CREATE TABLE "RequestBudget" (
  "key" TEXT NOT NULL PRIMARY KEY,
  "count" INTEGER NOT NULL,
  "resetAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "RequestBudget_resetAt_idx" ON "RequestBudget"("resetAt");
