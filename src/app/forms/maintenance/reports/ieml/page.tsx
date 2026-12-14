import { redirect } from "next/navigation"
import { getAccessInfo } from "@/lib/access"
import { MaintenanceIEMLReportClient } from "./MaintenanceIEMLReportClient"

export const metadata = {
  title: "Instrument Master List Report - SGMP/10/IEML",
}

export const dynamic = "force-dynamic"

export default async function IEMLReportsPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/reports/ieml")

  const isSuperAdmin = access.role === "SUPERADMIN"
  if (!isSuperAdmin && !access.modules.includes("GMP_REPORTS") && !access.modules.includes("MAINTENANCE_REPORTS")) {
    redirect("/dashboard")
  }

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24 print:bg-white print:p-0">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 print:max-w-none print:p-0">
        <MaintenanceIEMLReportClient />
      </div>
    </div>
  )
}
