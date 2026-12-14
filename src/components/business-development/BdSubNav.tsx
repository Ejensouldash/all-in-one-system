"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  LayoutDashboard,
  FolderKanban,
  PackageSearch,
  Coins,
  Wallet,
  Receipt,
  Car,
  Bell,
} from "lucide-react"

const NAV_ITEMS = [
  { href: "/business-development", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/business-development/customers", label: "Customer Filing", icon: FolderKanban },
  { href: "/business-development/tracking", label: "PO & SO Tracking", icon: PackageSearch },
  { href: "/business-development/petty-cash", label: "Petty Cash", icon: Coins },
  { href: "/business-development/advances", label: "Advance Requests", icon: Wallet },
  { href: "/business-development/claims", label: "Claims & TEV", icon: Receipt },
  { href: "/business-development/cars", label: "Car Requests", icon: Car },
  { href: "/business-development/notifications", label: "Email Notifications", icon: Bell },
]

export function BdSubNav() {
  const pathname = usePathname() || ""

  return (
    <div className="mb-6 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
      {NAV_ITEMS.map((item) => {
        const Icon = item.icon
        const isActive = item.exact
          ? pathname === item.href
          : pathname.startsWith(item.href)
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-black transition ${
              isActive
                ? "bg-slate-950 text-white shadow-sm"
                : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            {item.label}
          </Link>
        )
      })}
    </div>
  )
}
