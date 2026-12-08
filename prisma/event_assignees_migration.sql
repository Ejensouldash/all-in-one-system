-- Additive multi-assignee support for Event Calendar.
-- Safe to re-run: every statement is idempotent.

CREATE TABLE IF NOT EXISTS "EventAssignee" (
  "id" TEXT NOT NULL DEFAULT gen_random_uuid()::text,
  "eventId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EventAssignee_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EventAssignee_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "EventAssignee_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "EventAssignee_eventId_userId_key" ON "EventAssignee"("eventId", "userId");
CREATE INDEX IF NOT EXISTS "EventAssignee_eventId_idx" ON "EventAssignee"("eventId");
CREATE INDEX IF NOT EXISTS "EventAssignee_userId_idx" ON "EventAssignee"("userId");

INSERT INTO "EventAssignee" ("id", "eventId", "userId")
SELECT gen_random_uuid()::text, "id", "assigneeId"
FROM "Event"
WHERE "assigneeId" IS NOT NULL
ON CONFLICT ("eventId", "userId") DO NOTHING;
