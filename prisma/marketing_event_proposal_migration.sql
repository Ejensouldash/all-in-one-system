-- Marketing Event Proposal schema migration.
-- Safe to re-run: every statement is idempotent.

CREATE TABLE IF NOT EXISTS "MarketingEventProposal" (
  "id" TEXT NOT NULL,
  "requisitionId" TEXT NOT NULL,

  -- ISO Metadata
  "documentNo" TEXT NOT NULL,
  "issueNo" TEXT NOT NULL DEFAULT '01',
  "proposalDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "preparedBy" TEXT NOT NULL,

  -- 1. Event Overview & Objectives
  "eventSummary" TEXT,
  "objectives" TEXT,
  "targetAudience" TEXT,
  "expectedCrowd" TEXT,
  "tentativeSchedule" TEXT,

  -- 2. Booth Setup & Location Details
  "venueName" TEXT,
  "venueAddress" TEXT,
  "hallZone" TEXT,
  "boothNumber" TEXT,
  "boothSize" TEXT,
  "setupDateTime" TEXT,
  "teardownDateTime" TEXT,
  "utilitiesRequired" TEXT NOT NULL DEFAULT '[]',
  "boothNotes" TEXT,
  "boothLayoutImages" TEXT NOT NULL DEFAULT '[]',

  -- 3. Packing & Pre-Event Checklist
  "checklistItems" TEXT NOT NULL DEFAULT '[]',

  -- 4. Merchandise & Assets
  "merchandiseItems" TEXT NOT NULL DEFAULT '[]',
  "assetItems" TEXT NOT NULL DEFAULT '[]',

  -- 5. Design & Collaterals
  "designItems" TEXT NOT NULL DEFAULT '[]',
  "designReferenceImages" TEXT NOT NULL DEFAULT '[]',

  -- 6. Manpower Required
  "coreTeam" TEXT NOT NULL DEFAULT '[]',
  "needsAdditionalManpower" BOOLEAN NOT NULL DEFAULT false,
  "additionalManpowerCount" INTEGER NOT NULL DEFAULT 0,
  "additionalManpowerList" TEXT NOT NULL DEFAULT '[]',
  "manpowerNotes" TEXT,

  -- 7. Estimated Budget (Optional)
  "budgetItems" TEXT NOT NULL DEFAULT '[]',
  "totalEstimatedBudget" DOUBLE PRECISION NOT NULL DEFAULT 0.0,

  -- 8. Others
  "otherNotes" TEXT,
  "safetyAndRiskNotes" TEXT,
  "otherAttachments" TEXT NOT NULL DEFAULT '[]',

  -- 9. Approval Workflow
  "status" TEXT NOT NULL DEFAULT 'DRAFT',
  "submittedBy" TEXT,
  "submittedAt" TIMESTAMP(3),
  "approvedBy" TEXT,
  "approvedAt" TIMESTAMP(3),
  "approvalRemarks" TEXT,
  "rejectedBy" TEXT,
  "rejectedAt" TIMESTAMP(3),
  "rejectionReason" TEXT,

  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MarketingEventProposal_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "MarketingEventProposal_requisitionId_key"
  ON "MarketingEventProposal"("requisitionId");

CREATE INDEX IF NOT EXISTS "MarketingEventProposal_status_idx"
  ON "MarketingEventProposal"("status");

CREATE INDEX IF NOT EXISTS "MarketingEventProposal_requisitionId_idx"
  ON "MarketingEventProposal"("requisitionId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'MarketingEventProposal_requisitionId_fkey'
  ) THEN
    ALTER TABLE "MarketingEventProposal"
      ADD CONSTRAINT "MarketingEventProposal_requisitionId_fkey"
      FOREIGN KEY ("requisitionId")
      REFERENCES "MarketingEventRequisition"("id")
      ON DELETE CASCADE
      ON UPDATE CASCADE;
  END IF;
END $$;
