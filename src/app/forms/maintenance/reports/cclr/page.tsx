import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { MaintenanceCCLRReportClient } from "./MaintenanceCCLRReportClient"

export const metadata = {
  title: "Chemical Control List Record - SGMP/17/CCLR",
}

export const dynamic = "force-dynamic"

export default async function CCLRReportPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=/forms/maintenance/reports/cclr")

  const userName = session.user?.name || "Production Supervisor"

  return (
    <div className="bg-gray-50 min-h-screen py-8 print:py-0 print:bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 print:p-0 print:max-w-none">
        <MaintenanceCCLRReportClient currentUserName={userName} />
      </div>
    </div>
  )
}
