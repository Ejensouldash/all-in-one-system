"use server"

import { createHash } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { addDays, mytDate, validDate, validRule, type PMGroup, type PMInput, type PMSourceRow } from "@/lib/reminders/pm-core"
import { lockPM, materializePM, needsMaterialization, pmVisibleWhere, type PMTransaction } from "@/lib/reminders/pm-store"
import {
  canAccessPMDaily,
  canAssignPMPic,
  canEditPMFrequency,
  canEditPMWork,
  canVerifyPM,
  executeCompletePMOccurrence,
  executeVerifyPMOccurrence,
  requirePMMutationAccess,
  requirePMReadAccess,
} from "@/lib/reminders/pm-mutations"
import { isPMDailyRoutine } from "@/lib/reminders/pm-pmr-map"
import { listPMUsers } from "@/lib/reminders/pm-users"
// exceljs, nodemailer, ics and the Telegram client are loaded on demand inside the actions that
// need them, so loading the calendar does not compile/evaluate them.
const loadPMImport = () => import("@/lib/reminders/pm-import")
import type { Prisma } from "@prisma/client"

async function accessPM(admin = false) {
  return requirePMReadAccess(admin)
}
const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue
const usersPM = listPMUsers
function cleanPM(input: PMInput): PMInput {
  if (!input || !validRule(input) || typeof input.equipment !== "string" || !input.equipment.trim() || input.equipment.length > 200) throw new Error("Invalid equipment/date/frequency.")
  if (input.srs !== null && (typeof input.srs !== "string" || input.srs.length > 120)) throw new Error("Invalid SRS.")
  if (!Array.isArray(input.checklist) || !input.checklist.length || input.checklist.length > 30 || input.checklist.some(t => typeof t !== "string" || !t.trim() || t.length > 1000)) throw new Error("Enter 1–30 valid work instructions.")
  if (!Array.isArray(input.picIds) || input.picIds.length > 30 || input.picIds.some(id => typeof id !== "string")) throw new Error("Invalid PIC list.")
  return { equipment: input.equipment.trim(), srs: input.srs?.trim() || null, checklist: [...new Set(input.checklist.map(t => t.trim()))], picIds: [...new Set(input.picIds)], startDate: input.startDate, intervalUnit: input.intervalUnit, intervalCount: input.intervalCount }
}
async function validatePics(inputs: PMInput[]) {
  const users = await usersPM()
  const eligible = new Set(users.filter(u => u.eligible && u.email).map(u => u.id))
  if (inputs.some(i => i.picIds.some(id => !eligible.has(id)))) throw new Error("All PICs must have an active account, email, and PMC access. Check PIC assignments.")
}

export async function assignPMPic(occurrenceId: string, picIds: string[], applyToFutureSchedules = false) {
  const access = await requirePMMutationAccess()
  if (!canAssignPMPic(access)) {
    throw new Error("You do not have permission to assign or change PIC.")
  }

  const today = mytDate()
  const occurrence = await prisma.reminderPMOccurrence.findUniqueOrThrow({
    where: { id: occurrenceId },
    select: {
      id: true,
      scheduleId: true,
      dueDate: true,
      equipment: true,
      srs: true,
      schedule: { select: { intervalUnit: true } },
    },
  })
  if (
    isPMDailyRoutine({
      intervalUnit: occurrence.schedule.intervalUnit,
      srs: occurrence.srs,
      equipment: occurrence.equipment,
    }) &&
    !canAccessPMDaily(access)
  ) {
    throw new Error("Permission denied: 'PMC Daily Routines' module is required.")
  }

  await prisma.$transaction(async (tx) => {
    await lockPM(tx)
    // 1. Update this specific occurrence
    await tx.reminderPMOccurrence.update({
      where: { id: occurrenceId },
      data: { picIds },
    })

    // 2. If user chose to apply to the master schedule and future occurrences
    if (applyToFutureSchedules) {
      await tx.reminderPMSchedule.update({
        where: { id: occurrence.scheduleId },
        data: { picIds },
      })
      await tx.reminderPMOccurrence.updateMany({
        where: {
          scheduleId: occurrence.scheduleId,
          dueDate: { gte: today },
          completedAt: null,
        },
        data: { picIds },
      })
    }
  }, { timeout: 30000 })

  revalidatePath("/reminders")
  return { success: true }
}

