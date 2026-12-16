-- Migration: Add Line 1 Rinsing indicator lamp, Line 2 Rinsing/Filling indicator lamps, and Line 2 Total Running Hour to ProductionUVMachineChecklist
-- Idempotent migration: safe to run multiple times without affecting existing records.

ALTER TABLE "ProductionUVMachineChecklist"
  ADD COLUMN IF NOT EXISTS "line1RinsingStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "line2RinsingStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "line2FillingStatus" TEXT,
  ADD COLUMN IF NOT EXISTS "line2TotalRunningHours" TEXT;
