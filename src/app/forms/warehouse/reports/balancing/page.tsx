import { redirect } from "next/navigation"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { getStockBalancingReport } from "@/lib/warehouse/balancing-report-service"
import { StockBalancingClient } from "@/components/warehouse/StockBalancingClient"

export const dynamic = "force-dynamic"

export const metadata = {
  title: "Warehouse Stock Balancing Ledger",
}

export default async function StockBalancingPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string
    year?: string
    sku?: string
    batch?: string
    category?: string
    q?: string
  }>
}) {
  const access = await getAccessInfo()
  if (!access) redirect("/login?callbackUrl=/forms/warehouse/reports/balancing")
  if (!hasAnyModule(access, ["WAREHOUSE"])) {
    redirect("/forms/warehouse/reports")
  }

  const sp = await searchParams
  const now = new Date()
  const month = Math.min(12, Math.max(1, Number(sp.month) || now.getMonth() + 1))
  const year = Math.min(2035, Math.max(2020, Number(sp.year) || now.getFullYear()))
  const sku = sp.sku || "ALL"
  const batchSearch = sp.batch || ""
  const category = sp.category || "ALL"
  const search = sp.q || ""

  const report = await getStockBalancingReport({
    month,
    year,
    sku,
    batchSearch,
    category,
    search,
  })

  return (
    <StockBalancingClient
      report={report}
      filters={{ month, year, sku, batchSearch, category, search }}
    />
  )
}
