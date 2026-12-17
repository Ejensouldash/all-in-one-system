-- Migration: Add SGMP/15/MTF - Material Transfer Form (Warehouse)
-- Idempotent migration: safe to run multiple times without affecting existing tables.

CREATE TABLE IF NOT EXISTS "MaintenanceMTF" (
  "id" TEXT NOT NULL,
  "transferDate" TIMESTAMP(3) NOT NULL,
  "requestDate" TIMESTAMP(3) NOT NULL,
  "transferInLocation" TEXT NOT NULL,
  "preparedBy" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "receivedBy" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "bottles" JSONB NOT NULL,
  "labels" JSONB NOT NULL,
  "cartonBoxes" JSONB NOT NULL,
  "caps" JSONB NOT NULL,
  "remarks" TEXT,
  "verifiedBy" TEXT,
  "verifiedSignature" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MaintenanceMTF_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "MaintenanceMTF_transferDate_idx"
  ON "MaintenanceMTF"("transferDate");

CREATE INDEX IF NOT EXISTS "MaintenanceMTF_requestDate_idx"
  ON "MaintenanceMTF"("requestDate");
