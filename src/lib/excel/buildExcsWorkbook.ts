import ExcelJS from "exceljs"
import { EXCS_DOC_META } from "@/app/forms/maintenance/excs/constants"

export interface ExcsExportRow {
  srNo: number | null
  instrumentEquipment: string
  thirdParty: string
  frequency: string
  tolerance: string | null
  calibrationDueSign: string | null
  calibrationDueDate: Date | string | null
  preparedBy: string
  verifiedBy: string | null
}

const BLACK = "FF000000"
const HEADER_GRAY = "FFD9D9D9"

const thinBlack: ExcelJS.Border = { style: "thin", color: { argb: BLACK } }
const allThinBlack: Partial<ExcelJS.Borders> = {
  top: thinBlack,
  left: thinBlack,
  bottom: thinBlack,
  right: thinBlack,
}

function applyRangeBorder(
  ws: ExcelJS.Worksheet,
  startRow: number,
  endRow: number,
  startCol: number,
  endCol: number,
  border: Partial<ExcelJS.Borders> = allThinBlack
) {
  for (let r = startRow; r <= endRow; r++) {
    for (let c = startCol; c <= endCol; c++) {
      ws.getCell(r, c).border = border
    }
  }
}

function formatDateGB(d: Date | string | null | undefined): string {
  if (!d) return ""
  const dt = new Date(d)
  if (Number.isNaN(dt.getTime())) return ""
  const dd = String(dt.getUTCDate()).padStart(2, "0")
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0")
  const yyyy = dt.getUTCFullYear()
  return `${dd}/${mm}/${yyyy}`
}

