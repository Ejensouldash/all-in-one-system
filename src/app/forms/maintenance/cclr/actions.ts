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
import {
  CCLR_LEGACY_DOC_ID,
  type CCLRRowInput,
  type CCLRSubmissionDoc,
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

function formatSubmissionTitle(d: Date): string {
  const formatted = d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kuala_Lumpur",
  })
  return `Chemical Control List — ${formatted}`
}

export async function createCCLRSubmission(input: {
  preparedBy: string
  performedSignature?: string
  rows: CCLRRowInput[]
}) {
  try {
    const guard = await requireGmpFormActionAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const staffCheck = await validateGmpStaffSubmission({
      staffName: input.preparedBy,
      fieldLabel: "Prepared By",
      signatureValue: input.performedSignature,
    })
    if (!staffCheck.valid) {
      return { success: false, error: staffCheck.error }
    }

    const validRows = (input.rows || []).filter(
      (r) => r.chemicalName && r.chemicalName.trim().length > 0
    )
    if (validRows.length === 0) {
      return { success: false, error: "Please enter at least one Chemical Name." }
    }

    const missingDate = validRows.some((r) => !r.date || !r.date.trim())
    if (missingDate) {
      return { success: false, error: "Please select a Date for every chemical row." }
    }

    const docDate = parseMytDateInput(validRows[0].date)
    const title = formatSubmissionTitle(docDate)

    const createdDoc = await prisma.$transaction(async (tx) => {
      const doc = await tx.productionChemicalControlListDoc.create({
        data: {
          title,
          date: docDate,
          preparedBy: staffCheck.trimmedStaffName,
          performedSignature: input.performedSignature || null,
        },
      })

      await tx.productionChemicalControlList.createMany({
        data: validRows.map((row, idx) => ({
          listId: doc.id,
          date: parseMytDateInput(row.date),
          no: idx + 1,
          chemicalName: row.chemicalName.trim(),
          hazardClassification: row.hazardClassification?.trim() || null,
          useInstruction: row.useInstruction?.trim() || null,
          storageLocation: row.storageLocation?.trim() || null,
          responsiblePerson: row.responsiblePerson?.trim() || null,
          preparedBy: staffCheck.trimmedStaffName,
          performedSignature: input.performedSignature || null,
        })),
      })

      return doc
    })

    revalidatePath("/forms/maintenance/cclr")
    revalidatePath("/forms/maintenance/reports/cclr")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")

    return {
      success: true,
      id: createdDoc.id,
      count: validRows.length,
    }
  } catch (error: unknown) {
    console.error("Error creating CCLR submission:", error)
    const message = error instanceof Error ? error.message : "Failed to submit Chemical Control List Record."
    return { success: false, error: message }
  }
}

export async function getCCLRSubmissions(month?: number, year?: number): Promise<{
  success: boolean
  data: CCLRSubmissionDoc[]
  error?: string
}> {
  try {
    const guard = await requireGmpReadAccess()
    if (!guard.authorized) {
      return { success: false, data: [], error: guard.error }
    }

    let dateRange: { gte: Date; lte: Date } | undefined
    if (month && year) {
      dateRange = {
        gte: new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0)),
        lte: new Date(Date.UTC(year, month, 0, 23, 59, 59, 999)),
      }
    } else if (year) {
      dateRange = {
        gte: new Date(Date.UTC(year, 0, 1, 0, 0, 0, 0)),
        lte: new Date(Date.UTC(year, 11, 31, 23, 59, 59, 999)),
      }
    }

    const [docs, legacyItems] = await Promise.all([
      prisma.productionChemicalControlListDoc.findMany({
        where: dateRange
          ? {
              OR: [
                { date: dateRange },
                { items: { some: { date: dateRange } } },
              ],
            }
          : undefined,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        include: {
          items: {
            orderBy: [{ no: "asc" }, { createdAt: "asc" }],
          },
        },
      }),
      prisma.productionChemicalControlList.findMany({
        where: {
          listId: null,
          ...(dateRange ? { date: dateRange } : {}),
        },
        orderBy: [{ no: "asc" }, { createdAt: "asc" }],
      }),
    ])

    const submissions: CCLRSubmissionDoc[] = docs.map((doc) => ({
      id: doc.id,
      title: doc.title,
      date: doc.date,
      preparedBy: doc.preparedBy || doc.items[0]?.preparedBy || null,
      performedSignature: doc.performedSignature || doc.items[0]?.performedSignature || null,
      verifiedBy: doc.verifiedBy || doc.items[0]?.verifiedBy || null,
      verifiedSignature: doc.verifiedSignature || doc.items[0]?.verifiedSignature || null,
      verifiedAt: doc.verifiedAt || doc.items[0]?.verifiedAt || null,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
      items: doc.items,
    }))

    if (legacyItems.length > 0) {
      submissions.push({
        id: CCLR_LEGACY_DOC_ID,
        title: "Chemical Control List (Legacy)",
        date: legacyItems[0].date,
        preparedBy: legacyItems[0].preparedBy || null,
        performedSignature: legacyItems[0].performedSignature || null,
        verifiedBy: legacyItems[0].verifiedBy || null,
        verifiedSignature: legacyItems[0].verifiedSignature || null,
        verifiedAt: legacyItems[0].verifiedAt || null,
        createdAt: legacyItems[0].createdAt,
        updatedAt: legacyItems[0].updatedAt,
        items: legacyItems,
      })
    }

    return { success: true, data: submissions }
  } catch (error: unknown) {
    console.error("Error fetching CCLR submissions:", error)
    const message = error instanceof Error ? error.message : "Failed to load Chemical Control List Records."
    return { success: false, data: [], error: message }
  }
}

