import "server-only"

import { createHash } from "node:crypto"
import * as XLSX from "xlsx"
import { GoogleGenerativeAI } from "@google/generative-ai"
import {
  buildGroupedDOsFromOutRows,
  type DeliveryTypeTag,
  type DistributionMethod,
  type ExistingImportNotice,
  type OpeningTopupPreview,
  type ParsedInRow,
  type ParsedOutRow,
  type ParsedSheetSummary,
  type ParseWarning,
  type WarehouseMovementParseResult,
  type WarehouseSkuId,
} from "./movement-excel-types"
import { normalizeBatchNumberDetailed } from "./batchFormat"
import {
  getBottlesPerCarton,
  parseExcelStockQuantity,
} from "./stockUnits"

const MONTH_KEYWORDS: Array<{ regex: RegExp; month: number }> = [
  { regex: /\b(jan|january|januari)\b/i, month: 1 },
  { regex: /\b(feb|february|februari)\b/i, month: 2 },
  { regex: /\b(mar|march|mac)\b/i, month: 3 },
  { regex: /\b(apr|april)\b/i, month: 4 },
  { regex: /\b(may|mei)\b/i, month: 5 },
  { regex: /\b(jun|june)\b/i, month: 6 },
  { regex: /\b(jul|july|julai)\b/i, month: 7 },
  { regex: /\b(aug|august|ogos)\b/i, month: 8 },
  { regex: /\b(sep|sept|september)\b/i, month: 9 },
  { regex: /\b(oct|october|oktober)\b/i, month: 10 },
  { regex: /\b(nov|november)\b/i, month: 11 },
  { regex: /\b(dec|december|disember)\b/i, month: 12 },
]

function cleanCellText(val: unknown): string {
  if (val === null || val === undefined) return ""
  return String(val)
    .replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "")
    .replace(/\s+/g, " ")
    .trim()
}

function cleanVehicleNo(raw: unknown): string {
  const txt = cleanCellText(raw).toUpperCase()
  if (!txt) return ""
  if (/^(PICK\s*UP|SELF\s*COLLECT|SELF\s*PICK\s*UP|-|N\/?A|NONE|NIL)$/i.test(txt)) return ""
  return txt.replace(/^NO\.?\s*PLATE\s*[:\-]?\s*/i, "").trim()
}

function cleanDestinationDeterministic(raw: string, plate: string): string {
  let dest = cleanCellText(raw)
  if (!dest) {
    if (plate) return `DELIVERY (${plate})`
    return "GENERAL DELIVERY"
  }
  dest = dest.replace(/\s+/g, " ").trim()
  return dest
}

function classifyDeliveryAndMethod(
  destination: string,
  plate: string,
  pickupHint: string
): { method: DistributionMethod; deliveryType: DeliveryTypeTag } {
  const upperDest = destination.toUpperCase()
  const upperPlate = plate.toUpperCase()
  const upperPickup = pickupHint.toUpperCase()
  const combined = `${upperDest} ${upperPlate} ${upperPickup}`

  if (/\b(STAFF\s*PURCHASE|BELIAN\s*STAFF|STAFF)\b/i.test(upperDest)) {
    return { method: "Staff Purchase", deliveryType: "INTERNAL" }
  }
  if (/\b(QC\s*SAMPLE|SAMPLE|RETENTION|LAB\s*TEST)\b/i.test(upperDest)) {
    return { method: "QC Sample", deliveryType: "INTERNAL" }
  }
  if (/\b(DAMAGE|ROSAK|WRITE\s*OFF|REJECT)\b/i.test(upperDest)) {
    return { method: "Damage Write-Off", deliveryType: "INTERNAL" }
  }
  if (/\b(REPLACE|REPLACEMENT|GANTI)\b/i.test(upperDest)) {
    return { method: "Replacement", deliveryType: "DELIVERY" }
  }
  if (/\b(SPONSOR|SPONSORED|EVENT|TAHFIZ|DERMA|PROGRAM|SEDEKAH|CSR)\b/i.test(upperDest)) {
    return { method: "Sponsorship", deliveryType: "DELIVERY" }
  }
  if (/\b(SPX|SHOPEE|SHOPEEX)\b/i.test(combined)) {
    return { method: "SPX", deliveryType: "COURIER" }
  }
  if (/\b(JNT|J&T|J\s*&\s*T)\b/i.test(combined)) {
    return { method: "JNT", deliveryType: "COURIER" }
  }
  if (/\b(NINJA|NINJAVAN|SHOPIFY|TIKTOK|LAZADA|CITY\s*LINK|POS\s*LAJU|GDEX|FLASH)\b/i.test(combined)) {
    return { method: "NinjaVan", deliveryType: "COURIER" }
  }
  if (/\b(PICK\s*UP|SELF\s*PICK\s*UP|SELF\s*COLLECT|COLLECT)\b/i.test(combined)) {
    return { method: "Pickup", deliveryType: "PICKUP" }
  }
  if (plate && /\b(BUBBLES|OWN|LORI|VAN)\b/i.test(plate)) {
    return { method: "Direct Customer", deliveryType: "DELIVERY" }
  }
  if (plate) {
    return { method: "Logistic", deliveryType: "DELIVERY" }
  }
  return { method: "Direct Customer", deliveryType: "DELIVERY" }
}

/**
 * Resolve periodMonth & periodYear with strict priority:
 *  1. Sheet Name FIRST (e.g. "JULY 26 OUT", "OCT 26", "NOV 26", "DEC 26") — immune to Row 1 copy-paste title typos!
 *  2. Row 1 Title Text (if sheet name is generic like "Sheet1")
 *  3. File Name fallback
 */
