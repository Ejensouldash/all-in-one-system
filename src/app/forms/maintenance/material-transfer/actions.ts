"use server"

import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import {
  canAccessGmpReports,
  canAccessGmpSummary,
  getAccessInfo,
  requireGmpFormActionAccess,
  requireGmpReadAccess,
} from "@/lib/access"
import { isAllowedGmpStaffNameFromDb } from "@/lib/gmpStaffServer"
import {
  BOTTLE_BAG_OPTIONS,
  BOTTLE_PCS_PER_BAG,
  BOTTLE_SIZES,
  isValidBottleBagSize,
  parseNonNegativeNumber,
  type BottleSectionData,
  type CapRowData,
  type CartonBoxRowData,
  type LabelRowData,
  type MtfSubmissionInput,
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

function parseMytDateTimeInput(dateTimeStr?: string | null): Date | null {
  if (!dateTimeStr || !dateTimeStr.trim()) return null
  const trimmed = dateTimeStr.trim()
  // HTML datetime-local produces YYYY-MM-DDTHH:mm (or with :ss) — interpret in MYT (UTC+8)
  const localMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?)$/)
  if (localMatch) {
    const parsed = new Date(`${localMatch[1]}+08:00`)
    return Number.isNaN(parsed.getTime()) ? null : parsed
  }
  const parsed = new Date(trimmed)
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

function normalizeStaffArray(names: string[] | undefined): string[] {
  if (!Array.isArray(names)) return []
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of names) {
    const trimmed = (raw || "").trim()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
  }
  return result
}

export async function createMTF(data: MtfSubmissionInput) {
  try {
    const guard = await requireGmpFormActionAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const parsedTransferDate = parseMytDateTimeInput(data.transferDate)
    if (!parsedTransferDate) {
      return { success: false, error: "Transfer Date & Time is required." }
    }

    if (!data.requestDate || !data.requestDate.trim()) {
      return { success: false, error: "Request Date is required." }
    }
    const parsedRequestDate = parseMytDateInput(data.requestDate)

    const location = (data.transferInLocation || "").trim()
    if (!location) {
      return { success: false, error: "Transfer In Location is required." }
    }

    const preparedBy = normalizeStaffArray(data.preparedBy)
    if (preparedBy.length === 0) {
      return { success: false, error: "Please select at least one staff member for Prepared By." }
    }
    for (const staff of preparedBy) {
      if (!(await isAllowedGmpStaffNameFromDb(staff))) {
        return {
          success: false,
          error: `Invalid Prepared By selection ("${staff}"). Please choose staff from the approved GMP dropdown list.`,
        }
      }
    }

    const receivedBy = normalizeStaffArray(data.receivedBy)
    if (receivedBy.length === 0) {
      return { success: false, error: "Please select at least one staff member for Received By." }
    }
    for (const staff of receivedBy) {
      if (!(await isAllowedGmpStaffNameFromDb(staff))) {
        return {
          success: false,
          error: `Invalid Received By selection ("${staff}"). Please choose staff from the approved GMP dropdown list.`,
        }
      }
    }

    // Sanitize and recompute bottle totals authoritatively (pcs per bag is per batch row)
    const sanitizedBottles: BottleSectionData[] = []
    for (const size of BOTTLE_SIZES) {
      const incoming = Array.isArray(data.bottles)
        ? data.bottles.find((b) => b.size === size)
        : undefined
      const rawEntries = Array.isArray(incoming?.entries) ? incoming.entries : []
      const entries = rawEntries
        .map((e) => {
          const options = BOTTLE_BAG_OPTIONS[size]
          const pcsPerBag =
            options.length === 1
              ? options[0]
              : isValidBottleBagSize(size, e.pcsPerBag)
                ? e.pcsPerBag
                : 0
          return {
            batchNumber: (e.batchNumber || "").trim(),
            quantityBag: (e.quantityBag || "").trim(),
            pcsPerBag,
          }
        })
        .filter((e) => e.batchNumber !== "" || e.quantityBag !== "")

      const missingBagSize = entries.find(
        (e) => e.pcsPerBag === 0 && parseNonNegativeNumber(e.quantityBag) > 0
      )
      if (missingBagSize) {
        return {
          success: false,
          error: `Bottle ${size}: please choose the bag size (${BOTTLE_BAG_OPTIONS[size].join(" / ")} pcs) for batch "${missingBagSize.batchNumber || "-"}".`,
        }
      }

      const totalBag = entries.reduce(
        (sum, e) => sum + parseNonNegativeNumber(e.quantityBag),
        0
      )
      const totalPieces = Math.round(
        entries.reduce(
          (sum, e) => sum + parseNonNegativeNumber(e.quantityBag) * e.pcsPerBag,
          0
        )
      )
      const usedSizes = new Set(entries.map((e) => e.pcsPerBag).filter((n) => n > 0))
      const pcsPerBag =
        usedSizes.size === 1 ? [...usedSizes][0] : usedSizes.size === 0 ? BOTTLE_PCS_PER_BAG[size] : 0

      sanitizedBottles.push({
        size,
        pcsPerBag,
        entries,
        totalBag,
        totalPieces,
      })
    }

    const sanitizedLabels: LabelRowData[] = (Array.isArray(data.labels) ? data.labels : [])
      .map((row) => ({
        size: row.size,
        batchNumber: (row.batchNumber || "").trim(),
        quantityRoll: (row.quantityRoll || "").trim(),
        standardLabel: (row.standardLabel === "Y" || row.standardLabel === "N"
          ? row.standardLabel
          : "") as LabelRowData["standardLabel"],
        customDesign: (row.customDesign || "").trim(),
      }))
      .filter(
        (row) =>
          row.batchNumber !== "" ||
          row.quantityRoll !== "" ||
          row.standardLabel !== "" ||
          row.customDesign !== ""
      )

    const sanitizedCartonBoxes: CartonBoxRowData[] = (
      Array.isArray(data.cartonBoxes) ? data.cartonBoxes : []
    )
      .map((row) => ({
        size: row.size,
        batchNumber: (row.batchNumber || "").trim(),
        quantityPcs: (row.quantityPcs || "").trim(),
      }))
      .filter((row) => row.batchNumber !== "" || row.quantityPcs !== "")

    const sanitizedCaps: CapRowData[] = (Array.isArray(data.caps) ? data.caps : [])
      .map((row) => ({
        type: row.type,
        batchNumber: (row.batchNumber || "").trim(),
        quantityBox: (row.quantityBox || "").trim(),
      }))
      .filter((row) => row.batchNumber !== "" || row.quantityBox !== "")

    const hasAnyBottle = sanitizedBottles.some((b) => b.entries.length > 0)
    const hasAnyItem =
      hasAnyBottle ||
      sanitizedLabels.length > 0 ||
      sanitizedCartonBoxes.length > 0 ||
      sanitizedCaps.length > 0

    if (!hasAnyItem) {
      return {
        success: false,
        error: "Please enter at least one material transfer item (Bottle, Label, Carton Box, or Cap).",
      }
    }

    const record = await prisma.maintenanceMTF.create({
      data: {
        transferDate: parsedTransferDate,
        requestDate: parsedRequestDate,
        transferInLocation: location,
        preparedBy,
        receivedBy,
        bottles: sanitizedBottles as unknown as Prisma.InputJsonValue,
        labels: sanitizedLabels as unknown as Prisma.InputJsonValue,
        cartonBoxes: sanitizedCartonBoxes as unknown as Prisma.InputJsonValue,
        caps: sanitizedCaps as unknown as Prisma.InputJsonValue,
        remarks: data.remarks?.trim() || null,
      },
    })

    revalidatePath("/forms/maintenance")
    revalidatePath("/forms/maintenance/material-transfer")
    revalidatePath("/forms/maintenance/reports/material-transfer")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/reports")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error creating MaintenanceMTF:", error)
    const message = error instanceof Error ? error.message : "Failed to submit Material Transfer Form."
    return { success: false, error: message }
  }
}

