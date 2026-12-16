import "server-only"

import { prisma } from "@/lib/prisma"
import { malaysiaDayKey, malaysiaDayStart, shiftDayKey } from "@/lib/dateTime"
import { formatSKU } from "@/lib/warehouse/format"
import {
  buildStockDays,
  STOCK_HISTORY_DAYS,
  type CartonsBySku,
  type StockDay,
  type StockMovement,
} from "@/lib/business-development/warehouse-stock"

// Read-only views of warehouse stock for Business Development. Columns are picked one by one: the
// warehouse tables carry signature images that cost a lot to load and are never shown here.

/** Daily stock and deliveries for the last month, oldest first; the last entry is today. */
export async function getStockDays(): Promise<StockDay[]> {
  const today = malaysiaDayKey(new Date())
  const firstDay = shiftDayKey(today, 1 - STOCK_HISTORY_DAYS)
  const from = malaysiaDayStart(firstDay)
  const year = Number(today.slice(0, 4))
  const month = Number(today.slice(5, 7))
  const months = [{ year, month }, month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 }]

  const [batches, handoverItems, transfers, returns, openings, deliveries] = await Promise.all([
    prisma.inventoryBatch.groupBy({
      by: ["sku"],
      where: { availableBalance: { gt: 0 } },
      _sum: { availableBalance: true },
    }),
    // A handover's `date` is the production day; `updatedAt` is when the warehouse received it.
    prisma.handoverItem.findMany({
      where: { netToWarehousePcs: { gt: 0 }, handover: { status: "RECEIVED", updatedAt: { gte: from } } },
      select: { category: true, netToWarehousePcs: true, handover: { select: { updatedAt: true } } },
    }),
    prisma.productionTransfer.findMany({
      where: { status: "RECEIVED", receivedAt: { gte: from } },
      select: { sku: true, qtyProduced: true, receivedAt: true },
    }),
    prisma.goodsReturnNote.findMany({
      where: { status: "RESTOCKED", restockedAt: { gte: from } },
      select: { sku: true, qtyReturned: true, restockedAt: true },
    }),
    prisma.warehouseOpeningStock.findMany({
      where: { OR: months },
      select: { sku: true, openingQty: true, month: true, year: true },
    }),
    prisma.distributionOrder.findMany({
      where: { voidedAt: null, status: { in: ["SHIPPED", "DELIVERED"] }, distributionDate: { gte: from } },
      select: { distributionDate: true, items: { select: { sku: true, qtySent: true } } },
    }),
  ])

  const live: CartonsBySku = Object.fromEntries(batches.map((b) => [b.sku, b._sum.availableBalance ?? 0]))

  const movements: StockMovement[] = [
    ...handoverItems.map((i) => ({
      day: malaysiaDayKey(i.handover.updatedAt),
      sku: i.category,
      cartons: i.netToWarehousePcs,
      direction: "IN" as const,
    })),
    ...transfers.map((t) => ({
      day: malaysiaDayKey(t.receivedAt!),
      sku: t.sku,
      cartons: t.qtyProduced,
      direction: "IN" as const,
    })),
    ...returns.map((r) => ({
      day: malaysiaDayKey(r.restockedAt!),
      sku: r.sku,
      cartons: r.qtyReturned,
      direction: "IN" as const,
    })),
    // Opening stock is what a month began with, whatever day it was typed in.
    ...openings.map((o) => ({
      day: `${o.year}-${String(o.month).padStart(2, "0")}-01`,
      sku: o.sku,
      cartons: o.openingQty,
      direction: "IN" as const,
    })),
    ...deliveries.flatMap((d) =>
      d.items.map((i) => ({
        day: malaysiaDayKey(d.distributionDate),
        sku: i.sku,
        cartons: i.qtySent,
        direction: "OUT" as const,
      })),
    ),
  ]

  return buildStockDays(today, live, movements)
}

export type StockBatch = { batchNumber: string; sku: string; cartons: number }

export type WarehouseActivity = {
  id: string
  at: Date
  /** False when only the day is known. */
  hasTime: boolean
  kind: "DELIVERY" | "STOCK_IN" | "RETURN"
  details: string
  cartons: number
  by: string
}

const ACTIVITY_LIMIT = 40

const uniqueSkus = (skus: string[]) => [...new Set(skus)].map(formatSKU).join(", ")