export async function buildExcsWorkbook(
  rows: ExcsExportRow[],
  options?: {
    logoBuffer?: Buffer | null
    exportedBy?: string
  }
): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook()
  wb.creator = "Bubbles O2 All-in-One System"
  wb.lastModifiedBy = options?.exportedBy || "Bubbles O2 Production"
  wb.created = new Date()

  const ws = wb.addWorksheet("EXTERNAL CALIBRATION SCHEDULE", {
    views: [{ showGridLines: true }],
    pageSetup: {
      paperSize: 9, // A4
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: {
        left: 0.35,
        right: 0.35,
        top: 0.4,
        bottom: 0.4,
        header: 0.2,
        footer: 0.2,
      },
    },
  })

  // Exact 7 columns matching SGMP/10/ExCS
  // A: Sr No, B: Instrument/Equipment, C: Third party, D: Frequency, E: Tolerance, F: Sign, G: Date
  const colWidths = [12, 32, 24, 20, 22, 16, 16]
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w
  })

  // =========================================================================
  // EXACT OFFICIAL HEADER BLOCK (Rows 1-5)
  // =========================================================================
  ws.getRow(1).height = 18
  ws.getRow(2).height = 16
  ws.getRow(3).height = 16
  ws.getRow(4).height = 16
  ws.getRow(5).height = 16

  // Logo Box: A1:B5
  ws.mergeCells("A1:B5")
  applyRangeBorder(ws, 1, 5, 1, 2)
  ws.getCell("A1").alignment = { vertical: "middle", horizontal: "center" }

  if (options?.logoBuffer && options.logoBuffer.length > 0) {
    const logoId = wb.addImage({
      base64: `data:image/png;base64,${options.logoBuffer.toString("base64")}`,
      extension: "png",
    })
    ws.addImage(logoId, {
      tl: { col: 0.25, row: 1.35 },
      ext: { width: 175, height: 46 },
    })
  } else {
    ws.getCell("A1").value = "Bubbles O2"
    ws.getCell("A1").font = { name: "Calibri", size: 14, bold: true, color: { argb: "FF0284C7" } }
  }

  // Company Title: C1:G1
  ws.mergeCells("C1:G1")
  const companyCell = ws.getCell("C1")
  companyCell.value = EXCS_DOC_META.companyName
  companyCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: BLACK } }
  companyCell.alignment = { vertical: "middle", horizontal: "left" }
  applyRangeBorder(ws, 1, 1, 3, 7)

  // Company Address: C2:D5
  ws.mergeCells("C2:D5")
  const addrCell = ws.getCell("C2")
  addrCell.value = EXCS_DOC_META.addressLines.join("\n")
  addrCell.font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
  addrCell.alignment = { vertical: "top", horizontal: "left", wrapText: true }
  applyRangeBorder(ws, 2, 5, 3, 4)

  // Metadata Block: E2:G5 (E = label, F:G = value)
  const metaRows: [number, string, string][] = [
    [2, "Rec. No", `: ${EXCS_DOC_META.recNo}`],
    [3, "Issue No", `: ${EXCS_DOC_META.issueNo}`],
    [4, "Rev No", `: ${EXCS_DOC_META.revNo}`],
    [5, "Effective date", `: ${EXCS_DOC_META.effectiveDate}`],
  ]

  for (const [r, label, val] of metaRows) {
    ws.mergeCells(`F${r}:G${r}`)
    const lCell = ws.getCell(`E${r}`)
    lCell.value = label
    lCell.font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
    lCell.alignment = { vertical: "middle", horizontal: "left" }
    lCell.border = allThinBlack

    const vCell = ws.getCell(`F${r}`)
    vCell.value = val
    vCell.font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
    vCell.alignment = { vertical: "middle", horizontal: "left" }
    applyRangeBorder(ws, r, r, 6, 7)
  }

  // Row 6: Spacer
  ws.getRow(6).height = 10

  // Row 7: Document Title (underlined, left-aligned like official PDF)
  ws.mergeCells("A7:G7")
  const titleCell = ws.getCell("A7")
  titleCell.value = EXCS_DOC_META.title
  titleCell.font = { name: "Calibri", size: 11, bold: true, underline: true, color: { argb: BLACK } }
  titleCell.alignment = { vertical: "middle", horizontal: "left" }
  ws.getRow(7).height = 20

  // Row 8: Small Spacer
  ws.getRow(8).height = 6

  // =========================================================================
  // EXACT 2-ROW GROUPED TABLE HEADER (Rows 9-10)
  // =========================================================================
  ws.getRow(9).height = 20
  ws.getRow(10).height = 20

  const mergedHeaders: Array<{ range: string; cell: string; label: string }> = [
    { range: "A9:A10", cell: "A9", label: "Sr No" },
    { range: "B9:B10", cell: "B9", label: "Instrument/Equipment" },
    { range: "C9:C10", cell: "C9", label: "Third party" },
    { range: "D9:D10", cell: "D9", label: "Frequency" },
    { range: "E9:E10", cell: "E9", label: "Tolerance" },
    { range: "F9:G9", cell: "F9", label: "Calibration Due" },
  ]

  for (const h of mergedHeaders) {
    ws.mergeCells(h.range)
    const c = ws.getCell(h.cell)
    c.value = h.label
    c.font = { name: "Calibri", size: 10, bold: true, color: { argb: BLACK } }
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_GRAY } }
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
  }

  const signHeader = ws.getCell("F10")
  signHeader.value = "Sign"
  signHeader.font = { name: "Calibri", size: 10, bold: true, color: { argb: BLACK } }
  signHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_GRAY } }
  signHeader.alignment = { vertical: "middle", horizontal: "center" }

  const dateHeader = ws.getCell("G10")
  dateHeader.value = "Date"
  dateHeader.font = { name: "Calibri", size: 10, bold: true, color: { argb: BLACK } }
  dateHeader.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_GRAY } }
  dateHeader.alignment = { vertical: "middle", horizontal: "center" }

  applyRangeBorder(ws, 9, 10, 1, 7)

  // Ensure gray fill covers all cells in header range
  for (let r = 9; r <= 10; r++) {
    for (let c = 1; c <= 7; c++) {
      ws.getCell(r, c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_GRAY } }
    }
  }

  // =========================================================================
  // DATA ROWS (Row 11+)
  // =========================================================================
  const minTemplateRows = Math.max(rows.length, 14)
  let currentRow = 11

  for (let i = 0; i < minTemplateRows; i++) {
    const rec = rows[i]
    const row = ws.getRow(currentRow)
    row.height = 22

    const values = rec
      ? [
          rec.srNo ?? i + 1,
          rec.instrumentEquipment || "",
          rec.thirdParty || "",
          rec.frequency || "",
          rec.tolerance || "",
          rec.calibrationDueSign || "",
          formatDateGB(rec.calibrationDueDate),
        ]
      : ["", "", "", "", "", "", ""]

    values.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1)
      cell.value = val
      cell.font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
      cell.alignment = {
        vertical: "middle",
        horizontal: cIdx === 0 || cIdx === 3 || cIdx === 4 || cIdx === 5 || cIdx === 6 ? "center" : "left",
        wrapText: true,
      }
      cell.border = allThinBlack
    })

    currentRow++
  }

  // =========================================================================
  // SIGNATURE FOOTER (Prepared by / Approved by)
  // =========================================================================
  const uniquePrepared = Array.from(new Set(rows.map((r) => r.preparedBy).filter(Boolean)))
  const uniqueApproved = Array.from(new Set(rows.map((r) => r.verifiedBy).filter((v): v is string => Boolean(v))))

  const preparedDisplay = uniquePrepared.length > 0 ? uniquePrepared.join(", ") : ""
  const approvedDisplay = uniqueApproved.length > 0 ? uniqueApproved.join(", ") : ""

  const footerStart = currentRow + 2
  ws.getRow(footerStart).height = 18
  ws.getCell(footerStart, 1).value = "Prepared by:"
  ws.getCell(footerStart, 1).font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
  ws.getCell(footerStart, 5).value = "Approved by:"
  ws.getCell(footerStart, 5).font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }

  // Signature line row
  const sigLineRow = footerStart + 2
  ws.getRow(sigLineRow).height = 22
  ws.mergeCells(sigLineRow, 1, sigLineRow, 2)
  ws.mergeCells(sigLineRow, 5, sigLineRow, 7)
  for (let c = 1; c <= 2; c++) {
    ws.getCell(sigLineRow, c).border = { bottom: thinBlack }
  }
  for (let c = 5; c <= 7; c++) {
    ws.getCell(sigLineRow, c).border = { bottom: thinBlack }
  }

  // Name in brackets row
  const nameRow = sigLineRow + 1
  ws.getRow(nameRow).height = 18
  ws.mergeCells(nameRow, 1, nameRow, 2)
  const prepNameCell = ws.getCell(nameRow, 1)
  prepNameCell.value = preparedDisplay ? `( ${preparedDisplay.toUpperCase()} )` : "(                                          )"
  prepNameCell.font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
  prepNameCell.alignment = { vertical: "middle", horizontal: "center" }

  ws.mergeCells(nameRow, 5, nameRow, 7)
  const apprNameCell = ws.getCell(nameRow, 5)
  apprNameCell.value = approvedDisplay ? `( ${approvedDisplay.toUpperCase()} )` : "(                                          )"
  apprNameCell.font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
  apprNameCell.alignment = { vertical: "middle", horizontal: "center" }

  return wb
}
