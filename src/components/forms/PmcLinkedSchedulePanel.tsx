"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { CalendarClock, CheckCircle2, AlertTriangle, Clock, ExternalLink, Filter } from "lucide-react"
import type { LinkedPmcScheduleItem } from "@/lib/reminders/pm-pmr-sync"
import { PMIR_FIELD_LABELS, PMR_FIELD_LABELS } from "@/lib/reminders/pm-pmr-map"

function formatDmy(ymd: string | null) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "-"
  const [y, m, d] = ymd.split("-")
  return `${d}/${m}/${y}`
}

export function PmcLinkedSchedulePanel({
  items,
  monthLabel,
  year,
  mode,
}: {
  items: LinkedPmcScheduleItem[]
  monthLabel: string
  year: number
  mode: "pmr" | "pmir"
}) {
  const [selectedDate, setSelectedDate] = useState<string>("ALL")

  const distinctDates = useMemo(() => {
    const s = new Set<string>()
    for (const item of items) s.add(item.dueDate)
    return Array.from(s).sort()
  }, [items])

  const filtered = useMemo(() => {
    if (selectedDate === "ALL") return items
    return items.filter((i) => i.dueDate === selectedDate)
  }, [items, selectedDate])

  if (items.length === 0) return null

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 mt-6 print:mt-4 print:p-3 print:shadow-none print:border-black">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-gray-100">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center print:hidden">
            <CalendarClock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-black uppercase tracking-tight text-gray-900">
              Synchronized PMC Schedule Cross-Reference — {monthLabel} {year}
            </h2>
            <p className="text-xs text-gray-500">
              Verbatim Single Source of Truth (SGMP/03/PMS • Jan 2026 – Mar 2027) linked to{" "}
              {mode === "pmr" ? "SGMP/03/PMR" : "SGMP/03/PMIR"} ({filtered.length} tasks)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 print:hidden">
          <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-xl px-3 py-1.5">
            <Filter className="w-3.5 h-3.5 text-gray-500" />
            <select
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="bg-transparent text-xs font-bold text-gray-800 outline-none cursor-pointer"
            >
              <option value="ALL">All Dates ({items.length})</option>
              {distinctDates.map((d) => (
                <option key={d} value={d}>
                  {formatDmy(d)} ({items.filter((i) => i.dueDate === d).length})
                </option>
              ))}
            </select>
          </div>
          <Link
            href="/reminders"
            className="inline-flex items-center gap-1 text-xs font-bold text-blue-700 hover:text-blue-900 px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 transition-colors"
          >
            Open PMC <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      <div className="overflow-x-auto mt-4">
        <table className="w-full text-xs border-collapse border border-gray-200 print:border-black">
          <thead>
            <tr className="bg-slate-50 text-slate-700 uppercase text-[10px] tracking-wider">
              <th className="border border-gray-200 print:border-black px-2.5 py-2 text-center">Date</th>
              <th className="border border-gray-200 print:border-black px-2.5 py-2 text-left">Equipment Name (Verbatim)</th>
              <th className="border border-gray-200 print:border-black px-2.5 py-2 text-center">SRS</th>
              <th className="border border-gray-200 print:border-black px-2.5 py-2 text-center">Frequency</th>
              <th className="border border-gray-200 print:border-black px-2.5 py-2 text-left">Maintenance Activity</th>
              <th className="border border-gray-200 print:border-black px-2.5 py-2 text-center">PIC</th>
              <th className="border border-gray-200 print:border-black px-2.5 py-2 text-center">
                {mode === "pmr" ? "PMR Column" : "PMIR Column"}
              </th>
              <th className="border border-gray-200 print:border-black px-2.5 py-2 text-center">Status &amp; Sync</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => {
              const mappedCols =
                mode === "pmr"
                  ? item.pmrFields.map((f) => PMR_FIELD_LABELS[f])
                  : item.pmirFields.map((f) => PMIR_FIELD_LABELS[f])
              const linkedCount = mode === "pmr" ? item.linkedPmrCount : item.linkedPmirCount
              const isShifted = item.remarks.startsWith("Shifted from Sun")

              return (
                <tr key={item.id} className={isShifted ? "bg-amber-50/40" : "hover:bg-gray-50/60"}>
                  <td className="border border-gray-200 print:border-black px-2.5 py-2 text-center font-bold whitespace-nowrap">
                    <div>{formatDmy(item.dueDate)}</div>
                    {item.remarks && (
                      <div className="mt-0.5 text-[10px] font-semibold text-amber-700 leading-tight">
                        {item.remarks}
                      </div>
                    )}
                  </td>
                  <td className="border border-gray-200 print:border-black px-2.5 py-2 font-semibold text-gray-900">
                    {item.equipment}
                  </td>
                  <td className="border border-gray-200 print:border-black px-2.5 py-2 text-center text-gray-600 whitespace-nowrap">
                    {item.srs || "-"}
                  </td>
                  <td className="border border-gray-200 print:border-black px-2.5 py-2 text-center whitespace-nowrap">
                    {item.frequency}
                  </td>
                  <td className="border border-gray-200 print:border-black px-2.5 py-2 text-gray-700">
                    {item.activity}
                  </td>
                  <td className="border border-gray-200 print:border-black px-2.5 py-2 text-center whitespace-nowrap">
                    {item.responsible}
                  </td>
                  <td className="border border-gray-200 print:border-black px-2.5 py-2 text-center">
                    {mappedCols.length > 0 ? (
                      <span className="inline-block rounded-md bg-indigo-50 text-indigo-800 px-2 py-0.5 text-[10px] font-bold">
                        {mappedCols.join(", ")}
                      </span>
                    ) : (
                      <span className="text-[10px] text-gray-400 italic">PMC Schedule Only</span>
                    )}
                  </td>
                  <td className="border border-gray-200 print:border-black px-2.5 py-2 text-center whitespace-nowrap">
                    {item.status === "DONE" ? (
                      <div className="inline-flex flex-col items-center gap-0.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" /> Completed (OK)
                        </span>
                        <span className="text-[10px] text-gray-500">
                          {item.completedByName || "-"}
                          {linkedCount > 0 ? ` • Synced (${linkedCount})` : ""}
                        </span>
                      </div>
                    ) : item.status === "ISSUE" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[10px] font-bold">
                        <AlertTriangle className="w-3 h-3" /> Issue Reported
                      </span>
                    ) : item.status === "OVERDUE" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 text-rose-800 px-2 py-0.5 text-[10px] font-bold">
                        <AlertTriangle className="w-3 h-3" /> Overdue
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-700 px-2 py-0.5 text-[10px] font-bold">
                        <Clock className="w-3 h-3" /> {item.status === "TODAY" ? "Due Today" : "Scheduled"}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
