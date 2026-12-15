-- Migration: Add SGMP/22/STF (GmpStockTransferOverride) & SGMP/22/DFGDR (GmpDfgdrRecord, GmpDfgdrRowOverride)
-- Idempotent migration: safe to run multiple times without affecting existing tables.

CREATE TABLE IF NOT EXISTS "GmpStockTransferOverride" (
  "id" TEXT NOT NULL,
  "handoverId" TEXT,
  "isManual" BOOLEAN NOT NULL DEFAULT false,
  "transferNo" TEXT,
  "transferDate" DATE,
  "transferTo" TEXT NOT NULL DEFAULT 'BOMSB',
  "transferTime" TEXT,
  "itemsJson" JSONB,
  "senderNameOverride" TEXT,
  "recipientNameOverride" TEXT,
  "showSenderStamp" BOOLEAN NOT NULL DEFAULT true,
  "showRecipientStamp" BOOLEAN,
  "remarks" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GmpStockTransferOverride_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GmpStockTransferOverride_handoverId_key"
  ON "GmpStockTransferOverride"("handoverId");

CREATE INDEX IF NOT EXISTS "GmpStockTransferOverride_transferDate_idx"
  ON "GmpStockTransferOverride"("transferDate");

CREATE TABLE IF NOT EXISTS "GmpDfgdrRecord" (
  "id" TEXT NOT NULL,
  "distributionDate" DATE NOT NULL,
  "preparedBy" TEXT NOT NULL DEFAULT 'Ariffin Halim',
  "preparedSignature" TEXT,
  "verifiedBy" TEXT,
  "verifiedSignature" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "remarks" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GmpDfgdrRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GmpDfgdrRecord_distributionDate_key"
  ON "GmpDfgdrRecord"("distributionDate");

CREATE TABLE IF NOT EXISTS "GmpDfgdrRowOverride" (
  "id" TEXT NOT NULL,
  "recordId" TEXT NOT NULL,
  "sourceKey" TEXT,
  "isManual" BOOLEAN NOT NULL DEFAULT false,
  "isHidden" BOOLEAN NOT NULL DEFAULT false,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "sku" TEXT NOT NULL,
  "qtyBox" INTEGER NOT NULL,
  "remarks" TEXT,
  "batchNumber" TEXT NOT NULL,
  "destination" TEXT NOT NULL DEFAULT 'BOMSB',
  "internalVehicleNo" TEXT,
  "externalVehicleNo" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GmpDfgdrRowOverride_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GmpDfgdrRowOverride_recordId_sourceKey_key"
  ON "GmpDfgdrRowOverride"("recordId", "sourceKey");

CREATE INDEX IF NOT EXISTS "GmpDfgdrRowOverride_recordId_idx"
  ON "GmpDfgdrRowOverride"("recordId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'GmpDfgdrRowOverride_recordId_fkey'
  ) THEN
    ALTER TABLE "GmpDfgdrRowOverride"
      ADD CONSTRAINT "GmpDfgdrRowOverride_recordId_fkey"
      FOREIGN KEY ("recordId") REFERENCES "GmpDfgdrRecord"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
