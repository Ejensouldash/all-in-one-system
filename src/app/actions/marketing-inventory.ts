"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { getAccessInfo, canAccessMarketingInventory } from "@/lib/access"
import { logUserAction } from "./audit"
import { uploadMarketingItemPhoto } from "@/lib/marketing-r2"
import { randomUUID } from "crypto"

const MARKETING_ITEM_INCLUDE = {
  variants: {
    orderBy: { variantName: "asc" as const },
  },
  designs: {
    orderBy: [{ sortOrder: "asc" as const }, { createdAt: "asc" as const }],
  },
}

export async function getMarketingItems() {
  try {
    const items = await prisma.marketingItem.findMany({
      orderBy: { name: "asc" },
      include: MARKETING_ITEM_INCLUDE,
    })
    return { success: true, data: items }
  } catch (error: any) {
    console.error("Failed to fetch marketing items:", error)
    return { success: false, error: error.message }
  }
}

export type VariantInput = {
  id?: string
  variantName: string
  attributes: Record<string, string>
  sku?: string
  quantity: number
  pricePerUnit?: number
  costPerUnit?: number
  sellingPricePerUnit?: number
}

export type VariantConfigItem = {
  name: string
  options: string[]
}

export async function addMarketingStock(data: {
  itemId: string | null
  name: string
  brand?: string | null
  category?: string | null
  quantity: number
  totalPrice: number
  costPerUnit?: number
  sellingPricePerUnit?: number
  unit: string
  handledBy: string
  remarks?: string
  location?: string
  department?: string
  imageUrl?: string | null
  hasVariants?: boolean
  variantConfig?: VariantConfigItem[]
  variants?: VariantInput[]
  variantId?: string | null
  restockVariants?: Array<{
    variantId?: string | null
    variantName?: string
    attributes?: Record<string, string>
    sku?: string
    quantity: number
  }>
  designs?: MarketingItemDesignInput[]
}) {
  try {
    const access = await getAccessInfo()
    if (!canAccessMarketingInventory(access)) {
      return { success: false, error: "Unauthorized: Missing MARKETING_INVENTORY access." }
    }

    if (!data.quantity || data.quantity <= 0) {
      return { success: false, error: "Quantity must be greater than zero." }
    }

    if (data.totalPrice === undefined || data.totalPrice === null || data.totalPrice <= 0) {
      return { success: false, error: "Total price is mandatory and must be greater than RM 0.00." }
    }

    const calculatedUnitPrice = Number((data.totalPrice / data.quantity).toFixed(4))
    const departmentVal = (data.department || "MARKETING").trim().toUpperCase()
    const categoryVal = (data.category || "MERCHANDISE").trim().toUpperCase()
    const brandUpper = data.brand?.trim().toUpperCase() || null

    const result = await prisma.$transaction(async (tx) => {
      let item: any
      let isNew = false

      if (data.itemId) {
        // Restock existing item
        const existingItem = await tx.marketingItem.findUnique({
          where: { id: data.itemId },
          include: { variants: true },
        })

        if (!existingItem) {
          throw new Error("Marketing item not found.")
        }

        const activeRestockVariants = (data.restockVariants || []).filter(
          (v) => Number(v.quantity) > 0
        )

        const totalRestockQty = activeRestockVariants.length > 0
          ? activeRestockVariants.reduce((sum, v) => sum + Number(v.quantity), 0)
          : data.quantity

        if (totalRestockQty <= 0) {
          throw new Error("Quantity must be greater than zero.")
        }

        const calculatedUnitPrice = Number((data.totalPrice / totalRestockQty).toFixed(4))
        const effectiveSelling =
          data.sellingPricePerUnit !== undefined &&
          data.sellingPricePerUnit !== null &&
          Number(data.sellingPricePerUnit) >= 0
            ? Number(data.sellingPricePerUnit)
            : (existingItem.sellingPricePerUnit || 0)

        const updateData: any = {
          quantity: { increment: totalRestockQty },
          pricePerUnit: calculatedUnitPrice,
          costPerUnit: calculatedUnitPrice,
        }
        if (data.sellingPricePerUnit !== undefined && data.sellingPricePerUnit !== null && Number(data.sellingPricePerUnit) >= 0) {
          updateData.sellingPricePerUnit = Number(data.sellingPricePerUnit)
        }
        if (data.department) updateData.department = departmentVal
        if (data.category) updateData.category = categoryVal
        if (brandUpper) updateData.brand = brandUpper
        if (data.imageUrl) updateData.imageUrl = data.imageUrl

        if (activeRestockVariants.length > 0) {
          updateData.hasVariants = true
          const stockLogRecords: any[] = []

          for (const rv of activeRestockVariants) {
            const vQty = Number(rv.quantity)
            const allocatedCost = Number(((vQty / totalRestockQty) * data.totalPrice).toFixed(2))
            let targetVariantId = rv.variantId
            let targetVariantName = rv.variantName || ""

            if (targetVariantId) {
              const existingVar = existingItem.variants.find((v) => v.id === targetVariantId)
              if (existingVar) {
                targetVariantName = existingVar.variantName
                const vUpdateData: any = {
                  quantity: { increment: vQty },
                  pricePerUnit: calculatedUnitPrice,
                  costPerUnit: calculatedUnitPrice,
                }
                if (data.sellingPricePerUnit !== undefined && data.sellingPricePerUnit !== null && Number(data.sellingPricePerUnit) >= 0) {
                  vUpdateData.sellingPricePerUnit = Number(data.sellingPricePerUnit)
                }
                await tx.marketingItemVariant.update({
                  where: { id: targetVariantId },
                  data: vUpdateData,
                })
              }
            } else if (targetVariantName.trim()) {
              // Create new variant on existing item
              const created = await tx.marketingItemVariant.create({
                data: {
                  itemId: existingItem.id,
                  variantName: targetVariantName.trim(),
                  attributes: rv.attributes || {},
                  sku: rv.sku?.trim() || null,
                  quantity: vQty,
                  pricePerUnit: calculatedUnitPrice,
                  costPerUnit: calculatedUnitPrice,
                  sellingPricePerUnit: effectiveSelling,
                },
              })
              targetVariantId = created.id
            }

            stockLogRecords.push({
              itemId: existingItem.id,
              variantId: targetVariantId || null,
              variantName: targetVariantName || null,
              type: "IN",
              quantity: vQty,
              totalPrice: allocatedCost,
              totalCost: allocatedCost,
              pricePerUnit: calculatedUnitPrice,
              costPerUnit: calculatedUnitPrice,
              sellingPricePerUnit: effectiveSelling,
              department: existingItem.department || departmentVal,
              handledBy: data.handledBy,
              remarks: data.remarks
                ? `${data.remarks} [${targetVariantName}]`
                : `Restocked variant: ${targetVariantName} (+${vQty})`,
            })
          }

          if (stockLogRecords.length > 0) {
            await tx.marketingStockLog.createMany({
              data: stockLogRecords,
            })
          }
        } else if (data.variantId) {
          // Legacy single variant restock
          const targetVariant = await tx.marketingItemVariant.findUnique({
            where: { id: data.variantId },
          })
          let restockedVariantName: string | null = null
          if (targetVariant) {
            restockedVariantName = targetVariant.variantName
            const vUpdateData: any = {
              quantity: { increment: totalRestockQty },
              pricePerUnit: calculatedUnitPrice,
              costPerUnit: calculatedUnitPrice,
            }
            if (data.sellingPricePerUnit !== undefined && data.sellingPricePerUnit !== null && Number(data.sellingPricePerUnit) >= 0) {
              vUpdateData.sellingPricePerUnit = Number(data.sellingPricePerUnit)
            }
            await tx.marketingItemVariant.update({
              where: { id: data.variantId },
              data: vUpdateData,
            })
          }

          await tx.marketingStockLog.create({
            data: {
              itemId: existingItem.id,
              variantId: data.variantId || null,
              variantName: restockedVariantName,
              type: "IN",
              quantity: totalRestockQty,
              totalPrice: data.totalPrice,
              totalCost: data.totalPrice,
              pricePerUnit: calculatedUnitPrice,
              costPerUnit: calculatedUnitPrice,
              sellingPricePerUnit: effectiveSelling,
              department: existingItem.department || departmentVal,
              handledBy: data.handledBy,
              remarks: data.remarks || (restockedVariantName ? `Restocked variant: ${restockedVariantName}` : null),
            },
          })
        } else {
          // Standard item restock without variants
          await tx.marketingStockLog.create({
            data: {
              itemId: existingItem.id,
              variantId: null,
              variantName: null,
              type: "IN",
              quantity: totalRestockQty,
              totalPrice: data.totalPrice,
              totalCost: data.totalPrice,
              pricePerUnit: calculatedUnitPrice,
              costPerUnit: calculatedUnitPrice,
              sellingPricePerUnit: effectiveSelling,
              department: existingItem.department || departmentVal,
              handledBy: data.handledBy,
              remarks: data.remarks || null,
            },
          })
        }

        item = await tx.marketingItem.update({
          where: { id: data.itemId },
          data: updateData,
          include: MARKETING_ITEM_INCLUDE,
        })
      } else {
        // Create new item
        const normalizedName = data.name.trim().toUpperCase()
        const locationVal = data.location || "HQ Store"
        const existing = await tx.marketingItem.findUnique({
          where: {
            name_location: {
              name: normalizedName,
              location: locationVal,
            },
          },
        })

        if (existing) {
          throw new Error(
            `Marketing item "${normalizedName}" already exists in location "${locationVal}". Please select it from the list instead.`
          )
        }

        const hasVariants = !!data.hasVariants && Array.isArray(data.variants) && data.variants.length > 0
        const sellingPriceVal = Number(data.sellingPricePerUnit || 0)

        item = await tx.marketingItem.create({
          data: {
            name: normalizedName,
            brand: brandUpper,
            category: categoryVal,
            location: locationVal,
            department: departmentVal,
            quantity: data.quantity,
            unit: data.unit || "pcs",
            pricePerUnit: calculatedUnitPrice,
            costPerUnit: calculatedUnitPrice,
            sellingPricePerUnit: sellingPriceVal,
            imageUrl: data.imageUrl || null,
            hasVariants,
            variantConfig: hasVariants && data.variantConfig ? (data.variantConfig as any) : undefined,
          },
        })
        isNew = true

        if (hasVariants && data.variants && data.variants.length > 0) {
          const variantRecords = data.variants.map((v) => {
            const variantId = randomUUID()
            const vCost = v.costPerUnit && v.costPerUnit > 0 ? v.costPerUnit : (v.pricePerUnit && v.pricePerUnit > 0 ? v.pricePerUnit : calculatedUnitPrice)
            const vSelling = v.sellingPricePerUnit !== undefined && v.sellingPricePerUnit !== null ? Number(v.sellingPricePerUnit) : sellingPriceVal
            return {
              id: variantId,
              itemId: item.id,
              variantName: v.variantName,
              attributes: v.attributes as any,
              sku: v.sku || null,
              quantity: v.quantity,
              pricePerUnit: vCost,
              costPerUnit: vCost,
              sellingPricePerUnit: vSelling,
            }
          })

          await tx.marketingItemVariant.createMany({
            data: variantRecords,
          })

          const stockLogRecords = variantRecords
            .filter((v) => v.quantity > 0)
            .map((v) => ({
              itemId: item.id,
              variantId: v.id,
              variantName: v.variantName,
              type: "IN",
              quantity: v.quantity,
              totalPrice: Number((v.costPerUnit * v.quantity).toFixed(2)),
              totalCost: Number((v.costPerUnit * v.quantity).toFixed(2)),
              pricePerUnit: v.costPerUnit,
              costPerUnit: v.costPerUnit,
              sellingPricePerUnit: v.sellingPricePerUnit,
              department: departmentVal,
              handledBy: data.handledBy,
              remarks: `Initial stock for ${v.variantName}`,
            }))

          if (stockLogRecords.length > 0) {
            await tx.marketingStockLog.createMany({
              data: stockLogRecords,
            })
          }
        } else {
          // Create top-level Stock Log
          await tx.marketingStockLog.create({
            data: {
              itemId: item.id,
              type: "IN",
              quantity: data.quantity,
              totalPrice: data.totalPrice,
              totalCost: data.totalPrice,
              pricePerUnit: calculatedUnitPrice,
              costPerUnit: calculatedUnitPrice,
              sellingPricePerUnit: sellingPriceVal,
              department: departmentVal,
              handledBy: data.handledBy,
              remarks: data.remarks || null,
            },
          })
        }

        if (Array.isArray(data.designs) && data.designs.length > 0) {
          const validDesigns = data.designs
            .filter((d) => d && typeof d.name === "string" && d.name.trim() && typeof d.imageUrl === "string" && d.imageUrl.trim())
            .map((d, idx) => {
              const clean = sanitizeDesignInput(d)
              return {
                itemId: item.id,
                name: clean.name,
                description: clean.description,
                imageUrl: clean.imageUrl,
                galleryUrls: clean.galleryUrls,
                matchKey: clean.matchKey,
                variantIds: clean.variantIds,
                sortOrder: idx,
              }
            })

          if (validDesigns.length > 0) {
            await tx.marketingItemDesign.createMany({
              data: validDesigns,
            })
          }
        }

        item = await tx.marketingItem.findUnique({
          where: { id: item.id },
          include: MARKETING_ITEM_INCLUDE,
        })
      }

      return { item, isNew, unitPrice: calculatedUnitPrice }
    }, {
      maxWait: 15000,
      timeout: 30000,
    })

    revalidatePath("/business-development/marketing/inventory")
    revalidatePath("/marketing/inventory")
    revalidatePath("/public/marketing/request")

    if (!result.item) {
      throw new Error("Failed to retrieve updated marketing item.")
    }

    // Log the user activity
    if (result.isNew) {
      await logUserAction(
        "Registered Marketing Asset/Item",
        `Created new marketing item: ${result.item.name} (${result.item.location}) with ${data.hasVariants ? "variants and " : ""}total quantity of ${data.quantity} ${result.item.unit} at RM ${data.totalPrice.toFixed(2)}. Handled by: ${data.handledBy}.`
      )
    } else {
      await logUserAction(
        "Added Marketing Stock",
        `Added ${data.quantity} ${result.item.unit} to marketing item: ${result.item.name} (${result.item.location}) at RM ${data.totalPrice.toFixed(2)}. Handled by: ${data.handledBy}.`
      )
    }

    return { success: true, data: result.item }
  } catch (error: any) {
    console.error("Failed to add marketing stock:", error)
    return { success: false, error: error.message }
  }
}

