"use client"

import { usePathname } from "next/navigation"
import { FileText, Layers, Box, Calendar, Bell, Video } from "lucide-react"
import { NavLink } from "@/components/navigation/NavLink"
import { useNavigationFeedback } from "@/components/navigation/NavigationProvider"

interface MarketingNavTabsProps {
  userModules?: string[]
  isSuperAdmin?: boolean
}

export function MarketingNavTabs({ userModules, isSuperAdmin = false }: MarketingNavTabsProps = {}) {
  const rawPathname = usePathname() || ""
  const { pendingPath } = useNavigationFeedback()
  const pathname = pendingPath ?? rawPathname

  const allTabs = [
    {
      name: "Forms",
      href: "/marketing/forms",
      module: "MARKETING_FORMS",
      icon: FileText,
      active: pathname.startsWith("/marketing/forms"),
    },
    {
      name: "Asset",
      href: "/marketing/assets",
      module: "MARKETING_ASSETS",
      icon: Layers,
      active: pathname.startsWith("/marketing/assets"),
    },
    {
      name: "Merchandise",
      href: "/marketing/inventory",
      module: "MARKETING_INVENTORY",
      icon: Box,
      active: pathname.startsWith("/marketing/inventory") || pathname.startsWith("/business-development/marketing/inventory"),
    },
    {
      name: "Events",
      href: "/marketing/events",
      module: "MARKETING_FORMS",
      icon: Calendar,
      active: pathname.startsWith("/marketing/events"),
    },
    {
      name: "Video & Design",
      href: "/marketing/video-design",
      module: "MARKETING_VIDEO_DESIGN",
      icon: Video,
      active: pathname.startsWith("/marketing/video-design"),
    },
    {
      name: "Notifications",
      href: "/marketing/notifications",
      module: "MARKETING_FORMS",
      icon: Bell,
      active: pathname.startsWith("/marketing/notifications"),
    },
  ]

  const tabs = allTabs.filter(tab => {
    if (isSuperAdmin) return true
    if (!userModules) return true
    if (tab.name === "Events" && userModules.includes("MARKETING_EVENTS")) return true
    return userModules.includes(tab.module) || userModules.includes("MARKETING_ASSETS") || userModules.includes("MARKETING_INVENTORY") || userModules.includes("MARKETING_VIDEO_DESIGN")
  })

  return (
    <div className="mb-8 border-b border-slate-200 overflow-x-auto">
      <div className="flex space-x-8 min-w-max px-2">
        {tabs.map((tab) => {
          const Icon = tab.icon
          const isActive = tab.active
          return (
            <NavLink
              key={tab.name}
              href={tab.href}
              className={`flex items-center pb-4 text-sm font-black uppercase tracking-wider transition-colors ${
                isActive
                  ? "border-b-4 border-blue-700 text-blue-700"
                  : "border-b-4 border-transparent text-slate-500 hover:text-slate-900 hover:border-slate-300"
              }`}
            >
              <Icon className="h-4 w-4 mr-2" />
              {tab.name}
            </NavLink>
          )
        })}
      </div>
    </div>
  )
}
