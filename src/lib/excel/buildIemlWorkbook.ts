import ExcelJS from "exceljs"
import { IEML_DOC_META, IEML_TABLE_HEADERS } from "@/app/forms/maintenance/ieml/constants"

export interface IemlExportRow {
  srNo: number | null
  instrumentEquipmentName: string
  model: string | null
  location: string | null
  qualificationStatus: string | null
  operationCalibrationSop: string | null
  historyCard: string | null
  updateExternalCalibrationSchedule: string | null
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

export async function buildIemlWorkbook(
  rows: IemlExportRow[],
  options?: {
    logoBuffer?: Buffer | null
    exportedBy?: string
  }
): Promise<ExcelJS.Workbook> {
  const wb = new ExcelJS.Workbook()
  wb.creator = "Bubbles O2 All-in-One System"
  wb.lastModifiedBy = options?.exportedBy || "Bubbles O2 Production"
  wb.created = new Date()

  const ws = wb.addWorksheet("INSTRUMENT MASTER LIST", {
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

  // Exact 8 columns matching SGMP/10/IEML
  const colWidths = [9, 30, 18, 18, 20, 28, 18, 30]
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

  // Company Title: C1:H1
  ws.mergeCells("C1:H1")
  const companyCell = ws.getCell("C1")
  companyCell.value = IEML_DOC_META.companyName
  companyCell.font = { name: "Calibri", size: 11, bold: true, color: { argb: BLACK } }
  companyCell.alignment = { vertical: "middle", horizontal: "left", indent: 0 }
  applyRangeBorder(ws, 1, 1, 3, 8)

  // Company Address: C2:E5
  ws.mergeCells("C2:E5")
  const addrCell = ws.getCell("C2")
  addrCell.value = IEML_DOC_META.addressLines.join("\n")
  addrCell.font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
  addrCell.alignment = { vertical: "top", horizontal: "left", wrapText: true }
  applyRangeBorder(ws, 2, 5, 3, 5)

  // Metadata Block: F2:H5 (F = label, G:H = value)
  const metaRows: [number, string, string][] = [
    [2, "Rec. No", `: ${IEML_DOC_META.recNo}`],
    [3, "Issue No", `: ${IEML_DOC_META.issueNo}`],
    [4, "Rev No", `: ${IEML_DOC_META.revNo}`],
    [5, "Effective date", `: ${IEML_DOC_META.effectiveDate}`],
  ]

  for (const [r, label, val] of metaRows) {
    ws.mergeCells(`G${r}:H${r}`)
    const lCell = ws.getCell(`F${r}`)
    lCell.value = label
    lCell.font = { name: "Calibri", size: 9.5, bold: false, color: { argb: BLACK } }
    lCell.alignment = { vertical: "middle", horizontal: "left" }
    lCell.border = allThinBlack

    const vCell = ws.getCell(`G${r}`)
    vCell.value = val
    vCell.font = { name: "Calibri", size: 9.5, bold: false, color: { argb: BLACK } }
    vCell.alignment = { vertical: "middle", horizontal: "left" }
    applyRangeBorder(ws, r, r, 7, 8)
  }

  // Row 6: Spacer
  ws.getRow(6).height = 10

  // Row 7: Document Title (underlined, left-aligned like official PDF)
  ws.mergeCells("A7:H7")
  const titleCell = ws.getCell("A7")
  titleCell.value = IEML_DOC_META.title
  titleCell.font = { name: "Calibri", size: 11, bold: true, underline: true, color: { argb: BLACK } }
  titleCell.alignment = { vertical: "middle", horizontal: "left" }
  ws.getRow(7).height = 20

  // Row 8: Small Spacer
  ws.getRow(8).height = 6

  // =========================================================================
  // EXACT TABLE HEADER (Row 9)
  // =========================================================================
  const headerRow = ws.getRow(9)
  headerRow.height = 28

  IEML_TABLE_HEADERS.forEach((headerText, idx) => {
    const cell = headerRow.getCell(idx + 1)
    cell.value = headerText
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: BLACK } }
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_GRAY } }
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    cell.border = allThinBlack
  })

  // =========================================================================
  // DATA ROWS (Row 10+)
  // =========================================================================
  const minTemplateRows = Math.max(rows.length, 15)
  let currentRow = 10

  for (let i = 0; i < minTemplateRows; i++) {
    const rec = rows[i]
    const row = ws.getRow(currentRow)
    row.height = 22

    const values = rec
      ? [
          rec.srNo ?? i + 1,
          rec.instrumentEquipmentName || "",
          rec.model || "",
          rec.location || "",
          rec.qualificationStatus || "",
          rec.operationCalibrationSop || "",
          rec.historyCard || "",
          rec.updateExternalCalibrationSchedule || "",
        ]
      : ["", "", "", "", "", "", "", ""]

    values.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1)
      cell.value = val
      cell.font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
      cell.alignment = {
        vertical: "middle",
        horizontal: cIdx === 0 || cIdx === 4 || cIdx === 6 || cIdx === 7 ? "center" : "left",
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
  ws.getCell(footerStart, 6).value = "Approved by:"
  ws.getCell(footerStart, 6).font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }

  // Signature line row
  const sigLineRow = footerStart + 2
  ws.getRow(sigLineRow).height = 22
  ws.mergeCells(sigLineRow, 1, sigLineRow, 2)
  ws.mergeCells(sigLineRow, 6, sigLineRow, 7)
  for (let c = 1; c <= 2; c++) {
    ws.getCell(sigLineRow, c).border = { bottom: thinBlack }
  }
  for (let c = 6; c <= 7; c++) {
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

  ws.mergeCells(nameRow, 6, nameRow, 7)
  const apprNameCell = ws.getCell(nameRow, 6)
  apprNameCell.value = approvedDisplay ? `( ${approvedDisplay.toUpperCase()} )` : "(                                          )"
  apprNameCell.font = { name: "Calibri", size: 9.5, color: { argb: BLACK } }
  apprNameCell.alignment = { vertical: "middle", horizontal: "center" }

  return wb
}