export async function getMTFRecords(month: number, year: number) {
  try {
    const guard = await requireGmpReadAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))

    const records = await prisma.maintenanceMTF.findMany({
      where: {
        transferDate: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: { transferDate: "asc" },
    })

    return { success: true, data: records }
  } catch (error: unknown) {
    console.error("Error fetching MaintenanceMTF records:", error)
    const message = error instanceof Error ? error.message : "Failed to fetch records."
    return { success: false, error: message }
  }
}

export async function verifyMTFRecord(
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

    const record = await prisma.maintenanceMTF.update({
      where: { id },
      data: {
        verifiedBy,
        verifiedSignature,
        verifiedAt: parseMytDateInput(verifiedAtDate),
      },
    })

    revalidatePath("/forms/maintenance/reports/material-transfer")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error verifying MaintenanceMTF record:", error)
    const message = error instanceof Error ? error.message : "Failed to verify record."
    return { success: false, error: message }
  }
}

export async function updateMTFVerifiedAt(id: string, verifiedAtDate: string) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return { success: false, error: "Unauthorized. Please log in first." }
    }
    if (!canAccessGmpReports(access) && !canAccessGmpSummary(access)) {
      return { success: false, error: "Forbidden: GMP verification access required." }
    }
    if (!verifiedAtDate || !verifiedAtDate.trim()) {
      return { success: false, error: "Verification date is required." }
    }

    const record = await prisma.maintenanceMTF.update({
      where: { id },
      data: {
        verifiedAt: parseMytDateInput(verifiedAtDate),
      },
    })

    revalidatePath("/forms/maintenance/reports/material-transfer")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error updating MaintenanceMTF verifiedAt:", error)
    const message = error instanceof Error ? error.message : "Failed to update verification date."
    return { success: false, error: message }
  }
}
