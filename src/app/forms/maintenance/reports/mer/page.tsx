import { redirect } from "next/navigation"
import { MaintenanceMERReportClient } from "./MaintenanceMERReportClient"
import { getAccessInfo } from "@/lib/access"

export const metadata = {
  title: "Monitoring of Equipment Records Report - SGMP/11/MER",
}

export default async function MERReportsPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/reports/mer")

  const isSuperAdmin = access.role === "SUPERADMIN"
  if (!isSuperAdmin && !access.modules.includes("GMP_REPORTS") && !access.modules.includes("MAINTENANCE_REPORTS")) {
    redirect("/dashboard")
  }

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24 print:bg-white print:p-0">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 print:max-w-none print:p-0">
        <MaintenanceMERReportClient />
      </div>
    </div>
  )
}
