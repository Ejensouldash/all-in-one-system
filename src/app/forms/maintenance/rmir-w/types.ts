export type LabelsStatus = "PRESENT" | "NOT_PRESENT"
export type PackagingCleanliness = "CLEAN" | "NOT_CLEAN"
export type PackagingIntegrityOption =
  | "PROPERLY_SEALED"
  | "SEAL_BROKEN"
  | "SPILLAGE"
  | "DAMAGED"

export const PACKAGING_INTEGRITY_OPTIONS: Array<{
  value: PackagingIntegrityOption
  label: string
  isGood: boolean
}> = [
  { value: "PROPERLY_SEALED", label: "Properly Sealed", isGood: true },
  { value: "SEAL_BROKEN", label: "Seal Broken", isGood: false },
  { value: "SPILLAGE", label: "Spillage", isGood: false },
  { value: "DAMAGED", label: "Damaged", isGood: false },
]

/** Raw materials that come in bags/boxes of a known count, for the quantity breakdown table. */
export type RmirwLineItem = "B425" | "B800" | "CAP"

export const RMIRW_LINE_ITEMS: readonly {
  key: RmirwLineItem
  label: string
  /** Prefix in the staff's notation, e.g. "B4/162/260B = 42,120". */
  short: string
  unit: "BAG" | "BOX"
  pcsOptions: readonly number[]
}[] = [
  { key: "B425", label: "Bottle 425 ML", short: "B4", unit: "BAG", pcsOptions: [162, 181] },
  { key: "B800", label: "Bottle 800 ML", short: "B8", unit: "BAG", pcsOptions: [225] },
  { key: "CAP", label: "Cap 1881", short: "CAP", unit: "BOX", pcsOptions: [4000] },
]

export interface RmirwReceivedLine {
  item: RmirwLineItem
  /** Pieces in one bag/box: 425 ML 162 or 181, 800 ML 225, cap 4,000. */
  pcsPerUnit: number
  batchNo: string
  /** Bags (bottle) or boxes (cap). */
  qty: number
}

export function getRmirwLineItem(key: string) {
  return RMIRW_LINE_ITEMS.find((it) => it.key === key) || null
}

/** Keeps known items with an allowed bag/box size; drops empty rows. */
export function sanitizeRmirwLines(raw: unknown): RmirwReceivedLine[] {
  if (!Array.isArray(raw)) return []
  const lines: RmirwReceivedLine[] = []
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue
    const obj = entry as Record<string, unknown>
    const meta = getRmirwLineItem(String(obj.item || ""))
    if (!meta) continue
    const pcs = Number(obj.pcsPerUnit)
    // One size: use it. Several (425 ML: 162 / 181): must be picked, 0 = not picked yet.
    const pcsPerUnit =
      meta.pcsOptions.length === 1 ? meta.pcsOptions[0] : meta.pcsOptions.includes(pcs) ? pcs : 0
    const batchNo = String(obj.batchNo || "").trim().toUpperCase()
    const qtyRaw = Number(obj.qty)
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.round(qtyRaw) : 0
    if (!batchNo && qty === 0) continue
    lines.push({ item: meta.key, pcsPerUnit, batchNo, qty })
  }
  return lines
}

export interface RmirwLineGroup {
  item: RmirwLineItem
  label: string
  prefix: string
  unit: "BAG" | "BOX"
  pcsPerUnit: number
  lines: RmirwReceivedLine[]
  totalQty: number
  totalPcs: number
}

/** Groups by item and bag size, in the order of RMIRW_LINE_ITEMS and their sizes. */
export function groupRmirwLines(lines: RmirwReceivedLine[]): RmirwLineGroup[] {
  const groups: RmirwLineGroup[] = []
  for (const meta of RMIRW_LINE_ITEMS) {
    for (const pcsPerUnit of meta.pcsOptions) {
      const matching = lines.filter((l) => l.item === meta.key && l.pcsPerUnit === pcsPerUnit)
      if (matching.length === 0) continue
      const totalQty = matching.reduce((s, l) => s + l.qty, 0)
      groups.push({
        item: meta.key,
        label: meta.label,
        // "B4/162/" when the item comes in more than one bag size, else "B8/".
        prefix: meta.pcsOptions.length > 1 ? `${meta.short}/${pcsPerUnit}/` : `${meta.short}/`,
        unit: meta.unit,
        pcsPerUnit,
        lines: matching,
        totalQty,
        totalPcs: totalQty * pcsPerUnit,
      })
    }
  }
  return groups
}

/** Bottles and caps are counted apart: adding their pieces together means nothing. */
export function getRmirwTotals(groups: RmirwLineGroup[]) {
  let bottleUnits = 0
  let bottlePcs = 0
  let capUnits = 0
  let capPcs = 0
  for (const g of groups) {
    if (g.item === "CAP") {
      capUnits += g.totalQty
      capPcs += g.totalPcs
    } else {
      bottleUnits += g.totalQty
      bottlePcs += g.totalPcs
    }
  }
  return { bottleUnits, bottlePcs, capUnits, capPcs }
}

/**
 * Batch No. and Quantity Received text in the staff's notation, e.g.
 * batch "B4/162/ 045126-01 (40), 035126-02 (111), B8/ 035126-02 (54)"
 * qty   "B4/162/151B = 24,462, B8/54B = 12,150, CAP/6 BOX = 24,000".
 */
export function buildRmirwSummary(lines: RmirwReceivedLine[]): { batchNo: string; quantityReceived: string } {
  const groups = groupRmirwLines(lines)
  const batchNo = groups
    .map((g) => `${g.prefix} ${g.lines.map((l) => `${l.batchNo || "-"} (${l.qty})`).join(", ")}`)
    .join(", ")
  const quantityReceived = groups
    .map(
      (g) =>
        `${g.prefix}${g.totalQty}${g.unit === "BAG" ? "B" : " BOX"} = ${g.totalPcs.toLocaleString("en-US")}`
    )
    .join(", ")
  return { batchNo, quantityReceived }
}

export interface RMIRWRecord {
  id: string
  date: Date | string
  itemName: string
  batchNo: string
  purchaseOrderNo?: string | null
  /** Shown as "DO No." */
  invoiceNo?: string | null
  dateReceived: Date | string
  quantityReceived: string
  receivedLines?: unknown
  labelsOnPackaging: LabelsStatus | string
  quantityBalance?: string | null
  packagingCleanliness: PackagingCleanliness | string
  packagingIntegrity: string[]
  packagingOthers?: string | null
  transporterName?: string | null
  coaReceived: boolean
  msdsReceived: boolean
  supplierName: string
  supplierAddress?: string | null
  toBeStoredAt?: string | null
  typeOfPacking?: string | null
  preparedBy: string
  preparedSignature?: string | null
  verifiedBy?: string | null
  verifiedSignature?: string | null
  verifiedAt?: Date | string | null
  createdAt: Date | string
  updatedAt: Date | string
}