function detectPeriodForSheet(
  sheetName: string,
  titleText: string,
  fileName: string
): { month: number; year: number } {
  const now = new Date()
  const extractFrom = (src: string): { month?: number; year?: number } => {
    let month: number | undefined
    for (const mk of MONTH_KEYWORDS) {
      if (mk.regex.test(src)) {
        month = mk.month
        break
      }
    }
    let year: number | undefined
    const y4 = src.match(/\b(20[2-3]\d)\b/)
    if (y4) {
      year = Number(y4[1])
    } else {
      const y2 = src.match(
        /\b(?:jan|feb|mar|apr|may|mei|jun|jul|july|aug|ogos|sep|sept|oct|okt|nov|dec|dis)[a-z]*[\s\-_'\/]+(\d{2})\b/i
      )
      if (y2) year = 2000 + Number(y2[1])
    }
    return { month, year }
  }

  const fromSheet = extractFrom(sheetName)
  const fromTitle = extractFrom(titleText)
  const fromFile = extractFrom(fileName)

  const month = fromSheet.month ?? fromTitle.month ?? fromFile.month ?? now.getMonth() + 1
  const year = fromSheet.year ?? fromTitle.year ?? fromFile.year ?? now.getFullYear()
  return { month, year }
}

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function resolveMovementDate(
  raw: unknown,
  periodMonth: number,
  periodYear: number,
  lastValidDateISO: string | null
): { dateISO: string | null; note?: string; isCrossMonth?: boolean } {
  if (raw === null || raw === undefined || raw === "") {
    return { dateISO: lastValidDateISO }
  }

  // Case 1: Excel serial number (e.g. 46029 -> US-locale Jan 7 2026 actually meant 1 July 2026!)
  if (typeof raw === "number" && Number.isFinite(raw)) {
    // Guard against huge Excel drag-fill serials or years > 2028 / < 2024
    if (raw > 20000 && raw < 120000) {
      const parsed = XLSX.SSF.parse_date_code(raw)
      if (parsed && parsed.y && parsed.m && parsed.d) {
        let y = parsed.y
        let m = parsed.m
        let d = parsed.d
        let note: string | undefined

        // Clamp drag-fill bogus years (e.g. 2074..2122, 2035, 2206) to sheet year
        if (y < 2024 || y > 2028) {
          note = `Clamped drag-fill year ${y} -> ${periodYear}`
          y = periodYear
        }

        // Detect US-locale Excel MM/DD swap (e.g. 46029 = 2026-01-07 on JULY 26 sheet -> 2026-07-01)
        if (m !== periodMonth && d === periodMonth && m >= 1 && m <= daysInMonth(periodYear, periodMonth)) {
          const swappedDay = m
          const swappedMonth = d
          note = note
            ? `${note}; swapped US-locale date ${pad2(d)}/${pad2(m)} -> ${pad2(swappedDay)}/${pad2(swappedMonth)}/${y}`
            : `Fixed US-locale Excel date (${pad2(d)}/${pad2(m)} -> ${pad2(swappedDay)}/${pad2(swappedMonth)}/${y})`
          m = swappedMonth
          d = swappedDay
        }

        const maxDay = daysInMonth(y, m)
        if (d > maxDay) d = maxDay
        const isCrossMonth = m !== periodMonth
        return {
          dateISO: `${y}-${pad2(m)}-${pad2(d)}`,
          note,
          isCrossMonth,
        }
      }
    }
    if (raw >= 1 && raw <= 31) {
      const day = Math.min(Math.round(raw), daysInMonth(periodYear, periodMonth))
      return { dateISO: `${periodYear}-${pad2(periodMonth)}-${pad2(day)}` }
    }
  }

  // Case 2: JS Date object
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    let y = raw.getFullYear()
    let m = raw.getMonth() + 1
    let d = raw.getDate()
    let note: string | undefined
    if (y < 2024 || y > 2028) {
      note = `Clamped bogus year ${y} -> ${periodYear}`
      y = periodYear
    }
    if (m !== periodMonth && d === periodMonth && m >= 1 && m <= daysInMonth(y, periodMonth)) {
      const tmp = m
      m = d
      d = tmp
      note = `Fixed US-locale date swap -> ${pad2(d)}/${pad2(m)}/${y}`
    }
    return {
      dateISO: `${y}-${pad2(m)}-${pad2(d)}`,
      note,
      isCrossMonth: m !== periodMonth,
    }
  }

  // Case 3: String date (e.g. "24/11/26", "14/10/2074", "23/11/52026", "05/08/2206", "17/11/35")
  const txt = cleanCellText(raw)
  if (!txt) return { dateISO: lastValidDateISO }

  const isoMatch = txt.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)
  if (isoMatch) {
    let y = Number(isoMatch[1])
    const m = Number(isoMatch[2])
    const d = Number(isoMatch[3])
    let note: string | undefined
    if (y < 2024 || y > 2028) {
      note = `Clamped bogus year ${y} -> ${periodYear}`
      y = periodYear
    }
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return {
        dateISO: `${y}-${pad2(m)}-${pad2(Math.min(d, daysInMonth(y, m)))}`,
        note,
        isCrossMonth: m !== periodMonth,
      }
    }
  }

  const slashMatch = txt.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,5})$/)
  if (slashMatch) {
    let part1 = Number(slashMatch[1])
    let part2 = Number(slashMatch[2])
    const rawYear = Number(slashMatch[3])
    let y = slashMatch[3].length === 2 ? 2000 + rawYear : rawYear
    let note: string | undefined

    if (y < 2024 || y > 2028) {
      note = `Clamped typo/drag-fill year "${slashMatch[3]}" -> ${periodYear}`
      y = periodYear
    }

    // Standard Malaysian DD/MM/YYYY, with fallback if part2 > 12 (MM/DD)
    let day = part1
    let month = part2
    if (month > 12 && day <= 12) {
      day = part2
      month = part1
    } else if (month !== periodMonth && day === periodMonth && month >= 1 && month <= 31) {
      // Check if swapped US format inside this month sheet
      if (month <= daysInMonth(y, periodMonth)) {
        day = part2
        month = part1
        note = note
          ? `${note}; swapped MM/DD -> DD/MM`
          : `Swapped MM/DD string "${txt}" -> ${pad2(day)}/${pad2(month)}/${y}`
      }
    }

    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      const clampedDay = Math.min(day, daysInMonth(y, month))
      return {
        dateISO: `${y}-${pad2(month)}-${pad2(clampedDay)}`,
        note,
        isCrossMonth: month !== periodMonth,
      }
    }
  }

  return {
    dateISO: lastValidDateISO,
    note: `Unparseable date "${txt}" — carried forward ${lastValidDateISO || "period start"}`,
  }
}

function detectSkuColumn(headerText: string): WarehouseSkuId | null {
  const h = headerText.toLowerCase().replace(/\s+/g, "").replace(/[×*]/g, "x")
  if (h.includes("425x24") || h.includes("425ml24") || h === "p425_24") return "p425_24"
  if (h.includes("800x20") || h.includes("800ml20") || h === "p800_20") return "p800_20"
  if (h.includes("800x12") || h.includes("800ml12") || h === "p800_12") return "p800_12"
  if (h.includes("425x6") || h.includes("425ml6") || h === "p425_6") return "p425_6"
  return null
}

