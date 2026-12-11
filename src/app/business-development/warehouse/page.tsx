import { redirect } from "next/navigation"
import { getAccessInfo } from "@/lib/access"
import { formatMalaysiaDate, formatMalaysiaDateTime, formatMalaysiaTime } from "@/lib/dateTime"
import { canViewBdDashboard } from "@/lib/business-development/access"
import { getWarehouseOverview } from "@/lib/business-development/warehouse-snapshot"
import { StockSnapshotCards } from "@/components/business-development/StockSnapshotCards"
import { WarehouseOverviewClient } from "./WarehouseOverviewClient"

export const metadata = {
  title: "Warehouse Dashboard — Business Development | Bubbles O2 AIO",
}

export default async function BdWarehousePage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canViewBdDashboard(access)) redirect("/dashboard")

  const { days, activity, batches, pendingOrders } = await getWarehouseOverview()

  return (
    <main className="mx-auto w-full max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Warehouse Dashboard</h1>
        <p className="mt-1 text-sm text-slate-500">
          Stock and deliveries for Business Development. Updated {formatMalaysiaDateTime(new Date(), false)}.
        </p>
      </header>

      <StockSnapshotCards days={days} />

      <WarehouseOverviewClient
        days={days}
        batches={batches}
        pendingOrders={pendingOrders}
        activity={activity.map(({ at, hasTime, ...a }) => ({
          ...a,
          date: formatMalaysiaDate(at),
          time: hasTime ? formatMalaysiaTime(at, false) : "",
        }))}
      />
    </main>
  )
}
