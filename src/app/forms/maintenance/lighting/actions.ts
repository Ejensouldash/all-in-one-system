"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { requireGmpFormActionAccess, validateGmpStaffSubmission } from "@/lib/access"

export async function submitLightingInspection(formData: FormData) {
  try {
    const guard = await requireGmpFormActionAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const dateStr = formData.get("date") as string
    const coverageArea = formData.get("coverageArea") as string
    const results = formData.get("results") as string
    const action = formData.get("action") as string
    const performedBy = (formData.get("performedBy") as string) || ""
    const performedSignature = formData.get("performedSignature") as string

    if (!dateStr || !coverageArea || !results) {
      return { success: false, error: "Please fill in all required fields." }
    }

    const staffCheck = await validateGmpStaffSubmission({
      staffName: performedBy,
      fieldLabel: "Performed By",
      signatureValue: performedSignature,
    })
    if (!staffCheck.valid) {
      return { success: false, error: staffCheck.error }
    }

    await prisma.maintenanceLighting.create({
      data: {
        date: new Date(dateStr),
        coverageArea,
        results,
        action: action || null,
        performedBy: staffCheck.trimmedStaffName,
        performedSignature,
        verifiedBy: null,
        verifiedSignature: null,
      }
    })

    revalidatePath("/forms/maintenance/lighting")
    revalidatePath("/forms/maintenance/summary")
    return { success: true }
  } catch (error: any) {
    console.error("Failed to submit lighting inspection:", error)
    return { success: false, error: error.message || "Failed to submit form." }
  }
}