function isDateHeader(cellUpper: string): boolean {
  if (!cellUpper) return false
  if (cellUpper === "DATE" || cellUpper === "TARIKH") return true
  // Catches typos like "DAT1--E" in AUG 26 IN!
  if (/^DAT[^A-Z0-9]*[0-9A-Z\-]*E$/i.test(cellUpper) && cellUpper.length <= 10) return true
  return false
}

interface TableSchema {
  dateCol: number
  batchCol: number
  skuCols: Partial<Record<WarehouseSkuId, number>>
  plateCol?: number
  remarksCol?: number
  pickupCol?: number
  statusCol?: number
}

function detectTablesFromHeaderRow(headerRow: unknown[]): {
  inTable: TableSchema | null
  outTable: TableSchema | null
  singleTable: TableSchema | null
} {
  const cells = headerRow.map((v) => cleanCellText(v).toUpperCase())
  const dateCols: number[] = []
  // Only scan first 20 columns (A..T) so side pivot tables in cols U..AH are never picked up!
  const maxHeaderScan = Math.min(cells.length, 20)
  for (let i = 0; i < maxHeaderScan; i++) {
    if (isDateHeader(cells[i])) dateCols.push(i)
  }

  const buildTable = (startCol: number, endCol: number): TableSchema | null => {
    let batchCol = -1
    const skuCols: Partial<Record<WarehouseSkuId, number>> = {}
    let plateCol: number | undefined
    let remarksCol: number | undefined
    let statusCol: number | undefined
    let pickupCol: number | undefined

    for (let c = startCol; c < endCol; c++) {
      const h = cells[c]
      if (!h) continue
      if (h.includes("BATCH")) {
        batchCol = c
        continue
      }
      const sku = detectSkuColumn(h)
      if (sku) {
        skuCols[sku] = c
        continue
      }
      // Matches both "NO PLATE" and "NO PLAT" (NOV/DEC sheets!)
      if (h.includes("PLAT") || h.includes("VEHICLE") || h.includes("LORRY") || h.includes("LORI")) {
        plateCol = c
        continue
      }
      if (h.includes("REMARK") || h.includes("CUSTOMER") || h.includes("DEST") || h.includes("NOTE")) {
        remarksCol = c
        continue
      }
      if (h.includes("DELIVERY") || h.includes("PICKUP") || h.includes("METHOD")) {
        pickupCol = c
        continue
      }
      if (h.includes("STATUS") || h === "IN" || h === "OUT") {
        statusCol = c
      }
    }

    // Handle SEP 26 OUT where Col K (between DATE and 425x24) has a BLANK header for BATCH NO!
    if (batchCol === -1 && Object.keys(skuCols).length > 0) {
      const minSkuCol = Math.min(...Object.values(skuCols).filter((v): v is number => typeof v === "number"))
      if (minSkuCol === startCol + 2 && !cells[startCol + 1]) {
        batchCol = startCol + 1
      }
    }

    // Handle blank-header PICKUP column between REMARKS/PLATE and STATUS (JULY/AUG/SEP sheets)
    if (pickupCol === undefined && statusCol !== undefined) {
      const afterMeta = Math.max(plateCol ?? -1, remarksCol ?? -1)
      if (afterMeta >= 0 && statusCol - afterMeta === 2 && !cells[afterMeta + 1]) {
        pickupCol = afterMeta + 1
      }
    }

    if (batchCol === -1 || Object.keys(skuCols).length === 0) return null
    return {
      dateCol: startCol,
      batchCol,
      skuCols,
      plateCol,
      remarksCol,
      pickupCol,
      statusCol,
    }
  }

  if (dateCols.length >= 2) {
    const inTable = buildTable(dateCols[0], dateCols[1])
    // Cap OUT table at max(dateCols[1] + 12, statusCol + 1) to stay strictly inside main OUT block (<= col T)
    const outEnd = Math.min(cells.length, dateCols[1] + 12)
    const outTable = buildTable(dateCols[1], outEnd)
    return { inTable, outTable, singleTable: null }
  }

  if (dateCols.length === 1) {
    const singleTable = buildTable(dateCols[0], Math.min(cells.length, dateCols[0] + 12))
    return { inTable: null, outTable: null, singleTable }
  }

  return { inTable: null, outTable: null, singleTable: null }
}

function isTotalOrHeaderRow(row: unknown[], table: TableSchema): boolean {
  const dateTxt = cleanCellText(row[table.dateCol]).toUpperCase()
  const batchTxt = cleanCellText(row[table.batchCol]).toUpperCase()
  const remTxt = table.remarksCol !== undefined ? cleanCellText(row[table.remarksCol]).toUpperCase() : ""
  if (/^(TOTAL|JUMLAH|GRAND\s*TOTAL|SUBTOTAL|BALANCE|DATE|TARIKH)$/.test(dateTxt)) return true
  if (/^(TOTAL|JUMLAH|GRAND\s*TOTAL|SUBTOTAL|BATCH\s*NO)$/.test(batchTxt)) return true
  if (!batchTxt && /^(TOTAL|JUMLAH)/.test(remTxt)) return true
  return false
}

/**
 * Detect Excel drag-fill auto-incremented vehicle plate runs on the same date + destination
 * (e.g. BKU8517 -> BKU8518 -> BKU8519 -> BKU8520, JTJ9750..9755, TNC462..463).
 */