export async function withdrawMarketingStock(data: {
  itemId: string
  variantId?: string | null
  quantity: number
  handledBy: string
  remarks?: string
}) {
  try {
    const access = await getAccessInfo()
    if (!canAccessMarketingInventory(access)) {
      return { success: false, error: "Unauthorized: Missing MARKETING_INVENTORY access." }
    }

    if (data.quantity <= 0) {
      return { success: false, error: "Quantity must be greater than zero." }
    }

    const result = await prisma.$transaction(async (tx) => {
      const item = await tx.marketingItem.findUnique({
        where: { id: data.itemId },
        include: { variants: true },
      })

      if (!item) {
        throw new Error("Marketing item not found.")
      }

      let variantName: string | null = null
      let unitPrice = item.pricePerUnit

      if (data.variantId) {
        const variant = await tx.marketingItemVariant.findUnique({
          where: { id: data.variantId },
        })

        if (!variant || variant.itemId !== data.itemId) {
          throw new Error("Specified variant not found.")
        }

        if (variant.quantity < data.quantity) {
          throw new Error(
            `Insufficient stock for "${variant.variantName}". Available: ${variant.quantity} ${item.unit}, requested: ${data.quantity} ${item.unit}.`
          )
        }

        variantName = variant.variantName
        if (variant.pricePerUnit && variant.pricePerUnit > 0) {
          unitPrice = variant.pricePerUnit
        }

        // Decrement variant stock
        await tx.marketingItemVariant.update({
          where: { id: data.variantId },
          data: {
            quantity: { decrement: data.quantity },
          },
        })
      } else {
        if (item.quantity < data.quantity) {
          throw new Error(
            `Insufficient stock. Available: ${item.quantity} ${item.unit}, requested withdrawal: ${data.quantity} ${item.unit}.`
          )
        }
      }

      const updatedItem = await tx.marketingItem.update({
        where: { id: data.itemId },
        data: {
          quantity: { decrement: data.quantity },
        },
        include: MARKETING_ITEM_INCLUDE,
      })

      const costPerUnit = Number((item as any).costPerUnit ?? (item as any).pricePerUnit ?? 0)
      const sellingPricePerUnit = Number((item as any).sellingPricePerUnit ?? unitPrice)
      const withdrawalTotalCost = Number((costPerUnit * data.quantity).toFixed(2))
      const withdrawalTotal = Number(((sellingPricePerUnit || unitPrice) * data.quantity).toFixed(2))

      await tx.marketingStockLog.create({
        data: {
          itemId: item.id,
          variantId: data.variantId || null,
          variantName,
          type: "OUT",
          quantity: data.quantity,
          pricePerUnit: sellingPricePerUnit || unitPrice,
          totalPrice: withdrawalTotal,
          costPerUnit,
          totalCost: withdrawalTotalCost,
          sellingPricePerUnit,
          handledBy: data.handledBy,
          remarks: data.remarks || (variantName ? `Withdrew variant: ${variantName}` : null),
        } as any,
      })

      return { item: updatedItem, variantName }
    })

    revalidatePath("/business-development/marketing/inventory")
    revalidatePath("/marketing/inventory")
    revalidatePath("/public/marketing/request")

    await logUserAction(
      "Withdrew Marketing Stock",
      `Withdrew ${data.quantity} ${result.item.unit} from marketing item: ${result.item.name} (${result.item.location})${result.variantName ? ` [${result.variantName}]` : ""}. Handled by: ${data.handledBy}. Remarks: ${data.remarks || "-"}`
    )

    return { success: true, data: result.item }
  } catch (error: any) {
    console.error("Failed to withdraw marketing stock:", error)
    return { success: false, error: error.message }
  }
}

