-- Additive migration: adds configurable AssetCondition table and idempotently
-- seeds the 4 standard conditions plus the 3 requested Pedas locations.

CREATE TABLE IF NOT EXISTS "AssetCondition" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "color" TEXT NOT NULL DEFAULT 'emerald',
  "mapsToStatus" "AssetStatus" NOT NULL DEFAULT 'AVAILABLE',
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "isDefault" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "AssetCondition_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "AssetCondition_name_key" ON "AssetCondition"("name");

-- Seed default asset conditions (idempotent)
INSERT INTO "AssetCondition" ("id", "name", "description", "color", "mapsToStatus", "sortOrder", "isDefault", "createdAt", "updatedAt")
VALUES
  ('cond-good', 'Good', NULL, 'emerald', 'AVAILABLE', 1, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('cond-usable', 'Usable', NULL, 'blue', 'AVAILABLE', 2, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('cond-bad', 'Bad', 'Requires Maintenance', 'amber', 'MAINTENANCE', 3, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('cond-unused', 'Unused', 'Unused / Disposed', 'slate', 'RETIRED', 4, false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;

-- Seed requested Pedas locations (idempotent, case-insensitive check)
INSERT INTO "Location" ("id", "name")
SELECT v.id, v.name
FROM (
  VALUES
    (gen_random_uuid()::text, 'Pedas, Block A, Level 2, Legal'),
    (gen_random_uuid()::text, 'Pedas, Block D, Level 1, IT'),
    (gen_random_uuid()::text, 'Pedas, Block D, Level 1, BDD')
) AS v(id, name)
WHERE NOT EXISTS (
  SELECT 1 FROM "Location" l WHERE LOWER(TRIM(l."name")) = LOWER(TRIM(v.name))
);
