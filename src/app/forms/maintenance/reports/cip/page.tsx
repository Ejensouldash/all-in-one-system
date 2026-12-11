import { redirect } from "next/navigation"
import { canAccessGmpReports, canAccessGmpSummary, getAccessInfo } from "@/lib/access"
import { MaintenanceCIPReportClient } from "./MaintenanceCIPReportClient"

export const metadata = {
  title: "CIP Cleaning Record Report - SGMP/05/CIP",
}

export default async function CIPReportPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/reports/cip")
  if (!canAccessGmpReports(access) && !canAccessGmpSummary(access)) {
    redirect("/forms/maintenance")
  }

  const userName = access.name || "QA/QC Reviewer"

  return (
    <div className="bg-gray-50 min-h-screen py-8 print:py-0 print:bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 print:p-0 print:max-w-none">
        <MaintenanceCIPReportClient currentUserName={userName} />
      </div>
    </div>
  )
}
