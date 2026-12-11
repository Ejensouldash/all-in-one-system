-- Additive migration: adds MaintenanceCIP (SGMP/05/CIP) and configurable
-- GmpStaffMember roster table with idempotent seeding of the 22 canonical GMP staff names.

CREATE TABLE IF NOT EXISTS "MaintenanceCIP" (
  "id" TEXT NOT NULL,
  "date" TIMESTAMP(3) NOT NULL,
  "equipment" TEXT NOT NULL,
  "productionLine" TEXT NOT NULL,
  "cleaningStartTime" TEXT NOT NULL,
  "cleaningEndTime" TEXT NOT NULL,
  "checklist" JSONB NOT NULL,
  "parameters" JSONB NOT NULL,
  "qcVerification" JSONB NOT NULL,
  "overallQcResult" TEXT,
  "cleanedBy" TEXT NOT NULL,
  "cleanedSignature" TEXT,
  "cleanedDate" TIMESTAMP(3),
  "checkedBy" TEXT,
  "checkedSignature" TEXT,
  "checkedDate" TIMESTAMP(3),
  "qcVerifiedBy" TEXT,
  "qcVerifiedSignature" TEXT,
  "qcVerifiedDate" TIMESTAMP(3),
  "verifiedBy" TEXT,
  "verifiedSignature" TEXT,
  "verifiedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "MaintenanceCIP_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "MaintenanceCIP_date_idx" ON "MaintenanceCIP"("date");

CREATE TABLE IF NOT EXISTS "GmpStaffMember" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "initial" TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "sortOrder" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "GmpStaffMember_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "GmpStaffMember_name_key" ON "GmpStaffMember"("name");
CREATE INDEX IF NOT EXISTS "GmpStaffMember_isActive_sortOrder_idx" ON "GmpStaffMember"("isActive", "sortOrder");

-- Seed canonical 22 GMP staff members (idempotent)
INSERT INTO "GmpStaffMember" ("id", "name", "initial", "isActive", "sortOrder", "createdAt", "updatedAt")
VALUES
  ('gmp-staff-01', 'Shafiq', 'SFQ', true, 1, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-02', 'Taufik', 'TFK', true, 2, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-03', 'Azhar', 'AZR', true, 3, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-04', 'Daniel', 'DNL', true, 4, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-05', 'Arash', 'ARS', true, 5, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-06', 'Husaini', 'HSN', true, 6, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-07', 'Syabil', 'SYB', true, 7, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-08', 'Syahrizal', 'SYZ', true, 8, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-09', 'Muhaimin', 'MHM', true, 9, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-10', 'Ilham', 'ILM', true, 10, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-11', 'Isma', 'ISM', true, 11, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-12', 'Ikhwan', 'IKH', true, 12, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-13', 'Ashraf', 'ASR', true, 13, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-14', 'Nik', 'NIK', true, 14, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-15', 'Syamimi', 'SYM', true, 15, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-16', 'Aqilah', 'AQL', true, 16, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-17', 'Fasihah', 'FH', true, 17, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-18', 'Shafika', 'SFK', true, 18, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-19', 'Shaza', 'SHZ', true, 19, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-20', 'Nabilla', 'NBL', true, 20, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-21', 'Ain', 'AIN', true, 21, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('gmp-staff-22', 'Iffah', 'IFF', true, 22, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;
