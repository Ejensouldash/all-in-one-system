-- Migration: Warehouse Stock Balancing Automation & Unified Immutable Stock Ledger
-- Idempotent migration: safe to run multiple times without affecting existing data.

DO $$ BEGIN
  CREATE TYPE "StockDirection" AS ENUM ('IN', 'OUT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "StockMovementCategory" AS ENUM (
    'OPENING_BALANCE',
    'PRODUCTION_HANDOVER',
    'PRODUCTION_TRANSFER',
    'CUSTOMER_RETURN_IN',
    'SALES_DELIVERY_OUT',
    'COURIER_OUT',
    'SELF_PICKUP_OUT',
    'STAFF_PURCHASE_OUT',
    'QC_SAMPLE_OUT',
    'SPONSORSHIP_OUT',
    'REPLACEMENT_OUT',
    'DAMAGE_WRITEOFF_OUT',
    'ADJUSTMENT_IN',
    'ADJUSTMENT_OUT',
    'REVERSAL_IN',
    'REVERSAL_OUT'
  );
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE "DeliveryChannelType" AS ENUM ('DELIVERY', 'PICKUP', 'COURIER', 'INTERNAL');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Additive columns on existing Warehouse & Production models
ALTER TABLE "ProductionTransfer"
  ADD COLUMN IF NOT EXISTS "remarks" TEXT,
  ADD COLUMN IF NOT EXISTS "importBatchId" TEXT;
CREATE INDEX IF NOT EXISTS "ProductionTransfer_importBatchId_idx" ON "ProductionTransfer"("importBatchId");

ALTER TABLE "HandoverItem"
  ADD COLUMN IF NOT EXISTS "remarks" TEXT;

ALTER TABLE "InventoryBatch"
  ADD COLUMN IF NOT EXISTS "totalBottlesIn" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "totalBottlesOut" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "availableBottles" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "DistributionOrder"
  ADD COLUMN IF NOT EXISTS "movementCategory" "StockMovementCategory" NOT NULL DEFAULT 'SALES_DELIVERY_OUT',
  ADD COLUMN IF NOT EXISTS "deliveryType" "DeliveryChannelType" NOT NULL DEFAULT 'DELIVERY',
  ADD COLUMN IF NOT EXISTS "salesOrderId" TEXT,
  ADD COLUMN IF NOT EXISTS "importBatchId" TEXT,
  ADD COLUMN IF NOT EXISTS "voidedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "voidReason" TEXT,
  ADD COLUMN IF NOT EXISTS "voidedById" TEXT;

