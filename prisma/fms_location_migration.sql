-- Additive migration: adds configurable FmsLocation table for FMS plant/facility locations
-- managed under Organization Structure, with idempotent seeding of the 5 canonical default locations.

CREATE TABLE IF NOT EXISTS "FmsLocation" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "FmsLocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "FmsLocation_name_key" ON "FmsLocation"("name");
CREATE INDEX IF NOT EXISTS "FmsLocation_isActive_sortOrder_idx" ON "FmsLocation"("isActive", "sortOrder");

-- Seed canonical default FMS plant locations (idempotent)
INSERT INTO "FmsLocation" ("id", "name", "isActive", "sortOrder", "createdAt", "updatedAt")
VALUES
  ('fms-loc-01', 'Kilang Air Rantau (KAR)', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('fms-loc-02', 'Kilang Botol Pedas (KBP) Block A', true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('fms-loc-03', 'Kilang Botol Pedas (KBP) Block B', true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('fms-loc-04', 'Kilang Botol Pedas (KBP) Block C', true, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('fms-loc-05', 'Kilang Botol Pedas (KBP) Block D', true, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;
