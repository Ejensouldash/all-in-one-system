import "server-only"

import { prisma } from "@/lib/prisma"
import type { DeliveryChannelType, StockDirection, StockMovementCategory } from "@prisma/client"
import { decodeBatchProductionDate } from "./batchFormat"
import {
  formatStockQty,
  fromTotalBottles,
  getBottlesPerCarton,
  WAREHOUSE_SKU_ORDER,
  WAREHOUSE_SKU_SPECS,
  type CanonicalWarehouseSku,
} from "./stockUnits"
import { MOVEMENT_CATEGORY_LABELS } from "./stock-ledger-service"

const MYT_OFFSET_MS = 8 * 60 * 60 * 1000

function mytDateISO(d: Date): string {
  return new Date(d.getTime() + MYT_OFFSET_MS).toISOString().slice(0, 10)
}

function mytMonthRange(year: number, month: number): { start: Date; end: Date } {
  const startISO = `${year}-${String(month).padStart(2, "0")}-01T00:00:00+08:00`
  const nextYear = month === 12 ? year + 1 : year
  const nextMonth = month === 12 ? 1 : month + 1
  const endISO = `${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00+08:00`
  return { start: new Date(startISO), end: new Date(endISO) }
}

export interface BalancingMovementRow {
  id: string
  dateISO: string
  direction: StockDirection
  category: StockMovementCategory
  categoryLabel: string
  sku: CanonicalWarehouseSku | string
  batchNumber: string
  qtyCartons: number
  qtyLooseBottles: number
  totalBottles: number
  formattedQty: string
  compactQty: string
  vehicleNo: string
  deliveryType: DeliveryChannelType | ""
  destination: string
  remarks: string
  sourceType: string
  sourceId: string | null
  sourceReferenceNo: string
  isVoided: boolean
  createdByName: string
}

export interface BalancingSkuSummary {
  sku: CanonicalWarehouseSku
  label: string
  shortLabel: string
  packSize: number
  openingBottles: number
  inBottles: number
  outBottles: number
  closingBottles: number
  openingFormatted: string
  inFormatted: string
  outFormatted: string
  closingFormatted: string
}

export interface BalancingBatchRow {
  sku: CanonicalWarehouseSku | string
  skuLabel: string
  batchNumber: string
  productionDate: string
  openingBottles: number
  productionInBottles: number
  returnInBottles: number
  totalInBottles: number
  salesOutBottles: number
  nonSoOutBottles: number
  totalOutBottles: number
  closingBottles: number
  openingFormatted: string
  inFormatted: string
  outFormatted: string
  closingFormatted: string
}

export interface BalancingReportData {
  month: number
  year: number
  inMovements: BalancingMovementRow[]
  outMovements: BalancingMovementRow[]
  skuSummaries: BalancingSkuSummary[]
  batchBalances: BalancingBatchRow[]
  totals: {
    inRowCount: number
    outRowCount: number
    openingCartonsApprox: number
    inCartonsApprox: number
    outCartonsApprox: number
    closingCartonsApprox: number
  }
}

export interface BalancingReportQuery {
  month: number
  year: number
  sku?: string
  batchSearch?: string
  category?: string
  search?: string
  includeVoided?: boolean
}

