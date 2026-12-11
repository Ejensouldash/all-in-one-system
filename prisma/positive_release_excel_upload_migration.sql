-- Additive migration for Positive Release System Excel Upload & extended columns.
-- Adds importedQuantity, totalPalletText, remarks, and source to ProductHoldReleaseRecord.
-- Fully idempotent and preserves all existing records, COA links, and audit trails.

ALTER TABLE "ProductHoldReleaseRecord"
  ADD COLUMN IF NOT EXISTS "importedQuantity" INTEGER,
  ADD COLUMN IF NOT EXISTS "totalPalletText" TEXT,
  ADD COLUMN IF NOT EXISTS "remarks" TEXT,
  ADD COLUMN IF NOT EXISTS "source" TEXT NOT NULL DEFAULT 'DAILY_KAR';

CREATE INDEX IF NOT EXISTS "ProductHoldReleaseRecord_source_idx"
  ON "ProductHoldReleaseRecord"("source");
