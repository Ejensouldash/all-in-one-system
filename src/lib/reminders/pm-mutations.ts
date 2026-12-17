import { prisma } from "@/lib/prisma"
import { canAccessPMDaily, getAccessInfo, getSession, hasAnyModule, type AccessInfo } from "@/lib/access"
import { canCompletePM, mytDate, validateCompletion } from "./pm-core"
import { isPMDailyRoutine, isPMRLine, pmirFieldsForTask, pmrFieldsForTask } from "./pm-pmr-map"
import { syncPmirForOccurrence, syncPmrForOccurrence } from "./pm-pmr-sync"

export { canAccessPMDaily }

export type PMMutationErrorCode =
  | "UNAUTHENTICATED"
  | "VIEW_ONLY"
  | "FORBIDDEN"
  | "VALIDATION_ERROR"
  | "NOT_FOUND"
  | "ALREADY_COMPLETED"
  | "NOT_COMPLETED"
  | "ALREADY_VERIFIED"
  | "INTERNAL_ERROR"

export class PMMutationError extends Error {
  readonly status: number
  readonly code: PMMutationErrorCode

  constructor(status: number, code: PMMutationErrorCode, message: string) {
    super(message)
    this.name = "PMMutationError"
    this.status = status
    this.code = code
  }
}

export function canAssignPMPic(access: {
  isSuperAdmin: boolean
  role?: string
  unitName?: string | null
  modules: string[]
}) {
  return (
    access.isSuperAdmin ||
    access.modules.includes("REMINDERS_ASSIGN_PIC") ||
    ["SUPERADMIN", "ADMIN", "SUPERVISOR", "MANAGER", "LEADER"].includes(
      access.role?.toUpperCase() || ""
    ) ||
    access.unitName === "Information Technology"
  )
}

export function canEditPMWork(access: {
  isSuperAdmin: boolean
  role?: string
  unitName?: string | null
  modules: string[]
}) {
  return (
    access.isSuperAdmin ||
    access.modules.includes("REMINDERS_EDIT_WORK") ||
    ["SUPERADMIN", "ADMIN"].includes(access.role?.toUpperCase() || "") ||
    access.unitName === "Information Technology"
  )
}

export function canEditPMFrequency(access: {
  isSuperAdmin: boolean
  role?: string
  unitName?: string | null
  modules: string[]
}) {
  return (
    access.isSuperAdmin ||
    access.modules.includes("REMINDERS_EDIT_FREQUENCY") ||
    ["SUPERADMIN", "ADMIN"].includes(access.role?.toUpperCase() || "") ||
    access.unitName === "Information Technology"
  )
}

export function canVerifyPM(access: {
  isSuperAdmin: boolean
  role: string
  unitName: string | null
}) {
  return (
    access.isSuperAdmin ||
    ["SUPERADMIN", "ADMIN", "SUPERVISOR", "MANAGER", "LEADER"].includes(
      access.role?.toUpperCase() || ""
    ) ||
    access.unitName === "Information Technology" ||
    access.unitName === "Maintenance"
  )
}

export async function requirePMReadAccess(admin = false): Promise<AccessInfo> {
  const access = await getAccessInfo()
  if (!access) {
    throw new PMMutationError(
      401,
      "UNAUTHENTICATED",
      "Your session has expired. Please sign in again."
    )
  }
  if (!hasAnyModule(access, ["REMINDERS"]) || (admin && !access.isSuperAdmin)) {
    throw new PMMutationError(
      403,
      "FORBIDDEN",
      "Access denied: PMC module required."
    )
  }
  return access
}

/**
 * Auth + module + View-Only enforcement for all PMC write paths (both REST API
 * routes, which bypass src/proxy.ts, and Server Actions).
 */
export async function requirePMMutationAccess(options?: {
  admin?: boolean
}): Promise<AccessInfo> {
  const [session, access] = await Promise.all([getSession(), getAccessInfo()])
  if (!session?.user?.id || !access) {
    throw new PMMutationError(
      401,
      "UNAUTHENTICATED",
      "Your session has expired. Please sign in again."
    )
  }
  if (session.user.email === "viewonly@bubbleso2.com") {
    throw new PMMutationError(
      403,
      "VIEW_ONLY",
      "View Only account cannot modify data."
    )
  }
  if (
    !hasAnyModule(access, ["REMINDERS"]) ||
    (options?.admin && !access.isSuperAdmin)
  ) {
    throw new PMMutationError(
      403,
      "FORBIDDEN",
      "Access denied: PMC module required."
    )
  }
  return access
}

const IDEMPOTENT_WINDOW_MS = 10 * 60 * 1000

export interface CompletePMOccurrenceInput {
  id: string
  result: string
  notes: string
  inspectedDate: string
  performedSignature: string
  completedChecklist: string[]
  /** 800ML / 425ML — required when the task ticks a SGMP/03/PMR machine column. */
  pmrLine?: string | null
}