export async function previewPMImport(data: FormData) {
  const access = await accessPM(true)
  const file = data.get("file")
  if (!(file instanceof File) || !file.name.toLowerCase().endsWith(".xlsx") || file.size > 5 * 1024 * 1024) throw new Error("Select a .xlsx file up to 5 MB.")
  const buffer = Buffer.from(await file.arrayBuffer())
  const fileHash = createHash("sha256").update(buffer).digest("hex")
  const existing = await prisma.reminderPMImport.findUnique({ where: { fileHash } })
  if (existing?.confirmedAt) throw new Error("This file has already been imported. Use PM Schedules to modify existing schedules.")
  const { parsePMWorkbook, suggestGroups } = await loadPMImport()
  const rows = await parsePMWorkbook(buffer)
  const record = await prisma.reminderPMImport.upsert({ where: { fileHash }, update: {}, create: { fileHash, fileName: file.name, rows: json(rows), createdById: access.userId } })
  const schedules = await prisma.reminderPMSchedule.findMany({ where: { sourceKey: { not: null } } })
  const groups = suggestGroups(rows).map(group => ({ ...group, targetId: schedules.find(s => s.sourceKey === group.sourceKey)?.id }))
  return { id: record.id, fileName: record.fileName, rowCount: rows.length, groups }
}

async function replaceFuture(tx: PMTransaction, id: string, input: PMInput, today: string) {
  const current = await tx.reminderPMSchedule.findUniqueOrThrow({ where: { id } })
  if (current.archivedAt) throw new Error("This schedule has been archived.")
  // Capture today's and overdue work before changing the rule/PIC snapshots.
  await materializePM(tx, today, [id])
  await tx.reminderPMOccurrence.deleteMany({ where: { scheduleId: id, dueDate: { gt: today }, completedAt: null } })
  await tx.reminderPMSchedule.update({ where: { id }, data: { ...input, generationFrom: current.activationDate > today ? current.activationDate : addDays(today, 1) } })
}

export async function confirmPMImport(importId: string, rawGroups: PMGroup[], activationDate: string) {
  const { suggestGroups } = await loadPMImport()
  const access = await requirePMMutationAccess({ admin: true })
  const today = mytDate()
  if (!validDate(activationDate) || activationDate < today || activationDate > addDays(today, 730)) throw new Error("Activation date must be today or in the future (maximum two years).")
  if (!Array.isArray(rawGroups) || !rawGroups.length || rawGroups.length > 250 || rawGroups.some(g => g.reviewed !== true)) throw new Error("Confirm each work group before activating.")
  const inputs = rawGroups.map(cleanPM)
  await validatePics(inputs)
  await prisma.$transaction(async tx => {
    await lockPM(tx)
    const record = await tx.reminderPMImport.findUniqueOrThrow({ where: { id: importId } })
    if (record.confirmedAt) throw new Error("This import has already been activated.")
    const rows = record.rows as unknown as PMSourceRow[]
    const baseGroups = suggestGroups(rows)
    const sourceByKey = new Map(baseGroups.map(g => [g.sourceKey, g]))
    const usedRows = new Set<string>()
    const usedKeys = new Set<string>()
    const usedTargets = new Set<string>()
    for (let index = 0; index < rawGroups.length; index++) {
      const group = rawGroups[index]
      const baseKey = group.sourceKey.split(":")[0]
      const base = sourceByKey.get(baseKey)
      if (!base || usedKeys.has(group.sourceKey) || group.sourceKey.length > 160 || !Array.isArray(group.sourceRows) || !group.sourceRows.length) throw new Error("Invalid or overlapping import group.")
      usedKeys.add(group.sourceKey)
      const actualRows: PMSourceRow[] = []
      for (const row of group.sourceRows) {
        const key = `${row.sheet}:${row.row}`
        const original = base.sourceRows.find(r => r.sheet === row.sheet && r.row === row.row)
        if (!original || usedRows.has(key)) throw new Error("Invalid or duplicate source row.")
        usedRows.add(key); actualRows.push(original)
      }
      const matched = group.targetId ? await tx.reminderPMSchedule.findUniqueOrThrow({ where: { id: group.targetId } }) : await tx.reminderPMSchedule.findUnique({ where: { sourceKey: group.sourceKey } })
      if (matched) {
        if (usedTargets.has(matched.id)) throw new Error("Two groups cannot overwrite the same schedule.")
        usedTargets.add(matched.id)
        await replaceFuture(tx, matched.id, inputs[index], today)
        await tx.reminderPMSchedule.update({ where: { id: matched.id }, data: { importId, sourceRows: json(actualRows) } })
      } else {
        await tx.reminderPMSchedule.create({ data: { ...inputs[index], sourceKey: group.sourceKey, importId, sourceRows: json(actualRows), activationDate, generationFrom: activationDate, createdById: access.userId } })
      }
    }
    if (usedRows.size !== rows.length) throw new Error("All source rows must be included in review.")
    await tx.reminderPMImport.update({ where: { id: importId }, data: { confirmedAt: new Date(), review: json(rawGroups) } })
  }, { timeout: 30000 })
  revalidatePath("/reminders")
  return { success: true }
}