export async function getStockBalancingReport(
  query: BalancingReportQuery
): Promise<BalancingReportData> {
  const { month, year } = query
  const { start, end } = mytMonthRange(year, month)

  const [priorAgg, periodEntries] = await Promise.all([
    // Everything strictly BEFORE start of this month defines Opening Balance per (sku, batchNumber)
    prisma.warehouseStockLedger.groupBy({
      by: ["sku", "batchNumber"],
      where: {
        movementDate: { lt: start },
      },
      _sum: { signedBottles: true },
    }),
    // All ledger entries INSIDE [start, end)
    prisma.warehouseStockLedger.findMany({
      where: {
        movementDate: { gte: start, lt: end },
        ...(query.includeVoided ? {} : {}),
      },
      include: {
        createdBy: { select: { name: true } },
      },
      orderBy: [{ movementDate: "asc" }, { createdAt: "asc" }],
    }),
  ])

  const batchMap = new Map<
    string,
    {
      sku: string
      batchNumber: string
      openingBottles: number
      productionInBottles: number
      returnInBottles: number
      otherInBottles: number
      salesOutBottles: number
      nonSoOutBottles: number
      totalInBottles: number
      totalOutBottles: number
    }
  >()

  const getOrInitBatch = (sku: string, batchNumber: string) => {
    const key = `${sku}|${batchNumber}`
    let entry = batchMap.get(key)
    if (!entry) {
      entry = {
        sku,
        batchNumber,
        openingBottles: 0,
        productionInBottles: 0,
        returnInBottles: 0,
        otherInBottles: 0,
        salesOutBottles: 0,
        nonSoOutBottles: 0,
        totalInBottles: 0,
        totalOutBottles: 0,
      }
      batchMap.set(key, entry)
    }
    return entry
  }

  for (const prior of priorAgg) {
    const sum = prior._sum.signedBottles ?? 0
    if (sum === 0) continue
    const b = getOrInitBatch(prior.sku, prior.batchNumber)
    b.openingBottles += sum
  }

  const inMovements: BalancingMovementRow[] = []
  const outMovements: BalancingMovementRow[] = []

  const skuFilter = query.sku && query.sku !== "ALL" ? query.sku : null
  const batchQ = (query.batchSearch || "").trim().toLowerCase()
  const catFilter = query.category && query.category !== "ALL" ? query.category : null
  const searchQ = (query.search || "").trim().toLowerCase()

  for (const row of periodEntries) {
    const b = getOrInitBatch(row.sku, row.batchNumber)

    // Opening balance rows dated on the 1st of THIS month count as Opening Balance rather than Production IN
    if (row.category === "OPENING_BALANCE") {
      b.openingBottles += row.signedBottles
    } else if (row.direction === "IN") {
      b.totalInBottles += row.totalBottles
      if (row.category === "PRODUCTION_HANDOVER" || row.category === "PRODUCTION_TRANSFER") {
        b.productionInBottles += row.totalBottles
      } else if (row.category === "CUSTOMER_RETURN_IN") {
        b.returnInBottles += row.totalBottles
      } else {
        b.otherInBottles += row.totalBottles
      }
    } else {
      b.totalOutBottles += row.totalBottles
      if (
        row.category === "SALES_DELIVERY_OUT" ||
        row.category === "COURIER_OUT" ||
        row.category === "SELF_PICKUP_OUT"
      ) {
        b.salesOutBottles += row.totalBottles
      } else {
        b.nonSoOutBottles += row.totalBottles
      }
    }

    // Apply display filters for movement tables (excluding OPENING_BALANCE from side-by-side daily movement rows)
    if (row.category === "OPENING_BALANCE") continue
    if (!query.includeVoided && row.isVoided) continue
    if (skuFilter && row.sku !== skuFilter) continue
    if (batchQ && !row.batchNumber.toLowerCase().includes(batchQ)) continue
    if (catFilter && row.category !== catFilter) continue

    const movement: BalancingMovementRow = {
      id: row.id,
      dateISO: mytDateISO(row.movementDate),
      direction: row.direction,
      category: row.category,
      categoryLabel: MOVEMENT_CATEGORY_LABELS[row.category] || row.category,
      sku: row.sku,
      batchNumber: row.batchNumber,
      qtyCartons: row.qtyCartons,
      qtyLooseBottles: row.qtyLooseBottles,
      totalBottles: row.totalBottles,
      formattedQty: formatStockQty(row.sku, row.totalBottles),
      compactQty: formatStockQty(row.sku, row.totalBottles, { compact: true }),
      vehicleNo: row.vehicleNo || "",
      deliveryType: row.deliveryType || "",
      destination: row.destination || "",
      remarks: row.remarks || row.destination || "",
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      sourceReferenceNo: row.sourceReferenceNo || "",
      isVoided: row.isVoided,
      createdByName: row.createdBy?.name || "System",
    }

    if (searchQ) {
      const hay =
        `${movement.batchNumber} ${movement.destination} ${movement.remarks} ${movement.vehicleNo} ${movement.sourceReferenceNo} ${movement.categoryLabel}`.toLowerCase()
      if (!hay.includes(searchQ)) continue
    }

    if (row.direction === "IN") {
      inMovements.push(movement)
    } else {
      outMovements.push(movement)
    }
  }

  // Build per-SKU summary across the month (always unfiltered by text search so KPI totals remain true to the month, or filtered by skuFilter)
  const skuMap = new Map<
    CanonicalWarehouseSku,
    { opening: number; inBtl: number; outBtl: number; closing: number }
  >()
  for (const sku of WAREHOUSE_SKU_ORDER) {
    skuMap.set(sku, { opening: 0, inBtl: 0, outBtl: 0, closing: 0 })
  }

  const batchBalances: BalancingBatchRow[] = []
  for (const b of batchMap.values()) {
    const closing = b.openingBottles + b.totalInBottles - b.totalOutBottles
    if (b.openingBottles === 0 && b.totalInBottles === 0 && b.totalOutBottles === 0 && closing === 0) {
      continue
    }

    const skuEntry = skuMap.get(b.sku as CanonicalWarehouseSku)
    if (skuEntry) {
      skuEntry.opening += b.openingBottles
      skuEntry.inBtl += b.totalInBottles
      skuEntry.outBtl += b.totalOutBottles
      skuEntry.closing += closing
    }

    if (skuFilter && b.sku !== skuFilter) continue
    if (batchQ && !b.batchNumber.toLowerCase().includes(batchQ)) continue

    const spec = WAREHOUSE_SKU_SPECS[b.sku as CanonicalWarehouseSku]
    batchBalances.push({
      sku: b.sku,
      skuLabel: spec ? spec.displayLabel : b.sku,
      batchNumber: b.batchNumber,
      productionDate: decodeBatchProductionDate(b.batchNumber),
      openingBottles: b.openingBottles,
      productionInBottles: b.productionInBottles,
      returnInBottles: b.returnInBottles,
      totalInBottles: b.totalInBottles,
      salesOutBottles: b.salesOutBottles,
      nonSoOutBottles: b.nonSoOutBottles,
      totalOutBottles: b.totalOutBottles,
      closingBottles: closing,
      openingFormatted: formatStockQty(b.sku, b.openingBottles),
      inFormatted: formatStockQty(b.sku, b.totalInBottles),
      outFormatted: formatStockQty(b.sku, b.totalOutBottles),
      closingFormatted: formatStockQty(b.sku, closing),
    })
  }

  batchBalances.sort((a, b) => {
    const skuCmp = a.sku.localeCompare(b.sku)
    if (skuCmp !== 0) return skuCmp
    return a.batchNumber.localeCompare(b.batchNumber)
  })

  const skuSummaries: BalancingSkuSummary[] = WAREHOUSE_SKU_ORDER.map((sku) => {
    const spec = WAREHOUSE_SKU_SPECS[sku]
    const agg = skuMap.get(sku)!
    return {
      sku,
      label: spec.displayLabel,
      shortLabel: spec.shortLabel,
      packSize: spec.bottlesPerCarton,
      openingBottles: agg.opening,
      inBottles: agg.inBtl,
      outBottles: agg.outBtl,
      closingBottles: agg.closing,
      openingFormatted: formatStockQty(sku, agg.opening),
      inFormatted: formatStockQty(sku, agg.inBtl),
      outFormatted: formatStockQty(sku, agg.outBtl),
      closingFormatted: formatStockQty(sku, agg.closing),
    }
  })

  const sumCartons = (fn: (s: BalancingSkuSummary) => number) =>
    skuSummaries.reduce((acc, s) => acc + fromTotalBottles(s.sku, fn(s)).qtyCartons, 0)

  return {
    month,
    year,
    inMovements,
    outMovements,
    skuSummaries,
    batchBalances,
    totals: {
      inRowCount: inMovements.length,
      outRowCount: outMovements.length,
      openingCartonsApprox: sumCartons((s) => s.openingBottles),
      inCartonsApprox: sumCartons((s) => s.inBottles),
      outCartonsApprox: sumCartons((s) => s.outBottles),
      closingCartonsApprox: sumCartons((s) => s.closingBottles),
    },
  }
}

export function formatExactBottlesAsExcelCell(sku: string, totalBottles: number): number | string {
  const pack = getBottlesPerCarton(sku)
  if (totalBottles === 0) return ""
  const sign = totalBottles < 0 ? -1 : 1
  const abs = Math.abs(totalBottles)
  const ctn = Math.floor(abs / pack)
  const loose = abs % pack
  if (loose === 0) return sign * ctn
  return formatStockQty(sku, totalBottles, { compact: true })
}
