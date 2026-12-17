-- Product Release System: free-text LAB TEST STATUS.
-- Additive only: adds one nullable column, changes no existing data. Safe to run twice.
-- MUST be applied before the matching app version is deployed, otherwise the Product Release System
-- page fails on the missing column.

ALTER TABLE "ProductHoldReleaseRecord"
  ADD COLUMN IF NOT EXISTS "labStatusText" TEXT;
