import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { IEMLForm } from "./IEMLForm"

export const metadata = {
  title: "Instrument Master List - SGMP/10/IEML",
}

export const dynamic = "force-dynamic"

export default async function IEMLPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=/forms/maintenance/ieml")

  const userName = session.user.name || "Unknown User"

  let existingInstruments: {
    id: string
    srNo: number | null
    instrumentEquipmentName: string
    model: string | null
    location: string | null
    qualificationStatus: string | null
  }[] = []

  try {
    existingInstruments = await prisma.productionInstrumentMasterList.findMany({
      select: {
        id: true,
        srNo: true,
        instrumentEquipmentName: true,
        model: true,
        location: true,
        qualificationStatus: true,
      },
      orderBy: [{ srNo: "asc" }, { createdAt: "asc" }],
    })
  } catch {
    existingInstruments = []
  }

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <IEMLForm userName={userName} existingInstruments={existingInstruments} />
      </div>
    </div>
  )
}
