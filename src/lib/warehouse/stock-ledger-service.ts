import type {
  DeliveryChannelType,
  Prisma,
  StockDirection,
  StockMovementCategory,
} from "@prisma/client"
import { normalizeBatchNumber } from "./batchFormat"
import {
  formatStockQty,
  fromTotalBottles,
  getBottlesPerCarton,
  normalizeWarehouseSku,
  toTotalBottles,
} from "./stockUnits"

export interface StockLedgerEntryInput {
  idempotencyKey: string
  movementDate: Date
  direction: StockDirection
  category: StockMovementCategory
  sku: string
  batchNumber: string
  qtyCartons?: number
  qtyLooseBottles?: number
  /** Optional explicit total bottles; if omitted, computed from qtyCartons * packSize + qtyLooseBottles. */
  totalBottles?: number
  vehicleNo?: string | null
  deliveryType?: DeliveryChannelType | null
  destination?: string | null
  remarks?: string | null
  sourceType: "HANDOVER" | "TRANSFER" | "DO" | "RETURN" | "OPENING" | "IMPORT" | "MANUAL" | "REVERSAL"
  sourceId?: string | null
  sourceReferenceNo?: string | null
  importBatchId?: string | null
  reversedEntryId?: string | null
  createdById: string
}

export interface PostLedgerOptions {
  /** Allow balance to go below zero (used only when historical opening top-ups run separately). Default false. */
  allowNegativeBalance?: boolean
  /** Skip per-batch advisory lock when caller already holds locks or runs a single-writer batch import. */
  skipAdvisoryLock?: boolean
}

export interface PostLedgerResult {
  postedCount: number
  skippedCount: number
  entryIds: string[]
}

/** Map legacy/free-text distributionMethod into canonical DeliveryChannelType. */
export function resolveDeliveryChannelType(
  method?: string | null,
  destination?: string | null
): DeliveryChannelType {
  const m = String(method || "").trim().toUpperCase()
  const d = String(destination || "").trim().toUpperCase()
  if (m.includes("PICKUP") || m.includes("SELF") || m.includes("COLLECT")) return "PICKUP"
  if (
    m.includes("SPX") ||
    m.includes("SHOPEE") ||
    m.includes("JNT") ||
    m.includes("J&T") ||
    m.includes("NINJA") ||
    m.includes("COURIER") ||
    m.includes("CITY") ||
    m.includes("POS") ||
    m.includes("FLASH") ||
    m.includes("DHL") ||
    m.includes("GDEX")
  ) {
    return "COURIER"
  }
  if (
    m.includes("STAFF") ||
    m.includes("SAMPLE") ||
    m.includes("QC") ||
    m.includes("DAMAGE") ||
    m.includes("INTERNAL") ||
    d.includes("STAFF") ||
    d.includes("QC SAMPLE") ||
    d.includes("DAMAGE")
  ) {
    return "INTERNAL"
  }
  return "DELIVERY"
}

/** Map distribution method / destination into canonical StockMovementCategory for OUT flows. */
export function resolveOutMovementCategory(
  method?: string | null,
  destination?: string | null
): StockMovementCategory {
  const m = String(method || "").trim().toUpperCase()
  const d = String(destination || "").trim().toUpperCase()
  const combined = `${m} ${d}`

  if (m === "STAFF_PURCHASE_OUT" || combined.includes("STAFF PURCHASE") || combined.includes("BELIAN STAFF")) {
    return "STAFF_PURCHASE_OUT"
  }
  if (m === "QC_SAMPLE_OUT" || combined.includes("QC SAMPLE") || combined.includes("SAMPLE") || combined.includes("RETENTION")) {
    return "QC_SAMPLE_OUT"
  }
  if (m === "SPONSORSHIP_OUT" || combined.includes("SPONSOR") || combined.includes("TAHFIZ") || combined.includes("EVENT") || combined.includes("DERMA")) {
    return "SPONSORSHIP_OUT"
  }
  if (m === "REPLACEMENT_OUT" || combined.includes("REPLACE") || combined.includes("GANTI")) {
    return "REPLACEMENT_OUT"
  }
  if (m === "DAMAGE_WRITEOFF_OUT" || combined.includes("DAMAGE") || combined.includes("ROSAK") || combined.includes("WRITE OFF")) {
    return "DAMAGE_WRITEOFF_OUT"
  }
  if (
    m === "COURIER_OUT" ||
    m.includes("SPX") ||
    m.includes("JNT") ||
    m.includes("NINJA") ||
    m.includes("COURIER") ||
    combined.includes("SHOPEE") ||
    combined.includes("TIKTOK") ||
    combined.includes("LAZADA") ||
    combined.includes("CITY LINK")
  ) {
    return "COURIER_OUT"
  }
  if (m === "SELF_PICKUP_OUT" || m.includes("PICKUP") || m.includes("SELF")) {
    return "SELF_PICKUP_OUT"
  }
  return "SALES_DELIVERY_OUT"
}

