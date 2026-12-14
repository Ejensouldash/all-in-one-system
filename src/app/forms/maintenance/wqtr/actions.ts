"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import {
  requireGmpFormActionAccess,
  requireGmpReadAccess,
  validateGmpStaffSubmission,
} from "@/lib/access"
import { hasWQTRTDS } from "./constants"

// pH and TDS (from 26/10/2026 onwards) are read twice per sample: before and after filtration.
export type WQTRRow = {
  time: string
  phUnfiltered: string
  phFiltered: string
  tdsUnfiltered?: string
  tdsFiltered?: string
  turbidity: string
  colour: string
}

export async function createWQTR(data: {
  date: Date
  rows: WQTRRow[]
  checkedBy: string
  performedSignature?: string
}) {
  try {
    const guard = await requireGmpFormActionAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const staffCheck = await validateGmpStaffSubmission({
      staffName: data.checkedBy,
      fieldLabel: "Checked By",
      signatureValue: data.performedSignature,
    })
    if (!staffCheck.valid) {
      return { success: false, error: staffCheck.error }
    }

    const includeTDS = hasWQTRTDS(data.date)
    const sanitizedRows: WQTRRow[] = data.rows.map((row) =>
      includeTDS
        ? row
        : {
            time: row.time,
            phUnfiltered: row.phUnfiltered,
            phFiltered: row.phFiltered,
            turbidity: row.turbidity,
            colour: row.colour,
          }
    )

    const record = await prisma.maintenanceWQTR.create({
      data: {
        date: data.date,
        rows: sanitizedRows,
        checkedBy: staffCheck.trimmedStaffName,
        performedSignature: data.performedSignature,
      }
    })

    revalidatePath("/forms/maintenance/wqtr")
    revalidatePath("/forms/maintenance/reports/wqtr")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error creating MaintenanceWQTR:", error)
    return { success: false, error: error instanceof Error ? error.message : "Failed to create record." }
  }
}

export async function getWQTRRecords(month: number, year: number) {
  try {
    const guard = await requireGmpReadAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))

    const records = await prisma.maintenanceWQTR.findMany({
      where: {
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: { date: "asc" }
    })
    return { success: true, data: records }
  } catch (error: unknown) {
    console.error("Error fetching MaintenanceWQTR:", error)
    return { success: false, error: error instanceof Error ? error.message : "Failed to fetch records." }
  }
}
