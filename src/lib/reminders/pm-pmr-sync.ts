import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { PM_OVERDUE_CUTOFF_DATE, toMalaysiaDateStr } from "./pm-core"
import { getExcelDisplayMetadata } from "./pm-excel-catalog"
import {
  PMIR_MACHINE_FIELDS,
  PMR_MACHINE_FIELDS,
  isPMDailyRoutine,
  isPMRLine,
  pmirFieldsForTask,
  pmrFieldsForTask,
  type PMIRMachineField,
  type PMRMachineField,
} from "./pm-pmr-map"

function safeRevalidate(path: string) {
  try {
    revalidatePath(path)
  } catch {
    // revalidatePath is unavailable outside a Next.js request (e.g. CLI scripts/tests).
  }
}

/**
 * Ticks SGMP/03/PMR from a completed PM Calendar task.
 *
 * One auto row per (work date, line), separate from rows staff fill in by hand: an auto row is
 * the one whose `pmcOccurrenceIds` is non-empty, and manual rows are never overwritten. Ticks are
 * rebuilt from every linked occurrence, so re-running this is safe and a stale tick cannot stay.
 */
export async function syncPmrForOccurrence(occurrenceId: string) {
  const result = await prisma.$transaction(tx => syncPmrInTransaction(tx, occurrenceId), { timeout: 15000 })
  if (result.synced) {
    safeRevalidate("/forms/maintenance/reports/pmr")
    safeRevalidate("/forms/maintenance/summary")
  }
  return result
}

