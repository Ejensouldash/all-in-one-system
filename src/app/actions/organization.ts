"use server"

import { prisma } from "@/lib/prisma"
import { auth } from "@/auth"
import { revalidatePath } from "next/cache"
import { logUserAction } from "@/app/actions/audit"
import {
  FMS_OTHER_LOCATION,
  invalidateFmsLocationsCache,
} from "@/lib/fms-locations"

function revalidateFmsLocationConsumers() {
  invalidateFmsLocationsCache()
  revalidatePath("/organization")
  revalidatePath("/forms/maintenance/tickets")
  revalidatePath("/forms/maintenance/tickets/new")
  revalidatePath("/forms/maintenance/tickets/service-requests")
  revalidatePath("/public/maintenance/request")
}

export async function createBranch(formData: FormData) {
  const session = await auth()
  if (session?.user.role !== "SUPERADMIN") return { success: false, error: "Unauthorized" }

  const name = formData.get("name") as string
  const location = formData.get("location") as string

  if (!name) return { success: false, error: "Branch name is required" }

  try {
    await prisma.branch.create({ data: { name, location: location || null } })
    revalidatePath("/organization")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function deleteBranch(id: string) {
  const session = await auth()
  if (session?.user.role !== "SUPERADMIN") return { success: false, error: "Unauthorized" }

  try {
    // STRICT Option A: Prevent deletion if linked data exists
    const linkedUnits = await prisma.unit.count({ where: { branchId: id } })
    const linkedUsers = await prisma.user.count({ where: { branchId: id } })

    if (linkedUnits > 0 || linkedUsers > 0) {
      return { success: false, error: `Cannot delete branch. It has ${linkedUnits} units and ${linkedUsers} users assigned to it.` }
    }

    await prisma.branch.delete({ where: { id } })
    revalidatePath("/organization")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function createUnit(formData: FormData) {
  const session = await auth()
  if (session?.user.role !== "SUPERADMIN") return { success: false, error: "Unauthorized" }

  const name = formData.get("name") as string
  const branchId = formData.get("branchId") as string

  if (!name || !branchId) return { success: false, error: "Unit name and Branch are required" }

  try {
    await prisma.unit.create({ data: { name, branchId } })
    revalidatePath("/organization")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function deleteUnit(id: string) {
  const session = await auth()
  if (session?.user.role !== "SUPERADMIN") return { success: false, error: "Unauthorized" }

  try {
    // STRICT Option A: Prevent deletion if linked data exists
    const linkedUsers = await prisma.user.count({ where: { unitId: id } })
    const linkedTickets = await prisma.ticket.count({ where: { unitId: id } })
    const linkedAssets = 0 // Legacy check removed

    if (linkedUsers > 0 || linkedTickets > 0 || linkedAssets > 0) {
      return { success: false, error: `Cannot delete unit. It has ${linkedUsers} users, ${linkedTickets} tickets, and ${linkedAssets} assets linked to it.` }
    }

    await prisma.unit.delete({ where: { id } })
    revalidatePath("/organization")
    return { success: true }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function createFmsLocation(formData: FormData) {
  const session = await auth()
  if (session?.user.role !== "SUPERADMIN") {
    return { success: false, error: "Unauthorized" }
  }

  const rawName = (formData.get("name") as string) || ""
  const name = rawName.trim().replace(/\s+/g, " ")

  if (!name) {
    return { success: false, error: "Location name is required." }
  }
  if (name.length > 150) {
    return { success: false, error: "Location name must be 150 characters or fewer." }
  }
  if (name.toLowerCase() === FMS_OTHER_LOCATION.toLowerCase()) {
    return {
      success: false,
      error: `"${FMS_OTHER_LOCATION}" is already provided automatically as the fallback option.`,
    }
  }

  try {
    const existing = await prisma.fmsLocation.findFirst({
      where: { name: { equals: name, mode: "insensitive" } },
    })
    if (existing) {
      return {
        success: false,
        error: `FMS location "${existing.name}" already exists${existing.isActive ? "" : " (currently inactive)"}.`,
      }
    }

    const maxSort = await prisma.fmsLocation.aggregate({
      _max: { sortOrder: true },
    })
    const nextSortOrder = (maxSort._max.sortOrder ?? 0) + 1

    const created = await prisma.fmsLocation.create({
      data: {
        name,
        isActive: true,
        sortOrder: nextSortOrder,
      },
    })

    await logUserAction("Added FMS Location", `Added FMS plant location "${created.name}"`)
    revalidateFmsLocationConsumers()
    return { success: true }
  } catch (error: any) {
    console.error("createFmsLocation error:", error)
    return { success: false, error: error.message || "Failed to create FMS location." }
  }
}

export async function updateFmsLocation(
  id: string,
  input: { name?: string; isActive?: boolean }
) {
  const session = await auth()
  if (session?.user.role !== "SUPERADMIN") {
    return { success: false, error: "Unauthorized" }
  }

  try {
    const existing = await prisma.fmsLocation.findUnique({ where: { id } })
    if (!existing) {
      return { success: false, error: "FMS location not found." }
    }

    const dataToUpdate: { name?: string; isActive?: boolean } = {}
    const auditParts: string[] = []

    if (input.name !== undefined) {
      const normalized = input.name.trim().replace(/\s+/g, " ")
      if (!normalized) {
        return { success: false, error: "Location name cannot be empty." }
      }
      if (normalized.length > 150) {
        return { success: false, error: "Location name must be 150 characters or fewer." }
      }
      if (normalized.toLowerCase() === FMS_OTHER_LOCATION.toLowerCase()) {
        return {
          success: false,
          error: `"${FMS_OTHER_LOCATION}" is reserved as the automatic fallback option.`,
        }
      }

      const duplicate = await prisma.fmsLocation.findFirst({
        where: {
          id: { not: id },
          name: { equals: normalized, mode: "insensitive" },
        },
      })
      if (duplicate) {
        return {
          success: false,
          error: `Another FMS location named "${duplicate.name}" already exists.`,
        }
      }

      if (normalized !== existing.name) {
        dataToUpdate.name = normalized
        auditParts.push(`renamed "${existing.name}" -> "${normalized}"`)
      }
    }

    if (input.isActive !== undefined && input.isActive !== existing.isActive) {
      if (!input.isActive) {
        const activeCount = await prisma.fmsLocation.count({
          where: { isActive: true, id: { not: id } },
        })
        if (activeCount === 0) {
          return {
            success: false,
            error: "At least one FMS location must remain active.",
          }
        }
      }
      dataToUpdate.isActive = input.isActive
      auditParts.push(`${input.isActive ? "activated" : "deactivated"} "${existing.name}"`)
    }

    if (Object.keys(dataToUpdate).length === 0) {
      return { success: true }
    }

    await prisma.fmsLocation.update({
      where: { id },
      data: dataToUpdate,
    })

    await logUserAction("Updated FMS Location", `Updated FMS location: ${auditParts.join(", ")}`)
    revalidateFmsLocationConsumers()
    return { success: true }
  } catch (error: any) {
    console.error("updateFmsLocation error:", error)
    return { success: false, error: error.message || "Failed to update FMS location." }
  }
}

export async function deleteFmsLocation(id: string) {
  const session = await auth()
  if (session?.user.role !== "SUPERADMIN") {
    return { success: false, error: "Unauthorized" }
  }

  try {
    const existing = await prisma.fmsLocation.findUnique({ where: { id } })
    if (!existing) {
      return { success: false, error: "FMS location not found." }
    }

    const remainingActive = await prisma.fmsLocation.count({
      where: { isActive: true, id: { not: id } },
    })
    if (existing.isActive && remainingActive === 0) {
      return {
        success: false,
        error: "Cannot delete the last active FMS location. Add or activate another location first.",
      }
    }

    await prisma.fmsLocation.delete({ where: { id } })
    await logUserAction("Deleted FMS Location", `Deleted FMS plant location "${existing.name}"`)
    revalidateFmsLocationConsumers()
    return { success: true }
  } catch (error: any) {
    console.error("deleteFmsLocation error:", error)
    return { success: false, error: error.message || "Failed to delete FMS location." }
  }
}

