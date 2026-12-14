"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { canManageGmpStaffSettings, getAccessInfo } from "@/lib/access"
import { logUserAction } from "@/app/actions/audit"
import { getGmpStaffInitial } from "@/lib/gmpStaff"
import { invalidateGmpStaffCache } from "@/lib/gmpStaffServer"

async function requireGmpStaffSettingsAccess() {
  const access = await getAccessInfo()
  if (!access || !canManageGmpStaffSettings(access)) {
    return null
  }
  return access
}

function revalidateGmpStaffConsumers() {
  invalidateGmpStaffCache()
  revalidatePath("/forms/maintenance", "layout")
  revalidatePath("/forms/maintenance/settings/staff")
  revalidatePath("/forms/maintenance/summary")
}

function normalizeInitial(rawInitial?: string | null, fallbackName?: string): string | null {
  const cleaned = (rawInitial || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 4)
  if (cleaned) return cleaned
  if (fallbackName) {
    const derived = getGmpStaffInitial(fallbackName).replace(/[^A-Z0-9]/g, "").slice(0, 4)
    return derived && derived !== "-" ? derived : null
  }
  return null
}

export async function createGmpStaffMember(input: { name: string; initial?: string | null }) {
  const access = await requireGmpStaffSettingsAccess()
  if (!access) {
    return {
      success: false as const,
      error: "Unauthorized: GMP Staff Name Settings permission is required.",
    }
  }

  const name = input.name.trim().replace(/\s+/g, " ")
  if (!name) {
    return { success: false as const, error: "Staff name is required." }
  }
  if (name.length > 80) {
    return { success: false as const, error: "Staff name must be 80 characters or fewer." }
  }

  const initial = normalizeInitial(input.initial, name)

  try {
    const existing = await prisma.gmpStaffMember.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    })
    if (existing) {
      return {
        success: false as const,
        error: `Staff name "${existing.name}" already exists${existing.isActive ? "" : " (currently inactive)"}.`,
      }
    }

    const maxSort = await prisma.gmpStaffMember.aggregate({
      _max: { sortOrder: true },
    })
    const nextSortOrder = (maxSort._max.sortOrder ?? 0) + 1

    const created = await prisma.gmpStaffMember.create({
      data: {
        name,
        initial,
        isActive: true,
        sortOrder: nextSortOrder,
      },
    })

    await logUserAction(
      "Added GMP Staff Name",
      `Added GMP dropdown staff "${created.name}"${created.initial ? ` (${created.initial})` : ""}`
    )
    revalidateGmpStaffConsumers()

    return {
      success: true as const,
      data: {
        ...created,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
    }
  } catch (error) {
    console.error("Failed to create GMP staff member:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to add staff name.",
    }
  }
}

export async function bulkCreateGmpStaffMembers(rawText: string) {
  const access = await requireGmpStaffSettingsAccess()
  if (!access) {
    return {
      success: false as const,
      error: "Unauthorized: GMP Staff Name Settings permission is required.",
    }
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim().replace(/\s+/g, " "))
    .filter(Boolean)

  if (lines.length === 0) {
    return { success: false as const, error: "Please enter at least one staff name (one per line)." }
  }
  if (lines.length > 100) {
    return { success: false as const, error: "You can bulk add up to 100 names at a time." }
  }

  try {
    const [existingRows, maxSort] = await Promise.all([
      prisma.gmpStaffMember.findMany({ select: { name: true } }),
      prisma.gmpStaffMember.aggregate({ _max: { sortOrder: true } }),
    ])

    const existingSet = new Set(existingRows.map((r) => r.name.trim().toLowerCase()))
    const seenInBatch = new Set<string>()
    const toCreate: string[] = []
    const skipped: string[] = []

    for (const line of lines) {
      const normalized = line.toLowerCase()
      if (line.length > 80 || existingSet.has(normalized) || seenInBatch.has(normalized)) {
        skipped.push(line)
        continue
      }
      seenInBatch.add(normalized)
      toCreate.push(line)
    }

    let nextOrder = (maxSort._max.sortOrder ?? 0) + 1

    if (toCreate.length > 0) {
      await prisma.$transaction(
        toCreate.map((name) =>
          prisma.gmpStaffMember.create({
            data: {
              name,
              initial: normalizeInitial(null, name),
              isActive: true,
              sortOrder: nextOrder++,
            },
          })
        )
      )

      await logUserAction(
        "Bulk Added GMP Staff Names",
        `Added ${toCreate.length} GMP staff name(s): ${toCreate.slice(0, 10).join(", ")}${toCreate.length > 10 ? " ..." : ""}`
      )
      revalidateGmpStaffConsumers()
    }

    return {
      success: true as const,
      created: toCreate,
      skipped,
    }
  } catch (error) {
    console.error("Failed to bulk create GMP staff members:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to bulk add staff names.",
    }
  }
}

