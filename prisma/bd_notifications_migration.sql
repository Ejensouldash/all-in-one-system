-- Business Development Email Notification Settings & Outbox Tables
-- Idempotent migration for PostgreSQL / Supabase

CREATE TABLE IF NOT EXISTS "BdNotificationRecipient" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "recordType" TEXT NOT NULL DEFAULT 'ALL',
    "stage" TEXT NOT NULL DEFAULT 'ALL',
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdNotificationRecipient_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "BdNotificationRecipient_isEnabled_idx"
    ON "BdNotificationRecipient"("isEnabled");

CREATE INDEX IF NOT EXISTS "BdNotificationRecipient_recordType_stage_idx"
    ON "BdNotificationRecipient"("recordType", "stage");

CREATE TABLE IF NOT EXISTS "BdNotificationOutbox" (
    "id" TEXT NOT NULL,
    "referenceNo" TEXT,
    "recordType" TEXT NOT NULL,
    "stage" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BdNotificationOutbox_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "BdNotificationOutbox_status_idx"
    ON "BdNotificationOutbox"("status");

CREATE INDEX IF NOT EXISTS "BdNotificationOutbox_recordType_stage_idx"
    ON "BdNotificationOutbox"("recordType", "stage");

CREATE INDEX IF NOT EXISTS "BdNotificationOutbox_createdAt_idx"
    ON "BdNotificationOutbox"("createdAt");
