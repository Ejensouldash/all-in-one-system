-- CreateEnum
CREATE TYPE "BdDocumentCategory" AS ENUM ('PERSONAL_DATA_SSM', 'BANK_HEADER', 'REGISTRATION', 'PURCHASE_ORDER', 'SALES_ORDER', 'DELIVERY_ORDER', 'PAYMENT_TERMS', 'TTA', 'LED', 'QUOTATION', 'ADVANCE_FORM', 'CLAIM_FORM', 'OTHER');

-- CreateEnum
CREATE TYPE "BdOrderStatus" AS ENUM ('PENDING', 'IN_PRODUCTION', 'READY_FOR_COLLECTION', 'SCHEDULED_FOR_DELIVERY', 'PARTIALLY_DELIVERED', 'FULLY_DELIVERED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "BdAdvanceStatus" AS ENUM ('DRAFT', 'PENDING_HOD', 'PENDING_COO', 'PENDING_FINANCE', 'APPROVED', 'REJECTED', 'RETURNED_FOR_AMENDMENT');

-- CreateEnum
CREATE TYPE "BdClaimStatus" AS ENUM ('DRAFT', 'PENDING_ADMIN_CHECK', 'PENDING_HOD', 'PENDING_HR', 'PENDING_ACCOUNTANT', 'PENDING_MD', 'APPROVED', 'REJECTED', 'RETURNED_FOR_AMENDMENT');

-- CreateEnum
CREATE TYPE "BdQuotationStatus" AS ENUM ('DRAFT', 'ISSUED', 'ACCEPTED', 'EXPIRED', 'CANCELLED');

-- AlterTable
ALTER TABLE "CustomerRegistration" ADD COLUMN     "assignedPicId" TEXT,
ADD COLUMN     "assignedPicName" TEXT,
ADD COLUMN     "bdRemarks" TEXT,
ADD COLUMN     "documentStatus" TEXT NOT NULL DEFAULT 'INCOMPLETE',
ADD COLUMN     "onboardingStatus" TEXT NOT NULL DEFAULT 'PENDING';

-- CreateTable
CREATE TABLE "BdCustomerDocument" (
    "id" TEXT NOT NULL,
    "customerId" TEXT,
    "registrationId" TEXT,
    "category" "BdDocumentCategory" NOT NULL DEFAULT 'OTHER',
    "title" TEXT NOT NULL,
    "documentNumber" TEXT,
    "documentDate" DATE,
    "paymentTerms" TEXT,
    "fileName" TEXT NOT NULL,
    "r2ObjectKey" TEXT,
    "externalUrl" TEXT,
    "mimeType" TEXT NOT NULL DEFAULT 'application/pdf',
    "fileSize" INTEGER NOT NULL DEFAULT 0,
    "aiExtractedJson" JSONB,
    "aiConfidence" DOUBLE PRECISION,
    "aiModel" TEXT,
    "remarks" TEXT,
    "uploadedById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdCustomerDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdOrderTracking" (
    "id" TEXT NOT NULL,
    "customerId" TEXT,
    "customerName" TEXT NOT NULL,
    "poNumber" TEXT NOT NULL,
    "poDate" DATE,
    "salesIntakeId" TEXT,
    "poDocumentId" TEXT,
    "paymentTerms" TEXT,
    "status" "BdOrderStatus" NOT NULL DEFAULT 'PENDING',
    "isHistorical" BOOLEAN NOT NULL DEFAULT false,
    "bdRemarks" TEXT,
    "logisticsRemarks" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdOrderTracking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdOrderTrackingLine" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "uom" TEXT NOT NULL DEFAULT 'CTN',
    "qtyOrdered" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "qtyDelivered" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "qtyBalance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "unitPrice" DOUBLE PRECISION,
    "remarks" TEXT,

    CONSTRAINT "BdOrderTrackingLine_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdLinkedSalesOrder" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "soNumber" TEXT NOT NULL,
    "soDate" DATE,
    "documentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'ISSUED',
    "totalAmount" DOUBLE PRECISION,
    "itemsJson" JSONB,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdLinkedSalesOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdLinkedDeliveryOrder" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "linkedSoId" TEXT,
    "doNumber" TEXT NOT NULL,
    "doDate" DATE,
    "documentId" TEXT,
    "itemsJson" JSONB,
    "totalQty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdLinkedDeliveryOrder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdAdvanceRequest" (
    "id" TEXT NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "companyEntity" TEXT NOT NULL DEFAULT 'BOMSB',
    "submissionMode" TEXT NOT NULL DEFAULT 'INDIVIDUAL',
    "requesterId" TEXT NOT NULL,
    "requesterName" TEXT NOT NULL,
    "staffNo" TEXT,
    "icNo" TEXT,
    "phone" TEXT,
    "position" TEXT,
    "division" TEXT DEFAULT 'BUSINESS DEVELOPMENT',
    "department" TEXT NOT NULL DEFAULT 'BUSINESS DEVELOPMENT',
    "deptCode" TEXT DEFAULT 'BUSINESS DEVELOPMENT',
    "eventName" TEXT,
    "destination" TEXT NOT NULL,
    "activityDateFrom" DATE NOT NULL,
    "activityDateTo" DATE NOT NULL,
    "personLabel" TEXT,
    "accommodationAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "mealAllowanceTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tollParkingAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "petrolDieselAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sampleAllocationAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "otherAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "totalAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "requiresCooApproval" BOOLEAN NOT NULL DEFAULT false,
    "remarks" TEXT,
    "status" "BdAdvanceStatus" NOT NULL DEFAULT 'PENDING_HOD',
    "rejectionReason" TEXT,
    "amendmentNotes" TEXT,
    "requesterSignature" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "hodApproverId" TEXT,
    "hodApproverName" TEXT,
    "hodSignature" TEXT,
    "hodApprovedAt" TIMESTAMP(3),
    "cooApproverId" TEXT,
    "cooApproverName" TEXT,
    "cooSignature" TEXT,
    "cooApprovedAt" TIMESTAMP(3),
    "financeProcessorId" TEXT,
    "financeProcessorName" TEXT,
    "financeSignature" TEXT,
    "financeProcessedAt" TIMESTAMP(3),
    "cashReceivedBy" TEXT,
    "cashReceivedAt" TIMESTAMP(3),
    "pdfR2Key" TEXT,
    "customerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdAdvanceRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdAdvanceParticipant" (
    "id" TEXT NOT NULL,
    "advanceId" TEXT NOT NULL,
    "staffName" TEXT NOT NULL,
    "dailyRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "daysCount" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "remarks" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BdAdvanceParticipant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdAdvanceApprovalLog" (
    "id" TEXT NOT NULL,
    "advanceId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdAdvanceApprovalLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdClaimRequest" (
    "id" TEXT NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "companyEntity" TEXT NOT NULL DEFAULT 'BOMSB',
    "submissionMode" TEXT NOT NULL DEFAULT 'INDIVIDUAL',
    "advanceRequestId" TEXT,
    "requesterId" TEXT NOT NULL,
    "requesterName" TEXT NOT NULL,
    "staffNo" TEXT,
    "department" TEXT NOT NULL DEFAULT 'BUSINESS DEVELOPMENT & SALES',
    "personTeamLabel" TEXT,
    "eventName" TEXT,
    "venue" TEXT,
    "eventDateFrom" DATE,
    "eventDateTo" DATE,
    "totalExpenses" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "advanceClaimTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "balanceToClaim" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "remarks" TEXT,
    "status" "BdClaimStatus" NOT NULL DEFAULT 'PENDING_ADMIN_CHECK',
    "rejectionReason" TEXT,
    "amendmentNotes" TEXT,
    "requesterSignature" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "adminCheckerId" TEXT,
    "adminCheckerName" TEXT,
    "adminCheckedAt" TIMESTAMP(3),
    "hodApproverId" TEXT,
    "hodApproverName" TEXT,
    "hodSignature" TEXT,
    "hodApprovedAt" TIMESTAMP(3),
    "hrReviewerId" TEXT,
    "hrReviewerName" TEXT,
    "hrSignature" TEXT,
    "hrReviewedAt" TIMESTAMP(3),
    "accountantId" TEXT,
    "accountantName" TEXT,
    "accountantSignature" TEXT,
    "accountantApprovedAt" TIMESTAMP(3),
    "mdApproverId" TEXT,
    "mdApproverName" TEXT,
    "mdSignature" TEXT,
    "mdApprovedAt" TIMESTAMP(3),
    "pdfR2Key" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdClaimRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdClaimLineItem" (
    "id" TEXT NOT NULL,
    "claimId" TEXT NOT NULL,
    "expenseDate" DATE,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "staffName" TEXT,
    "timeWindowNote" TEXT,
    "amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "advanceDeductedAmount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BdClaimLineItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdClaimReceipt" (
    "id" TEXT NOT NULL,
    "claimId" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "fileName" TEXT NOT NULL,
    "r2ObjectKey" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL DEFAULT 0,
    "isTngStatement" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdClaimReceipt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdClaimApprovalLog" (
    "id" TEXT NOT NULL,
    "claimId" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdClaimApprovalLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdQuotation" (
    "id" TEXT NOT NULL,
    "quotationNo" TEXT NOT NULL,
    "companyEntity" TEXT NOT NULL DEFAULT 'BOMSB',
    "customerId" TEXT NOT NULL,
    "attentionTo" TEXT,
    "quotationDate" DATE NOT NULL,
    "validUntil" DATE,
    "paymentTerms" TEXT NOT NULL DEFAULT '30 DAYS',
    "deliveryTerms" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'MYR',
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discountTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "taxTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "grandTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "status" "BdQuotationStatus" NOT NULL DEFAULT 'ISSUED',
    "preparedById" TEXT NOT NULL,
    "preparedByName" TEXT NOT NULL,
    "preparedSig" TEXT,
    "documentId" TEXT,
    "pdfR2Key" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdQuotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdQuotationItem" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "sku" TEXT,
    "description" TEXT NOT NULL,
    "uom" TEXT NOT NULL DEFAULT 'CTN',
    "quantity" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "unitPrice" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "discount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tax" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lineTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "BdQuotationItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BdCustomerDocument_r2ObjectKey_key" ON "BdCustomerDocument"("r2ObjectKey");

-- CreateIndex
CREATE INDEX "BdCustomerDocument_customerId_category_idx" ON "BdCustomerDocument"("customerId", "category");

-- CreateIndex
CREATE INDEX "BdCustomerDocument_registrationId_idx" ON "BdCustomerDocument"("registrationId");

-- CreateIndex
CREATE INDEX "BdCustomerDocument_documentNumber_idx" ON "BdCustomerDocument"("documentNumber");

-- CreateIndex
CREATE INDEX "BdCustomerDocument_category_createdAt_idx" ON "BdCustomerDocument"("category", "createdAt");

-- CreateIndex
CREATE INDEX "BdOrderTracking_customerId_idx" ON "BdOrderTracking"("customerId");

-- CreateIndex
CREATE INDEX "BdOrderTracking_poNumber_idx" ON "BdOrderTracking"("poNumber");

-- CreateIndex
CREATE INDEX "BdOrderTracking_status_updatedAt_idx" ON "BdOrderTracking"("status", "updatedAt");

-- CreateIndex
CREATE INDEX "BdOrderTracking_salesIntakeId_idx" ON "BdOrderTracking"("salesIntakeId");

-- CreateIndex
CREATE UNIQUE INDEX "BdOrderTracking_poNumber_customerName_key" ON "BdOrderTracking"("poNumber", "customerName");

-- CreateIndex
CREATE INDEX "BdOrderTrackingLine_orderId_idx" ON "BdOrderTrackingLine"("orderId");

-- CreateIndex
CREATE INDEX "BdOrderTrackingLine_sku_idx" ON "BdOrderTrackingLine"("sku");

-- CreateIndex
CREATE INDEX "BdLinkedSalesOrder_orderId_idx" ON "BdLinkedSalesOrder"("orderId");

-- CreateIndex
CREATE INDEX "BdLinkedSalesOrder_soNumber_idx" ON "BdLinkedSalesOrder"("soNumber");

-- CreateIndex
CREATE INDEX "BdLinkedDeliveryOrder_orderId_idx" ON "BdLinkedDeliveryOrder"("orderId");

-- CreateIndex
CREATE INDEX "BdLinkedDeliveryOrder_doNumber_idx" ON "BdLinkedDeliveryOrder"("doNumber");

-- CreateIndex
CREATE UNIQUE INDEX "BdAdvanceRequest_referenceNo_key" ON "BdAdvanceRequest"("referenceNo");

-- CreateIndex
CREATE INDEX "BdAdvanceRequest_status_createdAt_idx" ON "BdAdvanceRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BdAdvanceRequest_requesterId_idx" ON "BdAdvanceRequest"("requesterId");

-- CreateIndex
CREATE INDEX "BdAdvanceRequest_referenceNo_idx" ON "BdAdvanceRequest"("referenceNo");

-- CreateIndex
CREATE INDEX "BdAdvanceParticipant_advanceId_sortOrder_idx" ON "BdAdvanceParticipant"("advanceId", "sortOrder");

-- CreateIndex
CREATE INDEX "BdAdvanceApprovalLog_advanceId_createdAt_idx" ON "BdAdvanceApprovalLog"("advanceId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BdClaimRequest_referenceNo_key" ON "BdClaimRequest"("referenceNo");

-- CreateIndex
CREATE INDEX "BdClaimRequest_status_createdAt_idx" ON "BdClaimRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BdClaimRequest_requesterId_idx" ON "BdClaimRequest"("requesterId");

-- CreateIndex
CREATE INDEX "BdClaimRequest_advanceRequestId_idx" ON "BdClaimRequest"("advanceRequestId");

-- CreateIndex
CREATE INDEX "BdClaimRequest_referenceNo_idx" ON "BdClaimRequest"("referenceNo");

-- CreateIndex
CREATE INDEX "BdClaimLineItem_claimId_sortOrder_idx" ON "BdClaimLineItem"("claimId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "BdClaimReceipt_r2ObjectKey_key" ON "BdClaimReceipt"("r2ObjectKey");

-- CreateIndex
CREATE INDEX "BdClaimReceipt_claimId_idx" ON "BdClaimReceipt"("claimId");

-- CreateIndex
CREATE INDEX "BdClaimApprovalLog_claimId_createdAt_idx" ON "BdClaimApprovalLog"("claimId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BdQuotation_quotationNo_key" ON "BdQuotation"("quotationNo");

-- CreateIndex
CREATE INDEX "BdQuotation_customerId_createdAt_idx" ON "BdQuotation"("customerId", "createdAt");

-- CreateIndex
CREATE INDEX "BdQuotation_status_idx" ON "BdQuotation"("status");

-- CreateIndex
CREATE INDEX "BdQuotation_quotationNo_idx" ON "BdQuotation"("quotationNo");

-- CreateIndex
CREATE INDEX "BdQuotationItem_quotationId_sortOrder_idx" ON "BdQuotationItem"("quotationId", "sortOrder");

-- CreateIndex
CREATE INDEX "CustomerRegistration_onboardingStatus_idx" ON "CustomerRegistration"("onboardingStatus");

-- CreateIndex
CREATE INDEX "CustomerRegistration_assignedPicId_idx" ON "CustomerRegistration"("assignedPicId");

-- AddForeignKey
ALTER TABLE "CustomerRegistration" ADD CONSTRAINT "CustomerRegistration_assignedPicId_fkey" FOREIGN KEY ("assignedPicId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdCustomerDocument" ADD CONSTRAINT "BdCustomerDocument_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdCustomerDocument" ADD CONSTRAINT "BdCustomerDocument_registrationId_fkey" FOREIGN KEY ("registrationId") REFERENCES "CustomerRegistration"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdCustomerDocument" ADD CONSTRAINT "BdCustomerDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdOrderTracking" ADD CONSTRAINT "BdOrderTracking_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdOrderTracking" ADD CONSTRAINT "BdOrderTracking_salesIntakeId_fkey" FOREIGN KEY ("salesIntakeId") REFERENCES "SalesDocumentIntake"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdOrderTracking" ADD CONSTRAINT "BdOrderTracking_poDocumentId_fkey" FOREIGN KEY ("poDocumentId") REFERENCES "BdCustomerDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdOrderTracking" ADD CONSTRAINT "BdOrderTracking_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdOrderTrackingLine" ADD CONSTRAINT "BdOrderTrackingLine_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "BdOrderTracking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdLinkedSalesOrder" ADD CONSTRAINT "BdLinkedSalesOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "BdOrderTracking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdLinkedSalesOrder" ADD CONSTRAINT "BdLinkedSalesOrder_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "BdCustomerDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdLinkedDeliveryOrder" ADD CONSTRAINT "BdLinkedDeliveryOrder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "BdOrderTracking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdLinkedDeliveryOrder" ADD CONSTRAINT "BdLinkedDeliveryOrder_linkedSoId_fkey" FOREIGN KEY ("linkedSoId") REFERENCES "BdLinkedSalesOrder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdLinkedDeliveryOrder" ADD CONSTRAINT "BdLinkedDeliveryOrder_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "BdCustomerDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdAdvanceRequest" ADD CONSTRAINT "BdAdvanceRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdAdvanceRequest" ADD CONSTRAINT "BdAdvanceRequest_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdAdvanceParticipant" ADD CONSTRAINT "BdAdvanceParticipant_advanceId_fkey" FOREIGN KEY ("advanceId") REFERENCES "BdAdvanceRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdAdvanceApprovalLog" ADD CONSTRAINT "BdAdvanceApprovalLog_advanceId_fkey" FOREIGN KEY ("advanceId") REFERENCES "BdAdvanceRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdClaimRequest" ADD CONSTRAINT "BdClaimRequest_requesterId_fkey" FOREIGN KEY ("requesterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdClaimRequest" ADD CONSTRAINT "BdClaimRequest_advanceRequestId_fkey" FOREIGN KEY ("advanceRequestId") REFERENCES "BdAdvanceRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdClaimLineItem" ADD CONSTRAINT "BdClaimLineItem_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "BdClaimRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdClaimReceipt" ADD CONSTRAINT "BdClaimReceipt_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "BdClaimRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdClaimApprovalLog" ADD CONSTRAINT "BdClaimApprovalLog_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "BdClaimRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdQuotation" ADD CONSTRAINT "BdQuotation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdQuotation" ADD CONSTRAINT "BdQuotation_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdQuotation" ADD CONSTRAINT "BdQuotation_documentId_fkey" FOREIGN KEY ("documentId") REFERENCES "BdCustomerDocument"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdQuotationItem" ADD CONSTRAINT "BdQuotationItem_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "BdQuotation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

