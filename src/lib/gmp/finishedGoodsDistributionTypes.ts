export type FinishedGoodsSkuKey = "p425_6" | "p425_24" | "p800_12" | "p800_20"

export const DFGDR_SKU_COLUMNS: readonly {
  key: FinishedGoodsSkuKey
  label: string
  shortLabel: string
}[] = [
  { key: "p425_6", label: "425ml x 6", shortLabel: "425ml x 6" },
  { key: "p425_24", label: "425ml x 24", shortLabel: "425ml x 24" },
  { key: "p800_12", label: "800ml x 12", shortLabel: "800ml x 12" },
  { key: "p800_20", label: "800ml x 20", shortLabel: "800ml x 20" },
] as const

export const STF_SKU_ROWS: readonly {
  itemNo: number
  key: FinishedGoodsSkuKey
  line1: string
  line2: string
  description: string
}[] = [
  { itemNo: 1, key: "p425_24", line1: "BUBBLES O2", line2: "425 ML x 24", description: "BUBBLES O2 425 ML x 24" },
  { itemNo: 2, key: "p425_6", line1: "BUBBLES O2", line2: "425 ML x 6", description: "BUBBLES O2 425 ML x 6" },
  { itemNo: 3, key: "p800_12", line1: "BUBBLES O2", line2: "800 ML x 12", description: "BUBBLES O2 800 ML x 12" },
  { itemNo: 4, key: "p800_20", line1: "BUBBLES O2", line2: "800 ML x 20", description: "BUBBLES O2 800 ML x 20" },
] as const

export const DEFAULT_DFGDR_PREPARED_BY = "Ariffin Halim"
export const DEFAULT_DFGDR_VERIFIED_BY = "Firdaus"
export const DEFAULT_DESTINATION = "BOMSB"

export function normalizeFinishedGoodsSku(raw: string | null | undefined): FinishedGoodsSkuKey {
  const s = String(raw || "")
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/-/g, "_")
  if (s === "p425_6" || (s.includes("425") && s.includes("6") && !s.includes("24"))) return "p425_6"
  if (s === "p425_24" || (s.includes("425") && s.includes("24"))) return "p425_24"
  if (s === "p800_12" || (s.includes("800") && s.includes("12"))) return "p800_12"
  if (s === "p800_20" || (s.includes("800") && s.includes("20"))) return "p800_20"
  return "p425_24"
}

export function formatSkuLabel(sku: string): string {
  const key = normalizeFinishedGoodsSku(sku)
  return DFGDR_SKU_COLUMNS.find((c) => c.key === key)?.label || sku
}

export function formatIsoToDisplayDate(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}/.test(isoDate)) return isoDate || ""
  const [y, m, d] = isoDate.slice(0, 10).split("-")
  return `${d}/${m}/${y}`
}

/** e.g. "02/12/2026 — 4 handover · 2,016 BOX · RECEIVED" for a daily form. */
export function formatStfOptionLabel(r: {
  transferDate: string
  dayDate: string | null
  handoverNumber: string
  handoverIds: string[]
  receivedCount: number
  totalBoxes: number
  status: string
}): string {
  const date = formatIsoToDisplayDate(r.transferDate)
  const boxes = `${r.totalBoxes.toLocaleString("en-US")} BOX`
  if (!r.dayDate) return `${date} — ${r.handoverNumber} (${boxes} · ${r.status})`
  const status =
    r.status === "PARTIAL" ? `PARTIAL ${r.receivedCount}/${r.handoverIds.length}` : r.status
  return `${date} — ${r.handoverIds.length} handover · ${boxes} · ${status}`
}

export interface StfBatchLine {
  batchNumber: string
  qty: number
}

export interface StfSkuRowData {
  itemNo: number
  sku: FinishedGoodsSkuKey
  line1: string
  line2: string
  description: string
  lines: StfBatchLine[]
}

export interface StfDayOverrideFields {
  transferNo: string | null
  transferTo: string | null
  transferTime: string | null
  senderName: string | null
  recipientName: string | null
  showRecipientStamp: boolean | null
  remarks: string | null
  hasItems: boolean
}

export interface ResolvedStfRecord {
  /**
   * `day:YYYY-MM-DD` for the daily form (every handover of one date on one STF),
   * the override id for a manual STF, or `ho:${handoverId}` / override id for a single handover.
   */
  id: string
  overrideId: string | null
  handoverId: string | null
  /** Handovers on this form: one for a single-handover record, all of the day's for a daily form. */
  handoverIds: string[]
  handoverNumbers: string[]
  /** Set on the daily form only: the date that groups its handovers. */
  dayDate: string | null
  /**
   * Daily form only: what its saved override sets (null/false = that field follows the handovers),
   * so an edit keeps earlier edits and leaves untouched fields on auto.
   */
  dayOverride?: StfDayOverrideFields | null
  handoverNumber: string
  isManual: boolean
  hasOverride: boolean
  /** True once the warehouse has received every handover on the form. */
  isReceived: boolean
  /** Handovers already received, out of `handoverIds.length`. */
  receivedCount: number
  status: string // PENDING | PARTIAL | RECEIVED | ACKNOWLEDGED | MANUAL
  transferDate: string // YYYY-MM-DD
  transferTo: string
  transferTime: string
  items: StfSkuRowData[]
  totalBoxes: number
  senderName: string
  senderSignature: string | null
  showSenderStamp: boolean
  recipientName: string
  recipientSignature: string | null
  showRecipientStamp: boolean
  remarks: string
  createdAt: string
}

export interface ResolvedDfgdrRow {
  rowKey: string // `hi:...` | `hd:...` | `manual:...`
  overrideId: string | null
  sourceKey: string | null
  handoverId: string | null
  handoverNumber: string | null
  isManual: boolean
  isHidden: boolean
  isEdited: boolean
  sortOrder: number
  sku: FinishedGoodsSkuKey
  qtyBox: number
  remarks: string
  batchNumber: string
  destination: string
  internalVehicleNo: string
  externalVehicleNo: string
}

export interface ResolvedDfgdrDay {
  id: string // GmpDfgdrRecord.id if saved, else `date:${distributionDate}`
  recordId: string | null
  distributionDate: string // YYYY-MM-DD
  handoverIds: string[]
  handoverNumbers: string[]
  hasOverrides: boolean
  rows: ResolvedDfgdrRow[] // visible rows only
  allRows: ResolvedDfgdrRow[] // including hidden handover rows (for restore in edit UI)
  totalBoxes: number
  preparedBy: string
  preparedSignature: string | null
  verifiedBy: string | null
  verifiedSignature: string | null
  verifiedAt: string | null
  remarks: string
}