function detectDragFillVehiclePlates(outRows: ParsedOutRow[], warnings: ParseWarning[]) {
  const parsePlate = (plate: string): { prefix: string; num: number; width: number } | null => {
    const m = /^([A-Z]{1,4}\s*)(\d{2,5})$/.exec(plate.trim().toUpperCase())
    if (!m) return null
    return { prefix: m[1].replace(/\s+/g, ""), num: Number(m[2]), width: m[2].length }
  }

  // Group by sheetName to scan consecutive Excel rows
  const bySheet = new Map<string, ParsedOutRow[]>()
  for (const r of outRows) {
    const list = bySheet.get(r.sheetName) || []
    list.push(r)
    bySheet.set(r.sheetName, list)
  }

  for (const [sheetName, rows] of bySheet.entries()) {
    let i = 0
    while (i < rows.length) {
      const startRow = rows[i]
      const startParsed = parsePlate(startRow.vehicleNo)
      if (!startParsed) {
        i++
        continue
      }

      let j = i + 1
      let expectedNum = startParsed.num + 1
      while (j < rows.length) {
        const cur = rows[j]
        if (
          cur.dateISO !== startRow.dateISO ||
          cur.destination.toUpperCase() !== startRow.destination.toUpperCase()
        ) {
          break
        }
        const curParsed = parsePlate(cur.vehicleNo)
        if (!curParsed || curParsed.prefix !== startParsed.prefix || curParsed.num !== expectedNum) {
          break
        }
        expectedNum++
        j++
      }

      // Run of >= 2 consecutive rows with +1 incremented plate on identical date & destination
      if (j - i >= 2) {
        const basePlate = startRow.vehicleNo
        for (let k = i + 1; k < j; k++) {
          rows[k].dragFillPlateSuggested = basePlate
          rows[k].warnings.push(
            `Suspected Excel drag-fill plate ("${rows[k].vehicleNo}" -> likely "${basePlate}")`
          )
        }
        warnings.push({
          sheetName,
          rowNumber: startRow.rowNumber,
          side: "OUT",
          severity: "warning",
          message: `Rows #${startRow.rowNumber}–#${rows[j - 1].rowNumber} on ${startRow.dateISO} (${startRow.destination}) have sequential plates ${basePlate}..${rows[j - 1].vehicleNo} (likely Excel drag-fill). Use "Fix Drag-Fill Plates" if all belong to ${basePlate}.`,
        })
      }
      i = j
    }
  }
}

interface AiEnhancementResponse {
  summary?: string
  destinationFixes?: Array<{ raw: string; normalized: string; method?: DistributionMethod }>
}

async function enhanceWithGeminiAI(params: {
  fileName: string
  sheetNames: string[]
  inRows: ParsedInRow[]
  outRows: ParsedOutRow[]
}): Promise<{ aiUsed: boolean; aiSummary: string }> {
  const apiKey = process.env.GEMINI_API_KEY
  if (!apiKey || params.outRows.length === 0) {
    return {
      aiUsed: false,
      aiSummary: `Deterministic auto-clean parsed ${params.sheetNames.length} sheet(s): ${params.inRows.length} IN rows and ${params.outRows.length} OUT rows.`,
    }
  }

  try {
    const genAI = new GoogleGenerativeAI(apiKey)
    const model = genAI.getGenerativeModel({
      model: "gemini-2.0-flash",
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    })

    const uniqueDestinations = Array.from(
      new Set(params.outRows.map((r) => r.rawDestination).filter(Boolean))
    ).slice(0, 60)

    const prompt = `You are a Warehouse Logistics Data Auditor for Bubbles O2 (Malaysia).
Review unique destination/remark strings extracted from a multi-sheet stock balancing workbook (${params.fileName}, sheets: ${params.sheetNames.join(", ")}).
Fix obvious spelling typos ONLY (preserve customer/channel names clearly) and classify method into one of:
"Logistic", "SPX", "JNT", "NinjaVan", "Direct Customer", "Pickup", "Sponsorship", "Staff Purchase", "QC Sample", "Replacement", "Damage Write-Off".

Destinations:
${JSON.stringify(uniqueDestinations)}

Return strict JSON:
{
  "summary": "1-2 sentence audit summary mentioning sheets, loose-bottle or anomaly highlights.",
  "destinationFixes": [
    { "raw": "original string", "normalized": "clean standardized name", "method": "Logistic" }
  ]
}`

    const res = await model.generateContent(prompt)
    const text = res.response.text()
    const parsed = JSON.parse(text) as AiEnhancementResponse

    if (Array.isArray(parsed.destinationFixes)) {
      const fixMap = new Map<string, { normalized: string; method?: DistributionMethod }>()
      for (const fix of parsed.destinationFixes) {
        if (fix.raw && fix.normalized) {
          fixMap.set(fix.raw.trim().toLowerCase(), {
            normalized: fix.normalized.trim(),
            method: fix.method,
          })
        }
      }
      for (const row of params.outRows) {
        const hit = fixMap.get(row.rawDestination.trim().toLowerCase())
        if (hit) {
          row.destination = hit.normalized
          if (hit.method) row.distributionMethod = hit.method
        }
      }
    }

    return {
      aiUsed: true,
      aiSummary:
        parsed.summary ||
        `AI audited ${params.sheetNames.length} sheet(s): ${params.inRows.length} IN rows and ${params.outRows.length} OUT rows.`,
    }
  } catch (err) {
    console.warn("Gemini AI enhancement skipped/failed, falling back to deterministic parse:", err)
    return {
      aiUsed: false,
      aiSummary: `Deterministic auto-clean parsed ${params.sheetNames.length} sheet(s): ${params.inRows.length} IN rows and ${params.outRows.length} OUT rows.`,
    }
  }
}

export interface ParseWorkbookOptions {
  buffer: Buffer
  fileName: string
  skipAI?: boolean
  /** Map of `${sku}|${batchNumber}` -> exact availableBottles in DB */
  existingBottlesBalances?: Map<string, number>
  /** Legacy fallback map of `${sku}|${batchNumber}` -> cartons */
  existingBalances?: Map<string, number>
  existingImport?: ExistingImportNotice | null
}

