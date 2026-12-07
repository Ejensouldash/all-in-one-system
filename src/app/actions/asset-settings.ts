"use server"

import { AssetStatus } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { canManageAssetSettings, getAccessInfo } from "@/lib/access"
import { logUserAction } from "@/app/actions/audit"
import {
  isValidConditionColor,
  isValidConditionStatus,
} from "@/lib/asset-conditions-shared"

async function requireAssetSettingsAccess() {
  const access = await getAccessInfo()
  if (!access || !canManageAssetSettings(access)) {
    return null
  }
  return access
}

function revalidateAssetPages() {
  revalidatePath("/dashboard/assets")
  revalidatePath("/dashboard/assets/settings")
  revalidatePath("/dashboard/assets/list")
  revalidatePath("/dashboard/assets/new")
  revalidatePath("/dashboard/assets/qr")
}

// ============================================================================
// LOCATIONS
// ============================================================================

export async function createAssetLocation(rawName: string) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  const name = rawName.trim()
  if (!name) {
    return { success: false as const, error: "Location name is required." }
  }

  try {
    const existing = await prisma.location.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    })
    if (existing) {
      return { success: false as const, error: `Location "${existing.name}" already exists.` }
    }

    const location = await prisma.location.create({
      data: { name },
    })

    await logUserAction("Added Asset Location", `Created asset location "${location.name}"`)
    revalidateAssetPages()

    return { success: true as const, data: location }
  } catch (error) {
    console.error("Failed to create asset location:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to create location.",
    }
  }
}

export async function bulkCreateAssetLocations(rawText: string) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  if (lines.length === 0) {
    return { success: false as const, error: "Please enter at least one location name (one per line)." }
  }

  if (lines.length > 200) {
    return { success: false as const, error: "You can bulk add up to 200 locations at a time." }
  }

  try {
    const existingLocations = await prisma.location.findMany({
      select: { name: true },
    })
    const existingSet = new Set(existingLocations.map((l) => l.name.trim().toLowerCase()))

    const toCreate: string[] = []
    const skipped: string[] = []
    const seenInBatch = new Set<string>()

    for (const line of lines) {
      const normalized = line.toLowerCase()
      if (existingSet.has(normalized) || seenInBatch.has(normalized)) {
        skipped.push(line)
        continue
      }
      seenInBatch.add(normalized)
      toCreate.push(line)
    }

    if (toCreate.length > 0) {
      await prisma.$transaction(
        toCreate.map((name) => prisma.location.create({ data: { name } }))
      )

      await logUserAction(
        "Bulk Added Asset Locations",
        `Added ${toCreate.length} location(s): ${toCreate.slice(0, 10).join("; ")}${toCreate.length > 10 ? " ..." : ""}`
      )
      revalidateAssetPages()
    }

    return {
      success: true as const,
      created: toCreate,
      skipped,
    }
  } catch (error) {
    console.error("Failed to bulk create asset locations:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to bulk add locations.",
    }
  }
}

export async function updateAssetLocation(id: string, rawName: string) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  const name = rawName.trim()
  if (!name) {
    return { success: false as const, error: "Location name is required." }
  }

  try {
    const existing = await prisma.location.findUnique({ where: { id } })
    if (!existing) {
      return { success: false as const, error: "Location not found." }
    }

    const duplicate = await prisma.location.findFirst({
      where: {
        id: { not: id },
        name: { equals: name, mode: "insensitive" },
      },
    })
    if (duplicate) {
      return {
        success: false as const,
        error: `Another location named "${duplicate.name}" already exists. Use Reassign & Delete to merge them.`,
      }
    }

    const updated = await prisma.location.update({
      where: { id },
      data: { name },
    })

    await logUserAction(
      "Renamed Asset Location",
      `Renamed asset location "${existing.name}" to "${updated.name}"`
    )
    revalidateAssetPages()

    return { success: true as const, data: updated }
  } catch (error) {
    console.error("Failed to update asset location:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to update location.",
    }
  }
}

export async function deleteAssetLocation(id: string) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  try {
    const existing = await prisma.location.findUnique({ where: { id } })
    if (!existing) {
      return { success: false as const, error: "Location not found." }
    }

    const linkedCount = await prisma.asset.count({ where: { locationId: id } })
    if (linkedCount > 0) {
      return {
        success: false as const,
        error: `Cannot delete "${existing.name}" because ${linkedCount} asset(s) are currently assigned to it. Use Reassign & Delete instead.`,
      }
    }

    await prisma.location.delete({ where: { id } })
    await logUserAction("Deleted Asset Location", `Deleted unused asset location "${existing.name}"`)
    revalidateAssetPages()

    return { success: true as const }
  } catch (error) {
    console.error("Failed to delete asset location:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to delete location.",
    }
  }
}