export async function getMarketingStockReport(filters: {
  startDate?: string
  endDate?: string
  category?: string
  type?: string
  itemId?: string
  search?: string
}) {
  try {
    const where: any = {}

    if (filters.startDate || filters.endDate) {
      where.createdAt = {}
      if (filters.startDate) {
        where.createdAt.gte = new Date(filters.startDate)
      }
      if (filters.endDate) {
        const end = new Date(filters.endDate)
        end.setHours(23, 59, 59, 999)
        where.createdAt.lte = end
      }
    }

    if (filters.category && filters.category !== "ALL") {
      where.item = {
        category: filters.category,
      }
    }

    if (filters.type && filters.type !== "ALL") {
      where.type = filters.type
    }

    if (filters.itemId && filters.itemId !== "ALL") {
      where.itemId = filters.itemId
    }

    if (filters.search && filters.search.trim()) {
      const q = filters.search.trim()
      where.OR = [
        { item: { name: { contains: q, mode: "insensitive" } } },
        { variantName: { contains: q, mode: "insensitive" } },
        { handledBy: { contains: q, mode: "insensitive" } },
        { remarks: { contains: q, mode: "insensitive" } },
        { department: { contains: q, mode: "insensitive" } },
      ]
    }

    const logs = await prisma.marketingStockLog.findMany({
      where,
      include: {
        item: true,
        variant: true,
      },
      orderBy: { createdAt: "desc" },
    })

    return { success: true, data: logs }
  } catch (error: any) {
    console.error("Failed to fetch marketing stock report:", error)
    return { success: false, error: error.message }
  }
}

