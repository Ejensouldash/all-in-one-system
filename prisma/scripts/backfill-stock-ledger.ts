/**
 * Idempotent Historical Backfill Script: WarehouseStockLedger
 *
 * Populates `WarehouseStockLedger` from existing historical records across:
 *   1. WarehouseOpeningStock (OPENING_BALANCE)
 *   2. ProductionHandover (status RECEIVED / ACKNOWLEDGED -> PRODUCTION_HANDOVER)
 *   3. ProductionTransfer (status RECEIVED -> PRODUCTION_TRANSFER)
 *   4. GoodsReturnNote (status RESTOCKED -> CUSTOMER_RETURN_IN)
 *   5. DistributionOrder + DOLineItem (non-voided -> SALES_DELIVERY_OUT / COURIER_OUT / etc.)
 *
 * Safe to run multiple times (`idempotencyKey` skips any already-posted entry).
 * Usage: npx tsx prisma/scripts/backfill-stock-ledger.ts
 */

import "dotenv/config"
import type { StockMovementCategory } from "@prisma/client"
import { prisma } from "../../src/lib/prisma"
import { normalizeBatchNumber } from "../../src/lib/warehouse/batchFormat"
import { getBottlesPerCarton, normalizeWarehouseSku, toTotalBottles } from "../../src/lib/warehouse/stockUnits"
import {
  resolveDeliveryChannelType,
  resolveOutMovementCategory,
} from "../../src/lib/warehouse/stock-ledger-service"