export async function mergeAndDeleteAssetLocation(sourceId: string, targetId: string) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  if (!sourceId || !targetId || sourceId === targetId) {
    return { success: false as const, error: "Please select a different target location to reassign assets to." }
  }

  try {
    const [source, target] = await Promise.all([
      prisma.location.findUnique({ where: { id: sourceId } }),
      prisma.location.findUnique({ where: { id: targetId } }),
    ])

    if (!source) return { success: false as const, error: "Source location not found." }
    if (!target) return { success: false as const, error: "Target location not found." }

    const movedCount = await prisma.$transaction(async (tx) => {
      const updated = await tx.asset.updateMany({
        where: { locationId: sourceId },
        data: { locationId: targetId },
      })
      await tx.location.delete({ where: { id: sourceId } })
      return updated.count
    })

    await logUserAction(
      "Merged & Deleted Asset Location",
      `Reassigned ${movedCount} asset(s) from "${source.name}" to "${target.name}" and deleted "${source.name}"`
    )
    revalidateAssetPages()

    return { success: true as const, movedCount }
  } catch (error) {
    console.error("Failed to merge and delete asset location:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to reassign and delete location.",
    }
  }
}

// ============================================================================
// DEPARTMENTS
// ============================================================================

export async function createAssetDepartment(input: { name: string; code?: string | null }) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  const name = input.name.trim()
  const code = input.code?.trim() ? input.code.trim().toUpperCase() : null

  if (!name) {
    return { success: false as const, error: "Department name is required." }
  }

  if (code && code.length > 16) {
    return { success: false as const, error: "Department code must be 16 characters or fewer." }
  }

  try {
    const existingName = await prisma.department.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    })
    if (existingName) {
      return { success: false as const, error: `Department "${existingName.name}" already exists.` }
    }

    if (code) {
      const existingCode = await prisma.department.findFirst({
        where: { code: { equals: code, mode: "insensitive" } },
      })
      if (existingCode) {
        return {
          success: false as const,
          error: `Department code "${existingCode.code}" is already used by "${existingCode.name}".`,
        }
      }
    }

    const department = await prisma.department.create({
      data: { name, code },
    })

    await logUserAction(
      "Added Asset Department",
      `Created asset department "${department.name}"${department.code ? ` (${department.code})` : ""}`
    )
    revalidateAssetPages()

    return { success: true as const, data: department }
  } catch (error) {
    console.error("Failed to create asset department:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to create department.",
    }
  }
}

export async function updateAssetDepartment(
  id: string,
  input: { name: string; code?: string | null }
) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  const name = input.name.trim()
  const code = input.code?.trim() ? input.code.trim().toUpperCase() : null

  if (!name) {
    return { success: false as const, error: "Department name is required." }
  }

  if (code && code.length > 16) {
    return { success: false as const, error: "Department code must be 16 characters or fewer." }
  }

  try {
    const existing = await prisma.department.findUnique({ where: { id } })
    if (!existing) {
      return { success: false as const, error: "Department not found." }
    }

    const duplicateName = await prisma.department.findFirst({
      where: {
        id: { not: id },
        name: { equals: name, mode: "insensitive" },
      },
    })
    if (duplicateName) {
      return {
        success: false as const,
        error: `Another department named "${duplicateName.name}" already exists. Use Reassign & Delete to merge them.`,
      }
    }

    if (code) {
      const duplicateCode = await prisma.department.findFirst({
        where: {
          id: { not: id },
          code: { equals: code, mode: "insensitive" },
        },
      })
      if (duplicateCode) {
        return {
          success: false as const,
          error: `Department code "${duplicateCode.code}" is already assigned to "${duplicateCode.name}".`,
        }
      }
    }

    const updated = await prisma.department.update({
      where: { id },
      data: { name, code },
    })

    await logUserAction(
      "Updated Asset Department",
      `Updated asset department "${existing.name}" (${existing.code || "no code"}) to "${updated.name}" (${updated.code || "no code"})`
    )
    revalidateAssetPages()

    return { success: true as const, data: updated }
  } catch (error) {
    console.error("Failed to update asset department:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to update department.",
    }
  }
}

