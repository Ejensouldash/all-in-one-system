"use client"

import { useState } from "react"
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { stockBeforeDelivery, totalStock, type StockDay } from "@/lib/business-development/warehouse-stock"
import { ddmm, fmt } from "@/components/warehouse/dashboard/shared"

const SERIES = [
  { key: "onHand", label: "Stock on hand", color: "#0d9488" },
  { key: "afterDelivery", label: "After delivery", color: "#4f46e5" },
] as const

// Thousands, not millions: a week often moves by less than 1%, and "3.43M" twice in a row says nothing.
const axisNumber = (value: number) => (value < 10_000 ? fmt(value) : `${fmt(value / 1000)}K`)

export function StockTrend({ days }: { days: StockDay[] }) {
  const [range, setRange] = useState(7)
  const points = days.slice(-range).map((d) => ({
    date: ddmm(d.date),
    onHand: totalStock(stockBeforeDelivery(d)).bottles,
    afterDelivery: totalStock(d.afterDelivery).bottles,
  }))

  return (
    <section className="flex flex-col rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Stock Trend</h2>
          <p className="text-xs text-slate-500">Bottles in the warehouse, all products</p>
        </div>
        <select
          aria-label="Trend period"
          value={range}
          onChange={(e) => setRange(Number(e.target.value))}
          className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-700"
        >
          <option value={7}>Last 7 days</option>
          <option value={14}>Last 14 days</option>
          <option value={30}>Last 30 days</option>
        </select>
      </div>

      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        {SERIES.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
            {s.label}
          </li>
        ))}
      </ul>

      <div className="mt-3 h-64 min-h-64 flex-1">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 300, height: 256 }}>
          <LineChart data={points} margin={{ top: 8, right: 12, left: -4, bottom: 0 }}>
            <CartesianGrid stroke="#f1f5f9" vertical={false} />
            <XAxis
              dataKey="date"
              tick={{ fontSize: 11, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
              minTickGap={16}
            />
            <YAxis
              domain={["auto", "auto"]}
              tick={{ fontSize: 11, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
              tickFormatter={(value) => axisNumber(Number(value))}
              width={52}
            />
            <Tooltip
              cursor={{ stroke: "#cbd5e1" }}
              formatter={(value, name) => [
                `${fmt(Number(value))} bottles`,
                SERIES.find((s) => s.key === name)?.label ?? String(name),
              ]}
              contentStyle={{ borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 12, padding: "6px 10px" }}
            />
            {SERIES.map((s) => (
              <Line
                key={s.key}
                dataKey={s.key}
                stroke={s.color}
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                dot={range === 7 ? { r: 4, fill: s.color, stroke: "#fff", strokeWidth: 2 } : false}
                activeDot={{ r: 5, stroke: "#fff", strokeWidth: 2 }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </section>
  )
}
