-- Migration: Add MaintenanceMonitoringEquipment (SGMP/11/MER) & WarehouseMovementImportBatch

CREATE TABLE IF NOT EXISTS "MaintenanceMonitoringEquipment" (
  "id" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "line" TEXT NOT NULL,
  "shift" TEXT NOT NULL,
  "inspectionTime" TEXT NOT NULL,
  "autoScrambler" TEXT NOT NULL DEFAULT 'GOOD',
  "threeInOne" TEXT NOT NULL DEFAULT 'GOOD',
  "blower" TEXT NOT NULL DEFAULT 'GOOD',
  "labeling" TEXT NOT NULL DEFAULT 'GOOD',
  "printer" TEXT NOT NULL DEFAULT 'GOOD',
  "weighing" TEXT NOT NULL DEFAULT 'GOOD',
  "sealer" TEXT NOT NULL DEFAULT 'GOOD',
  "roboticArm" TEXT NOT NULL DEFAULT 'GOOD',
  "wrapping" TEXT NOT NULL DEFAULT 'GOOD',
  "airCompressor" TEXT NOT NULL DEFAULT 'GOOD',
  "rawWaterTankPump" TEXT NOT NULL DEFAULT 'GOOD',
  "rawTank" TEXT NOT NULL DEFAULT 'GOOD',
  "filteredTank" TEXT NOT NULL DEFAULT 'GOOD',
  "remarks" TEXT,
  "checkedBy" TEXT NOT NULL,
  "performedSignature" TEXT,
  "verifiedBy" TEXT,
  "verifiedSignature" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MaintenanceMonitoringEquipment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MaintenanceMonitoringEquipment_date_line_shift_key"
  ON "MaintenanceMonitoringEquipment"("date", "line", "shift");

CREATE INDEX IF NOT EXISTS "MaintenanceMonitoringEquipment_date_line_idx"
  ON "MaintenanceMonitoringEquipment"("date", "line");

CREATE TABLE IF NOT EXISTS "WarehouseMovementImportBatch" (
  "id" TEXT NOT NULL,
  "fileName" TEXT NOT NULL,
  "fileHash" TEXT NOT NULL,
  "sheetName" TEXT NOT NULL,
  "periodMonth" INTEGER NOT NULL,
  "periodYear" INTEGER NOT NULL,
  "inRowsCount" INTEGER NOT NULL DEFAULT 0,
  "outRowsCount" INTEGER NOT NULL DEFAULT 0,
  "doCreatedCount" INTEGER NOT NULL DEFAULT 0,
  "gatePassCount" INTEGER NOT NULL DEFAULT 0,
  "openingTopupCount" INTEGER NOT NULL DEFAULT 0,
  "skippedDuplicates" INTEGER NOT NULL DEFAULT 0,
  "status" TEXT NOT NULL DEFAULT 'COMPLETED',
  "summaryJson" JSONB,
  "importedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "WarehouseMovementImportBatch_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "WarehouseMovementImportBatch_importedById_fkey"
    FOREIGN KEY ("importedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "WarehouseMovementImportBatch_fileHash_idx"
  ON "WarehouseMovementImportBatch"("fileHash");

CREATE INDEX IF NOT EXISTS "WarehouseMovementImportBatch_periodYear_periodMonth_idx"
  ON "WarehouseMovementImportBatch"("periodYear", "periodMonth");
