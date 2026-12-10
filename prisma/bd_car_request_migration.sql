-- BD: ISO Advance Form notes + Car Request & Key Handover.
-- Additive only: no existing column, row or enum value is changed or removed.
-- MUST be applied before the matching app version is deployed, otherwise every BdAdvanceRequest
-- read fails on the missing columns.

BEGIN;

-- CreateEnum
CREATE TYPE "BdCarBookingStatus" AS ENUM ('PENDING', 'APPROVED', 'KEY_COLLECTED', 'RETURN_REPORTED', 'RETURNED', 'REJECTED', 'CANCELLED');

-- AlterTable
ALTER TABLE "BdAdvanceRequest" ADD COLUMN     "accommodationNote" TEXT,
ADD COLUMN     "petrolDieselNote" TEXT,
ADD COLUMN     "tollParkingNote" TEXT;

-- CreateTable
CREATE TABLE "BdVehicle" (
    "id" TEXT NOT NULL,
    "plateNo" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdVehicle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdCarBooking" (
    "id" TEXT NOT NULL,
    "referenceNo" TEXT NOT NULL,
    "publicToken" TEXT NOT NULL,
    "staffName" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "purpose" TEXT NOT NULL,
    "destination" TEXT NOT NULL,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "vehicleId" TEXT NOT NULL,
    "status" "BdCarBookingStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" TEXT,
    "decidedByName" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "keyCollectedAt" TIMESTAMP(3),
    "returnReportedAt" TIMESTAMP(3),
    "returnConfirmedAt" TIMESTAMP(3),
    "returnConfirmedById" TEXT,
    "returnConfirmedByName" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BdCarBooking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BdCarBookingLog" (
    "id" TEXT NOT NULL,
    "bookingId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdCarBookingLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BdVehicle_plateNo_key" ON "BdVehicle"("plateNo");

-- CreateIndex
CREATE UNIQUE INDEX "BdCarBooking_referenceNo_key" ON "BdCarBooking"("referenceNo");

-- CreateIndex
CREATE UNIQUE INDEX "BdCarBooking_publicToken_key" ON "BdCarBooking"("publicToken");

-- CreateIndex
CREATE INDEX "BdCarBooking_vehicleId_startAt_idx" ON "BdCarBooking"("vehicleId", "startAt");

-- CreateIndex
CREATE INDEX "BdCarBooking_status_endAt_idx" ON "BdCarBooking"("status", "endAt");

-- CreateIndex
CREATE INDEX "BdCarBooking_startAt_endAt_idx" ON "BdCarBooking"("startAt", "endAt");

-- CreateIndex
CREATE INDEX "BdCarBooking_phone_createdAt_idx" ON "BdCarBooking"("phone", "createdAt");

-- CreateIndex
CREATE INDEX "BdCarBooking_createdAt_idx" ON "BdCarBooking"("createdAt");

-- CreateIndex
CREATE INDEX "BdCarBookingLog_bookingId_createdAt_idx" ON "BdCarBookingLog"("bookingId", "createdAt");

-- AddForeignKey
ALTER TABLE "BdCarBooking" ADD CONSTRAINT "BdCarBooking_vehicleId_fkey" FOREIGN KEY ("vehicleId") REFERENCES "BdVehicle"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BdCarBookingLog" ADD CONSTRAINT "BdCarBookingLog_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "BdCarBooking"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Prisma connects as the table owner and is unaffected. This closes Supabase's public REST API,
-- which would otherwise expose names, phone numbers and booking tokens to the anon key.
ALTER TABLE "BdVehicle" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BdCarBooking" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BdCarBookingLog" ENABLE ROW LEVEL SECURITY;

COMMIT;
