"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import {
  requireGmpFormActionAccess,
  requireGmpReadAccess,
  validateGmpStaffSubmission,
} from "@/lib/access"
import type { MerEquipmentKey, MerEquipmentStatus, MerLine, MerShift } from "./constants"

function toUtcDayDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number)
  if (!y || !m || !d) {
    const parsed = new Date(dateStr)
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0))
  }
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0))
}

export async function getMonitoringEquipmentDayStatus(dateStr: string) {
  try {
    const guard = await requireGmpReadAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error, data: [] }
    }

    const dayStart = toUtcDayDate(dateStr)
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1)

    const records = await prisma.maintenanceMonitoringEquipment.findMany({
      where: {
        date: {
          gte: dayStart,
          lte: dayEnd,
        },
      },
      orderBy: [{ line: "asc" }, { shift: "asc" }],
    })

    return { success: true, data: records }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load equipment monitoring records."
    console.error("Error fetching MER day status:", error)
    return { success: false, error: message, data: [] }
  }
}

export type SaveMonitoringEquipmentInput = {
  date: string
  line: MerLine
  shift: MerShift
  inspectionTime: string
  statuses: Record<MerEquipmentKey, MerEquipmentStatus>
  remarks?: string
  checkedBy: string
  performedSignature: string
}

export async function saveMonitoringEquipmentRecord(input: SaveMonitoringEquipmentInput) {
  try {
    const guard = await requireGmpFormActionAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    if (!input.date) return { success: false, error: "Inspection date is required." }
    if (!input.inspectionTime.trim()) return { success: false, error: "Inspection time is required." }

    const normalizedDate = toUtcDayDate(input.date)
    const existing = await prisma.maintenanceMonitoringEquipment.findUnique({
      where: {
        date_line_shift: {
          date: normalizedDate,
          line: input.line,
          shift: input.shift,
        },
      },
      select: { checkedBy: true, performedSignature: true },
    })

    const staffCheck = await validateGmpStaffSubmission({
      staffName: input.checkedBy,
      fieldLabel: "Checked By",
      signatureValue: input.performedSignature,
      existingStaffName: existing?.checkedBy,
      existingSignature: existing?.performedSignature,
    })
    if (!staffCheck.valid) {
      return { success: false, error: staffCheck.error }
    }

    const payload = {
      inspectionTime: input.inspectionTime.trim(),
      autoScrambler: input.statuses.autoScrambler,
      threeInOne: input.statuses.threeInOne,
      blower: input.statuses.blower,
      labeling: input.statuses.labeling,
      printer: input.statuses.printer,
      weighing: input.statuses.weighing,
      sealer: input.statuses.sealer,
      roboticArm: input.statuses.roboticArm,
      wrapping: input.statuses.wrapping,
      airCompressor: input.statuses.airCompressor,
      rawWaterTankPump: input.statuses.rawWaterTankPump,
      rawTank: input.statuses.rawTank,
      filteredTank: input.statuses.filteredTank,
      remarks: input.remarks?.trim() || null,
      checkedBy: staffCheck.trimmedStaffName,
      performedSignature: input.performedSignature,
    }

    const record = await prisma.maintenanceMonitoringEquipment.upsert({
      where: {
        date_line_shift: {
          date: normalizedDate,
          line: input.line,
          shift: input.shift,
        },
      },
      create: {
        date: normalizedDate,
        line: input.line,
        shift: input.shift,
        ...payload,
      },
      update: payload,
    })

    revalidatePath("/forms/maintenance/mer")
    revalidatePath("/forms/maintenance/reports/mer")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")

    return { success: true, data: record }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to save Monitoring of Equipment Record."
    console.error("Error saving MaintenanceMonitoringEquipment:", error)
    return { success: false, error: message }
  }
}

export async function getMonitoringEquipmentReport(
  month: number,
  year: number,
  line: string,
  shiftFilter: "ALL" | "AM" | "PM" = "ALL"
) {
  try {
    const guard = await requireGmpReadAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error, data: [] }
    }

    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))

    const where: {
      date: { gte: Date; lte: Date }
      line?: string
      shift?: string
    } = {
      date: {
        gte: startDate,
        lte: endDate,
      },
    }

    if (line && line !== "ALL") {
      where.line = line
    }
    if (shiftFilter !== "ALL") {
      where.shift = shiftFilter
    }

    const records = await prisma.maintenanceMonitoringEquipment.findMany({
      where,
      orderBy: [{ date: "asc" }, { shift: "asc" }],
    })

    return { success: true, data: records }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load equipment monitoring report."
    console.error("Error fetching MaintenanceMonitoringEquipment report:", error)
    return { success: false, error: message, data: [] }
  }
}