export const MOVEMENT_CATEGORY_LABELS: Record<StockMovementCategory, string> = {
  OPENING_BALANCE: "Opening Balance",
  PRODUCTION_HANDOVER: "Production Handover",
  PRODUCTION_TRANSFER: "Production Transfer",
  CUSTOMER_RETURN_IN: "Customer Return (IN)",
  SALES_DELIVERY_OUT: "Customer Delivery",
  COURIER_OUT: "Courier / E-Commerce",
  SELF_PICKUP_OUT: "Self Pickup",
  STAFF_PURCHASE_OUT: "Staff Purchase",
  QC_SAMPLE_OUT: "QC / Sample",
  SPONSORSHIP_OUT: "Sponsorship / Event",
  REPLACEMENT_OUT: "Replacement",
  DAMAGE_WRITEOFF_OUT: "Damage / Write-off",
  ADJUSTMENT_IN: "Adjustment (IN)",
  ADJUSTMENT_OUT: "Adjustment (OUT)",
  REVERSAL_IN: "Reversal (Void OUT)",
  REVERSAL_OUT: "Reversal (Void IN)",
}

/**
 * Resolve exact available bottles on an InventoryBatch row, safely falling back to
 * `availableBalance * bottlesPerCarton` for pre-migration legacy rows where `availableBottles` was 0.
 */
export function resolveBatchAvailableBottles(batch: {
  sku: string
  availableBalance: number
  availableBottles: number
  totalBottlesIn?: number
  totalBottlesOut?: number
}): number {
  if (batch.availableBottles !== 0) return batch.availableBottles
  if ((batch.totalBottlesIn ?? 0) !== 0 || (batch.totalBottlesOut ?? 0) !== 0) {
    return batch.availableBottles
  }
  return batch.availableBalance * getBottlesPerCarton(batch.sku)
}

/**
 * Atomically post one or more immutable ledger entries and update `InventoryBatch`
 * inside an active Prisma transaction.
 *
 * Idempotency is guaranteed by `idempotencyKey`: duplicate calls with the same key
 * are skipped without double-mutating `InventoryBatch`.
 */
