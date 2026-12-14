"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import type { ExCSRowInput } from "./constants"

function toUtcDayDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number)
  if (!y || !m || !d) {
    const parsed = new Date(dateStr)
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0))
  }
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0))
}

export interface SaveExCSBatchInput {
  date: string
  preparedBy: string
  performedSignature: string
  rows: ExCSRowInput[]
}

export async function createExternalCalibrationRecords(input: SaveExCSBatchInput) {
  try {
    if (!input.date) {
      return { success: false, error: "Record date is required." }
    }
    if (!input.preparedBy.trim()) {
      return { success: false, error: "Prepared By name is required." }
    }
    if (!input.performedSignature) {
      return { success: false, error: "Digital signature (Prepared by) is required." }
    }

    const validRows = (input.rows || []).filter(
      (r) =>
        r.instrumentEquipment &&
        r.instrumentEquipment.trim().length > 0 &&
        r.thirdParty &&
        r.thirdParty.trim().length > 0 &&
        r.frequency &&
        r.frequency.trim().length > 0
    )

    if (validRows.length === 0) {
      return {
        success: false,
        error: "Please fill in Instrument/Equipment, Third party, and Frequency for at least one row.",
      }
    }

    const normalizedDate = toUtcDayDate(input.date)
    const preparedBy = input.preparedBy.trim()

    const existingCount = await prisma.productionExternalCalibrationSchedule.count()

    const created = await prisma.$transaction(
      validRows.map((row, idx) =>
        prisma.productionExternalCalibrationSchedule.create({
          data: {
            date: normalizedDate,
            srNo:
              row.srNo !== undefined && row.srNo !== null && Number.isFinite(Number(row.srNo)) && Number(row.srNo) > 0
                ? Math.floor(Number(row.srNo))
                : existingCount + idx + 1,
            instrumentEquipment: row.instrumentEquipment.trim(),
            thirdParty: row.thirdParty.trim(),
            frequency: row.frequency.trim(),
            tolerance: row.tolerance?.trim() || null,
            calibrationDueSign: row.calibrationDueSign?.trim() || null,
            calibrationDueDate: row.calibrationDueDate?.trim()
              ? toUtcDayDate(row.calibrationDueDate.trim())
              : null,
            preparedBy,
            performedSignature: input.performedSignature,
          },
        })
      )
    )

    revalidatePath("/forms/maintenance/excs")
    revalidatePath("/forms/maintenance/reports/excs")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")

    return { success: true, count: created.length, data: created }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to save External Calibration Schedule records."
    console.error("Error saving ProductionExternalCalibrationSchedule:", error)
    return { success: false, error: message }
  }
}

export async function getExternalCalibrationRecords(year?: string) {
  try {
    const where: {
      OR?: Array<
        | { calibrationDueDate: { gte: Date; lte: Date } }
        | { AND: [{ calibrationDueDate: null }, { date: { gte: Date; lte: Date } }] }
      >
    } = {}

    if (year && year !== "ALL") {
      const y = Number(year)
      if (!Number.isNaN(y)) {
        const range = {
          gte: new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0)),
          lte: new Date(Date.UTC(y, 11, 31, 23, 59, 59, 999)),
        }
        where.OR = [
          { calibrationDueDate: range },
          { AND: [{ calibrationDueDate: null }, { date: range }] },
        ]
      }
    }

    const records = await prisma.productionExternalCalibrationSchedule.findMany({
      where,
      orderBy: [{ srNo: "asc" }, { createdAt: "asc" }],
    })

    return { success: true, data: records }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load External Calibration Schedule."
    console.error("Error fetching ProductionExternalCalibrationSchedule:", error)
    return { success: false, error: message, data: [] }
  }
}
