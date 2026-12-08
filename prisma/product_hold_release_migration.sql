-- Additive migration for Finished Goods Product Hold & Release + AI Lab COA Reports.
-- Does not alter existing DailyReport, ProductionOutput, ProductionBatch, or ProductionHoldItem tables.

DO $$ BEGIN
  CREATE TYPE "ProductDecisionCategory" AS ENUM ('HOLD', 'RELEASE', 'DISPOSED', 'INTERNAL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "ProductLabStatus" AS ENUM ('NOT_SENT', 'SENT_TO_LAB', 'PENDING_RESULT', 'RESULT_RECEIVED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS "ProductHoldReleaseRecord" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "productionDate" DATE NOT NULL,
  "sku" TEXT NOT NULL,
  "bottleSize" TEXT NOT NULL,
  "batchNo" TEXT NOT NULL,
  "allocationType" TEXT NOT NULL DEFAULT 'STANDARD',
  "dateVerifiedText" TEXT,
  "decisionCategory" "ProductDecisionCategory" NOT NULL DEFAULT 'HOLD',
  "decisionLabel" TEXT NOT NULL DEFAULT 'HOLD',
  "qcCheckText" TEXT,
  "labStatus" "ProductLabStatus" NOT NULL DEFAULT 'NOT_SENT',
  "labSentDate" DATE,
  "labVendorName" TEXT,
  "labResultLabel" TEXT,
  "updatedById" TEXT,
  "updatedByName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductHoldReleaseRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProductHoldReleaseRecord_productionDate_sku_batchNo_allocationType_key"
  ON "ProductHoldReleaseRecord"("productionDate", "sku", "batchNo", "allocationType");
CREATE INDEX IF NOT EXISTS "ProductHoldReleaseRecord_productionDate_idx"
  ON "ProductHoldReleaseRecord"("productionDate");
CREATE INDEX IF NOT EXISTS "ProductHoldReleaseRecord_batchNo_bottleSize_idx"
  ON "ProductHoldReleaseRecord"("batchNo", "bottleSize");
CREATE INDEX IF NOT EXISTS "ProductHoldReleaseRecord_sku_idx"
  ON "ProductHoldReleaseRecord"("sku");

CREATE TABLE IF NOT EXISTS "ProductCoaDocument" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "fileName" TEXT NOT NULL,
  "r2ObjectKey" TEXT NOT NULL,
  "mimeType" TEXT NOT NULL DEFAULT 'application/pdf',
  "fileSizeBytes" INTEGER NOT NULL,
  "labVendorName" TEXT,
  "labAddress" TEXT,
  "labContact" TEXT,
  "labJobNo" TEXT,
  "reportStage" TEXT NOT NULL DEFAULT 'FINAL',
  "reportedDate" TEXT,
  "sampleReceivedDate" TEXT,
  "testingPeriod" TEXT,
  "sampleCondition" TEXT,
  "aiModel" TEXT,
  "aiConfidence" DOUBLE PRECISION,
  "aiWarnings" JSONB,
  "rawAiJson" JSONB,
  "uploadedById" TEXT,
  "uploadedByName" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductCoaDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProductCoaDocument_r2ObjectKey_key"
  ON "ProductCoaDocument"("r2ObjectKey");

CREATE TABLE IF NOT EXISTS "ProductCoaSample" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "documentId" TEXT NOT NULL,
  "reportNo" TEXT,
  "sampleId" TEXT,
  "sampleMarkingRaw" TEXT NOT NULL,
  "batchNo" TEXT NOT NULL,
  "bottleSize" TEXT NOT NULL,
  "sampleDescription" TEXT,
  "pageRange" TEXT,
  "testResults" JSONB NOT NULL,
  "verdictLabel" TEXT NOT NULL,
  "verdictNotes" TEXT,
  "confirmedById" TEXT,
  "confirmedByName" TEXT,
  "confirmedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductCoaSample_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductCoaSample_documentId_fkey" FOREIGN KEY ("documentId")
    REFERENCES "ProductCoaDocument"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ProductCoaSample_batchNo_bottleSize_idx"
  ON "ProductCoaSample"("batchNo", "bottleSize");
CREATE INDEX IF NOT EXISTS "ProductCoaSample_documentId_idx"
  ON "ProductCoaSample"("documentId");

CREATE TABLE IF NOT EXISTS "ProductHoldReleaseCoaLink" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "recordId" TEXT NOT NULL,
  "sampleId" TEXT NOT NULL,
  "linkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductHoldReleaseCoaLink_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductHoldReleaseCoaLink_recordId_fkey" FOREIGN KEY ("recordId")
    REFERENCES "ProductHoldReleaseRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ProductHoldReleaseCoaLink_sampleId_fkey" FOREIGN KEY ("sampleId")
    REFERENCES "ProductCoaSample"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "ProductHoldReleaseCoaLink_recordId_sampleId_key"
  ON "ProductHoldReleaseCoaLink"("recordId", "sampleId");
CREATE INDEX IF NOT EXISTS "ProductHoldReleaseCoaLink_recordId_idx"
  ON "ProductHoldReleaseCoaLink"("recordId");
CREATE INDEX IF NOT EXISTS "ProductHoldReleaseCoaLink_sampleId_idx"
  ON "ProductHoldReleaseCoaLink"("sampleId");

CREATE TABLE IF NOT EXISTS "ProductHoldReleaseAudit" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "recordId" TEXT NOT NULL,
  "field" TEXT NOT NULL,
  "oldValue" TEXT,
  "newValue" TEXT,
  "note" TEXT,
  "actorId" TEXT,
  "actorName" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ProductHoldReleaseAudit_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ProductHoldReleaseAudit_recordId_fkey" FOREIGN KEY ("recordId")
    REFERENCES "ProductHoldReleaseRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "ProductHoldReleaseAudit_recordId_createdAt_idx"
  ON "ProductHoldReleaseAudit"("recordId", "createdAt");
