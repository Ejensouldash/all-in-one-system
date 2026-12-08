import { Suspense } from "react"
import { redirect } from "next/navigation"
import { FormsTabs } from "@/components/forms/FormsTabs"
import { getActiveInventory } from "@/app/actions/dailyReport"
import { ProductionStockClient } from "@/components/forms/ProductionStockClient"
import { TableBlockSkeleton } from "@/components/ui/PageSkeletons"
import { Package } from "lucide-react"
import { getAccessInfo, hasAnyModule } from "@/lib/access"

export const metadata = {
  title: "Production Stock",
}

async function AsyncProductionStock({ hasAdminAccess }: { hasAdminAccess: boolean }) {
  const inventory = await getActiveInventory()
  const storeroomBatches = inventory.data?.storeroomBatches || []
  const todayDOs = inventory.data?.todayDOs || []

  const allStock = [...storeroomBatches, ...todayDOs].map(item => ({
    ...item,
  }))

  return (
    <ProductionStockClient
      initialData={allStock}
      hasAdminAccess={hasAdminAccess}
    />
  )
}

export default async function ProductionStockPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")

  if (!hasAnyModule(access, ["PRODUCTION_STOCK"])) {
    // /forms re-routes the user to whichever section they DO have access to
    redirect("/forms")
  }

  const role = access.isSuperAdmin ? "SUPERADMIN" : access.role
  const modules = access.modules

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-8 animate-in fade-in duration-300 pb-12">
      <FormsTabs
        role={role}
        hasDatabaseAccess={role === "SUPERADMIN" || modules.includes("DATABASE_MANAGER")}
      />

      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black uppercase tracking-tight text-gray-900 flex items-center">
            <Package className="w-6 h-6 mr-3 text-amber-600" />
            Production Stock
          </h1>
          <p className="text-sm text-gray-500 mt-1 font-medium">Live inventory balances for raw materials inside Production.</p>
        </div>
      </div>

      <Suspense fallback={<div className="animate-pulse"><TableBlockSkeleton rows={6} /></div>}>
        <AsyncProductionStock
          hasAdminAccess={role === "SUPERADMIN" || modules.includes("PRODUCTION_STOCK")}
        />
      </Suspense>
    </div>
  )
}
