"use client"

import { useRouter } from "next/navigation"
import { useState } from "react"
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Briefcase, ClipboardList, Download, FileText, History, Truck } from "lucide-react"
import { ENGLISH_MONTH_NAMES } from "@/lib/business-development/ops-shared"
import type { OperationalFlow } from "@/lib/business-development/master-list-server"

const fmt = (n: number) => n.toLocaleString("en-MY")

const PANELS = [
  { key: "po", team: "BD", title: "Business Development", metric: "Total PO by Month", unit: "POs", color: "#0d9488", icon: Briefcase },
  { key: "so", team: "SOD", title: "Sales Order Department", metric: "Total SO by Month", unit: "SOs", color: "#4f46e5", icon: ClipboardList },
  { key: "do", team: "LNW", title: "Logistics & Warehouse", metric: "Total DO by Month", unit: "DOs", color: "#0284c7", icon: Truck },
] as const

export function BdOperationalFlow({
  flow,
  years,
  currentMonth,
}: {
  flow: OperationalFlow
  years: number[]
  /** 1-12 for the current year, so months after it are not shown as zero. */
  currentMonth: number | null
}) {
  const router = useRouter()
  const [auditMonth, setAuditMonth] = useState(
    `${flow.year}-${String(currentMonth ?? 12).padStart(2, "0")}`,
  )
  const lastMonth = currentMonth ?? 12
  const months = flow.months.slice(0, lastMonth)

  const pickYear = (year: string) => {
    router.push(`/business-development?flowYear=${year}`, { scroll: false })
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">BD x SOD x LNW Monthly Operational Flow</h2>
          <p className="text-xs text-slate-500">
            BD Purchase Orders to SOD Sales Orders and LNW Delivery Orders, from the SharePoint Master List
            {flow.importInfo ? ` (${flow.importInfo.fileName})` : ""}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Year"
            value={flow.year}
            onChange={(e) => pickYear(e.target.value)}
            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-semibold text-slate-700"
          >
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <a
            href={`/api/business-development/flow-export?year=${flow.year}&format=csv`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Monthly Report (CSV)
          </a>
          <a
            href={`/api/business-development/flow-export?year=${flow.year}&format=pdf`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <FileText className="h-3.5 w-3.5" /> Monthly Report (PDF)
          </a>
          <div className="flex items-center gap-1 rounded-lg border border-slate-200 pl-2">
            <input
              type="month"
              aria-label="Audit log month"
              value={auditMonth}
              onChange={(e) => setAuditMonth(e.target.value)}
              className="bg-transparent py-1 text-xs font-semibold text-slate-700 outline-none"
            />
            <a
              href={`/api/business-development/activity-export?month=${auditMonth}`}
              className="inline-flex items-center gap-1.5 rounded-r-lg border-l border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5" /> Audit Export
            </a>
          </div>
        </div>
      </div>

      {!flow.importInfo && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          No Master List has been imported for {flow.year} yet. Import it from PO &amp; SO Tracking to fill this flow.
        </p>
      )}

      <div className="mt-5 grid gap-4 lg:grid-cols-3">
        {PANELS.map((panel) => {
          const Icon = panel.icon
          const data = months.map((m) => ({ name: ENGLISH_MONTH_NAMES[m.month - 1], value: m[panel.key] }))
          return (
            <div key={panel.key} className="flex flex-col rounded-xl border border-slate-200 p-4">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-slate-100 p-2 text-slate-700">
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-sm font-bold text-slate-900">{panel.team}</p>
                  <p className="text-[11px] text-slate-500">{panel.title}</p>
                </div>
              </div>
              <p className="mt-3 text-[11px] font-bold uppercase tracking-wide text-slate-500">
                {panel.metric} ({flow.year})
              </p>
              <div className="mt-2 h-36">
                <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 280, height: 144 }}>
                  <BarChart data={data} margin={{ top: 4, right: 4, left: -24, bottom: 0 }}>
                    <CartesianGrid stroke="#f1f5f9" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} />
                    <YAxis tick={{ fontSize: 10, fill: "#94a3b8" }} axisLine={false} tickLine={false} />
                    <Tooltip
                      cursor={{ fill: "#f8fafc" }}
                      formatter={(value) => [`${fmt(Number(value))} ${panel.unit}`, panel.metric]}
                    />
                    <Bar dataKey="value" fill={panel.color} radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600">
                {months.map((m) => (
                  <li key={m.month} className="flex justify-between">
                    <span>{ENGLISH_MONTH_NAMES[m.month - 1]}</span>
                    <span className="font-semibold text-slate-900">
                      {fmt(m[panel.key])} {panel.unit}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-2 text-sm">
                <span className="font-semibold text-slate-600">YTD Total</span>
                <span className="font-bold text-slate-900">
                  {fmt(flow.totals[panel.key])} {panel.unit}
                </span>
              </div>
            </div>
          )
        })}
      </div>

      <div className="mt-4 rounded-xl border border-slate-200 p-4">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
            Pending Total PO by Month (No DO Yet)
          </p>
          <p className="text-sm font-bold text-amber-700">{fmt(flow.totals.pending)} pending</p>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6 lg:grid-cols-12">
          {months.map((m) => (
            <div
              key={m.month}
              className={`rounded-lg border px-2 py-1.5 text-center ${
                m.pending > 0 ? "border-amber-200 bg-amber-50" : "border-slate-100 bg-slate-50"
              }`}
            >
              <p className="text-[10px] font-semibold text-slate-500">{ENGLISH_MONTH_NAMES[m.month - 1]}</p>
              <p className={`text-sm font-bold ${m.pending > 0 ? "text-amber-800" : "text-slate-400"}`}>
                {fmt(m.pending)}
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
