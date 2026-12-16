import { unstable_cache, revalidateTag } from "next/cache"
import { auth } from "@/auth"
import { prisma } from "@/lib/prisma"
import {
  DEFAULT_FMS_LOCATIONS,
  isFmsComplaintEditorEmail,
  type FmsLocationRow,
} from "@/lib/fms-locations-shared"

export * from "@/lib/fms-locations-shared"

export const FMS_LOCATIONS_CACHE_TAG = "fms-locations"

async function ensureFmsLocationsSeededInternal() {
  const count = await prisma.fmsLocation.count()
  if (count > 0) return

  await prisma.fmsLocation.createMany({
    data: DEFAULT_FMS_LOCATIONS.map((name, idx) => ({
      id: `fms-loc-${String(idx + 1).padStart(2, "0")}`,
      name,
      isActive: true,
      sortOrder: idx + 1,
    })),
    skipDuplicates: true,
  })
}

async function fetchActiveFmsLocationNamesFromDb(): Promise<string[]> {
  try {
    await ensureFmsLocationsSeededInternal()
    const rows = await prisma.fmsLocation.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { name: true },
    })

    const names = rows.map((r) => r.name.trim()).filter(Boolean)
    return names.length > 0 ? names : [...DEFAULT_FMS_LOCATIONS]
  } catch (error) {
    console.error("Failed to fetch FmsLocation rows, falling back to defaults:", error)
    return [...DEFAULT_FMS_LOCATIONS]
  }
}

export const getActiveFmsLocationNames = unstable_cache(
  fetchActiveFmsLocationNamesFromDb,
  ["fms-locations-active-v1"],
  {
    revalidate: 300,
    tags: [FMS_LOCATIONS_CACHE_TAG],
  }
)

export async function getAllFmsLocations(): Promise<FmsLocationRow[]> {
  try {
    await ensureFmsLocationsSeededInternal()
    const [rows, ticketCounts] = await Promise.all([
      prisma.fmsLocation.findMany({
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      }),
      prisma.maintenanceTicket.groupBy({
        by: ["location"],
        _count: { _all: true },
      }),
    ])

    const countByLower = new Map<string, number>()
    for (const tc of ticketCounts) {
      const key = tc.location.trim().toLowerCase()
      countByLower.set(key, (countByLower.get(key) || 0) + tc._count._all)
    }

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      isActive: r.isActive,
      sortOrder: r.sortOrder,
      ticketCount: countByLower.get(r.name.trim().toLowerCase()) || 0,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }))
  } catch (error) {
    console.error("Failed to load all FmsLocation rows:", error)
    const now = new Date().toISOString()
    return DEFAULT_FMS_LOCATIONS.map((name, idx) => ({
      id: `default-fms-loc-${idx + 1}`,
      name,
      isActive: true,
      sortOrder: idx + 1,
      ticketCount: 0,
      createdAt: now,
      updatedAt: now,
    }))
  }
}

export function invalidateFmsLocationsCache() {
  revalidateTag(FMS_LOCATIONS_CACHE_TAG, { expire: 0 })
}

export async function canCurrentUserEditFmsComplaint(): Promise<boolean> {
  const session = await auth()
  if (!session?.user?.id) return false

  try {
    const dbUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { email: true, password: true },
    })
    if (!dbUser || !dbUser.password || dbUser.password.startsWith("!DISABLED_")) {
      return false
    }
    return isFmsComplaintEditorEmail(dbUser.email)
  } catch (error) {
    console.error("canCurrentUserEditFmsComplaint error:", error)
    return false
  }
}
