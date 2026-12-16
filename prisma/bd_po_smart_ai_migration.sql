-- Additive migration for Smart AI PO Reading, Daily Running Numbers, and Duplicate Detection on BdPoSubmission.
-- Safe to run multiple times (idempotent). Does not modify or drop any existing rows or columns.

ALTER TABLE "BdPoSubmission"
  ADD COLUMN IF NOT EXISTS "poDate" TEXT,
  ADD COLUMN IF NOT EXISTS "totalAmount" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "runningNumber" INTEGER,
  ADD COLUMN IF NOT EXISTS "fileHash" TEXT,
  ADD COLUMN IF NOT EXISTS "aiModel" TEXT,
  ADD COLUMN IF NOT EXISTS "aiSummaryJson" JSONB,
  ADD COLUMN IF NOT EXISTS "duplicateOverride" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "duplicateOfId" TEXT;

CREATE INDEX IF NOT EXISTS "BdPoSubmission_fileHash_idx" ON "BdPoSubmission" ("fileHash");
CREATE INDEX IF NOT EXISTS "BdPoSubmission_poNumber_idx" ON "BdPoSubmission" ("poNumber");
CREATE INDEX IF NOT EXISTS "BdPoSubmission_docType_poDate_idx" ON "BdPoSubmission" ("docType", "poDate");
CREATE INDEX IF NOT EXISTS "BdPoSubmission_docType_year_monthFolder_dateFolder_idx" ON "BdPoSubmission" ("docType", "year", "monthFolder", "dateFolder");
