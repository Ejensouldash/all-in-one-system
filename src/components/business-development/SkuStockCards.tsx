import { Boxes } from "lucide-react"
import {
  stockBeforeDelivery,
  totalStock,
  type BottleSize,
  type StockDay,
} from "@/lib/business-development/warehouse-stock"

const fmt = (n: number) => n.toLocaleString("en-MY")

/** Live available stock per bottle size, from the same source as the Warehouse Dashboard. */
export function SkuStockCards({ days }: { days: StockDay[] }) {
  const today = days[days.length - 1]
  const before = stockBeforeDelivery(today)
  const sizes: { size: BottleSize; tone: string }[] = [
    { size: "425ml", tone: "bg-teal-50 text-teal-700" },
    { size: "800ml", tone: "bg-indigo-50 text-indigo-700" },
  ]
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {sizes.map(({ size, tone }) => {
        const q = totalStock(before, size)
        return (
          <div key={size} className="flex items-start gap-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
            <span className={`rounded-xl p-3 ${tone}`}>
              <Boxes className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-600">Stock Available ({size} SKU)</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {fmt(q.bottles)} <span className="text-base font-semibold text-slate-500">bottles</span>
              </p>
              <p className="mt-0.5 text-sm text-slate-500">= {fmt(q.cartons)} cartons</p>
              <p className="mt-2 text-xs text-slate-500">Before today&apos;s deliveries · Live</p>
            </div>
          </div>
        )
      })}
    </div>
  )
}
