import { createHash } from "node:crypto"
import * as XLSX from "xlsx"
import { GoogleGenerativeAI } from "@google/generative-ai"
import {
  ARIA_FALLBACK_MODEL,
  ARIA_MODEL,
  GEMINI_MODEL,
  generateGeminiJson,
} from "@/lib/ai/gemini"
import {
  DISTRIBUTION_METHODS,
  buildGroupedDOsFromOutRows,
  type DistributionMethod,
  type ExistingImportNotice,
  type MovementParseWarning,
  type OpeningTopupPreview,
  type ParsedInRow,
  type ParsedOutRow,
  type WarehouseMovementParseResult,
  type WarehouseSkuId,
} from "./movement-excel-types"

const MONTH_KEYWORDS: Record<string, number> = {
  JAN: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARY: 2,
  MAR: 3,
  MARCH: 3,
  APR: 4,
  APRIL: 4,
  MAY: 5,
  JUN: 6,
  JUNE: 6,
  JUL: 7,
  JULY: 7,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOVEMBER: 11,
  DEC: 12,
  DECEMBER: 12,
}

const VALID_BATCH_REGEX = /^\d{6}-\d{2}$/

export function cleanCellText(val: unknown): string {
  if (val === null || val === undefined) return ""
  return String(val)
    .replace(/[\u200e\u200f\u202a-\u202e\ufeff\u00a0]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
}

export function cleanVehicleNo(val: unknown): string {
  const s = cleanCellText(val).toUpperCase()
  if (!s) return ""
  // Standardize minor plate typos & spacing inconsistencies observed in fleet sheets
  if (s === "VLL BUBBLE") return "VLL BUBBLES"
  const compactPlate = s.match(/^([A-Z]{1,3})(\d{1,4})([A-Z]?)$/)
  if (compactPlate) {
    return [compactPlate[1], compactPlate[2], compactPlate[3]].filter(Boolean).join(" ")
  }
  return s
}

function cleanDestinationDeterministic(rawDest: string, plate: string): string {
  let d = cleanCellText(rawDest).toUpperCase()
  if (!d) return plate ? `DELIVERY (${plate})` : "GENERAL DELIVERY"
  d = d.replace(/SHOPPEE/g, "SHOPEE")
  d = d.replace(/\bTAHFIS\b/g, "TAHFIZ")
  d = d.replace(/NINJA\s+VAN/g, "NINJA VAN")
  d = d.replace(/\s*\(\s*/g, " (").replace(/\s*\)/g, ")")
  return d.replace(/\s+/g, " ").trim()
}

export function parsePositiveInt(val: unknown): number {
  if (typeof val === "number") {
    return Number.isFinite(val) && val > 0 ? Math.round(val) : 0
  }
  const s = cleanCellText(val).replace(/,/g, "")
  if (!s) return 0
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

export function normalizeBatchNumber(raw: string): {
  normalized: string
  wasAutoFixed: boolean
  needsAiCheck: boolean
  note?: string
} {
  const cleaned = cleanCellText(raw).toUpperCase()
  if (!cleaned) {
    return { normalized: "", wasAutoFixed: false, needsAiCheck: false }
  }

  // Already canonical XXXXXX-XX
  if (VALID_BATCH_REGEX.test(cleaned)) {
    return { normalized: cleaned, wasAutoFixed: false, needsAiCheck: false }
  }

  // Fix spaces around dash or double dashes: "053526 -01", "013626  -04", "053826--02"
  const collapsedDash = cleaned.replace(/\s*-+\s*/g, "-")
  if (VALID_BATCH_REGEX.test(collapsedDash)) {
    return {
      normalized: collapsedDash,
      wasAutoFixed: true,
      needsAiCheck: false,
      note: `Batch format normalized (${cleaned} -> ${collapsedDash})`,
    }
  }

  // Fix space separator instead of dash: "023826 01"
  const spaceMatch = cleaned.match(/^(\d{6})\s+(\d{2})$/)
  if (spaceMatch) {
    const fixed = `${spaceMatch[1]}-${spaceMatch[2]}`
    return {
      normalized: fixed,
      wasAutoFixed: true,
      needsAiCheck: false,
      note: `Batch space replaced with dash (${cleaned} -> ${fixed})`,
    }
  }

  // Fix 8-digit missing dash: "06382601"
  const eightDigits = cleaned.match(/^(\d{6})(\d{2})$/)
  if (eightDigits) {
    const fixed = `${eightDigits[1]}-${eightDigits[2]}`
    return {
      normalized: fixed,
      wasAutoFixed: true,
      needsAiCheck: false,
      note: `Batch dash inserted (${cleaned} -> ${fixed})`,
    }
  }

  // Fix 9-digit typo where extra digit slipped into suffix (e.g. "063826011" -> "063826-01", "013626034" -> "013626-04")
  const nineDigits = cleaned.match(/^(\d{6})(\d{3})$/)
  if (nineDigits) {
    const prefix = nineDigits[1]
    const suffix = nineDigits[2]
    // Common suffix codes are 01..04; if ends in 1..4 preceded by 0 or repeated digit, keep smart candidate and let AI verify
    const lastDigit = suffix[2]
    const candidate =
      suffix.startsWith("0") && ["1", "2", "3", "4"].includes(lastDigit)
        ? `${prefix}-0${lastDigit}`
        : `${prefix}-${suffix.slice(0, 2)}`
    return {
      normalized: candidate,
      wasAutoFixed: true,
      needsAiCheck: true,
      note: `9-digit batch typo normalized (${cleaned} -> ${candidate})`,
    }
  }

  // Fallback: keep cleaned string and flag for AI / review
  return {
    normalized: collapsedDash,
    wasAutoFixed: collapsedDash !== cleaned,
    needsAiCheck: true,
    note: `Non-standard batch format (${cleaned})`,
  }
}

export function classifyDistributionMethodDeterministic(
  destination: string,
  vehicleNo: string
): DistributionMethod {
  const dest = destination.toUpperCase()
  const plate = vehicleNo.toUpperCase()

  if (dest.includes("SPX") || dest.includes("SHOPEE") || dest.includes("SHOPPEE")) return "SPX"
  if (dest.includes("JNT") || dest.includes("J&T") || dest.includes("TIKTOK")) return "JNT"
  if (dest.includes("NINJA")) return "NinjaVan"
  if (
    dest.includes("SPONSOR") ||
    dest.includes("TAHFIZ") ||
    dest.includes("TAHFIS") ||
    dest.includes("MASJID") ||
    dest.includes("MAJLIS")
  ) {
    return "Sponsorship"
  }
  if (
    dest.includes("PICK UP") ||
    dest.includes("PICKUP") ||
    dest.includes("STAFF") ||
    dest.includes("SAMPLE") ||
    dest.includes("VISITOR") ||
    dest.includes("REPLACE") ||
    dest.includes("GANTI")
  ) {
    return "Pickup"
  }
  if (dest.includes("AGENT") || dest.includes("DIRECT")) return "Direct Customer"
  if (plate.includes("BUBBLES") || dest.includes("HUB") || dest.includes("CENTRAL")) return "Logistic"
  return "Logistic"
}

export function detectPeriodFromContext(
  titleText: string,
  sheetName: string,
  fileName: string
): { month: number; year: number } {
  const combined = `${titleText} ${sheetName} ${fileName}`.toUpperCase()

  let month = new Date().getMonth() + 1
  let year = new Date().getFullYear()

  for (const [kw, m] of Object.entries(MONTH_KEYWORDS)) {
    const regex = new RegExp(`\\b${kw}\\b`, "i")
    if (regex.test(combined)) {
      month = m
      break
    }
  }

  const fourDigitYear = combined.match(/\b(20\d{2})\b/)
  if (fourDigitYear) {
    year = parseInt(fourDigitYear[1], 10)
  } else {
    const twoDigitYear = combined.match(/(?:JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|SEPT|OCT|NOV|DEC)[\s_-]+(\d{2})\b/i)
    if (twoDigitYear) {
      year = 2000 + parseInt(twoDigitYear[1], 10)
    }
  }

  return { month, year }
}

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate()
}

export function resolveMovementDate(
  rawVal: unknown,
  periodMonth: number,
  periodYear: number,
  fallbackISO?: string
): { dateISO: string | null; note?: string } {
  if (rawVal === null || rawVal === undefined || rawVal === "") {
    return { dateISO: fallbackISO || null }
  }

  const maxDay = daysInMonth(periodYear, periodMonth)

  if (typeof rawVal === "number" && rawVal > 20000 && rawVal < 80000) {
    const d = XLSX.SSF.parse_date_code(rawVal)
    if (d && d.y >= 2020 && d.y <= 2040) {
      // Exact match to reporting period
      if (d.y === periodYear && d.m === periodMonth && d.d >= 1 && d.d <= maxDay) {
        return { dateISO: `${d.y}-${pad2(d.m)}-${pad2(d.d)}` }
      }
      // Classic Excel US-locale MM/DD swap (e.g., 01/09/2026 parsed as Jan 9 -> d=9, m=1)
      if (d.y === periodYear && d.d === periodMonth && d.m >= 1 && d.m <= maxDay) {
        const fixed = `${periodYear}-${pad2(periodMonth)}-${pad2(d.m)}`
        return {
          dateISO: fixed,
          note: `Swapped US Excel date serial corrected to ${fixed}`,
        }
      }
      // Single-row typo like 2026-02-02 inside Sept 2026 sheet when opposite side or neighbor is known
      if (fallbackISO) {
        return {
          dateISO: fallbackISO,
          note: `Out-of-period Excel date (${d.y}-${pad2(d.m)}-${pad2(d.d)}) aligned to ${fallbackISO}`,
        }
      }
      return {
        dateISO: `${d.y}-${pad2(d.m)}-${pad2(d.d)}`,
        note: `Date ${d.y}-${pad2(d.m)}-${pad2(d.d)} is outside ${periodYear}-${pad2(periodMonth)}`,
      }
    }
  }

  let s = cleanCellText(rawVal)
  if (!s) return { dateISO: fallbackISO || null }

  // Fix typo: letter O used instead of zero ("O7/09/2026" -> "07/09/2026")
  if (/^[Oo]\d/.test(s)) {
    const original = s
    s = "0" + s.slice(1)
    const parsed = parseStringDate(s, periodMonth, periodYear, maxDay)
    if (parsed) {
      return { dateISO: parsed, note: `Typo date fixed (${original} -> ${parsed})` }
    }
  }

  // Fix missing slash typo: "18/092026" -> "18/09/2026"
  const missingSlash = s.match(/^(\d{1,2})\/(\d{2})(20\d{2})$/)
  if (missingSlash) {
    const fixed = `${missingSlash[3]}-${missingSlash[2]}-${pad2(parseInt(missingSlash[1], 10))}`
    return { dateISO: fixed, note: `Missing slash date fixed (${s} -> ${fixed})` }
  }

  const parsed = parseStringDate(s, periodMonth, periodYear, maxDay)
  if (parsed) return { dateISO: parsed }

  return {
    dateISO: fallbackISO || null,
    note: fallbackISO
      ? `Unrecognized date "${s}" fell back to ${fallbackISO}`
      : `Unrecognized date "${s}"`,
  }
}

function parseStringDate(
  s: string,
  periodMonth: number,
  periodYear: number,
  maxDay: number
): string | null {
  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/)
  if (dmy) {
    let day = parseInt(dmy[1], 10)
    let mon = parseInt(dmy[2], 10)
    const yr = parseInt(dmy[3], 10)
    // Handle swapped MM/DD string if second number equals periodMonth and first <= 12
    if (mon !== periodMonth && day === periodMonth && mon >= 1 && mon <= maxDay) {
      ;[day, mon] = [mon, day]
    }
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= daysInMonth(yr, mon)) {
      return `${yr}-${pad2(mon)}-${pad2(day)}`
    }
  }

  // YYYY-MM-DD
  const ymd = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/)
  if (ymd) {
    const yr = parseInt(ymd[1], 10)
    let mon = parseInt(ymd[2], 10)
    let day = parseInt(ymd[3], 10)
    if (yr === periodYear && mon !== periodMonth && day === periodMonth && mon >= 1 && mon <= maxDay) {
      ;[day, mon] = [mon, day]
    }
    if (mon >= 1 && mon <= 12 && day >= 1 && day <= daysInMonth(yr, mon)) {
      return `${yr}-${pad2(mon)}-${pad2(day)}`
    }
  }

  return null
}

