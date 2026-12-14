"use server"

import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import type { BatchEvaluation } from "./types"

function parseMytDateInput(dateStr?: string | null): Date {
  if (!dateStr || !dateStr.trim()) return new Date()
  const match = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (match) {
    const [, y, m, d] = match
    // 04:00 UTC = 12:00 PM MYT (UTC+8), preventing day shifts across timezones
    return new Date(Date.UTC(Number(y), Number(m) - 1, Number(d), 4, 0, 0, 0))
  }
  const parsed = new Date(dateStr)
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed
}

export async function createSEF(data: {
  date: Date
  batches: BatchEvaluation[]
  remarks?: string
  checkedBy: string
  performedSignature?: string
}) {
  try {
    const record = await (prisma as any).maintenanceSEF.create({
      data: {
        date: data.date,
        batches: data.batches,
        remarks: data.remarks || null,
        checkedBy: data.checkedBy,
        performedSignature: data.performedSignature || null,
      },
    })

    revalidatePath("/forms/maintenance/sef")
    revalidatePath("/forms/maintenance/reports/sef")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, data: record }
  } catch (error: any) {
    console.error("Error creating MaintenanceSEF:", error)
    return { success: false, error: error.message || "Failed to create record." }
  }
}

export async function getSEFRecords(month: number, year: number) {
  try {
    const startDate = new Date(year, month - 1, 1)
    const endDate = new Date(year, month, 0, 23, 59, 59, 999)

    const records = await (prisma as any).maintenanceSEF.findMany({
      where: {
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: { date: "asc" },
    })

    return { success: true, data: records }
  } catch (error: any) {
    console.error("Error fetching MaintenanceSEF records:", error)
    return { success: false, error: error.message || "Failed to fetch records." }
  }
}

export async function verifySEFRecord(
  id: string,
  verifiedBy: string,
  verifiedSignature: string,
  verifiedAtDate?: string
) {
  try {
    const session = await auth()
    if (!session) {
      return { success: false, error: "Unauthorized. Please log in." }
    }

    const record = await prisma.maintenanceSEF.update({
      where: { id },
      data: {
        verifiedBy,
        verifiedSignature,
        verifiedAt: parseMytDateInput(verifiedAtDate),
      },
    })

    revalidatePath("/forms/maintenance/reports/sef")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error verifying MaintenanceSEF record:", error)
    const message = error instanceof Error ? error.message : "Failed to verify record."
    return { success: false, error: message }
  }
}

export async function updateSEFVerifiedAt(id: string, verifiedAtDate: string) {
  try {
    const session = await auth()
    if (!session) {
      return { success: false, error: "Unauthorized. Please log in." }
    }

    if (!verifiedAtDate || !verifiedAtDate.trim()) {
      return { success: false, error: "Approval date is required." }
    }

    const record = await prisma.maintenanceSEF.update({
      where: { id },
      data: {
        verifiedAt: parseMytDateInput(verifiedAtDate),
      },
    })

    revalidatePath("/forms/maintenance/reports/sef")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error updating MaintenanceSEF verifiedAt:", error)
    const message = error instanceof Error ? error.message : "Failed to update approval date."
    return { success: false, error: message }
  }
}