export async function deleteMarketingItem(itemId: string) {
  try {
    const access = await getAccessInfo()
    if (!canAccessMarketingInventory(access)) {
      return { success: false, error: "Unauthorized: Missing MARKETING_INVENTORY access." }
    }

    const item = await prisma.marketingItem.findUnique({
      where: { id: itemId },
    })

    if (!item) {
      return { success: false, error: "Marketing item not found." }
    }

    await prisma.marketingItem.delete({
      where: { id: itemId },
    })

    revalidatePath("/business-development/marketing/inventory")
    revalidatePath("/marketing/inventory")
    revalidatePath("/public/marketing/request")

    await logUserAction("Deleted Marketing Item", `Deleted marketing item: ${item.name} (${item.location}).`)

    return { success: true }
  } catch (error: any) {
    console.error("Failed to delete marketing item:", error)
    return { success: false, error: error.message }
  }
}

export async function getMarketingItemHistory(itemId: string) {
  try {
    const item = await prisma.marketingItem.findUnique({
      where: { id: itemId },
      include: {
        ...MARKETING_ITEM_INCLUDE,
        logs: {
          orderBy: { createdAt: "desc" },
        },
      },
    })

    if (!item) {
      return { success: false, error: "Marketing item not found." }
    }

    return { success: true, data: item }
  } catch (error: any) {
    console.error("Failed to fetch marketing item history:", error)
    return { success: false, error: error.message }
  }
}