export async function verifyCCLRSubmission(
  docId: string,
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

    const verifiedAt = parseMytDateInput(verifiedAtDate)

    if (docId === CCLR_LEGACY_DOC_ID) {
      await prisma.productionChemicalControlList.updateMany({
        where: { listId: null },
        data: { verifiedBy, verifiedSignature, verifiedAt },
      })
    } else {
      await prisma.$transaction([
        prisma.productionChemicalControlListDoc.update({
          where: { id: docId },
          data: { verifiedBy, verifiedSignature, verifiedAt },
        }),
        prisma.productionChemicalControlList.updateMany({
          where: { listId: docId },
          data: { verifiedBy, verifiedSignature, verifiedAt },
        }),
      ])
    }

    revalidatePath("/forms/maintenance/reports/cclr")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true }
  } catch (error: unknown) {
    console.error("Error verifying CCLR submission:", error)
    const message = error instanceof Error ? error.message : "Failed to verify record."
    return { success: false, error: message }
  }
}

export async function updateCCLRVerifiedAt(docId: string, verifiedAtDate: string) {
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

    const verifiedAt = parseMytDateInput(verifiedAtDate)

    if (docId === CCLR_LEGACY_DOC_ID) {
      await prisma.productionChemicalControlList.updateMany({
        where: { listId: null },
        data: { verifiedAt },
      })
    } else {
      await prisma.$transaction([
        prisma.productionChemicalControlListDoc.update({
          where: { id: docId },
          data: { verifiedAt },
        }),
        prisma.productionChemicalControlList.updateMany({
          where: { listId: docId },
          data: { verifiedAt },
        }),
      ])
    }

    revalidatePath("/forms/maintenance/reports/cclr")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, verifiedAt }
  } catch (error: unknown) {
    console.error("Error updating CCLR verifiedAt:", error)
    const message = error instanceof Error ? error.message : "Failed to update verification date."
    return { success: false, error: message }
  }
}

export async function deleteCCLRSubmission(docId: string) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return { success: false, error: "Unauthorized. Please log in first." }
    }
    if (!canAccessGmpReports(access) && !canAccessGmpSummary(access)) {
      return { success: false, error: "Forbidden: GMP management access required." }
    }

    if (docId === CCLR_LEGACY_DOC_ID) {
      await prisma.productionChemicalControlList.deleteMany({ where: { listId: null } })
    } else {
      await prisma.productionChemicalControlListDoc.delete({ where: { id: docId } })
    }

    revalidatePath("/forms/maintenance/cclr")
    revalidatePath("/forms/maintenance/reports/cclr")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true }
  } catch (error: unknown) {
    console.error("Error deleting CCLR submission:", error)
    const message = error instanceof Error ? error.message : "Failed to delete submission."
    return { success: false, error: message }
  }
}
