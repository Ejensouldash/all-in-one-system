import { redirect } from "next/navigation"
import { Wrench } from "lucide-react"
import { MaintenanceTabs } from "@/components/forms/MaintenanceTabs"
import { MaintenanceSummaryClient } from "./MaintenanceSummaryClient"
import { getMaintenanceSummaryRecords } from "@/app/actions/maintenance-summary"
import { getAccessInfo, canAccessFms } from "@/lib/access"

export const metadata = {
  title: "Maintenance Summary",
}

interface Props {
  searchParams: Promise<{
    formType?: string
    startDate?: string
    endDate?: string
    recordId?: string
    returnUrl?: string
  }>
}

export default async function MaintenanceSummaryPage({ searchParams }: Props) {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/summary")

  const { role, modules: userModules, name } = access
  const userName = name || "Supervisor"
  const isSuperAdmin = role === "SUPERADMIN"

  if (!isSuperAdmin && !userModules.includes("GMP_SUMMARY") && !userModules.includes("MAINTENANCE_SUMMARY")) {
    if (userModules.includes("GMP_FORMS") || userModules.includes("MAINTENANCE_FORMS")) redirect("/forms/maintenance")
    if (userModules.includes("MAINTENANCE_DASHBOARD") && canAccessFms(access)) redirect("/forms/maintenance/dashboard")
    if (userModules.includes("GMP_REPORTS") || userModules.includes("MAINTENANCE_REPORTS")) redirect("/forms/maintenance/reports")
    redirect("/dashboard")
  }

  const sp = await searchParams
  const today = new Date()
  const defaultFirstDay = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split("T")[0]
  const defaultLastDay = new Date(today.getFullYear(), today.getMonth() + 1, 0).toISOString().split("T")[0]

  const formType = sp?.formType || "lighting"
  const startDate = sp?.startDate || defaultFirstDay
  const endDate = sp?.endDate || defaultLastDay
  const recordId = sp?.recordId || undefined
  const returnUrl = sp?.returnUrl || undefined

  const initialResult = await getMaintenanceSummaryRecords(formType, startDate, endDate)
  const initialRecords = initialResult.success ? initialResult.data || [] : []

  return (
    <div className="bg-gray-50 pb-16 min-h-screen">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
        <div className="mb-6">
          <div className="flex items-center space-x-4 mb-2">
            <Wrench className="h-10 w-10 text-blue-700" />
            <div>
              <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-tighter text-gray-900">
                GMP Dashboard
              </h1>
              <p className="font-bold text-gray-500 uppercase tracking-widest text-xs mt-1">
                Digitalized Forms & Records
              </p>
            </div>
          </div>
        </div>

        <MaintenanceTabs userModules={isSuperAdmin ? [] : userModules} />

        <MaintenanceSummaryClient
          initialRecords={initialRecords}
          initialFormType={formType}
          initialStartDate={startDate}
          initialEndDate={endDate}
          userName={userName}
          userSignatureUrl={access.signatureUrl}
          targetRecordId={recordId}
          returnUrl={returnUrl}
        />
      </div>
    </div>
  )
}
