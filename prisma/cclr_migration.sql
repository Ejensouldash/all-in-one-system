-- Migration: Add SGMP/17/CCLR - Chemical Control List Record (Production) with 2-stage staff & supervisor verification
-- Idempotent migration: safe to run multiple times without affecting existing tables or rows.

CREATE TABLE IF NOT EXISTS "ProductionChemicalControlListDoc" (
  "id" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "preparedBy" TEXT,
  "performedSignature" TEXT,
  "verifiedBy" TEXT,
  "verifiedSignature" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ProductionChemicalControlListDoc_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ProductionChemicalControlListDoc"
  ADD COLUMN IF NOT EXISTS "preparedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "performedSignature" TEXT,
  ADD COLUMN IF NOT EXISTS "verifiedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "verifiedSignature" TEXT,
  ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "ProductionChemicalControlListDoc_date_idx"
  ON "ProductionChemicalControlListDoc"("date");

CREATE TABLE IF NOT EXISTS "ProductionChemicalControlList" (
  "id" TEXT NOT NULL,
  "listId" TEXT,
  "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "no" INTEGER,
  "chemicalName" TEXT NOT NULL,
  "hazardClassification" TEXT,
  "useInstruction" TEXT,
  "storageLocation" TEXT,
  "responsiblePerson" TEXT,
  "preparedBy" TEXT,
  "performedSignature" TEXT,
  "verifiedBy" TEXT,
  "verifiedSignature" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ProductionChemicalControlList_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "ProductionChemicalControlList"
  ADD COLUMN IF NOT EXISTS "listId" TEXT;

CREATE INDEX IF NOT EXISTS "ProductionChemicalControlList_date_idx"
  ON "ProductionChemicalControlList"("date");

CREATE INDEX IF NOT EXISTS "ProductionChemicalControlList_no_idx"
  ON "ProductionChemicalControlList"("no");

CREATE INDEX IF NOT EXISTS "ProductionChemicalControlList_listId_idx"
  ON "ProductionChemicalControlList"("listId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ProductionChemicalControlList_listId_fkey'
  ) THEN
    ALTER TABLE "ProductionChemicalControlList"
      ADD CONSTRAINT "ProductionChemicalControlList_listId_fkey"
      FOREIGN KEY ("listId") REFERENCES "ProductionChemicalControlListDoc"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
