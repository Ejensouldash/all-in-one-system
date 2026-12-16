"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import {
  requireGmpFormActionAccess,
  requireGmpReadAccess,
  validateGmpStaffSubmission,
} from "@/lib/access"
import { normalizePmirMrVerifier, isValidPmirMrVerifier } from "@/lib/maintenanceVerifiers"

export async function createPreventiveMaintenanceInspection(data: {
  date: Date
  time: string
  autoScrambler: boolean
  threeInOne: boolean
  blower: boolean
  label: boolean
  printer: boolean
  /** Machine retired (Dec 2026): no longer on the form; old rows keep their value. */
  steamGenerator?: boolean
  weighing: boolean
  sealer: boolean
  roboticArm: boolean
  wrapping: boolean
  sandFilter: boolean
  carbonFilter: boolean
  hollowMembrane: boolean
  uvMachine: boolean
  airCompressor: boolean
  rawWaterPump: boolean
  rawTank: boolean
  filteredTank: boolean
  well: boolean
  checkedBy: string
  performedSignature?: string
  verifiedBy?: string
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

    let cleanVerifiedBy: string | undefined = undefined
    if (data.verifiedBy && data.verifiedBy.trim()) {
      if (!isValidPmirMrVerifier(data.verifiedBy)) {
        return { success: false, error: "Verified By untuk SGMP/03/PMIR mestilah Firdaus atau Hasmi." }
      }
      cleanVerifiedBy = normalizePmirMrVerifier(data.verifiedBy) || undefined
    }

    const record = await prisma.maintenancePreventiveInspection.create({
      data: {
        ...data,
        checkedBy: staffCheck.trimmedStaffName,
        verifiedBy: cleanVerifiedBy,
        verifiedSignature: cleanVerifiedBy ? data.verifiedSignature : undefined,
      },
    })

    revalidatePath("/forms/maintenance/pmir")
    revalidatePath("/forms/maintenance/summary")
    return { success: true, data: record }
  } catch (error: any) {
    console.error("Error creating MaintenancePreventiveInspection:", error)
    return { success: false, error: error.message }
  }
}

export async function getPreventiveMaintenanceInspections(month: number, year: number) {
  try {
    const guard = await requireGmpReadAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }
    const startDate = new Date(year, month - 1, 1)
    const endDate = new Date(year, month, 0)
    
    const records = await prisma.maintenancePreventiveInspection.findMany({
      where: {
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      orderBy: [
        { date: "asc" },
        { time: "asc" }
      ]
    })
    return { success: true, data: records }
  } catch (error: any) {
    console.error("Error fetching MaintenancePreventiveInspection:", error)
    return { success: false, error: error.message }
  }
}
