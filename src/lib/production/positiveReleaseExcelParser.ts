import ExcelJS from "exceljs"
import {
  buildRowKey,
  defaultDecisionForAllocation,
  formatUtcDateMeta,
  inferDecisionCategory,
  inferLabStatusFromResult,
  inferLabStatusFromStatusText,
  normalizeBatchNoForMatch,
  normalizeProductTypeToSku,
  productionDateFromBatchNo,
  type ExcelImportFieldDiff,
  type ExcelImportMatchStatus,
  type ExcelImportParseResponse,
  type ExcelImportPreviewRow,
  type ProductDecisionCategoryValue,
  type ProductHoldReleaseRow,
  type ProductLabStatusValue,
  type ProductSheetGroup,
} from "./productHoldReleaseTypes"

export interface WorkbookFileInput {
  fileName: string
  buffer: Buffer
}

interface ColumnMap {
  week?: number
  day?: number
  date?: number
  sku?: number
  batchNo?: number
  quantity?: number
  totalPallet?: number
  dateVerified?: number
  decision?: number
  qcCheck?: number
  labStatus?: number
  labResult?: number
  qaApproval?: number
  remarks?: number
  maxMappedCol: number
}

interface RawParsedRow {
  sourceFile: string
  sourceSheet: string
  sourceRowNumber: number
  productionDate: string // YYYY-MM-DD
  dateDisplay: string
  week: number
  dayName: string
  sku: string
  bottleSize: "800" | "425"
  sheetGroup: Exclude<ProductSheetGroup, "ALL">
  batchNoRaw: string
  normalizedBatchNo: string
  inferredAllocation: string
  quantity: number
  totalPalletText: string
  dateVerifiedText: string
  hasExplicitDecision: boolean
  decisionCategory: ProductDecisionCategoryValue
  decisionLabel: string
  qcCheckText: string
  explicitLabStatus: ProductLabStatusValue | null
  labStatus: ProductLabStatusValue
  labStatusText: string
  labResultLabel: string
  remarks: string
  warnings: string[]
}

const KNOWN_ALLOCATIONS = ["OMEGA", "GIANT", "MATEC", "MFL", "YNS", "ONLINE"] as const

function extractCellRawValue(cell: ExcelJS.Cell): unknown {
  const target = cell.isMerged && cell.master ? cell.master : cell
  const val = target.value
  if (val === null || val === undefined) return null

  if (typeof val === "object") {
    if (val instanceof Date) return val
    if ("richText" in val && Array.isArray((val as ExcelJS.CellRichTextValue).richText)) {
      return (val as ExcelJS.CellRichTextValue).richText.map((part) => part.text || "").join("")
    }
    if ("formula" in val || "sharedFormula" in val || "result" in val) {
      const fVal = val as ExcelJS.CellFormulaValue
      if (fVal.result !== undefined && fVal.result !== null) {
        if (typeof fVal.result === "object" && "error" in fVal.result) return null
        return fVal.result
      }
      return null
    }
    if ("text" in val && typeof (val as ExcelJS.CellHyperlinkValue).text === "string") {
      return (val as ExcelJS.CellHyperlinkValue).text
    }
    return null
  }

  return val
}

function getCellFormulaString(cell: ExcelJS.Cell): string | null {
  const target = cell.isMerged && cell.master ? cell.master : cell
  if (typeof target.formula === "string" && target.formula.trim()) {
    return target.formula
  }
  const val = target.value
  if (val && typeof val === "object" && "formula" in val && typeof (val as ExcelJS.CellFormulaValue).formula === "string") {
    return (val as ExcelJS.CellFormulaValue).formula
  }
  return null
}

function getCellFillArgb(cell: ExcelJS.Cell): string | null {
  const target = cell.isMerged && cell.master ? cell.master : cell
  const fill = target.fill
  if (!fill || fill.type !== "pattern") return null
  const fg = fill.fgColor
  if (!fg || !fg.argb) return null
  const argb = String(fg.argb).toUpperCase()
  if (argb === "FFFFFFFF" || argb === "00000000") return null
  return argb
}

function formatDateObjToDmy(d: Date): string {
  const day = String(d.getUTCDate()).padStart(2, "0")
  const month = String(d.getUTCMonth() + 1).padStart(2, "0")
  const year = d.getUTCFullYear()
  return `${day}/${month}/${year}`
}

function extractCellString(cell: ExcelJS.Cell): string {
  const raw = extractCellRawValue(cell)
  if (raw === null || raw === undefined) return ""
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return formatDateObjToDmy(raw)
  }
  return String(raw).replace(/\r\n/g, " ").replace(/\s+/g, " ").trim()
}

function parseExcelDate(cell: ExcelJS.Cell): Date | null {
  const raw = extractCellRawValue(cell)
  if (raw === null || raw === undefined) return null

  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return new Date(Date.UTC(raw.getUTCFullYear(), raw.getUTCMonth(), raw.getUTCDate()))
  }

  if (typeof raw === "number" && Number.isFinite(raw) && raw > 20000 && raw < 80000) {
    // Excel serial date (epoch 1899-12-30)
    const utcMs = Date.UTC(1899, 11, 30) + Math.round(raw) * 86400000
    const d = new Date(utcMs)
    return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  }

  const text = String(raw).trim()
  if (!text) return null

  // ISO YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(text)
  if (isoMatch) {
    const y = Number(isoMatch[1])
    const m = Number(isoMatch[2])
    const d = Number(isoMatch[3])
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return new Date(Date.UTC(y, m - 1, d))
    }
  }

  // Malaysian DD/MM/YYYY or D/M/YY or DD.MM.YYYY
  const dmyMatch = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/.exec(text)
  if (dmyMatch) {
    const first = Number(dmyMatch[1])
    const second = Number(dmyMatch[2])
    let year = Number(dmyMatch[3])
    if (year < 100) year += 2000

    // Standard D/M/YYYY; if second > 12 and first <= 12, swap as M/D/YYYY fallback
    let day = first
    let month = second
    if (month > 12 && day <= 12) {
      day = second
      month = first
    }

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && year >= 2020 && year <= 2035) {
      return new Date(Date.UTC(year, month - 1, day))
    }
  }

  return null
}

