-- Migration: Add SGMP/15/RMIR(W) - Raw Material Inspection Report (Warehouse)
-- Idempotent migration: safe to run multiple times without affecting existing tables.

CREATE TABLE IF NOT EXISTS "MaintenanceRMIRW" (
  "id" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "itemName" TEXT NOT NULL,
  "batchNo" TEXT NOT NULL,
  "purchaseOrderNo" TEXT,
  "invoiceNo" TEXT,
  "dateReceived" TIMESTAMP(3) NOT NULL,
  "quantityReceived" TEXT NOT NULL,
  "labelsOnPackaging" TEXT NOT NULL,
  "quantityBalance" TEXT,
  "packagingCleanliness" TEXT NOT NULL,
  "packagingIntegrity" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "packagingOthers" TEXT,
  "transporterName" TEXT,
  "coaReceived" BOOLEAN NOT NULL DEFAULT false,
  "msdsReceived" BOOLEAN NOT NULL DEFAULT false,
  "supplierName" TEXT NOT NULL,
  "supplierAddress" TEXT,
  "toBeStoredAt" TEXT,
  "typeOfPacking" TEXT,
  "preparedBy" TEXT NOT NULL,
  "preparedSignature" TEXT,
  "verifiedBy" TEXT,
  "verifiedSignature" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MaintenanceRMIRW_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "MaintenanceRMIRW_date_idx"
  ON "MaintenanceRMIRW"("date");