export async function updateGmpStaffMember(
  id: string,
  input: { name: string; initial?: string | null; isActive?: boolean }
) {
  const access = await requireGmpStaffSettingsAccess()
  if (!access) {
    return {
      success: false as const,
      error: "Unauthorized: GMP Staff Name Settings permission is required.",
    }
  }

  const name = input.name.trim().replace(/\s+/g, " ")
  if (!name) {
    return { success: false as const, error: "Staff name is required." }
  }
  if (name.length > 80) {
    return { success: false as const, error: "Staff name must be 80 characters or fewer." }
  }

  const initial = normalizeInitial(input.initial, name)

  try {
    const existing = await prisma.gmpStaffMember.findUnique({ where: { id } })
    if (!existing) {
      return { success: false as const, error: "Staff member not found." }
    }

    const duplicate = await prisma.gmpStaffMember.findFirst({
      where: {
        id: { not: id },
        name: { equals: name, mode: "insensitive" },
      },
    })
    if (duplicate) {
      return {
        success: false as const,
        error: `Another staff entry named "${duplicate.name}" already exists.`,
      }
    }

    const nextActive = input.isActive !== undefined ? Boolean(input.isActive) : existing.isActive
    if (!nextActive && existing.isActive) {
      const activeCount = await prisma.gmpStaffMember.count({ where: { isActive: true } })
      if (activeCount <= 1) {
        return {
          success: false as const,
          error: "At least one active GMP staff name must remain in the dropdown list.",
        }
      }
    }

    const updated = await prisma.gmpStaffMember.update({
      where: { id },
      data: {
        name,
        initial,
        isActive: nextActive,
      },
    })

    await logUserAction(
      "Updated GMP Staff Name",
      `Updated GMP staff "${existing.name}" -> "${updated.name}" (initial: ${updated.initial || "-"}, active: ${updated.isActive})`
    )
    revalidateGmpStaffConsumers()

    return {
      success: true as const,
      data: {
        ...updated,
        createdAt: updated.createdAt.toISOString(),
        updatedAt: updated.updatedAt.toISOString(),
      },
    }
  } catch (error) {
    console.error("Failed to update GMP staff member:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to update staff name.",
    }
  }
}

export async function toggleGmpStaffMemberActive(id: string, isActive: boolean) {
  const access = await requireGmpStaffSettingsAccess()
  if (!access) {
    return {
      success: false as const,
      error: "Unauthorized: GMP Staff Name Settings permission is required.",
    }
  }

  try {
    const existing = await prisma.gmpStaffMember.findUnique({ where: { id } })
    if (!existing) {
      return { success: false as const, error: "Staff member not found." }
    }

    if (!isActive && existing.isActive) {
      const activeCount = await prisma.gmpStaffMember.count({ where: { isActive: true } })
      if (activeCount <= 1) {
        return {
          success: false as const,
          error: "At least one active GMP staff name must remain in the dropdown list.",
        }
      }
    }

    const updated = await prisma.gmpStaffMember.update({
      where: { id },
      data: { isActive },
    })

    await logUserAction(
      isActive ? "Activated GMP Staff Name" : "Deactivated GMP Staff Name",
      `${isActive ? "Activated" : "Deactivated"} GMP dropdown staff "${updated.name}"`
    )
    revalidateGmpStaffConsumers()

    return { success: true as const }
  } catch (error) {
    console.error("Failed to toggle GMP staff status:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to update staff status.",
    }
  }
}

export async function deleteGmpStaffMember(id: string) {
  const access = await requireGmpStaffSettingsAccess()
  if (!access) {
    return {
      success: false as const,
      error: "Unauthorized: GMP Staff Name Settings permission is required.",
    }
  }

  try {
    const existing = await prisma.gmpStaffMember.findUnique({ where: { id } })
    if (!existing) {
      return { success: false as const, error: "Staff member not found." }
    }

    if (existing.isActive) {
      const activeCount = await prisma.gmpStaffMember.count({ where: { isActive: true } })
      if (activeCount <= 1) {
        return {
          success: false as const,
          error: "Cannot delete the last active GMP staff name.",
        }
      }
    }

    await prisma.gmpStaffMember.delete({ where: { id } })
    await logUserAction("Deleted GMP Staff Name", `Removed GMP dropdown staff "${existing.name}"`)
    revalidateGmpStaffConsumers()

    return { success: true as const }
  } catch (error) {
    console.error("Failed to delete GMP staff member:", error)
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "Failed to delete staff name.",
    }
  }
}