const DAY_MS = 86400000
const MAX_BATCH_DATE_DRIFT_DAYS = 7

function isoOf(d: Date): string {
  return d.toISOString().slice(0, 10)
}

/**
 * Excel often stores a typed date with day and month swapped (11/12/2026 meant 11 Dec, saved as
 * 12 Nov, or the other way round) when the PC's date format is US. The batch number carries the real
 * production day (DDWWYY), so when the swapped reading lands on, or near, the batch date and the
 * cell's reading does not, the swapped reading wins.
 */
function correctDateWithBatchCode(
  parsed: Date,
  batchNo: string,
): { date: Date; warning?: string } {
  const batchIso = productionDateFromBatchNo(batchNo)
  if (!batchIso) return { date: parsed }
  const parsedIso = isoOf(parsed)
  if (parsedIso === batchIso) return { date: parsed }

  const batchMs = Date.parse(`${batchIso}T00:00:00.000Z`)
  const parsedDrift = Math.abs(parsed.getTime() - batchMs) / DAY_MS
  const day = parsed.getUTCDate()
  const month = parsed.getUTCMonth() + 1
  const batchDisplay = formatUtcDateMeta(new Date(batchMs)).dateDisplay

  if (day <= 12 && day !== month) {
    const swapped = new Date(Date.UTC(parsed.getUTCFullYear(), day - 1, month))
    const swappedDrift = Math.abs(swapped.getTime() - batchMs) / DAY_MS
    if (swappedDrift < parsedDrift && swappedDrift <= MAX_BATCH_DATE_DRIFT_DAYS) {
      return {
        date: swapped,
        warning: `Date fixed: Excel had ${formatUtcDateMeta(parsed).dateDisplay} (day and month swapped), used ${formatUtcDateMeta(swapped).dateDisplay} to match batch code (${batchDisplay})`,
      }
    }
  }

  if (parsedDrift > MAX_BATCH_DATE_DRIFT_DAYS) {
    return {
      date: parsed,
      warning: `Date ${formatUtcDateMeta(parsed).dateDisplay} does not match batch code ${batchNo} (${batchDisplay}); kept the Excel date`,
    }
  }
  return { date: parsed }
}

function normalizeSkuWithTypoFix(
  rawSku: string,
  sheetName: string,
): {
  sku: string
  bottleSize: "800" | "425"
  sheetGroup: Exclude<ProductSheetGroup, "ALL">
  warning?: string
} | null {
  const cleaned = (rawSku || "").trim().toUpperCase().replace(/\s+/g, "")
  if (cleaned) {
    const direct = normalizeProductTypeToSku(cleaned)
    if (direct) return direct

    // Common typo normalization (e.g. "426MLX6" -> "425MLX6")
    if (/^42\dMLX6$/.test(cleaned)) {
      return {
        sku: "425MLX6",
        bottleSize: "425",
        sheetGroup: "425MLX6",
        warning: `Normalized SKU typo "${rawSku.trim()}" → "425MLX6"`,
      }
    }
    if (/^42\dMLX24$/.test(cleaned)) {
      return {
        sku: "425MLX24",
        bottleSize: "425",
        sheetGroup: "425MLX24",
        warning: `Normalized SKU typo "${rawSku.trim()}" → "425MLX24"`,
      }
    }
    if (/^80\dMLX20$/.test(cleaned)) {
      return {
        sku: "800MLX20",
        bottleSize: "800",
        sheetGroup: "800MLX20",
        warning: `Normalized SKU typo "${rawSku.trim()}" → "800MLX20"`,
      }
    }
    if (/^80\dMLX12$/.test(cleaned)) {
      return {
        sku: "800MLX12",
        bottleSize: "800",
        sheetGroup: "800MLX12",
        warning: `Normalized SKU typo "${rawSku.trim()}" → "800MLX12"`,
      }
    }
  }

  // Fallback to sheet name only if it uniquely maps to a single SKU
  const sheetDirect = normalizeProductTypeToSku(sheetName)
  if (sheetDirect) {
    return {
      ...sheetDirect,
      warning: cleaned ? `Unrecognized SKU "${rawSku.trim()}"; defaulted to sheet SKU "${sheetDirect.sku}"` : undefined,
    }
  }

  return null
}

function parseQuantityCell(cell: ExcelJS.Cell): {
  quantity: number
  extractedPallet: string
  extractedNote: string
} {
  const raw = extractCellRawValue(cell)
  if (raw === null || raw === undefined) {
    return { quantity: 0, extractedPallet: "", extractedNote: "" }
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return { quantity: Math.max(0, Math.round(raw)), extractedPallet: "", extractedNote: "" }
  }

  const text = String(raw).trim()
  if (!text) return { quantity: 0, extractedPallet: "", extractedNote: "" }

  // Leading number e.g. "1166 (23 pallet)", "20 (WH PROD)", "1,250"
  const numMatch = /^(\d[\d,]*(?:\.\d+)?)(.*)$/.exec(text)
  if (!numMatch) {
    return { quantity: 0, extractedPallet: "", extractedNote: text }
  }

  const quantity = Math.max(0, Math.round(Number(numMatch[1].replace(/,/g, "")) || 0))
  const rest = numMatch[2].trim()

  if (!rest) {
    return { quantity, extractedPallet: "", extractedNote: "" }
  }

  // Check for embedded pallet count like "(23 pallet)" or "23 pallets"
  const palletMatch = /\(?\s*(\d+(?:\.\d+)?)\s*pallets?\s*\)?/i.exec(rest)
  if (palletMatch) {
    const remainingNote = rest.replace(palletMatch[0], "").replace(/^[()\s,-]+|[()\s,-]+$/g, "").trim()
    return {
      quantity,
      extractedPallet: palletMatch[1],
      extractedNote: remainingNote,
    }
  }

  // Non-pallet parenthetical note like "(WH PROD)"
  const note = rest.replace(/^\((.*)\)$/, "$1").trim()
  return { quantity, extractedPallet: "", extractedNote: note }
}