export async function savePMSchedule(id: string | null, raw: PMInput, activationDate: string) {
  const access = await requirePMMutationAccess()
  const input = cleanPM(raw)
  if (isPMDailyRoutine(input) && !canAccessPMDaily(access)) {
    throw new Error("Permission denied: 'PMC Daily Routines' module is required to manage daily routine schedules.")
  }
  await validatePics([input])
  const today = mytDate()
  if (!id && (!validDate(activationDate) || activationDate < today || activationDate > addDays(today, 730))) throw new Error("Invalid activation date.")
  await prisma.$transaction(async tx => {
    await lockPM(tx)
    if (id) {
      const schedule = await tx.reminderPMSchedule.findUniqueOrThrow({ where: { id } })
      if (isPMDailyRoutine(schedule) && !canAccessPMDaily(access)) {
        throw new Error("Permission denied: 'PMC Daily Routines' module is required to modify daily routine schedules.")
      }
      if (!access.isSuperAdmin && schedule.createdById !== access.userId && !canAssignPMPic(access)) {
        throw new Error("Only the creator, Superadmin, or authorized officers can modify schedules.")
      }
      const freqChanged = schedule.intervalUnit !== input.intervalUnit || schedule.intervalCount !== input.intervalCount
      if (freqChanged && !canEditPMFrequency(access)) {
        throw new Error("Permission denied: 'Manage PMC Frequency' module is required to change schedule frequency.")
      }
      const checklistChanged = JSON.stringify(schedule.checklist) !== JSON.stringify(input.checklist)
      if (checklistChanged && !canEditPMWork(access)) {
        throw new Error("Permission denied: 'Edit PMC Work Instructions' module is required to change work checklist items.")
      }
      await replaceFuture(tx, id, input, today)
    } else {
      await tx.reminderPMSchedule.create({ data: { ...input, activationDate, generationFrom: activationDate, createdById: access.userId } })
    }
  }, { timeout: 30000 })
  revalidatePath("/reminders")
}