export async function postStockLedgerEntries(
  tx: Prisma.TransactionClient,
  inputs: StockLedgerEntryInput[],
  options: PostLedgerOptions = {}
): Promise<PostLedgerResult> {
  if (inputs.length === 0) {
    return { postedCount: 0, skippedCount: 0, entryIds: [] }
  }

  // Filter out already-posted idempotency keys in one query
  const keys = Array.from(new Set(inputs.map((i) => i.idempotencyKey)))
  const existing = await tx.warehouseStockLedger.findMany({
    where: { idempotencyKey: { in: keys } },
    select: { id: true, idempotencyKey: true },
  })
  const existingKeySet = new Set(existing.map((e) => e.idempotencyKey))

  const seenInBatch = new Set<string>()
  const pending: StockLedgerEntryInput[] = []
  let skippedCount = 0

  for (const item of inputs) {
    if (existingKeySet.has(item.idempotencyKey) || seenInBatch.has(item.idempotencyKey)) {
      skippedCount++
      continue
    }
    seenInBatch.add(item.idempotencyKey)
    pending.push(item)
  }

  if (pending.length === 0) {
    return {
      postedCount: 0,
      skippedCount,
      entryIds: existing.map((e) => e.id),
    }
  }

  // Acquire deterministic per-(sku, batchNumber) advisory locks in sorted order to prevent deadlocks
  const normalizedItems = pending.map((item) => {
    const sku = normalizeWarehouseSku(item.sku) || item.sku.trim()
    const batchNumber = normalizeBatchNumber(item.batchNumber)
    if (!sku || !batchNumber) {
      throw new Error(`Invalid SKU or Batch Number for ledger entry (${item.idempotencyKey}).`)
    }
    const normQty =
      typeof item.totalBottles === "number" && item.totalBottles >= 0
        ? fromTotalBottles(sku, item.totalBottles)
        : toTotalBottles(sku, item.qtyCartons ?? 0, item.qtyLooseBottles ?? 0)

    if (normQty.totalBottles <= 0) {
      throw new Error(`Ledger entry quantity must be greater than 0 (${sku} / ${batchNumber}).`)
    }
    const signedBottles = item.direction === "IN" ? normQty.totalBottles : -normQty.totalBottles
    return {
      ...item,
      sku,
      batchNumber,
      qtyCartons: normQty.qtyCartons,
      qtyLooseBottles: normQty.qtyLooseBottles,
      totalBottles: normQty.totalBottles,
      signedBottles,
    }
  })

  if (!options.skipAdvisoryLock) {
    const lockKeys = Array.from(
      new Set(normalizedItems.map((i) => `stock-ledger:${i.sku}|${i.batchNumber}`))
    ).sort()
    for (const lockKey of lockKeys) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`
    }
  }

  // Aggregate per-batch deltas and validate balances for OUT entries
  const batchDeltaMap = new Map<
    string,
    { sku: string; batchNumber: string; inBottles: number; outBottles: number; netBottles: number }
  >()

  for (const item of normalizedItems) {
    const key = `${item.sku}|${item.batchNumber}`
    const current = batchDeltaMap.get(key) || {
      sku: item.sku,
      batchNumber: item.batchNumber,
      inBottles: 0,
      outBottles: 0,
      netBottles: 0,
    }
    if (item.direction === "IN") {
      current.inBottles += item.totalBottles
      current.netBottles += item.totalBottles
    } else {
      current.outBottles += item.totalBottles
      current.netBottles -= item.totalBottles
    }
    batchDeltaMap.set(key, current)
  }

  // Update each affected InventoryBatch atomically
  for (const delta of batchDeltaMap.values()) {
    const pack = getBottlesPerCarton(delta.sku)
    const existingBatch = await tx.inventoryBatch.findUnique({
      where: { sku_batchNumber: { sku: delta.sku, batchNumber: delta.batchNumber } },
    })

    const curInBottles = existingBatch
      ? existingBatch.totalBottlesIn !== 0 || existingBatch.totalQtyIn === 0
        ? existingBatch.totalBottlesIn
        : existingBatch.totalQtyIn * pack
      : 0
    const curOutBottles = existingBatch
      ? existingBatch.totalBottlesOut !== 0 || existingBatch.totalQtyOut === 0
        ? existingBatch.totalBottlesOut
        : existingBatch.totalQtyOut * pack
      : 0
    const curAvailBottles = existingBatch ? resolveBatchAvailableBottles(existingBatch) : 0

    const nextInBottles = curInBottles + delta.inBottles
    const nextOutBottles = curOutBottles + delta.outBottles
    const nextAvailBottles = curAvailBottles + delta.netBottles

    if (!options.allowNegativeBalance && delta.outBottles > 0 && nextAvailBottles < 0) {
      throw new Error(
        `Insufficient stock for ${delta.sku} batch ${delta.batchNumber}. Available: ${formatStockQty(
          delta.sku,
          curAvailBottles
        )}, Requested OUT: ${formatStockQty(delta.sku, delta.outBottles)}.`
      )
    }

    const nextTotalQtyIn = Math.floor(nextInBottles / pack)
    const nextTotalQtyOut = Math.floor(nextOutBottles / pack)
    const nextAvailableBalance = Math.floor(nextAvailBottles / pack)

    if (existingBatch) {
      await tx.inventoryBatch.update({
        where: { id: existingBatch.id },
        data: {
          totalBottlesIn: nextInBottles,
          totalBottlesOut: nextOutBottles,
          availableBottles: nextAvailBottles,
          totalQtyIn: nextTotalQtyIn,
          totalQtyOut: nextTotalQtyOut,
          availableBalance: nextAvailableBalance,
        },
      })
    } else {
      await tx.inventoryBatch.create({
        data: {
          sku: delta.sku,
          batchNumber: delta.batchNumber,
          totalBottlesIn: nextInBottles,
          totalBottlesOut: nextOutBottles,
          availableBottles: nextAvailBottles,
          totalQtyIn: nextTotalQtyIn,
          totalQtyOut: nextTotalQtyOut,
          availableBalance: nextAvailableBalance,
        },
      })
    }
  }

  // Insert immutable ledger entries
  const createdIds: string[] = []
  for (const item of normalizedItems) {
    const created = await tx.warehouseStockLedger.create({
      data: {
        idempotencyKey: item.idempotencyKey,
        movementDate: item.movementDate,
        direction: item.direction,
        category: item.category,
        sku: item.sku,
        batchNumber: item.batchNumber,
        qtyCartons: item.qtyCartons,
        qtyLooseBottles: item.qtyLooseBottles,
        totalBottles: item.totalBottles,
        signedBottles: item.signedBottles,
        vehicleNo: item.vehicleNo || null,
        deliveryType: item.deliveryType || null,
        destination: item.destination || null,
        remarks: item.remarks || null,
        sourceType: item.sourceType,
        sourceId: item.sourceId || null,
        sourceReferenceNo: item.sourceReferenceNo || null,
        importBatchId: item.importBatchId || null,
        reversedEntryId: item.reversedEntryId || null,
        createdById: item.createdById,
      },
      select: { id: true },
    })
    createdIds.push(created.id)
  }

  return {
    postedCount: createdIds.length,
    skippedCount,
    entryIds: createdIds,
  }
}

/**
 * Void and reverse all active ledger entries for a given source record (e.g. a DistributionOrder).
 * Originals stay in the ledger with `isVoided = true`, and mirror REVERSAL entries restore `InventoryBatch`.
 */
export async function voidAndReverseLedgerEntries(
  tx: Prisma.TransactionClient,
  params: {
    sourceType: string
    sourceId: string
    reason: string
    actorId: string
    reversalDate?: Date
  }
): Promise<{ reversedCount: number }> {
  const originals = await tx.warehouseStockLedger.findMany({
    where: {
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      isVoided: false,
      reversedEntryId: null,
    },
  })

  if (originals.length === 0) {
    return { reversedCount: 0 }
  }

  await tx.warehouseStockLedger.updateMany({
    where: { id: { in: originals.map((o) => o.id) } },
    data: { isVoided: true },
  })

  const reversalInputs: StockLedgerEntryInput[] = originals.map((orig) => {
    const mirrorDir: StockDirection = orig.direction === "OUT" ? "IN" : "OUT"
    const mirrorCat: StockMovementCategory = mirrorDir === "IN" ? "REVERSAL_IN" : "REVERSAL_OUT"
    return {
      idempotencyKey: `REVERSAL:${orig.id}`,
      movementDate: params.reversalDate || new Date(),
      direction: mirrorDir,
      category: mirrorCat,
      sku: orig.sku,
      batchNumber: orig.batchNumber,
      totalBottles: orig.totalBottles,
      vehicleNo: orig.vehicleNo,
      deliveryType: orig.deliveryType,
      destination: orig.destination,
      remarks: `VOID ${orig.sourceReferenceNo || orig.sourceId}: ${params.reason}`,
      sourceType: "REVERSAL",
      sourceId: orig.sourceId,
      sourceReferenceNo: orig.sourceReferenceNo ? `VOID-${orig.sourceReferenceNo}` : null,
      reversedEntryId: orig.id,
      createdById: params.actorId,
    }
  })

  const res = await postStockLedgerEntries(tx, reversalInputs, {
    allowNegativeBalance: true,
  })

  return { reversedCount: res.postedCount }
}

/**
 * Recompute an `InventoryBatch` row's totals strictly from `WarehouseStockLedger`.
 * Used during batch rollbacks and integrity checks so balances never drift.
 */
export async function recomputeInventoryBatchFromLedger(
  tx: Prisma.TransactionClient,
  sku: string,
  batchNumber: string
): Promise<void> {
  const normSku = normalizeWarehouseSku(sku) || sku.trim()
  const normBatch = normalizeBatchNumber(batchNumber)
  const pack = getBottlesPerCarton(normSku)

  const agg = await tx.warehouseStockLedger.groupBy({
    by: ["direction"],
    where: { sku: normSku, batchNumber: normBatch },
    _sum: { totalBottles: true },
  })

  let inBottles = 0
  let outBottles = 0
  for (const row of agg) {
    if (row.direction === "IN") inBottles += row._sum.totalBottles ?? 0
    if (row.direction === "OUT") outBottles += row._sum.totalBottles ?? 0
  }
  const availBottles = inBottles - outBottles

  const existing = await tx.inventoryBatch.findUnique({
    where: { sku_batchNumber: { sku: normSku, batchNumber: normBatch } },
  })

  if (!existing && inBottles === 0 && outBottles === 0) return

  if (existing) {
    await tx.inventoryBatch.update({
      where: { id: existing.id },
      data: {
        totalBottlesIn: inBottles,
        totalBottlesOut: outBottles,
        availableBottles: availBottles,
        totalQtyIn: Math.floor(inBottles / pack),
        totalQtyOut: Math.floor(outBottles / pack),
        availableBalance: Math.floor(availBottles / pack),
      },
    })
  } else {
    await tx.inventoryBatch.create({
      data: {
        sku: normSku,
        batchNumber: normBatch,
        totalBottlesIn: inBottles,
        totalBottlesOut: outBottles,
        availableBottles: availBottles,
        totalQtyIn: Math.floor(inBottles / pack),
        totalQtyOut: Math.floor(outBottles / pack),
        availableBalance: Math.floor(availBottles / pack),
      },
    })
  }
}
