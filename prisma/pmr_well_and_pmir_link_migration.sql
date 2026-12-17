-- Idempotent additive schema migration:
-- 1. Add `well` boolean column to SGMP/03/PMR (MaintenancePreventiveRecord) for parity with SGMP/03/PMIR.
-- 2. Add `pmcOccurrenceIds` text[] column to SGMP/03/PMIR (MaintenancePreventiveInspection) for bidirectional PMC linkage.

ALTER TABLE "MaintenancePreventiveRecord"
  ADD COLUMN IF NOT EXISTS "well" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "MaintenancePreventiveInspection"
  ADD COLUMN IF NOT EXISTS "pmcOccurrenceIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
