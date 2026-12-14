import { redirect } from "next/navigation"
import { MaintenancePMIRReportClient } from "./MaintenancePMIRReportClient"
import { getAccessInfo, hasAnyModule } from "@/lib/access"

export const metadata = {
  title: "Preventive Maintenance Inspection Reports",
}

export default async function PMIRReportsPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/reports")

  if (!hasAnyModule(access, ["GMP_REPORTS", "MAINTENANCE_REPORTS"])) {
    redirect("/dashboard")
  }

  const canVerify = hasAnyModule(access, ["GMP_SUMMARY", "MAINTENANCE_SUMMARY", "GMP_REPORTS", "MAINTENANCE_REPORTS"])

  return (
    <div className="bg-gray-50 min-h-screen pt-8 pb-24">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8">
        <MaintenancePMIRReportClient
          userName={access.name || "Firdaus"}
          userSignatureUrl={access.signatureUrl}
          canVerify={canVerify}
        />
      </div>
    </div>
  )
}