export async function executeCompletePMOccurrence(
  access: AccessInfo,
  input: CompletePMOccurrenceInput
) {
  const id = typeof input.id === "string" ? input.id.trim() : ""
  const result = typeof input.result === "string" ? input.result : ""
  const notes = typeof input.notes === "string" ? input.notes : ""
  const inspectedDate =
    typeof input.inspectedDate === "string" ? input.inspectedDate : ""
  const performedSignature =
    typeof input.performedSignature === "string" ? input.performedSignature : ""
  const completedChecklist = Array.isArray(input.completedChecklist)
    ? input.completedChecklist.filter((c): c is string => typeof c === "string")
    : []
  const pmrLine = isPMRLine(input.pmrLine) ? input.pmrLine : null

  if (!id) {
    throw new PMMutationError(400, "VALIDATION_ERROR", "Invalid occurrence ID.")
  }
  if (!performedSignature.trim()) {
    throw new PMMutationError(
      400,
      "VALIDATION_ERROR",
      "Inspector signature (Checked By) is required."
    )
  }

  const task = await prisma.reminderPMOccurrence.findUnique({
    where: { id },
    select: {
      id: true,
      picIds: true,
      checklist: true,
      completedAt: true,
      completedById: true,
      result: true,
      notes: true,
      inspectedDate: true,
      completedChecklist: true,
      equipment: true,
      srs: true,
      schedule: { select: { activationDate: true, intervalUnit: true } },
    },
  })

  if (!task) {
    throw new PMMutationError(
      404,
      "NOT_FOUND",
      "This inspection task could not be found (it may have been rescheduled)."
    )
  }

  if (
    isPMDailyRoutine({
      intervalUnit: task.schedule.intervalUnit,
      srs: task.srs,
      equipment: task.equipment,
    }) &&
    !canAccessPMDaily(access)
  ) {
    throw new PMMutationError(
      403,
      "FORBIDDEN",
      "Access denied: 'PMC Daily Routines' module is required to record daily routine inspections."
    )
  }

  if (!canCompletePM(access, task.picIds, canAssignPMPic(access))) {
    throw new PMMutationError(
      403,
      "FORBIDDEN",
      "Only assigned PICs, Superadmin, or authorized personnel can record this inspection."
    )
  }

  if (task.completedAt) {
    const isRecentSameUser =
      task.completedById === access.userId &&
      Date.now() - task.completedAt.getTime() <= IDEMPOTENT_WINDOW_MS &&
      task.result === result &&
      task.inspectedDate === inspectedDate

    if (isRecentSameUser) {
      return {
        success: true as const,
        alreadyCompletedBySelf: true,
        occurrence: {
          id: task.id,
          result: task.result,
          notes: task.notes,
          inspectedDate: task.inspectedDate,
          completedChecklist: task.completedChecklist,
          completedById: task.completedById,
          completedAt: task.completedAt.toISOString(),
        },
      }
    }

    throw new PMMutationError(
      409,
      "ALREADY_COMPLETED",
      "This inspection has already been completed."
    )
  }

  try {
    validateCompletion(
      result,
      notes,
      inspectedDate,
      mytDate(),
      task.schedule.activationDate,
      task.checklist,
      completedChecklist,
      performedSignature
    )
  } catch (err) {
    throw new PMMutationError(
      400,
      "VALIDATION_ERROR",
      err instanceof Error ? err.message : "Invalid inspection form values."
    )
  }

  const ticksPmr = pmrFieldsForTask({ equipment: task.equipment, srs: task.srs, intervalUnit: task.schedule.intervalUnit }).length > 0
  const ticksPmir = pmirFieldsForTask({ equipment: task.equipment, srs: task.srs, intervalUnit: task.schedule.intervalUnit }).length > 0
  if (ticksPmr && !pmrLine) {
    throw new PMMutationError(
      400,
      "VALIDATION_ERROR",
      "Sila pilih Line (800ML / 425ML) untuk rekod SGMP/03/PMR."
    )
  }

  const completedAt = new Date()
  const normalizedNotes = notes.trim() || null

  // Atomic conditional single-row update — avoids acquiring the global PM advisory
  // lock so concurrent page loads/materialization can never block inspection saves.
  const updated = await prisma.reminderPMOccurrence.updateMany({
    where: {
      id,
      completedAt: null,
    },
    data: {
      result,
      notes: normalizedNotes,
      inspectedDate,
      performedSignature,
      completedChecklist,
      pmrLine: ticksPmr ? pmrLine : null,
      completedById: access.userId,
      completedAt,
    },
  })

  if (updated.count === 0) {
    const latest = await prisma.reminderPMOccurrence.findUnique({
      where: { id },
      select: {
        id: true,
        completedAt: true,
        completedById: true,
        result: true,
        notes: true,
        inspectedDate: true,
        completedChecklist: true,
      },
    })
    if (!latest) {
      throw new PMMutationError(
        404,
        "NOT_FOUND",
        "This inspection task was modified or rescheduled before saving. Please reload."
      )
    }
    if (
      latest.completedAt &&
      latest.completedById === access.userId &&
      Date.now() - latest.completedAt.getTime() <= IDEMPOTENT_WINDOW_MS
    ) {
      return {
        success: true as const,
        alreadyCompletedBySelf: true,
        occurrence: {
          id: latest.id,
          result: latest.result,
          notes: latest.notes,
          inspectedDate: latest.inspectedDate,
          completedChecklist: latest.completedChecklist,
          completedById: latest.completedById,
          completedAt: latest.completedAt.toISOString(),
        },
      }
    }
    throw new PMMutationError(
      409,
      "ALREADY_COMPLETED",
      "This inspection has already been completed by another user."
    )
  }

  if (ticksPmr) {
    // The inspection itself is saved; a PMR hiccup must not turn it into an error for the PIC.
    try {
      await syncPmrForOccurrence(id)
    } catch (err) {
      console.error("PMR auto-tick failed for PM occurrence", id, err)
    }
  }

  if (ticksPmir) {
    try {
      await syncPmirForOccurrence(id)
    } catch (err) {
      console.error("PMIR auto-tick failed for PM occurrence", id, err)
    }
  }

  return {
    success: true as const,
    alreadyCompletedBySelf: false,
    occurrence: {
      id,
      result,
      notes: normalizedNotes,
      inspectedDate,
      completedChecklist,
      completedById: access.userId,
      completedAt: completedAt.toISOString(),
    },
  }
}