function parseTotalPalletCell(cell: ExcelJS.Cell | null, rowQuantity: number): string {
  if (!cell) return ""
  const raw = extractCellRawValue(cell)

  if (typeof raw === "number" && Number.isFinite(raw)) {
    const rounded = Math.round(raw)
    return String(rounded)
  }

  if (typeof raw === "string") {
    const cleaned = raw.trim()
    if (cleaned) return cleaned
  }

  // Formula fallback if cached result wasn't stored in xlsx XML (e.g. =G124/60)
  const formula = getCellFormulaString(cell)
  if (formula && rowQuantity > 0) {
    const divMatch = /\/\s*(\d+(?:\.\d+)?)\s*$/.exec(formula)
    if (divMatch) {
      const divisor = Number(divMatch[1])
      if (divisor > 0) {
        return String(Math.round(rowQuantity / divisor))
      }
    }
  }

  return ""
}

function parseExplicitLabStatus(text: string): ProductLabStatusValue | null {
  const upper = text.trim().toUpperCase()
  if (!upper) return null
  if (upper === "NOT SENT" || upper === "NOT_SENT") return "NOT_SENT"
  if (upper === "SENT TO LAB" || upper === "SENT_TO_LAB") return "SENT_TO_LAB"
  if (upper === "PENDING RESULT" || upper === "PENDING_RESULT") return "PENDING_RESULT"
  if (upper === "RESULT RECEIVED" || upper === "RESULT_RECEIVED") return "RESULT_RECEIVED"
  return null
}

function inferAllocationFromExcelRow(decisionLabel: string, dateVerifiedText: string): string {
  const decisionUpper = decisionLabel.toUpperCase()
  const verifiedUpper = dateVerifiedText.toUpperCase()

  // Explicit parenthesized allocation on HOLD/RELEASE like "HOLD (OMEGA)", "HOLD (GIANT)", "HOLD (YNS)", "HOLD (ONLINE)"
  const parenMatch = /\(([A-Z0-9\s/-]{2,20})\)/.exec(decisionUpper)
  if (parenMatch) {
    const inside = parenMatch[1].trim()
    for (const token of KNOWN_ALLOCATIONS) {
      if (inside === token || inside.includes(token)) return token
    }
  }

  // Explicit customer/channel keyword in DECISION
  for (const token of KNOWN_ALLOCATIONS) {
    const re = new RegExp(`\\b${token}\\b`)
    if (re.test(decisionUpper)) return token
  }

  // Explicit allocation hint in DATE VERIFIED (e.g. "BACKUP OMEGA")
  for (const token of KNOWN_ALLOCATIONS) {
    const re = new RegExp(`\\b${token}\\b`)
    if (re.test(verifiedUpper)) return token
  }

  return "STANDARD"
}

function detectHeaderRow(ws: ExcelJS.Worksheet): { headerRowNum: number; cols: ColumnMap } | null {
  const maxScan = Math.min(12, ws.rowCount)
  for (let r = 1; r <= maxScan; r++) {
    const row = ws.getRow(r)
    const cols: ColumnMap = { maxMappedCol: 0 }
    let matchScore = 0

    const maxCol = Math.min(25, Math.max(row.cellCount, 16))
    for (let c = 1; c <= maxCol; c++) {
      const text = extractCellString(row.getCell(c)).toUpperCase()
      if (!text) continue

      if (text === "WEEK" || text === "WK") {
        cols.week = c
        matchScore++
      } else if (text === "DAY") {
        cols.day = c
        matchScore++
      } else if (text === "DATE") {
        cols.date = c
        matchScore++
      } else if (text === "SKU" || text === "PRODUCT") {
        cols.sku = c
        matchScore++
      } else if (text.includes("BATCH")) {
        cols.batchNo = c
        matchScore++
      } else if (text.includes("QUANTITY") || text === "QTY") {
        cols.quantity = c
        matchScore++
      } else if (text.includes("PALLET")) {
        cols.totalPallet = c
        matchScore++
      } else if (text.includes("DATE VERIFIED") || text.includes("VERIFIED")) {
        cols.dateVerified = c
        matchScore++
      } else if (text === "DECISION" || text.includes("DECISION")) {
        cols.decision = c
        matchScore++
      } else if (text.includes("QC CHECK") || text.includes("TASTE") || text.includes("SMELL")) {
        cols.qcCheck = c
        matchScore++
      } else if (text.includes("LAB TEST STATUS") || text.includes("LAB STATUS")) {
        cols.labStatus = c
        matchScore++
      } else if (text.includes("LAB RESULT") || text === "COA") {
        cols.labResult = c
        matchScore++
      } else if (text.includes("QA APPROVAL")) {
        // Found only so its values are not read as remarks. QA Approval is signed off in the app, and an
        // older workbook must not overwrite it.
        cols.qaApproval = c
      } else if (text.includes("REMARK") || text === "NOTES" || text === "NOTE") {
        cols.remarks = c
        matchScore++
      }
    }

    const mappedCols = [
      cols.week,
      cols.day,
      cols.date,
      cols.sku,
      cols.batchNo,
      cols.quantity,
      cols.totalPallet,
      cols.dateVerified,
      cols.decision,
      cols.qcCheck,
      cols.labStatus,
      cols.labResult,
      cols.qaApproval,
      cols.remarks,
    ].filter((v): v is number => typeof v === "number")

    if (matchScore >= 4 && cols.date && cols.batchNo) {
      cols.maxMappedCol = Math.max(...mappedCols)
      return { headerRowNum: r, cols }
    }
  }
  return null
}

