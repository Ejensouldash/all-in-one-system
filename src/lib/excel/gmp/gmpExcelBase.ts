import ExcelJS from "exceljs"
import fs from "fs"
import path from "path"

export interface GmpHeaderMeta {
  title: string
  recNo: string
  issueNo: string
  revNo: string
  effectiveDate: string
  periodText?: string
  extraMeta?: string
}

export interface GmpExportFilter {
  month?: number // 1..12 (undefined = all)
  year?: number
  area?: string
  search?: string
}

export type GmpSheetBuildResult = {
  sheetName: string
  recordCount: number
}

export const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
] as const

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: { argb: "FF000000" } },
  left: { style: "thin", color: { argb: "FF000000" } },
  bottom: { style: "thin", color: { argb: "FF000000" } },
  right: { style: "thin", color: { argb: "FF000000" } },
}

let cachedLogoBase64: string | null | undefined = undefined

function getLogoBase64(): string | null {
  if (cachedLogoBase64 !== undefined) return cachedLogoBase64
  try {
    const logoPath = path.join(process.cwd(), "public", "assets", "BubblesO2_Logo.png")
    if (fs.existsSync(logoPath)) {
      cachedLogoBase64 = fs.readFileSync(logoPath).toString("base64")
    } else {
      cachedLogoBase64 = null
    }
  } catch {
    cachedLogoBase64 = null
  }
  return cachedLogoBase64
}

export function sanitizeSheetName(raw: string, wb: ExcelJS.Workbook): string {
  const cleaned = raw.replace(/[\[\]:*?/\\]/g, "-").trim().slice(0, 31) || "Sheet"
  let candidate = cleaned
  let suffix = 2
  while (wb.worksheets.some((s) => s.name.toLowerCase() === candidate.toLowerCase())) {
    const tag = ` (${suffix++})`
    candidate = `${cleaned.slice(0, 31 - tag.length)}${tag}`
  }
  return candidate
}

export function buildMonthDateRange(month?: number, year?: number): { gte: Date; lte: Date } | undefined {
  if (!month || !year || month < 1 || month > 12) return undefined
  const gte = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0))
  const lte = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999))
  return { gte, lte }
}

export function periodLabel(month?: number, year?: number): string {
  if (month && year && month >= 1 && month <= 12) {
    return `${MONTH_NAMES[month - 1].toUpperCase()} ${year}`
  }
  if (year) return `YEAR ${year}`
  return "ALL RECORDS"
}

export function fmtDate(d: Date | string | null | undefined): string {
  if (!d) return "-"
  const dt = new Date(d)
  if (Number.isNaN(dt.getTime())) return String(d)
  const day = String(dt.getDate()).padStart(2, "0")
  const mon = String(dt.getMonth() + 1).padStart(2, "0")
  const yr = dt.getFullYear()
  return `${day}/${mon}/${yr}`
}

export function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "-"
  const dt = new Date(d)
  if (Number.isNaN(dt.getTime())) return String(d)
  const day = String(dt.getDate()).padStart(2, "0")
  const mon = String(dt.getMonth() + 1).padStart(2, "0")
  const yr = dt.getFullYear()
  const hh = String(dt.getHours()).padStart(2, "0")
  const mm = String(dt.getMinutes()).padStart(2, "0")
  return `${day}/${mon}/${yr} ${hh}:${mm}`
}

export function fmtCheck(v: unknown): string {
  if (v === true || v === "YES" || v === "Yes" || v === "OK" || v === "PASS" || v === "GOOD" || v === "PASSED") return "✓"
  if (v === false || v === "NO" || v === "No" || v === "NOT OK" || v === "FAIL" || v === "NOT_GOOD") return "✗"
  if (v === null || v === undefined || v === "") return "-"
  return String(v)
}

export function matchesSearch(values: unknown[], search?: string): boolean {
  if (!search || !search.trim()) return true
  const q = search.trim().toLowerCase()
  return values.some((v) => String(v ?? "").toLowerCase().includes(q))
}

/**
 * Renders the standardized BubblesO2 ISO document header matching `<MaintenanceHeader />`:
 * - Left block (rows 1..4): BubblesO2 Logo
 * - Center block (rows 1..4): BUBBLESO2 SDN BHD + plant address
 * - Right block (rows 1..4): Rec. No, Issue No, Rev No, Effective date
 * - Row 6: Underlined uppercase report title
 * - Row 7: Period / filter metadata bar
 * Returns the row index where the table header should start (row 9).
 */
