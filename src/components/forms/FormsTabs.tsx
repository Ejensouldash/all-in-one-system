"use client"

import { usePathname } from "next/navigation"
import { ClipboardList, LayoutDashboard, Database, History, FileSpreadsheet, AlertTriangle } from "lucide-react"
import { NavLink } from "@/components/navigation/NavLink"
import { useNavigationFeedback } from "@/components/navigation/NavigationProvider"

export function FormsTabs({ role, hasDatabaseAccess }: { role: string, hasDatabaseAccess?: boolean }) {
  const rawPathname = usePathname() || ""
  const { pendingPath } = useNavigationFeedback()
  const pathname = pendingPath ?? rawPathname

  // Match root forms, transfer-in, and daily report
  const isHome = pathname === "/forms/production" || 
                 (pathname.startsWith("/forms/production/") &&
                  !pathname.startsWith("/forms/production/stock") &&
                  !pathname.startsWith("/forms/production/hold-items"))

  return (
    <div className="mb-8 border-b border-gray-200 overflow-x-auto">
      <div className="flex space-x-8 min-w-max px-2">
        <NavLink 
          href="/forms/production"
          className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
            isHome
              ? "border-emerald-500 text-emerald-700" 
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          <ClipboardList className="w-5 h-5 mr-2" />
          Forms Home
        </NavLink>

        <NavLink 
          href="/forms/production/stock"
          className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
            pathname.startsWith("/forms/production/stock")
              ? "border-amber-500 text-amber-700" 
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          <History className="w-5 h-5 mr-2" />
          Production Stock
        </NavLink>
        
        <NavLink
          href="/forms/dashboard"
          className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
            pathname.startsWith("/forms/dashboard")
              ? "border-indigo-500 text-indigo-700" 
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          <LayoutDashboard className="w-5 h-5 mr-2" />
          Analytics
        </NavLink>

        <NavLink 
          href="/forms/production/hold-items"
          className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
            pathname.startsWith("/forms/production/hold-items")
              ? "border-amber-500 text-amber-700" 
              : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
          }`}
        >
          <AlertTriangle className="w-5 h-5 mr-2" />
          Quarantine (Hold)
        </NavLink>

        {role === "SUPERADMIN" && (
          <NavLink 
            href="/dashboard/export"
            className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
              pathname.startsWith("/dashboard/export")
                ? "border-emerald-500 text-emerald-700" 
                : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
            }`}
          >
            <FileSpreadsheet className="w-5 h-5 mr-2" />
            Sage X3 Export
          </NavLink>
        )}

        {(role === "SUPERADMIN" || hasDatabaseAccess) && (
          <NavLink 
            href="/forms/database"
            className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider border-b-4 transition-colors ${
              pathname.startsWith("/forms/database")
                ? "border-red-500 text-red-700" 
                : "border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300"
            }`}
          >
            <Database className="w-5 h-5 mr-2" />
            Database
          </NavLink>
        )}
      </div>
    </div>
  )
}
