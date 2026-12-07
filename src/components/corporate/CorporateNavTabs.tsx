"use client"

import Link from "next/link"
import { usePathname } from "next/navigation"
import { Users, Globe } from "lucide-react"

export function CorporateNavTabs() {
  const pathname = usePathname()

  const tabs = [
    {
      name: "Executive Directory",
      href: "/corporate/executives",
      icon: Users,
      isActive: pathname.startsWith("/corporate/executives"),
    },
    {
      name: "Customer Sources & Sync",
      href: "/corporate/organizations",
      icon: Globe,
      isActive: pathname.startsWith("/corporate/organizations"),
    },
  ]

  return (
    <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100/80 rounded-2xl border border-slate-200/80 w-fit mb-6">
      {tabs.map((t) => {
        const Icon = t.icon
        return (
          <Link
            key={t.name}
            href={t.href}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
              t.isActive
                ? "bg-white text-indigo-600 shadow-sm shadow-slate-200/50"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-200/50"
            }`}
          >
            <Icon className={`w-4 h-4 ${t.isActive ? "text-indigo-600" : "text-slate-400"}`} />
            <span>{t.name}</span>
          </Link>
        )
      })}
    </div>
  )
}