async function getWarehouseActivity(): Promise<WarehouseActivity[]> {
  const endOfToday = malaysiaDayStart(shiftDayKey(malaysiaDayKey(new Date()), 1))

  const [orders, handovers, transfers, returns] = await Promise.all([
    prisma.distributionOrder.findMany({
      where: { voidedAt: null, status: { in: ["SHIPPED", "DELIVERED"] }, distributionDate: { lt: endOfToday } },
      orderBy: { distributionDate: "desc" },
      take: ACTIVITY_LIMIT,
      select: {
        id: true,
        doNumber: true,
        destination: true,
        distributionDate: true,
        createdAt: true,
        createdBy: { select: { name: true } },
        items: { select: { qtySent: true } },
      },
    }),
    prisma.productionHandover.findMany({
      where: { status: "RECEIVED" },
      orderBy: { updatedAt: "desc" },
      take: ACTIVITY_LIMIT,
      select: {
        id: true,
        handoverNumber: true,
        updatedAt: true,
        warehouseStaff: { select: { name: true } },
        items: { where: { netToWarehousePcs: { gt: 0 } }, select: { category: true, netToWarehousePcs: true } },
      },
    }),
    prisma.productionTransfer.findMany({
      where: { status: "RECEIVED", receivedAt: { not: null, lt: endOfToday } },
      orderBy: { receivedAt: "desc" },
      take: ACTIVITY_LIMIT,
      select: {
        id: true,
        sku: true,
        batchNumber: true,
        qtyProduced: true,
        receivedAt: true,
        receivedBy: { select: { name: true } },
      },
    }),
    prisma.goodsReturnNote.findMany({
      where: { status: "RESTOCKED", restockedAt: { not: null } },
      orderBy: { restockedAt: "desc" },
      take: ACTIVITY_LIMIT,
      select: { id: true, sku: true, batchNumber: true, qtyReturned: true, restockedAt: true, restockedBy: true },
    }),
  ])

  const activity: WarehouseActivity[] = [
    ...orders.map((o) => {
      // Imported orders carry the delivery day but were typed in later, so their clock time means nothing.
      const madeSameDay = malaysiaDayKey(o.createdAt) === malaysiaDayKey(o.distributionDate)
      return {
        id: o.id,
        at: madeSameDay ? o.createdAt : o.distributionDate,
        hasTime: madeSameDay,
        kind: "DELIVERY" as const,
        details: `${o.doNumber} to ${o.destination}`,
        cartons: o.items.reduce((sum, i) => sum + i.qtySent, 0),
        by: o.createdBy.name || "Warehouse",
      }
    }),
    ...handovers.map((h) => ({
      id: h.id,
      at: h.updatedAt,
      hasTime: true,
      kind: "STOCK_IN" as const,
      details: `${h.handoverNumber} from Production (${uniqueSkus(h.items.map((i) => i.category))})`,
      cartons: h.items.reduce((sum, i) => sum + i.netToWarehousePcs, 0),
      by: h.warehouseStaff?.name || "Warehouse",
    })),
    ...transfers.map((t) => ({
      id: t.id,
      at: t.receivedAt!,
      hasTime: false,
      kind: "STOCK_IN" as const,
      details: `Batch ${t.batchNumber} from Production (${formatSKU(t.sku)})`,
      cartons: t.qtyProduced,
      by: t.receivedBy?.name || "Warehouse",
    })),
    ...returns.map((r) => ({
      id: r.id,
      at: r.restockedAt!,
      hasTime: true,
      kind: "RETURN" as const,
      details: `Batch ${r.batchNumber} back to stock (${formatSKU(r.sku)})`,
      cartons: r.qtyReturned,
      by: r.restockedBy || "Warehouse",
    })),
  ]
  return activity
    .filter((a) => a.cartons > 0)
    .sort((a, b) => b.at.getTime() - a.at.getTime())
    .slice(0, ACTIVITY_LIMIT)
}

export async function getWarehouseOverview() {
  const [days, activity, batches, pendingOrders] = await Promise.all([
    getStockDays(),
    getWarehouseActivity(),
    prisma.inventoryBatch.findMany({
      where: { availableBalance: { gt: 0 } },
      orderBy: { availableBalance: "desc" },
      select: { batchNumber: true, sku: true, availableBalance: true },
    }),
    prisma.bdOrderTracking.count({ where: { status: { not: "FULLY_DELIVERED" } } }),
  ])
  return {
    days,
    activity,
    batches: batches.map((b): StockBatch => ({ batchNumber: b.batchNumber, sku: b.sku, cartons: b.availableBalance })),
    pendingOrders,
  }
}