export function addOfficialGmpHeader(
  wb: ExcelJS.Workbook,
  ws: ExcelJS.Worksheet,
  meta: GmpHeaderMeta,
  colCount: number
): number {
  const totalCols = Math.max(colCount, 6)
  const logoEnd = Math.max(1, Math.min(2, Math.floor(totalCols * 0.22)))
  const metaSpan = Math.max(2, Math.min(3, Math.ceil(totalCols * 0.28)))
  const metaStart = Math.max(logoEnd + 2, totalCols - metaSpan + 1)

  // Row heights for ISO header box
  for (let r = 1; r <= 4; r++) {
    ws.getRow(r).height = 19
  }

  // Merge Logo Block
  ws.mergeCells(1, 1, 4, logoEnd)
  const logoCell = ws.getCell(1, 1)
  logoCell.alignment = { vertical: "middle", horizontal: "center" }

  const logoB64 = getLogoBase64()
  if (logoB64) {
    const imgId = wb.addImage({ base64: logoB64, extension: "png" })
    ws.addImage(imgId, {
      tl: { col: 0.15, row: 0.25 },
      ext: { width: 110, height: 54 },
    })
  } else {
    logoCell.value = "BubblesO2"
    logoCell.font = { bold: true, size: 12, color: { argb: "FF1D4ED8" } }
  }

  // Merge Company Address Block
  ws.mergeCells(1, logoEnd + 1, 4, metaStart - 1)
  const companyCell = ws.getCell(1, logoEnd + 1)
  companyCell.value =
    "BUBBLESO2 SDN BHD\nKOMPLEKS AL-AMMAR, KG KANCHONG,\n71200, RANTAU, NEGERI SEMBILAN."
  companyCell.font = { bold: true, size: 10, name: "Calibri" }
  companyCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }

  // Right Metadata 4 rows
  const metaLines = [
    `Rec. No : ${meta.recNo}`,
    `Issue No : ${meta.issueNo}`,
    `Rev No : ${meta.revNo}`,
    `Effective date : ${meta.effectiveDate}`,
  ]
  metaLines.forEach((text, i) => {
    const rowNum = i + 1
    ws.mergeCells(rowNum, metaStart, rowNum, totalCols)
    const c = ws.getCell(rowNum, metaStart)
    c.value = text
    c.font = { bold: true, size: 9, name: "Calibri" }
    c.alignment = { vertical: "middle", horizontal: "left", indent: 1 }
  })

  // Apply borders to every cell inside rows 1..4, cols 1..totalCols
  for (let r = 1; r <= 4; r++) {
    for (let c = 1; c <= totalCols; c++) {
      ws.getCell(r, c).border = THIN_BORDER
    }
  }

  // Spacer row 5
  ws.getRow(5).height = 6

  // Title row 6
  ws.mergeCells(6, 1, 6, totalCols)
  const titleCell = ws.getCell(6, 1)
  titleCell.value = meta.title.toUpperCase()
  titleCell.font = { bold: true, underline: true, size: 12, name: "Calibri" }
  titleCell.alignment = { vertical: "middle", horizontal: "center" }
  ws.getRow(6).height = 24

  // Period / Filter bar row 7
  ws.mergeCells(7, 1, 7, totalCols)
  const periodParts = [
    meta.periodText ? `PERIOD: ${meta.periodText}` : null,
    meta.extraMeta || null,
  ].filter(Boolean)
  const periodCell = ws.getCell(7, 1)
  periodCell.value = periodParts.join("   |   ") || "ALL RECORDS"
  periodCell.font = { bold: true, size: 9.5, color: { argb: "FF1E293B" }, name: "Calibri" }
  periodCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 }
  periodCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } }
  for (let c = 1; c <= totalCols; c++) {
    ws.getCell(7, c).border = THIN_BORDER
  }
  ws.getRow(7).height = 20

  // Spacer row 8
  ws.getRow(8).height = 6

  return 9
}

export type GroupedHeaderCell = {
  label: string
  colSpan?: number
  rowSpan?: number
}

/**
 * Adds either a 1-row table header or a 2-row grouped table header.
 * Returns the next row index (where data rows begin).
 */