export async function deleteAssetDepartment(id: string) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  try {
    const existing = await prisma.department.findUnique({ where: { id } })
    if (!existing) {
      return { success: false as const, error: "Department not found." }
    }

    const linkedCount = await prisma.asset.count({ where: { departmentId: id } })
    if (linkedCount > 0) {
      return {
        success: false as const,
        error: `Cannot delete "${existing.name}" because ${linkedCount} asset(s) are currently assigned to it. Use Reassign & Delete instead.`,
      }
    }

    await prisma.department.delete({ where: { id } })
    await logUserAction("Deleted Asset Department", `Deleted unused asset department "${existing.name}"`)
    revalidateAssetPages()

    return { success: true as const }
  } catch (error) {
    console.error("Failed to delete asset department:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to delete department.",
    }
  }
}

export async function mergeAndDeleteAssetDepartment(sourceId: string, targetId: string) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  if (!sourceId || !targetId || sourceId === targetId) {
    return { success: false as const, error: "Please select a different target department to reassign assets to." }
  }

  try {
    const [source, target] = await Promise.all([
      prisma.department.findUnique({ where: { id: sourceId } }),
      prisma.department.findUnique({ where: { id: targetId } }),
    ])

    if (!source) return { success: false as const, error: "Source department not found." }
    if (!target) return { success: false as const, error: "Target department not found." }

    const movedCount = await prisma.$transaction(async (tx) => {
      const updated = await tx.asset.updateMany({
        where: { departmentId: sourceId },
        data: { departmentId: targetId },
      })
      await tx.department.delete({ where: { id: sourceId } })
      return updated.count
    })

    await logUserAction(
      "Merged & Deleted Asset Department",
      `Reassigned ${movedCount} asset(s) from "${source.name}" to "${target.name}" and deleted "${source.name}"`
    )
    revalidateAssetPages()

    return { success: true as const, movedCount }
  } catch (error) {
    console.error("Failed to merge and delete asset department:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to reassign and delete department.",
    }
  }
}

// ============================================================================
// CONDITIONS
// ============================================================================

export async function createAssetCondition(input: {
  name: string
  description?: string | null
  color: string
  mapsToStatus: string
  isDefault?: boolean
}) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  const name = input.name.trim()
  const description = input.description?.trim() || null

  if (!name) {
    return { success: false as const, error: "Condition name is required." }
  }
  if (!isValidConditionColor(input.color)) {
    return { success: false as const, error: "Invalid badge color selected." }
  }
  if (!isValidConditionStatus(input.mapsToStatus)) {
    return { success: false as const, error: "Invalid mapped asset status selected." }
  }

  try {
    const duplicate = await prisma.assetCondition.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    })
    if (duplicate) {
      return { success: false as const, error: `Condition "${duplicate.name}" already exists.` }
    }

    const maxSort = await prisma.assetCondition.aggregate({
      _max: { sortOrder: true },
    })
    const nextSortOrder = (maxSort._max.sortOrder ?? 0) + 1
    const isDefault = Boolean(input.isDefault)

    const created = await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.assetCondition.updateMany({
          where: { isDefault: true },
          data: { isDefault: false },
        })
      }

      return tx.assetCondition.create({
        data: {
          name,
          description,
          color: input.color,
          mapsToStatus: input.mapsToStatus as AssetStatus,
          sortOrder: nextSortOrder,
          isDefault,
        },
      })
    })

    await logUserAction(
      "Added Asset Condition",
      `Created asset condition "${created.name}" (color: ${created.color}, status: ${created.mapsToStatus})`
    )
    revalidateAssetPages()

    return { success: true as const, data: created }
  } catch (error) {
    console.error("Failed to create asset condition:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to create condition.",
    }
  }
}

