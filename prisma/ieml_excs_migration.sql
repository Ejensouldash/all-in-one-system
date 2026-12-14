-- Migration: Add ProductionInstrumentMasterList (SGMP/10/IEML) & ProductionExternalCalibrationSchedule (SGMP/10/ExCS)

CREATE TABLE IF NOT EXISTS "ProductionInstrumentMasterList" (
  "id" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "srNo" INTEGER,
  "instrumentEquipmentName" TEXT NOT NULL,
  "model" TEXT,
  "location" TEXT,
  "qualificationStatus" TEXT,
  "operationCalibrationSop" TEXT,
  "historyCard" TEXT,
  "updateExternalCalibrationSchedule" TEXT,
  "preparedBy" TEXT NOT NULL,
  "performedSignature" TEXT,
  "verifiedBy" TEXT,
  "verifiedSignature" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ProductionInstrumentMasterList_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProductionInstrumentMasterList_date_idx"
  ON "ProductionInstrumentMasterList"("date");

CREATE INDEX IF NOT EXISTS "ProductionInstrumentMasterList_createdAt_idx"
  ON "ProductionInstrumentMasterList"("createdAt");

CREATE TABLE IF NOT EXISTS "ProductionExternalCalibrationSchedule" (
  "id" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "srNo" INTEGER,
  "instrumentEquipment" TEXT NOT NULL,
  "thirdParty" TEXT NOT NULL,
  "frequency" TEXT NOT NULL,
  "tolerance" TEXT,
  "calibrationDueSign" TEXT,
  "calibrationDueDate" TIMESTAMP(3),
  "preparedBy" TEXT NOT NULL,
  "performedSignature" TEXT,
  "verifiedBy" TEXT,
  "verifiedSignature" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ProductionExternalCalibrationSchedule_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "ProductionExternalCalibrationSchedule_date_idx"
  ON "ProductionExternalCalibrationSchedule"("date");

CREATE INDEX IF NOT EXISTS "ProductionExternalCalibrationSchedule_calibrationDueDate_idx"
  ON "ProductionExternalCalibrationSchedule"("calibrationDueDate");

CREATE INDEX IF NOT EXISTS "ProductionExternalCalibrationSchedule_createdAt_idx"
  ON "ProductionExternalCalibrationSchedule"("createdAt");
