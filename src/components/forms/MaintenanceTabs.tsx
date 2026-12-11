"use client"

import { usePathname } from "next/navigation"
import { ClipboardList, FileSpreadsheet, Activity, Boxes, ShieldCheck, UserCog } from "lucide-react"
import { NavLink } from "@/components/navigation/NavLink"
import { useNavigationFeedback } from "@/components/navigation/NavigationProvider"

export function MaintenanceTabs({ userModules = [] }: { userModules?: string[] }) {
  const rawPathname = usePathname() || ""
  const { pendingPath } = useNavigationFeedback()
  const pathname = pendingPath ?? rawPathname

  const isReports = pathname.startsWith("/forms/maintenance/reports")
  const isSummary = pathname.startsWith("/forms/maintenance/summary")
  const isPallet = pathname.startsWith("/forms/maintenance/pallet-transfer")
  const isCompliance = pathname.startsWith("/forms/maintenance/compliance")
  const isStaffSettings = pathname.startsWith("/forms/maintenance/settings/staff")
  const isForms = !isReports && !isSummary && !isPallet && !isCompliance && !isStaffSettings
  
  const hasForms = userModules.length === 0 || userModules.includes("GMP_FORMS") || userModules.includes("MAINTENANCE_FORMS")
  const hasReports = userModules.length === 0 || userModules.includes("GMP_REPORTS") || userModules.includes("MAINTENANCE_REPORTS")
  const hasSummary = userModules.length === 0 || userModules.includes("GMP_SUMMARY") || userModules.includes("MAINTENANCE_SUMMARY")
  const hasStaffSettings = userModules.length === 0 || userModules.includes("GMP_STAFF_SETTINGS")
  const hasPallet = userModules.length === 0 || userModules.includes("PALLET_LEDGER") || userModules.includes("WAREHOUSE")
  const hasCompliance = userModules.length === 0 || 
    userModules.includes("GMP_FORMS") || 
    userModules.includes("MAINTENANCE_FORMS") || 
    userModules.includes("GMP_SUMMARY") || 
    userModules.includes("MAINTENANCE_SUMMARY") || 
    userModules.includes("GMP_REPORTS") || 
    userModules.includes("MAINTENANCE_REPORTS") || 
    userModules.includes("MAINTENANCE_DASHBOARD")

  return (
    <div className="mb-8 border-b border-gray-200 overflow-x-auto">
      <div className="flex space-x-8 min-w-max px-2">
        {hasForms && (
          <NavLink 
            href="/forms/maintenance"
            className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
              isForms
                ? "border-blue-700 text-blue-700" 
                : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
            }`}
          >
            <ClipboardList className="w-5 h-5 mr-2" />
            Checklists
          </NavLink>
        )}

        {hasReports && (
          <NavLink 
            href="/forms/maintenance/reports"
            className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
              isReports
                ? "border-blue-700 text-blue-700" 
                : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
            }`}
          >
            <FileSpreadsheet className="w-5 h-5 mr-2" />
            Reports
          </NavLink>
        )}

        {hasSummary && (
          <NavLink 
            href="/forms/maintenance/summary"
            className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
              isSummary
                ? "border-blue-700 text-blue-700" 
                : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
            }`}
          >
            <Activity className="w-5 h-5 mr-2" />
            Summary
          </NavLink>
        )}

        {hasCompliance && (
          <NavLink 
            href="/forms/maintenance/compliance"
            className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
              isCompliance
                ? "border-blue-700 text-blue-700" 
                : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
            }`}
          >
            <ShieldCheck className="w-5 h-5 mr-2" />
            Compliance
          </NavLink>
        )}

        {hasPallet && (
          <NavLink 
            href="/forms/maintenance/pallet-transfer"
            className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
              isPallet
                ? "border-amber-600 text-amber-700" 
                : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
            }`}
          >
            <Boxes className="w-5 h-5 mr-2" />
            Pallet Ledger
          </NavLink>
        )}

        {hasStaffSettings && (
          <NavLink 
            href="/forms/maintenance/settings/staff"
            className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
              isStaffSettings
                ? "border-blue-700 text-blue-700" 
                : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
            }`}
          >
            <UserCog className="w-5 h-5 mr-2" />
            Staff Settings
          </NavLink>
        )}
      </div>
    </div>
  )
}
