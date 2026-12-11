import "server-only"

import type { Prisma } from "@prisma/client"
import { malaysiaDayKey } from "@/lib/dateTime"
import { nextPettyCashNumber } from "@/lib/business-development/petty-cash"

/** Everything that numbers a record or moves money takes this lock, so it happens one at a time. */
export async function lockPettyCash(tx: Prisma.TransactionClient) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('bd-petty-cash'))`
}

export async function nextPettyCashRequestNo(tx: Prisma.TransactionClient): Promise<string> {
  const day = malaysiaDayKey(new Date())
  const latest = await tx.bdPettyCashRequest.findFirst({
    where: { referenceNo: { startsWith: `PCR-${day.replace(/-/g, "")}-` } },
    orderBy: { referenceNo: "desc" },
    select: { referenceNo: true },
  })
  return nextPettyCashNumber("PCR", day, latest?.referenceNo)
}

export async function nextPettyCashMovementNo(tx: Prisma.TransactionClient): Promise<string> {
  const day = malaysiaDayKey(new Date())
  const latest = await tx.bdPettyCashTransaction.findFirst({
    where: { referenceNo: { startsWith: `PCT-${day.replace(/-/g, "")}-` } },
    orderBy: { referenceNo: "desc" },
    select: { referenceNo: true },
  })
  return nextPettyCashNumber("PCT", day, latest?.referenceNo)
}

/** Cash in the box: everything in the ledger except bank transfers. */
export async function getPettyCashBalance(db: Prisma.TransactionClient): Promise<number> {
  const { _sum } = await db.bdPettyCashTransaction.aggregate({
    where: { method: "PETTY_CASH" },
    _sum: { amount: true },
  })
  return Number(_sum.amount ?? 0)
}
