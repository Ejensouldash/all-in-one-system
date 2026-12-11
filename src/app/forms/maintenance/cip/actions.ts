"use server"

import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import {
  canAccessGmpForms,
  canAccessGmpReports,
  canAccessGmpSummary,
  getAccessInfo,
  requireGmpFormActionAccess,
  requireGmpReadAccess,
  validateGmpStaffSubmission,
} from "@/lib/access"
import type {
  CIPChecklistItem,
  CIPCleaningParameters,
  CIPOverallQcResult,
  CIPQcStatus,
  CIPQcVerificationItem,
} from "./types"

function validateQcReleaseRule(
  qcVerification: CIPQcVerificationItem[],
  overallQcResult?: CIPOverallQcResult | null
): string | null {
  if (overallQcResult === "PASS") {
    const hasNonPass = qcVerification.some((q) => q.status !== "PASS")
    if (hasNonPass) {
      return "All 4 Final QC Verification checks must be marked PASS before approving for production."
    }
  }
  return null
}

function normalizeFourTuple(arr?: string[]): [string, string, string, string] {
  const safe = Array.isArray(arr) ? arr : []
  return [
    String(safe[0] ?? "").trim(),
    String(safe[1] ?? "").trim(),
    String(safe[2] ?? "").trim(),
    String(safe[3] ?? "").trim(),
  ]
}

export async function createCIP(data: {
  date: Date
  equipment: string
  productionLine: string
  cleaningStartTime: string
  cleaningEndTime: string
  checklist: CIPChecklistItem[]
  parameters: CIPCleaningParameters
  qcVerification: CIPQcVerificationItem[]
  overallQcResult?: CIPOverallQcResult
  cleanedBy: string
  cleanedSignature?: string
  cleanedDate?: Date
}) {
  try {
    const guard = await requireGmpFormActionAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const equipment = (data.equipment || "").trim()
    const productionLine = (data.productionLine || "").trim()
    const cleaningStartTime = (data.cleaningStartTime || "").trim()
    const cleaningEndTime = (data.cleaningEndTime || "").trim()

    if (!equipment) return { success: false, error: "Equipment is required." }
    if (!productionLine) return { success: false, error: "Production Line is required." }
    if (!cleaningStartTime) return { success: false, error: "Cleaning Start Time is required." }
    if (!cleaningEndTime) return { success: false, error: "Cleaning End Time is required." }

    const staffCheck = await validateGmpStaffSubmission({
      staffName: data.cleanedBy,
      fieldLabel: "Cleaned By (Operator)",
      signatureValue: data.cleanedSignature,
    })
    if (!staffCheck.valid) {
      return { success: false, error: staffCheck.error }
    }

    const sanitizedChecklist: CIPChecklistItem[] = (Array.isArray(data.checklist) ? data.checklist : []).map(
      (item, idx) => ({
        no: Number(item.no) || idx + 1,
        activity: String(item.activity || "").trim(),
        done: Boolean(item.done),
        remarks: String(item.remarks || "").trim(),
      })
    )

    const sanitizedParams: CIPCleaningParameters = {
      chemicalNames: normalizeFourTuple(data.parameters?.chemicalNames),
      chemicalConcentrations: normalizeFourTuple(data.parameters?.chemicalConcentrations),
      waterTemperatures: normalizeFourTuple(data.parameters?.waterTemperatures),
      circulationTimes: normalizeFourTuple(data.parameters?.circulationTimes),
    }

    const sanitizedQc: CIPQcVerificationItem[] = (
      Array.isArray(data.qcVerification) ? data.qcVerification : []
    ).map((item, idx) => ({
      no: Number(item.no) || idx + 1,
      inspection: String(item.inspection || "").trim(),
      criteria: String(item.criteria || "").trim(),
      actualResult: String(item.actualResult || "").trim(),
      status: item.status === "PASS" || item.status === "FAIL" ? item.status : "",
    }))

    const overallQcResult: CIPOverallQcResult | null =
      data.overallQcResult === "PASS" || data.overallQcResult === "FAIL"
        ? data.overallQcResult
        : null

    const releaseRuleError = validateQcReleaseRule(sanitizedQc, overallQcResult)
    if (releaseRuleError) {
      return { success: false, error: releaseRuleError }
    }

    const record = await prisma.maintenanceCIP.create({
      data: {
        date: new Date(data.date),
        equipment,
        productionLine,
        cleaningStartTime,
        cleaningEndTime,
        checklist: sanitizedChecklist as unknown as Prisma.InputJsonValue,
        parameters: sanitizedParams as unknown as Prisma.InputJsonValue,
        qcVerification: sanitizedQc as unknown as Prisma.InputJsonValue,
        overallQcResult,
        cleanedBy: staffCheck.trimmedStaffName,
        cleanedSignature: data.cleanedSignature || null,
        cleanedDate: data.cleanedDate ? new Date(data.cleanedDate) : new Date(data.date),
      },
    })

    revalidatePath("/forms/maintenance/cip")
    revalidatePath("/forms/maintenance/reports/cip")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true, data: record }
  } catch (error: unknown) {
    console.error("Error creating MaintenanceCIP:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to submit CIP Cleaning Record.",
    }
  }
}

