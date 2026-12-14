import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { ExCSForm } from "./ExCSForm"

export const metadata = {
  title: "External Calibration Schedule - SGMP/10/ExCS",
}

export const dynamic = "force-dynamic"

export default async function ExCSPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=/forms/maintenance/excs")

  const userName = session.user.name || "Unknown User"

  let masterListNames: string[] = []
  let existingSchedules: {
    id: string
    srNo: number | null
    instrumentEquipment: string
    thirdParty: string
    frequency: string
    calibrationDueDate: string | null
  }[] = []

  try {
    const [masterItems, schedules] = await Promise.all([
      prisma.productionInstrumentMasterList.findMany({
        select: { instrumentEquipmentName: true },
        orderBy: { instrumentEquipmentName: "asc" },
      }),
      prisma.productionExternalCalibrationSchedule.findMany({
        select: {
          id: true,
          srNo: true,
          instrumentEquipment: true,
          thirdParty: true,
          frequency: true,
          calibrationDueDate: true,
        },
        orderBy: [{ srNo: "asc" }, { createdAt: "asc" }],
      }),
    ])

    masterListNames = Array.from(
      new Set(masterItems.map((m) => m.instrumentEquipmentName).filter(Boolean))
    )
    existingSchedules = schedules.map((s) => ({
      ...s,
      calibrationDueDate: s.calibrationDueDate ? s.calibrationDueDate.toISOString() : null,
    }))
  } catch {
    masterListNames = []
    existingSchedules = []
  }

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <ExCSForm
          userName={userName}
          masterListNames={masterListNames}
          existingSchedules={existingSchedules}
        />
      </div>
    </div>
  )
}