function isHorizontalDividerRow(row: ExcelJS.Row, cols: ColumnMap): boolean {
  // Check if batchNo and quantity cells share the same merge master as week/date (full-width blue week bar)
  const dateCol = cols.date ?? 4
  const batchCol = cols.batchNo ?? 6
  const dateCell = row.getCell(dateCol)
  const batchCell = row.getCell(batchCol)
  if (
    dateCell.isMerged &&
    batchCell.isMerged &&
    dateCell.master &&
    batchCell.master &&
    dateCell.master.address === batchCell.master.address
  ) {
    return true
  }
  return false
}

function mergeUniqueStrings(values: string[], separator = "; "): string {
  const seen = new Set<string>()
  const out: string[] = []
  for (const v of values) {
    const trimmed = v.trim()
    if (!trimmed) continue
    const key = trimmed.toUpperCase()
    if (!seen.has(key)) {
      seen.add(key)
      out.push(trimmed)
    }
  }
  return out.join(separator)
}

function mergePalletTexts(values: string[]): string {
  const nonEmpty = values.map((v) => v.trim()).filter(Boolean)
  if (nonEmpty.length === 0) return ""
  if (nonEmpty.length === 1) return nonEmpty[0]

  // If all are plain integers (optionally with trailing *), sum them
  let allNumeric = true
  let hasStar = false
  let sum = 0
  for (const v of nonEmpty) {
    const m = /^(\d+(?:\.\d+)?)(\*?)$/.exec(v)
    if (!m) {
      allNumeric = false
      break
    }
    sum += Number(m[1])
    if (m[2] === "*") hasStar = true
  }
  if (allNumeric) {
    return `${Math.round(sum)}${hasStar ? "*" : ""}`
  }
  return mergeUniqueStrings(nonEmpty, " + ")
}

function computeFieldDiffs(params: {
  source: "DAILY_KAR" | "EXCEL_IMPORT"
  existing: ProductHoldReleaseRow | null
  incoming: {
    quantity: number
    totalPalletText: string
    dateVerifiedText: string
    hasExplicitDecision: boolean
    decisionCategory: ProductDecisionCategoryValue
    decisionLabel: string
    qcCheckText: string
    labStatus: ProductLabStatusValue
    labStatusText: string
    labResultLabel: string
    remarks: string
    allocationType: string
  }
}): ExcelImportFieldDiff[] {
  const { source, existing, incoming } = params
  const diffs: ExcelImportFieldDiff[] = []
  const fallback = defaultDecisionForAllocation(incoming.allocationType)

  const curQty = existing ? String(existing.quantity) : ""
  const curPallet = existing?.totalPalletText ?? ""
  const curDateVerified = existing?.dateVerifiedText ?? ""
  const curDecisionLabel = existing?.decisionLabel ?? fallback.decisionLabel
  const curDecisionCat = existing?.decisionCategory ?? fallback.decisionCategory
  const curQc = existing?.qcCheckText ?? ""
  const curLabStatus = existing?.labStatus ?? "NOT_SENT"
  const curLabResult = existing?.labResultLabel ?? ""
  const curRemarks = existing?.remarks ?? ""
  const hasCoa = (existing?.coaAttachments.length ?? 0) > 0

  // Quantity diff only applies to standalone EXCEL_IMPORT rows (Daily KAR rows keep live KAR quantity)
  if (source === "EXCEL_IMPORT" && (!existing || existing.quantity !== incoming.quantity)) {
    diffs.push({
      field: "importedQuantity",
      label: "Quantity",
      currentValue: curQty,
      incomingValue: String(incoming.quantity),
      willApplyInSmartMerge: incoming.quantity > 0 || !existing,
      willApplyInOverwrite: true,
    })
  }

  if (curPallet !== incoming.totalPalletText) {
    diffs.push({
      field: "totalPalletText",
      label: "Total Pallet",
      currentValue: curPallet,
      incomingValue: incoming.totalPalletText,
      willApplyInSmartMerge: incoming.totalPalletText !== "",
      willApplyInOverwrite: true,
    })
  }

  if (curDateVerified !== incoming.dateVerifiedText) {
    diffs.push({
      field: "dateVerifiedText",
      label: "Date Verified",
      currentValue: curDateVerified,
      incomingValue: incoming.dateVerifiedText,
      willApplyInSmartMerge: incoming.dateVerifiedText !== "",
      willApplyInOverwrite: true,
    })
  }

  if (curDecisionLabel !== incoming.decisionLabel || curDecisionCat !== incoming.decisionCategory) {
    const canApplySmart =
      incoming.hasExplicitDecision || !existing || existing.recordId === null
    diffs.push({
      field: "decisionLabel",
      label: "Decision",
      currentValue: curDecisionLabel,
      incomingValue: incoming.decisionLabel,
      willApplyInSmartMerge: canApplySmart && incoming.decisionLabel !== "",
      willApplyInOverwrite: incoming.decisionLabel !== "" || !existing,
    })
  }

  if (curQc !== incoming.qcCheckText) {
    diffs.push({
      field: "qcCheckText",
      label: "QC Check",
      currentValue: curQc,
      incomingValue: incoming.qcCheckText,
      willApplyInSmartMerge: incoming.qcCheckText !== "",
      willApplyInOverwrite: true,
    })
  }

  if (curLabStatus !== incoming.labStatus) {
    // Never downgrade RESULT_RECEIVED -> NOT_SENT in Smart Merge, or clear COA-backed lab status
    const smartAllow = incoming.labStatus !== "NOT_SENT" && !hasCoa
    const overwriteAllow = !hasCoa || incoming.labStatus !== "NOT_SENT"
    if (smartAllow || overwriteAllow) {
      diffs.push({
        field: "labStatus",
        label: "Lab Status",
        currentValue: curLabStatus,
        incomingValue: incoming.labStatus,
        willApplyInSmartMerge: smartAllow,
        willApplyInOverwrite: overwriteAllow,
      })
    }
  }

  const curLabStatusText = existing?.labStatusText ?? ""
  if (incoming.labStatusText !== "" && curLabStatusText !== incoming.labStatusText) {
    diffs.push({
      field: "labStatusText",
      label: "Lab Test Status",
      currentValue: curLabStatusText,
      incomingValue: incoming.labStatusText,
      willApplyInSmartMerge: true,
      willApplyInOverwrite: true,
    })
  }

  if (curLabResult !== incoming.labResultLabel) {
    const smartAllow = incoming.labResultLabel !== "" && !hasCoa
    const overwriteAllow = !hasCoa || incoming.labResultLabel !== ""
    if (smartAllow || overwriteAllow) {
      diffs.push({
        field: "labResultLabel",
        label: "Lab Result",
        currentValue: curLabResult,
        incomingValue: incoming.labResultLabel,
        willApplyInSmartMerge: smartAllow,
        willApplyInOverwrite: overwriteAllow,
      })
    }
  }

  if (curRemarks !== incoming.remarks) {
    diffs.push({
      field: "remarks",
      label: "Remarks",
      currentValue: curRemarks,
      incomingValue: incoming.remarks,
      willApplyInSmartMerge: incoming.remarks !== "",
      willApplyInOverwrite: true,
    })
  }

  return diffs
}