export async function updatePMOccurrenceWork(
  occurrenceId: string,
  checklist: string[],
  propagateToFuture = false
) {
  const access = await requirePMMutationAccess()
  if (!canEditPMWork(access)) {
    throw new Error("Permission denied: 'Edit PMC Work Instructions' module is required to modify work instructions.")
  }

  const cleanedChecklist = checklist.map(t => t.trim()).filter(Boolean)
  if (!cleanedChecklist.length || cleanedChecklist.length > 30) {
    throw new Error("Enter 1–30 valid work instructions.")
  }

  const today = mytDate()
  await prisma.$transaction(async tx => {
    await lockPM(tx)
    const occ = await tx.reminderPMOccurrence.findUniqueOrThrow({
      where: { id: occurrenceId },
      include: { schedule: true },
    })
    if (isPMDailyRoutine({ intervalUnit: occ.schedule.intervalUnit, srs: occ.srs, equipment: occ.equipment }) && !canAccessPMDaily(access)) {
      throw new Error("Permission denied: 'PMC Daily Routines' module is required.")
    }

    await tx.reminderPMOccurrence.update({
      where: { id: occurrenceId },
      data: { checklist: cleanedChecklist },
    })

    if (propagateToFuture) {
      await tx.reminderPMSchedule.update({
        where: { id: occ.scheduleId },
        data: { checklist: cleanedChecklist },
      })
      await tx.reminderPMOccurrence.updateMany({
        where: {
          scheduleId: occ.scheduleId,
          dueDate: { gte: occ.dueDate > today ? occ.dueDate : today },
          completedAt: null,
          id: { not: occurrenceId },
        },
        data: { checklist: cleanedChecklist },
      })
    }
  }, { timeout: 30000 })

  revalidatePath("/reminders")
  return { success: true }
}

export async function archivePMSchedule(id: string) {
  const access = await requirePMMutationAccess()
  await prisma.$transaction(async tx => {
    await lockPM(tx)
    const schedule = await tx.reminderPMSchedule.findUniqueOrThrow({ where: { id } })
    if (isPMDailyRoutine(schedule) && !canAccessPMDaily(access)) {
      throw new Error("Permission denied: 'PMC Daily Routines' module is required.")
    }
    if (!access.isSuperAdmin && schedule.createdById !== access.userId && !canAssignPMPic(access)) {
      throw new Error("Permission denied to archive schedule.")
    }
    await materializePM(tx, mytDate(), [id])
    await tx.reminderPMOccurrence.deleteMany({ where: { scheduleId: id, dueDate: { gt: mytDate() }, completedAt: null } })
    await tx.reminderPMSchedule.update({ where: { id }, data: { archivedAt: new Date() } })
  }, { timeout: 30000 })
  revalidatePath("/reminders")
}

export async function unarchivePMSchedule(id: string) {
  const access = await requirePMMutationAccess()
  await prisma.$transaction(async tx => {
    await lockPM(tx)
    const schedule = await tx.reminderPMSchedule.findUniqueOrThrow({ where: { id } })
    if (isPMDailyRoutine(schedule) && !canAccessPMDaily(access)) {
      throw new Error("Permission denied: 'PMC Daily Routines' module is required.")
    }
    if (!access.isSuperAdmin && schedule.createdById !== access.userId && !canAssignPMPic(access)) {
      throw new Error("Permission denied to restore schedule.")
    }
    const today = mytDate()
    const generationFrom = schedule.activationDate > today ? schedule.activationDate : today
    await tx.reminderPMSchedule.update({
      where: { id },
      data: {
        archivedAt: null,
        generationFrom,
      },
    })
    await materializePM(tx, addDays(today, 365), [id])
  }, { timeout: 30000 })
  revalidatePath("/reminders")
  return { success: true }
}

export async function completePMOccurrence(
  id: string,
  result: string,
  notes: string,
  inspectedDate: string,
  performedSignature: string,
  completedChecklist: string[],
  pmrLine?: string | null
) {
  const access = await requirePMMutationAccess()
  const res = await executeCompletePMOccurrence(access, {
    id,
    result,
    notes,
    inspectedDate,
    performedSignature,
    completedChecklist,
    pmrLine,
  })
  return { success: res.success, alreadyCompletedBySelf: res.alreadyCompletedBySelf }
}

export async function verifyPMOccurrence(id: string, signature: string) {
  const access = await requirePMMutationAccess()
  const res = await executeVerifyPMOccurrence(access, id, signature)
  return { success: res.success, alreadyVerifiedBySelf: res.alreadyVerifiedBySelf }
}

