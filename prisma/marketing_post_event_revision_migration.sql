-- Post-Event Report Revision Request (HOD Return to Draft) schema migration.
-- Safe to re-run: every statement is idempotent.

ALTER TABLE "MarketingPostEventReport" ADD COLUMN IF NOT EXISTS "revisionRemarks" TEXT;
ALTER TABLE "MarketingPostEventReport" ADD COLUMN IF NOT EXISTS "revisionRequestedBy" TEXT;
ALTER TABLE "MarketingPostEventReport" ADD COLUMN IF NOT EXISTS "revisionRequestedAt" TIMESTAMP(3);