export async function updateAssetCondition(
  id: string,
  input: {
    name: string
    description?: string | null
    color: string
    mapsToStatus: string
    isDefault?: boolean
  }
) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  const name = input.name.trim()
  const description = input.description?.trim() || null

  if (!name) {
    return { success: false as const, error: "Condition name is required." }
  }
  if (!isValidConditionColor(input.color)) {
    return { success: false as const, error: "Invalid badge color selected." }
  }
  if (!isValidConditionStatus(input.mapsToStatus)) {
    return { success: false as const, error: "Invalid mapped asset status selected." }
  }

  try {
    const existing = await prisma.assetCondition.findUnique({ where: { id } })
    if (!existing) {
      return { success: false as const, error: "Condition not found." }
    }

    const duplicate = await prisma.assetCondition.findFirst({
      where: {
        id: { not: id },
        name: { equals: name, mode: "insensitive" },
      },
    })
    if (duplicate) {
      return {
        success: false as const,
        error: `Another condition named "${duplicate.name}" already exists. Use Reassign & Delete to merge them.`,
      }
    }

    const isDefault = Boolean(input.isDefault)
    const nextStatus = input.mapsToStatus as AssetStatus

    const updated = await prisma.$transaction(async (tx) => {
      if (isDefault) {
        await tx.assetCondition.updateMany({
          where: { id: { not: id }, isDefault: true },
          data: { isDefault: false },
        })
      }

      const condition = await tx.assetCondition.update({
        where: { id },
        data: {
          name,
          description,
          color: input.color,
          mapsToStatus: nextStatus,
          isDefault: isDefault ? true : existing.isDefault,
        },
      })

      // Keep Asset.condition strings in sync when renamed
      if (existing.name !== name) {
        await tx.asset.updateMany({
          where: { condition: existing.name },
          data: { condition: name },
        })
      }

      return condition
    })

    await logUserAction(
      "Updated Asset Condition",
      `Updated asset condition "${existing.name}" to "${updated.name}" (color: ${updated.color}, status: ${updated.mapsToStatus})`
    )
    revalidateAssetPages()

    return { success: true as const, data: updated }
  } catch (error) {
    console.error("Failed to update asset condition:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to update condition.",
    }
  }
}

export async function deleteAssetCondition(id: string) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  try {
    const [existing, totalCount] = await Promise.all([
      prisma.assetCondition.findUnique({ where: { id } }),
      prisma.assetCondition.count(),
    ])

    if (!existing) {
      return { success: false as const, error: "Condition not found." }
    }

    if (totalCount <= 1) {
      return {
        success: false as const,
        error: "Cannot delete the last remaining asset condition.",
      }
    }

    const linkedCount = await prisma.asset.count({
      where: { condition: existing.name },
    })
    if (linkedCount > 0) {
      return {
        success: false as const,
        error: `Cannot delete "${existing.name}" because ${linkedCount} asset(s) currently use this condition. Use Reassign & Delete instead.`,
      }
    }

    await prisma.$transaction(async (tx) => {
      await tx.assetCondition.delete({ where: { id } })
      if (existing.isDefault) {
        const nextDefault = await tx.assetCondition.findFirst({
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        })
        if (nextDefault) {
          await tx.assetCondition.update({
            where: { id: nextDefault.id },
            data: { isDefault: true },
          })
        }
      }
    })

    await logUserAction("Deleted Asset Condition", `Deleted unused asset condition "${existing.name}"`)
    revalidateAssetPages()

    return { success: true as const }
  } catch (error) {
    console.error("Failed to delete asset condition:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to delete condition.",
    }
  }
}

export async function mergeAndDeleteAssetCondition(sourceId: string, targetId: string) {
  const access = await requireAssetSettingsAccess()
  if (!access) {
    return { success: false as const, error: "Unauthorized: Asset Settings permission is required." }
  }

  if (!sourceId || !targetId || sourceId === targetId) {
    return { success: false as const, error: "Please select a different target condition to reassign assets to." }
  }

  try {
    const [source, target] = await Promise.all([
      prisma.assetCondition.findUnique({ where: { id: sourceId } }),
      prisma.assetCondition.findUnique({ where: { id: targetId } }),
    ])

    if (!source) return { success: false as const, error: "Source condition not found." }
    if (!target) return { success: false as const, error: "Target condition not found." }

    const movedCount = await prisma.$transaction(async (tx) => {
      const updated = await tx.asset.updateMany({
        where: { condition: source.name },
        data: {
          condition: target.name,
          status: target.mapsToStatus,
        },
      })

      if (source.isDefault) {
        await tx.assetCondition.update({
          where: { id: targetId },
          data: { isDefault: true },
        })
      }

      await tx.assetCondition.delete({ where: { id: sourceId } })
      return updated.count
    })

    await logUserAction(
      "Merged & Deleted Asset Condition",
      `Reassigned ${movedCount} asset(s) from condition "${source.name}" to "${target.name}" and deleted "${source.name}"`
    )
    revalidateAssetPages()

    return { success: true as const, movedCount }
  } catch (error) {
    console.error("Failed to merge and delete asset condition:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to reassign and delete condition.",
    }
  }
}