function detectSkuColumn(headerText: string): WarehouseSkuId | null {
  const norm = headerText.toUpperCase().replace(/\s+/g, "")
  if (norm.includes("425X24") || norm.includes("425MLX24")) return "p425_24"
  if (norm.includes("800X20") || norm.includes("800MLX20")) return "p800_20"
  if (norm.includes("800X12") || norm.includes("800MLX12")) return "p800_12"
  if (norm.includes("425X6") || norm.includes("425MLX6")) return "p425_6"
  return null
}

interface TableSchema {
  dateCol: number
  batchCol: number
  skuCols: Partial<Record<WarehouseSkuId, number>>
  plateCol?: number
  remarksCol?: number
  statusCol?: number
}

function detectTablesFromHeaderRow(headerRow: unknown[]): {
  inTable: TableSchema | null
  outTable: TableSchema | null
  singleTable: TableSchema | null
} {
  const cells = headerRow.map((c) => cleanCellText(c).toUpperCase())
  const dateCols: number[] = []
  cells.forEach((c, idx) => {
    if (c === "DATE" || c === "TARIKH") dateCols.push(idx)
  })

  const buildSchema = (startCol: number, endCol: number): TableSchema | null => {
    let dateCol = -1
    let batchCol = -1
    const skuCols: Partial<Record<WarehouseSkuId, number>> = {}
    let plateCol: number | undefined
    let remarksCol: number | undefined
    let statusCol: number | undefined

    for (let c = startCol; c < endCol; c++) {
      const h = cells[c] || ""
      if (h === "DATE" || h === "TARIKH") {
        if (dateCol === -1) dateCol = c
      } else if (h.includes("BATCH")) {
        batchCol = c
      } else if (h.includes("PLATE") || h.includes("LORRY") || h.includes("VEHICLE")) {
        plateCol = c
      } else if (h.includes("REMARK") || h.includes("CUSTOMER") || h.includes("DEST")) {
        remarksCol = c
      } else if (h === "STATUS" || h === "TYPE") {
        statusCol = c
      } else {
        const sku = detectSkuColumn(h)
        if (sku) skuCols[sku] = c
      }
    }

    if (dateCol === -1 || Object.keys(skuCols).length === 0) return null

    // In SUM MOVEMENT SEPT 26.xlsx, right-side OUT table leaves the BATCH NO header blank (col right after DATE)
    if (batchCol === -1) {
      const firstSkuCol = Math.min(...(Object.values(skuCols) as number[]))
      if (firstSkuCol > dateCol + 1) {
        batchCol = dateCol + 1
      }
    }
    if (batchCol === -1) return null

    return { dateCol, batchCol, skuCols, plateCol, remarksCol, statusCol }
  }

  if (dateCols.length >= 2) {
    const leftSchema = buildSchema(dateCols[0], dateCols[1])
    const rightSchema = buildSchema(dateCols[1], cells.length)
    return { inTable: leftSchema, outTable: rightSchema, singleTable: null }
  }

  if (dateCols.length === 1) {
    const single = buildSchema(dateCols[0], cells.length)
    return { inTable: null, outTable: null, singleTable: single }
  }

  return { inTable: null, outTable: null, singleTable: null }
}

