export type ProductSheetGroup = "800MLX20" | "800MLX12" | "425MLX24" | "425MLX6" | "ALL"

export type ProductDecisionCategoryValue = "HOLD" | "RELEASE" | "DISPOSED" | "INTERNAL"

export type ProductLabStatusValue =
  | "NOT_SENT"
  | "SENT_TO_LAB"
  | "PENDING_RESULT"
  | "RESULT_RECEIVED"

export type ProductQaApprovalValue = "PENDING" | "PASS" | "FAIL"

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

export type ProductHoldReleaseRowSource = "DAILY_KAR" | "EXCEL_IMPORT"

export type ExcelImportMode = "SMART_MERGE" | "OVERWRITE"

export type ExcelImportMatchStatus =
  | "MATCHED_KAR_UPDATE"
  | "MATCHED_KAR_UNCHANGED"
  | "EXISTING_EXCEL_UPDATE"
  | "EXISTING_EXCEL_UNCHANGED"
  | "NEW_EXCEL_ONLY"

export interface ExcelImportFieldDiff {
  field:
    | "importedQuantity"
    | "totalPalletText"
    | "dateVerifiedText"
    | "decisionCategory"
    | "decisionLabel"
    | "qcCheckText"
    | "labStatus"
    | "labStatusText"
    | "labResultLabel"
    | "remarks"
  label: string
  currentValue: string
  incomingValue: string
  willApplyInSmartMerge: boolean
  willApplyInOverwrite: boolean
}

export interface ExcelImportPreviewRow {
  previewId: string
  rowKey: string
  productionDate: string // YYYY-MM-DD
  dateDisplay: string // DD/MM/YYYY
  week: number
  dayName: string
  sku: string
  bottleSize: "800" | "425"
  sheetGroup: Exclude<ProductSheetGroup, "ALL">
  batchNo: string
  allocationType: string
  quantity: number
  karQuantity: number | null
  totalPalletText: string
  dateVerifiedText: string
  decisionCategory: ProductDecisionCategoryValue
  decisionLabel: string
  qcCheckText: string
  labStatus: ProductLabStatusValue
  labStatusText: string
  labResultLabel: string
  remarks: string
  source: ProductHoldReleaseRowSource
  sourceFile: string
  sourceSheet: string
  sourceRowNumbers: number[]
  matchStatus: ExcelImportMatchStatus
  existingRecordId: string | null
  hasCoaAttachments: boolean
  autoMergedCount: number
  warnings: string[]
  diffs: ExcelImportFieldDiff[]
}

export interface ExcelImportParseSummary {
  totalFiles: number
  totalSheetsParsed: number
  totalRawRows: number
  totalResolvedRows: number
  matchedKarUpdate: number
  matchedKarUnchanged: number
  existingExcelUpdate: number
  existingExcelUnchanged: number
  newExcelOnly: number
  deduplicatedCount: number
  autoMergedKarSplitCount: number
  splitLotCount: number
  warningCount: number
}

export interface ExcelImportParseResponse {
  fileNames: string[]
  summary: ExcelImportParseSummary
  globalWarnings: string[]
  rows: ExcelImportPreviewRow[]
}

export interface ExcelImportCommitRowInput {
  productionDate: string
  sku: string
  batchNo: string
  allocationType: string
  quantity: number
  totalPalletText: string
  dateVerifiedText: string
  decisionCategory: ProductDecisionCategoryValue
  decisionLabel: string
  qcCheckText: string
  labStatus: ProductLabStatusValue
  labStatusText?: string
  labResultLabel: string
  remarks: string
  source: ProductHoldReleaseRowSource
}

export interface ExcelImportCommitResponse {
  success: boolean
  createdCount: number
  updatedCount: number
  unchangedCount: number
  totalProcessed: number
}

