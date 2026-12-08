import { AssetStatus } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import {
  DEFAULT_ASSET_CONDITIONS,
  type AssetConditionItem,
} from "@/lib/asset-conditions-shared"

export * from "@/lib/asset-conditions-shared"

export async function getAssetConditions(): Promise<AssetConditionItem[]> {
  try {
    let conditions = await prisma.assetCondition.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    })

    if (conditions.length === 0) {
      await prisma.assetCondition.createMany({
        data: DEFAULT_ASSET_CONDITIONS.map((c) => ({
          id: c.id,
          name: c.name,
          description: c.description,
          color: c.color,
          mapsToStatus: c.mapsToStatus as AssetStatus,
          sortOrder: c.sortOrder,
          isDefault: c.isDefault,
        })),
        skipDuplicates: true,
      })

      conditions = await prisma.assetCondition.findMany({
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      })
    }

    return conditions
  } catch (error) {
    console.error("Failed to fetch AssetCondition rows, using defaults:", error)
    return DEFAULT_ASSET_CONDITIONS
  }
}

export async function resolveAssetStatusForCondition(
  conditionName: string | null | undefined
): Promise<AssetStatus> {
  if (!conditionName) return AssetStatus.AVAILABLE
  const trimmed = conditionName.trim()
  if (!trimmed) return AssetStatus.AVAILABLE

  try {
    const matched = await prisma.assetCondition.findFirst({
      where: {
        name: { equals: trimmed, mode: "insensitive" },
      },
      select: { mapsToStatus: true },
    })

    if (matched) {
      return matched.mapsToStatus
    }
  } catch (error) {
    console.error("Failed to resolve condition status from DB:", error)
  }

  const lower = trimmed.toLowerCase()
  if (lower === "bad") return AssetStatus.MAINTENANCE
  if (lower === "unused") return AssetStatus.RETIRED
  return AssetStatus.AVAILABLE
}
