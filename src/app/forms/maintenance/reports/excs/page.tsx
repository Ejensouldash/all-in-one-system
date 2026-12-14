import { redirect } from "next/navigation"
import { getAccessInfo } from "@/lib/access"
import { MaintenanceExCSReportClient } from "./MaintenanceExCSReportClient"

export const metadata = {
  title: "External Calibration Schedule Report - SGMP/10/ExCS",
}

export const dynamic = "force-dynamic"

export default async function ExCSReportsPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/reports/excs")

  const isSuperAdmin = access.role === "SUPERADMIN"
  if (!isSuperAdmin && !access.modules.includes("GMP_REPORTS") && !access.modules.includes("MAINTENANCE_REPORTS")) {
    redirect("/dashboard")
  }

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24 print:bg-white print:p-0">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 print:max-w-none print:p-0">
        <MaintenanceExCSReportClient />
      </div>
    </div>
  )
}
