-- Reverse Flow: Link WarehouseRawMaterialReport 1:1 to source TransferIn records
-- Idempotent migration (safe to re-run)

ALTER TABLE "WarehouseRawMaterialReport"
  ADD COLUMN IF NOT EXISTS "sourceTransferInId" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "WarehouseRawMaterialReport_sourceTransferInId_key"
  ON "WarehouseRawMaterialReport"("sourceTransferInId");
