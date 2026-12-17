-- Additive migration to support optional supporting documents / receipts on BD Advance Requests.
-- Safe to run multiple times (idempotent). Does not modify or drop any existing tables or rows.

CREATE TABLE IF NOT EXISTS "BdAdvanceReceipt" (
  "id"          TEXT NOT NULL,
  "advanceId"   TEXT NOT NULL,
  "category"    TEXT NOT NULL DEFAULT 'SUPPORTING_DOC',
  "fileName"    TEXT NOT NULL,
  "r2ObjectKey" TEXT NOT NULL,
  "mimeType"    TEXT NOT NULL,
  "fileSize"    INTEGER NOT NULL DEFAULT 0,
  "createdAt"   TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "BdAdvanceReceipt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BdAdvanceReceipt_advanceId_fkey"
    FOREIGN KEY ("advanceId") REFERENCES "BdAdvanceRequest"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "BdAdvanceReceipt_r2ObjectKey_key" ON "BdAdvanceReceipt" ("r2ObjectKey");
CREATE INDEX IF NOT EXISTS "BdAdvanceReceipt_advanceId_idx" ON "BdAdvanceReceipt" ("advanceId");
