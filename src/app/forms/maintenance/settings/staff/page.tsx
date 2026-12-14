import { redirect } from "next/navigation"
import { Wrench } from "lucide-react"
import { MaintenanceTabs } from "@/components/forms/MaintenanceTabs"
import { canManageGmpStaffSettings, getAccessInfo } from "@/lib/access"
import { getAllGmpStaffMembers } from "@/lib/gmpStaffServer"
import { GmpStaffSettingsClient } from "./GmpStaffSettingsClient"

export const metadata = {
  title: "GMP Staff Name Settings - BubblesO2 AIO System",
}

export const dynamic = "force-dynamic"

export default async function GmpStaffSettingsPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/maintenance/settings/staff")

  if (!canManageGmpStaffSettings(access)) {
    redirect("/forms/maintenance")
  }

  const staffMembers = await getAllGmpStaffMembers()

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
                Digitalized Forms &amp; Records
              </p>
            </div>
          </div>
        </div>

        <MaintenanceTabs userModules={access.isSuperAdmin ? [] : access.modules} />

        <GmpStaffSettingsClient initialStaff={staffMembers} />
      </div>
    </div>
  )
}