export async function getCIPRecords(month: number, year: number) {
  try {
    const guard = await requireGmpReadAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const startDate = new Date(year, month - 1, 1)
    const endDate = new Date(year, month, 0, 23, 59, 59, 999)

    const records = await prisma.maintenanceCIP.findMany({
      where: {
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    })

    return { success: true, data: records }
  } catch (error: unknown) {
    console.error("Error fetching MaintenanceCIP records:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to fetch CIP records.",
    }
  }
}

export async function signCIPStage(input: {
  id: string
  stage: "CHECKED" | "QC_VERIFICATION" | "APPROVED"
  signerName: string
  signature: string
  qcVerification?: CIPQcVerificationItem[]
  overallQcResult?: CIPOverallQcResult
}) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return { success: false, error: "Unauthorized. Please log in first." }
    }

    const canApprove = canAccessGmpReports(access) || canAccessGmpSummary(access)
    const canSignWorkflow = canApprove || canAccessGmpForms(access)

    if (input.stage === "APPROVED" && !canApprove) {
      return { success: false, error: "Forbidden: GMP Reports or Summary access required for QA/QC approval." }
    }
    if (!canSignWorkflow) {
      return { success: false, error: "Forbidden: GMP access required." }
    }

    const signerName = (input.signerName || access.name || "").trim()
    const signature = (input.signature || "").trim()
    if (!signerName || !signature) {
      return { success: false, error: "Signer name and digital signature are required." }
    }

    const existing = await prisma.maintenanceCIP.findUnique({ where: { id: input.id } })
    if (!existing) {
      return { success: false, error: "CIP record not found." }
    }

    const now = new Date()
    let updateData: Record<string, unknown> = {}

    if (input.stage === "CHECKED") {
      updateData = {
        checkedBy: signerName,
        checkedSignature: signature,
        checkedDate: now,
      }
    } else if (input.stage === "QC_VERIFICATION") {
      const nextQc: CIPQcVerificationItem[] = Array.isArray(input.qcVerification)
        ? input.qcVerification.map((item, idx) => ({
            no: Number(item.no) || idx + 1,
            inspection: String(item.inspection || "").trim(),
            criteria: String(item.criteria || "").trim(),
            actualResult: String(item.actualResult || "").trim(),
            status: (item.status === "PASS" || item.status === "FAIL" ? item.status : "") as CIPQcStatus,
          }))
        : (existing.qcVerification as unknown as CIPQcVerificationItem[])

      const nextOverall: CIPOverallQcResult | null =
        input.overallQcResult === "PASS" || input.overallQcResult === "FAIL"
          ? input.overallQcResult
          : (existing.overallQcResult as CIPOverallQcResult | null)

      const releaseRuleError = validateQcReleaseRule(nextQc, nextOverall)
      if (releaseRuleError) {
        return { success: false, error: releaseRuleError }
      }

      updateData = {
        qcVerification: nextQc,
        overallQcResult: nextOverall,
        qcVerifiedBy: signerName,
        qcVerifiedSignature: signature,
        qcVerifiedDate: now,
      }
    } else if (input.stage === "APPROVED") {
      const currentQc = Array.isArray(existing.qcVerification)
        ? (existing.qcVerification as unknown as CIPQcVerificationItem[])
        : []
      const nextOverall =
        input.overallQcResult === "PASS" || input.overallQcResult === "FAIL"
          ? input.overallQcResult
          : (existing.overallQcResult as CIPOverallQcResult | null)

      const releaseRuleError = validateQcReleaseRule(currentQc, nextOverall)
      if (releaseRuleError) {
        return { success: false, error: releaseRuleError }
      }

      updateData = {
        ...(input.overallQcResult ? { overallQcResult: nextOverall } : {}),
        verifiedBy: signerName,
        verifiedSignature: signature,
        verifiedAt: now,
      }
    }

    const updated = await prisma.maintenanceCIP.update({
      where: { id: input.id },
      data: updateData as Prisma.MaintenanceCIPUpdateInput,
    })

    revalidatePath("/forms/maintenance/reports/cip")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/forms/maintenance/compliance")
    return { success: true, data: updated }
  } catch (error: unknown) {
    console.error("Error signing MaintenanceCIP stage:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to update sign-off.",
    }
  }
}