export async function createConditionPMOccurrence(scheduleId: string, rawDueDate?: string) {
  const access = await requirePMMutationAccess()
  const today = mytDate()
  const dueDate = rawDueDate && validDate(rawDueDate) ? rawDueDate : today

  const schedule = await prisma.reminderPMSchedule.findUniqueOrThrow({
    where: { id: scheduleId },
    select: {
      id: true,
      equipment: true,
      srs: true,
      checklist: true,
      picIds: true,
      intervalUnit: true,
      archivedAt: true,
    },
  })

  if (schedule.archivedAt) {
    throw new Error("This schedule has been archived.")
  }
  if (schedule.intervalUnit !== "CONDITION") {
    throw new Error("Only condition or operating-hours schedules can log on-demand occurrences.")
  }

  const occurrence = await prisma.reminderPMOccurrence.upsert({
    where: { scheduleId_dueDate: { scheduleId: schedule.id, dueDate } },
    update: {},
    create: {
      scheduleId: schedule.id,
      dueDate,
      equipment: schedule.equipment,
      srs: schedule.srs,
      checklist: schedule.checklist,
      picIds: schedule.picIds,
    },
    select: { id: true, dueDate: true },
  })

  revalidatePath("/reminders")
  return { success: true, occurrenceId: occurrence.id, dueDate: occurrence.dueDate }
}

export type PMSummaryFilter = "ALL" | "COMPLETED" | "PENDING_VERIFICATION" | "VERIFIED" | "NOT_COMPLETED"
export type PMScope = "PM" | "DAILY"

export async function getPMSummaryData(
  from?: string,
  to?: string,
  statusFilter?: PMSummaryFilter | "PENDING",
  rawScope?: PMScope
) {
  const access = await accessPM()
  const canAccessDaily = canAccessPMDaily(access)
  const scope: PMScope = rawScope === "DAILY" && canAccessDaily ? "DAILY" : "PM"
  const today = mytDate()
  const currentYear = today.slice(0, 4)
  const queryFrom = from && validDate(from) ? from : `${currentYear}-01-01`
  const queryTo = to && validDate(to) ? to : `${currentYear}-12-31`

  // Base range: active schedules only (archived legacy records are migrated into excel2026:*)
  const baseRangeCondition: Prisma.ReminderPMOccurrenceWhereInput = {
    schedule: { archivedAt: null },
    OR: [
      { dueDate: { gte: queryFrom, lte: queryTo } },
      { inspectedDate: { gte: queryFrom, lte: queryTo } },
    ],
  }

  const whereCondition: Prisma.ReminderPMOccurrenceWhereInput = {
    ...baseRangeCondition,
  }

  // Handle legacy "PENDING" parameter as PENDING_VERIFICATION
  const activeFilter = statusFilter === "PENDING" ? "PENDING_VERIFICATION" : statusFilter

  if (activeFilter === "COMPLETED") {
    whereCondition.completedAt = { not: null }
  } else if (activeFilter === "PENDING_VERIFICATION") {
    whereCondition.completedAt = { not: null }
    whereCondition.verifiedAt = null
  } else if (activeFilter === "VERIFIED") {
    whereCondition.completedAt = { not: null }
    whereCondition.verifiedAt = { not: null }
  } else if (activeFilter === "NOT_COMPLETED") {
    whereCondition.completedAt = null
  }

  const rawOccurrences = await prisma.reminderPMOccurrence.findMany({
    where: whereCondition,
    include: {
      schedule: {
        select: {
          id: true,
          intervalUnit: true,
          intervalCount: true,
          activationDate: true,
        },
      },
    },
    orderBy: [
      { dueDate: "asc" },
      { inspectedDate: "desc" },
    ],
  })

  const matchesScope = (o: { equipment: string; srs: string | null; schedule: { intervalUnit: string } }) => {
    const daily = isPMDailyRoutine({
      intervalUnit: o.schedule.intervalUnit,
      srs: o.srs,
      equipment: o.equipment,
    })
    return scope === "DAILY" ? daily : !daily
  }

  const occurrences = rawOccurrences.filter(matchesScope)

  // Get user details for completedById, verifiedById, and picIds
  const userIds = new Set<string>()
  occurrences.forEach((o) => {
    if (o.completedById) userIds.add(o.completedById)
    if (o.verifiedById) userIds.add(o.verifiedById)
    o.picIds.forEach((id) => userIds.add(id))
  })

  const users = await prisma.user.findMany({
    where: { id: { in: Array.from(userIds) } },
    select: { id: true, name: true, email: true, role: true },
  })

  const userMap = new Map(users.map((u) => [u.id, u]))

  // Calculate KPIs across all tasks in date range for the active scope
  const allInRangeRaw = await prisma.reminderPMOccurrence.findMany({
    where: baseRangeCondition,
    select: {
      id: true,
      equipment: true,
      srs: true,
      result: true,
      completedAt: true,
      verifiedAt: true,
      schedule: { select: { intervalUnit: true } },
    },
  })
  const allInRange = allInRangeRaw.filter(matchesScope)

  const kpis = {
    totalScheduled: allInRange.length,
    totalCompleted: allInRange.filter((o) => o.completedAt !== null).length,
    totalVerified: allInRange.filter((o) => o.verifiedAt !== null).length,
    totalPending: allInRange.filter((o) => o.completedAt !== null && o.verifiedAt === null).length,
    totalNotCompleted: allInRange.filter((o) => o.completedAt === null).length,
    totalIssues: allInRange.filter((o) => o.result === "ISSUE").length,
  }

  return {
    today,
    userId: access.userId,
    userName: access.name || "User",
    isSuperAdmin: access.isSuperAdmin,
    canVerify: canVerifyPM(access),
    canAccessDaily,
    scope,
    occurrences: occurrences.map((o) => ({
      ...o,
      completedByName: o.completedById ? userMap.get(o.completedById)?.name || o.completedById : "-",
      verifiedByName: o.verifiedById ? userMap.get(o.verifiedById)?.name || o.verifiedById : "-",
      picNames: o.picIds.map((id) => userMap.get(id)?.name || id).filter(Boolean),
    })),
    kpis,
    queryFrom,
    queryTo,
  }
}


