export type ProductSheetGroup = "800MLX20" | "800MLX12" | "425MLX24" | "425MLX6" | "ALL"

export type ProductDecisionCategoryValue = "HOLD" | "RELEASE" | "DISPOSED" | "INTERNAL"

export type ProductLabStatusValue =
  | "NOT_SENT"
  | "SENT_TO_LAB"
  | "PENDING_RESULT"
  | "RESULT_RECEIVED"

export interface CoaTestParameter {
  parameter: string
  unit: string
  testMethod: string
  result: string
  qcFlag?: "OK" | "ATTENTION"
  qcHint?: string
}

export interface CoaSampleAttachment {
  linkId: string
  sampleId: string
  documentId: string
  fileName: string
  labVendorName: string | null
  labAddress: string | null
  labContact: string | null
  labJobNo: string | null
  reportStage: string // PRELIMINARY | FINAL | UNKNOWN
  reportNo: string | null
  labSampleId: string | null
  sampleMarkingRaw: string
  batchNo: string
  bottleSize: string
  sampleDescription: string | null
  pageRange: string | null
  reportedDate: string | null
  sampleReceivedDate: string | null
  testingPeriod: string | null
  sampleCondition: string | null
  testResults: CoaTestParameter[]
  verdictLabel: string
  verdictNotes: string | null
  confirmedByName: string | null
  confirmedAt: string
  uploadedByName: string | null
  uploadedAt: string
}

export interface DailyKarShiftSource {
  reportId: string
  shift: string
  line: string
  status: string
  qty: number
}

export interface ProductHoldReleaseRow {
  rowKey: string // `${productionDate}|${sku}|${batchNo}|${allocationType}`
  recordId: string | null
  productionDate: string // YYYY-MM-DD
  dateDisplay: string // DD/MM/YYYY
  week: number
  dayName: string // MONDAY..SUNDAY
  sku: string // 800MLX20 | 800MLX12 | 425MLX24 | 425MLX6
  bottleSize: string // 800 | 425
  sheetGroup: Exclude<ProductSheetGroup, "ALL">
  batchNo: string
  allocationType: string // STANDARD | OMEGA | MFL | GIANT | ...
  quantity: number
  hasPendingKar: boolean
  shiftSources: DailyKarShiftSource[]
  dateVerifiedText: string
  decisionCategory: ProductDecisionCategoryValue
  decisionLabel: string
  qcCheckText: string
  labStatus: ProductLabStatusValue
  labSentDate: string | null // YYYY-MM-DD
  labVendorName: string
  labResultLabel: string
  coaAttachments: CoaSampleAttachment[]
  auditCount: number
  updatedByName: string | null
  updatedAt: string | null
}

export interface ProductHoldReleaseKpi {
  totalRows: number
  holdRows: number
  holdBoxes: number
  releasedRows: number
  releasedBoxes: number
  disposedRows: number
  disposedBoxes: number
  pendingLabRows: number
  coaAttachedRows: number
}

export interface ProductHoldReleaseAuditItem {
  id: string
  field: string
  oldValue: string | null
  newValue: string | null
  note: string | null
  actorName: string
  createdAt: string
}

export interface ExtractedCoaSample {
  reportNo: string
  sampleId: string
  sampleMarkingRaw: string
  batchNo: string
  bottleSize: "425" | "800" | "UNKNOWN"
  sampleDescription: string
  pageRange: string
  testResults: CoaTestParameter[]
  hasAttentionFlags: boolean
  attentionCount: number
}

export interface ExtractedCoaDocument {
  labVendorName: string
  labAddress: string
  labContact: string
  labJobNo: string
  reportStage: "PRELIMINARY" | "FINAL" | "UNKNOWN"
  reportedDate: string
  sampleReceivedDate: string
  testingPeriod: string
  sampleCondition: string
  confidence: number
  warnings: string[]
  samples: ExtractedCoaSample[]
}

export const PRODUCT_SHEET_TABS: Array<{ id: ProductSheetGroup; label: string; shortLabel: string }> = [
  { id: "800MLX20", label: "800MLX20", shortLabel: "800MLX20" },
  { id: "800MLX12", label: "800MLX12", shortLabel: "800MLX12" },
  { id: "425MLX24", label: "425MLX24", shortLabel: "425MLX24" },
  { id: "425MLX6", label: "425MLX6", shortLabel: "425MLX6" },
  { id: "ALL", label: "All SKUs", shortLabel: "ALL" },
]

