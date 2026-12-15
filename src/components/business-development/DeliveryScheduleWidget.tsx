"use client"

import { useState } from "react"
import { CalendarDays, Truck, X } from "lucide-react"
import type { ScheduleDay } from "@/lib/business-development/ops-server"

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const dayLabel = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number)
  return `${MONTHS[m - 1]} ${d}`
}

const STATUS_LABEL: Record<string, { label: string; className: string }> = {
  PREPARING: { label: "Scheduled", className: "bg-sky-50 text-sky-700 border-sky-200" },
  SHIPPED: { label: "En Route", className: "bg-amber-50 text-amber-800 border-amber-200" },
  DELIVERED: { label: "Completed", className: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  RETURNED: { label: "Returned", className: "bg-rose-50 text-rose-700 border-rose-200" },
}

/** Customer Delivery Schedule (LNW), this week, from warehouse delivery orders. */
export function DeliveryScheduleWidget({ days, today }: { days: ScheduleDay[]; today: string }) {
  const [open, setOpen] = useState(false)
  const total = days.reduce((s, d) => s + d.total, 0)

  return (
    <section className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Truck className="h-4 w-4 text-sky-600" /> Customer Delivery Schedule
          </h2>
          <p className="text-[11px] text-slate-500">Weekly, from LNW delivery orders</p>
        </div>
        <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-600">
          Weekly Updated
        </span>
      </div>

      <ul className="mt-4 space-y-1.5 text-xs">
        {days
          .filter((d) => d.total > 0 || d.date === today)
          .map((d) => (
            <li
              key={d.date}
              className={`flex items-center justify-between rounded-lg px-2 py-1.5 ${
                d.date === today ? "bg-teal-50 ring-1 ring-teal-200" : ""
              }`}
            >
              <span className="w-14 font-semibold text-slate-700">{dayLabel(d.date)}</span>
              <span className="flex-1 text-slate-600">
                {d.total} {d.total === 1 ? "delivery" : "deliveries"}
                {d.total > 0 && (
                  <span className="text-slate-400">
                    {" "}
                    ({d.completed} completed, {d.enRoute} en route, {d.scheduled} scheduled)
                  </span>
                )}
              </span>
            </li>
          ))}
        {total === 0 && <li className="py-3 text-center text-slate-400">No delivery orders this week.</li>}
      </ul>

      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-auto inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
        style={{ marginTop: "1rem" }}
      >
        <CalendarDays className="h-3.5 w-3.5" /> View Weekly Schedule
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Weekly delivery schedule"
          onClick={() => setOpen(false)}
        >
          <div
            className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Weekly Customer Delivery Schedule</h3>
                <p className="text-xs text-slate-500">
                  {dayLabel(days[0].date)} – {dayLabel(days[6].date)} · {total} delivery orders
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setOpen(false)}
                className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 space-y-4">
              {days.map((d, i) => (
                <div key={d.date}>
                  <p className="text-xs font-bold text-slate-700">
                    {WEEKDAYS[i]}, {dayLabel(d.date)}
                    <span className="ml-2 font-semibold text-slate-400">{d.total} orders</span>
                  </p>
                  {d.deliveries.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-400">No deliveries.</p>
                  ) : (
                    <table className="mt-1 w-full text-left text-xs">
                      <thead className="text-[10px] uppercase text-slate-400">
                        <tr>
                          <th className="py-1 pr-2">DO Number</th>
                          <th className="py-1 pr-2">Destination</th>
                          <th className="py-1 pr-2">Method</th>
                          <th className="py-1 pr-2 text-right">Cartons</th>
                          <th className="py-1">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {d.deliveries.map((o) => {
                          const status = STATUS_LABEL[o.status] ?? { label: o.status, className: "bg-slate-100 text-slate-700 border-slate-200" }
                          return (
                            <tr key={o.id}>
                              <td className="py-1.5 pr-2 font-mono font-semibold text-slate-900">{o.doNumber}</td>
                              <td className="py-1.5 pr-2 text-slate-700">{o.destination}</td>
                              <td className="py-1.5 pr-2 text-slate-500">
                                {o.method}
                                {o.vehicleNo ? ` · ${o.vehicleNo}` : ""}
                              </td>
                              <td className="py-1.5 pr-2 text-right font-semibold">{o.cartons.toLocaleString("en-MY")}</td>
                              <td className="py-1.5">
                                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${status.className}`}>
                                  {status.label}
                                </span>
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
