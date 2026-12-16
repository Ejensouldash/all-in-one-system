"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import type { DeliveryChannelType, ReturnReason, StockMovementCategory } from "@prisma/client"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { normalizeBatchNumber } from "@/lib/warehouse/batchFormat"
import {
  formatStockQty,
  getBottlesPerCarton,
  normalizeWarehouseSku,
  toTotalBottles,
} from "@/lib/warehouse/stockUnits"
import {
  MOVEMENT_CATEGORY_LABELS,
  postStockLedgerEntries,
  resolveBatchAvailableBottles,
  resolveDeliveryChannelType,
  resolveOutMovementCategory,
  voidAndReverseLedgerEntries,
} from "@/lib/warehouse/stock-ledger-service"

function revalidateWarehousePaths() {
  revalidatePath("/forms/warehouse/overview")
  revalidatePath("/forms/warehouse/dashboard")
  revalidatePath("/forms/warehouse/distribution")
  revalidatePath("/forms/warehouse/quarantine")
  revalidatePath("/forms/warehouse/reports/daily")
  revalidatePath("/forms/warehouse/reports/monthly")
  revalidatePath("/forms/warehouse/reports/balancing")
}

export async function receiveProductionTransfer(transferId: string, receivedById: string) {
  try {
    const access = await getAccessInfo()
    const actorId = access?.userId || receivedById

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`transfer-receive:${transferId}`}))`
      const transfer = await tx.productionTransfer.findUnique({
        where: { id: transferId },
      })

      if (!transfer) throw new Error("Transfer not found")
      if (transfer.status === "RECEIVED") throw new Error("Transfer already received")

      const receivedAt = new Date()
      const normBatch = normalizeBatchNumber(transfer.batchNumber)
      const normSku = normalizeWarehouseSku(transfer.sku) || transfer.sku

      await tx.productionTransfer.update({
        where: { id: transferId },
        data: {
          status: "RECEIVED",
          batchNumber: normBatch,
          receivedById: actorId,
          receivedAt,
        },
      })

      await postStockLedgerEntries(tx, [
        {
          idempotencyKey: `TRANSFER:${transfer.id}`,
          movementDate: receivedAt,
          direction: "IN",
          category: "PRODUCTION_TRANSFER",
          sku: normSku,
          batchNumber: normBatch,
          qtyCartons: transfer.qtyProduced,
          qtyLooseBottles: 0,
          destination: "WAREHOUSE",
          remarks: transfer.remarks || "WAREHOUSE",
          sourceType: "TRANSFER",
          sourceId: transfer.id,
          sourceReferenceNo: `PT-${transfer.id.slice(0, 8).toUpperCase()}`,
          createdById: actorId,
        },
      ])
    })

    revalidateWarehousePaths()
    return { success: true }
  } catch (error: any) {
    console.error("Failed to receive transfer:", error)
    return { success: false, error: error.message }
  }
}

export type DOLineItemData = {
  sku: string
  batchNumber: string
  qtySent: number
  qtyLooseBottles?: number
}

export type DOData = {
  distributionDate: string
  destination: string
  distributionMethod: string
  movementCategory?: StockMovementCategory
  deliveryType?: DeliveryChannelType
  salesOrderId?: string | null
  sponsorshipDetails?: string | null
  vehicleNo?: string | null
  driverName?: string | null
  createdById: string
  items: DOLineItemData[]
}

export async function createDistributionOrder(data: DOData) {
  try {
    const access = await getAccessInfo()
    const actorId = access?.userId || data.createdById

    if (!data.items || data.items.length === 0) {
      return { success: false, error: "Please add at least one item to dispatch." }
    }

    const normalizedItems = data.items
      .map((item) => {
        const sku = normalizeWarehouseSku(item.sku) || item.sku.trim()
        const batchNumber = normalizeBatchNumber(item.batchNumber)
        const normQty = toTotalBottles(sku, Number(item.qtySent) || 0, Number(item.qtyLooseBottles) || 0)
        return {
          sku,
          batchNumber,
          qtySent: normQty.qtyCartons,
          qtyLooseBottles: normQty.qtyLooseBottles,
          totalBottles: normQty.totalBottles,
        }
      })
      .filter((item) => item.sku && item.batchNumber && item.totalBottles > 0)

    if (normalizedItems.length === 0) {
      return { success: false, error: "Total quantity must be greater than 0." }
    }

    const movementCategory =
      data.movementCategory || resolveOutMovementCategory(data.distributionMethod, data.destination)
    const deliveryType =
      data.deliveryType || resolveDeliveryChannelType(data.distributionMethod, data.destination)
    const distributionDate = new Date(data.distributionDate)
    if (Number.isNaN(distributionDate.getTime())) {
      return { success: false, error: "Invalid distribution date." }
    }

    const createdOrder = await prisma.$transaction(async (tx) => {
      const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "")
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`distribution-order:${dateStr}`}))`
      const prefix = `DO-${dateStr}-`
      const latest = await tx.distributionOrder.findFirst({
        where: { doNumber: { startsWith: prefix } },
        orderBy: { doNumber: "desc" },
        select: { doNumber: true },
      })
      const seq = Number(latest?.doNumber.slice(prefix.length) || 0) + 1
      const doNumber = `${prefix}${String(seq).padStart(4, "0")}`

      const cleanVehicle = data.vehicleNo ? data.vehicleNo.trim().toUpperCase() : null
      const cleanDest = data.destination.trim()

      // 1. Create DistributionOrder with line items
      const distOrder = await tx.distributionOrder.create({
        data: {
          doNumber,
          distributionDate,
          destination: cleanDest,
          distributionMethod: data.distributionMethod,
          movementCategory,
          deliveryType,
          salesOrderId: data.salesOrderId || null,
          sponsorshipDetails: data.sponsorshipDetails || null,
          vehicleNo: cleanVehicle,
          driverName: data.driverName ? data.driverName.trim() : null,
          createdById: actorId,
          status: "SHIPPED",
          items: {
            create: normalizedItems.map((item) => ({
              sku: item.sku,
              batchNumber: item.batchNumber,
              qtySent: item.qtySent,
              qtyLooseBottles: item.qtyLooseBottles,
              totalBottles: item.totalBottles,
            })),
          },
        },
        include: { items: true },
      })

      // 2. Post immutable Stock OUT entries to WarehouseStockLedger & deduct InventoryBatch atomically
      const remarks = data.sponsorshipDetails
        ? `${cleanDest} (${data.sponsorshipDetails})`
        : cleanDest

      await postStockLedgerEntries(
        tx,
        distOrder.items.map((line) => ({
          idempotencyKey: `DO:${distOrder.id}:${line.id}`,
          movementDate: distributionDate,
          direction: "OUT",
          category: movementCategory,
          sku: line.sku,
          batchNumber: line.batchNumber,
          qtyCartons: line.qtySent,
          qtyLooseBottles: line.qtyLooseBottles,
          totalBottles: line.totalBottles,
          vehicleNo: cleanVehicle,
          deliveryType,
          destination: cleanDest,
          remarks,
          sourceType: "DO",
          sourceId: distOrder.id,
          sourceReferenceNo: distOrder.doNumber,
          createdById: actorId,
        }))
      )

      // 3. Optional SalesOrder linkage: update qtyDelivered on matching SKU lines
      if (data.salesOrderId) {
        const so = await tx.salesOrder.findUnique({
          where: { id: data.salesOrderId },
          include: { items: true },
        })
        if (so) {
          const deliveredBySku = new Map<string, number>()
          for (const line of distOrder.items) {
            const pack = getBottlesPerCarton(line.sku)
            const cartonsEquiv = line.totalBottles / pack
            deliveredBySku.set(line.sku, (deliveredBySku.get(line.sku) || 0) + cartonsEquiv)
          }
          for (const soItem of so.items) {
            const normSoSku = normalizeWarehouseSku(soItem.sku)
            if (!normSoSku) continue
            const delta = deliveredBySku.get(normSoSku)
            if (!delta || delta <= 0) continue
            const nextDelivered = Number(soItem.qtyDelivered) + delta
            await tx.salesOrderLineItem.update({
              where: { id: soItem.id },
              data: { qtyDelivered: Number(nextDelivered.toFixed(3)) },
            })
            deliveredBySku.delete(normSoSku)
          }
          if (!so.submittedToWarehouseAt) {
            await tx.salesOrder.update({
              where: { id: so.id },
              data: { submittedToWarehouseAt: new Date() },
            })
          }
        }
      }

      return distOrder
    })

    revalidateWarehousePaths()
    if (data.salesOrderId) {
      revalidatePath(`/forms/sales-ordering/orders/${data.salesOrderId}`)
    }
    return { success: true, data: { id: createdOrder.id, doNumber: createdOrder.doNumber } }
  } catch (error: any) {
    console.error("Failed to create DO:", error)
    return { success: false, error: error.message }
  }
}