export async function parsePositiveReleaseWorkbooks(params: {
  files: WorkbookFileInput[]
  existingRows: ProductHoldReleaseRow[]
}): Promise<ExcelImportParseResponse> {
  const { files, existingRows } = params
  const globalWarnings: string[] = []
  const rawRows: RawParsedRow[] = []
  let totalSheetsParsed = 0

  for (const file of files) {
    const wb = new ExcelJS.Workbook()
    // ExcelJS expects Node Buffer / ArrayBuffer
    await wb.xlsx.load(file.buffer as unknown as Parameters<ExcelJS.Xlsx["load"]>[0])

    for (const ws of wb.worksheets) {
      const header = detectHeaderRow(ws)
      if (!header) {
        globalWarnings.push(
          `Skipped sheet "${ws.name}" in "${file.fileName}" (could not detect DATE + BATCH NUMBER headers).`,
        )
        continue
      }

      totalSheetsParsed++
      const { headerRowNum, cols } = header

      for (let r = headerRowNum + 1; r <= ws.rowCount; r++) {
        const row = ws.getRow(r)
        if (isHorizontalDividerRow(row, cols)) continue

        const batchCell = cols.batchNo ? row.getCell(cols.batchNo) : null
        const dateCell = cols.date ? row.getCell(cols.date) : null
        const skuCell = cols.sku ? row.getCell(cols.sku) : null
        const qtyCell = cols.quantity ? row.getCell(cols.quantity) : null

        const batchRaw = batchCell ? extractCellString(batchCell) : ""
        const dateParsed = dateCell ? parseExcelDate(dateCell) : null
        const skuRaw = skuCell ? extractCellString(skuCell) : ""
        const qtyParsed = qtyCell ? parseQuantityCell(qtyCell) : { quantity: 0, extractedPallet: "", extractedNote: "" }

        // Skip completely blank spacer rows
        if (!batchRaw && !dateParsed && !skuRaw && qtyParsed.quantity === 0) {
          continue
        }

        const warnings: string[] = []

        if (!dateParsed) {
          warnings.push(`Row ${r}: Missing or unparseable production date`)
          globalWarnings.push(`Skipped ${file.fileName} [${ws.name}] Row ${r}: missing/invalid DATE.`)
          continue
        }

        if (!batchRaw) {
          globalWarnings.push(`Skipped ${file.fileName} [${ws.name}] Row ${r}: missing BATCH NUMBER.`)
          continue
        }

        const dateCheck = correctDateWithBatchCode(dateParsed, normalizeBatchNoForMatch(batchRaw))
        if (dateCheck.warning) warnings.push(dateCheck.warning)

        const skuInfo = normalizeSkuWithTypoFix(skuRaw, ws.name)
        if (!skuInfo) {
          globalWarnings.push(
            `Skipped ${file.fileName} [${ws.name}] Row ${r}: unrecognized SKU "${skuRaw || "(blank)"}".`,
          )
          continue
        }
        if (skuInfo.warning) warnings.push(skuInfo.warning)

        const dateMeta = formatUtcDateMeta(dateCheck.date)
        const normalizedBatchNo = normalizeBatchNoForMatch(batchRaw)
        if (!normalizedBatchNo) {
          globalWarnings.push(`Skipped ${file.fileName} [${ws.name}] Row ${r}: empty batch after normalization.`)
          continue
        }

        // Check trailing hyphen normalization
        if (batchRaw.trim().toUpperCase() !== normalizedBatchNo) {
          warnings.push(`Normalized batch "${batchRaw.trim()}" → "${normalizedBatchNo}"`)
        }

        // Total Pallet: Col H first, fallback to embedded "(23 pallet)" in Quantity
        const palletCell = cols.totalPallet ? row.getCell(cols.totalPallet) : null
        const totalPalletText =
          parseTotalPalletCell(palletCell, qtyParsed.quantity) || qtyParsed.extractedPallet

        const dateVerifiedText = cols.dateVerified ? extractCellString(row.getCell(cols.dateVerified)) : ""
        const decisionCell = cols.decision ? row.getCell(cols.decision) : null
        const decisionRaw = decisionCell ? extractCellString(decisionCell) : ""
        const decisionFillArgb = decisionCell ? getCellFillArgb(decisionCell) : null

        const hasExplicitDecision = Boolean(decisionRaw) || Boolean(decisionFillArgb)
        const inferredAllocation = inferAllocationFromExcelRow(decisionRaw, dateVerifiedText)
        const fallbackDecision = defaultDecisionForAllocation(inferredAllocation)
        const decisionLabel = decisionRaw ? decisionRaw.toUpperCase() : fallbackDecision.decisionLabel
        const decisionCategory = inferDecisionCategory(decisionRaw, decisionFillArgb)

        const qcCheckText = cols.qcCheck ? extractCellString(row.getCell(cols.qcCheck)) : ""
        const labResultLabel = cols.labResult ? extractCellString(row.getCell(cols.labResult)).toUpperCase() : ""
        // LAB TEST STATUS is free text. An exact status name ("Sent to Lab") is stored as that status;
        // anything else is kept as typed and the status is inferred from it.
        const labStatusRaw = cols.labStatus ? extractCellString(row.getCell(cols.labStatus)) : ""
        const namedLabStatus = parseExplicitLabStatus(labStatusRaw)
        const labStatusText = namedLabStatus ? "" : labStatusRaw
        const explicitLabStatus = namedLabStatus ?? (labStatusRaw ? inferLabStatusFromStatusText(labStatusRaw) : null)
        const labStatus = explicitLabStatus ?? inferLabStatusFromResult(labResultLabel)

        // Remarks: explicit REMARKS column + any extra trailing cells (e.g. Col M & N) + qty parenthetical note
        const remarkParts: string[] = []
        if (cols.remarks) {
          const explicitRem = extractCellString(row.getCell(cols.remarks))
          if (explicitRem) remarkParts.push(explicitRem)
        }
        const scanEndCol = Math.min(26, Math.max(row.cellCount, cols.maxMappedCol + 4))
        for (let extraCol = cols.maxMappedCol + 1; extraCol <= scanEndCol; extraCol++) {
          const extraVal = extractCellString(row.getCell(extraCol))
          if (extraVal) remarkParts.push(extraVal)
        }
        if (qtyParsed.extractedNote) {
          remarkParts.push(qtyParsed.extractedNote)
        }
        const remarks = mergeUniqueStrings(remarkParts, " • ")

        rawRows.push({
          sourceFile: file.fileName,
          sourceSheet: ws.name,
          sourceRowNumber: r,
          productionDate: dateMeta.dateIso,
          dateDisplay: dateMeta.dateDisplay,
          week: dateMeta.week,
          dayName: dateMeta.dayName,
          sku: skuInfo.sku,
          bottleSize: skuInfo.bottleSize,
          sheetGroup: skuInfo.sheetGroup,
          batchNoRaw: batchRaw.trim().toUpperCase(),
          normalizedBatchNo,
          inferredAllocation,
          quantity: qtyParsed.quantity,
          totalPalletText,
          dateVerifiedText,
          hasExplicitDecision,
          decisionCategory,
          decisionLabel,
          qcCheckText,
          explicitLabStatus,
          labStatus,
          labStatusText,
          labResultLabel,
          remarks,
          warnings,
        })
      }
    }
  }

  // Pass 1: Remove 100% exact duplicates within uploaded files (e.g. rows 80-81 duplicated at 82-83)
  const seenFingerprints = new Set<string>()
  const dedupedRows: RawParsedRow[] = []
  let deduplicatedCount = 0

  for (const r of rawRows) {
    const fp = [
      r.productionDate,
      r.sku,
      r.normalizedBatchNo,
      r.quantity,
      r.totalPalletText.toUpperCase(),
      r.dateVerifiedText.toUpperCase(),
      r.decisionLabel.toUpperCase(),
      r.qcCheckText.toUpperCase(),
      r.labResultLabel.toUpperCase(),
      r.remarks.toUpperCase(),
    ].join("|")

    if (seenFingerprints.has(fp)) {
      deduplicatedCount++
      globalWarnings.push(
        `Removed exact duplicate row in ${r.sourceSheet} (Row ${r.sourceRowNumber}: ${r.dateDisplay} ${r.sku} ${r.normalizedBatchNo}, Qty ${r.quantity}).`,
      )
      continue
    }
    seenFingerprints.add(fp)
    dedupedRows.push(r)
  }

  // Index existing KAR rows & existing Excel rows for matching
  const existingByRowKey = new Map<string, ProductHoldReleaseRow>()
  const karRowsByDateSkuNormBatch = new Map<string, ProductHoldReleaseRow[]>()

  for (const row of existingRows) {
    existingByRowKey.set(row.rowKey, row)
    if (row.rowSource === "DAILY_KAR") {
      const k = `${row.productionDate}|${row.sku}|${normalizeBatchNoForMatch(row.batchNo)}`
      const list = karRowsByDateSkuNormBatch.get(k) || []
      list.push(row)
      karRowsByDateSkuNormBatch.set(k, list)
    }
  }

  // Pass 2: Auto-merge same-decision split quantities when their sum matches a single Daily KAR row
  // Example: 09/12/2026 | 800MLX20 | 035026- (53 + 545 = 598) matching Daily KAR 035026 (598)
  const groupedForSplitCheck = new Map<string, RawParsedRow[]>()
  for (const r of dedupedRows) {
    const gKey = `${r.productionDate}|${r.sku}|${r.normalizedBatchNo}|${r.inferredAllocation}`
    const list = groupedForSplitCheck.get(gKey) || []
    list.push(r)
    groupedForSplitCheck.set(gKey, list)
  }

  interface WorkingRow extends RawParsedRow {
    sourceRowNumbers: number[]
    autoMergedCount: number
  }

  const workingRows: WorkingRow[] = []
  let autoMergedKarSplitCount = 0

  for (const group of groupedForSplitCheck.values()) {
    if (group.length > 1) {
      const first = group[0]
      const karKey = `${first.productionDate}|${first.sku}|${first.normalizedBatchNo}`
      const karCandidates = karRowsByDateSkuNormBatch.get(karKey) || []
      const allSameDecisionCat = group.every((x) => x.decisionCategory === first.decisionCategory)
      const distinctNonEmptyLabels = new Set(
        group.map((x) => (x.hasExplicitDecision ? x.decisionLabel : "")).filter(Boolean),
      )
      const sumQty = group.reduce((acc, x) => acc + x.quantity, 0)

      const matchingKarBySum = karCandidates.find(
        (k) =>
          k.quantity === sumQty &&
          (karCandidates.length === 1 || k.allocationType === first.inferredAllocation),
      )

      if (matchingKarBySum && allSameDecisionCat && distinctNonEmptyLabels.size <= 1) {
        autoMergedKarSplitCount += group.length - 1
        const mergedWarnings = [
          ...group.flatMap((x) => x.warnings),
          `Auto-merged ${group.length} split Excel rows (${group.map((x) => x.quantity).join(" + ")} = ${sumQty}) to match Daily KAR batch ${matchingKarBySum.batchNo}`,
        ]
        const mergedLabResult = mergeUniqueStrings(group.map((x) => x.labResultLabel), " / ")
        const explicitStatuses = group
          .map((x) => x.explicitLabStatus)
          .filter((s): s is ProductLabStatusValue => s !== null)
        const mergedLabStatus =
          explicitStatuses[0] ?? inferLabStatusFromResult(mergedLabResult)

        workingRows.push({
          ...first,
          quantity: sumQty,
          totalPalletText: mergePalletTexts(group.map((x) => x.totalPalletText)),
          dateVerifiedText: mergeUniqueStrings(group.map((x) => x.dateVerifiedText)),
          hasExplicitDecision: group.some((x) => x.hasExplicitDecision),
          decisionLabel:
            Array.from(distinctNonEmptyLabels)[0] || first.decisionLabel,
          qcCheckText: mergeUniqueStrings(group.map((x) => x.qcCheckText)),
          labResultLabel: mergedLabResult,
          labStatus: mergedLabStatus,
          labStatusText: mergeUniqueStrings(group.map((x) => x.labStatusText), " / "),
          remarks: mergeUniqueStrings(group.map((x) => x.remarks), " • "),
          warnings: Array.from(new Set(mergedWarnings)),
          sourceRowNumbers: group.map((x) => x.sourceRowNumber),
          autoMergedCount: group.length,
        })
        continue
      }
    }

    for (const r of group) {
      workingRows.push({
        ...r,
        sourceRowNumbers: [r.sourceRowNumber],
        autoMergedCount: 1,
      })
    }
  }

  // Pass 3: Match against Daily KAR rows & resolve conflicting split lots deterministically
  const claimedKarRowKeys = new Set<string>()
  const usedResolvedRowKeys = new Set<string>()
  const previewRows: ExcelImportPreviewRow[] = []
  let splitLotCount = 0

  for (let i = 0; i < workingRows.length; i++) {
    const r = workingRows[i]
    const karLookupKey = `${r.productionDate}|${r.sku}|${r.normalizedBatchNo}`
    const karCandidates = (karRowsByDateSkuNormBatch.get(karLookupKey) || []).filter(
      (k) => !claimedKarRowKeys.has(k.rowKey),
    )

    let matchedKar: ProductHoldReleaseRow | null = null
    if (karCandidates.length === 1) {
      // Single unclaimed KAR row for this (date, sku, batch)
      const candidate = karCandidates[0]
      // Only claim it if allocation matches OR candidate is STANDARD and no better split exists
      const exactAlloc = candidate.allocationType === r.inferredAllocation
      const exactQty = candidate.quantity === r.quantity
      if (exactAlloc || exactQty || r.inferredAllocation === "STANDARD" || candidate.allocationType === "STANDARD") {
        matchedKar = candidate
      }
    } else if (karCandidates.length > 1) {
      // Prefer exact allocation + exact qty, then exact allocation, then exact qty
      matchedKar =
        karCandidates.find((k) => k.allocationType === r.inferredAllocation && k.quantity === r.quantity) ||
        karCandidates.find((k) => k.allocationType === r.inferredAllocation) ||
        karCandidates.find((k) => k.quantity === r.quantity) ||
        null
    }

    let targetBatchNo = r.normalizedBatchNo
    let targetAllocation = r.inferredAllocation
    let targetSource: "DAILY_KAR" | "EXCEL_IMPORT" = "EXCEL_IMPORT"
    let karQuantity: number | null = null

    if (matchedKar) {
      claimedKarRowKeys.add(matchedKar.rowKey)
      targetBatchNo = matchedKar.batchNo
      targetAllocation = matchedKar.allocationType
      targetSource = "DAILY_KAR"
      karQuantity = matchedKar.quantity
    }

    let candidateRowKey = buildRowKey(r.productionDate, r.sku, targetBatchNo, targetAllocation)
    const rowWarnings = [...r.warnings]

    if (usedResolvedRowKeys.has(candidateRowKey)) {
      // Conflicting split lot (same date + sku + batch + allocation, e.g. 92 HOLD vs 745 RELEASE)
      let lotNum = 2
      while (
        usedResolvedRowKeys.has(
          buildRowKey(r.productionDate, r.sku, targetBatchNo, `${targetAllocation} (LOT ${lotNum})`),
        )
      ) {
        lotNum++
      }
      targetAllocation = `${targetAllocation} (LOT ${lotNum})`
      targetSource = "EXCEL_IMPORT"
      karQuantity = null
      candidateRowKey = buildRowKey(r.productionDate, r.sku, targetBatchNo, targetAllocation)
      splitLotCount++
      rowWarnings.push(
        `Preserved split lot as separate row (${targetAllocation}) because batch ${targetBatchNo} has multiple entries on ${r.dateDisplay}`,
      )
    }

    usedResolvedRowKeys.add(candidateRowKey)

    const existingRow = existingByRowKey.get(candidateRowKey) ?? null
    const diffs = computeFieldDiffs({
      source: targetSource,
      existing: existingRow,
      incoming: {
        quantity: r.quantity,
        totalPalletText: r.totalPalletText,
        dateVerifiedText: r.dateVerifiedText,
        hasExplicitDecision: r.hasExplicitDecision,
        decisionCategory: r.decisionCategory,
        decisionLabel: r.decisionLabel,
        qcCheckText: r.qcCheckText,
        labStatus: r.labStatus,
        labStatusText: r.labStatusText,
        labResultLabel: r.labResultLabel,
        remarks: r.remarks,
        allocationType: targetAllocation,
      },
    })

    const hasSmartChanges = diffs.some((d) => d.willApplyInSmartMerge)
    let matchStatus: ExcelImportMatchStatus

    if (targetSource === "DAILY_KAR") {
      matchStatus = hasSmartChanges ? "MATCHED_KAR_UPDATE" : "MATCHED_KAR_UNCHANGED"
    } else if (existingRow) {
      matchStatus = hasSmartChanges ? "EXISTING_EXCEL_UPDATE" : "EXISTING_EXCEL_UNCHANGED"
    } else {
      matchStatus = "NEW_EXCEL_ONLY"
    }

    previewRows.push({
      previewId: `${candidateRowKey}::${i}`,
      rowKey: candidateRowKey,
      productionDate: r.productionDate,
      dateDisplay: r.dateDisplay,
      week: r.week,
      dayName: r.dayName,
      sku: r.sku,
      bottleSize: r.bottleSize,
      sheetGroup: r.sheetGroup,
      batchNo: targetBatchNo,
      allocationType: targetAllocation,
      quantity: targetSource === "DAILY_KAR" && karQuantity !== null ? karQuantity : r.quantity,
      karQuantity,
      totalPalletText: r.totalPalletText,
      dateVerifiedText: r.dateVerifiedText,
      decisionCategory: r.decisionCategory,
      decisionLabel: r.decisionLabel,
      qcCheckText: r.qcCheckText,
      labStatus: r.labStatus,
      labStatusText: r.labStatusText,
      labResultLabel: r.labResultLabel,
      remarks: r.remarks,
      source: targetSource,
      sourceFile: r.sourceFile,
      sourceSheet: r.sourceSheet,
      sourceRowNumbers: r.sourceRowNumbers,
      matchStatus,
      existingRecordId: existingRow?.recordId ?? null,
      hasCoaAttachments: (existingRow?.coaAttachments.length ?? 0) > 0,
      autoMergedCount: r.autoMergedCount,
      warnings: rowWarnings,
      diffs,
    })
  }

  // Sort preview rows newest first (matching main ledger default)
  previewRows.sort((a, b) => {
    if (a.productionDate !== b.productionDate) {
      return b.productionDate.localeCompare(a.productionDate)
    }
    if (a.sku !== b.sku) return a.sku.localeCompare(b.sku)
    if (a.batchNo !== b.batchNo) return a.batchNo.localeCompare(b.batchNo)
    return a.allocationType.localeCompare(b.allocationType)
  })

  const summary = {
    totalFiles: files.length,
    totalSheetsParsed,
    totalRawRows: rawRows.length,
    totalResolvedRows: previewRows.length,
    matchedKarUpdate: previewRows.filter((r) => r.matchStatus === "MATCHED_KAR_UPDATE").length,
    matchedKarUnchanged: previewRows.filter((r) => r.matchStatus === "MATCHED_KAR_UNCHANGED").length,
    existingExcelUpdate: previewRows.filter((r) => r.matchStatus === "EXISTING_EXCEL_UPDATE").length,
    existingExcelUnchanged: previewRows.filter((r) => r.matchStatus === "EXISTING_EXCEL_UNCHANGED").length,
    newExcelOnly: previewRows.filter((r) => r.matchStatus === "NEW_EXCEL_ONLY").length,
    deduplicatedCount,
    autoMergedKarSplitCount,
    splitLotCount,
    warningCount: globalWarnings.length + previewRows.filter((r) => r.warnings.length > 0).length,
  }

  return {
    fileNames: files.map((f) => f.fileName),
    summary,
    globalWarnings,
    rows: previewRows,
  }
}
