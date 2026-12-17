export type BottleSize = "425 ML" | "800 ML"
export type LabelSize = "425 ML" | "800 ML"
export type CartonBoxSize = "425 X 6" | "425 X 24" | "800 X 12" | "800 X 20"
export type CapType = "CAP 1881"
export type StandardLabelOption = "" | "Y" | "N"

export const BOTTLE_PCS_PER_BAG: Record<BottleSize, number> = {
  "425 ML": 190,
  "800 ML": 112,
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
}

export interface BottleSectionData {
  size: BottleSize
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
