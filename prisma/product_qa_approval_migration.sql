-- Product Release System: QA Approval (Pending / Pass / Fail) on each batch row.
-- Additive only: no existing column, row or enum value is changed or removed. Safe to run twice.
-- MUST be applied before the matching app version is deployed, otherwise the Product Release System
-- page fails on the missing columns.

BEGIN;

DO $$ BEGIN
  CREATE TYPE "ProductQaApproval" AS ENUM ('PENDING', 'PASS', 'FAIL');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE "ProductHoldReleaseRecord"
  ADD COLUMN IF NOT EXISTS "qaApproval" "ProductQaApproval" NOT NULL DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS "qaApprovedByName" TEXT,
  ADD COLUMN IF NOT EXISTS "qaApprovedAt" TIMESTAMP(3);

COMMIT;
