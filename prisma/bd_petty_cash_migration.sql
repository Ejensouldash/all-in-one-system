-- BD: Petty Cash Reimbursement (requests, cash box ledger, history).
-- Additive only: three new tables, no existing column, row or enum value is changed or removed.
-- MUST be applied before the matching app version is deployed, otherwise the BD Dashboard and the
-- Petty Cash page fail on the missing tables.

BEGIN;

-- CreateEnum
CREATE TYPE "BdPettyCashStatus" AS ENUM ('PENDING_HOD', 'PENDING_FINANCE', 'PAID', 'REJECTED', 'RETURNED_FOR_AMENDMENT');

-- CreateEnum
CREATE TYPE "BdPettyCashMethod" AS ENUM ('PETTY_CASH', 'BANK_TRANSFER');

-- CreateEnum
CREATE TYPE "BdPettyCashTransactionType" AS ENUM ('TOP_UP', 'PAYMENT', 'ADJUSTMENT');

-- CreateTable
CREATE TABLE "BdPettyCashRequest" (
    "id" TEXT NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "requesterId" TEXT NOT NULL,
    "requesterName" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "expenseDate" DATE NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paymentMethod" "BdPettyCashMethod" NOT NULL DEFAULT 'PETTY_CASH',
    "status" "BdPettyCashStatus" NOT NULL DEFAULT 'PENDING_HOD',
    "decisionNote" TEXT,
    "receiptFileName" TEXT NOT NULL,
    "receiptR2Key" TEXT NOT NULL,
    "receiptMimeType" TEXT NOT NULL,
    "receiptFileSize" INTEGER NOT NULL,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hodApproverId" TEXT,
    "hodApproverName" TEXT,
    "hodApprovedAt" TIMESTAMP(3),
    "paidById" TEXT,
    "paidByName" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdPettyCashRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdPettyCashTransaction" (
    "id" TEXT NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "type" "BdPettyCashTransactionType" NOT NULL,
    "method" "BdPettyCashMethod" NOT NULL DEFAULT 'PETTY_CASH',
    "amount" DECIMAL(12,2) NOT NULL,
    "description" TEXT NOT NULL,
    "requestId" TEXT,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdPettyCashTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdPettyCashLog" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdPettyCashLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BdPettyCashRequest_referenceNo_key" ON "BdPettyCashRequest"("referenceNo");

-- CreateIndex
CREATE UNIQUE INDEX "BdPettyCashRequest_receiptR2Key_key" ON "BdPettyCashRequest"("receiptR2Key");

-- CreateIndex
CREATE INDEX "BdPettyCashRequest_status_createdAt_idx" ON "BdPettyCashRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BdPettyCashRequest_requesterId_createdAt_idx" ON "BdPettyCashRequest"("requesterId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BdPettyCashTransaction_referenceNo_key" ON "BdPettyCashTransaction"("referenceNo");

-- CreateIndex
CREATE UNIQUE INDEX "BdPettyCashTransaction_requestId_key" ON "BdPettyCashTransaction"("requestId");

-- CreateIndex
CREATE INDEX "BdPettyCashTransaction_createdAt_idx" ON "BdPettyCashTransaction"("createdAt");

-- CreateIndex
CREATE INDEX "BdPettyCashLog_requestId_createdAt_idx" ON "BdPettyCashLog"("requestId", "createdAt");

-- AddForeignKey
ALTER TABLE "BdPettyCashRequest" ADD CONSTRAINT "BdPettyCashRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdPettyCashTransaction" ADD CONSTRAINT "BdPettyCashTransaction_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BdPettyCashRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdPettyCashLog" ADD CONSTRAINT "BdPettyCashLog_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "BdPettyCashRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Prisma connects as the table owner and is unaffected. This closes Supabase's public REST API,
-- which would otherwise expose names, amounts and the cash balance to the anon key.
ALTER TABLE "BdPettyCashRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BdPettyCashTransaction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BdPettyCashLog" ENABLE ROW LEVEL SECURITY;

COMMIT;