export async function assignPMOccurrence(id: string, picIds: string[]) {
  const access = await requirePMMutationAccess()
  if (!Array.isArray(picIds) || picIds.length > 30 || picIds.some(id => typeof id !== "string")) throw new Error("Select valid PICs.")
  await validatePics([{ picIds } as PMInput])
  await prisma.$transaction(async tx => {
    await lockPM(tx)
    const task = await tx.reminderPMOccurrence.findUniqueOrThrow({ where: { id }, include: { schedule: true } })
    if (isPMDailyRoutine({ intervalUnit: task.schedule.intervalUnit, srs: task.srs, equipment: task.equipment }) && !canAccessPMDaily(access)) {
      throw new Error("Permission denied: 'PMC Daily Routines' module is required.")
    }
    if (!access.isSuperAdmin && task.schedule.createdById !== access.userId) throw new Error("Permission denied to change PIC.")
    if (task.completedAt || task.dueDate < mytDate()) throw new Error("Historical PIC cannot be changed.")
    await tx.reminderPMOccurrence.update({ where: { id }, data: { picIds: [...new Set(picIds)] } })
  }, { timeout: 30000 })
  revalidatePath("/reminders")
}

export async function getPMImportHistory(id: string) {
  await accessPM(true)
  return prisma.reminderPMImport.findUniqueOrThrow({ where: { id }, select: { fileName: true, rows: true, review: true, confirmedAt: true } })
}

/**
 * SuperAdmin-only action to simulate and test real email and Google Calendar dispatch for a specific PM task.
 */