CREATE INDEX IF NOT EXISTS "DistributionOrder_salesOrderId_idx" ON "DistributionOrder"("salesOrderId");
CREATE INDEX IF NOT EXISTS "DistributionOrder_importBatchId_idx" ON "DistributionOrder"("importBatchId");
CREATE INDEX IF NOT EXISTS "DistributionOrder_distributionDate_status_idx" ON "DistributionOrder"("distributionDate", "status");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DistributionOrder_salesOrderId_fkey') THEN
    ALTER TABLE "DistributionOrder"
      ADD CONSTRAINT "DistributionOrder_salesOrderId_fkey"
      FOREIGN KEY ("salesOrderId") REFERENCES "SalesOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'DistributionOrder_voidedById_fkey') THEN
    ALTER TABLE "DistributionOrder"
      ADD CONSTRAINT "DistributionOrder_voidedById_fkey"
      FOREIGN KEY ("voidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "DOLineItem"
  ADD COLUMN IF NOT EXISTS "qtyLooseBottles" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "totalBottles" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "GoodsReturnNote"
  ALTER COLUMN "distributionOrderId" DROP NOT NULL;

ALTER TABLE "GoodsReturnNote"
  ADD COLUMN IF NOT EXISTS "customerName" TEXT,
  ADD COLUMN IF NOT EXISTS "qtyLooseBottles" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "totalBottles" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "remarks" TEXT;

ALTER TABLE "WarehouseOpeningStock"
  ADD COLUMN IF NOT EXISTS "openingLooseBottles" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "openingTotalBottles" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "importBatchId" TEXT;
CREATE INDEX IF NOT EXISTS "WarehouseOpeningStock_importBatchId_idx" ON "WarehouseOpeningStock"("importBatchId");

ALTER TABLE "WarehouseMovementImportBatch"
  ADD COLUMN IF NOT EXISTS "sheetCount" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS "sheetNamesJson" JSONB,
  ADD COLUMN IF NOT EXISTS "rolledBackAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "rolledBackById" TEXT;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'WarehouseMovementImportBatch_rolledBackById_fkey') THEN
    ALTER TABLE "WarehouseMovementImportBatch"
      ADD CONSTRAINT "WarehouseMovementImportBatch_rolledBackById_fkey"
      FOREIGN KEY ("rolledBackById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- Unified Immutable Stock Ledger table
CREATE TABLE IF NOT EXISTS "WarehouseStockLedger" (
  "id" TEXT NOT NULL,
  "idempotencyKey" TEXT NOT NULL,
  "movementDate" TIMESTAMP(3) NOT NULL,
  "direction" "StockDirection" NOT NULL,
  "category" "StockMovementCategory" NOT NULL,
  "sku" TEXT NOT NULL,
  "batchNumber" TEXT NOT NULL,
  "qtyCartons" INTEGER NOT NULL DEFAULT 0,
  "qtyLooseBottles" INTEGER NOT NULL DEFAULT 0,
  "totalBottles" INTEGER NOT NULL,
  "signedBottles" INTEGER NOT NULL,
  "vehicleNo" TEXT,
  "deliveryType" "DeliveryChannelType",
  "destination" TEXT,
  "remarks" TEXT,
  "sourceType" TEXT NOT NULL,
  "sourceId" TEXT,
  "sourceReferenceNo" TEXT,
  "importBatchId" TEXT,
  "reversedEntryId" TEXT,
  "isVoided" BOOLEAN NOT NULL DEFAULT false,
  "createdById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "WarehouseStockLedger_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WarehouseStockLedger_createdById_fkey"
    FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "WarehouseStockLedger_importBatchId_fkey"
    FOREIGN KEY ("importBatchId") REFERENCES "WarehouseMovementImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseStockLedger_idempotencyKey_key"
  ON "WarehouseStockLedger"("idempotencyKey");
CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseStockLedger_reversedEntryId_key"
  ON "WarehouseStockLedger"("reversedEntryId");
CREATE INDEX IF NOT EXISTS "WarehouseStockLedger_movementDate_direction_idx"
  ON "WarehouseStockLedger"("movementDate", "direction");
CREATE INDEX IF NOT EXISTS "WarehouseStockLedger_sku_batchNumber_movementDate_idx"
  ON "WarehouseStockLedger"("sku", "batchNumber", "movementDate");
CREATE INDEX IF NOT EXISTS "WarehouseStockLedger_sourceType_sourceId_idx"
  ON "WarehouseStockLedger"("sourceType", "sourceId");
CREATE INDEX IF NOT EXISTS "WarehouseStockLedger_importBatchId_idx"
  ON "WarehouseStockLedger"("importBatchId");
CREATE INDEX IF NOT EXISTS "WarehouseStockLedger_category_movementDate_idx"
  ON "WarehouseStockLedger"("category", "movementDate");

-- Backfill bottle counts for existing carton-only rows (pack sizes: 24, 20, 12, 6)
UPDATE "InventoryBatch"
SET
  "totalBottlesIn" = "totalQtyIn" * CASE "sku"
    WHEN 'p425_24' THEN 24
    WHEN 'p800_20' THEN 20
    WHEN 'p800_12' THEN 12
    WHEN 'p425_6' THEN 6
    ELSE 1
  END,
  "totalBottlesOut" = "totalQtyOut" * CASE "sku"
    WHEN 'p425_24' THEN 24
    WHEN 'p800_20' THEN 20
    WHEN 'p800_12' THEN 12
    WHEN 'p425_6' THEN 6
    ELSE 1
  END,
  "availableBottles" = "availableBalance" * CASE "sku"
    WHEN 'p425_24' THEN 24
    WHEN 'p800_20' THEN 20
    WHEN 'p800_12' THEN 12
    WHEN 'p425_6' THEN 6
    ELSE 1
  END
WHERE "totalBottlesIn" = 0 AND "totalBottlesOut" = 0 AND "availableBottles" = 0
  AND ("totalQtyIn" <> 0 OR "totalQtyOut" <> 0 OR "availableBalance" <> 0);

UPDATE "DOLineItem"
SET "totalBottles" = "qtySent" * CASE "sku"
  WHEN 'p425_24' THEN 24
  WHEN 'p800_20' THEN 20
  WHEN 'p800_12' THEN 12
  WHEN 'p425_6' THEN 6
  ELSE 1
END
WHERE "totalBottles" = 0 AND "qtySent" > 0;

UPDATE "GoodsReturnNote"
SET "totalBottles" = "qtyReturned" * CASE "sku"
  WHEN 'p425_24' THEN 24
  WHEN 'p800_20' THEN 20
  WHEN 'p800_12' THEN 12
  WHEN 'p425_6' THEN 6
  ELSE 1
END
WHERE "totalBottles" = 0 AND "qtyReturned" > 0;

UPDATE "WarehouseOpeningStock"
SET "openingTotalBottles" = "openingQty" * CASE "sku"
  WHEN 'p425_24' THEN 24
  WHEN 'p800_20' THEN 20
  WHEN 'p800_12' THEN 12
  WHEN 'p425_6' THEN 6
  ELSE 1
END
WHERE "openingTotalBottles" = 0 AND "openingQty" > 0;
