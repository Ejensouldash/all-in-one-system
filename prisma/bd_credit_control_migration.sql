-- BD Credit Control: weekly Debtors Aging snapshots, per-customer account settings and follow-up log.
-- Additive only: four new tables. No existing table, column or row is changed or removed.
-- MUST be applied before the matching app version is deployed, otherwise the Credit Control page fails
-- on the missing tables.

BEGIN;
-- CreateTable
CREATE TABLE "BdDebtorSnapshot" (
    "id" TEXT NOT NULL,
    "statementDate" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "sheetName" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'UPLOAD',
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "totals" JSONB,
    "importedById" TEXT NOT NULL,
    "importedByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committedAt" TIMESTAMP(3),

    CONSTRAINT "BdDebtorSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdDebtorRow" (
    "id" TEXT NOT NULL,
    "snapshotId" TEXT NOT NULL,
    "customerCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "outletName" TEXT,
    "current" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "d30" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "d60" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "d90" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "d120" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "d150" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "pdc" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "mtdPay" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "mtdSales" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ytdSales" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "phone" TEXT,
    "lastPayDate" TEXT,
    "creditLimitRaw" DOUBLE PRECISION,
    "termRaw" TEXT,
    "termDays" INTEGER,
    "area" TEXT,
    "agent" TEXT,
    "region" TEXT,
    "region2" TEXT,
    "overdueAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "riskLevel" TEXT NOT NULL DEFAULT 'CLEAR',
    "prevBalance" DOUBLE PRECISION,
    "weekPay" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "BdDebtorRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdDebtorAccount" (
    "customerCode" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "creditLimit" DOUBLE PRECISION,
    "termDaysOverride" INTEGER,
    "picName" TEXT,
    "onHold" BOOLEAN NOT NULL DEFAULT false,
    "holdReason" TEXT,
    "notes" TEXT,
    "lastStatus" TEXT,
    "lastStatusAt" TIMESTAMP(3),
    "lastStatusBy" TEXT,
    "promiseDate" TEXT,
    "lastRemark" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdDebtorAccount_pkey" PRIMARY KEY ("customerCode")
);

-- CreateTable
CREATE TABLE "BdDebtorFollowUp" (
    "id" TEXT NOT NULL,
    "customerCode" TEXT NOT NULL,
    "weekDate" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "amount" DOUBLE PRECISION,
    "promiseDate" TEXT,
    "channel" TEXT,
    "remark" TEXT,
    "createdById" TEXT NOT NULL,
    "createdByName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdDebtorFollowUp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BdDebtorSnapshot_status_statementDate_idx" ON "BdDebtorSnapshot"("status", "statementDate");

-- CreateIndex
CREATE INDEX "BdDebtorRow_snapshotId_balance_idx" ON "BdDebtorRow"("snapshotId", "balance");

-- CreateIndex
CREATE INDEX "BdDebtorRow_snapshotId_area_idx" ON "BdDebtorRow"("snapshotId", "area");

-- CreateIndex
CREATE INDEX "BdDebtorRow_snapshotId_riskLevel_idx" ON "BdDebtorRow"("snapshotId", "riskLevel");

-- CreateIndex
CREATE INDEX "BdDebtorRow_customerCode_idx" ON "BdDebtorRow"("customerCode");

-- CreateIndex
CREATE UNIQUE INDEX "BdDebtorRow_snapshotId_customerCode_key" ON "BdDebtorRow"("snapshotId", "customerCode");

-- CreateIndex
CREATE INDEX "BdDebtorAccount_lastStatus_idx" ON "BdDebtorAccount"("lastStatus");

-- CreateIndex
CREATE INDEX "BdDebtorAccount_picName_idx" ON "BdDebtorAccount"("picName");

-- CreateIndex
CREATE INDEX "BdDebtorFollowUp_customerCode_createdAt_idx" ON "BdDebtorFollowUp"("customerCode", "createdAt");

-- CreateIndex
CREATE INDEX "BdDebtorFollowUp_weekDate_status_idx" ON "BdDebtorFollowUp"("weekDate", "status");

-- AddForeignKey
ALTER TABLE "BdDebtorRow" ADD CONSTRAINT "BdDebtorRow_snapshotId_fkey" FOREIGN KEY ("snapshotId") REFERENCES "BdDebtorSnapshot"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdDebtorRow" ADD CONSTRAINT "BdDebtorRow_customerCode_fkey" FOREIGN KEY ("customerCode") REFERENCES "BdDebtorAccount"("customerCode") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdDebtorFollowUp" ADD CONSTRAINT "BdDebtorFollowUp_customerCode_fkey" FOREIGN KEY ("customerCode") REFERENCES "BdDebtorAccount"("customerCode") ON DELETE CASCADE ON UPDATE CASCADE;


COMMIT;