async function main() {
  console.log("Starting idempotent WarehouseStockLedger backfill...")

  const fallbackUser = await prisma.user.findFirst({
    where: { role: "SUPERADMIN" },
    select: { id: true },
  }) ?? (await prisma.user.findFirst({ select: { id: true } }))

  if (!fallbackUser) {
    throw new Error("No User found in database to attribute legacy ledger entries.")
  }

  let inserted = 0
  let skipped = 0

  async function upsertLedgerRow(data: {
    idempotencyKey: string
    movementDate: Date
    direction: "IN" | "OUT"
    category: StockMovementCategory
    sku: string
    batchNumber: string
    qtyCartons: number
    qtyLooseBottles?: number
    totalBottles?: number
    vehicleNo?: string | null
    deliveryType?: "DELIVERY" | "PICKUP" | "COURIER" | "INTERNAL" | null
    destination?: string | null
    remarks?: string | null
    sourceType: string
    sourceId: string
    sourceReferenceNo?: string | null
    importBatchId?: string | null
    createdById: string
  }) {
    const sku = normalizeWarehouseSku(data.sku) || data.sku.trim()
    const batchNumber = normalizeBatchNumber(data.batchNumber)
    if (!sku || !batchNumber) return

    const qty =
      typeof data.totalBottles === "number" && data.totalBottles > 0
        ? {
            qtyCartons: Math.floor(data.totalBottles / getBottlesPerCarton(sku)),
            qtyLooseBottles: data.totalBottles % getBottlesPerCarton(sku),
            totalBottles: data.totalBottles,
          }
        : toTotalBottles(sku, data.qtyCartons, data.qtyLooseBottles ?? 0)

    if (qty.totalBottles <= 0) return

    const existing = await prisma.warehouseStockLedger.findUnique({
      where: { idempotencyKey: data.idempotencyKey },
      select: { id: true },
    })
    if (existing) {
      skipped++
      return
    }

    await prisma.warehouseStockLedger.create({
      data: {
        idempotencyKey: data.idempotencyKey,
        movementDate: data.movementDate,
        direction: data.direction,
        category: data.category,
        sku,
        batchNumber,
        qtyCartons: qty.qtyCartons,
        qtyLooseBottles: qty.qtyLooseBottles,
        totalBottles: qty.totalBottles,
        signedBottles: data.direction === "IN" ? qty.totalBottles : -qty.totalBottles,
        vehicleNo: data.vehicleNo || null,
        deliveryType: data.deliveryType || null,
        destination: data.destination || null,
        remarks: data.remarks || null,
        sourceType: data.sourceType,
        sourceId: data.sourceId,
        sourceReferenceNo: data.sourceReferenceNo || null,
        importBatchId: data.importBatchId || null,
        createdById: data.createdById,
      },
    })
    inserted++
  }

  // 1. Opening Stocks
  const openings = await prisma.warehouseOpeningStock.findMany()
  for (const os of openings) {
    await upsertLedgerRow({
      idempotencyKey: `OPENING:${os.id}`,
      movementDate: new Date(Date.UTC(os.year, os.month - 1, 1, 0, 0, 0)),
      direction: "IN",
      category: "OPENING_BALANCE",
      sku: os.sku,
      batchNumber: os.batchNumber,
      qtyCartons: os.openingQty,
      qtyLooseBottles: os.openingLooseBottles,
      totalBottles: os.openingTotalBottles > 0 ? os.openingTotalBottles : undefined,
      destination: "WAREHOUSE",
      remarks: `Opening Stock (${String(os.month).padStart(2, "0")}/${os.year})`,
      sourceType: "OPENING",
      sourceId: os.id,
      sourceReferenceNo: `OPEN-${os.year}${String(os.month).padStart(2, "0")}`,
      importBatchId: os.importBatchId,
      createdById: os.setById || fallbackUser.id,
    })
  }

  // 2. Received Production Handovers
  const handovers = await prisma.productionHandover.findMany({
    where: { status: { in: ["RECEIVED", "ACKNOWLEDGED"] } },
    include: { items: true },
  })
  for (const h of handovers) {
    for (const item of h.items) {
      if (item.netToWarehousePcs <= 0) continue
      await upsertLedgerRow({
        idempotencyKey: `HANDOVER:${h.id}:${item.id}`,
        movementDate: h.date,
        direction: "IN",
        category: "PRODUCTION_HANDOVER",
        sku: item.category,
        batchNumber: item.batchNo,
        qtyCartons: item.netToWarehousePcs,
        destination: "WAREHOUSE",
        remarks: item.remarks || item.type || "WAREHOUSE",
        sourceType: "HANDOVER",
        sourceId: h.id,
        sourceReferenceNo: h.handoverNumber,
        createdById: h.warehouseStaffId || h.productionStaffId || fallbackUser.id,
      })
    }
  }

  // 3. Received Production Transfers
  const transfers = await prisma.productionTransfer.findMany({
    where: { status: "RECEIVED" },
  })
  for (const t of transfers) {
    if (t.qtyProduced <= 0) continue
    await upsertLedgerRow({
      idempotencyKey: `TRANSFER:${t.id}`,
      movementDate: t.receivedAt || t.createdAt,
      direction: "IN",
      category: "PRODUCTION_TRANSFER",
      sku: t.sku,
      batchNumber: t.batchNumber,
      qtyCartons: t.qtyProduced,
      destination: "WAREHOUSE",
      remarks: t.remarks || "WAREHOUSE",
      sourceType: "TRANSFER",
      sourceId: t.id,
      sourceReferenceNo: `PT-${t.id.slice(0, 8).toUpperCase()}`,
      importBatchId: t.importBatchId,
      createdById: t.receivedById || fallbackUser.id,
    })
  }

  // 4. Restocked Goods Return Notes
  const returns = await prisma.goodsReturnNote.findMany({
    where: { status: "RESTOCKED" },
    include: { distributionOrder: { select: { doNumber: true, destination: true } } },
  })
  for (const r of returns) {
    if (r.qtyReturned <= 0 && r.totalBottles <= 0) continue
    await upsertLedgerRow({
      idempotencyKey: `RETURN:${r.id}`,
      movementDate: r.restockedAt || r.loggedAt,
      direction: "IN",
      category: "CUSTOMER_RETURN_IN",
      sku: r.sku,
      batchNumber: r.batchNumber,
      qtyCartons: r.qtyReturned,
      qtyLooseBottles: r.qtyLooseBottles,
      totalBottles: r.totalBottles > 0 ? r.totalBottles : undefined,
      destination: r.customerName || r.distributionOrder?.destination || "WAREHOUSE",
      remarks:
        r.remarks ||
        `RETURN ${r.customerName || r.distributionOrder?.destination || ""} (${r.reason})`.trim(),
      sourceType: "RETURN",
      sourceId: r.id,
      sourceReferenceNo: r.distributionOrder?.doNumber || `RET-${r.id.slice(0, 8).toUpperCase()}`,
      createdById: fallbackUser.id,
    })
  }

  // 5. Distribution Orders (OUT)
  const dos = await prisma.distributionOrder.findMany({
    where: { voidedAt: null },
    include: { items: true },
  })
  for (const d of dos) {
    const channel = resolveDeliveryChannelType(d.distributionMethod, d.destination)
    const category = resolveOutMovementCategory(d.distributionMethod, d.destination)
    for (const item of d.items) {
      if (item.qtySent <= 0 && item.totalBottles <= 0) continue
      await upsertLedgerRow({
        idempotencyKey: `DO:${d.id}:${item.id}`,
        movementDate: d.distributionDate,
        direction: "OUT",
        category,
        sku: item.sku,
        batchNumber: item.batchNumber,
        qtyCartons: item.qtySent,
        qtyLooseBottles: item.qtyLooseBottles,
        totalBottles: item.totalBottles > 0 ? item.totalBottles : undefined,
        vehicleNo: d.vehicleNo,
        deliveryType: channel,
        destination: d.destination,
        remarks: d.sponsorshipDetails ? `${d.destination} (${d.sponsorshipDetails})` : d.destination,
        sourceType: "DO",
        sourceId: d.id,
        sourceReferenceNo: d.doNumber,
        importBatchId: d.importBatchId,
        createdById: d.createdById || fallbackUser.id,
      })
    }
  }

  // 6. Sync InventoryBatch bottle counts from ledger
  const batches = await prisma.warehouseStockLedger.groupBy({
    by: ["sku", "batchNumber"],
    _sum: { signedBottles: true },
  })
  console.log(`Backfill complete: inserted=${inserted}, skipped=${skipped}, unique (sku,batch)=${batches.length}`)
}

main()
  .catch((err) => {
    console.error("Backfill failed:", err)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
