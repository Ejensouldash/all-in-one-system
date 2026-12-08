import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { canManageAssetSettings, getAccessInfo } from "@/lib/access"
import { getAssetConditions } from "@/lib/asset-conditions"
import { AssetSettingsClient } from "./AssetSettingsClient"

export const metadata = {
  title: "Asset Settings - BubblesO2 AIO System",
}

export default async function AssetSettingsPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canManageAssetSettings(access)) redirect("/dashboard/assets")

  const [locations, departments, conditions, conditionCounts] = await Promise.all([
    prisma.location.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { assets: true } } },
    }),
    prisma.department.findMany({
      orderBy: { name: "asc" },
      include: { _count: { select: { assets: true } } },
    }),
    getAssetConditions(),
    prisma.asset.groupBy({
      by: ["condition"],
      _count: { _all: true },
    }),
  ])

  const conditionCountMap = new Map<string, number>()
  for (const row of conditionCounts) {
    if (row.condition) {
      conditionCountMap.set(row.condition, row._count._all)
    }
  }

  return (
    <div className="p-4 md:p-6 max-w-6xl mx-auto animate-in fade-in duration-300 pb-12">
      <AssetSettingsClient
        initialLocations={locations.map((l) => ({
          id: l.id,
          name: l.name,
          assetCount: l._count.assets,
        }))}
        initialDepartments={departments.map((d) => ({
          id: d.id,
          name: d.name,
          code: d.code,
          assetCount: d._count.assets,
        }))}
        initialConditions={conditions.map((c) => ({
          ...c,
          assetCount: conditionCountMap.get(c.name) ?? 0,
        }))}
      />
    </div>
  )
}
