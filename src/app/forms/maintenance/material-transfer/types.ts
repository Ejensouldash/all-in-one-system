export type BottleSize = "425 ML" | "800 ML"
export type LabelSize = "425 ML" | "800 ML"
export type CartonBoxSize = "425 X 6" | "425 X 24" | "800 X 12" | "800 X 20"
export type CapType = "CAP 1881"
export type StandardLabelOption = "" | "Y" | "N"

/**
 * Bottle supplier bag sizes (pcs per bag). 425 ML comes in two bag sizes, so
 * each 425 ML batch row picks its own; 800 ML has a single size.
 */
export const BOTTLE_BAG_OPTIONS: Record<BottleSize, readonly number[]> = {
  "425 ML": [162, 181],
  "800 ML": [225],
}

/**
 * Default pcs per bag for a size: the only option when there is one, else 0
 * (meaning "pick a bag size"). Kept for callers that need one number per size.
 */
export const BOTTLE_PCS_PER_BAG: Record<BottleSize, number> = {
  "425 ML": 0,
  "800 ML": 225,
}

export function isValidBottleBagSize(size: BottleSize, pcsPerBag: unknown): pcsPerBag is number {
  return typeof pcsPerBag === "number" && BOTTLE_BAG_OPTIONS[size].includes(pcsPerBag)
}

/**
 * Pcs per bag for one batch row. New rows carry their own `pcsPerBag`; old
 * records (before per-row bag sizes) fall back to the section's `pcsPerBag`.
 */
export function getBottleEntryPcsPerBag(
  size: BottleSize,
  entry: Pick<BottleBatchEntry, "pcsPerBag">,
  sectionPcsPerBag?: number | null
): number {
  if (typeof entry.pcsPerBag === "number" && entry.pcsPerBag > 0) return entry.pcsPerBag
  if (BOTTLE_BAG_OPTIONS[size].length === 1) return BOTTLE_BAG_OPTIONS[size][0]
  return typeof sectionPcsPerBag === "number" && sectionPcsPerBag > 0 ? sectionPcsPerBag : 0
}

/** Bag sizes used by a section's rows, e.g. "162 / 181" or "225". */
export function describeBottleBagSizes(
  size: BottleSize,
  entries: Pick<BottleBatchEntry, "pcsPerBag" | "quantityBag">[] | undefined,
  sectionPcsPerBag?: number | null
): string {
  const used = new Set<number>()
  for (const e of entries ?? []) {
    const pcs = getBottleEntryPcsPerBag(size, e, sectionPcsPerBag)
    if (pcs > 0) used.add(pcs)
  }
  const list = used.size > 0 ? [...used] : [...BOTTLE_BAG_OPTIONS[size]]
  return list.sort((a, b) => a - b).join(" / ")
}

export const BOTTLE_SIZES: readonly BottleSize[] = ["425 ML", "800 ML"]
export const LABEL_SIZES: readonly LabelSize[] = ["425 ML", "800 ML"]
export const CARTON_BOX_SIZES: readonly CartonBoxSize[] = [
  "425 X 6",
  "425 X 24",
  "800 X 12",
  "800 X 20",
]
export const CAP_TYPES: readonly CapType[] = ["CAP 1881"]

export interface BottleBatchEntry {
  batchNumber: string
  quantityBag: string
  /** Pcs per bag for this batch (425 ML: 162 or 181, 800 ML: 225). Missing on old records. */
  pcsPerBag?: number
}

export interface BottleSectionData {
  size: BottleSize
  /** Pcs per bag when every row uses one size, else 0 (mixed). Old records: 190 / 112. */
  pcsPerBag: number
  entries: BottleBatchEntry[]
  totalBag: number
  totalPieces: number
}

export interface LabelRowData {
  size: LabelSize
  batchNumber: string
  quantityRoll: string
  standardLabel: StandardLabelOption
  customDesign: string
}

export interface CartonBoxRowData {
  size: CartonBoxSize
  batchNumber: string
  quantityPcs: string
}

export interface CapRowData {
  type: CapType
  batchNumber: string
  quantityBox: string
}

export interface MtfSubmissionInput {
  transferDate: string // YYYY-MM-DDTHH:mm (MYT)
  requestDate: string // YYYY-MM-DD (MYT)
  transferInLocation: string
  preparedBy: string[]
  receivedBy: string[]
  bottles: BottleSectionData[]
  labels: LabelRowData[]
  cartonBoxes: CartonBoxRowData[]
  caps: CapRowData[]
  remarks?: string
}

export interface MtfRecord {
  id: string
  transferDate: string | Date
  requestDate: string | Date
  transferInLocation: string
  preparedBy: string[]
  receivedBy: string[]
  bottles: BottleSectionData[]
  labels: LabelRowData[]
  cartonBoxes: CartonBoxRowData[]
  caps: CapRowData[]
  remarks?: string | null
  verifiedBy?: string | null
  verifiedSignature?: string | null
  verifiedAt?: string | Date | null
  createdAt: string | Date
  updatedAt: string | Date
}

export function parseNonNegativeNumber(value: string | number | null | undefined): number {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : 0
  }
  const trimmed = (value ?? "").trim()
  if (!trimmed) return 0
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0
}
