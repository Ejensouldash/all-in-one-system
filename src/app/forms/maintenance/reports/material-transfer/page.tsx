import { auth } from "@/auth"
import { redirect } from "next/navigation"
import { MaintenanceMTFReportClient } from "./MaintenanceMTFReportClient"

export const metadata = {
  title: "Material Transfer Form - SGMP/15/MTF",
}

export default async function MTFReportPage() {
  const session = await auth()
  if (!session) redirect("/login?callbackUrl=/forms/maintenance/reports/material-transfer")

  const userName = session.user?.name || "Warehouse Supervisor"

  return (
    <div className="bg-gray-50 min-h-screen py-8 print:py-0 print:bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 print:p-0 print:max-w-none">
        <MaintenanceMTFReportClient currentUserName={userName} />
      </div>
    </div>
  )
}
