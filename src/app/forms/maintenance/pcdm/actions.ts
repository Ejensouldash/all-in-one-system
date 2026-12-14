"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { requireGmpFormActionAccess, validateGmpStaffSubmission } from "@/lib/access"

const STATION_COUNT = 18

export async function submitPestControlDailyForm(formData: FormData) {
  try {
    const guard = await requireGmpFormActionAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }

    const dateStr = formData.get("date") as string
    const checkedBy = (formData.get("checkedBy") as string) || ""
    const performedSignature = formData.get("performedSignature") as string

    if (!dateStr) {
      return { success: false, error: "Please fill in all required fields." }
    }

    const staffCheck = await validateGmpStaffSubmission({
      staffName: checkedBy,
      fieldLabel: "Checked By",
      signatureValue: performedSignature,
    })
    if (!staffCheck.valid) {
      return { success: false, error: staffCheck.error }
    }

    const stations: Record<string, boolean> = {}
    for (let i = 1; i <= STATION_COUNT; i++) {
      stations[`station${i}`] = formData.get(`station${i}`) === "on"
    }

    await prisma.maintenancePestControlDaily.create({
      data: {
        date: new Date(dateStr),
        ...stations,
        checkedBy: staffCheck.trimmedStaffName,
        performedSignature,
        verifiedBy: null,
        verifiedSignature: null,
      }
    })

    revalidatePath("/forms/maintenance/pcdm")
    revalidatePath("/forms/maintenance/summary")
    return { success: true }
  } catch (error: any) {
    console.error("Failed to submit pest control daily form:", error)
    return { success: false, error: error.message || "Failed to submit form." }
  }
}
