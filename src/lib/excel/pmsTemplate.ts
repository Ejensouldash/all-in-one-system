import ExcelJS from "exceljs"
import path from "path"
import { readFile } from "fs/promises"

// SGMP/03/PMS — Preventive Maintenance Schedule, filled into the controlled template itself so
// the logo, header block, fonts, borders and column widths are exactly the audited document's.
// The file is traced into the serverless bundle via next.config.ts outputFileTracingIncludes.
export const PMS_TEMPLATE_PATH = path.join(process.cwd(), "src/lib/reminders/templates/SGMP-03-PMS-template.xlsx")

const HEADER_LAST_ROW = 10 // rows 1–10: logo, company/Rec. No block, title, column headings
const FIRST_DATA_ROW = 11
const COLS = [2, 3, 4, 5, 6, 7] // B..G: DATE, EQUIPMENT, SRS, FREQUENCY, PIC, STATUS
const DATA_ROW_HEIGHT = 23.1
const STATUS_CHARS_PER_LINE = 34 // column G is 31 wide

export interface PMSRow {
  /** YYYY-MM-DD, the day the work was done */
  date: string
  equipment: string
  srs: string | null
  frequency: string
  pic: string
  status: string
}

type CellStyle = Partial<ExcelJS.Style>
const cloneStyle = (style: CellStyle): CellStyle => JSON.parse(JSON.stringify(style || {}))

/**
 * Loads the template, empties its sample rows and writes `rows` in its layout: consecutive rows
 * sharing a date get one merged DATE cell, and a grey separator row sits between months.
 */
export async function buildPMSWorkbook(rows: PMSRow[], sheetName: string) {
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load((await readFile(PMS_TEMPLATE_PATH)) as unknown as ArrayBuffer)
  const ws = workbook.worksheets[0]
  ws.name = sheetName.slice(0, 31)

  // Styles of a normal data row and of the grey month separator, taken from the sample data.
  const dataStyle = COLS.map(c => cloneStyle(ws.getRow(24).getCell(c).style))
  const sepStyle = COLS.map(c => cloneStyle(ws.getRow(23).getCell(c).style))

  // Remove the sample data: merges, the second-page logo copy, then every value/style below the header.
  const merges = (ws as any)._merges as Record<string, { model: { top: number }; range: string }>
  for (const m of Object.values(merges)) {
    if (m.model.top > HEADER_LAST_ROW) ws.unMergeCells(m.range)
  }
  ;(ws as any)._media = ((ws as any)._media || []).filter((img: any) => (img.range?.tl?.nativeRow ?? 0) < HEADER_LAST_ROW)
  const lastTemplateRow = ws.rowCount
  for (let r = FIRST_DATA_ROW; r <= lastTemplateRow; r++) {
    const row = ws.getRow(r)
    for (let c = 1; c <= 8; c++) {
      const cell = row.getCell(c)
      cell.value = null
      cell.style = {}
    }
    row.height = undefined as unknown as number
  }

  let r = FIRST_DATA_ROW
  let prevMonth = ""
  let mergeStart = -1
  let mergeDate = ""
  const closeMerge = (endRow: number) => {
    if (mergeStart > 0 && endRow > mergeStart) ws.mergeCells(mergeStart, 2, endRow, 2)
    mergeStart = -1
    mergeDate = ""
  }

  for (const item of rows) {
    const month = item.date.slice(0, 7)
    if (prevMonth && month !== prevMonth) {
      closeMerge(r - 1)
      const sep = ws.getRow(r)
      COLS.forEach((c, i) => (sep.getCell(c).style = cloneStyle(sepStyle[i])))
      sep.height = DATA_ROW_HEIGHT
      r++
    }
    prevMonth = month

    if (item.date !== mergeDate) {
      closeMerge(r - 1)
      mergeStart = r
      mergeDate = item.date
    }

    const row = ws.getRow(r)
    COLS.forEach((c, i) => (row.getCell(c).style = cloneStyle(dataStyle[i])))
    row.getCell(2).value = new Date(`${item.date}T00:00:00.000Z`)
    row.getCell(3).value = item.equipment
    row.getCell(4).value = item.srs || ""
    row.getCell(5).value = item.frequency
    row.getCell(6).value = item.pic
    row.getCell(7).value = item.status
    for (const c of [3, 6, 7]) {
      row.getCell(c).alignment = { ...(row.getCell(c).alignment || {}), vertical: "middle", wrapText: true }
    }
    const lines = Math.max(1, Math.ceil(item.status.length / STATUS_CHARS_PER_LINE), Math.ceil(item.equipment.length / 42))
    row.height = Math.max(DATA_ROW_HEIGHT, lines * 15)
    r++
  }
  closeMerge(r - 1)

  const lastRow = Math.max(r - 1, FIRST_DATA_ROW)
  ws.pageSetup.printArea = `A1:H${lastRow}`
  ws.pageSetup.printTitlesRow = `1:${HEADER_LAST_ROW}`
  ws.views = [{ state: "normal", zoomScale: 75, activeCell: "B11" }]
  return workbook
}