export async function voidDistributionOrder(distributionOrderId: string, reason: string) {
  try {
    const access = await getAccessInfo()
    if (!access || !hasAnyModule(access, ["WAREHOUSE"])) {
      return { success: false, error: "Tiada kebenaran untuk membatalkan (Void) DO." }
    }
    const cleanReason = String(reason || "").trim()
    if (cleanReason.length < 3) {
      return { success: false, error: "Sila nyatakan sebab pembatalan (minimum 3 aksara)." }
    }

    const res = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`void-do:${distributionOrderId}`}))`
      const order = await tx.distributionOrder.findUnique({
        where: { id: distributionOrderId },
        include: { items: true },
      })
      if (!order) throw new Error("Distribution Order not found.")
      if (order.voidedAt) throw new Error(`DO ${order.doNumber} sudah dibatalkan sebelum ini.`)

      const now = new Date()
      await tx.distributionOrder.update({
        where: { id: order.id },
        data: {
          status: "RETURNED",
          voidedAt: now,
          voidReason: cleanReason,
          voidedById: access.userId,
        },
      })

      // Reverse immutable ledger entries (adds REVERSAL_IN entries & restores InventoryBatch)
      const reversed = await voidAndReverseLedgerEntries(tx, {
        sourceType: "DO",
        sourceId: order.id,
        reason: cleanReason,
        actorId: access.userId,
        reversalDate: now,
      })

      // If this was a legacy DO created before WarehouseStockLedger existed, post mirror REVERSAL_IN directly
      if (reversed.reversedCount === 0 && order.items.length > 0) {
        await postStockLedgerEntries(
          tx,
          order.items.map((line) => {
            const pack = getBottlesPerCarton(line.sku)
            const totalBottles =
              line.totalBottles > 0
                ? line.totalBottles
                : line.qtySent * pack + (line.qtyLooseBottles || 0)
            return {
              idempotencyKey: `REVERSAL-LEGACY-DO:${order.id}:${line.id}`,
              movementDate: now,
              direction: "IN",
              category: "REVERSAL_IN",
              sku: line.sku,
              batchNumber: normalizeBatchNumber(line.batchNumber),
              totalBottles,
              vehicleNo: order.vehicleNo,
              deliveryType: order.deliveryType,
              destination: order.destination,
              remarks: `VOID ${order.doNumber}: ${cleanReason}`,
              sourceType: "REVERSAL",
              sourceId: order.id,
              sourceReferenceNo: `VOID-${order.doNumber}`,
              createdById: access.userId,
            }
          }),
          { allowNegativeBalance: true }
        )
      }

      // Reverse SalesOrderLineItem.qtyDelivered if linked
      if (order.salesOrderId) {
        const so = await tx.salesOrder.findUnique({
          where: { id: order.salesOrderId },
          include: { items: true },
        })
        if (so) {
          const reversedBySku = new Map<string, number>()
          for (const line of order.items) {
            const pack = getBottlesPerCarton(line.sku)
            const bottles =
              line.totalBottles > 0
                ? line.totalBottles
                : line.qtySent * pack + (line.qtyLooseBottles || 0)
            reversedBySku.set(line.sku, (reversedBySku.get(line.sku) || 0) + bottles / pack)
          }
          for (const soItem of so.items) {
            const normSoSku = normalizeWarehouseSku(soItem.sku)
            if (!normSoSku) continue
            const delta = reversedBySku.get(normSoSku)
            if (!delta) continue
            const nextDelivered = Math.max(0, Number(soItem.qtyDelivered) - delta)
            await tx.salesOrderLineItem.update({
              where: { id: soItem.id },
              data: { qtyDelivered: Number(nextDelivered.toFixed(3)) },
            })
            reversedBySku.delete(normSoSku)
          }
        }
      }

      await tx.auditLog.create({
        data: {
          userId: access.userId,
          userName: access.name || "Warehouse Staff",
          action: "WAREHOUSE_DO_VOIDED",
          details: JSON.stringify({
            distributionOrderId: order.id,
            doNumber: order.doNumber,
            reason: cleanReason,
          }),
        },
      })

      return { doNumber: order.doNumber }
    })

    revalidateWarehousePaths()
    return { success: true, data: res }
  } catch (error: any) {
    console.error("Failed to void DO:", error)
    return { success: false, error: error.message }
  }
}

export async function processGoodsReturn(
  distributionOrderId: string | null,
  sku: string,
  batchNumber: string,
  qtyReturned: number,
  reason: ReturnReason,
  options?: {
    qtyLooseBottles?: number
    customerName?: string | null
    remarks?: string | null
    restockImmediately?: boolean
    signature?: string | null
    staffName?: string | null
    returnDate?: string | null
  }
) {
  try {
    const access = await getAccessInfo()
    if (!access) return { success: false, error: "Unauthorized" }

    const normSku = normalizeWarehouseSku(sku) || sku.trim()
    const normBatch = normalizeBatchNumber(batchNumber)
    const normQty = toTotalBottles(normSku, Number(qtyReturned) || 0, Number(options?.qtyLooseBottles) || 0)
    if (!normSku || !normBatch || normQty.totalBottles <= 0) {
      return { success: false, error: "SKU, Batch Number, and positive quantity are required." }
    }

    let linkedDo: { id: string; doNumber: string; destination: string } | null = null
    if (distributionOrderId) {
      linkedDo = await prisma.distributionOrder.findUnique({
        where: { id: distributionOrderId },
        select: { id: true, doNumber: true, destination: true },
      })
      if (!linkedDo) {
        return { success: false, error: "Distribution Order not found" }
      }
    }

    const effectiveDate = options?.returnDate ? new Date(options.returnDate) : new Date()
    const movementDate = Number.isNaN(effectiveDate.getTime()) ? new Date() : effectiveDate
    const customerLabel =
      (options?.customerName || linkedDo?.destination || "CUSTOMER RETURN").trim().toUpperCase()
    const cleanRemarks = options?.remarks?.trim() || `RETURN ${customerLabel}`

    await prisma.$transaction(async (tx) => {
      const restockNow = Boolean(options?.restockImmediately)
      const note = await tx.goodsReturnNote.create({
        data: {
          distributionOrderId: linkedDo?.id || null,
          customerName: customerLabel,
          sku: normSku,
          batchNumber: normBatch,
          qtyReturned: normQty.qtyCartons,
          qtyLooseBottles: normQty.qtyLooseBottles,
          totalBottles: normQty.totalBottles,
          reason,
          remarks: cleanRemarks,
          status: restockNow ? "RESTOCKED" : "QUARANTINE",
          loggedAt: movementDate,
          restockedAt: restockNow ? movementDate : null,
          restockedBy: restockNow ? options?.staffName || access.name || "Warehouse Staff" : null,
          restockedSignature: restockNow ? options?.signature || null : null,
          restockedReason: restockNow ? cleanRemarks : null,
        },
      })

      if (restockNow) {
        await postStockLedgerEntries(tx, [
          {
            idempotencyKey: `RETURN:${note.id}`,
            movementDate,
            direction: "IN",
            category: "CUSTOMER_RETURN_IN",
            sku: normSku,
            batchNumber: normBatch,
            qtyCartons: normQty.qtyCartons,
            qtyLooseBottles: normQty.qtyLooseBottles,
            totalBottles: normQty.totalBottles,
            destination: "WAREHOUSE",
            remarks: cleanRemarks,
            sourceType: "RETURN",
            sourceId: note.id,
            sourceReferenceNo: linkedDo?.doNumber || `RET-${note.id.slice(0, 8).toUpperCase()}`,
            createdById: access.userId,
          },
        ])
      }
    })

    revalidateWarehousePaths()
    return { success: true }
  } catch (error: any) {
    console.error("Failed to process goods return:", error)
    return { success: false, error: error.message }
  }
}

export async function getPendingTransfers() {
  return prisma.productionTransfer.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
  })
}

export async function getAvailableInventory() {
  const rows = await prisma.inventoryBatch.findMany({
    where: {
      OR: [{ availableBottles: { gt: 0 } }, { availableBalance: { gt: 0 } }],
    },
    orderBy: { batchNumber: "asc" },
  })
  return rows.map((row) => {
    const exactBottles = resolveBatchAvailableBottles(row)
    const pack = getBottlesPerCarton(row.sku)
    return {
      ...row,
      availableBottles: exactBottles,
      availableBalance: Math.floor(exactBottles / pack),
      looseBottles: exactBottles % pack,
      formattedAvailable: formatStockQty(row.sku, exactBottles),
    }
  })
}

export async function getOpenSalesOrdersForDispatch() {
  return prisma.salesOrder.findMany({
    where: {
      status: { notIn: ["CANCELLED", "VOID", "COMPLETED"] },
    },
    orderBy: { createdAt: "desc" },
    take: 50,
    select: {
      id: true,
      internalSoNo: true,
      poNumber: true,
      status: true,
      customer: { select: { legalName: true } },
      items: {
        where: { isServiceCharge: false },
        select: {
          id: true,
          sku: true,
          descriptionSnapshot: true,
          qtyOrdered: true,
          qtyDelivered: true,
        },
      },
    },
  })
}

export async function restockQuarantineItem(data: {
  id: string
  signature: string
  reason: string
  staffName: string
}) {
  try {
    const access = await getAccessInfo()
    if (!access) throw new Error("Unauthorized")

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`restock-grn:${data.id}`}))`

      const returnNote = await tx.goodsReturnNote.findUnique({
        where: { id: data.id },
        include: { distributionOrder: { select: { doNumber: true, destination: true } } },
      })

      if (!returnNote) throw new Error("Item not found")
      if (returnNote.status !== "QUARANTINE") throw new Error("Item is not in quarantine")

      const restockedAt = new Date()
      const pack = getBottlesPerCarton(returnNote.sku)
      const totalBottles =
        returnNote.totalBottles > 0
          ? returnNote.totalBottles
          : returnNote.qtyReturned * pack + (returnNote.qtyLooseBottles || 0)

      await tx.goodsReturnNote.update({
        where: { id: data.id },
        data: {
          status: "RESTOCKED",
          restockedAt,
          restockedBy: data.staffName,
          restockedSignature: data.signature,
          restockedReason: data.reason,
        },
      })

      const customerLabel =
        returnNote.customerName || returnNote.distributionOrder?.destination || "CUSTOMER RETURN"

      await postStockLedgerEntries(tx, [
        {
          idempotencyKey: `RETURN:${returnNote.id}`,
          movementDate: restockedAt,
          direction: "IN",
          category: "CUSTOMER_RETURN_IN",
          sku: returnNote.sku,
          batchNumber: normalizeBatchNumber(returnNote.batchNumber),
          totalBottles,
          destination: "WAREHOUSE",
          remarks: `RETURN ${customerLabel}: ${data.reason}`,
          sourceType: "RETURN",
          sourceId: returnNote.id,
          sourceReferenceNo:
            returnNote.distributionOrder?.doNumber || `RET-${returnNote.id.slice(0, 8).toUpperCase()}`,
          createdById: access.userId,
        },
      ])
    })

    revalidateWarehousePaths()
    return { success: true }
  } catch (error: any) {
    console.error("Failed to restock quarantine item:", error)
    return { success: false, error: error.message }
  }
}

