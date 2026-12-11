"use client"

import { useState } from "react"
import { ChevronLeft, ChevronRight, PackageCheck, Package, Truck } from "lucide-react"
import {
  stockBeforeDelivery,
  totalStock,
  type Quantity,
  type StockDay,
} from "@/lib/business-development/warehouse-stock"

const fmt = (n: number) => n.toLocaleString("en-MY")
const displayDate = (day: string) => day.split("-").reverse().join("/")

/** Current stock, that day's deliveries and what is left after them, for today or any day in `days`. */
export function StockSnapshotCards({ days, action }: { days: StockDay[]; action?: React.ReactNode }) {
  const [index, setIndex] = useState(days.length - 1)
  const day = days[index]
  const isToday = index === days.length - 1

  const before = totalStock(stockBeforeDelivery(day))
  const delivered = totalStock(day.delivered)
  const after = totalStock(day.afterDelivery)

  const pick = (date: string) => {
    const found = days.findIndex((d) => d.date === date)
    if (found >= 0) setIndex(found)
  }

  return (
    <section aria-label="Warehouse stock">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Warehouse Stock</h2>
          <p className="text-xs text-slate-500">
            {isToday ? "Live, all products" : `As of ${displayDate(day.date)}, all products`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {!isToday && (
            <button
              type="button"
              onClick={() => setIndex(days.length - 1)}
              className="rounded-lg px-2.5 py-1.5 text-sm font-semibold text-teal-700 hover:bg-teal-50"
            >
              Today
            </button>
          )}
          <div className="flex items-center rounded-xl border border-slate-200 bg-white shadow-sm">
            <button
              type="button"
              aria-label="Previous day"
              disabled={index === 0}
              onClick={() => setIndex(index - 1)}
              className="p-2 text-slate-500 hover:text-slate-900 disabled:opacity-30"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              aria-label="Stock date"
              min={days[0].date}
              max={days[days.length - 1].date}
              value={day.date}
              onChange={(e) => pick(e.target.value)}
              className="bg-transparent py-1.5 text-sm font-medium text-slate-800 outline-none"
            />
            <button
              type="button"
              aria-label="Next day"
              disabled={isToday}
              onClick={() => setIndex(index + 1)}
              className="p-2 text-slate-500 hover:text-slate-900 disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          {action}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <StockCard
          icon={Package}
          tone="bg-teal-50 text-teal-700"
          label={isToday ? "Current Stock Available" : "Stock Available"}
          hint={isToday ? "Before today's deliveries" : "Before that day's deliveries"}
          quantity={before}
          unit="bottles"
        />
        <StockCard
          icon={Truck}
          tone="bg-sky-50 text-sky-700"
          label={isToday ? "Today's Deliveries" : "Deliveries"}
          hint="From delivery orders"
          quantity={delivered}
          unit="cartons"
        />
        <StockCard
          icon={PackageCheck}
          tone="bg-emerald-50 text-emerald-700"
          label={isToday ? "Stock After Delivery (Today)" : "Stock After Delivery"}
          hint="Left in the warehouse"
          quantity={after}
          unit="bottles"
        />
      </div>
    </section>
  )
}

function StockCard({
  icon: Icon,
  tone,
  label,
  hint,
  quantity,
  unit,
}: {
  icon: typeof Package
  tone: string
  label: string
  hint: string
  quantity: Quantity
  /** The unit shown large; the other one goes underneath. */
  unit: keyof Quantity
}) {
  const other = unit === "bottles" ? "cartons" : "bottles"
  return (
    <div className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <span className={`rounded-xl p-3 ${tone}`}>
        <Icon className="h-6 w-6" />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-600">{label}</p>
        <p className="mt-1 text-2xl font-bold text-slate-900">
          {fmt(quantity[unit])} <span className="text-base font-semibold text-slate-500">{unit}</span>
        </p>
        <p className="mt-0.5 text-sm text-slate-500">
          = {fmt(quantity[other])} {other}
        </p>
        <p className="mt-2 text-xs text-slate-500">{hint}</p>
      </div>
    </div>
  )
}
