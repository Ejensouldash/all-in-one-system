"use server"

// Read path of the PM Calendar, kept apart from reminder-pm.ts on purpose: that file pulls in
// exceljs, nodemailer, ics and the Telegram client, and every first load in dev had to compile
// all of them before the calendar could fetch anything. Only light modules belong here.
import { prisma } from "@/lib/prisma"
import { addDays, mytDate, PM_OVERDUE_CUTOFF_DATE, validDate } from "@/lib/reminders/pm-core"
import { lockPM, materializePM, needsMaterialization, pmVisibleWhere } from "@/lib/reminders/pm-store"
import { canAccessPMDaily, canAssignPMPic, canEditPMFrequency, canEditPMWork, requirePMReadAccess } from "@/lib/reminders/pm-mutations"
import { isPMDailyRoutine } from "@/lib/reminders/pm-pmr-map"
import { listPMUsers } from "@/lib/reminders/pm-users"

export async function getPMData(from: string, to: string, occurrenceId?: string) {
  const access = await requirePMReadAccess()
  const today = mytDate()
  if (!validDate(from) || !validDate(to) || from > to || to > addDays(today, 730) || (Date.parse(to) - Date.parse(from)) / 86400000 > 366) throw new Error("Select a range of maximum one year, up to two years ahead.")

  // Independent of the schedule list, so start them now instead of after it.
  const deliveriesP = prisma.reminderPMDelivery.findMany({ where: access.isSuperAdmin ? {} : { userId: access.userId }, orderBy: { digestDate: "desc" }, take: 50 })
  const importsP = access.isSuperAdmin
    ? prisma.reminderPMImport.findMany({ select: { id: true, fileName: true, createdAt: true, confirmedAt: true }, orderBy: { createdAt: "desc" }, take: 20 })
    : Promise.resolve([])
  const usersP = listPMUsers()
  // Avoid unhandled rejections while the schedule/materialize steps are still running.
  for (const p of [deliveriesP, importsP, usersP]) p.catch(() => {})

  const canAccessDaily = canAccessPMDaily(access)

  const allSchedules = await prisma.reminderPMSchedule.findMany({
    where: {
      ...pmVisibleWhere(access),
      archivedAt: null,
    },
    select: {
      id: true,
      sourceKey: true,
      importId: true,
      equipment: true,
      srs: true,
      checklist: true,
      startDate: true,
      intervalUnit: true,
      intervalCount: true,
      activationDate: true,
      generationFrom: true,
      picIds: true,
      createdById: true,
      archivedAt: true,
      createdAt: true,
      updatedAt: true,
    },
    orderBy: { equipment: "asc" },
  })
  const schedules = canAccessDaily
    ? allSchedules
    : allSchedules.filter((s) => !isPMDailyRoutine(s))
  const materializeThrough = to > today ? to : today
  if (schedules.length > 0 && needsMaterialization(schedules, materializeThrough)) {
    await prisma.$transaction(
      async tx => {
        await lockPM(tx)
        await materializePM(tx, materializeThrough, schedules.map(s => s.id))
      },
      { timeout: 30000 }
    )
  }
  const [occurrences, deliveries, imports, users] = await Promise.all([
    prisma.reminderPMOccurrence.findMany({
      where: {
        scheduleId: { in: schedules.map(s => s.id) },
        AND: [
          {
            OR: [
              { dueDate: { gte: from, lte: to } },
              { dueDate: { gte: PM_OVERDUE_CUTOFF_DATE, lt: today }, completedAt: null },
              ...(occurrenceId ? [{ id: occurrenceId }] : []),
            ],
          },
        ],
      },
      select: {
        id: true,
        scheduleId: true,
        dueDate: true,
        equipment: true,
        srs: true,
        checklist: true,
        picIds: true,
        completedChecklist: true,
        result: true,
        notes: true,
        inspectedDate: true,
        pmrLine: true,
        completedById: true,
        completedAt: true,
        verifiedById: true,
        verifiedAt: true,
        schedule: { select: { id: true, activationDate: true, archivedAt: true, intervalUnit: true, intervalCount: true, startDate: true } },
      },
      orderBy: { dueDate: "asc" },
    }),
    deliveriesP,
    importsP,
    usersP,
  ])
  return {
    today,
    userId: access.userId,
    isSuperAdmin: access.isSuperAdmin,
    canAssignPic: canAssignPMPic(access),
    canEditWork: canEditPMWork(access),
    canEditFrequency: canEditPMFrequency(access),
    canAccessDaily,
    schedules,
    occurrences,
    users,
    deliveries,
    imports,
  }
}