export async function uploadMarketingItemPhotoAction(formData: FormData) {
  try {
    const file = formData.get("photo") as File | null
    if (!file || file.size === 0) {
      return { success: false, error: "Please select an image file." }
    }

    if (file.size > 10 * 1024 * 1024) {
      return { success: false, error: "Image size must be less than 10MB." }
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const { url } = await uploadMarketingItemPhoto(buffer, file.name, file.type || "image/jpeg", "items")

    return { success: true, url }
  } catch (error: any) {
    console.error("Failed to upload marketing item photo:", error)
    return { success: false, error: error.message }
  }
}

export async function editMarketingItemMaster(
  itemId: string,
  data: {
    name: string
    brand?: string | null
    category?: string | null
    location?: string
    unit?: string
    pricePerUnit?: number
    costPerUnit?: number
    sellingPricePerUnit?: number
    imageUrl?: string | null
  }
) {
  const session = await auth()
  if (!session?.user?.id) return { success: false, error: "Unauthorized" }

  const access = await getAccessInfo()
  if (!canAccessMarketingInventory(access)) {
    return { success: false, error: "Unauthorized: Missing MARKETING_INVENTORY access." }
  }

  const nameUpper = data.name.trim().toUpperCase()
  if (!nameUpper) return { success: false, error: "Item name cannot be empty." }

  const costVal = Number(data.costPerUnit !== undefined ? data.costPerUnit : (data.pricePerUnit ?? 0))
  if (!Number.isFinite(costVal) || costVal < 0) {
    return { success: false, error: "Cost per unit must be zero or greater." }
  }
  const sellingPriceVal = Number(data.sellingPricePerUnit ?? 0)
  if (!Number.isFinite(sellingPriceVal) || sellingPriceVal < 0) {
    return { success: false, error: "Selling price per unit must be zero or greater." }
  }

  const locationVal = (data.location || "HQ Store").trim()
  const brandUpper = data.brand?.trim().toUpperCase() || null
  const categoryUpper = (data.category || "MERCHANDISE").trim().toUpperCase()
  const unitVal = (data.unit || "pcs").trim().toLowerCase()

  try {
    const existing = await prisma.marketingItem.findUnique({
      where: { id: itemId },
    })

    if (!existing) return { success: false, error: "Item not found." }

    if (existing.name !== nameUpper || existing.location !== locationVal) {
      const duplicate = await prisma.marketingItem.findUnique({
        where: {
          name_location: {
            name: nameUpper,
            location: locationVal,
          },
        },
      })
      if (duplicate && duplicate.id !== itemId) {
        return { success: false, error: `A marketing item named "${nameUpper}" already exists in location "${locationVal}".` }
      }
    }

    // Update all variants belonging to this item so their unit cost and selling prices stay in sync
    await prisma.marketingItemVariant.updateMany({
      where: { itemId },
      data: {
        pricePerUnit: costVal,
        costPerUnit: costVal,
        sellingPricePerUnit: sellingPriceVal,
      },
    })

    const updated = await prisma.marketingItem.update({
      where: { id: itemId },
      data: {
        name: nameUpper,
        brand: brandUpper,
        category: categoryUpper,
        location: locationVal,
        unit: unitVal,
        pricePerUnit: costVal,
        costPerUnit: costVal,
        sellingPricePerUnit: sellingPriceVal,
        ...(data.imageUrl !== undefined ? { imageUrl: data.imageUrl } : {}),
      },
      include: MARKETING_ITEM_INCLUDE,
    })

    revalidatePath("/business-development/marketing/inventory")
    revalidatePath("/marketing/inventory")
    revalidatePath("/public/marketing/request")

    await logUserAction(
      "Edited Marketing Item Master",
      `Renamed/updated marketing item ID ${itemId}: previous "${existing.name}" -> "${nameUpper}". Cost/unit: RM ${(existing.costPerUnit || existing.pricePerUnit || 0).toFixed(4)} -> RM ${costVal.toFixed(4)}. Selling/unit: RM ${(existing.sellingPricePerUnit || 0).toFixed(2)} -> RM ${sellingPriceVal.toFixed(2)}.${data.imageUrl === undefined ? "" : data.imageUrl ? " Image updated." : " Image removed."} Handled by: ${session.user.name || "User"}.`
    )

    return { success: true, data: updated }
  } catch (error: any) {
    console.error("editMarketingItemMaster error:", error)
    return { success: false, error: error.message || "Failed to update item master details." }
  }
}


export async function getMarketingRecentLogs() {
  try {
    const thirtyDaysAgo = new Date()
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30)

    const recentLogs = await prisma.marketingStockLog.findMany({
      where: {
        createdAt: { gte: thirtyDaysAgo },
      },
      include: {
        item: true,
        variant: true,
      },
      orderBy: { createdAt: "desc" },
    })
    return { success: true, data: recentLogs }
  } catch (error: any) {
    console.error("Failed to fetch marketing recent logs:", error)
    return { success: false, error: error.message }
  }
}

