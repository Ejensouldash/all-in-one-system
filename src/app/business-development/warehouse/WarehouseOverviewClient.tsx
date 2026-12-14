"use client"

import { useState } from "react"
import Image, { type StaticImageData } from "next/image"
import Link from "next/link"
import {
  ArrowRight,
  Boxes,
  CircleCheck,
  PackagePlus,
  RefreshCw,
  ShoppingCart,
  TriangleAlert,
  Truck,
  Undo2,
} from "lucide-react"
import { Drawer } from "@/components/warehouse/dashboard/Drawer"
import { formatSKU } from "@/lib/warehouse/format"
import {
  BOTTLE_SIZES,
  FULL_STOCK_CARTONS,
  isLowStock,
  LOW_STOCK_PERCENT,
  parseSku,
  stockPercent,
  stockTurnover,
  totalStock,
  type BottleSize,
  type StockDay,
} from "@/lib/business-development/warehouse-stock"
import type { StockBatch, WarehouseActivity } from "@/lib/business-development/warehouse-snapshot"
import { StockTrend } from "./StockTrend"
// Imported rather than linked by path: /assets needs a login, which the image resizer does not have.
import bottle425 from "../../../../public/assets/products/bottle-425ml.webp"
import bottle800 from "../../../../public/assets/products/bottle-800ml.webp"

type ActivityRow = Omit<WarehouseActivity, "at" | "hasTime"> & { date: string; time: string }

const fmt = (n: number) => n.toLocaleString("en-MY")

const PRODUCT_IMAGES: Record<BottleSize, StaticImageData> = {
  "425ml": bottle425,
  "800ml": bottle800,
}

const ACTIVITY_KINDS = {
  DELIVERY: { label: "Delivery", icon: Truck, tone: "bg-sky-50 text-sky-700" },
  STOCK_IN: { label: "Stock in", icon: PackagePlus, tone: "bg-emerald-50 text-emerald-700" },
  RETURN: { label: "Return", icon: Undo2, tone: "bg-amber-50 text-amber-800" },
} as const

