"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import type { IEMLRowInput } from "./constants"

function toUtcDayDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number)
  if (!y || !m || !d) {
    const parsed = new Date(dateStr)
    return new Date(Date.UTC(parsed.getUTCFullYear(), parsed.getUTCMonth(), parsed.getUTCDate(), 0, 0, 0, 0))
  }
  return new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0))
}

export interface SaveIEMLBatchInput {
  date: string
  preparedBy: string
  performedSignature: string
  rows: IEMLRowInput[]
}

export async function createInstrumentMasterListRecords(input: SaveIEMLBatchInput) {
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
      (r) => r.instrumentEquipmentName && r.instrumentEquipmentName.trim().length > 0
    )

    if (validRows.length === 0) {
      return { success: false, error: "Please enter at least one Instrument/Equipment Name." }
    }

    const normalizedDate = toUtcDayDate(input.date)
    const preparedBy = input.preparedBy.trim()

    // Determine next sequential Sr No if user left it blank
    const existingCount = await prisma.productionInstrumentMasterList.count()

    const created = await prisma.$transaction(
      validRows.map((row, idx) =>
        prisma.productionInstrumentMasterList.create({
          data: {
            date: normalizedDate,
            srNo:
              row.srNo !== undefined && row.srNo !== null && Number.isFinite(Number(row.srNo)) && Number(row.srNo) > 0
                ? Math.floor(Number(row.srNo))
                : existingCount + idx + 1,
            instrumentEquipmentName: row.instrumentEquipmentName.trim(),
            model: row.model?.trim() || null,
            location: row.location?.trim() || null,
            qualificationStatus: row.qualificationStatus?.trim() || null,
            operationCalibrationSop: row.operationCalibrationSop?.trim() || null,
            historyCard: row.historyCard?.trim() || null,
            updateExternalCalibrationSchedule: row.updateExternalCalibrationSchedule?.trim() || null,
            preparedBy,
            performedSignature: input.performedSignature,
          },
        })
      )
    )

    revalidatePath("/forms/maintenance/ieml")
    revalidatePath("/forms/maintenance/excs")
    revalidatePath("/forms/maintenance/reports/ieml")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")

    return { success: true, count: created.length, data: created }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to save Instrument Master List records."
    console.error("Error saving ProductionInstrumentMasterList:", error)
    return { success: false, error: message }
  }
}

export async function getInstrumentMasterListRecords(year?: string) {
  try {
    const where: { date?: { gte: Date; lte: Date } } = {}
    if (year && year !== "ALL") {
      const y = Number(year)
      if (!Number.isNaN(y)) {
        where.date = {
          gte: new Date(Date.UTC(y, 0, 1, 0, 0, 0, 0)),
          lte: new Date(Date.UTC(y, 11, 31, 23, 59, 59, 999)),
        }
      }
    }

    const records = await prisma.productionInstrumentMasterList.findMany({
      where,
      orderBy: [{ srNo: "asc" }, { createdAt: "asc" }],
    })

    return { success: true, data: records }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load Instrument Master List."
    console.error("Error fetching ProductionInstrumentMasterList:", error)
    return { success: false, error: message, data: [] }
  }
}