export type MarketingItemDesignInput = {
  name: string
  description?: string | null
  imageUrl: string
  galleryUrls?: string[]
  matchKey?: string | null
  variantIds?: string[]
}

function sanitizeDesignInput(data: MarketingItemDesignInput) {
  const name = (data.name || "").trim()
  if (!name) {
    throw new Error("Design name is required.")
  }
  if (name.length > 80) {
    throw new Error("Design name must be 80 characters or fewer.")
  }

  const imageUrl = (data.imageUrl || "").trim()
  if (!imageUrl) {
    throw new Error("A primary design image is required.")
  }

  const description = data.description?.trim() ? data.description.trim().slice(0, 240) : null
  const matchKey = data.matchKey?.trim() ? data.matchKey.trim().slice(0, 80) : null

  const seenGallery = new Set<string>([imageUrl])
  const galleryUrls: string[] = []
  for (const rawUrl of data.galleryUrls || []) {
    if (typeof rawUrl !== "string") continue
    const clean = rawUrl.trim()
    if (!clean || seenGallery.has(clean)) continue
    seenGallery.add(clean)
    galleryUrls.push(clean)
    if (galleryUrls.length >= 7) break
  }

  const variantIds = Array.from(
    new Set(
      (data.variantIds || [])
        .filter((id): id is string => typeof id === "string")
        .map((id) => id.trim())
        .filter(Boolean)
    )
  )

  return { name, description, imageUrl, galleryUrls, matchKey, variantIds }
}