export interface ProductHoldReleaseRow {
  rowKey: string // `${productionDate}|${sku}|${batchNo}|${allocationType}`
  recordId: string | null
  rowSource: ProductHoldReleaseRowSource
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
  totalPalletText: string
  hasPendingKar: boolean
  shiftSources: DailyKarShiftSource[]
  dateVerifiedText: string
  decisionCategory: ProductDecisionCategoryValue
  decisionLabel: string
  qcCheckText: string
  labStatus: ProductLabStatusValue
  labStatusText: string // free text typed into LAB TEST STATUS; "" means show the labStatus label
  labSentDate: string | null // YYYY-MM-DD
  labVendorName: string
  labResultLabel: string
  qaApproval: ProductQaApprovalValue
  qaApprovedByName: string | null // who set Pass or Fail; empty while Pending
  qaApprovedAt: string | null
  remarks: string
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

/**
 * Module that lets a user type into the LAB TEST STATUS column. PRODUCT_HOLD_RELEASE alone can view
 * the column but not change it. Superadmins always can.
 */
export const PRODUCT_LAB_STATUS_EDIT_MODULE = "PRODUCT_HOLD_RELEASE_LAB_STATUS"

export const LAB_STATUS_LABELS: Record<ProductLabStatusValue, string> = {
  NOT_SENT: "Not Sent",
  SENT_TO_LAB: "Sent to Lab",
  PENDING_RESULT: "Pending Result",
  RESULT_RECEIVED: "Result Received",
}

export const QA_APPROVAL_SELECTABLE_VALUES = ["PASS", "FAIL"] as const

export const QA_APPROVAL_LABELS: Record<ProductQaApprovalValue, string> = {
  PENDING: "—",
  PASS: "Passed",
  FAIL: "Not Passed",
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
  "PENDING",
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

export function normalizeBatchNoForMatch(raw: string): string {
  return (raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "")
    .replace(/-+$/, "")
}

export function inferDecisionCategory(
  label: string,
  fillArgb?: string | null,
): ProductDecisionCategoryValue {
  const upper = (label || "").trim().toUpperCase()
  const hex = (fillArgb || "").trim().toUpperCase().replace(/^#/, "")
  const rgb = hex.length === 8 ? hex.slice(2) : hex

  const isGreenFill = rgb === "92D050" || rgb === "00B050" || rgb === "A9D08E"
  const isRedFill = rgb === "FF0000" || rgb === "C00000"
  const isYellowFill = rgb === "FFFF00" || rgb === "FFD966"

  if (!upper) {
    if (isGreenFill) return "RELEASE"
    if (isRedFill) return "DISPOSED"
    return "HOLD"
  }

  // Explicit disposal always wins
  if (upper.includes("DISPOSED") || upper.includes("DISPOSE")) {
    return "DISPOSED"
  }

  // Release beats embedded notes like "RELEASE OMEGA 30/11/2026, OMEGA REJECT SEND TO HUB"
  // and progressive status notes like "HOLD 10/11/2026, RELEASE 17/11/2026".
  if (upper.includes("RELEASE")) {
    return "RELEASE"
  }

  // Standalone reject (without RELEASE) means disposed/rejected stock
  if (upper.includes("REJECT")) {
    return "DISPOSED"
  }

  if (
    upper.includes("STAFF PURCHASE") ||
    upper.includes("STAFF BELI") ||
    upper.includes("VISITOR") ||
    upper.includes("TAHFIZ") ||
    upper.includes("SPONSOR") ||
    upper.includes("SAMPLE") ||
    upper.includes("INTERNAL")
  ) {
    return "INTERNAL"
  }

  if (upper.includes("HOLD")) {
    return "HOLD"
  }

  if (isGreenFill) return "RELEASE"
  if (isRedFill) return "DISPOSED"
  if (isYellowFill) return "HOLD"

  return "HOLD"
}

/** What the LAB TEST STATUS cell shows: the typed text, or the label of the stored status. */
export function displayLabStatus(row: { labStatus: ProductLabStatusValue; labStatusText: string }): string {
  return row.labStatusText.trim() || LAB_STATUS_LABELS[row.labStatus]
}

/**
 * Maps free text typed into LAB TEST STATUS (e.g. "HANTAR SGS 12/11", "TUNGGU RESULT", "SIAP") to the
 * stored status, which drives the Lab Status filter, the Pending Lab KPI and the badge colour.
 */
export function inferLabStatusFromStatusText(text?: string | null): ProductLabStatusValue {
  const upper = (text || "").trim().toUpperCase().replace(/_/g, " ")
  if (!upper) return "NOT_SENT"
  if (/\bNOT SENT\b|\bBELUM\b|\bTAK HANTAR\b|\bX HANTAR\b|^-+$|^N\/?A$/.test(upper)) return "NOT_SENT"
  if (
    /RECEIV|RESULT OUT|\bSIAP\b|\bDONE\b|\bCOMPLETE|\bDAPAT\b|\bKELUAR\b|\bPASS|\bFAIL|\bND\b|DETECT/.test(upper)
  ) {
    return "RESULT_RECEIVED"
  }
  if (/PENDING|AWAIT|WAIT|TUNGGU|IN PROGRESS|PROSES/.test(upper)) return "PENDING_RESULT"
  // Anything else typed (a date, a lab name, "SENT", "HANTAR") means it has gone to the lab.
  return "SENT_TO_LAB"
}

/**
 * Production date encoded in a batch number DDWWYY-NN: DD = day of the week (01 = Monday), WW = ISO
 * week, YY = year. "044626-01" is Thursday of week 46, 2026 = 2026-11-12. Null when it does not fit.
 */
export function productionDateFromBatchNo(batchNo: string): string | null {
  const m = /^(0[1-7])(\d{2})(\d{2})/.exec((batchNo || "").trim())
  if (!m) return null
  const dow = Number(m[1])
  const week = Number(m[2])
  const year = 2000 + Number(m[3])
  if (week < 1 || week > 53) return null
  const jan4 = new Date(Date.UTC(year, 0, 4))
  const jan4Dow = jan4.getUTCDay() || 7
  const week1Monday = jan4.getTime() - (jan4Dow - 1) * 86400000
  const d = new Date(week1Monday + ((week - 1) * 7 + (dow - 1)) * 86400000)
  if (getIsoWeekNumber(d) !== week) return null
  return d.toISOString().slice(0, 10)
}

export function inferLabStatusFromResult(labResultText?: string | null): ProductLabStatusValue {
  const upper = (labResultText || "").trim().toUpperCase()
  if (!upper) return "NOT_SENT"

  // Pending / in-progress / sent-date indicators
  if (
    upper.includes("PENDING") ||
    upper.includes("FULL PARAMETER") ||
    upper.includes("RETEST") ||
    upper.includes("AWAIT") ||
    upper.includes("WAITING") ||
    upper.includes("SENT TO LAB")
  ) {
    return "PENDING_RESULT"
  }

  // Date-only values like "6.11.26", "06/11/2026", "6-NOV" indicate sent/awaiting result
  if (
    /^\d{1,2}[./-]\d{1,2}([./-]\d{2,4})?$/.test(upper) ||
    /^\d{1,2}-[A-Z]{3}(-\d{2,4})?$/.test(upper)
  ) {
    return "PENDING_RESULT"
  }

  // Definite results (COA PASSED, ND, DETECTED, CFU, PSEUDOMONAS, etc.)
  if (
    upper.includes("PASS") ||
    upper.includes("FAIL") ||
    /\bND\b/.test(upper) ||
    upper.includes("NOT DETECT") ||
    upper.includes("DETECT") ||
    upper.includes("CFU") ||
    upper.includes("PSEUDO") ||
    upper.includes("PSUDO") ||
    upper.includes("NEGATIVE") ||
    upper.includes("POSITIVE")
  ) {
    return "RESULT_RECEIVED"
  }

  return "RESULT_RECEIVED"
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