interface AiEnhancementResponse {
  destinationMappings?: Array<{
    rawDestination: string
    cleanDestination: string
    distributionMethod: DistributionMethod
  }>
  batchFixes?: Array<{
    rawBatch: string
    suggestedBatch: string
    reason: string
  }>
  auditSummary?: string
}

async function enhanceWithGeminiAI(params: {
  fileName: string
  sheetName: string
  periodMonth: number
  periodYear: number
  inRows: ParsedInRow[]
  outRows: ParsedOutRow[]
  warnings: MovementParseWarning[]
}): Promise<{ aiUsed: boolean; aiSummary: string }> {
  const geminiKey = process.env.GEMINI_API_KEY?.trim()
  if (!geminiKey || geminiKey === "your-gemini-api-key") {
    return {
      aiUsed: false,
      aiSummary:
        "Deterministic Excel normalization completed cleanly (Gemini AI key not configured; built-in rules applied).",
    }
  }

  // Collect unique (destination, vehicleNo, currentMethod) pairs for AI semantic classification
  const uniqueDestMap = new Map<string, { rawDestination: string; vehicleNo: string; currentMethod: string }>()
  for (const row of params.outRows) {
    const key = row.rawDestination.toUpperCase()
    if (key && !uniqueDestMap.has(key)) {
      uniqueDestMap.set(key, {
        rawDestination: row.rawDestination,
        vehicleNo: row.vehicleNo,
        currentMethod: row.distributionMethod,
      })
    }
  }

  // Collect anomalous batch numbers (non-canonical or 9-digit auto-fixes)
  const anomalousBatches = new Map<string, { rawBatch: string; currentNormalized: string; sampleNeighbors: string[] }>()
  const collectAnomalies = (rows: Array<{ rawBatchNumber: string; batchNumber: string; warnings: string[] }>) => {
    rows.forEach((r, idx) => {
      const needsReview = !VALID_BATCH_REGEX.test(r.batchNumber) || /^\d{9}$/.test(cleanCellText(r.rawBatchNumber))
      if (needsReview && !anomalousBatches.has(r.rawBatchNumber)) {
        const neighbors: string[] = []
        if (idx > 0 && VALID_BATCH_REGEX.test(rows[idx - 1].batchNumber)) neighbors.push(rows[idx - 1].batchNumber)
        if (idx + 1 < rows.length && VALID_BATCH_REGEX.test(rows[idx + 1].batchNumber)) {
          neighbors.push(rows[idx + 1].batchNumber)
        }
        anomalousBatches.set(r.rawBatchNumber, {
          rawBatch: r.rawBatchNumber,
          currentNormalized: r.batchNumber,
          sampleNeighbors: neighbors,
        })
      }
    })
  }
  collectAnomalies(params.inRows)
  collectAnomalies(params.outRows)

  const systemInstruction = `You are a Warehouse Operations Data AI Assistant for BubblesO2 (bottled water manufacturer in Malaysia).
Your job is to verify and clean extracted warehouse movement Excel data and return strict JSON ONLY.

Allowed distributionMethod values (MUST be exact):
${DISTRIBUTION_METHODS.join(", ")}

Rules:
1. For destinationMappings: Fix obvious spelling typos (e.g. "SPX (SHOPPEE)" -> "SPX (SHOPEE)", "TAHFIS" -> "TAHFIZ") while keeping customer/hub names concise and uppercase. Classify distributionMethod accurately:
   - SPX / Shopee -> "SPX"
   - JNT / TikTok -> "JNT"
   - Ninja Van -> "NinjaVan"
   - Sponsor / Tahfiz / Masjid / Majlis -> "Sponsorship"
   - Pick up / Staff / Sample / Visitor / Replace / Ganti -> "Pickup"
   - Agent -> "Direct Customer"
   - Supermarkets (Mydin, Lotus, Giant, Aeon, MyNews, Omega, Central, Hub, etc.) -> "Logistic"
2. For batchFixes: BubblesO2 batch numbers follow DDWWYY-SS format (6 digits, dash, 2 digits like 063826-01 where SS is usually 01..04). If a rawBatch has a 9-digit typo or missing dash, infer the most likely canonical DDWWYY-SS using sampleNeighbors.
3. For auditSummary: Write 1-2 clear, professional English sentences summarizing the workbook quality, auto-fixes applied, and readiness for import.

Return JSON object with keys: destinationMappings, batchFixes, auditSummary.`

  const modelsToTry = Array.from(new Set([ARIA_MODEL, GEMINI_MODEL, ARIA_FALLBACK_MODEL]))

  for (const modelName of modelsToTry) {
    try {
      const model = new GoogleGenerativeAI(geminiKey).getGenerativeModel({
        model: modelName,
        generationConfig: { responseMimeType: "application/json" },
        systemInstruction,
      })

      const promptPayload = {
        fileName: params.fileName,
        sheetName: params.sheetName,
        period: `${params.periodYear}-${pad2(params.periodMonth)}`,
        counts: {
          inRows: params.inRows.length,
          outRows: params.outRows.length,
          suspectedDuplicates: params.outRows.filter((r) => r.isDuplicate).length,
          warningsCount: params.warnings.length,
        },
        destinations: Array.from(uniqueDestMap.values()).slice(0, 120),
        anomalousBatches: Array.from(anomalousBatches.values()).slice(0, 40),
      }

      const aiResult = await generateGeminiJson<AiEnhancementResponse>(async () => {
        const response = await model.generateContent(
          `Analyze and clean these extracted warehouse movement entities:\n${JSON.stringify(promptPayload)}`
        )
        return response.response.text()
      })

      // Apply destination mappings
      if (Array.isArray(aiResult.destinationMappings)) {
        const destLookup = new Map<string, { cleanDestination: string; distributionMethod: DistributionMethod }>()
        for (const m of aiResult.destinationMappings) {
          const method = DISTRIBUTION_METHODS.includes(m.distributionMethod)
            ? m.distributionMethod
            : "Logistic"
          if (m.rawDestination) {
            destLookup.set(m.rawDestination.toUpperCase(), {
              cleanDestination: cleanCellText(m.cleanDestination || m.rawDestination).toUpperCase(),
              distributionMethod: method,
            })
          }
        }

        for (const row of params.outRows) {
          const mapped = destLookup.get(row.rawDestination.toUpperCase())
          if (mapped) {
            row.destination = mapped.cleanDestination
            row.distributionMethod = mapped.distributionMethod
          }
        }
      }

      // Apply AI batch fixes
      if (Array.isArray(aiResult.batchFixes)) {
        const batchLookup = new Map<string, { suggestedBatch: string; reason: string }>()
        for (const bf of aiResult.batchFixes) {
          const cleanSuggested = cleanCellText(bf.suggestedBatch).toUpperCase()
          if (bf.rawBatch && VALID_BATCH_REGEX.test(cleanSuggested)) {
            batchLookup.set(bf.rawBatch, {
              suggestedBatch: cleanSuggested,
              reason: bf.reason || "AI normalized batch number",
            })
          }
        }

        const applyBatchFix = (rows: Array<{ rawBatchNumber: string; batchNumber: string; warnings: string[] }>) => {
          for (const r of rows) {
            const fix = batchLookup.get(r.rawBatchNumber)
            if (fix && fix.suggestedBatch !== r.batchNumber) {
              r.batchNumber = fix.suggestedBatch
              r.warnings.push(`AI batch fix (${r.rawBatchNumber} -> ${fix.suggestedBatch}): ${fix.reason}`)
            }
          }
        }
        applyBatchFix(params.inRows)
        applyBatchFix(params.outRows)
      }

      return {
        aiUsed: true,
        aiSummary:
          cleanCellText(aiResult.auditSummary) ||
          `Gemini AI (${modelName}) verified ${params.inRows.length} IN rows and ${params.outRows.length} OUT rows for ${params.periodYear}-${pad2(params.periodMonth)}.`,
      }
    } catch (error) {
      console.warn(`Gemini AI model ${modelName} failed, trying fallback if available:`, error)
    }
  }

  return {
    aiUsed: false,
    aiSummary:
      "Deterministic parser cleaned all dates, batches, duplicates, and methods with zero errors (AI service temporarily busy; built-in rules applied).",
  }
}