export async function simulatePMTaskReminderAction(occurrenceId: string) {
  const [{ sendEmailWithDetails }, { generatePMTaskCalendarInvite }, { buildPMSingleTaskEmailHtml }, { sendTelegramMessage, getTelegramConfig, buildPMTaskTelegramHtml }] = await Promise.all([
    import("@/lib/mailer"),
    import("@/lib/fuv-calendar"),
    import("@/lib/reminders/pm-dispatch"),
    import("@/lib/telegram"),
  ])
  const access = await accessPM(true) // Strictly SuperAdmin only
  const today = mytDate()

  const task = await prisma.reminderPMOccurrence.findUniqueOrThrow({
    where: { id: occurrenceId },
    include: { schedule: true },
  })

  // Find PIC users assigned to this task
  const picUsers = await prisma.user.findMany({
    where: { id: { in: task.picIds } },
    select: { id: true, name: true, email: true },
  })

  // Find the SuperAdmin user who initiated the simulation
  const adminUser = await prisma.user.findUnique({
    where: { id: access.userId },
    select: { id: true, name: true, email: true },
  })

  // Combine recipients: Admin + Assigned PICs
  const targetEmails = Array.from(
    new Set(
      [
        adminUser?.email,
        ...picUsers.map((u) => u.email),
      ].filter((e): e is string => Boolean(e && e.includes("@")))
    )
  )

  if (targetEmails.length === 0) {
    return {
      success: false,
      error: "Tiada alamat emel yang sah untuk dihantar. Sila pastikan akaun anda mempunyai emel berdaftar.",
    }
  }

  const picNames = picUsers.map((u) => u.name).join(", ") || "Tiada Ditugaskan (Ujian SuperAdmin)"
  const baseUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.AUTH_URL ||
    process.env.NEXTAUTH_URL ||
    "https://bubbleso2-aio.vercel.app"
  ).replace(/\/$/, "")

  const formUrl = `${baseUrl}/reminders?tab=pm&occurrence=${encodeURIComponent(task.id)}`

  const statusLabel =
    task.dueDate < today ? "Tertunggak (Overdue)" : task.dueDate === today ? "Hari Ini (Today)" : "Akan Datang (Upcoming)"

  // 1. Generate Google Calendar invite (.ics) & 1-Click URL
  const { icsContent, googleCalendarUrl } = generatePMTaskCalendarInvite({
    equipment: task.equipment,
    dueDateStr: task.dueDate,
    srs: task.srs,
    checklist: task.checklist,
    formUrl,
    attendees: targetEmails,
  })

  // 2. Generate HTML email
  const { subject, html } = buildPMSingleTaskEmailHtml({
    equipment: task.equipment,
    srs: task.srs,
    dueDate: task.dueDate,
    statusLabel,
    checklist: task.checklist,
    picNames,
    formUrl,
    googleCalendarUrl,
  })

  // 3. Send via dynamic mailer (Resend or Gmail SMTP)
  const emailRes = await sendEmailWithDetails({
    to: targetEmails,
    subject: `🧪 [SIMULASI SUPERADMIN] ${subject}`,
    html,
    icsContent: icsContent || undefined,
  })

  // 4. Send Telegram Bot notification to plant operations group
  let telegramSent = false
  let telegramError: string | undefined

  try {
    const tgConfig = await getTelegramConfig()
    if (tgConfig.enabled && tgConfig.token && tgConfig.chatId) {
      const tgMessage = buildPMTaskTelegramHtml({
        equipment: task.equipment,
        srs: task.srs,
        dueDate: task.dueDate,
        statusLabel,
        checklist: task.checklist,
        picNames,
        isSimulation: true,
      })

      const tgButtons = [
        [{ text: "📝 Buka & Rekod Tugasan PM", url: formUrl }],
      ]
      if (googleCalendarUrl) {
        tgButtons.push([{ text: "📅 Tambah ke Google Calendar", url: googleCalendarUrl }])
      }

      const tgRes = await sendTelegramMessage({
        message: tgMessage,
        buttons: tgButtons,
        parseMode: "HTML",
      })

      telegramSent = tgRes.success
      if (!tgRes.success) {
        telegramError = tgRes.error
      }
    } else {
      telegramError = "Telegram tidak diaktifkan atau token/chat ID belum dikonfigurasi dalam Settings."
    }
  } catch (tgErr: unknown) {
    console.error("Telegram simulation dispatch error:", tgErr)
    telegramError = tgErr instanceof Error ? tgErr.message : String(tgErr)
  }

  if (!emailRes.success) {
    return {
      success: false,
      error: emailRes.error || "Gagal menghantar emel simulasi PM task.",
      telegramSent,
      telegramError,
    }
  }

  return {
    success: true,
    recipients: targetEmails,
    equipment: task.equipment,
    dueDate: task.dueDate,
    telegramSent,
    telegramError,
  }
}
