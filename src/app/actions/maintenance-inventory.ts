"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { logUserAction } from "./audit"
import { uploadMaintenanceItemPhoto } from "@/lib/maintenance-r2"
import { fetchMaintenanceStockReport } from "@/lib/maintenance-inventory-report"

export async function getMaintenanceItems() {
  try {
    const items = await prisma.maintenanceItem.findMany({
      orderBy: { name: "asc" }
    })
    return { success: true, data: items }
  } catch (error: any) {
    console.error("Failed to fetch maintenance items:", error)
    return { success: false, error: error.message }
  }
}

export async function addMaintenanceStock(data: {
  itemId: string | null
  name: string
  brand?: string | null
  quantity: number
  totalPrice?: number | null
  unit: string
  handledBy: string
  remarks?: string
  location?: string
  department?: string
  imageUrl?: string | null
}) {
  try {
    if (!data.quantity || data.quantity <= 0) {
      return { success: false, error: "Quantity must be greater than zero." }
    }

    const hasTotalPrice = data.totalPrice !== undefined && data.totalPrice !== null
    if (hasTotalPrice && (typeof data.totalPrice !== "number" || Number.isNaN(data.totalPrice) || data.totalPrice < 0)) {
      return { success: false, error: "Total price must be RM 0.00 or greater." }
    }

    const normalizedTotalPrice = hasTotalPrice ? data.totalPrice! : null
    const calculatedUnitPrice =
      normalizedTotalPrice !== null
        ? Number((normalizedTotalPrice / data.quantity).toFixed(4))
        : null
    const departmentVal = (data.department || "BOS").trim().toUpperCase()
    const brandUpper = data.brand?.trim().toUpperCase() || null

    const result = await prisma.$transaction(async (tx) => {
      let item;
      let isNew = false;
      let finalUnitPrice = calculatedUnitPrice ?? 0;

      if (data.itemId) {
        const existingItem = await tx.maintenanceItem.findUnique({
          where: { id: data.itemId }
        })

        if (!existingItem) {
          throw new Error("Item not found.")
        }

        // Calculate Weighted Moving Average Unit Price when a positive total price is provided.
        // If total price is omitted or RM 0.00, preserve the existing item's unit price.
        if (normalizedTotalPrice !== null && normalizedTotalPrice > 0) {
          if (existingItem.quantity > 0 && existingItem.pricePerUnit > 0) {
            const currentTotalValue = existingItem.quantity * existingItem.pricePerUnit
            const combinedTotalValue = currentTotalValue + normalizedTotalPrice
            const combinedQuantity = existingItem.quantity + data.quantity
            finalUnitPrice = Number((combinedTotalValue / combinedQuantity).toFixed(4))
          } else {
            finalUnitPrice = calculatedUnitPrice!
          }
        } else {
          finalUnitPrice = existingItem.pricePerUnit
        }

        // Increment existing item and update unit price (and image/department/brand if provided)
        const updateData: any = {
          quantity: { increment: data.quantity },
        }
        if (normalizedTotalPrice !== null && normalizedTotalPrice > 0) {
          updateData.pricePerUnit = finalUnitPrice
        }
        if (data.department) {
          updateData.department = departmentVal
        }
        if (brandUpper) {
          updateData.brand = brandUpper
        }
        if (data.imageUrl) {
          updateData.imageUrl = data.imageUrl
        }

        item = await tx.maintenanceItem.update({
          where: { id: data.itemId },
          data: updateData
        })
      } else {
        // Create new item (check uniqueness first) - standardizing to UPPERCASE
        const normalizedName = data.name.trim().toUpperCase()
        const locationVal = data.location || "Pedas"
        const existing = await tx.maintenanceItem.findUnique({
          where: {
            name_location: {
              name: normalizedName,
              location: locationVal
            }
          }
        })

        if (existing) {
          throw new Error(`Item with name "${normalizedName}" already exists in location "${locationVal}". Please select it from the list instead.`)
        }

        finalUnitPrice = calculatedUnitPrice ?? 0
        item = await tx.maintenanceItem.create({
          data: {
            name: normalizedName,
            brand: brandUpper,
            location: locationVal,
            department: departmentVal,
            quantity: data.quantity,
            unit: data.unit || "pcs",
            pricePerUnit: finalUnitPrice,
            imageUrl: data.imageUrl || null
          }
        })
        isNew = true;
      }

      // Create Stock Log with price details and department
      await tx.maintenanceStockLog.create({
        data: {
          itemId: item.id,
          type: "IN",
          quantity: data.quantity,
          totalPrice: normalizedTotalPrice,
          pricePerUnit: calculatedUnitPrice,
          department: item.department || departmentVal,
          handledBy: data.handledBy,
          remarks: data.remarks || null
        }
      })

      return { item, isNew, unitPrice: finalUnitPrice, batchUnitPrice: calculatedUnitPrice }
    })

    revalidatePath("/forms/maintenance/dashboard")
    revalidatePath("/forms/maintenance/assets")

    // Log the user activity
    if (result.isNew) {
      const priceDetails =
        normalizedTotalPrice !== null
          ? ` at RM ${normalizedTotalPrice.toFixed(2)} (Unit Price: RM ${result.unitPrice.toFixed(2)}/${result.item.unit})`
          : " (Price not provided)"
      await logUserAction(
        "Registered Maintenance Item",
        `Created new item: ${result.item.name} (${result.item.location}) with initial quantity of ${data.quantity} ${result.item.unit}${priceDetails}. Handled by: ${data.handledBy}. Remarks: ${data.remarks || "-"}`
      )
    } else {
      const priceDetails =
        normalizedTotalPrice !== null
          ? ` at RM ${normalizedTotalPrice.toFixed(2)} (Batch: RM ${(result.batchUnitPrice ?? 0).toFixed(2)}/${result.item.unit}, New Avg Unit Price: RM ${result.unitPrice.toFixed(2)}/${result.item.unit})`
          : " (Price not provided)"
      await logUserAction(
        "Added Maintenance Stock",
        `Added ${data.quantity} ${result.item.unit} to item: ${result.item.name} (${result.item.location})${priceDetails}. Handled by: ${data.handledBy}. Remarks: ${data.remarks || "-"}`
      )
    }

    return { success: true, data: result.item }
  } catch (error: any) {
    console.error("Failed to add maintenance stock:", error)
    return { success: false, error: error.message }
  }
}

