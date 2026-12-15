"use server"

import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { logUserAction } from "@/app/actions/audit"
import { getResolvedStfRecords } from "@/lib/gmp/finishedGoodsDistribution"
import {
  DEFAULT_DESTINATION,
  normalizeFinishedGoodsSku,
  type FinishedGoodsSkuKey,
  type StfBatchLine,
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

export interface SaveStfOverrideInput {
  handoverId?: string | null
  overrideId?: string | null
  isManual?: boolean
  transferNo?: string
  transferDate: string // YYYY-MM-DD
  transferTo: string
  transferTime: string
  items: {
    sku: FinishedGoodsSkuKey
    lines: StfBatchLine[]
  }[]
  senderNameOverride?: string
  recipientNameOverride?: string
  showSenderStamp?: boolean
  showRecipientStamp?: boolean | null
  remarks?: string
}

export async function getStfRecordsAction(month?: number, year?: number) {
  try {
    await requireGmpAccess()
    const records = await getResolvedStfRecords({ month, year })
    return { success: true, data: records }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal memuatkan rekod STF."
    return { success: false, error: message }
  }
}

export async function saveStfOverride(input: SaveStfOverrideInput) {
  try {
    await requireGmpAccess()

    const dateStr = String(input.transferDate || "").trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return { success: false, error: "Tarikh pindahan (Transfer Date) tidak sah." }
    }
    const parsedDate = new Date(`${dateStr}T00:00:00.000Z`)

    const sanitizedItems = (input.items || []).map((row) => ({
      sku: normalizeFinishedGoodsSku(row.sku),
      lines: (row.lines || [])
        .map((l) => ({
          batchNumber: String(l.batchNumber || "").trim(),
          qty: Math.max(0, Math.round(Number(l.qty) || 0)),
        }))
        .filter((l) => l.batchNumber !== "" || l.qty > 0),
    }))

    const payload = {
      transferNo: input.transferNo?.trim() || null,
      transferDate: parsedDate,
      transferTo: input.transferTo?.trim() || DEFAULT_DESTINATION,
      transferTime: input.transferTime?.trim() || "",
      itemsJson: sanitizedItems as unknown as Prisma.InputJsonValue,
      senderNameOverride: input.senderNameOverride?.trim() || null,
      recipientNameOverride: input.recipientNameOverride?.trim() || null,
      showSenderStamp: input.showSenderStamp ?? true,
      showRecipientStamp:
        input.showRecipientStamp === undefined ? null : input.showRecipientStamp,
      remarks: input.remarks?.trim() || null,
    }

    let saved
    if (input.handoverId) {
      saved = await prisma.gmpStockTransferOverride.upsert({
        where: { handoverId: input.handoverId },
        update: payload,
        create: {
          handoverId: input.handoverId,
          isManual: false,
          ...payload,
        },
      })
    } else if (input.overrideId) {
      saved = await prisma.gmpStockTransferOverride.update({
        where: { id: input.overrideId },
        data: payload,
      })
    } else {
      saved = await prisma.gmpStockTransferOverride.create({
        data: {
          handoverId: null,
          isManual: true,
          ...payload,
        },
      })
    }

    revalidatePath("/forms/maintenance/stf")
    revalidatePath("/forms/maintenance/reports/stf")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")

    await logUserAction(
      "Saved SGMP/22/STF Record",
      `ID: ${saved.id}, Handover: ${input.handoverId || "MANUAL"}, Date: ${dateStr}`
    )

    return { success: true, data: saved }
  } catch (error: unknown) {
    console.error("Error saving STF override:", error)
    const message = error instanceof Error ? error.message : "Gagal menyimpan rekod STF."
    return { success: false, error: message }
  }
}

export async function resetStfOverride(handoverId: string) {
  try {
    await requireGmpAccess()
    await prisma.gmpStockTransferOverride.deleteMany({
      where: { handoverId },
    })

    revalidatePath("/forms/maintenance/stf")
    revalidatePath("/forms/maintenance/reports/stf")
    revalidatePath("/forms/maintenance/summary")

    await logUserAction("Reset SGMP/22/STF Override", `Handover ID: ${handoverId}`)
    return { success: true }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal reset rekod STF."
    return { success: false, error: message }
  }
}

export async function deleteManualStf(overrideId: string) {
  try {
    await requireGmpAccess()
    const existing = await prisma.gmpStockTransferOverride.findUnique({
      where: { id: overrideId },
    })
    if (!existing) return { success: false, error: "Rekod tidak ditemui." }
    if (!existing.isManual && existing.handoverId) {
      await prisma.gmpStockTransferOverride.delete({ where: { id: overrideId } })
    } else {
      await prisma.gmpStockTransferOverride.delete({ where: { id: overrideId } })
    }

    revalidatePath("/forms/maintenance/stf")
    revalidatePath("/forms/maintenance/reports/stf")
    revalidatePath("/forms/maintenance/summary")

    await logUserAction("Deleted SGMP/22/STF Override/Manual", `ID: ${overrideId}`)
    return { success: true }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Gagal memadam rekod STF."
    return { success: false, error: message }
  }
}