export async function executeVerifyPMOccurrence(
  access: AccessInfo,
  rawId: string,
  rawSignature: string
) {
  const id = typeof rawId === "string" ? rawId.trim() : ""
  const signature = typeof rawSignature === "string" ? rawSignature : ""

  if (!id) {
    throw new PMMutationError(400, "VALIDATION_ERROR", "Invalid occurrence ID.")
  }
  if (!canVerifyPM(access)) {
    throw new PMMutationError(
      403,
      "FORBIDDEN",
      "Only Supervisor/Manager/Superadmin are authorized to verify."
    )
  }
  if (!signature.trim()) {
    throw new PMMutationError(
      400,
      "VALIDATION_ERROR",
      "Supervisor signature (Verified By) is required."
    )
  }

  const task = await prisma.reminderPMOccurrence.findUnique({
    where: { id },
    select: {
      id: true,
      equipment: true,
      srs: true,
      completedAt: true,
      verifiedAt: true,
      verifiedById: true,
      schedule: { select: { intervalUnit: true } },
    },
  })

  if (!task) {
    throw new PMMutationError(404, "NOT_FOUND", "Inspection record not found.")
  }
  if (
    isPMDailyRoutine({
      intervalUnit: task.schedule.intervalUnit,
      srs: task.srs,
      equipment: task.equipment,
    }) &&
    !canAccessPMDaily(access)
  ) {
    throw new PMMutationError(
      403,
      "FORBIDDEN",
      "Access denied: 'PMC Daily Routines' module is required to verify daily routine records."
    )
  }
  if (!task.completedAt) {
    throw new PMMutationError(
      409,
      "NOT_COMPLETED",
      "This task has not yet been completed by an inspector."
    )
  }
  if (task.verifiedAt) {
    if (
      task.verifiedById === access.userId &&
      Date.now() - task.verifiedAt.getTime() <= IDEMPOTENT_WINDOW_MS
    ) {
      return {
        success: true as const,
        alreadyVerifiedBySelf: true,
        verifiedAt: task.verifiedAt.toISOString(),
        verifiedById: task.verifiedById,
      }
    }
    throw new PMMutationError(
      409,
      "ALREADY_VERIFIED",
      "This task has already been verified."
    )
  }

  const verifiedAt = new Date()
  const updated = await prisma.reminderPMOccurrence.updateMany({
    where: {
      id,
      completedAt: { not: null },
      verifiedAt: null,
    },
    data: {
      verifiedById: access.userId,
      verifiedSignature: signature,
      verifiedAt,
    },
  })

  if (updated.count === 0) {
    const latest = await prisma.reminderPMOccurrence.findUnique({
      where: { id },
      select: { verifiedAt: true, verifiedById: true },
    })
    if (
      latest?.verifiedAt &&
      latest.verifiedById === access.userId &&
      Date.now() - latest.verifiedAt.getTime() <= IDEMPOTENT_WINDOW_MS
    ) {
      return {
        success: true as const,
        alreadyVerifiedBySelf: true,
        verifiedAt: latest.verifiedAt.toISOString(),
        verifiedById: latest.verifiedById,
      }
    }
    throw new PMMutationError(
      409,
      "ALREADY_VERIFIED",
      "This task has already been verified."
    )
  }

  return {
    success: true as const,
    alreadyVerifiedBySelf: false,
    verifiedAt: verifiedAt.toISOString(),
    verifiedById: access.userId,
  }
}
