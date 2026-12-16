import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { PMR_MACHINE_FIELDS, isPMRLine, pmrFieldsForTask, type PMRMachineField } from "./pm-pmr-map"

/**
 * Ticks SGMP/03/PMR from a completed PM Calendar task.
 *
 * One auto row per (work date, line), separate from rows staff fill in by hand: an auto row is
 * the one whose `pmcOccurrenceIds` is non-empty, and manual rows are never touched. Ticks are
 * rebuilt from every linked occurrence, so re-running this is safe and a stale tick cannot stay.
 */
export async function syncPmrForOccurrence(occurrenceId: string) {
  const result = await prisma.$transaction(tx => syncPmrInTransaction(tx, occurrenceId), { timeout: 15000 })
  if (result.synced) {
    try {
      revalidatePath("/forms/maintenance/reports/pmr")
      revalidatePath("/forms/maintenance/summary")
    } catch {
      // revalidatePath is unavailable outside a request (e.g. scripts); the data is saved anyway.
    }
  }
  return result
}

/** The sync itself, on a caller's transaction (also lets tests run it and roll back). */
export async function syncPmrInTransaction(tx: Prisma.TransactionClient, occurrenceId: string) {
  const occ = await tx.reminderPMOccurrence.findUnique({
    where: { id: occurrenceId },
    select: {
      id: true,
      equipment: true,
      srs: true,
      inspectedDate: true,
      pmrLine: true,
      completedAt: true,
      completedById: true,
      performedSignature: true,
      schedule: { select: { intervalUnit: true } },
    },
  })
  if (!occ || !occ.completedAt || !occ.inspectedDate || !isPMRLine(occ.pmrLine)) return { synced: false as const }
  const fields = pmrFieldsForTask({ equipment: occ.equipment, srs: occ.srs, intervalUnit: occ.schedule.intervalUnit })
  if (fields.length === 0) return { synced: false as const }

  // PMR stores the work date as UTC midnight (the GMP form sends `new Date("YYYY-MM-DD")`).
  const date = new Date(`${occ.inspectedDate}T00:00:00.000Z`)
  const completer = occ.completedById
    ? await tx.user.findUnique({ where: { id: occ.completedById }, select: { name: true } })
    : null
  const checkedBy = (completer?.name || "PM Calendar").trim()

  const rowId = await (async () => {
    const existing = await tx.maintenancePreventiveRecord.findFirst({
      where: { date, line: occ.pmrLine!, NOT: { pmcOccurrenceIds: { isEmpty: true } } },
      select: { id: true, pmcOccurrenceIds: true },
    })
    const linkedIds = Array.from(new Set([...(existing?.pmcOccurrenceIds || []), occ.id]))
    const linked = await tx.reminderPMOccurrence.findMany({
      where: { id: { in: linkedIds }, completedAt: { not: null } },
      select: { equipment: true, srs: true, schedule: { select: { intervalUnit: true } } },
    })
    const ticked = new Set<PMRMachineField>()
    for (const l of linked) {
      for (const f of pmrFieldsForTask({ equipment: l.equipment, srs: l.srs, intervalUnit: l.schedule.intervalUnit })) ticked.add(f)
    }
    const ticks = Object.fromEntries(PMR_MACHINE_FIELDS.map(f => [f, ticked.has(f)])) as Record<PMRMachineField, boolean>

    if (existing) {
      await tx.maintenancePreventiveRecord.update({
        where: { id: existing.id },
        data: { ...ticks, pmcOccurrenceIds: linkedIds },
      })
      return existing.id
    }
    const created = await tx.maintenancePreventiveRecord.create({
      data: {
        date,
        line: occ.pmrLine!,
        ...ticks,
        checkedBy,
        performedSignature: occ.performedSignature || null,
        pmcOccurrenceIds: linkedIds,
      },
      select: { id: true },
    })
    return created.id
  })()

  return { synced: true as const, recordId: rowId, fields }
}
