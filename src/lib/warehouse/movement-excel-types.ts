/**
 * Shared types and pure helpers for Warehouse Stock Movement Excel Import
 * (Multi-sheet REPORT BALANCING STOCK workbooks + single-sheet monthly logs).
 */

import { getBottlesPerCarton, toTotalBottles } from "./stockUnits"

export type WarehouseSkuId = "p425_24" | "p800_20" | "p800_12" | "p425_6"

export const WAREHOUSE_SKU_LIST: Array<{ id: WarehouseSkuId; label: string; shortLabel: string }> = [
  { id: "p425_24", label: "425ml × 24", shortLabel: "425x24" },
  { id: "p800_20", label: "800ml × 20", shortLabel: "800x20" },
  { id: "p800_12", label: "800ml × 12", shortLabel: "800x12" },
  { id: "p425_6", label: "425ml × 6", shortLabel: "425X6" },
]

export const DISTRIBUTION_METHODS = [
  "Logistic",
  "SPX",
  "JNT",
  "NinjaVan",
  "Direct Customer",
  "Pickup",
  "Sponsorship",
  "Staff Purchase",
  "QC Sample",
  "Replacement",
  "Damage Write-Off",
] as const

export type DistributionMethod = (typeof DISTRIBUTION_METHODS)[number]

export type DeliveryTypeTag = "DELIVERY" | "PICKUP" | "COURIER" | "INTERNAL"

export interface ParsedInRow {
  id: string
  sheetName: string
  periodMonth: number
  periodYear: number
  rowNumber: number
  dateISO: string
  batchNumber: string
  rawBatchNumber: string
  sku: WarehouseSkuId
  qty: number // Whole cartons
  qtyLooseBottles: number
  totalBottles: number
  rawQtyText?: string
  remarks: string
  isReturn: boolean
  included: boolean
  isDuplicate: boolean
  duplicateReason?: string
  warnings: string[]
}

export interface ParsedOutRow {
  id: string
  sheetName: string
  periodMonth: number
  periodYear: number
  rowNumber: number
  dateISO: string
  batchNumber: string
  rawBatchNumber: string
  sku: WarehouseSkuId
  qty: number // Whole cartons
  qtyLooseBottles: number
  totalBottles: number
  rawQtyText?: string
  vehicleNo: string
  dragFillPlateSuggested?: string
  destination: string
  rawDestination: string
  distributionMethod: DistributionMethod
  deliveryType: DeliveryTypeTag
  statusRaw: string
  included: boolean
  isDuplicate: boolean
  duplicateReason?: string
  warnings: string[]
}

export interface GroupedDOPreview {
  groupKey: string
  sheetName: string
  dateISO: string
  vehicleNo: string
  destination: string
  distributionMethod: DistributionMethod
  deliveryType: DeliveryTypeTag
  totalCartons: number
  totalLooseBottles: number
  totalBottles: number
  lineCount: number
  rowIds: string[]
  items: Array<{
    sku: WarehouseSkuId
    batchNumber: string
    qty: number
    qtyLooseBottles: number
    totalBottles: number
  }>
}

export interface OpeningTopupPreview {
  sku: WarehouseSkuId
  batchNumber: string
  currentBalance: number // Cartons
  currentBottles: number
  plannedIn: number // Cartons
  plannedInBottles: number
  plannedOut: number // Cartons
  plannedOutBottles: number
  shortfall: number // Whole cartons rounded up for legacy display
  shortfallBottles: number
  month: number
  year: number
}

export interface ParseWarning {
  sheetName: string
  rowNumber?: number
  side: "IN" | "OUT" | "GENERAL"
  severity: "info" | "warning" | "duplicate"
  message: string
}

export interface ParsedSheetSummary {
  sheetName: string
  periodMonth: number
  periodYear: number
  inRowsCount: number
  outRowsCount: number
  duplicatesCount: number
  looseBottlesCount: number
  dragFillPlatesCount: number
  warningsCount: number
}

export interface ExistingImportNotice {
  id: string
  fileName: string
  createdAt: string
  doCreatedCount: number
  inRowsCount: number
}

