import "server-only"

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import type { AccessInfo } from "@/lib/access"
import { describeBdActorRole } from "@/lib/business-development/access"

export type BdActivityModule = "MASTER_LIST" | "PO_SUBMISSION" | "EXPEDITE" | "KPI" | "CREDIT_CONTROL"

export type BdActivityEntry = {
  module: BdActivityModule
  action: string
  referenceId?: string | null
  referenceNo?: string | null
  previousValue?: string | null
  newValue?: string | null
  details?: string | null
}

type Db = Prisma.TransactionClient | typeof prisma

/** Appends one audit entry. The log is insert-only: nothing in the app updates or deletes it. */
export async function logBdActivity(access: AccessInfo, entry: BdActivityEntry, db: Db = prisma) {
  await db.bdActivityLog.create({
    data: {
      module: entry.module,
      action: entry.action,
      referenceId: entry.referenceId ?? null,
      referenceNo: entry.referenceNo ?? null,
      actorId: access.userId,
      actorName: access.name || "Unknown User",
      actorRole: describeBdActorRole(access),
      previousValue: entry.previousValue ?? null,
      newValue: entry.newValue ?? null,
      details: entry.details ?? null,
    },
  })
}

/** Next running number for a yearly reference such as EXP-2026-0007. */
export async function nextBdReference(
  db: Db,
  prefix: "EXP" | "KPI",
  year: number,
): Promise<string> {
  const start = `${prefix}-${year}-`
  const last =
    prefix === "EXP"
      ? await db.bdExpediteRequest.findFirst({
          where: { referenceNo: { startsWith: start } },
          orderBy: { referenceNo: "desc" },
          select: { referenceNo: true },
        })
      : await db.bdKpiReport.findFirst({
          where: { referenceNo: { startsWith: start } },
          orderBy: { referenceNo: "desc" },
          select: { referenceNo: true },
        })
  const lastNumber = last ? Number(last.referenceNo.slice(start.length)) || 0 : 0
  return `${start}${String(lastNumber + 1).padStart(4, "0")}`
}

/** For scheduled jobs (late alerts), which run without a signed-in user. */
export async function logBdSystemActivity(entry: BdActivityEntry, db: Db = prisma) {
  await db.bdActivityLog.create({
    data: {
      module: entry.module,
      action: entry.action,
      referenceId: entry.referenceId ?? null,
      referenceNo: entry.referenceNo ?? null,
      actorId: null,
      actorName: "System",
      actorRole: "Automation",
      previousValue: entry.previousValue ?? null,
      newValue: entry.newValue ?? null,
      details: entry.details ?? null,
    },
  })
}