export type LedgerEntry = {
  id?: string
  date: Date
  type: "IN" | "OUT" | "ADJUSTMENT"
  category?: string
  reference: string
  qty: number
  qtyLooseBottles?: number
  totalBottles?: number
  formattedQty?: string
  vehicleNo?: string | null
  deliveryType?: string | null
  remarks?: string
  isVoided?: boolean
}

export async function getBatchLedger(sku: string, batchNumber: string) {
  try {
    const normSku = normalizeWarehouseSku(sku) || sku.trim()
    const normBatch = normalizeBatchNumber(batchNumber)

    // Prefer unified WarehouseStockLedger as single source of truth
    const ledgerRows = await prisma.warehouseStockLedger.findMany({
      where: {
        sku: normSku,
        batchNumber: { in: Array.from(new Set([normBatch, batchNumber.trim()])) },
      },
      include: { createdBy: { select: { name: true } } },
      orderBy: [{ movementDate: "asc" }, { createdAt: "asc" }],
    })

    if (ledgerRows.length > 0) {
      const entries: LedgerEntry[] = ledgerRows.map((row) => ({
        id: row.id,
        date: row.movementDate,
        type:
          row.category === "OPENING_BALANCE" ||
          row.category === "ADJUSTMENT_IN" ||
          row.category === "ADJUSTMENT_OUT"
            ? "ADJUSTMENT"
            : row.direction,
        category: MOVEMENT_CATEGORY_LABELS[row.category] || row.category,
        reference:
          row.sourceReferenceNo ||
          `${MOVEMENT_CATEGORY_LABELS[row.category] || row.sourceType}`,
        qty: row.qtyCartons,
        qtyLooseBottles: row.qtyLooseBottles,
        totalBottles: row.totalBottles,
        formattedQty: formatStockQty(row.sku, row.totalBottles),
        vehicleNo: row.vehicleNo,
        deliveryType: row.deliveryType,
        remarks: [
          row.destination && row.destination !== "WAREHOUSE" ? `To: ${row.destination}` : null,
          row.remarks && row.remarks !== row.destination ? row.remarks : null,
          row.vehicleNo ? `Plate: ${row.vehicleNo}` : null,
          row.isVoided ? "[VOIDED]" : null,
        ]
          .filter(Boolean)
          .join(" · "),
        isVoided: row.isVoided,
      }))
      return { success: true, data: entries }
    }

    // Legacy fallback for un-backfilled databases (with RECEIVED + ACKNOWLEDGED bug fixed)
    const entries: LedgerEntry[] = []

    const [openingStocks, transfers, handovers, dos, returns] = await Promise.all([
      prisma.warehouseOpeningStock.findMany({
        where: { sku: normSku, batchNumber: normBatch },
        include: { setBy: true },
      }),
      prisma.productionTransfer.findMany({
        where: { sku: normSku, batchNumber: normBatch, status: "RECEIVED" },
      }),
      prisma.handoverItem.findMany({
        where: {
          category: normSku,
          batchNo: { in: Array.from(new Set([normBatch, batchNumber.trim()])) },
          handover: { status: { in: ["RECEIVED", "ACKNOWLEDGED"] } },
        },
        include: { handover: true },
      }),
      prisma.dOLineItem.findMany({
        where: {
          sku: normSku,
          batchNumber: normBatch,
          distributionOrder: { voidedAt: null },
        },
        include: { distributionOrder: true },
      }),
      prisma.goodsReturnNote.findMany({
        where: { sku: normSku, batchNumber: normBatch, status: "RESTOCKED" },
        include: { distributionOrder: true },
      }),
    ])

    openingStocks.forEach((os) => {
      entries.push({
        date: new Date(Date.UTC(os.year, os.month - 1, 1)),
        type: "ADJUSTMENT",
        reference: `Opening Stock (M${os.month} Y${os.year})`,
        qty: os.openingQty,
        remarks: `Set by ${os.setBy.name}`,
      })
    })
    transfers.forEach((t) => {
      entries.push({
        date: t.receivedAt || t.createdAt,
        type: "IN",
        reference: "Transfer In",
        qty: t.qtyProduced,
        remarks: t.remarks || undefined,
      })
    })
    handovers.forEach((h) => {
      if (h.netToWarehousePcs > 0) {
        entries.push({
          date: h.handover.date,
          type: "IN",
          reference: `Handover #${h.handover.handoverNumber}`,
          qty: h.netToWarehousePcs,
          remarks: h.remarks || h.type,
        })
      }
    })
    dos.forEach((d) => {
      entries.push({
        date: d.distributionOrder.distributionDate,
        type: "OUT",
        reference: `DO #${d.distributionOrder.doNumber}`,
        qty: d.qtySent,
        qtyLooseBottles: d.qtyLooseBottles,
        remarks: `To: ${d.distributionOrder.destination}`,
      })
    })
    returns.forEach((r) => {
      if (r.restockedAt) {
        entries.push({
          date: r.restockedAt,
          type: "IN",
          reference: r.distributionOrder
            ? `Return DO #${r.distributionOrder.doNumber}`
            : `Return (${r.customerName || "Customer"})`,
          qty: r.qtyReturned,
          qtyLooseBottles: r.qtyLooseBottles,
          remarks: r.remarks || `Reason: ${r.reason}`,
        })
      }
    })

    entries.sort((a, b) => a.date.getTime() - b.date.getTime())
    return { success: true, data: entries }
  } catch (error: any) {
    console.error("Failed to fetch batch ledger:", error)
    return { success: false, error: error.message }
  }
}