export async function withdrawMaintenanceStock(data: {
  itemId: string
  quantity: number
  handledBy: string
  remarks?: string
}) {
  try {
    if (data.quantity <= 0) {
      return { success: false, error: "Quantity must be greater than zero." }
    }

    const result = await prisma.$transaction(async (tx) => {
      const item = await tx.maintenanceItem.findUnique({
        where: { id: data.itemId }
      })

      if (!item) {
        throw new Error("Item not found.")
      }

      if (item.quantity < data.quantity) {
        throw new Error(`Insufficient stock. Available: ${item.quantity} ${item.unit}, requested: ${data.quantity} ${item.unit}.`)
      }

      // Decrement existing item
      const updatedItem = await tx.maintenanceItem.update({
        where: { id: data.itemId },
        data: {
          quantity: { decrement: data.quantity }
        }
      })

      // Create Stock Log
      const withdrawalTotal = Number((item.pricePerUnit * data.quantity).toFixed(2))
      await tx.maintenanceStockLog.create({
        data: {
          itemId: item.id,
          type: "OUT",
          quantity: data.quantity,
          pricePerUnit: item.pricePerUnit,
          totalPrice: withdrawalTotal,
          department: item.department || "BOS",
          handledBy: data.handledBy,
          remarks: data.remarks || null
        }
      })

      return updatedItem
    })

    revalidatePath("/forms/maintenance/dashboard")

    // Log the user activity
    await logUserAction(
      "Withdrew Maintenance Stock",
      `Withdrew ${data.quantity} ${result.unit} from item: ${result.name} (${result.location}). Handled by: ${data.handledBy}. Remarks: ${data.remarks || "-"}`
    )

    return { success: true, data: result }
  } catch (error: any) {
    console.error("Failed to withdraw maintenance stock:", error)
    return { success: false, error: error.message }
  }
}

export async function getMaintenanceStockReport(filters: {
  startDate?: string
  endDate?: string
  department?: string
  departments?: string[]
}) {
  try {
    const logs = await fetchMaintenanceStockReport(filters)
    return { success: true, data: logs }
  } catch (error: unknown) {
    console.error("Failed to fetch maintenance stock report:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to fetch maintenance stock report.",
    }
  }
}

export async function deleteMaintenanceItem(itemId: string) {
  try {
    const item = await prisma.maintenanceItem.findUnique({
      where: { id: itemId }
    })

    if (!item) {
      return { success: false, error: "Item not found." }
    }

    await prisma.maintenanceItem.delete({
      where: { id: itemId }
    })

    revalidatePath("/forms/maintenance/dashboard")

    // Log the user activity
    await logUserAction(
      "Deleted Maintenance Item",
      `Deleted item: ${item.name} (${item.location}).`
    )

    return { success: true }
  } catch (error: any) {
    console.error("Failed to delete maintenance item:", error)
    return { success: false, error: error.message }
  }
}