export async function parseWarehouseMovementWorkbook(
  options: ParseWorkbookOptions
): Promise<WarehouseMovementParseResult> {
  const fileHash = createHash("sha256").update(options.buffer).digest("hex")
  const workbook = XLSX.read(options.buffer, { type: "buffer", cellDates: false })

  if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
    throw new Error("Excel workbook has no sheets.")
  }

  interface SheetCandidate {
    sheetName: string
    rows: unknown[][]
    headerRowIdx: number
    detected: ReturnType<typeof detectTablesFromHeaderRow>
    periodMonth: number
    periodYear: number
  }

  const candidates: SheetCandidate[] = []

  // Scan ALL sheets in the workbook (not just the first!)
  for (const candidateName of workbook.SheetNames) {
    const ws = workbook.Sheets[candidateName]
    if (!ws) continue
    const rows = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: "",
    })

    let headerRowIdx = -1
    let detected: ReturnType<typeof detectTablesFromHeaderRow> = {
      inTable: null,
      outTable: null,
      singleTable: null,
    }

    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const candidate = detectTablesFromHeaderRow(rows[r] || [])
      if (candidate.inTable || candidate.outTable || candidate.singleTable) {
        headerRowIdx = r
        detected = candidate
        break
      }
    }

    if (headerRowIdx >= 0) {
      const titleText = rows
        .slice(0, headerRowIdx)
        .map((r) => (r || []).map(cleanCellText).filter(Boolean).join(" "))
        .join(" ")
      const period = detectPeriodForSheet(candidateName, titleText, options.fileName)
      candidates.push({
        sheetName: candidateName,
        rows,
        headerRowIdx,
        detected,
        periodMonth: period.month,
        periodYear: period.year,
      })
    }
  }

  if (candidates.length === 0) {
    throw new Error(
      `Could not detect DATE / BATCH NO / SKU (425x24, 800x20, 800x12, 425X6) header columns in any sheet of "${options.fileName}".`
    )
  }

  // Order sheets chronologically (Jul -> Aug -> Sep -> Oct -> Nov -> Dec)
  candidates.sort((a, b) => a.periodYear * 100 + a.periodMonth - (b.periodYear * 100 + b.periodMonth))

  const inRows: ParsedInRow[] = []
  const outRows: ParsedOutRow[] = []
  const warnings: ParseWarning[] = []
  const sheetSummaries: ParsedSheetSummary[] = []

  // Track global IN signatures across earlier sheets so pasted previous-month rows (e.g. Sep rows inside OCT 26) are auto-flagged!
  const globalInSignatures = new Map<string, { sheetName: string; rowNumber: number }>()

  const skuEntries = (t: TableSchema) =>
    Object.entries(t.skuCols).filter(([, col]) => typeof col === "number") as Array<[WarehouseSkuId, number]>

  for (const sheet of candidates) {
    const { sheetName, rows, headerRowIdx, detected, periodMonth, periodYear } = sheet
    let lastInDateISO: string | null = null
    let lastOutDateISO: string | null = null

    const sheetInRows: ParsedInRow[] = []
    const sheetOutRows: ParsedOutRow[] = []
    let sheetLooseCount = 0

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r] || []
      const excelRowNum = r + 1

      // Side-by-side IN table
      if (detected.inTable && !isTotalOrHeaderRow(row, detected.inTable)) {
        const t = detected.inTable
        const rawBatch = cleanCellText(row[t.batchCol])
        const statusRaw = t.statusCol !== undefined ? cleanCellText(row[t.statusCol]).toUpperCase() : "IN"
        const parsedQtys = skuEntries(t)
          .map(([sku, colIdx]) => ({
            sku,
            parsed: parseExcelStockQuantity(row[colIdx], sku, statusRaw),
          }))
          .filter((x): x is { sku: WarehouseSkuId; parsed: NonNullable<typeof x.parsed> } => x.parsed !== null)

        if (rawBatch && parsedQtys.length > 0) {
          const dateRes = resolveMovementDate(row[t.dateCol], periodMonth, periodYear, lastInDateISO)
          const dateISO = dateRes.dateISO || `${periodYear}-${pad2(periodMonth)}-01`
          lastInDateISO = dateISO

          const batchRes = normalizeBatchNumberDetailed(rawBatch)
          const rawRemarks = t.remarksCol !== undefined ? cleanCellText(row[t.remarksCol]) : ""
          const isReturn = /\bRETURN\b/i.test(rawRemarks)

          for (const item of parsedQtys) {
            const rowWarnings: string[] = []
            if (dateRes.note) rowWarnings.push(dateRes.note)
            if (dateRes.isCrossMonth) {
              rowWarnings.push(`Date ${dateISO} falls outside sheet month (${pad2(periodMonth)}/${periodYear})`)
            }
            if (batchRes.note) rowWarnings.push(batchRes.note)
            if (item.parsed.note) rowWarnings.push(item.parsed.note)
            if (item.parsed.hasLooseBottles) sheetLooseCount++

            const sigKey = `${dateISO}|${batchRes.normalized}|${item.sku}|${item.parsed.totalBottles}`
            const priorGlobal = globalInSignatures.get(sigKey)
            let isDuplicate = false
            let duplicateReason: string | undefined

            if (priorGlobal && priorGlobal.sheetName !== sheetName && dateRes.isCrossMonth) {
              isDuplicate = true
              duplicateReason = `Cross-sheet duplicate of "${priorGlobal.sheetName}" row #${priorGlobal.rowNumber} (pasted previous-month row)`
              rowWarnings.push(duplicateReason)
            } else {
              // Check intra-sheet exact duplicate (same date + batch + sku + totalBottles + remarks)
              const intra = sheetInRows.find(
                (prev) =>
                  prev.included &&
                  prev.dateISO === dateISO &&
                  prev.batchNumber === batchRes.normalized &&
                  prev.sku === item.sku &&
                  prev.totalBottles === item.parsed.totalBottles &&
                  prev.remarks.toUpperCase() === (rawRemarks || "WAREHOUSE").toUpperCase()
              )
              if (intra && excelRowNum - intra.rowNumber <= 25) {
                isDuplicate = true
                duplicateReason = `Suspected copy-paste duplicate of IN row #${intra.rowNumber} on ${dateISO}`
                rowWarnings.push(duplicateReason)
              }
            }

            if (!isDuplicate && !globalInSignatures.has(sigKey)) {
              globalInSignatures.set(sigKey, { sheetName, rowNumber: excelRowNum })
            }

            const entry: ParsedInRow = {
              id: `in-${sheetName}-${excelRowNum}-${item.sku}`,
              sheetName,
              periodMonth,
              periodYear,
              rowNumber: excelRowNum,
              dateISO,
              batchNumber: batchRes.normalized,
              rawBatchNumber: rawBatch,
              sku: item.sku,
              qty: item.parsed.qtyCartons,
              qtyLooseBottles: item.parsed.qtyLooseBottles,
              totalBottles: item.parsed.totalBottles,
              rawQtyText: item.parsed.rawText,
              remarks: rawRemarks || (isReturn ? "CUSTOMER RETURN" : "WAREHOUSE"),
              isReturn,
              included: !isDuplicate,
              isDuplicate,
              duplicateReason,
              warnings: rowWarnings,
            }
            sheetInRows.push(entry)
          }
        }
      }

      // Side-by-side OUT table
      if (detected.outTable && !isTotalOrHeaderRow(row, detected.outTable)) {
        const t = detected.outTable
        const rawBatch = cleanCellText(row[t.batchCol])
        const statusRaw = t.statusCol !== undefined ? cleanCellText(row[t.statusCol]).toUpperCase() : ""
        const pickupHint = t.pickupCol !== undefined ? cleanCellText(row[t.pickupCol]) : ""

        const parsedQtys = skuEntries(t)
          .map(([sku, colIdx]) => ({
            sku,
            parsed: parseExcelStockQuantity(row[colIdx], sku, statusRaw),
          }))
          .filter((x): x is { sku: WarehouseSkuId; parsed: NonNullable<typeof x.parsed> } => x.parsed !== null)

        if (rawBatch && parsedQtys.length > 0) {
          const dateRes = resolveMovementDate(row[t.dateCol], periodMonth, periodYear, lastOutDateISO)
          const dateISO = dateRes.dateISO || `${periodYear}-${pad2(periodMonth)}-01`
          lastOutDateISO = dateISO

          const batchRes = normalizeBatchNumberDetailed(rawBatch)
          const plate = t.plateCol !== undefined ? cleanVehicleNo(row[t.plateCol]) : ""
          const rawDest = t.remarksCol !== undefined ? cleanCellText(row[t.remarksCol]) : ""

          if (statusRaw === "IN") {
            for (const item of parsedQtys) {
              sheetInRows.push({
                id: `in-from-out-${sheetName}-${excelRowNum}-${item.sku}`,
                sheetName,
                periodMonth,
                periodYear,
                rowNumber: excelRowNum,
                dateISO,
                batchNumber: batchRes.normalized,
                rawBatchNumber: rawBatch,
                sku: item.sku,
                qty: item.parsed.qtyCartons,
                qtyLooseBottles: item.parsed.qtyLooseBottles,
                totalBottles: item.parsed.totalBottles,
                rawQtyText: item.parsed.rawText,
                remarks: rawDest || "WAREHOUSE RECEIPT",
                isReturn: /\bRETURN\b/i.test(rawDest),
                included: true,
                isDuplicate: false,
                warnings: [
                  ...(dateRes.note ? [dateRes.note] : []),
                  ...(batchRes.note ? [batchRes.note] : []),
                  "Row had STATUS=IN inside OUT table; routed to IN.",
                ],
              })
            }
          } else {
            const isExplicitOut = statusRaw === "OUT" || statusRaw === "OIUT"
            const destNormalized = cleanDestinationDeterministic(rawDest, plate)
            const classified = classifyDeliveryAndMethod(destNormalized, plate, pickupHint)

            for (const item of parsedQtys) {
              const rowWarnings: string[] = []
              if (dateRes.note) rowWarnings.push(dateRes.note)
              if (dateRes.isCrossMonth) {
                rowWarnings.push(`Date ${dateISO} falls outside sheet month (${pad2(periodMonth)}/${periodYear})`)
              }
              if (batchRes.note) rowWarnings.push(batchRes.note)
              if (item.parsed.note) rowWarnings.push(item.parsed.note)
              if (statusRaw === "OIUT") rowWarnings.push(`Status typo fixed ("OIUT" -> "OUT")`)
              if (item.parsed.hasLooseBottles) sheetLooseCount++

              sheetOutRows.push({
                id: `out-${sheetName}-${excelRowNum}-${item.sku}`,
                sheetName,
                periodMonth,
                periodYear,
                rowNumber: excelRowNum,
                dateISO,
                batchNumber: batchRes.normalized,
                rawBatchNumber: rawBatch,
                sku: item.sku,
                qty: item.parsed.qtyCartons,
                qtyLooseBottles: item.parsed.qtyLooseBottles,
                totalBottles: item.parsed.totalBottles,
                rawQtyText: item.parsed.rawText,
                vehicleNo: plate,
                destination: destNormalized,
                rawDestination: rawDest || destNormalized,
                distributionMethod: classified.method,
                deliveryType: classified.deliveryType,
                statusRaw: isExplicitOut ? "OUT" : statusRaw || "(BLANK)",
                included: true,
                isDuplicate: false,
                warnings: rowWarnings,
              })
            }
          }
        }
      } else if (detected.singleTable && !isTotalOrHeaderRow(row, detected.singleTable)) {
        const s = detected.singleTable
        const rawBatch = cleanCellText(row[s.batchCol])
        const statusRaw = s.statusCol !== undefined ? cleanCellText(row[s.statusCol]).toUpperCase() : "OUT"
        const pickupHint = s.pickupCol !== undefined ? cleanCellText(row[s.pickupCol]) : ""
        const parsedQtys = skuEntries(s)
          .map(([sku, colIdx]) => ({
            sku,
            parsed: parseExcelStockQuantity(row[colIdx], sku, statusRaw),
          }))
          .filter((x): x is { sku: WarehouseSkuId; parsed: NonNullable<typeof x.parsed> } => x.parsed !== null)

        if (rawBatch && parsedQtys.length > 0) {
          const dateRes = resolveMovementDate(row[s.dateCol], periodMonth, periodYear, lastOutDateISO)
          const dateISO = dateRes.dateISO || `${periodYear}-${pad2(periodMonth)}-01`
          lastOutDateISO = dateISO
          const batchRes = normalizeBatchNumberDetailed(rawBatch)
          const plate = s.plateCol !== undefined ? cleanVehicleNo(row[s.plateCol]) : ""
          const rawDest = s.remarksCol !== undefined ? cleanCellText(row[s.remarksCol]) : ""

          for (const item of parsedQtys) {
            if (item.parsed.hasLooseBottles) sheetLooseCount++
            if (statusRaw === "IN") {
              sheetInRows.push({
                id: `in-${sheetName}-${excelRowNum}-${item.sku}`,
                sheetName,
                periodMonth,
                periodYear,
                rowNumber: excelRowNum,
                dateISO,
                batchNumber: batchRes.normalized,
                rawBatchNumber: rawBatch,
                sku: item.sku,
                qty: item.parsed.qtyCartons,
                qtyLooseBottles: item.parsed.qtyLooseBottles,
                totalBottles: item.parsed.totalBottles,
                rawQtyText: item.parsed.rawText,
                remarks: rawDest || "WAREHOUSE RECEIPT",
                isReturn: /\bRETURN\b/i.test(rawDest),
                included: true,
                isDuplicate: false,
                warnings: [
                  ...(dateRes.note ? [dateRes.note] : []),
                  ...(batchRes.note ? [batchRes.note] : []),
                  ...(item.parsed.note ? [item.parsed.note] : []),
                ],
              })
            } else {
              const destNormalized = cleanDestinationDeterministic(rawDest, plate)
              const classified = classifyDeliveryAndMethod(destNormalized, plate, pickupHint)
              sheetOutRows.push({
                id: `out-${sheetName}-${excelRowNum}-${item.sku}`,
                sheetName,
                periodMonth,
                periodYear,
                rowNumber: excelRowNum,
                dateISO,
                batchNumber: batchRes.normalized,
                rawBatchNumber: rawBatch,
                sku: item.sku,
                qty: item.parsed.qtyCartons,
                qtyLooseBottles: item.parsed.qtyLooseBottles,
                totalBottles: item.parsed.totalBottles,
                rawQtyText: item.parsed.rawText,
                vehicleNo: plate,
                destination: destNormalized,
                rawDestination: rawDest || destNormalized,
                distributionMethod: classified.method,
                deliveryType: classified.deliveryType,
                statusRaw: statusRaw || "OUT",
                included: true,
                isDuplicate: false,
                warnings: [
                  ...(dateRes.note ? [dateRes.note] : []),
                  ...(batchRes.note ? [batchRes.note] : []),
                  ...(item.parsed.note ? [item.parsed.note] : []),
                ],
              })
            }
          }
        }
      }
    }

    // Intra-sheet OUT duplicate detection:
    // Group by (dateISO | batchNumber | sku | totalBottles | destKey) within nearby rows (<= 40 rows apart)
    // Prefer keeping the row with STATUS=OUT or explicit PICKUP or vehicle plate filled!
    const scoreOutRow = (r: ParsedOutRow) =>
      (r.statusRaw === "OUT" ? 4 : 0) +
      (r.vehicleNo ? 2 : 0) +
      (r.deliveryType === "PICKUP" ? 1 : 0)

    const seenOutBlocks = new Map<string, ParsedOutRow>()
    for (const row of sheetOutRows) {
      const destKey = row.destination.replace(/\s+/g, "").toUpperCase()
      const sig = `${row.dateISO}|${row.batchNumber}|${row.sku}|${row.totalBottles}|${destKey}`
      const prev = seenOutBlocks.get(sig)
      if (prev && Math.abs(row.rowNumber - prev.rowNumber) <= 65) {
        const prevScore = scoreOutRow(prev)
        const curScore = scoreOutRow(row)
        // Flag the less complete row (or the later one if tied & blank status)
        if (curScore > prevScore) {
          prev.isDuplicate = true
          prev.included = false
          prev.duplicateReason = `Duplicate of more complete OUT row #${row.rowNumber} on ${row.dateISO}`
          prev.warnings.push(prev.duplicateReason)
          seenOutBlocks.set(sig, row)
        } else if (curScore < prevScore || row.statusRaw !== "OUT" || prev.vehicleNo === row.vehicleNo) {
          row.isDuplicate = true
          row.included = false
          row.duplicateReason = `Matches OUT row #${prev.rowNumber} on ${row.dateISO}`
          row.warnings.push(row.duplicateReason)
        }
      } else {
        seenOutBlocks.set(sig, row)
      }
    }

    const sheetDupCount =
      sheetInRows.filter((r) => r.isDuplicate).length +
      sheetOutRows.filter((r) => r.isDuplicate).length

    inRows.push(...sheetInRows)
    outRows.push(...sheetOutRows)

    sheetSummaries.push({
      sheetName,
      periodMonth,
      periodYear,
      inRowsCount: sheetInRows.length,
      outRowsCount: sheetOutRows.length,
      duplicatesCount: sheetDupCount,
      looseBottlesCount: sheetLooseCount,
      dragFillPlatesCount: 0, // filled below
      warningsCount: 0,
    })
  }

  // Detect drag-filled sequential vehicle plates across all OUT rows
  detectDragFillVehiclePlates(outRows, warnings)

  // Update per-sheet drag-fill & warning counts
  for (const s of sheetSummaries) {
    s.dragFillPlatesCount = outRows.filter(
      (r) => r.sheetName === s.sheetName && Boolean(r.dragFillPlateSuggested)
    ).length
    s.warningsCount =
      inRows.filter((r) => r.sheetName === s.sheetName && r.warnings.length > 0).length +
      outRows.filter((r) => r.sheetName === s.sheetName && r.warnings.length > 0).length
  }

  // Summarize duplicate warnings concisely per sheet
  for (const s of sheetSummaries) {
    if (s.duplicatesCount > 0) {
      warnings.push({
        sheetName: s.sheetName,
        side: "GENERAL",
        severity: "duplicate",
        message: `${s.duplicatesCount} suspected duplicate row(s) detected in "${s.sheetName}" and unchecked by default.`,
      })
    }
    if (s.looseBottlesCount > 0) {
      warnings.push({
        sheetName: s.sheetName,
        side: "GENERAL",
        severity: "info",
        message: `${s.looseBottlesCount} loose-bottle / mixed carton+bottle row(s) parsed accurately in "${s.sheetName}".`,
      })
    }
  }

  const sheetNames = candidates.map((c) => c.sheetName)

  // Layer 2: Gemini AI Semantic Enhancement (optional)
  const aiMeta = options.skipAI
    ? {
        aiUsed: false,
        aiSummary: `Deterministic auto-clean parsed ${sheetNames.length} sheet(s): ${inRows.length} IN rows and ${outRows.length} OUT rows.`,
      }
    : await enhanceWithGeminiAI({
        fileName: options.fileName,
        sheetNames,
        inRows,
        outRows,
      })

  const groupedDOs = buildGroupedDOsFromOutRows(outRows)

  // Build bottle-level existing balance map
  const existingBottlesMap = new Map<string, number>()
  if (options.existingBottlesBalances) {
    for (const [k, v] of options.existingBottlesBalances.entries()) {
      existingBottlesMap.set(k, v)
    }
  } else if (options.existingBalances) {
    for (const [k, cartons] of options.existingBalances.entries()) {
      const [sku] = k.split("|")
      existingBottlesMap.set(k, cartons * getBottlesPerCarton(sku))
    }
  }

  const firstPeriod = candidates[0]
  const openingTopups = computeOpeningTopups({
    inRows,
    outRows,
    periodMonth: firstPeriod.periodMonth,
    periodYear: firstPeriod.periodYear,
    existingBottlesBalances: existingBottlesMap,
  })

  const skuTotalsIn: Record<WarehouseSkuId, number> = { p425_24: 0, p800_20: 0, p800_12: 0, p425_6: 0 }
  const skuTotalsOut: Record<WarehouseSkuId, number> = { p425_24: 0, p800_20: 0, p800_12: 0, p425_6: 0 }

  let includedInRows = 0
  let totalInCartons = 0
  let totalInBottles = 0
  for (const r of inRows) {
    if (r.included) {
      includedInRows++
      totalInCartons += r.qty
      totalInBottles += r.totalBottles
      skuTotalsIn[r.sku] += r.qty
    }
  }

  let includedOutRows = 0
  let totalOutCartons = 0
  let totalOutBottles = 0
  for (const r of outRows) {
    if (r.included) {
      includedOutRows++
      totalOutCartons += r.qty
      totalOutBottles += r.totalBottles
      skuTotalsOut[r.sku] += r.qty
    }
  }

  const suspectedDuplicatesCount =
    inRows.filter((r) => r.isDuplicate).length + outRows.filter((r) => r.isDuplicate).length
  const looseBottleRowsCount =
    inRows.filter((r) => r.qtyLooseBottles > 0).length +
    outRows.filter((r) => r.qtyLooseBottles > 0).length
  const dragFillPlatesCount = outRows.filter((r) => Boolean(r.dragFillPlateSuggested)).length

  return {
    fileName: options.fileName,
    fileHash,
    sheetName: sheetNames.length === 1 ? sheetNames[0] : `${sheetNames[0]} .. ${sheetNames[sheetNames.length - 1]} (${sheetNames.length} sheets)`,
    sheetNames,
    sheets: sheetSummaries,
    periodMonth: firstPeriod.periodMonth,
    periodYear: firstPeriod.periodYear,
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
      totalInBottles,
      totalOutRows: outRows.length,
      includedOutRows,
      totalOutCartons,
      totalOutBottles,
      groupedDOsCount: groupedDOs.length,
      suspectedDuplicatesCount,
      looseBottleRowsCount,
      dragFillPlatesCount,
      openingTopupsCount: openingTopups.length,
      openingTopupTotalCartons: openingTopups.reduce((s, t) => s + t.shortfall, 0),
      openingTopupTotalBottles: openingTopups.reduce((s, t) => s + t.shortfallBottles, 0),
      skuTotalsIn,
      skuTotalsOut,
    },
  }
}

