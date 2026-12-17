import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { MaintenanceRMIRWReportClient } from "./MaintenanceRMIRWReportClient"

export const metadata = {
  title: "Raw Material Inspection Report (Warehouse) - SGMP/15/RMIR(W)",
}

export default async function RMIRWReportPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=/forms/maintenance/reports/rmir-w")

  const userName = session.user?.name || "Warehouse Supervisor"

  return (
    <div className="bg-gray-50 min-h-screen py-8 print:py-0 print:bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 print:p-0 print:max-w-none">
        <MaintenanceRMIRWReportClient currentUserName={userName} />
      </div>
    </div>
  )
}