export function WarehouseOverviewClient({
  days,
  activity,
  batches,
  pendingOrders,
}: {
  days: StockDay[]
  activity: ActivityRow[]
  batches: StockBatch[]
  pendingOrders: number
}) {
  const [panel, setPanel] = useState<"ACTIVITY" | "STOCK" | null>(null)
  const today = days[days.length - 1]
  const month = today.date.slice(0, 7)
  const deliveredThisMonth = days
    .filter((d) => d.date.startsWith(month))
    .reduce((sum, d) => sum + totalStock(d.delivered).cartons, 0)
  const turnover = stockTurnover(days)
  const sizes = BOTTLE_SIZES.map((size) => ({ size, stock: totalStock(today.afterDelivery, size) }))

  return (
    <>
      <div className="grid gap-6 xl:grid-cols-2">
        <StockTrend days={days} />

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Stock by Product</h2>
          <p className="text-xs text-slate-500">
            Left after today&apos;s deliveries. Full is {fmt(FULL_STOCK_CARTONS)} cartons per size.
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {sizes.map(({ size, stock }) => (
              <ProductCard key={size} size={size} cartons={stock.cartons} bottles={stock.bottles} />
            ))}
          </div>
        </section>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-2 xl:grid-cols-[1.5fr_1fr_1fr]">
        <section className="rounded-xl border border-slate-200 bg-white shadow-sm lg:col-span-2 xl:col-span-1">
          <div className="flex items-center justify-between px-5 pt-5">
            <h2 className="text-base font-bold text-slate-900">Recent Warehouse Activity</h2>
            {activity.length > 5 && (
              <PanelButton onClick={() => setPanel("ACTIVITY")}>View All</PanelButton>
            )}
          </div>
          <ActivityList rows={activity.slice(0, 5)} className="px-5 pb-3 pt-2" />
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">Stock Alert</h2>
            <PanelButton onClick={() => setPanel("STOCK")}>View Details</PanelButton>
          </div>
          <ul className="mt-3 space-y-2">
            {sizes.map(({ size, stock }) => {
              const low = isLowStock(stock.cartons)
              const Icon = low ? TriangleAlert : CircleCheck
              return (
                <li
                  key={size}
                  className={`flex items-center gap-3 rounded-lg px-3 py-2.5 ${low ? "bg-rose-50" : "bg-slate-50"}`}
                >
                  <Icon className={`h-5 w-5 shrink-0 ${low ? "text-rose-600" : "text-emerald-600"}`} />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900">{size}</p>
                    <p className="text-xs text-slate-600">
                      {low ? `Below ${LOW_STOCK_PERCENT}%` : `${stockPercent(stock.cartons)}% of full`} ·{" "}
                      {fmt(stock.bottles)} bottles
                    </p>
                  </div>
                  <span className={`text-xs font-bold ${low ? "text-rose-700" : "text-emerald-700"}`}>
                    {low ? "Low stock" : "Enough"}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Quick Summary</h2>
          <dl className="mt-3 divide-y divide-slate-100 text-sm">
            <SummaryLine icon={Boxes} label="Total stock" value={fmt(totalStock(today.afterDelivery).cartons)} unit="cartons" />
            <SummaryLine icon={Truck} label="Delivered this month" value={fmt(deliveredThisMonth)} unit="cartons" />
            <SummaryLine
              icon={ShoppingCart}
              label={
                <Link href="/business-development/tracking" className="hover:text-teal-700 hover:underline">
                  Pending orders
                </Link>
              }
              value={fmt(pendingOrders)}
              unit="POs"
            />
            <SummaryLine
              icon={RefreshCw}
              label={`Stock turnover, ${days.length} days`}
              value={turnover === null ? "-" : `${turnover.toFixed(turnover < 1 ? 2 : 1)}x`}
            />
          </dl>
        </section>
      </div>

      <Drawer
        open={panel === "ACTIVITY"}
        title="Warehouse Activity"
        subtitle={`Latest ${activity.length} movements`}
        onClose={() => setPanel(null)}
      >
        <ActivityList rows={activity} />
      </Drawer>
      <Drawer
        open={panel === "STOCK"}
        title="Stock Details"
        subtitle="Cartons left in each batch"
        onClose={() => setPanel(null)}
      >
        <StockDetails batches={batches} />
      </Drawer>
    </>
  )
}

/** The product photo with water up to the stock level: 65% full shows water at 65% of the picture. */
function ProductCard({ size, cartons, bottles }: { size: BottleSize; cartons: number; bottles: number }) {
  const percent = stockPercent(cartons)
  const low = isLowStock(cartons)
  return (
    <div className="overflow-hidden rounded-xl border border-teal-100 bg-[#a3dade]">
      <div className="relative aspect-[3/2] overflow-hidden">
        <Image
          src={PRODUCT_IMAGES[size]}
          alt={`Bubbles O2 ${size} bottle and carton`}
          fill
          sizes="(min-width: 1280px) 320px, (min-width: 640px) 45vw, 90vw"
          className="scale-125 object-cover"
        />
        <div
          className="absolute inset-x-0 bottom-0 overflow-hidden mix-blend-multiply transition-[height] duration-700"
          style={{ height: `${percent}%` }}
          aria-hidden
        >
          <svg
            viewBox="0 0 1200 24"
            preserveAspectRatio="none"
            className="stock-water absolute left-0 top-0 h-3 w-[200%] fill-teal-400/40"
          >
            <path d="M0 12 Q75 0 150 12 T300 12 T450 12 T600 12 T750 12 T900 12 T1050 12 T1200 12 V24 H0 Z" />
          </svg>
          <div className="absolute inset-x-0 bottom-0 top-3 bg-teal-400/40" />
        </div>
      </div>
      <div className="bg-white p-4">
        <h3 className="text-sm font-bold text-teal-800">{size}</h3>
        <p className="mt-1 text-xs text-slate-500">Available stock</p>
        <p className="text-xl font-bold text-slate-900">
          {fmt(bottles)} <span className="text-sm font-semibold text-slate-500">bottles</span>
        </p>
        <p className="text-sm text-slate-500">= {fmt(cartons)} cartons</p>
        <div className="mt-3 flex items-center gap-3">
          <div
            role="meter"
            aria-label={`${size} stock level`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className={`h-2 flex-1 overflow-hidden rounded-full ${low ? "bg-rose-100" : "bg-teal-100"}`}
          >
            <div className={`h-full rounded-full ${low ? "bg-rose-600" : "bg-teal-600"}`} style={{ width: `${percent}%` }} />
          </div>
          <span className="text-sm font-semibold text-slate-700">{percent}%</span>
        </div>
      </div>
    </div>
  )
}

function ActivityList({ rows, className = "" }: { rows: ActivityRow[]; className?: string }) {
  if (rows.length === 0) {
    return <p className={`py-8 text-center text-sm text-slate-500 ${className}`}>No stock movements yet.</p>
  }
  return (
    <ul className={`divide-y divide-slate-100 ${className}`}>
      {rows.map((row) => {
        const kind = ACTIVITY_KINDS[row.kind]
        const Icon = kind.icon
        return (
          <li key={`${row.kind}-${row.id}`} className="flex items-start gap-3 py-3">
            <span className={`mt-0.5 rounded-lg p-1.5 ${kind.tone}`}>
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="break-words text-sm text-slate-800">
                <span className="font-semibold">{kind.label}</span> · {row.details}
              </p>
              <p className="text-xs text-slate-500">
                {row.date}
                {row.time && `, ${row.time}`} · {row.by}
              </p>
            </div>
            <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-900">
              {row.kind === "DELIVERY" ? "-" : "+"}
              {fmt(row.cartons)} <span className="font-normal text-slate-500">ctn</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function StockDetails({ batches }: { batches: StockBatch[] }) {
  const bySku = new Map<string, StockBatch[]>()
  for (const batch of batches) bySku.set(batch.sku, [...(bySku.get(batch.sku) ?? []), batch])
  if (bySku.size === 0) return <p className="py-8 text-center text-sm text-slate-500">No stock in the warehouse.</p>

  return (
    <div className="space-y-5">
      {[...bySku].map(([sku, list]) => {
        const cartons = list.reduce((sum, b) => sum + b.cartons, 0)
        return (
          <section key={sku}>
            <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 pb-2">
              <h3 className="text-sm font-bold text-slate-900">{formatSKU(sku)}</h3>
              <p className="text-right text-xs text-slate-500">
                <span className="text-sm font-semibold text-slate-900">{fmt(cartons)} cartons</span>
                <span className="block">{fmt(cartons * parseSku(sku).bottlesPerCarton)} bottles</span>
              </p>
            </div>
            <ul className="divide-y divide-slate-50 text-sm">
              {list.map((b) => (
                <li key={b.batchNumber} className="flex justify-between gap-3 py-1.5 text-slate-600">
                  <span className="break-all">{b.batchNumber}</span>
                  <span className="shrink-0 tabular-nums text-slate-900">{fmt(b.cartons)}</span>
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function PanelButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline"
    >
      {children} <ArrowRight className="h-4 w-4" />
    </button>
  )
}

function SummaryLine({
  icon: Icon,
  label,
  value,
  unit,
}: {
  icon: typeof Boxes
  label: React.ReactNode
  value: string
  unit?: string
}) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <dt className="flex flex-1 items-center gap-2.5 text-slate-600">
        <Icon className="h-4 w-4 text-slate-400" aria-hidden />
        {label}
      </dt>
      <dd className="text-right font-semibold text-slate-900">
        {value} {unit && <span className="font-normal text-slate-500">{unit}</span>}
      </dd>
    </div>
  )
}
