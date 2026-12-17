import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"
import { addDays, datesBetween, mytDate, needsMaterialization } from "./pm-core"

export type PMTransaction = Prisma.TransactionClient
export { needsMaterialization }

// Serialize materialization with schedule edits/imports so an old schedule can never
// recreate deleted future occurrences after an edit commits.
export async function lockPM(tx: PMTransaction) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(73032026)`
}
export async function materializePM(tx: PMTransaction, through: string, scheduleIds?: string[]) {
  const schedules = await tx.reminderPMSchedule.findMany({
    where: { archivedAt: null, ...(scheduleIds ? { id: { in: scheduleIds } } : {}) },
    select: {
      id: true,
      generationFrom: true,
      activationDate: true,
      equipment: true,
      srs: true,
      checklist: true,
      picIds: true,
      startDate: true,
      intervalUnit: true,
      intervalCount: true,
    }
  })
  const allOccurrences: {
    scheduleId: string
    dueDate: string
    equipment: string
    srs: string | null
    checklist: string[]
    picIds: string[]
  }[] = []
  const advancedScheduleIds: string[] = []

  for (const schedule of schedules) {
    if (schedule.intervalUnit === "CONDITION") continue
    const from = schedule.generationFrom > schedule.activationDate ? schedule.generationFrom : schedule.activationDate
    if (from > through) continue
    advancedScheduleIds.push(schedule.id)
    const dates = datesBetween(schedule, from, through)
    for (const dueDate of dates) {
      allOccurrences.push({
        scheduleId: schedule.id,
        dueDate,
        equipment: schedule.equipment,
        srs: schedule.srs,
        checklist: schedule.checklist,
        picIds: schedule.picIds,
      })
    }
  }

  if (allOccurrences.length > 0) {
    const CHUNK_SIZE = 500
    for (let i = 0; i < allOccurrences.length; i += CHUNK_SIZE) {
      await tx.reminderPMOccurrence.createMany({
        data: allOccurrences.slice(i, i + CHUNK_SIZE),
        skipDuplicates: true,
      })
    }
  }

  // Advance generationFrom past `through` inside the same locked transaction so
  // subsequent reads do not re-generate and re-insert historical occurrences.
  if (advancedScheduleIds.length > 0) {
    const nextGenerationFrom = addDays(through, 1)
    await tx.reminderPMSchedule.updateMany({
      where: {
        id: { in: advancedScheduleIds },
        generationFrom: { lte: through },
      },
      data: {
        generationFrom: nextGenerationFrom,
      },
    })
  }
}
export async function ensurePMThrough(through: string) {
  await prisma.$transaction(async tx => { await lockPM(tx); await materializePM(tx, through) }, { timeout: 30000 })
}
export function pmVisibleWhere(_access?: { isSuperAdmin: boolean; userId: string }) {
  return {}
}
export const pmToday = mytDate