function revalidateDesignPaths() {
  revalidatePath("/business-development/marketing/inventory")
  revalidatePath("/marketing/inventory")
  revalidatePath("/public/marketing/request")
}

async function requireMarketingInventoryAccess() {
  const session = await auth()
  if (!session?.user?.id) {
    return { ok: false as const, error: "Unauthorized" }
  }
  const access = await getAccessInfo()
  if (!canAccessMarketingInventory(access)) {
    return { ok: false as const, error: "Unauthorized: Missing MARKETING_INVENTORY access." }
  }
  return { ok: true as const, userName: session.user.name || "User" }
}

export async function createMarketingItemDesign(itemId: string, data: MarketingItemDesignInput) {
  try {
    const authCheck = await requireMarketingInventoryAccess()
    if (!authCheck.ok) return { success: false, error: authCheck.error }

    const parsed = sanitizeDesignInput(data)

    const item = await prisma.marketingItem.findUnique({
      where: { id: itemId },
      select: { id: true, name: true },
    })
    if (!item) return { success: false, error: "Marketing item not found." }

    const aggregate = await prisma.marketingItemDesign.aggregate({
      where: { itemId },
      _max: { sortOrder: true },
    })
    const nextSortOrder = (aggregate._max.sortOrder ?? -1) + 1

    await prisma.marketingItemDesign.create({
      data: {
        itemId,
        name: parsed.name,
        description: parsed.description,
        imageUrl: parsed.imageUrl,
        galleryUrls: parsed.galleryUrls as any,
        matchKey: parsed.matchKey,
        variantIds: parsed.variantIds,
        sortOrder: nextSortOrder,
      },
    })

    const refreshedItem = await prisma.marketingItem.findUnique({
      where: { id: itemId },
      include: MARKETING_ITEM_INCLUDE,
    })

    revalidateDesignPaths()

    await logUserAction(
      "Added Marketing Merchandise Design",
      `Added design "${parsed.name}" (${1 + parsed.galleryUrls.length} photo(s)) to ${item.name}. Handled by: ${authCheck.userName}.`
    )

    return { success: true, data: refreshedItem }
  } catch (error: any) {
    console.error("createMarketingItemDesign error:", error)
    return { success: false, error: error.message || "Failed to add design." }
  }
}

