"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { requireGmpFormActionAccess, validateGmpStaffSubmission } from "@/lib/access"

export async function createIVVI(data: {
  date: Date
  vehicleNo: string
  companyName: string
  purpose: string
  product: string
  visualInspection: boolean
  reason?: string
  furtherAction?: string
  checkedBy: string
  verifiedBy?: string
  performedSignature?: string
  verifiedSignature?: string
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

    const record = await prisma.securityIncomingVehicle.create({
      data: {
        ...data,
        checkedBy: staffCheck.trimmedStaffName,
      },
    })

    revalidatePath("/forms/maintenance")
    revalidatePath("/forms/maintenance/reports")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, data: record }
  } catch (error: any) {
    console.error("Failed to create SecurityIncomingVehicle:", error)
    return { success: false, error: error.message }
  }
}