/** The PMR sync itself, on a caller's transaction (also lets tests run it and roll back). */
export async function syncPmrInTransaction(
  tx: Prisma.TransactionClient,
  occurrenceId: string,
  options?: { defaultLine?: "800ML" | "425ML" }
) {
  const occ = await tx.reminderPMOccurrence.findUnique({
    where: { id: occurrenceId },
    select: {
      id: true,
      dueDate: true,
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
  if (!occ || !occ.completedAt) return { synced: false as const }
  const fields = pmrFieldsForTask({ equipment: occ.equipment, srs: occ.srs, intervalUnit: occ.schedule.intervalUnit })
  if (fields.length === 0) return { synced: false as const }

  const line = isPMRLine(occ.pmrLine) ? occ.pmrLine : options?.defaultLine || null
  if (!line) return { synced: false as const }

  const workDateStr = occ.inspectedDate || occ.dueDate
  if (!workDateStr) return { synced: false as const }

  // PMR stores the work date as `timestamp without time zone` midnight (Prisma parses UTC midnight).
  const date = new Date(`${workDateStr}T00:00:00.000Z`)
  const completer = occ.completedById
    ? await tx.user.findUnique({ where: { id: occ.completedById }, select: { name: true } })
    : null
  const checkedBy = (completer?.name || "PM Calendar").trim()

  const rowId = await (async () => {
    const existing = await tx.maintenancePreventiveRecord.findFirst({
      where: { date, line, NOT: { pmcOccurrenceIds: { isEmpty: true } } },
      select: { id: true, pmcOccurrenceIds: true },
    })
    const linkedIds = Array.from(new Set([...(existing?.pmcOccurrenceIds || []), occ.id]))
    const linked = await tx.reminderPMOccurrence.findMany({
      where: { id: { in: linkedIds }, completedAt: { not: null } },
      select: { equipment: true, srs: true, schedule: { select: { intervalUnit: true } } },
    })
    const ticked = new Set<PMRMachineField>()
    for (const l of linked) {
      for (const f of pmrFieldsForTask({ equipment: l.equipment, srs: l.srs, intervalUnit: l.schedule.intervalUnit })) {
        ticked.add(f)
      }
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
        line,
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

/**
 * Ticks SGMP/03/PMIR from a completed non-daily PM Calendar task.
 *
 * Non-destructive: if an auto-linked PMIR row already exists on that date, it merges ticks &
 * appends `occ.id` to `pmcOccurrenceIds`. Existing manual/verified operator shift rows are never
 * deleted or un-ticked; if a manual row already exists on that date and has the machine ticked,
 * we attach `occ.id` to it; otherwise we create/update the day's auto-linked PMIR row (`time: "PM Calendar"`).
 */
export async function syncPmirForOccurrence(occurrenceId: string) {
  const result = await prisma.$transaction(tx => syncPmirInTransaction(tx, occurrenceId), { timeout: 15000 })
  if (result.synced) {
    safeRevalidate("/forms/maintenance/reports/pmir")
    safeRevalidate("/forms/maintenance/summary")
  }
  return result
}

export async function syncPmirInTransaction(tx: Prisma.TransactionClient, occurrenceId: string) {
  const occ = await tx.reminderPMOccurrence.findUnique({
    where: { id: occurrenceId },
    select: {
      id: true,
      dueDate: true,
      equipment: true,
      srs: true,
      inspectedDate: true,
      completedAt: true,
      completedById: true,
      performedSignature: true,
      schedule: { select: { intervalUnit: true } },
    },
  })
  if (!occ || !occ.completedAt) return { synced: false as const }
  const fields = pmirFieldsForTask({ equipment: occ.equipment, srs: occ.srs, intervalUnit: occ.schedule.intervalUnit })
  if (fields.length === 0) return { synced: false as const }

  const workDateStr = occ.inspectedDate || occ.dueDate
  if (!workDateStr) return { synced: false as const }

  const date = new Date(`${workDateStr}T00:00:00.000Z`)
  const completer = occ.completedById
    ? await tx.user.findUnique({ where: { id: occ.completedById }, select: { name: true } })
    : null
  const checkedBy = (completer?.name || "PM Calendar").trim()

  // Prefer existing PM Calendar auto-row on that date
  const existingAuto = await tx.maintenancePreventiveInspection.findFirst({
    where: { date, time: "PM Calendar" },
  })
  if (existingAuto) {
    const linkedIds = Array.from(new Set([...(existingAuto.pmcOccurrenceIds || []), occ.id]))
    const tickPatch: Partial<Record<PMIRMachineField, boolean>> = {}
    for (const f of fields) tickPatch[f] = true
    await tx.maintenancePreventiveInspection.update({
      where: { id: existingAuto.id },
      data: { ...tickPatch, pmcOccurrenceIds: linkedIds },
    })
    return { synced: true as const, recordId: existingAuto.id, fields }
  }

  // If an operator shift PMIR row already exists on that date with all required fields ticked, link it cleanly
  const sameDayRows = await tx.maintenancePreventiveInspection.findMany({
    where: { date },
    orderBy: { time: "asc" },
  })
  const matchingExisting = sameDayRows.find(row =>
    fields.every(f => Boolean((row as Record<string, unknown>)[f]))
  )
  if (matchingExisting) {
    const linkedIds = Array.from(new Set([...(matchingExisting.pmcOccurrenceIds || []), occ.id]))
    if (linkedIds.length !== (matchingExisting.pmcOccurrenceIds || []).length) {
      await tx.maintenancePreventiveInspection.update({
        where: { id: matchingExisting.id },
        data: { pmcOccurrenceIds: linkedIds },
      })
    }
    return { synced: true as const, recordId: matchingExisting.id, fields }
  }

  // Otherwise create a dedicated auto-linked PMIR row for that scheduled date
  const ticks = Object.fromEntries(PMIR_MACHINE_FIELDS.map(f => [f, fields.includes(f)])) as Record<
    PMIRMachineField,
    boolean
  >
  const created = await tx.maintenancePreventiveInspection.create({
    data: {
      date,
      time: "PM Calendar",
      ...ticks,
      checkedBy,
      performedSignature: occ.performedSignature || null,
      pmcOccurrenceIds: [occ.id],
    },
    select: { id: true },
  })

  return { synced: true as const, recordId: created.id, fields }
}

/**
 * Bidirectional sync: SGMP/03/PMR -> PMC Calendar.
 *
 * Safeguard for shared machine columns (e.g. `3-in-1` cleaning + greasing, `Labelling` on 10/10/2026,
 * `Air compressor` on 21/02/2026 & 22/02/2027):
 * - When called from Edit Mode, pass `newlyTickedFields` (strict `false -> true` diff) so editing
 *   unrelated fields never auto-completes sibling uncompleted PMC tasks.
 * - Even when a field transitions `false -> true`, if another sibling task for that same machine
 *   column on the same date is ALREADY completed, we do not auto-complete the remaining sibling(s)
 *   unless explicitly unmatched.
 */
export async function syncPmcFromPmrRecord(
  recordId: string,
  options?: {
    actorUserId?: string | null
    /** Strict `false -> true` changed machine fields when invoked from Edit Mode. */
    newlyTickedFields?: PMRMachineField[]
    isEdit?: boolean
  }
) {
  const res = await prisma.$transaction(
    tx => syncPmcFromPmrInTransaction(tx, recordId, options),
    { timeout: 15000 }
  )
  if (res.linkedOccurrenceIds.length > 0) {
    safeRevalidate("/reminders")
    safeRevalidate("/forms/maintenance/reports/pmr")
    safeRevalidate("/forms/maintenance/reports/pmir")
  }
  return res
}

export async function syncPmcFromPmrInTransaction(
  tx: Prisma.TransactionClient,
  recordId: string,
  options?: {
    actorUserId?: string | null
    newlyTickedFields?: PMRMachineField[]
    isEdit?: boolean
  }
) {
  const record = await tx.maintenancePreventiveRecord.findUnique({ where: { id: recordId } })
  if (!record) return { linkedOccurrenceIds: [] as string[], completedOccurrenceIds: [] as string[] }

  const workDateStr = toMalaysiaDateStr(record.date)
  if (!workDateStr) return { linkedOccurrenceIds: [] as string[], completedOccurrenceIds: [] as string[] }

  // Determine eligible machine fields to evaluate
  const tickedFields: PMRMachineField[] = options?.isEdit
    ? (options.newlyTickedFields || [])
    : PMR_MACHINE_FIELDS.filter(f => Boolean((record as Record<string, unknown>)[f]))

  if (tickedFields.length === 0) {
    return { linkedOccurrenceIds: [] as string[], completedOccurrenceIds: [] as string[] }
  }

  const dayOccurrences = await tx.reminderPMOccurrence.findMany({
    where: {
      dueDate: workDateStr,
      schedule: { archivedAt: null },
    },
    include: {
      schedule: { select: { intervalUnit: true } },
    },
    orderBy: { equipment: "asc" },
  })

  const nonDaily = dayOccurrences.filter(
    o => !isPMDailyRoutine({ intervalUnit: o.schedule.intervalUnit, srs: o.srs, equipment: o.equipment })
  )
  if (nonDaily.length === 0) {
    return { linkedOccurrenceIds: [] as string[], completedOccurrenceIds: [] as string[] }
  }

  const resolvedUserId =
    options?.actorUserId ||
    (
      await tx.user.findFirst({
        where: { name: { equals: record.checkedBy.trim(), mode: "insensitive" } },
        select: { id: true },
      })
    )?.id ||
    null

  const completedIds: string[] = []
  const newlyLinkedIds = new Set<string>(record.pmcOccurrenceIds || [])

  for (const field of tickedFields) {
    const matching = nonDaily.filter(o =>
      pmrFieldsForTask({ equipment: o.equipment, srs: o.srs, intervalUnit: o.schedule.intervalUnit }).includes(field)
    )
    if (matching.length === 0) continue

    const alreadyDone = matching.filter(o => Boolean(o.completedAt))
    const open = matching.filter(o => !o.completedAt)

    // Always link any already-completed matching tasks for cross-reference parity
    for (const done of alreadyDone) newlyLinkedIds.add(done.id)

    // Safeguard: on shared-column dates, never auto-complete sibling open tasks if a sibling is already done,
    // or if multiple uncompleted tasks share one checkbox during an edit.
    if (open.length === 0) continue
    if (alreadyDone.length > 0 && matching.length > 1) continue
    if (options?.isEdit && open.length > 1) continue

    const targets = open.length === 1 ? open : open
    for (const occ of targets) {
      await tx.reminderPMOccurrence.update({
        where: { id: occ.id },
        data: {
          result: "OK",
          inspectedDate: workDateStr,
          pmrLine: isPMRLine(record.line) ? record.line : "800ML",
          completedChecklist: occ.checklist,
          performedSignature: record.performedSignature || null,
          completedById: resolvedUserId,
          completedAt: new Date(),
        },
      })
      completedIds.push(occ.id)
      newlyLinkedIds.add(occ.id)
    }
  }

  const nextIds = Array.from(newlyLinkedIds)
  if (nextIds.length !== (record.pmcOccurrenceIds || []).length) {
    await tx.maintenancePreventiveRecord.update({
      where: { id: record.id },
      data: { pmcOccurrenceIds: nextIds },
    })
  }

  // Mirror newly completed occurrences to PMIR for full 3-way parity
  for (const occId of completedIds) {
    await syncPmirInTransaction(tx, occId)
  }

  return { linkedOccurrenceIds: nextIds, completedOccurrenceIds: completedIds }
}

/**
 * Bidirectional sync: SGMP/03/PMIR -> PMC Calendar.
 * Uses the exact same `false -> true` edit safeguard & shared-column protection as PMR.
 */
export async function syncPmcFromPmirRecord(
  recordId: string,
  options?: {
    actorUserId?: string | null
    newlyTickedFields?: PMIRMachineField[]
    isEdit?: boolean
  }
) {
  const res = await prisma.$transaction(
    tx => syncPmcFromPmirInTransaction(tx, recordId, options),
    { timeout: 15000 }
  )
  if (res.linkedOccurrenceIds.length > 0) {
    safeRevalidate("/reminders")
    safeRevalidate("/forms/maintenance/reports/pmir")
    safeRevalidate("/forms/maintenance/reports/pmr")
  }
  return res
}

export async function syncPmcFromPmirInTransaction(
  tx: Prisma.TransactionClient,
  recordId: string,
  options?: {
    actorUserId?: string | null
    newlyTickedFields?: PMIRMachineField[]
    isEdit?: boolean
  }
) {
  const record = await tx.maintenancePreventiveInspection.findUnique({ where: { id: recordId } })
  if (!record) return { linkedOccurrenceIds: [] as string[], completedOccurrenceIds: [] as string[] }

  const workDateStr = toMalaysiaDateStr(record.date)
  if (!workDateStr) return { linkedOccurrenceIds: [] as string[], completedOccurrenceIds: [] as string[] }

  const tickedFields: PMIRMachineField[] = options?.isEdit
    ? (options.newlyTickedFields || [])
    : PMIR_MACHINE_FIELDS.filter(f => Boolean((record as Record<string, unknown>)[f]))

  if (tickedFields.length === 0) {
    return { linkedOccurrenceIds: [] as string[], completedOccurrenceIds: [] as string[] }
  }

  const dayOccurrences = await tx.reminderPMOccurrence.findMany({
    where: {
      dueDate: workDateStr,
      schedule: { archivedAt: null },
    },
    include: {
      schedule: { select: { intervalUnit: true } },
    },
    orderBy: { equipment: "asc" },
  })

  const nonDaily = dayOccurrences.filter(
    o => !isPMDailyRoutine({ intervalUnit: o.schedule.intervalUnit, srs: o.srs, equipment: o.equipment })
  )
  if (nonDaily.length === 0) {
    return { linkedOccurrenceIds: [] as string[], completedOccurrenceIds: [] as string[] }
  }

  const resolvedUserId =
    options?.actorUserId ||
    (
      await tx.user.findFirst({
        where: { name: { equals: record.checkedBy.trim(), mode: "insensitive" } },
        select: { id: true },
      })
    )?.id ||
    null

  const completedIds: string[] = []
  const newlyLinkedIds = new Set<string>(record.pmcOccurrenceIds || [])

  for (const field of tickedFields) {
    const matching = nonDaily.filter(o =>
      pmirFieldsForTask({ equipment: o.equipment, srs: o.srs, intervalUnit: o.schedule.intervalUnit }).includes(field)
    )
    if (matching.length === 0) continue

    const alreadyDone = matching.filter(o => Boolean(o.completedAt))
    const open = matching.filter(o => !o.completedAt)

    for (const done of alreadyDone) newlyLinkedIds.add(done.id)

    if (open.length === 0) continue
    if (alreadyDone.length > 0 && matching.length > 1) continue
    if (options?.isEdit && open.length > 1) continue

    for (const occ of open) {
      await tx.reminderPMOccurrence.update({
        where: { id: occ.id },
        data: {
          result: "OK",
          inspectedDate: workDateStr,
          pmrLine: pmrFieldsForTask({ equipment: occ.equipment, srs: occ.srs, intervalUnit: occ.schedule.intervalUnit }).length > 0 ? "800ML" : null,
          completedChecklist: occ.checklist,
          performedSignature: record.performedSignature || null,
          completedById: resolvedUserId,
          completedAt: new Date(),
        },
      })
      completedIds.push(occ.id)
      newlyLinkedIds.add(occ.id)
    }
  }

  const nextIds = Array.from(newlyLinkedIds)
  if (nextIds.length !== (record.pmcOccurrenceIds || []).length) {
    await tx.maintenancePreventiveInspection.update({
      where: { id: record.id },
      data: { pmcOccurrenceIds: nextIds },
    })
  }

  // Mirror newly completed occurrences to PMR where mapped
  for (const occId of completedIds) {
    await syncPmrInTransaction(tx, occId, { defaultLine: "800ML" })
  }

  return { linkedOccurrenceIds: nextIds, completedOccurrenceIds: completedIds }
}

export interface LinkedPmcScheduleItem {
  id: string
  scheduleId: string
  dueDate: string
  equipment: string
  srs: string | null
  frequency: string
  responsible: string
  activity: string
  remarks: string
  status: "DONE" | "ISSUE" | "OVERDUE" | "TODAY" | "UPCOMING" | "HISTORICAL"
  inspectedDate: string | null
  completedAt: string | null
  completedByName: string | null
  verifiedByName: string | null
  verifiedAt: string | null
  pmrFields: PMRMachineField[]
  pmirFields: PMIRMachineField[]
  linkedPmrCount: number
  linkedPmirCount: number
}

/**
 * Unified read helper for SGMP/03/PMR and SGMP/03/PMIR reports:
 * Returns all active non-daily PMC scheduled occurrences for `(year, month)` verbatim
 * from the Single Source of Truth, cross-referenced with live PMR & PMIR linkage.
 */
export async function getPmcLinkedScheduleForMonth(
  year: number,
  month: number,
  todayStr?: string
): Promise<LinkedPmcScheduleItem[]> {
  const mm = String(month).padStart(2, "0")
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const from = `${year}-${mm}-01`
  const to = `${year}-${mm}-${String(lastDay).padStart(2, "0")}`
  const today = todayStr || toMalaysiaDateStr(new Date())

  const occurrences = await prisma.reminderPMOccurrence.findMany({
    where: {
      dueDate: { gte: from, lte: to },
      schedule: { archivedAt: null },
    },
    include: {
      schedule: {
        select: {
          id: true,
          sourceKey: true,
          equipment: true,
          srs: true,
          startDate: true,
          intervalUnit: true,
          intervalCount: true,
          checklist: true,
        },
      },
    },
    orderBy: [{ dueDate: "asc" }, { equipment: "asc" }],
  })

  const nonDaily = occurrences.filter(
    o => !isPMDailyRoutine({ intervalUnit: o.schedule.intervalUnit, srs: o.srs, equipment: o.equipment })
  )
  if (nonDaily.length === 0) return []

  const occIds = nonDaily.map(o => o.id)
  const userIds = new Set<string>()
  for (const o of nonDaily) {
    o.picIds.forEach(id => userIds.add(id))
    if (o.completedById) userIds.add(o.completedById)
    if (o.verifiedById) userIds.add(o.verifiedById)
  }

  const [users, pmrRows, pmirRows] = await Promise.all([
    userIds.size > 0
      ? prisma.user.findMany({
          where: { id: { in: [...userIds] } },
          select: { id: true, name: true, email: true },
        })
      : Promise.resolve([]),
    prisma.maintenancePreventiveRecord.findMany({
      where: { pmcOccurrenceIds: { hasSome: occIds } },
      select: { id: true, pmcOccurrenceIds: true },
    }),
    prisma.maintenancePreventiveInspection.findMany({
      where: { pmcOccurrenceIds: { hasSome: occIds } },
      select: { id: true, pmcOccurrenceIds: true },
    }),
  ])

  const userMap = new Map(users.map(u => [u.id, u.name || u.email]))
  const pmrCountByOcc = new Map<string, number>()
  for (const r of pmrRows) {
    for (const id of r.pmcOccurrenceIds) {
      pmrCountByOcc.set(id, (pmrCountByOcc.get(id) || 0) + 1)
    }
  }
  const pmirCountByOcc = new Map<string, number>()
  for (const r of pmirRows) {
    for (const id of r.pmcOccurrenceIds) {
      pmirCountByOcc.set(id, (pmirCountByOcc.get(id) || 0) + 1)
    }
  }

  return nonDaily.map(o => {
    const meta = getExcelDisplayMetadata(o.schedule, o.dueDate)
    let status: LinkedPmcScheduleItem["status"] = "UPCOMING"
    if (o.completedAt) {
      status = o.result === "ISSUE" ? "ISSUE" : "DONE"
    } else if (o.dueDate < today) {
      status = o.dueDate >= PM_OVERDUE_CUTOFF_DATE ? "OVERDUE" : "HISTORICAL"
    } else if (o.dueDate === today) {
      status = "TODAY"
    }

    return {
      id: o.id,
      scheduleId: o.scheduleId,
      dueDate: o.dueDate,
      equipment: meta.equipment,
      srs: meta.srs,
      frequency: meta.frequency,
      responsible: meta.responsible || o.picIds.map(id => userMap.get(id) || id).join(" / ") || "-",
      activity: meta.activity,
      remarks: meta.remarks,
      status,
      inspectedDate: o.inspectedDate,
      completedAt: o.completedAt ? o.completedAt.toISOString() : null,
      completedByName: o.completedById ? userMap.get(o.completedById) || null : null,
      verifiedByName: o.verifiedById ? userMap.get(o.verifiedById) || null : null,
      verifiedAt: o.verifiedAt ? o.verifiedAt.toISOString() : null,
      pmrFields: pmrFieldsForTask({ equipment: o.equipment, srs: o.srs, intervalUnit: o.schedule.intervalUnit }),
      pmirFields: pmirFieldsForTask({ equipment: o.equipment, srs: o.srs, intervalUnit: o.schedule.intervalUnit }),
      linkedPmrCount: pmrCountByOcc.get(o.id) || 0,
      linkedPmirCount: pmirCountByOcc.get(o.id) || 0,
    }
  })
}