export async function updateMarketingItemDesign(designId: string, data: MarketingItemDesignInput) {
  try {
    const authCheck = await requireMarketingInventoryAccess()
    if (!authCheck.ok) return { success: false, error: authCheck.error }

    const parsed = sanitizeDesignInput(data)

    const existing = await prisma.marketingItemDesign.findUnique({
      where: { id: designId },
      include: { item: { select: { id: true, name: true } } },
    })
    if (!existing) return { success: false, error: "Design not found." }

    await prisma.marketingItemDesign.update({
      where: { id: designId },
      data: {
        name: parsed.name,
        description: parsed.description,
        imageUrl: parsed.imageUrl,
        galleryUrls: parsed.galleryUrls as any,
        matchKey: parsed.matchKey,
        variantIds: parsed.variantIds,
      },
    })

    const refreshedItem = await prisma.marketingItem.findUnique({
      where: { id: existing.itemId },
      include: MARKETING_ITEM_INCLUDE,
    })

    revalidateDesignPaths()

    await logUserAction(
      "Updated Marketing Merchandise Design",
      `Updated design "${parsed.name}" (${1 + parsed.galleryUrls.length} photo(s)) on ${existing.item.name}. Handled by: ${authCheck.userName}.`
    )

    return { success: true, data: refreshedItem }
  } catch (error: any) {
    console.error("updateMarketingItemDesign error:", error)
    return { success: false, error: error.message || "Failed to update design." }
  }
}

export async function deleteMarketingItemDesign(designId: string) {
  try {
    const authCheck = await requireMarketingInventoryAccess()
    if (!authCheck.ok) return { success: false, error: authCheck.error }

    const existing = await prisma.marketingItemDesign.findUnique({
      where: { id: designId },
      include: { item: { select: { id: true, name: true } } },
    })
    if (!existing) return { success: false, error: "Design not found." }

    await prisma.marketingItemDesign.delete({
      where: { id: designId },
    })

    const refreshedItem = await prisma.marketingItem.findUnique({
      where: { id: existing.itemId },
      include: MARKETING_ITEM_INCLUDE,
    })

    revalidateDesignPaths()

    await logUserAction(
      "Deleted Marketing Merchandise Design",
      `Deleted design "${existing.name}" from ${existing.item.name}. Handled by: ${authCheck.userName}.`
    )

    return { success: true, data: refreshedItem }
  } catch (error: any) {
    console.error("deleteMarketingItemDesign error:", error)
    return { success: false, error: error.message || "Failed to delete design." }
  }
}

export async function setPrimaryMarketingItemDesign(itemId: string, designId: string) {
  try {
    const authCheck = await requireMarketingInventoryAccess()
    if (!authCheck.ok) return { success: false, error: authCheck.error }

    const designs = await prisma.marketingItemDesign.findMany({
      where: { itemId },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      include: { item: { select: { name: true } } },
    })

    const target = designs.find((d) => d.id === designId)
    if (!target) return { success: false, error: "Design not found for this item." }

    const reordered = [target, ...designs.filter((d) => d.id !== designId)]

    await prisma.$transaction(
      reordered.map((d, idx) =>
        prisma.marketingItemDesign.update({
          where: { id: d.id },
          data: { sortOrder: idx },
        })
      )
    )

    const refreshedItem = await prisma.marketingItem.findUnique({
      where: { id: itemId },
      include: MARKETING_ITEM_INCLUDE,
    })

    revalidateDesignPaths()

    await logUserAction(
      "Set Primary Marketing Design",
      `Set "${target.name}" as primary design cover for ${target.item.name}. Handled by: ${authCheck.userName}.`
    )

    return { success: true, data: refreshedItem }
  } catch (error: any) {
    console.error("setPrimaryMarketingItemDesign error:", error)
    return { success: false, error: error.message || "Failed to set primary design." }
  }
}
