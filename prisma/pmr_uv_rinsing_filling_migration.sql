-- Migration: Add UV Machine Rinsing and UV Machine Filling checkboxes to MaintenancePreventiveRecord (SGMP/03/PMR)
-- Effective from October 2026 onward (months before October 2026 retain the original 17-machine PMR layout).
-- Idempotent migration: safe to run multiple times without affecting existing records.

ALTER TABLE "MaintenancePreventiveRecord"
  ADD COLUMN IF NOT EXISTS "uvMachineRinsing" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "uvMachineFilling" BOOLEAN NOT NULL DEFAULT false;
