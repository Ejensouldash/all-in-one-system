"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import {
  canAccessGmpReports,
  canAccessGmpSummary,
  getAccessInfo,
  requireGmpFormActionAccess,
  requireGmpReadAccess,
  validateGmpStaffSubmission,
} from "@/lib/access"
import { Prisma } from "@prisma/client"
import {
  sanitizeRmirwLines,
  type LabelsStatus,
  type PackagingCleanliness,
  type RmirwReceivedLine,
} from "./types"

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

export async function createRMIRW(data: {
  date: string
  itemName: string
  batchNo: string
  purchaseOrderNo?: string
  invoiceNo?: string
  dateReceived: string
  quantityReceived: string
  receivedLines?: RmirwReceivedLine[]
  labelsOnPackaging: LabelsStatus
  quantityBalance?: string
  packagingCleanliness: PackagingCleanliness
  packagingIntegrity: string[]
  packagingOthers?: string
  transporterName?: string
  coaReceived: boolean
  msdsReceived: boolean
  supplierName: string
  supplierAddress?: string
  toBeStoredAt?: string
  typeOfPacking?: string
  preparedBy: string
  preparedSignature?: string
}) {
  try {
    const guard = await requireGmpFormActionAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const staffCheck = await validateGmpStaffSubmission({
      staffName: data.preparedBy,
      fieldLabel: "Prepared By",
      signatureValue: data.preparedSignature,
    })
    if (!staffCheck.valid) {
      return { success: false, error: staffCheck.error }
    }

    if (!data.itemName.trim()) {
      return { success: false, error: "Name of Item is required." }
    }
    if (!data.batchNo.trim()) {
      return { success: false, error: "Batch No. is required." }
    }
    if (!data.quantityReceived.trim()) {
      return { success: false, error: "Quantity Received is required." }
    }
    if (!data.supplierName.trim()) {
      return { success: false, error: "Supplier's Name is required." }
    }

    // Bag/box sizes are checked against the presets; pieces are always worked out from them.
    const receivedLines = sanitizeRmirwLines(data.receivedLines)
    if (receivedLines.some((l) => l.pcsPerUnit === 0)) {
      return { success: false, error: "Please choose the bag size (162 or 181 pcs) for every Bottle 425 ML row." }
    }

    const record = await prisma.maintenanceRMIRW.create({
      data: {
        date: parseMytDateInput(data.date),
        itemName: data.itemName.trim(),
        batchNo: data.batchNo.trim(),
        purchaseOrderNo: data.purchaseOrderNo?.trim() || null,
        invoiceNo: data.invoiceNo?.trim() || null,
        dateReceived: parseMytDateInput(data.dateReceived),
        quantityReceived: data.quantityReceived.trim(),
        receivedLines:
          receivedLines.length > 0
            ? (receivedLines as unknown as Prisma.InputJsonValue)
            : Prisma.DbNull,
        labelsOnPackaging: data.labelsOnPackaging,
        quantityBalance: data.quantityBalance?.trim() || null,
        packagingCleanliness: data.packagingCleanliness,
        packagingIntegrity: Array.isArray(data.packagingIntegrity) ? data.packagingIntegrity : [],
        packagingOthers: data.packagingOthers?.trim() || null,
        transporterName: data.transporterName?.trim() || null,
        coaReceived: Boolean(data.coaReceived),
        msdsReceived: Boolean(data.msdsReceived),
        supplierName: data.supplierName.trim(),
        supplierAddress: data.supplierAddress?.trim() || null,
        toBeStoredAt: data.toBeStoredAt?.trim() || null,
        typeOfPacking: data.typeOfPacking?.trim() || null,
        preparedBy: staffCheck.trimmedStaffName,
        preparedSignature: data.preparedSignature || null,
      },
    })

    revalidatePath("/forms/maintenance/rmir-w")
    revalidatePath("/forms/maintenance/reports/rmir-w")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error creating MaintenanceRMIRW:", error)
    const message = error instanceof Error ? error.message : "Failed to create record."
    return { success: false, error: message }
  }
}

export async function getRMIRWRecords(month: number, year: number) {
  try {
    const guard = await requireGmpReadAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))

    const records = await prisma.maintenanceRMIRW.findMany({
      where: {
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: { date: "asc" },
    })

    return { success: true, data: records }
  } catch (error: unknown) {
    console.error("Error fetching MaintenanceRMIRW records:", error)
    const message = error instanceof Error ? error.message : "Failed to fetch records."
    return { success: false, error: message }
  }
}

export async function verifyRMIRWRecord(
  id: string,
  verifiedBy: string,
  verifiedSignature: string,
  verifiedAtDate?: string
) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return { success: false, error: "Unauthorized. Please log in first." }
    }
    if (!canAccessGmpReports(access) && !canAccessGmpSummary(access)) {
      return { success: false, error: "Forbidden: GMP verification access required." }
    }

    const record = await prisma.maintenanceRMIRW.update({
      where: { id },
      data: {
        verifiedBy,
        verifiedSignature,
        verifiedAt: parseMytDateInput(verifiedAtDate),
      },
    })

    revalidatePath("/forms/maintenance/reports/rmir-w")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error verifying MaintenanceRMIRW record:", error)
    const message = error instanceof Error ? error.message : "Failed to verify record."
    return { success: false, error: message }
  }
}

export async function updateRMIRWVerifiedAt(id: string, verifiedAtDate: string) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return { success: false, error: "Unauthorized. Please log in first." }
    }
    if (!canAccessGmpReports(access) && !canAccessGmpSummary(access)) {
      return { success: false, error: "Forbidden: GMP verification access required." }
    }

    if (!verifiedAtDate || !verifiedAtDate.trim()) {
      return { success: false, error: "Checked date is required." }
    }

    const record = await prisma.maintenanceRMIRW.update({
      where: { id },
      data: {
        verifiedAt: parseMytDateInput(verifiedAtDate),
      },
    })

    revalidatePath("/forms/maintenance/reports/rmir-w")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error updating MaintenanceRMIRW verifiedAt:", error)
    const message = error instanceof Error ? error.message : "Failed to update checked date."
    return { success: false, error: message }
  }
}
