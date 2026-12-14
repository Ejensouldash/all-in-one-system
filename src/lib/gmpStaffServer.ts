import { unstable_cache, revalidateTag } from "next/cache"
import { prisma } from "@/lib/prisma"
import {
  GMP_STAFF_INITIALS,
  GMP_STAFF_NAMES,
  isAllowedGmpStaffName,
} from "@/lib/gmpStaff"

export const GMP_STAFF_CACHE_TAG = "gmp-staff"

export interface GmpStaffMemberRow {
  id: string
  name: string
  initial: string | null
  isActive: boolean
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface ActiveGmpStaffData {
  staffNames: string[]
  initialsByUpper: Record<string, string>
}

function buildDefaultInitialsByUpper(): Record<string, string> {
  const map: Record<string, string> = {}
  for (const name of GMP_STAFF_NAMES) {
    map[name.toUpperCase()] = GMP_STAFF_INITIALS[name]
  }
  return map
}

async function ensureGmpStaffSeededInternal() {
  const count = await prisma.gmpStaffMember.count()
  if (count > 0) return

  await prisma.gmpStaffMember.createMany({
    data: GMP_STAFF_NAMES.map((name, idx) => ({
      id: `gmp-staff-${String(idx + 1).padStart(2, "0")}`,
      name,
      initial: GMP_STAFF_INITIALS[name],
      isActive: true,
      sortOrder: idx + 1,
    })),
    skipDuplicates: true,
  })
}

async function fetchActiveGmpStaffDataFromDb(): Promise<ActiveGmpStaffData> {
  try {
    await ensureGmpStaffSeededInternal()
    const rows = await prisma.gmpStaffMember.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      select: { name: true, initial: true, isActive: true },
    })

    const staffNames = rows.filter((r) => r.isActive).map((r) => r.name)
    const initialsByUpper: Record<string, string> = buildDefaultInitialsByUpper()
    for (const r of rows) {
      if (r.initial && r.initial.trim()) {
        initialsByUpper[r.name.trim().toUpperCase()] = r.initial.trim().toUpperCase()
      }
    }

    return {
      staffNames: staffNames.length > 0 ? staffNames : [...GMP_STAFF_NAMES],
      initialsByUpper,
    }
  } catch (error) {
    console.error("Failed to fetch GmpStaffMember rows, falling back to defaults:", error)
    return {
      staffNames: [...GMP_STAFF_NAMES],
      initialsByUpper: buildDefaultInitialsByUpper(),
    }
  }
}

export const getActiveGmpStaffData = unstable_cache(
  fetchActiveGmpStaffDataFromDb,
  ["gmp-staff-active-v1"],
  {
    revalidate: 300,
    tags: [GMP_STAFF_CACHE_TAG],
  }
)

export async function getActiveGmpStaffNames(): Promise<string[]> {
  const data = await getActiveGmpStaffData()
  return data.staffNames
}

export async function getAllGmpStaffMembers(): Promise<GmpStaffMemberRow[]> {
  try {
    await ensureGmpStaffSeededInternal()
    const rows = await prisma.gmpStaffMember.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    })
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      initial: r.initial,
      isActive: r.isActive,
      sortOrder: r.sortOrder,
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }))
  } catch (error) {
    console.error("Failed to load all GmpStaffMember rows:", error)
    const now = new Date().toISOString()
    return GMP_STAFF_NAMES.map((name, idx) => ({
      id: `default-${idx + 1}`,
      name,
      initial: GMP_STAFF_INITIALS[name],
      isActive: true,
      sortOrder: idx + 1,
      createdAt: now,
      updatedAt: now,
    }))
  }
}

export async function isAllowedGmpStaffNameFromDb(
  value: string,
  existingLegacyValue?: string | null
): Promise<boolean> {
  const activeNames = await getActiveGmpStaffNames()
  return isAllowedGmpStaffName(value, existingLegacyValue, activeNames)
}

export function invalidateGmpStaffCache() {
  revalidateTag(GMP_STAFF_CACHE_TAG, { expire: 0 })
}