export interface WarehouseMovementParseResult {
  fileName: string
  fileHash: string
  sheetName: string
  sheetNames: string[]
  sheets: ParsedSheetSummary[]
  periodMonth: number
  periodYear: number
  aiUsed: boolean
  aiSummary: string
  inRows: ParsedInRow[]
  outRows: ParsedOutRow[]
  groupedDOs: GroupedDOPreview[]
  openingTopups: OpeningTopupPreview[]
  warnings: ParseWarning[]
  existingImport: ExistingImportNotice | null
  stats: {
    totalInRows: number
    includedInRows: number
    totalInCartons: number
    totalInBottles: number
    totalOutRows: number
    includedOutRows: number
    totalOutCartons: number
    totalOutBottles: number
    groupedDOsCount: number
    suspectedDuplicatesCount: number
    looseBottleRowsCount: number
    dragFillPlatesCount: number
    openingTopupsCount: number
    openingTopupTotalCartons: number
    openingTopupTotalBottles: number
    skuTotalsIn: Record<WarehouseSkuId, number>
    skuTotalsOut: Record<WarehouseSkuId, number>
  }
}

export interface CommitWarehouseMovementPayload {
  fileName: string
  fileHash: string
  sheetName: string
  sheetNames?: string[]
  periodMonth: number
  periodYear: number
  inRows: ParsedInRow[]
  outRows: ParsedOutRow[]
  forceReimport?: boolean
}

export interface CommitWarehouseMovementResult {
  success: boolean
  batchId?: string
  error?: string
  summary?: {
    inTransfersCreated: number
    inReturnsCreated: number
    inTransfersSkipped: number
    openingTopupsCreated: number
    openingTopupCartons: number
    openingTopupBottles: number
    dosCreated: number
    doLineItemsCreated: number
    gatePassesCreated: number
    ledgerEntriesPosted: number
    totalInCartons: number
    totalOutCartons: number
    totalInBottles: number
    totalOutBottles: number
    skippedDuplicates: number
  }
}

export function buildGroupedDOsFromOutRows(outRows: ParsedOutRow[]): GroupedDOPreview[] {
  const map = new Map<string, GroupedDOPreview>()

  for (const row of outRows) {
    if (!row.included) continue
    const bottles =
      row.totalBottles > 0
        ? row.totalBottles
        : toTotalBottles(row.sku, row.qty, row.qtyLooseBottles || 0).totalBottles
    if (bottles <= 0) continue

    const normVehicle = (row.vehicleNo || "").trim().toUpperCase()
    const normDest = (row.destination || "GENERAL DELIVERY").trim().toUpperCase()
    const key = `${row.dateISO}|${normVehicle || "NO_VEHICLE"}|${normDest}|${row.deliveryType || "DELIVERY"}`

    let group = map.get(key)
    if (!group) {
      group = {
        groupKey: key,
        sheetName: row.sheetName || "",
        dateISO: row.dateISO,
        vehicleNo: normVehicle,
        destination: row.destination || "GENERAL DELIVERY",
        distributionMethod: row.distributionMethod,
        deliveryType: row.deliveryType || "DELIVERY",
        totalCartons: 0,
        totalLooseBottles: 0,
        totalBottles: 0,
        lineCount: 0,
        rowIds: [],
        items: [],
      }
      map.set(key, group)
    }

    group.rowIds.push(row.id)
    group.lineCount += 1
    group.totalBottles += bottles

    const existingItem = group.items.find(
      (it) => it.sku === row.sku && it.batchNumber === row.batchNumber
    )
    if (existingItem) {
      existingItem.totalBottles += bottles
      const pack = getBottlesPerCarton(row.sku)
      existingItem.qty = Math.floor(existingItem.totalBottles / pack)
      existingItem.qtyLooseBottles = existingItem.totalBottles % pack
    } else {
      const pack = getBottlesPerCarton(row.sku)
      group.items.push({
        sku: row.sku,
        batchNumber: row.batchNumber,
        qty: Math.floor(bottles / pack),
        qtyLooseBottles: bottles % pack,
        totalBottles: bottles,
      })
    }
  }

  for (const g of map.values()) {
    g.totalCartons = g.items.reduce((s, it) => s + it.qty, 0)
    g.totalLooseBottles = g.items.reduce((s, it) => s + it.qtyLooseBottles, 0)
  }

  return Array.from(map.values()).sort((a, b) => {
    if (a.dateISO !== b.dateISO) return a.dateISO.localeCompare(b.dateISO)
    return a.destination.localeCompare(b.destination)
  })
}

export function getSkuLabel(sku: WarehouseSkuId): string {
  return WAREHOUSE_SKU_LIST.find((s) => s.id === sku)?.label ?? sku
}
