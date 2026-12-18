-- Migration: Add line, laser (Laser Machine), rinsing (UV Machine Rinsing),
-- and filling (UV Machine Filling) columns to MaintenancePreventiveInspection (SGMP/03/PMIR).
-- Idempotent migration: safe to run multiple times without affecting existing data.

ALTER TABLE "MaintenancePreventiveInspection"
  ADD COLUMN IF NOT EXISTS "line" TEXT,
  ADD COLUMN IF NOT EXISTS "laser" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "rinsing" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "filling" BOOLEAN NOT NULL DEFAULT false;

-- Backfill legacy printer checkmarks into laser so historical records remain intact
UPDATE "MaintenancePreventiveInspection"
  SET "laser" = true
  WHERE "printer" = true AND "laser" = false;
