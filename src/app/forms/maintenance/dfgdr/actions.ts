"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { logUserAction } from "@/app/actions/audit"
import { getResolvedDfgdrDays } from "@/lib/gmp/finishedGoodsDistribution"
import {
  DEFAULT_DESTINATION,
  DEFAULT_DFGDR_PREPARED_BY,
  DEFAULT_DFGDR_VERIFIED_BY,
  normalizeFinishedGoodsSku,
  type FinishedGoodsSkuKey,
} from "@/lib/gmp/finishedGoodsDistributionTypes"

const GMP_WRITE_MODULES = [
  "GMP_FORMS",
  "MAINTENANCE_FORMS",
  "GMP_SUMMARY",
  "MAINTENANCE_SUMMARY",
  "GMP_REPORTS",
  "MAINTENANCE_REPORTS",
] as const

async function requireGmpAccess() {
  const access = await getAccessInfo()
  if (!access) {
    throw new Error("Sila log masuk untuk meneruskan.")
  }
  if (!access.isSuperAdmin && !hasAnyModule(access, [...GMP_WRITE_MODULES])) {
    throw new Error("Tiada kebenaran untuk mengemaskini rekod GMP ini.")
  }
  return access
}

export interface SaveDfgdrRowInput {
  overrideId?: string | null
  sourceKey?: string | null
  isManual: boolean
  isHidden: boolean
  sortOrder: number
  sku: FinishedGoodsSkuKey
  qtyBox: number
  remarks: string
  batchNumber: string
  destination: string
  internalVehicleNo: string
  externalVehicleNo: string
}

export interface SaveDfgdrDayInput {
  distributionDate: string // YYYY-MM-DD
  preparedBy: string
  preparedSignature?: string | null
  remarks?: string
  rows: SaveDfgdrRowInput[]
}

export async function getDfgdrDaysAction(options?: {
  month?: number
  year?: number
  date?: string
}) {
  try {
    await requireGmpAccess()
    const days = await getResolvedDfgdrDays(options)
    return { success: true, data: days }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal memuatkan rekod DFGDR."
    return { success: false, error: message }
  }
}

export async function saveDfgdrDayEdits(input: SaveDfgdrDayInput) {
  try {
    await requireGmpAccess()

    const dateStr = String(input.distributionDate || "").trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return { success: false, error: "Tarikh distribusi tidak sah." }
    }
    const parsedDate = new Date(`${dateStr}T00:00:00.000Z`)
    const preparedBy = String(input.preparedBy || "").trim() || DEFAULT_DFGDR_PREPARED_BY

    const saved = await prisma.$transaction(async (tx) => {
      const record = await tx.gmpDfgdrRecord.upsert({
        where: { distributionDate: parsedDate },
        update: {
          preparedBy,
          ...(input.preparedSignature !== undefined
            ? { preparedSignature: input.preparedSignature }
            : {}),
          remarks: input.remarks?.trim() || null,
        },
        create: {
          distributionDate: parsedDate,
          preparedBy,
          preparedSignature: input.preparedSignature || null,
          remarks: input.remarks?.trim() || null,
        },
      })

      // Replace overrides cleanly for this date
      await tx.gmpDfgdrRowOverride.deleteMany({
        where: { recordId: record.id },
      })

      const rowsToInsert = (input.rows || []).map((row, idx) => ({
        recordId: record.id,
        sourceKey: row.isManual ? null : row.sourceKey || null,
        isManual: Boolean(row.isManual),
        isHidden: Boolean(row.isHidden),
        sortOrder: Number.isFinite(row.sortOrder) ? row.sortOrder : idx,
        sku: normalizeFinishedGoodsSku(row.sku),
        qtyBox: Math.max(0, Math.round(Number(row.qtyBox) || 0)),
        remarks: row.remarks?.trim() || null,
        batchNumber: String(row.batchNumber || "").trim(),
        destination: String(row.destination || "").trim() || DEFAULT_DESTINATION,
        internalVehicleNo: row.internalVehicleNo?.trim() || null,
        externalVehicleNo: row.externalVehicleNo?.trim() || null,
      }))

      if (rowsToInsert.length > 0) {
        await tx.gmpDfgdrRowOverride.createMany({
          data: rowsToInsert,
        })
      }

      return record
    })

    revalidatePath("/forms/maintenance/dfgdr")
    revalidatePath("/forms/maintenance/reports/dfgdr")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")

    await logUserAction(
      "Saved SGMP/22/DFGDR Day Report",
      `Date: ${dateStr}, PreparedBy: ${preparedBy}, Rows: ${input.rows?.length || 0}`
    )

    return { success: true, data: saved }
  } catch (error: unknown) {
    console.error("Error saving DFGDR day:", error)
    const message = error instanceof Error ? error.message : "Gagal menyimpan rekod DFGDR."
    return { success: false, error: message }
  }
}

export async function resetDfgdrDayOverrides(distributionDate: string) {
  try {
    await requireGmpAccess()
    const dateStr = String(distributionDate || "").trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return { success: false, error: "Tarikh distribusi tidak sah." }
    }
    const parsedDate = new Date(`${dateStr}T00:00:00.000Z`)

    const existing = await prisma.gmpDfgdrRecord.findUnique({
      where: { distributionDate: parsedDate },
    })
    if (existing) {
      await prisma.gmpDfgdrRowOverride.deleteMany({
        where: { recordId: existing.id },
      })
    }

    revalidatePath("/forms/maintenance/dfgdr")
    revalidatePath("/forms/maintenance/reports/dfgdr")
    revalidatePath("/forms/maintenance/summary")

    await logUserAction("Reset SGMP/22/DFGDR Overrides", `Date: ${dateStr}`)
    return { success: true }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal reset rekod DFGDR."
    return { success: false, error: message }
  }
}

export async function verifyDfgdrDays(input: {
  dates: string[]
  verifiedBy?: string
  verifiedSignature: string
}) {
  try {
    await requireGmpAccess()

    if (!input.verifiedSignature) {
      return { success: false, error: "Tandatangan pengesahan diperlukan." }
    }
    const validDates = (input.dates || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    if (validDates.length === 0) {
      return { success: false, error: "Tiada tarikh yang sah untuk disahkan." }
    }

    const verifierName = String(input.verifiedBy || "").trim() || DEFAULT_DFGDR_VERIFIED_BY
    const now = new Date()

    await prisma.$transaction(
      validDates.map((dateStr) => {
        const parsedDate = new Date(`${dateStr}T00:00:00.000Z`)
        return prisma.gmpDfgdrRecord.upsert({
          where: { distributionDate: parsedDate },
          update: {
            verifiedBy: verifierName,
            verifiedSignature: input.verifiedSignature,
            verifiedAt: now,
          },
          create: {
            distributionDate: parsedDate,
            preparedBy: DEFAULT_DFGDR_PREPARED_BY,
            verifiedBy: verifierName,
            verifiedSignature: input.verifiedSignature,
            verifiedAt: now,
          },
        })
      })
    )

    revalidatePath("/forms/maintenance/dfgdr")
    revalidatePath("/forms/maintenance/reports/dfgdr")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")

    await logUserAction(
      "Verified SGMP/22/DFGDR",
      `VerifiedBy: ${verifierName}, Dates: ${validDates.join(", ")}`
    )

    return { success: true, count: validDates.length }
  } catch (error: unknown) {
    console.error("Error verifying DFGDR:", error)
    const message = error instanceof Error ? error.message : "Gagal mengesahkan rekod DFGDR."
    return { success: false, error: message }
  }
}
