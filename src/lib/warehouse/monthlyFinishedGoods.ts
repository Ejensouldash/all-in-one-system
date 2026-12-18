import { fromTotalBottles } from "@/lib/warehouse/stockUnits"

/** Shared shaping for the Monthly Finished Good Report (BOMSB-LNW-850-001-QR02): screen, print and Excel. */

export const MFG_DOC = {
  title: "MONTHLY FINISHED GOOD REPORT",
  documentNumber: "BOMSB-LNW-850-001-QR02",
  issue: "04",
  date: "01/07/2026",
} as const

export type MfgReportRow = {
  date: string
  sku: string
  batchNumber: string
  productionDate: string
  balanceOpening: number
  transferIn: number
  transferOut: number
  balanceCarryForward: number
  // Exact bottle counts (ledger path only). The legacy path only has whole cartons.
  openingBottles?: number
  inBottles?: number
  outBottles?: number
  closingBottles?: number
  preparedBy: string
}

export type MfgReportGroup = { key: string; date: string; sku: string; rows: MfgReportRow[] }

export const MFG_SKU_LABELS: Record<string, string> = {
  p425_24: "425ML X 24",
  p425_6: "425ML X 6",
  p800_12: "800ML X 12",
  p800_20: "800ML X 20",
}

// Order the product groups the way the paper form lists them.
const SKU_ORDER = ["p425_24", "p425_6", "p800_12", "p800_20"]

export const MFG_MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

// Blank rows at the bottom of the printed form / Excel, for entries written by hand.
export const MFG_BLANK_ROWS = 5

export function mfgSkuLabel(sku: string) {
  return MFG_SKU_LABELS[sku] || sku
}

function dateValue(ddmmyyyy: string) {
  const [d, m, y] = ddmmyyyy.split("/").map(Number)
  return new Date(y, (m || 1) - 1, d || 1).getTime()
}

function skuRank(sku: string) {
  const i = SKU_ORDER.indexOf(sku)
  return i === -1 ? SKU_ORDER.length : i
}

/** Group rows by (date, product type), then sort batches inside each group. */
export function groupMfgRows(rows: MfgReportRow[]): MfgReportGroup[] {
  const map = new Map<string, MfgReportGroup>()
  for (const row of rows) {
    const key = `${row.date}|${row.sku}`
    let group = map.get(key)
    if (!group) {
      group = { key, date: row.date, sku: row.sku, rows: [] }
      map.set(key, group)
    }
    group.rows.push(row)
  }
  const groups = [...map.values()]
  for (const g of groups) g.rows.sort((a, b) => a.batchNumber.localeCompare(b.batchNumber))
  groups.sort((a, b) => {
    const byDate = dateValue(a.date) - dateValue(b.date)
    if (byDate !== 0) return byDate
    const bySku = skuRank(a.sku) - skuRank(b.sku)
    if (bySku !== 0) return bySku
    return a.sku.localeCompare(b.sku)
  })
  return groups
}

export type MfgPageLine = {
  row: MfgReportRow
  group: MfgReportGroup
  /** First batch of its date + product group (gets the thick rule above it). */
  groupStart: boolean
  /** Show DATE / PRODUCT TYPE: on a group's first row, and again on the first row of every page. */
  showLead: boolean
}

export type MfgPage = { lines: MfgPageLine[]; blankRows: number; isLast: boolean }

/**
 * Splits the report into printed pages of `perPage` rows. The last page keeps `lastPageReserve`
 * rows free for the Verified By block; blank hand-entry rows fill what is left, up to MFG_BLANK_ROWS.
 */
export function paginateMfg(groups: MfgReportGroup[], perPage: number, lastPageReserve: number): MfgPage[] {
  const all: Omit<MfgPageLine, "showLead">[] = []
  for (const group of groups) {
    group.rows.forEach((row, i) => all.push({ row, group, groupStart: i === 0 }))
  }
  const chunks: (typeof all)[] = []
  for (let i = 0; i < all.length; i += perPage) chunks.push(all.slice(i, i + perPage))
  if (chunks.length === 0) chunks.push([])

  const lastCap = Math.max(1, perPage - lastPageReserve)
  const last = chunks[chunks.length - 1]
  if (last.length > lastCap) {
    chunks.splice(chunks.length - 1, 1, last.slice(0, lastCap), last.slice(lastCap))
  }

  return chunks.map((chunk, p) => {
    const isLast = p === chunks.length - 1
    return {
      lines: chunk.map((l, i) => ({ ...l, showLead: l.groupStart || i === 0 })),
      blankRows: isLast ? Math.max(0, Math.min(MFG_BLANK_ROWS, lastCap - chunk.length)) : 0,
      isLast,
    }
  })
}

/** Quantity in boxes: "-" for zero, a number of boxes, or "5 + 3 btl" when there are loose bottles. */
function boxQty(sku: string, bottles: number | undefined, cartons: number): string | number {
  if (bottles === undefined) return cartons === 0 ? "-" : cartons
  if (bottles === 0) return "-"
  const sign = bottles < 0 ? "-" : ""
  const { qtyCartons, qtyLooseBottles } = fromTotalBottles(sku, Math.abs(bottles))
  if (qtyLooseBottles === 0) return bottles < 0 ? -qtyCartons : qtyCartons
  if (qtyCartons === 0) return `${sign}${qtyLooseBottles} btl`
  return `${sign}${qtyCartons.toLocaleString("en-MY")} + ${qtyLooseBottles} btl`
}

export function showMfgQty(value: string | number) {
  return typeof value === "number" ? value.toLocaleString("en-MY") : value
}

export function mfgRowQuantities(row: MfgReportRow) {
  return {
    opening: boxQty(row.sku, row.openingBottles, row.balanceOpening),
    in: boxQty(row.sku, row.inBottles, row.transferIn),
    out: boxQty(row.sku, row.outBottles, row.transferOut),
    closing: boxQty(row.sku, row.closingBottles, row.balanceCarryForward),
  }
}