export const LAB_STATUS_LABELS: Record<ProductLabStatusValue, string> = {
  NOT_SENT: "Not Sent",
  SENT_TO_LAB: "Sent to Lab",
  PENDING_RESULT: "Pending Result",
  RESULT_RECEIVED: "Result Received",
}

export const DECISION_CATEGORY_LABELS: Record<ProductDecisionCategoryValue, string> = {
  HOLD: "Hold",
  RELEASE: "Release",
  DISPOSED: "Disposed",
  INTERNAL: "Staff / Sponsor / Tahfiz",
}

export const COA_VERDICT_OPTIONS = [
  "COA PASSED",
  "COA FAILED",
  "ND",
  "DETECTED",
  "PENDING RESULT",
] as const

export function normalizeProductTypeToSku(rawProductType: string): {
  sku: string
  bottleSize: "800" | "425"
  sheetGroup: Exclude<ProductSheetGroup, "ALL">
} | null {
  const key = (rawProductType || "").trim().toLowerCase().replace(/\s+/g, "")
  if (key === "p800_20" || key === "800mlx20") {
    return { sku: "800MLX20", bottleSize: "800", sheetGroup: "800MLX20" }
  }
  if (key === "p800_12" || key === "800mlx12") {
    return { sku: "800MLX12", bottleSize: "800", sheetGroup: "800MLX12" }
  }
  if (key === "p425_24" || key === "425mlx24") {
    return { sku: "425MLX24", bottleSize: "425", sheetGroup: "425MLX24" }
  }
  if (key === "p425_6" || key === "425mlx6") {
    return { sku: "425MLX6", bottleSize: "425", sheetGroup: "425MLX6" }
  }
  return null
}

export function normalizeAllocationType(type?: string | null, otherType?: string | null): string {
  const t = (type || "").trim()
  if (!t) return "STANDARD"
  const lower = t.toLowerCase()
  if (lower === "standard" || lower === "standard front") return "STANDARD"
  if (lower === "others" || lower === "other") {
    const custom = (otherType || "").trim()
    return custom ? custom.toUpperCase() : "OTHERS"
  }
  return t.toUpperCase()
}

export function defaultDecisionForAllocation(allocationType: string): {
  decisionCategory: ProductDecisionCategoryValue
  decisionLabel: string
} {
  if (!allocationType || allocationType === "STANDARD") {
    return { decisionCategory: "HOLD", decisionLabel: "HOLD" }
  }
  return { decisionCategory: "HOLD", decisionLabel: `HOLD (${allocationType})` }
}

export function inferDecisionCategory(label: string): ProductDecisionCategoryValue {
  const upper = (label || "").trim().toUpperCase()
  if (!upper) return "HOLD"
  if (upper.includes("DISPOSED") || upper.includes("DISPOSE") || upper.includes("REJECT")) {
    return "DISPOSED"
  }
  if (upper.includes("RELEASE")) {
    return "RELEASE"
  }
  if (
    upper.includes("STAFF PURCHASE") ||
    upper.includes("STAFF BELI") ||
    upper.includes("VISITOR") ||
    upper.includes("TAHFIZ") ||
    upper.includes("INTERNAL")
  ) {
    return "INTERNAL"
  }
  return "HOLD"
}

export function buildRowKey(
  productionDate: string,
  sku: string,
  batchNo: string,
  allocationType: string,
): string {
  return `${productionDate}|${sku}|${batchNo}|${allocationType}`
}

const DAY_NAMES = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"]

export function getIsoWeekNumber(dateUtc: Date): number {
  const d = new Date(Date.UTC(dateUtc.getUTCFullYear(), dateUtc.getUTCMonth(), dateUtc.getUTCDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

export function formatUtcDateMeta(dateUtc: Date): {
  dateIso: string
  dateDisplay: string
  week: number
  dayName: string
} {
  const year = dateUtc.getUTCFullYear()
  const month = dateUtc.getUTCMonth() + 1
  const day = dateUtc.getUTCDate()
  const dateIso = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
  const dateDisplay = `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`
  const week = getIsoWeekNumber(dateUtc)
  const dayName = DAY_NAMES[dateUtc.getUTCDay()] || "MONDAY"
  return { dateIso, dateDisplay, week, dayName }
}

export function formatTodayDmy(): string {
  const now = new Date()
  const d = String(now.getDate()).padStart(2, "0")
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const y = now.getFullYear()
  return `${d}/${m}/${y}`
}
