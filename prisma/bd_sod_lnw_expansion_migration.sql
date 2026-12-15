-- BD x SOD x LNW: Master List tracker, Guided PO Submission, Expedite Delivery, KPI & Performance,
-- and their shared append-only activity log.
-- Additive only: seven new tables. No existing table, column, row or enum value is changed or removed.
-- MUST be applied before the matching app version is deployed, otherwise the BD Dashboard, PO & SO
-- Tracking, Submit PO, Expedite Delivery and KPI pages fail on the missing tables.

BEGIN;
-- CreateTable
CREATE TABLE "BdMasterListImport" (
    "id" TEXT NOT NULL,
    "sourceYear" INTEGER NOT NULL,
    "fileName" TEXT NOT NULL,
    "sheetName" TEXT NOT NULL,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "importedById" TEXT NOT NULL,
    "importedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMP(3),

    CONSTRAINT "BdMasterListImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdMasterListRow" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "rowKey" TEXT NOT NULL,
    "sheetRow" INTEGER NOT NULL,
    "monthKey" TEXT NOT NULL,
    "poDate" DATE,
    "poNumber" TEXT,
    "customerCode" TEXT,
    "customerName" TEXT NOT NULL,
    "stationName" TEXT,
    "area" TEXT,
    "agent" TEXT,
    "state" TEXT,
    "deliveryTo" TEXT,
    "reqDelivery" TEXT,
    "qty425x24" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "price425x24" DOUBLE PRECISION,
    "qty425x6" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "price425x6" DOUBLE PRECISION,
    "qty800x12" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "price800x12" DOUBLE PRECISION,
    "qty800x20" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "price800x20" DOUBLE PRECISION,
    "totalQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalPrice" DOUBLE PRECISION,
    "soNumber" TEXT,
    "soDate" DATE,
    "doNumber" TEXT,
    "doDate" DATE,
    "deliveryDate" DATE,
    "deliveredQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "invoiceNo" TEXT,
    "method" TEXT NOT NULL DEFAULT 'DELIVERY',
    "rowFlag" TEXT,
    "remarks" TEXT,

    CONSTRAINT "BdMasterListRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdPoSubmission" (
    "id" TEXT NOT NULL,
    "docType" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "monthFolder" TEXT NOT NULL,
    "dateFolder" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "mirroredPath" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "r2ObjectKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "poNumber" TEXT,
    "customerName" TEXT,
    "submittedById" TEXT NOT NULL,
    "submittedByName" TEXT NOT NULL,
    "syncStatus" TEXT NOT NULL DEFAULT 'LOCAL_ONLY',
    "sharepointItemId" TEXT,
    "syncError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdPoSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdExpediteRequest" (
    "id" TEXT NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "rowKey" TEXT,
    "customerCode" TEXT,
    "customerName" TEXT NOT NULL,
    "poNumber" TEXT NOT NULL,
    "poDate" DATE,
    "poMonth" TEXT,
    "soNumber" TEXT,
    "itemSummary" TEXT,
    "urgencyNote" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedById" TEXT NOT NULL,
    "requestedByName" TEXT NOT NULL,
    "decidedById" TEXT,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "lateAlertSentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdExpediteRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdKpiReport" (
    "id" TEXT NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "picUserId" TEXT NOT NULL,
    "picName" TEXT NOT NULL,
    "activityDate" DATE NOT NULL,
    "purpose" TEXT NOT NULL,
    "place" TEXT NOT NULL,
    "note" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "rating" INTEGER,
    "evaluatorRemarks" TEXT,
    "evaluatedById" TEXT,
    "evaluatedByName" TEXT,
    "evaluatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdKpiReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdKpiAttachment" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "r2ObjectKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdKpiAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdActivityLog" (
    "id" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "referenceId" TEXT,
    "referenceNo" TEXT,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "previousValue" TEXT,
    "newValue" TEXT,
    "details" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdActivityLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BdMasterListImport_sourceYear_status_idx" ON "BdMasterListImport"("sourceYear", "status");

-- CreateIndex
CREATE INDEX "BdMasterListRow_importId_monthKey_idx" ON "BdMasterListRow"("importId", "monthKey");

-- CreateIndex
CREATE INDEX "BdMasterListRow_importId_customerName_idx" ON "BdMasterListRow"("importId", "customerName");

-- CreateIndex
CREATE INDEX "BdMasterListRow_rowKey_idx" ON "BdMasterListRow"("rowKey");

-- CreateIndex
CREATE INDEX "BdMasterListRow_poNumber_idx" ON "BdMasterListRow"("poNumber");

-- CreateIndex
CREATE INDEX "BdMasterListRow_soNumber_idx" ON "BdMasterListRow"("soNumber");

-- CreateIndex
CREATE INDEX "BdMasterListRow_doNumber_idx" ON "BdMasterListRow"("doNumber");

-- CreateIndex
CREATE UNIQUE INDEX "BdPoSubmission_r2ObjectKey_key" ON "BdPoSubmission"("r2ObjectKey");

-- CreateIndex
CREATE INDEX "BdPoSubmission_createdAt_idx" ON "BdPoSubmission"("createdAt");

-- CreateIndex
CREATE INDEX "BdPoSubmission_docType_createdAt_idx" ON "BdPoSubmission"("docType", "createdAt");

-- CreateIndex
CREATE INDEX "BdPoSubmission_category_createdAt_idx" ON "BdPoSubmission"("category", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BdExpediteRequest_referenceNo_key" ON "BdExpediteRequest"("referenceNo");

-- CreateIndex
CREATE INDEX "BdExpediteRequest_status_createdAt_idx" ON "BdExpediteRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BdExpediteRequest_rowKey_idx" ON "BdExpediteRequest"("rowKey");

-- CreateIndex
CREATE INDEX "BdExpediteRequest_requestedById_idx" ON "BdExpediteRequest"("requestedById");

-- CreateIndex
CREATE UNIQUE INDEX "BdKpiReport_referenceNo_key" ON "BdKpiReport"("referenceNo");

-- CreateIndex
CREATE INDEX "BdKpiReport_picUserId_activityDate_idx" ON "BdKpiReport"("picUserId", "activityDate");

-- CreateIndex
CREATE INDEX "BdKpiReport_status_createdAt_idx" ON "BdKpiReport"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BdKpiAttachment_r2ObjectKey_key" ON "BdKpiAttachment"("r2ObjectKey");

-- CreateIndex
CREATE INDEX "BdKpiAttachment_reportId_idx" ON "BdKpiAttachment"("reportId");

-- CreateIndex
CREATE INDEX "BdActivityLog_module_createdAt_idx" ON "BdActivityLog"("module", "createdAt");

-- CreateIndex
CREATE INDEX "BdActivityLog_referenceId_idx" ON "BdActivityLog"("referenceId");

-- AddForeignKey
ALTER TABLE "BdMasterListRow" ADD CONSTRAINT "BdMasterListRow_importId_fkey" FOREIGN KEY ("importId") REFERENCES "BdMasterListImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdKpiAttachment" ADD CONSTRAINT "BdKpiAttachment_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "BdKpiReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

COMMIT;