export function addTableHeaders(
  ws: ExcelJS.Worksheet,
  startRow: number,
  leafHeaders: string[],
  topGroupRow?: GroupedHeaderCell[]
): number {
  const headerFill: ExcelJS.Fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFE2E8F0" },
  }
  const headerFont: Partial<ExcelJS.Font> = {
    bold: true,
    size: 9,
    color: { argb: "FF0F172A" },
    name: "Calibri",
  }

  if (!topGroupRow || topGroupRow.length === 0) {
    const row = ws.getRow(startRow)
    row.height = 28
    leafHeaders.forEach((h, i) => {
      const cell = row.getCell(i + 1)
      cell.value = h.toUpperCase()
      cell.font = headerFont
      cell.fill = headerFill
      cell.border = THIN_BORDER
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    })
    return startRow + 1
  }

  // 2-row grouped header
  const r1 = ws.getRow(startRow)
  const r2 = ws.getRow(startRow + 1)
  r1.height = 22
  r2.height = 30

  let col = 1
  for (const grp of topGroupRow) {
    const span = grp.colSpan || 1
    const rSpan = grp.rowSpan || 1
    if (rSpan > 1 && span === 1) {
      ws.mergeCells(startRow, col, startRow + rSpan - 1, col)
    } else if (span > 1) {
      ws.mergeCells(startRow, col, startRow, col + span - 1)
    }
    const cell = ws.getCell(startRow, col)
    cell.value = grp.label.toUpperCase()
    cell.font = headerFont
    cell.fill = headerFill
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    col += span
  }

  leafHeaders.forEach((h, i) => {
    const cIdx = i + 1
    const cell = ws.getCell(startRow + 1, cIdx)
    // Skip if already merged vertically from top row
    if (!cell.isMerged || cell.master === cell) {
      cell.value = h.toUpperCase()
      cell.font = headerFont
      cell.fill = headerFill
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    }
  })

  // Apply borders & fill across both rows
  for (let r = startRow; r <= startRow + 1; r++) {
    for (let c = 1; c <= leafHeaders.length; c++) {
      const cell = ws.getCell(r, c)
      cell.border = THIN_BORDER
      if (!cell.fill || cell.fill.type !== "pattern") {
        cell.fill = headerFill
      }
      if (!cell.font) cell.font = headerFont
    }
  }

  return startRow + 2
}

export function addTableRows(
  ws: ExcelJS.Worksheet,
  startRow: number,
  colCount: number,
  rows: (string | number | null | undefined)[][],
  alignments?: ("left" | "center" | "right")[],
  emptyMessage = "No records found for this period."
): number {
  if (rows.length === 0) {
    ws.mergeCells(startRow, 1, startRow, colCount)
    const emptyCell = ws.getCell(startRow, 1)
    emptyCell.value = emptyMessage
    emptyCell.font = { italic: true, size: 9.5, color: { argb: "FF64748B" }, name: "Calibri" }
    emptyCell.alignment = { vertical: "middle", horizontal: "center" }
    ws.getRow(startRow).height = 24
    for (let c = 1; c <= colCount; c++) {
      ws.getCell(startRow, c).border = THIN_BORDER
    }
    return startRow + 1
  }

  let currentRow = startRow
  rows.forEach((rowVals, idx) => {
    const row = ws.getRow(currentRow)
    const isEven = idx % 2 === 1
    for (let c = 0; c < colCount; c++) {
      const cell = row.getCell(c + 1)
      const val = rowVals[c]
      cell.value = val === null || val === undefined || val === "" ? "-" : val
      cell.font = { size: 9, name: "Calibri", color: { argb: "FF0F172A" } }
      cell.border = THIN_BORDER
      cell.alignment = {
        vertical: "middle",
        horizontal: alignments?.[c] || "center",
        wrapText: true,
      }
      if (isEven) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } }
      }
    }
    row.height = 20
    currentRow++
  })

  return currentRow
}

export function finalizeGmpSheet(
  ws: ExcelJS.Worksheet,
  colWidths: number[],
  headerEndRow: number,
  landscape = true
) {
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w
  })
  ws.views = [{ state: "frozen", ySplit: headerEndRow }]
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: landscape ? "landscape" : "portrait",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    margins: {
      left: 0.3,
      right: 0.3,
      top: 0.4,
      bottom: 0.4,
      header: 0.2,
      footer: 0.2,
    },
  }
}