/**
 * Chronological exact-bottle Opening Stock shortfall calculator.
 * Simulates events in date order (IN before OUT on same day) so earlier months' IN
 * naturally covers later months' OUT, and only genuine pre-period shortfalls trigger Opening Stock!
 */
export function computeOpeningTopups(params: {
  inRows: ParsedInRow[]
  outRows: ParsedOutRow[]
  periodMonth: number
  periodYear: number
  existingBottlesBalances?: Map<string, number>
  existingBalances?: Map<string, number>
}): OpeningTopupPreview[] {
  type Event = {
    dateISO: string
    order: 0 | 1 // IN = 0, OUT = 1
    sku: WarehouseSkuId
    batchNumber: string
    bottles: number
    month: number
    year: number
  }

  const events: Event[] = []
  const totalInMap = new Map<string, number>()
  const totalOutMap = new Map<string, number>()
  const firstShortfallPeriod = new Map<string, { month: number; year: number }>()

  for (const r of params.inRows) {
    if (!r.included || r.totalBottles <= 0) continue
    const key = `${r.sku}|${r.batchNumber}`
    totalInMap.set(key, (totalInMap.get(key) || 0) + r.totalBottles)
    events.push({
      dateISO: r.dateISO,
      order: 0,
      sku: r.sku,
      batchNumber: r.batchNumber,
      bottles: r.totalBottles,
      month: r.periodMonth || params.periodMonth,
      year: r.periodYear || params.periodYear,
    })
  }

  for (const r of params.outRows) {
    if (!r.included || r.totalBottles <= 0) continue
    const key = `${r.sku}|${r.batchNumber}`
    totalOutMap.set(key, (totalOutMap.get(key) || 0) + r.totalBottles)
    events.push({
      dateISO: r.dateISO,
      order: 1,
      sku: r.sku,
      batchNumber: r.batchNumber,
      bottles: r.totalBottles,
      month: r.periodMonth || params.periodMonth,
      year: r.periodYear || params.periodYear,
    })
  }

  events.sort((a, b) => {
    if (a.dateISO !== b.dateISO) return a.dateISO.localeCompare(b.dateISO)
    return a.order - b.order
  })

  const runningMap = new Map<string, number>()
  const minRunningMap = new Map<string, number>()

  for (const ev of events) {
    const key = `${ev.sku}|${ev.batchNumber}`
    if (!runningMap.has(key)) {
      const initBottles =
        params.existingBottlesBalances?.get(key) ??
        (params.existingBalances?.get(key) ?? 0) * getBottlesPerCarton(ev.sku)
      runningMap.set(key, initBottles)
      minRunningMap.set(key, initBottles)
    }
    const next = (runningMap.get(key) || 0) + (ev.order === 0 ? ev.bottles : -ev.bottles)
    runningMap.set(key, next)
    if (next < (minRunningMap.get(key) || 0)) {
      minRunningMap.set(key, next)
      if (!firstShortfallPeriod.has(key)) {
        firstShortfallPeriod.set(key, { month: ev.month, year: ev.year })
      }
    }
  }

  const topups: OpeningTopupPreview[] = []
  for (const [key, minBal] of minRunningMap.entries()) {
    if (minBal < 0) {
      const [sku, batchNumber] = key.split("|") as [WarehouseSkuId, string]
      const pack = getBottlesPerCarton(sku)
      const shortfallBottles = Math.abs(minBal)
      const currentBottles =
        params.existingBottlesBalances?.get(key) ??
        (params.existingBalances?.get(key) ?? 0) * pack
      const plannedInBottles = totalInMap.get(key) || 0
      const plannedOutBottles = totalOutMap.get(key) || 0
      const period = firstShortfallPeriod.get(key) || {
        month: params.periodMonth,
        year: params.periodYear,
      }
      topups.push({
        sku,
        batchNumber,
        currentBalance: Math.floor(currentBottles / pack),
        currentBottles,
        plannedIn: Math.floor(plannedInBottles / pack),
        plannedInBottles,
        plannedOut: Math.floor(plannedOutBottles / pack),
        plannedOutBottles,
        shortfall: Math.ceil(shortfallBottles / pack),
        shortfallBottles,
        month: period.month,
        year: period.year,
      })
    }
  }

  return topups.sort((a, b) => b.shortfallBottles - a.shortfallBottles)
}