export async function getMaintenanceItemHistory(itemId: string) {
  try {
    const item = await prisma.maintenanceItem.findUnique({
      where: { id: itemId },
      include: {
        logs: {
          orderBy: { createdAt: "desc" }
        }
      }
    })

    if (!item) {
      return { success: false, error: "Item not found." }
    }

    return { success: true, data: item }
  } catch (error: any) {
    console.error("Failed to fetch maintenance item history:", error)
    return { success: false, error: error.message }
  }
}

export async function updateMaintenanceItemImage(itemId: string, formData: FormData) {
  try {
    const file = formData.get("photo") as File | null
    if (!file || file.size === 0) {
      return { success: false, error: "Please select an image file." }
    }

    if (file.size > 10 * 1024 * 1024) {
      return { success: false, error: "Image size must be less than 10MB." }
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const { url } = await uploadMaintenanceItemPhoto(buffer, file.name, file.type || "image/jpeg")

    const updated = await prisma.maintenanceItem.update({
      where: { id: itemId },
      data: { imageUrl: url }
    })

    revalidatePath("/forms/maintenance/dashboard")

    await logUserAction(
      "Updated Maintenance Item Image",
      `Updated image for item: ${updated.name} (${updated.location}).`
    )

    return { success: true, data: updated }
  } catch (error: any) {
    console.error("Failed to update item image:", error)
    return { success: false, error: error.message }
  }
}

export async function uploadMaintenanceItemPhotoAction(formData: FormData) {
  try {
    const file = formData.get("photo") as File | null
    if (!file || file.size === 0) {
      return { success: false, error: "Please select an image file." }
    }

    if (file.size > 10 * 1024 * 1024) {
      return { success: false, error: "Image size must be less than 10MB." }
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const { url } = await uploadMaintenanceItemPhoto(buffer, file.name, file.type || "image/jpeg")

    return { success: true, url }
  } catch (error: any) {
    console.error("Failed to upload item photo:", error)
    return { success: false, error: error.message }
  }
}

/**
 * Edit item master details (Name, Brand, Location, Unit, Department).
 * Restricted to SuperAdmin or users with MAINTENANCE_INVENTORY_EDIT module.
 * Auto-capitalizes all text fields (Requirement 5, 6, 7).
 */
export async function editMaintenanceItemMaster(
  itemId: string,
  data: {
    name: string
    brand?: string | null
    location?: string
    unit?: string
    department?: string
  }
) {
  const session = await auth()
  if (!session?.user?.id) return { success: false, error: "Unauthorized" }

  const access = await getAccessInfo()
  if (!access || (!access.isSuperAdmin && !hasAnyModule(access, ["MAINTENANCE_INVENTORY_EDIT"]))) {
    return { success: false, error: "Unauthorized. Permission MAINTENANCE_INVENTORY_EDIT required to rename or edit master items." }
  }

  const nameUpper = data.name.trim().toUpperCase()
  if (!nameUpper) return { success: false, error: "Item name cannot be empty." }

  const locationVal = (data.location || "Pedas").trim()
  const brandUpper = data.brand?.trim().toUpperCase() || null
  const unitVal = (data.unit || "pcs").trim().toLowerCase()
  const deptUpper = (data.department || "BOS").trim().toUpperCase()

  try {
    const existing = await prisma.maintenanceItem.findUnique({
      where: { id: itemId }
    })

    if (!existing) return { success: false, error: "Item not found." }

    // Check unique constraint if name or location is changing
    if (existing.name !== nameUpper || existing.location !== locationVal) {
      const duplicate = await prisma.maintenanceItem.findUnique({
        where: {
          name_location: {
            name: nameUpper,
            location: locationVal,
          }
        }
      })
      if (duplicate && duplicate.id !== itemId) {
        return { success: false, error: `An item named "${nameUpper}" already exists in location "${locationVal}".` }
      }
    }

    const updated = await prisma.maintenanceItem.update({
      where: { id: itemId },
      data: {
        name: nameUpper,
        brand: brandUpper,
        location: locationVal,
        unit: unitVal,
        department: deptUpper,
      }
    })

    revalidatePath("/forms/maintenance/dashboard")

    await logUserAction(
      "Edited Maintenance Item Master",
      `Renamed/updated item ID ${itemId}: previous "${existing.name}" -> "${nameUpper}" (Brand: ${brandUpper || "-"}). Handled by: ${session.user.name || access.name}.`
    )

    return { success: true, data: updated }
  } catch (error: any) {
    console.error("editMaintenanceItemMaster error:", error)
    return { success: false, error: error.message || "Failed to update item master details." }
  }
}

