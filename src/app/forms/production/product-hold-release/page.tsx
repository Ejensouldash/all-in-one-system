import { redirect } from "next/navigation"
import { FlaskConical } from "lucide-react"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { getProductHoldReleaseData } from "@/lib/production/productHoldRelease"
import { ProductHoldReleaseClient } from "@/components/production/ProductHoldReleaseClient"
import { PRODUCT_LAB_STATUS_EDIT_MODULE } from "@/lib/production/productHoldReleaseTypes"

export const metadata = {
  title: "Product Release System | Production",
}

export default async function ProductHoldReleasePage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")

  if (!hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    redirect("/forms/production")
  }

  const data = await getProductHoldReleaseData({ sheet: "ALL", sort: "desc" })

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        <div className="mb-8">
          <div className="flex items-center space-x-4 mb-2">
            <FlaskConical className="h-10 w-10 text-sky-700" />
            <div>
              <h1 className="text-3xl sm:text-4xl font-black uppercase tracking-tighter text-gray-900">
                Product Release System
              </h1>
              <p className="font-bold text-gray-500 uppercase tracking-widest text-xs mt-1">
                Finished Goods • Product Release, Hold &amp; Lab COA Ledger
              </p>
            </div>
          </div>
        </div>

        <ProductHoldReleaseClient
          initialRows={data.allRows}
          initialKpi={data.kpi}
          availableWeeks={data.availableWeeks}
          availableMonths={data.availableMonths}
          canEditLabStatus={hasAnyModule(access, [PRODUCT_LAB_STATUS_EDIT_MODULE])}
        />
      </div>
    </div>
  )
}
