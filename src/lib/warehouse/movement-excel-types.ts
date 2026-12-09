export const WAREHOUSE_SKU_LIST = [
  { id: "p425_24", label: "BUBBLES O2 425 ML x 24", short: "425x24" },
  { id: "p800_20", label: "BUBBLES O2 800 ML x 20", short: "800x20" },
  { id: "p800_12", label: "BUBBLES O2 800 ML x 12", short: "800x12" },
  { id: "p425_6", label: "BUBBLES O2 425 ML x 6", short: "425x6" },
] as const

export type WarehouseSkuId = (typeof WAREHOUSE_SKU_LIST)[number]["id"]

export const DISTRIBUTION_METHODS = [
  "Logistic",
  "SPX",
  "JNT",
  "NinjaVan",
  "Direct Customer",
  "Pickup",
  "Sponsorship",
] as const

export type DistributionMethod = (typeof DISTRIBUTION_METHODS)[number]

export function getSkuLabel(sku: string): string {
  const found = WAREHOUSE_SKU_LIST.find((s) => s.id === sku)
  return found ? found.label : sku
}

export interface ParsedInRow {
  id: string
  rowNumber: number
  dateISO: string // YYYY-MM-DD (MYT)
  batchNumber: string
  rawBatchNumber: string
  sku: WarehouseSkuId
  qty: number
  remarks: string
  included: boolean
  warnings: string[]
}

export interface ParsedOutRow {
  id: string
  rowNumber: number
  dateISO: string // YYYY-MM-DD (MYT)
  batchNumber: string
  rawBatchNumber: string
  sku: WarehouseSkuId
  qty: number
  vehicleNo: string
  destination: string
  rawDestination: string
  distributionMethod: DistributionMethod
  statusRaw: string
  included: boolean
  isDuplicate: boolean
  duplicateReason?: string
  warnings: string[]
}

export interface PreviewDOGroup {
  groupKey: string
  dateISO: string
  vehicleNo: string
  destination: string
  distributionMethod: DistributionMethod
  sponsorshipDetails: string | null
  items: ParsedOutRow[]
  totalQty: number
  included: boolean
}

export interface OpeningTopupPreview {
  sku: WarehouseSkuId
  batchNumber: string
  currentBalance: number
  plannedIn: number
  plannedOut: number
  shortfall: number
  month: number
  year: number
}

export interface MovementParseWarning {
  rowNumber: number
  side: "IN" | "OUT" | "WORKBOOK"
  severity: "info" | "warning" | "duplicate"
  message: string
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
  periodMonth: number
  periodYear: number
  aiUsed: boolean
  aiSummary: string
  inRows: ParsedInRow[]
  outRows: ParsedOutRow[]
  groupedDOs: PreviewDOGroup[]
  openingTopups: OpeningTopupPreview[]
  warnings: MovementParseWarning[]
  existingImport: ExistingImportNotice | null
  stats: {
    totalInRows: number
    includedInRows: number
    totalInCartons: number
    totalOutRows: number
    includedOutRows: number
    totalOutCartons: number
    groupedDOsCount: number
    suspectedDuplicatesCount: number
    openingTopupsCount: number
    openingTopupTotalCartons: number
    skuTotalsIn: Record<WarehouseSkuId, number>
    skuTotalsOut: Record<WarehouseSkuId, number>
  }
}

export interface CommitWarehouseMovementPayload {
  fileName: string
  fileHash: string
  sheetName: string
  periodMonth: number
  periodYear: number
  inRows: ParsedInRow[]
  outRows: ParsedOutRow[]
  forceReimport?: boolean
  skipExistingTransfers?: boolean
}

export interface CommitWarehouseMovementResult {
  success: boolean
  error?: string
  importBatchId?: string
  summary?: {
    inTransfersCreated: number
    inTransfersSkippedExisting: number
    openingTopupsApplied: number
    openingTopupCartons: number
    dosCreated: number
    doLineItemsCreated: number
    gatePassesCreated: number
    trackingEventsCreated: number
    skippedDuplicates: number
    totalInCartons: number
    totalOutCartons: number
    skuTotalsIn: Record<WarehouseSkuId, number>
    skuTotalsOut: Record<WarehouseSkuId, number>
  }
}

export function buildGroupedDOsFromOutRows(outRows: ParsedOutRow[]): PreviewDOGroup[] {
  const groups = new Map<string, PreviewDOGroup>()

  for (const row of outRows) {
    if (!row.included) continue
    const plateKey = row.vehicleNo.trim().toUpperCase() || "NO-PLATE"
    const destKey = row.destination.trim().toUpperCase() || "GENERAL DELIVERY"
    const groupKey = `${row.dateISO}|${plateKey}|${destKey}`

    const existing = groups.get(groupKey)
    if (existing) {
      existing.items.push(row)
      existing.totalQty += row.qty
    } else {
      const isSponsor = row.distributionMethod === "Sponsorship"
      groups.set(groupKey, {
        groupKey,
        dateISO: row.dateISO,
        vehicleNo: row.vehicleNo.trim().toUpperCase(),
        destination: row.destination.trim() || "GENERAL DELIVERY",
        distributionMethod: row.distributionMethod,
        sponsorshipDetails: isSponsor ? row.destination.trim() : null,
        items: [row],
        totalQty: row.qty,
        included: true,
      })
    }
  }

  return Array.from(groups.values()).sort((a, b) => {
    if (a.dateISO !== b.dateISO) return a.dateISO.localeCompare(b.dateISO)
    return a.groupKey.localeCompare(b.groupKey)
  })
}
