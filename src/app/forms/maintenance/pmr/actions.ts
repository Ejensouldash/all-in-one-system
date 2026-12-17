"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import {
  requireGmpFormActionAccess,
  requireGmpReadAccess,
  validateGmpStaffSubmission,
} from "@/lib/access"
import { hasPmrUvRinsingFillingForDate } from "@/lib/gmp/pmrMachines"
import { getPmcLinkedScheduleForMonth, syncPmcFromPmrRecord } from "@/lib/reminders/pm-pmr-sync"

export async function createPreventiveMaintenanceRecord(data: {
  date: Date
  line: string
  autoScrambler: boolean
  threeInOne: boolean
  blower: boolean
  label: boolean
  laserPrinting: boolean
  weighing: boolean
  sealer: boolean
  roboticArm: boolean
  wrapping: boolean
  sandFilter: boolean
  carbonFilter: boolean
  hollowMembrane: boolean
  uvMachine: boolean
  uvMachineRinsing?: boolean
  uvMachineFilling?: boolean
  airCompressor: boolean
  rawWaterPump: boolean
  rawTank: boolean
  filteredTank: boolean
  well?: boolean
  checkedBy: string
  performedSignature?: string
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

    const includeUvRinsingFilling = hasPmrUvRinsingFillingForDate(data.date)

    const record = await prisma.maintenancePreventiveRecord.create({
      data: {
        ...data,
        uvMachineRinsing: includeUvRinsingFilling ? Boolean(data.uvMachineRinsing) : false,
        uvMachineFilling: includeUvRinsingFilling ? Boolean(data.uvMachineFilling) : false,
        well: Boolean(data.well),
        checkedBy: staffCheck.trimmedStaffName,
      },
    })

    try {
      await syncPmcFromPmrRecord(record.id, { actorUserId: guard.access?.userId || null })
    } catch (syncErr) {
      console.error("PMR -> PMC sync failed:", syncErr)
    }

    revalidatePath("/forms/maintenance/pmr")
    revalidatePath("/forms/maintenance/reports/pmr")
    revalidatePath("/forms/maintenance/reports/pmir")
    revalidatePath("/forms/maintenance/summary")
    revalidatePath("/reminders")
    return { success: true, data: record }
  } catch (error: any) {
    console.error("Error creating MaintenancePreventiveRecord:", error)
    return { success: false, error: error.message }
  }
}

export async function getPreventiveMaintenanceRecords(month: number, year: number) {
  try {
    const guard = await requireGmpReadAccess()
    if (!guard.authorized) {
      return { success: false, error: guard.error }
    }
    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))
    
    const [records, pmcSchedule] = await Promise.all([
      prisma.maintenancePreventiveRecord.findMany({
        where: {
          date: {
            gte: startDate,
            lte: endDate,
          },
        },
        orderBy: [
          { date: "asc" },
          { line: "desc" } // "800ML" then "425ML" ideally
        ]
      }),
      getPmcLinkedScheduleForMonth(year, month),
    ])
    return { success: true, data: records, pmcSchedule }
  } catch (error: any) {
    console.error("Error fetching MaintenancePreventiveRecord:", error)
    return { success: false, error: error.message }
  }
}