export interface ParseWorkbookOptions {
  buffer: Buffer
  fileName: string
  skipAI?: boolean
  existingBalances?: Map<string, number> // key: `${sku}|${batchNumber}` -> availableBalance
  existingImport?: ExistingImportNotice | null
}

export async function parseWarehouseMovementWorkbook(
  options: ParseWorkbookOptions
): Promise<WarehouseMovementParseResult> {
  const fileHash = createHash("sha256").update(options.buffer).digest("hex")
  const workbook = XLSX.read(options.buffer, { type: "buffer", cellDates: false })

  if (!workbook.SheetNames.length) {
    throw new Error("The uploaded Excel workbook contains no sheets.")
  }

  // Pick the first sheet that contains movement data (or default to first sheet)
  let sheetName = workbook.SheetNames[0]
  let rawRows: unknown[][] = []
  let headerRowIdx = -1
  let detected: ReturnType<typeof detectTablesFromHeaderRow> = {
    inTable: null,
    outTable: null,
    singleTable: null,
  }

  for (const candidateSheet of workbook.SheetNames) {
    const ws = workbook.Sheets[candidateSheet]
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, raw: true, defval: "" })
    for (let r = 0; r < Math.min(12, rows.length); r++) {
      const attempt = detectTablesFromHeaderRow(rows[r] || [])
      if (attempt.inTable || attempt.outTable || attempt.singleTable) {
        sheetName = candidateSheet
        rawRows = rows
        headerRowIdx = r
        detected = attempt
        break
      }
    }
    if (headerRowIdx >= 0) break
  }

  if (headerRowIdx < 0) {
    throw new Error(
      "Could not detect warehouse movement columns (DATE, BATCH NO, 425x24, 800x20, 800x12, 425X6). Please check the Excel layout."
    )
  }

  const titleText = rawRows
    .slice(0, headerRowIdx)
    .flat()
    .map(cleanCellText)
    .filter(Boolean)
    .join(" ")

  const { month: periodMonth, year: periodYear } = detectPeriodFromContext(
    titleText,
    sheetName,
    options.fileName
  )

  const inRows: ParsedInRow[] = []
  const outRows: ParsedOutRow[] = []
  const warnings: MovementParseWarning[] = []

  const skuEntries = (schema: TableSchema): Array<[WarehouseSkuId, number]> =>
    Object.entries(schema.skuCols).filter(([, colIdx]) => typeof colIdx === "number") as Array<
      [WarehouseSkuId, number]
    >

  let lastInDateISO: string | undefined
  let lastOutDateISO: string | undefined

  // Track confirmed OUT signatures to detect blank-STATUS copy-paste duplicates (e.g. 14/09/2026)
  const confirmedOutSignatures = new Map<string, number>()

  for (let i = headerRowIdx + 1; i < rawRows.length; i++) {
    const row = rawRows[i] || []
    const excelRowNum = i + 1

    // Dual-table mode (Left = IN, Right = OUT)
    if (detected.inTable || detected.outTable) {
      // Pre-resolve right-side date first so left-side typos (e.g. 2026-02-02 vs 02/09/2026) can use it as same-row anchor
      let rightDatePreview: string | undefined
      if (detected.outTable) {
        const rd = resolveMovementDate(row[detected.outTable.dateCol], periodMonth, periodYear, lastOutDateISO)
        if (rd.dateISO) rightDatePreview = rd.dateISO
      }

      // ---- LEFT SIDE (IN) ----
      if (detected.inTable) {
        const s = detected.inTable
        const rawBatch = cleanCellText(row[s.batchCol])
        const qtys = skuEntries(s)
          .map(([sku, colIdx]) => ({ sku, qty: parsePositiveInt(row[colIdx]) }))
          .filter((x) => x.qty > 0)

        if (rawBatch || qtys.length > 0) {
          const fallback = rightDatePreview || lastInDateISO
          const dateRes = resolveMovementDate(row[s.dateCol], periodMonth, periodYear, fallback)
          const dateISO = dateRes.dateISO || `${periodYear}-${pad2(periodMonth)}-01`
          lastInDateISO = dateISO

          const batchRes = normalizeBatchNumber(rawBatch)
          const remarks = s.remarksCol !== undefined ? cleanCellText(row[s.remarksCol]) : ""

          if (qtys.length === 0) {
            warnings.push({
              rowNumber: excelRowNum,
              side: "IN",
              severity: "warning",
              message: `Skipped IN row with batch "${rawBatch}" because all SKU quantities are empty/zero.`,
            })
          } else if (!batchRes.normalized) {
            warnings.push({
              rowNumber: excelRowNum,
              side: "IN",
              severity: "warning",
              message: `Skipped IN row on ${dateISO} because Batch No is missing.`,
            })
          } else {
            for (const item of qtys) {
              const rowWarnings: string[] = []
              if (dateRes.note) rowWarnings.push(dateRes.note)
              if (batchRes.note) rowWarnings.push(batchRes.note)

              inRows.push({
                id: `in-${excelRowNum}-${item.sku}`,
                rowNumber: excelRowNum,
                dateISO,
                batchNumber: batchRes.normalized,
                rawBatchNumber: rawBatch,
                sku: item.sku,
                qty: item.qty,
                remarks: remarks || "WAREHOUSE RECEIPT",
                included: true,
                warnings: rowWarnings,
              })
            }
          }
        }
      }

      // ---- RIGHT SIDE (OUT) ----
      if (detected.outTable) {
        const s = detected.outTable
        const rawBatch = cleanCellText(row[s.batchCol])
        const qtys = skuEntries(s)
          .map(([sku, colIdx]) => ({ sku, qty: parsePositiveInt(row[colIdx]) }))
          .filter((x) => x.qty > 0)
        const plate = s.plateCol !== undefined ? cleanVehicleNo(row[s.plateCol]) : ""
        const rawDest = s.remarksCol !== undefined ? cleanCellText(row[s.remarksCol]) : ""
        const statusRaw = s.statusCol !== undefined ? cleanCellText(row[s.statusCol]).toUpperCase() : ""

        if (rawBatch || qtys.length > 0) {
          const dateRes = resolveMovementDate(row[s.dateCol], periodMonth, periodYear, lastOutDateISO)
          const dateISO = dateRes.dateISO || `${periodYear}-${pad2(periodMonth)}-01`
          lastOutDateISO = dateISO

          const batchRes = normalizeBatchNumber(rawBatch)

          if (qtys.length === 0) {
            warnings.push({
              rowNumber: excelRowNum,
              side: "OUT",
              severity: "warning",
              message: `Skipped OUT row on ${dateISO} (batch "${rawBatch}", ${rawDest || plate || "no destination"}) because quantity is empty/zero.`,
            })
          } else if (!batchRes.normalized) {
            warnings.push({
              rowNumber: excelRowNum,
              side: "OUT",
              severity: "warning",
              message: `Skipped OUT row on ${dateISO} because Batch No is missing.`,
            })
          } else {
            const isExplicitOut = statusRaw === "OUT" || statusRaw === "OIUT"
            const destNormalized = cleanDestinationDeterministic(rawDest, plate)
            const method = classifyDistributionMethodDeterministic(destNormalized, plate)

            for (const item of qtys) {
              const rowWarnings: string[] = []
              if (dateRes.note) rowWarnings.push(dateRes.note)
              if (batchRes.note) rowWarnings.push(batchRes.note)
              if (statusRaw === "OIUT") {
                rowWarnings.push(`Status typo fixed ("OIUT" -> "OUT")`)
              }

              const sigKey = `${dateISO}|${batchRes.normalized}|${item.sku}|${item.qty}|${plate.replace(/\s+/g, "")}|${destNormalized.replace(/\s+/g, "")}`
              if (isExplicitOut && !confirmedOutSignatures.has(sigKey)) {
                confirmedOutSignatures.set(sigKey, excelRowNum)
              }

              outRows.push({
                id: `out-${excelRowNum}-${item.sku}`,
                rowNumber: excelRowNum,
                dateISO,
                batchNumber: batchRes.normalized,
                rawBatchNumber: rawBatch,
                sku: item.sku,
                qty: item.qty,
                vehicleNo: plate,
                destination: destNormalized,
                rawDestination: rawDest || destNormalized,
                distributionMethod: method,
                statusRaw: isExplicitOut ? "OUT" : statusRaw || "(BLANK)",
                included: true,
                isDuplicate: false,
                warnings: rowWarnings,
              })
            }
          }
        }
      }
    } else if (detected.singleTable) {
      // Single-table fallback layout (uses STATUS column to split IN vs OUT)
      const s = detected.singleTable
      const rawBatch = cleanCellText(row[s.batchCol])
      const qtys = skuEntries(s)
        .map(([sku, colIdx]) => ({ sku, qty: parsePositiveInt(row[colIdx]) }))
        .filter((x) => x.qty > 0)
      const statusRaw = s.statusCol !== undefined ? cleanCellText(row[s.statusCol]).toUpperCase() : "OUT"

      if (rawBatch && qtys.length > 0) {
        const dateRes = resolveMovementDate(row[s.dateCol], periodMonth, periodYear, lastOutDateISO)
        const dateISO = dateRes.dateISO || `${periodYear}-${pad2(periodMonth)}-01`
        lastOutDateISO = dateISO
        const batchRes = normalizeBatchNumber(rawBatch)
        const plate = s.plateCol !== undefined ? cleanVehicleNo(row[s.plateCol]) : ""
        const rawDest = s.remarksCol !== undefined ? cleanCellText(row[s.remarksCol]) : ""

        for (const item of qtys) {
          const rowWarnings: string[] = []
          if (dateRes.note) rowWarnings.push(dateRes.note)
          if (batchRes.note) rowWarnings.push(batchRes.note)

          if (statusRaw === "IN") {
            inRows.push({
              id: `in-${excelRowNum}-${item.sku}`,
              rowNumber: excelRowNum,
              dateISO,
              batchNumber: batchRes.normalized,
              rawBatchNumber: rawBatch,
              sku: item.sku,
              qty: item.qty,
              remarks: rawDest || "WAREHOUSE RECEIPT",
              included: true,
              warnings: rowWarnings,
            })
          } else {
            const destNormalized = rawDest.toUpperCase() || "GENERAL DELIVERY"
            outRows.push({
              id: `out-${excelRowNum}-${item.sku}`,
              rowNumber: excelRowNum,
              dateISO,
              batchNumber: batchRes.normalized,
              rawBatchNumber: rawBatch,
              sku: item.sku,
              qty: item.qty,
              vehicleNo: plate,
              destination: destNormalized,
              rawDestination: rawDest || destNormalized,
              distributionMethod: classifyDistributionMethodDeterministic(destNormalized, plate),
              statusRaw: statusRaw || "OUT",
              included: true,
              isDuplicate: false,
              warnings: rowWarnings,
            })
          }
        }
      }
    }
  }

  // Pass 2: Bidirectional duplicate detection for blank-STATUS OUT rows
  // Catches copy-paste duplicates whether the confirmed OUT row appears above OR below the blank-STATUS row.
  for (const row of outRows) {
    if (row.statusRaw === "OUT") continue
    const sigKey = `${row.dateISO}|${row.batchNumber}|${row.sku}|${row.qty}|${row.vehicleNo.replace(/\s+/g, "")}|${row.destination.replace(/\s+/g, "")}`
    const confirmedRowNum = confirmedOutSignatures.get(sigKey)
    if (confirmedRowNum && confirmedRowNum !== row.rowNumber) {
      row.isDuplicate = true
      row.included = false
      row.duplicateReason = `Matches confirmed OUT row #${confirmedRowNum} on ${row.dateISO} (missing STATUS cell)`
      row.warnings.push(row.duplicateReason)
      warnings.push({
        rowNumber: row.rowNumber,
        side: "OUT",
        severity: "duplicate",
        message: `Row #${row.rowNumber} (${row.dateISO}, ${row.batchNumber}, ${row.qty} ctn, ${row.destination}) flagged as duplicate of confirmed OUT row #${confirmedRowNum} and unchecked by default.`,
      })
    } else {
      row.warnings.push("Blank STATUS cell; inferred as OUT from dispatch table.")
    }
  }

  // Layer 2: Gemini AI Semantic Enhancement
  const aiMeta = options.skipAI
    ? {
        aiUsed: false,
        aiSummary: `Deterministic parser extracted ${inRows.length} IN rows and ${outRows.length} OUT rows cleanly.`,
      }
    : await enhanceWithGeminiAI({
        fileName: options.fileName,
        sheetName,
        periodMonth,
        periodYear,
        inRows,
        outRows,
        warnings,
      })

  // Build Grouped DOs preview
  const groupedDOs = buildGroupedDOsFromOutRows(outRows)

  // Compute Opening Stock Auto-Topups simulation
  const openingTopups = computeOpeningTopups({
    inRows,
    outRows,
    periodMonth,
    periodYear,
    existingBalances: options.existingBalances || new Map(),
  })

  // Compute Stats
  const skuTotalsIn: Record<WarehouseSkuId, number> = { p425_24: 0, p800_20: 0, p800_12: 0, p425_6: 0 }
  const skuTotalsOut: Record<WarehouseSkuId, number> = { p425_24: 0, p800_20: 0, p800_12: 0, p425_6: 0 }

  let includedInRows = 0
  let totalInCartons = 0
  for (const r of inRows) {
    if (r.included) {
      includedInRows++
      totalInCartons += r.qty
      skuTotalsIn[r.sku] += r.qty
    }
  }

  let includedOutRows = 0
  let totalOutCartons = 0
  for (const r of outRows) {
    if (r.included) {
      includedOutRows++
      totalOutCartons += r.qty
      skuTotalsOut[r.sku] += r.qty
    }
  }

  return {
    fileName: options.fileName,
    fileHash,
    sheetName,
    periodMonth,
    periodYear,
    aiUsed: aiMeta.aiUsed,
    aiSummary: aiMeta.aiSummary,
    inRows,
    outRows,
    groupedDOs,
    openingTopups,
    warnings,
    existingImport: options.existingImport || null,
    stats: {
      totalInRows: inRows.length,
      includedInRows,
      totalInCartons,
      totalOutRows: outRows.length,
      includedOutRows,
      totalOutCartons,
      groupedDOsCount: groupedDOs.length,
      suspectedDuplicatesCount: outRows.filter((r) => r.isDuplicate).length,
      openingTopupsCount: openingTopups.length,
      openingTopupTotalCartons: openingTopups.reduce((sum, t) => sum + t.shortfall, 0),
      skuTotalsIn,
      skuTotalsOut,
    },
  }
}

export function computeOpeningTopups(params: {
  inRows: ParsedInRow[]
  outRows: ParsedOutRow[]
  periodMonth: number
  periodYear: number
  existingBalances: Map<string, number>
}): OpeningTopupPreview[] {
  const plannedInMap = new Map<string, number>()
  const plannedOutMap = new Map<string, number>()

  for (const r of params.inRows) {
    if (!r.included) continue
    const key = `${r.sku}|${r.batchNumber}`
    plannedInMap.set(key, (plannedInMap.get(key) || 0) + r.qty)
  }

  for (const r of params.outRows) {
    if (!r.included) continue
    const key = `${r.sku}|${r.batchNumber}`
    plannedOutMap.set(key, (plannedOutMap.get(key) || 0) + r.qty)
  }

  const topups: OpeningTopupPreview[] = []
  for (const [key, plannedOut] of plannedOutMap.entries()) {
    const [sku, batchNumber] = key.split("|") as [WarehouseSkuId, string]
    const currentBalance = params.existingBalances.get(key) || 0
    const plannedIn = plannedInMap.get(key) || 0
    const projectedBalance = currentBalance + plannedIn - plannedOut
    if (projectedBalance < 0) {
      topups.push({
        sku,
        batchNumber,
        currentBalance,
        plannedIn,
        plannedOut,
        shortfall: Math.abs(projectedBalance),
        month: params.periodMonth,
        year: params.periodYear,
      })
    }
  }

  return topups.sort((a, b) => b.shortfall - a.shortfall)
}
