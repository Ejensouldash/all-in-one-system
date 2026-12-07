import ExcelJS from "exceljs"
import {
  CATEGORY_GROUP_LABELS,
  type TransferInCategoryGroup,
  type TransferInDetailedRow,
  type TransferInLogReport,
  type TransferInSourceType,
} from "@/lib/analytics/transferInLog"

/**
 * BubblesO2 Transfer In Log Multi-Sheet Workbook Builder.
 *
 * Follows the corporate Emerald/Slate design language of UsageWorkbook and
 * BottleBoxTraceWorkbook with KPI summary cards, semantic shift/source badges,
 * Excel AutoFilters, freeze panes, auto-fitted columns, and landscape A4 print setup.
 */

const INK = "FF0F172A" // Slate 900
const MUTED = "FF64748B" // Slate 500
const BORDER = "FFCBD5E1" // Slate 300
const HEADER_BG = "FF064E3B" // Emerald 900
const HEADER_FG = "FFFFFFFF" // White
const SUBHEADER_BG = "FF0F766E" // Teal 700
const ZEBRA = "FFF8FAFC" // Slate 50
const CARD_BG = "FFF0FDF4" // Emerald 50
const CARD_LABEL_FG = "FF047857" // Emerald 700
const TOTAL_BG = "FFE2E8F0" // Slate 200
const DO_FG = "FF047857" // Emerald 700

const AM_BG = "FFEFF6FF" // Blue 50
const AM_FG = "FF1D4ED8" // Blue 700
const PM_BG = "FFEEF2FF" // Indigo 50
const PM_FG = "FF4338CA" // Indigo 700

const SRC_MANUAL_FG = "FF334155" // Slate 700
const SRC_DRM_FG = "FF0F766E" // Teal 700
const SRC_WD_FG = "FFB45309" // Amber 700

const NUM = "#,##0"
const PCT = "0.0%"

const thinBorder = { style: "thin" as const, color: { argb: BORDER } }
const doubleBottomBorder = { style: "double" as const, color: { argb: INK } }
const allBorders = { top: thinBorder, left: thinBorder, bottom: thinBorder, right: thinBorder }
const totalBorders = { top: thinBorder, left: thinBorder, bottom: doubleBottomBorder, right: thinBorder }

const CATEGORY_TAB_COLORS: Record<TransferInCategoryGroup, string> = {
  BOTTLE: "FF1D4ED8", // Blue 700
  BOX: "FFD97706", // Amber 600
  CAP: "FF059669", // Emerald 600
  LABEL: "FF7C3AED", // Violet 600
  OTHERS: "FF475569", // Slate 600
}

const CATEGORY_HEADER_BG: Record<TransferInCategoryGroup, string> = {
  BOTTLE: "FF1E3A8A", // Blue 900
  BOX: "FF92400E", // Amber 800
  CAP: "FF065F46", // Emerald 800
  LABEL: "FF5B21B6", // Violet 800
  OTHERS: "FF334155", // Slate 700
}

function colIndexToLetter(colNum: number): string {
  let letter = ""
  let n = colNum
  while (n > 0) {
    const rem = (n - 1) % 26
    letter = String.fromCharCode(65 + rem) + letter
    n = Math.floor((n - 1) / 26)
  }
  return letter
}

function colLetterToIndex(letter: string): number {
  let idx = 0
  for (let i = 0; i < letter.length; i++) {
    idx = idx * 26 + (letter.charCodeAt(i) - 64)
  }
  return idx
}

function styleHeaderCell(cell: ExcelJS.Cell, bgColor = HEADER_BG) {
  cell.font = { bold: true, size: 10, color: { argb: HEADER_FG } }
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bgColor } }
  cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
  cell.border = allBorders
}

function styleShiftCell(cell: ExcelJS.Cell, shift: string) {
  const isPm = shift.toUpperCase() === "PM"
  cell.alignment = { horizontal: "center", vertical: "middle" }
  cell.font = { bold: true, size: 9, color: { argb: isPm ? PM_FG : AM_FG } }
  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: isPm ? PM_BG : AM_BG } }
}

function styleSourceCell(cell: ExcelJS.Cell, sourceType: TransferInSourceType) {
  cell.alignment = { horizontal: "center", vertical: "middle" }
  if (sourceType === "DRM") {
    cell.font = { bold: true, size: 9, color: { argb: SRC_DRM_FG } }
  } else if (sourceType === "WITHDRAWAL") {
    cell.font = { bold: true, size: 9, color: { argb: SRC_WD_FG } }
  } else {
    cell.font = { size: 9, color: { argb: SRC_MANUAL_FG } }
  }
}

function autoFitColumns(
  ws: ExcelJS.Worksheet,
  skipTopRows = 4,
  minWidth = 10,
  maxWidth = 38,
  overrides?: Record<number, number>
) {
  ws.columns.forEach((column, idx) => {
    const colNum = idx + 1
    if (overrides && overrides[colNum] !== undefined) {
      column.width = overrides[colNum]
      return
    }
    let maxLen = minWidth
    column.eachCell?.({ includeEmpty: false }, cell => {
      if (Number(cell.row) <= skipTopRows) return
      const val = cell.value
      let text = ""
      if (typeof val === "number") {
        text = val.toLocaleString("en-US")
      } else if (val !== null && val !== undefined) {
        text = String(val)
      }
      // Take the longest line if multi-line text
      const longestLine = text.split("\n").reduce((m, s) => Math.max(m, s.length), 0)
      if (longestLine > maxLen) maxLen = longestLine
    })
    column.width = Math.min(Math.max(maxLen + 3, minWidth), maxWidth)
  })
}

function writeSheetHeader(
  ws: ExcelJS.Worksheet,
  lastColLetter: string,
  title: string,
  subtitle: string
) {
  ws.mergeCells(`A1:${lastColLetter}1`)
  const titleCell = ws.getCell("A1")
  titleCell.value = title
  titleCell.font = { bold: true, size: 13, color: { argb: INK } }
  titleCell.alignment = { vertical: "middle", horizontal: "left" }
  ws.getRow(1).height = 25

  ws.mergeCells(`A2:${lastColLetter}2`)
  const subCell = ws.getCell("A2")
  subCell.value = subtitle
  subCell.font = { size: 9, color: { argb: MUTED } }
  subCell.alignment = { vertical: "middle", horizontal: "left" }
  ws.getRow(2).height = 17

  ws.getRow(3).height = 8
}

interface KpiCardSpec {
  startCol: string
  endCol: string
  label: string
  value: number
  sub?: string
  numFmt?: string
}

function renderKpiCards(ws: ExcelJS.Worksheet, cards: KpiCardSpec[], startRow = 4): number {
  const hasSub = cards.some(c => Boolean(c.sub))
  const labelRow = startRow
  const valueRow = startRow + 1
  const subRow = hasSub ? startRow + 2 : valueRow

  ws.getRow(labelRow).height = 15
  ws.getRow(valueRow).height = 26
  if (hasSub) ws.getRow(subRow).height = 15

  for (const card of cards) {
    ws.mergeCells(`${card.startCol}${labelRow}:${card.endCol}${labelRow}`)
    const lCell = ws.getCell(`${card.startCol}${labelRow}`)
    lCell.value = card.label
    lCell.font = { bold: true, size: 8, color: { argb: CARD_LABEL_FG } }
    lCell.alignment = { horizontal: "center", vertical: "middle" }

    ws.mergeCells(`${card.startCol}${valueRow}:${card.endCol}${valueRow}`)
    const vCell = ws.getCell(`${card.startCol}${valueRow}`)
    vCell.value = card.value
    vCell.numFmt = card.numFmt || NUM
    vCell.font = { bold: true, size: 14, color: { argb: INK } }
    vCell.alignment = { horizontal: "center", vertical: "middle" }

    if (hasSub) {
      ws.mergeCells(`${card.startCol}${subRow}:${card.endCol}${subRow}`)
      const sCell = ws.getCell(`${card.startCol}${subRow}`)
      sCell.value = card.sub || ""
      sCell.font = { size: 8, color: { argb: MUTED } }
      sCell.alignment = { horizontal: "center", vertical: "middle" }
    }

    const sIdx = colLetterToIndex(card.startCol)
    const eIdx = colLetterToIndex(card.endCol)
    for (let r = labelRow; r <= subRow; r++) {
      for (let c = sIdx; c <= eIdx; c++) {
        const cell = ws.getRow(r).getCell(c)
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: CARD_BG } }
        cell.border = allBorders
      }
    }
  }

  const spacerRow = subRow + 1
  ws.getRow(spacerRow).height = 10
  return spacerRow + 1
}

function buildFilterSummaryText(report: TransferInLogReport): string {
  const parts: string[] = []
  parts.push(
    report.filters.category === "ALL"
      ? "Category: All"
      : `Category: ${CATEGORY_GROUP_LABELS[report.filters.category]}`
  )
  parts.push(
    report.filters.source === "ALL"
      ? "Source: All"
      : `Source: ${
          report.filters.source === "MANUAL"
            ? "Manual Entry"
            : report.filters.source === "DRM"
            ? "Warehouse DRM"
            : "Ambil Bahan"
        }`
  )
  parts.push(`Shift: ${report.filters.shift}`)
  if (report.filters.search) {
    parts.push(`Search: "${report.filters.search}"`)
  }
  return parts.join("  |  ")
}

function writeEmptyNoticeRow(ws: ExcelJS.Worksheet, rowNum: number, colCount: number, message: string) {
  const lastLetter = colIndexToLetter(colCount)
  ws.mergeCells(`A${rowNum}:${lastLetter}${rowNum}`)
  const cell = ws.getCell(`A${rowNum}`)
  cell.value = message
  cell.font = { italic: true, size: 10, color: { argb: MUTED } }
  cell.alignment = { horizontal: "center", vertical: "middle" }
  ws.getRow(rowNum).height = 24
  for (let c = 1; c <= colCount; c++) {
    ws.getRow(rowNum).getCell(c).border = allBorders
  }
}

// =================================================================================================
// SHEET 1: Summary Dashboard
// =================================================================================================
function buildSummaryDashboardSheet(
  wb: ExcelJS.Workbook,
  report: TransferInLogReport,
  subtitle: string
) {
  const ws = wb.addWorksheet("Summary Dashboard", {
    properties: { tabColor: { argb: HEADER_BG } },
    views: [{ state: "frozen", ySplit: 3 }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  })

  writeSheetHeader(ws, "J", "BUBBLESO2 TRANSFER IN LOG — EXECUTIVE SUMMARY DASHBOARD", subtitle)

  let currRow = renderKpiCards(ws, [
    {
      startCol: "A",
      endCol: "B",
      label: "TOTAL DELIVERY ORDERS",
      value: report.kpis.totalDOs,
      sub: `${report.kpis.uniqueReceivers} Receivers`,
    },
    {
      startCol: "C",
      endCol: "D",
      label: "TOTAL LINE ITEMS",
      value: report.kpis.totalLineItems,
      sub: `${report.kpis.uniqueBatches} Unique Batches`,
    },
    {
      startCol: "E",
      endCol: "F",
      label: "BOTTLES RECEIVED (PCS)",
      value: report.kpis.totalBottlePcs,
      sub: `800ml: ${report.kpis.totalBottle800Pcs.toLocaleString()} | 425ml: ${report.kpis.totalBottle425Pcs.toLocaleString()}`,
    },
    {
      startCol: "G",
      endCol: "G",
      label: "BOXES (PCS)",
      value: report.kpis.totalBoxPcs,
      sub: "Packaging Boxes",
    },
    {
      startCol: "H",
      endCol: "I",
      label: "CAPS RECEIVED (PCS)",
      value: report.kpis.totalCapPcs,
      sub: `${report.kpis.totalCapBoxes.toLocaleString()} Boxes`,
    },
    {
      startCol: "J",
      endCol: "J",
      label: "LABELS (ROLLS)",
      value: report.kpis.totalLabelRolls,
      sub: "Rolls Received",
    },
  ])

  // -------------------------------------------------------------------------
  // Section 1: Breakdown by Material / SKU
  // -------------------------------------------------------------------------
  ws.mergeCells(`A${currRow}:J${currRow}`)
  const s1 = ws.getCell(`A${currRow}`)
  s1.value = "1. SUMMARY BY MATERIAL & SKU"
  s1.font = { bold: true, size: 11, color: { argb: INK } }
  ws.getRow(currRow).height = 20
  currRow += 1

  const skuHeaders = [
    "Material Group",
    "Category / SKU",
    "DO Count",
    "Line Items",
    "Unique Batches",
    "Total Input Qty",
    "Input Unit",
    "Total Received",
    "Total Unit",
    "Line Share (%)",
  ]
  const skuHRow = ws.getRow(currRow)
  skuHRow.height = 24
  skuHeaders.forEach((h, i) => {
    const cell = skuHRow.getCell(i + 1)
    cell.value = h
    styleHeaderCell(cell, HEADER_BG)
  })
  currRow += 1

  if (report.bySku.length === 0) {
    writeEmptyNoticeRow(ws, currRow, 10, "No Transfer In records found for the selected period and filters.")
    currRow += 1
  } else {
    report.bySku.forEach((sku, idx) => {
      const r = ws.getRow(currRow)
      r.height = 19
      r.getCell(1).value = CATEGORY_GROUP_LABELS[sku.categoryGroup]
      r.getCell(2).value = sku.skuLabel
      r.getCell(3).value = sku.doCount
      r.getCell(4).value = sku.lineCount
      r.getCell(5).value = sku.uniqueBatches
      r.getCell(6).value = sku.totalInputQty
      r.getCell(7).value = sku.inputUnit
      r.getCell(8).value = sku.totalQty
      r.getCell(9).value = sku.totalUnit
      r.getCell(10).value = sku.shareOfLinesPct / 100

      r.getCell(1).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(2).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(2).font = { bold: true, color: { argb: INK } }
      r.getCell(3).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(3).numFmt = NUM
      r.getCell(4).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(4).numFmt = NUM
      r.getCell(5).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(5).numFmt = NUM
      r.getCell(6).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(6).numFmt = NUM
      r.getCell(7).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(8).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(8).numFmt = NUM
      r.getCell(8).font = { bold: true, color: { argb: DO_FG } }
      r.getCell(9).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(10).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(10).numFmt = PCT

      for (let c = 1; c <= 10; c++) {
        r.getCell(c).border = allBorders
        if (idx % 2 === 1) {
          r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
        }
      }
      currRow += 1
    })

    // Total Row for Section 1
    const tRow = ws.getRow(currRow)
    tRow.height = 22
    tRow.getCell(1).value = "TOTAL"
    tRow.getCell(2).value = `${report.bySku.length} SKU(s)`
    tRow.getCell(3).value = report.kpis.totalDOs
    tRow.getCell(3).numFmt = NUM
    tRow.getCell(4).value = report.kpis.totalLineItems
    tRow.getCell(4).numFmt = NUM
    tRow.getCell(5).value = report.kpis.uniqueBatches
    tRow.getCell(5).numFmt = NUM
    tRow.getCell(6).value = report.bySku.reduce((s, r) => s + r.totalInputQty, 0)
    tRow.getCell(6).numFmt = NUM
    tRow.getCell(7).value = "Mixed"
    tRow.getCell(7).alignment = { horizontal: "center", vertical: "middle" }
    tRow.getCell(8).value =
      report.kpis.totalBottlePcs +
      report.kpis.totalBoxPcs +
      report.kpis.totalCapPcs +
      report.kpis.totalOthersUnits
    tRow.getCell(8).numFmt = NUM
    tRow.getCell(9).value = "Pcs (Excl. Label)"
    tRow.getCell(9).alignment = { horizontal: "center", vertical: "middle" }
    tRow.getCell(10).value = report.kpis.totalLineItems > 0 ? 1 : 0
    tRow.getCell(10).numFmt = PCT

    for (let c = 1; c <= 10; c++) {
      const cell = tRow.getCell(c)
      cell.font = { bold: true, size: 10, color: { argb: INK } }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } }
      cell.border = totalBorders
    }
    currRow += 1
  }

  // -------------------------------------------------------------------------
  // Section 2: Breakdown by Record Source
  // -------------------------------------------------------------------------
  currRow += 1
  ws.mergeCells(`A${currRow}:E${currRow}`)
  const s2 = ws.getCell(`A${currRow}`)
  s2.value = "2. SUMMARY BY RECORD SOURCE"
  s2.font = { bold: true, size: 11, color: { argb: INK } }
  ws.getRow(currRow).height = 20
  currRow += 1

  const srcHeaders = ["Record Source", "Source Code", "DO Count", "Line Items", "DO Share (%)"]
  const srcHRow = ws.getRow(currRow)
  srcHRow.height = 22
  srcHeaders.forEach((h, i) => {
    const cell = srcHRow.getCell(i + 1)
    cell.value = h
    styleHeaderCell(cell, SUBHEADER_BG)
  })
  currRow += 1

  report.bySource.forEach((src, idx) => {
    const r = ws.getRow(currRow)
    r.height = 19
    r.getCell(1).value = src.sourceLabel
    styleSourceCell(r.getCell(1), src.sourceType)
    r.getCell(1).alignment = { horizontal: "left", vertical: "middle" }
    r.getCell(2).value = src.sourceType
    r.getCell(2).alignment = { horizontal: "center", vertical: "middle" }
    r.getCell(3).value = src.doCount
    r.getCell(3).numFmt = NUM
    r.getCell(3).alignment = { horizontal: "right", vertical: "middle" }
    r.getCell(4).value = src.lineCount
    r.getCell(4).numFmt = NUM
    r.getCell(4).alignment = { horizontal: "right", vertical: "middle" }
    r.getCell(5).value = src.shareOfDosPct / 100
    r.getCell(5).numFmt = PCT
    r.getCell(5).alignment = { horizontal: "right", vertical: "middle" }

    for (let c = 1; c <= 5; c++) {
      r.getCell(c).border = allBorders
      if (idx % 2 === 1) {
        r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
      }
    }
    currRow += 1
  })

  const srcTotal = ws.getRow(currRow)
  srcTotal.height = 21
  srcTotal.getCell(1).value = "TOTAL"
  srcTotal.getCell(2).value = "-"
  srcTotal.getCell(2).alignment = { horizontal: "center", vertical: "middle" }
  srcTotal.getCell(3).value = report.kpis.totalDOs
  srcTotal.getCell(3).numFmt = NUM
  srcTotal.getCell(4).value = report.kpis.totalLineItems
  srcTotal.getCell(4).numFmt = NUM
  srcTotal.getCell(5).value = report.kpis.totalDOs > 0 ? 1 : 0
  srcTotal.getCell(5).numFmt = PCT
  for (let c = 1; c <= 5; c++) {
    const cell = srcTotal.getCell(c)
    cell.font = { bold: true, size: 10, color: { argb: INK } }
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } }
    cell.border = totalBorders
  }
  currRow += 2

  // -------------------------------------------------------------------------
  // Section 3: Daily & Shift Receiving Summary
  // -------------------------------------------------------------------------
  ws.mergeCells(`A${currRow}:J${currRow}`)
  const s3 = ws.getCell(`A${currRow}`)
  s3.value = "3. DAILY & SHIFT RECEIVING BREAKDOWN"
  s3.font = { bold: true, size: 11, color: { argb: INK } }
  ws.getRow(currRow).height = 20
  currRow += 1

  const dayHeaders = [
    "Receive Date",
    "ISO Week",
    "AM DOs",
    "PM DOs",
    "Total DOs",
    "Line Items",
    "Bottles (Pcs)",
    "Boxes (Pcs)",
    "Caps (Pcs)",
    "Labels (Rolls)",
  ]
  const dayHRow = ws.getRow(currRow)
  dayHRow.height = 24
  dayHeaders.forEach((h, i) => {
    const cell = dayHRow.getCell(i + 1)
    cell.value = h
    styleHeaderCell(cell, HEADER_BG)
  })
  currRow += 1

  if (report.byDate.length === 0) {
    writeEmptyNoticeRow(ws, currRow, 10, "No daily receiving activity in this period.")
    currRow += 1
  } else {
    report.byDate.forEach((d, idx) => {
      const r = ws.getRow(currRow)
      r.height = 19
      r.getCell(1).value = d.dateFormatted
      r.getCell(1).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(1).font = { bold: true, color: { argb: INK } }
      r.getCell(2).value = d.isoWeek
      r.getCell(2).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(3).value = d.amDos
      r.getCell(3).numFmt = NUM
      r.getCell(4).value = d.pmDos
      r.getCell(4).numFmt = NUM
      r.getCell(5).value = d.totalDos
      r.getCell(5).numFmt = NUM
      r.getCell(5).font = { bold: true, color: { argb: INK } }
      r.getCell(6).value = d.lineCount
      r.getCell(6).numFmt = NUM
      r.getCell(7).value = d.bottlePcs
      r.getCell(7).numFmt = NUM
      r.getCell(8).value = d.boxPcs
      r.getCell(8).numFmt = NUM
      r.getCell(9).value = d.capPcs
      r.getCell(9).numFmt = NUM
      r.getCell(10).value = d.labelRolls
      r.getCell(10).numFmt = NUM

      for (let c = 1; c <= 10; c++) {
        if (c >= 3) r.getCell(c).alignment = { horizontal: "right", vertical: "middle" }
        r.getCell(c).border = allBorders
        if (idx % 2 === 1) {
          r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
        }
      }
      currRow += 1
    })

    const dayTotal = ws.getRow(currRow)
    dayTotal.height = 22
    dayTotal.getCell(1).value = "TOTAL"
    dayTotal.getCell(2).value = `${report.byDate.length} Day(s)`
    dayTotal.getCell(2).alignment = { horizontal: "center", vertical: "middle" }
    dayTotal.getCell(3).value = report.byDate.reduce((s, d) => s + d.amDos, 0)
    dayTotal.getCell(4).value = report.byDate.reduce((s, d) => s + d.pmDos, 0)
    dayTotal.getCell(5).value = report.kpis.totalDOs
    dayTotal.getCell(6).value = report.kpis.totalLineItems
    dayTotal.getCell(7).value = report.kpis.totalBottlePcs
    dayTotal.getCell(8).value = report.kpis.totalBoxPcs
    dayTotal.getCell(9).value = report.kpis.totalCapPcs
    dayTotal.getCell(10).value = report.kpis.totalLabelRolls

    for (let c = 1; c <= 10; c++) {
      const cell = dayTotal.getCell(c)
      if (c >= 3) {
        cell.numFmt = NUM
        cell.alignment = { horizontal: "right", vertical: "middle" }
      }
      cell.font = { bold: true, size: 10, color: { argb: INK } }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } }
      cell.border = totalBorders
    }
    currRow += 1
  }

  // -------------------------------------------------------------------------
  // Section 4: Summary by Receiver
  // -------------------------------------------------------------------------
  currRow += 1
  ws.mergeCells(`A${currRow}:G${currRow}`)
  const s4 = ws.getCell(`A${currRow}`)
  s4.value = "4. SUMMARY BY RECEIVER"
  s4.font = { bold: true, size: 11, color: { argb: INK } }
  ws.getRow(currRow).height = 20
  currRow += 1

  const recHeaders = [
    "No.",
    "Receiver Name",
    "Total DOs",
    "Manual DOs",
    "System DOs",
    "Line Items",
    "DO Share (%)",
  ]
  const recHRow = ws.getRow(currRow)
  recHRow.height = 22
  recHeaders.forEach((h, i) => {
    const cell = recHRow.getCell(i + 1)
    cell.value = h
    styleHeaderCell(cell, SUBHEADER_BG)
  })
  currRow += 1

  if (report.byReceiver.length === 0) {
    writeEmptyNoticeRow(ws, currRow, 7, "No receiver activity in this period.")
  } else {
    report.byReceiver.forEach((rec, idx) => {
      const r = ws.getRow(currRow)
      r.height = 19
      r.getCell(1).value = idx + 1
      r.getCell(1).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(2).value = rec.receiverName
      r.getCell(2).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(2).font = { bold: true, color: { argb: INK } }
      r.getCell(3).value = rec.doCount
      r.getCell(3).numFmt = NUM
      r.getCell(4).value = rec.manualDos
      r.getCell(4).numFmt = NUM
      r.getCell(5).value = rec.systemDos
      r.getCell(5).numFmt = NUM
      r.getCell(6).value = rec.lineCount
      r.getCell(6).numFmt = NUM
      r.getCell(7).value = rec.shareOfDosPct / 100
      r.getCell(7).numFmt = PCT

      for (let c = 1; c <= 7; c++) {
        if (c >= 3) r.getCell(c).alignment = { horizontal: "right", vertical: "middle" }
        r.getCell(c).border = allBorders
        if (idx % 2 === 1) {
          r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
        }
      }
      currRow += 1
    })
  }

  autoFitColumns(ws, 7, 13, 34, { 1: 18, 2: 26 })
}

// =================================================================================================
// SHEET 2: DO Summary (1 row per DO)
// =================================================================================================
function buildDoSummarySheet(
  wb: ExcelJS.Workbook,
  report: TransferInLogReport,
  subtitle: string
) {
  const ws = wb.addWorksheet("DO Summary", {
    properties: { tabColor: { argb: SUBHEADER_BG } },
    views: [{ state: "frozen", ySplit: 8 }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  })

  writeSheetHeader(ws, "O", "TRANSFER IN LOG — DELIVERY ORDER (DO) SUMMARY", subtitle)

  const manualDos = report.bySource.find(s => s.sourceType === "MANUAL")?.doCount || 0
  const drmDos = report.bySource.find(s => s.sourceType === "DRM")?.doCount || 0
  const wdDos = report.bySource.find(s => s.sourceType === "WITHDRAWAL")?.doCount || 0

  renderKpiCards(ws, [
    { startCol: "A", endCol: "C", label: "TOTAL DELIVERY ORDERS", value: report.kpis.totalDOs },
    { startCol: "D", endCol: "F", label: "MANUAL ENTRY DOs", value: manualDos },
    { startCol: "G", endCol: "I", label: "WAREHOUSE DRM DOs", value: drmDos },
    { startCol: "J", endCol: "L", label: "AMBIL BAHAN DOs", value: wdDos },
    { startCol: "M", endCol: "O", label: "TOTAL LINE ITEMS", value: report.kpis.totalLineItems },
  ])

  // Header row = 7 (renderKpiCards without sub uses rows 4-5, spacer row 6 -> next row 7)
  const headerRowNum = 7
  // Adjust freeze pane to match exact header row
  ws.views = [{ state: "frozen", ySplit: headerRowNum }]

  const headers = [
    "No.",
    "ISO Week",
    "Receive Date",
    "Time",
    "Shift",
    "DO Number",
    "Source",
    "System Ref",
    "Receiver Name",
    "Line Items",
    "Categories Included",
    "Total Input Qty",
    "Total Pcs (Excl. Label)",
    "Remarks",
    "Key-In Timestamp (MYT)",
  ]

  const hRow = ws.getRow(headerRowNum)
  hRow.height = 26
  headers.forEach((h, idx) => {
    const cell = hRow.getCell(idx + 1)
    cell.value = h
    styleHeaderCell(cell, SUBHEADER_BG)
  })

  let currRow = headerRowNum + 1
  if (report.doSummaries.length === 0) {
    writeEmptyNoticeRow(ws, currRow, headers.length, "No Delivery Orders match the selected period and filters.")
  } else {
    report.doSummaries.forEach((row, idx) => {
      const r = ws.getRow(currRow)
      r.height = 20

      r.getCell(1).value = idx + 1
      r.getCell(2).value = row.isoWeek
      r.getCell(3).value = row.receiveDateFormatted
      r.getCell(4).value = row.receiveTime
      r.getCell(5).value = row.shift
      r.getCell(6).value = row.doNumber
      r.getCell(7).value = row.sourceLabel
      r.getCell(8).value = row.systemRef
      r.getCell(9).value = row.receiverName
      r.getCell(10).value = row.itemCount
      r.getCell(11).value = row.categoriesSummary
      r.getCell(12).value = row.totalInputQty
      r.getCell(13).value = row.totalPcsExclLabel
      r.getCell(14).value = row.remarks || "-"
      r.getCell(15).value = row.createdAtFormatted

      r.getCell(1).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(2).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(3).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(4).alignment = { horizontal: "center", vertical: "middle" }
      styleShiftCell(r.getCell(5), row.shift)
      r.getCell(6).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(6).font = { bold: true, color: { argb: DO_FG } }
      styleSourceCell(r.getCell(7), row.sourceType)
      r.getCell(8).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(9).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(10).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(10).numFmt = NUM
      r.getCell(11).alignment = { horizontal: "left", vertical: "middle", wrapText: true }
      r.getCell(12).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(12).numFmt = NUM
      r.getCell(13).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(13).numFmt = NUM
      r.getCell(13).font = { bold: true, color: { argb: INK } }
      r.getCell(14).alignment = { horizontal: "left", vertical: "middle", wrapText: true }
      r.getCell(15).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(15).font = { size: 9, color: { argb: MUTED } }

      for (let c = 1; c <= headers.length; c++) {
        r.getCell(c).border = allBorders
        if (idx % 2 === 1 && c !== 5) {
          r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
        }
      }
      currRow += 1
    })

    // AutoFilter across data range (excluding total row)
    ws.autoFilter = {
      from: { row: headerRowNum, column: 1 },
      to: { row: currRow - 1, column: headers.length },
    }

    // Grand Total Row
    const tRow = ws.getRow(currRow)
    tRow.height = 22
    tRow.getCell(1).value = ""
    tRow.getCell(2).value = "GRAND TOTAL"
    tRow.getCell(6).value = `${report.doSummaries.length} DO(s)`
    tRow.getCell(10).value = report.kpis.totalLineItems
    tRow.getCell(10).numFmt = NUM
    tRow.getCell(12).value = report.doSummaries.reduce((s, d) => s + d.totalInputQty, 0)
    tRow.getCell(12).numFmt = NUM
    tRow.getCell(13).value = report.doSummaries.reduce((s, d) => s + d.totalPcsExclLabel, 0)
    tRow.getCell(13).numFmt = NUM

    for (let c = 1; c <= headers.length; c++) {
      const cell = tRow.getCell(c)
      cell.font = { bold: true, size: 10, color: { argb: INK } }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } }
      cell.border = totalBorders
      if (c === 10 || c === 12 || c === 13) {
        cell.alignment = { horizontal: "right", vertical: "middle" }
      }
    }
  }

  autoFitColumns(ws, headerRowNum - 1, 10, 36, {
    1: 6,
    4: 9,
    5: 8,
    11: 34,
    14: 30,
    15: 20,
  })
}

// =================================================================================================
// SHEET 3: All Transfer In Log (1 row per item)
// =================================================================================================
function buildAllItemsSheet(
  wb: ExcelJS.Workbook,
  report: TransferInLogReport,
  subtitle: string
) {
  const ws = wb.addWorksheet("All Transfer In Log", {
    properties: { tabColor: { argb: "FF334155" } },
    views: [{ state: "frozen", ySplit: 4 }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  })

  writeSheetHeader(ws, "R", "TRANSFER IN LOG — COMPLETE ITEMIZED AUDIT LOG", subtitle)

  const headerRowNum = 4
  const headers = [
    "No.",
    "ISO Week",
    "Receive Date",
    "Time",
    "Shift",
    "DO Number",
    "Source",
    "System Ref",
    "Receiver Name",
    "Material Group",
    "Category / SKU",
    "Batch No",
    "Qty",
    "Unit",
    "Multiplier",
    "Total (Pcs / Rolls)",
    "Remarks",
    "Key-In Timestamp (MYT)",
  ]

  const hRow = ws.getRow(headerRowNum)
  hRow.height = 26
  headers.forEach((h, idx) => {
    const cell = hRow.getCell(idx + 1)
    cell.value = h
    styleHeaderCell(cell, HEADER_BG)
  })

  let currRow = headerRowNum + 1
  if (report.detailedRows.length === 0) {
    writeEmptyNoticeRow(ws, currRow, headers.length, "No Transfer In item rows found for the selected period and filters.")
  } else {
    let sumInputQty = 0
    let sumPcsExclLabel = 0

    report.detailedRows.forEach((row, idx) => {
      const r = ws.getRow(currRow)
      r.height = 20

      sumInputQty += row.qty
      if (row.categoryGroup !== "LABEL") sumPcsExclLabel += row.totalQty

      r.getCell(1).value = idx + 1
      r.getCell(2).value = row.isoWeek
      r.getCell(3).value = row.receiveDateFormatted
      r.getCell(4).value = row.receiveTime
      r.getCell(5).value = row.shift
      r.getCell(6).value = row.doNumber
      r.getCell(7).value = row.sourceLabel
      r.getCell(8).value = row.systemRef
      r.getCell(9).value = row.receiverName
      r.getCell(10).value = CATEGORY_GROUP_LABELS[row.categoryGroup]
      r.getCell(11).value = row.skuLabel
      r.getCell(12).value = row.batchNo
      r.getCell(13).value = row.qty
      r.getCell(14).value = row.inputUnit
      r.getCell(15).value = row.categoryGroup === "LABEL" ? "-" : row.mult
      r.getCell(16).value = row.totalQty
      r.getCell(17).value = row.remarks || "-"
      r.getCell(18).value = row.createdAtFormatted

      r.getCell(1).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(2).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(3).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(4).alignment = { horizontal: "center", vertical: "middle" }
      styleShiftCell(r.getCell(5), row.shift)
      r.getCell(6).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(6).font = { bold: true, color: { argb: DO_FG } }
      styleSourceCell(r.getCell(7), row.sourceType)
      r.getCell(8).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(9).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(10).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(11).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(11).font = { bold: true, color: { argb: INK } }
      r.getCell(12).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(12).font = { bold: true, color: { argb: INK } }
      r.getCell(13).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(13).numFmt = NUM
      r.getCell(14).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(15).alignment = { horizontal: "right", vertical: "middle" }
      if (typeof r.getCell(15).value === "number") r.getCell(15).numFmt = NUM
      r.getCell(16).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(16).numFmt = NUM
      r.getCell(16).font = { bold: true, color: { argb: DO_FG } }
      r.getCell(17).alignment = { horizontal: "left", vertical: "middle", wrapText: true }
      r.getCell(18).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(18).font = { size: 9, color: { argb: MUTED } }

      for (let c = 1; c <= headers.length; c++) {
        r.getCell(c).border = allBorders
        if (idx % 2 === 1 && c !== 5) {
          r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
        }
      }
      currRow += 1
    })

    ws.autoFilter = {
      from: { row: headerRowNum, column: 1 },
      to: { row: currRow - 1, column: headers.length },
    }

    const tRow = ws.getRow(currRow)
    tRow.height = 22
    tRow.getCell(2).value = "GRAND TOTAL"
    tRow.getCell(6).value = `${report.detailedRows.length} Item(s)`
    tRow.getCell(13).value = sumInputQty
    tRow.getCell(13).numFmt = NUM
    tRow.getCell(14).value = "Mixed"
    tRow.getCell(14).alignment = { horizontal: "center", vertical: "middle" }
    tRow.getCell(15).value = "Excl. Label:"
    tRow.getCell(15).alignment = { horizontal: "right", vertical: "middle" }
    tRow.getCell(16).value = sumPcsExclLabel
    tRow.getCell(16).numFmt = NUM

    for (let c = 1; c <= headers.length; c++) {
      const cell = tRow.getCell(c)
      cell.font = { bold: true, size: 10, color: { argb: INK } }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } }
      cell.border = totalBorders
      if (c === 13 || c === 16) {
        cell.alignment = { horizontal: "right", vertical: "middle" }
      }
    }
  }

  autoFitColumns(ws, headerRowNum - 1, 10, 34, {
    1: 6,
    4: 9,
    5: 8,
    14: 10,
    15: 12,
    17: 28,
    18: 20,
  })
}

// =================================================================================================
// MATERIAL-SPECIFIC SHEETS (Bottle, Box, Cap, Label, Others)
// =================================================================================================
function buildCategorySheet(
  wb: ExcelJS.Workbook,
  group: TransferInCategoryGroup,
  rows: TransferInDetailedRow[],
  subtitle: string
) {
  const sheetName = group === "OTHERS" ? "Others" : CATEGORY_GROUP_LABELS[group]
  const accentBg = CATEGORY_HEADER_BG[group]

  const isLabel = group === "LABEL"
  const isBox = group === "BOX"
  const isBottle = group === "BOTTLE"
  const isCap = group === "CAP"

  // Column configurations per material group
  const qtyColHeader = isBottle
    ? "Bags"
    : isCap || isBox
    ? "Boxes"
    : isLabel
    ? "Rolls"
    : "Qty"

  const multColHeader = isBottle
    ? "Pcs / Bag"
    : isCap
    ? "Pcs / Box"
    : "Multiplier"

  const totalColHeader = isBottle
    ? "Total Bottles (Pcs)"
    : isBox
    ? "Total Boxes (Pcs)"
    : isCap
    ? "Total Caps (Pcs)"
    : isLabel
    ? "Total Labels (Rolls)"
    : "Total Units"

  const skuColHeader = isBottle
    ? "Bottle SKU"
    : isBox
    ? "Box SKU"
    : "Category"

  // Label & Box always have mult = 1, so we can omit redundant Multiplier column for ultra-clean tables
  const includeMultCol = !isLabel && !isBox

  const headers = includeMultCol
    ? [
        "No.",
        "ISO Week",
        "Receive Date",
        "Time",
        "Shift",
        "DO Number",
        "Source",
        "System Ref",
        "Receiver Name",
        skuColHeader,
        "Batch No",
        qtyColHeader,
        multColHeader,
        totalColHeader,
        "Remarks",
        "Key-In Timestamp (MYT)",
      ]
    : [
        "No.",
        "ISO Week",
        "Receive Date",
        "Time",
        "Shift",
        "DO Number",
        "Source",
        "System Ref",
        "Receiver Name",
        skuColHeader,
        "Batch No",
        qtyColHeader,
        totalColHeader,
        "Remarks",
        "Key-In Timestamp (MYT)",
      ]

  const lastColLetter = colIndexToLetter(headers.length)
  const headerRowNum = 7

  const ws = wb.addWorksheet(sheetName, {
    properties: { tabColor: { argb: CATEGORY_TAB_COLORS[group] } },
    views: [{ state: "frozen", ySplit: headerRowNum }],
    pageSetup: { paperSize: 9, orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  })

  writeSheetHeader(
    ws,
    lastColLetter,
    `TRANSFER IN LOG — ${CATEGORY_GROUP_LABELS[group].toUpperCase()}`,
    subtitle
  )

  // Compute category-specific KPIs
  const uniqueDos = new Set(rows.map(r => r.transferInId)).size
  const uniqueBatches = new Set(rows.map(r => r.batchNo.toUpperCase()).filter(b => b && b !== "-")).size
  const sumQty = rows.reduce((s, r) => s + r.qty, 0)
  const sumTotal = rows.reduce((s, r) => s + r.totalQty, 0)

  if (isBottle) {
    const pcs800 = rows.filter(r => r.skuLabel.includes("800")).reduce((s, r) => s + r.totalQty, 0)
    const pcs425 = rows.filter(r => !r.skuLabel.includes("800")).reduce((s, r) => s + r.totalQty, 0)
    renderKpiCards(ws, [
      { startCol: "A", endCol: "C", label: "TOTAL DOs", value: uniqueDos },
      { startCol: "D", endCol: "E", label: "UNIQUE BATCHES", value: uniqueBatches },
      { startCol: "F", endCol: "H", label: "TOTAL BAGS", value: sumQty },
      { startCol: "I", endCol: "K", label: "800ML BOTTLES (PCS)", value: pcs800 },
      { startCol: "L", endCol: "M", label: "425ML BOTTLES (PCS)", value: pcs425 },
      { startCol: "N", endCol: "P", label: "TOTAL BOTTLES (PCS)", value: sumTotal },
    ])
  } else {
    renderKpiCards(ws, [
      { startCol: "A", endCol: "C", label: "TOTAL DOs", value: uniqueDos },
      { startCol: "D", endCol: "F", label: "LINE ITEMS", value: rows.length },
      { startCol: "G", endCol: "I", label: "UNIQUE BATCHES", value: uniqueBatches },
      {
        startCol: "J",
        endCol: "L",
        label: `TOTAL ${qtyColHeader.toUpperCase()}`,
        value: sumQty,
      },
      {
        startCol: "M",
        endCol: lastColLetter,
        label: totalColHeader.toUpperCase(),
        value: sumTotal,
      },
    ])
  }

  const hRow = ws.getRow(headerRowNum)
  hRow.height = 26
  headers.forEach((h, idx) => {
    const cell = hRow.getCell(idx + 1)
    cell.value = h
    styleHeaderCell(cell, accentBg)
  })

  let currRow = headerRowNum + 1
  if (rows.length === 0) {
    writeEmptyNoticeRow(
      ws,
      currRow,
      headers.length,
      `No ${CATEGORY_GROUP_LABELS[group]} Transfer In records found for the selected period and filters.`
    )
  } else {
    rows.forEach((row, idx) => {
      const r = ws.getRow(currRow)
      r.height = 20

      let col = 1
      r.getCell(col).value = idx + 1
      r.getCell(col++).alignment = { horizontal: "center", vertical: "middle" }

      r.getCell(col).value = row.isoWeek
      r.getCell(col++).alignment = { horizontal: "center", vertical: "middle" }

      r.getCell(col).value = row.receiveDateFormatted
      r.getCell(col++).alignment = { horizontal: "center", vertical: "middle" }

      r.getCell(col).value = row.receiveTime
      r.getCell(col++).alignment = { horizontal: "center", vertical: "middle" }

      r.getCell(col).value = row.shift
      styleShiftCell(r.getCell(col++), row.shift)

      r.getCell(col).value = row.doNumber
      r.getCell(col).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(col++).font = { bold: true, color: { argb: DO_FG } }

      r.getCell(col).value = row.sourceLabel
      styleSourceCell(r.getCell(col++), row.sourceType)

      r.getCell(col).value = row.systemRef
      r.getCell(col++).alignment = { horizontal: "center", vertical: "middle" }

      r.getCell(col).value = row.receiverName
      r.getCell(col++).alignment = { horizontal: "left", vertical: "middle" }

      r.getCell(col).value = row.skuLabel
      r.getCell(col).alignment = { horizontal: "left", vertical: "middle" }
      r.getCell(col++).font = { bold: true, color: { argb: INK } }

      r.getCell(col).value = row.batchNo
      r.getCell(col).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(col++).font = { bold: true, color: { argb: INK } }

      r.getCell(col).value = row.qty
      r.getCell(col).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(col++).numFmt = NUM

      if (includeMultCol) {
        r.getCell(col).value = row.mult
        r.getCell(col).alignment = { horizontal: "right", vertical: "middle" }
        r.getCell(col++).numFmt = NUM
      }

      r.getCell(col).value = row.totalQty
      r.getCell(col).alignment = { horizontal: "right", vertical: "middle" }
      r.getCell(col).numFmt = NUM
      r.getCell(col++).font = { bold: true, color: { argb: DO_FG } }

      r.getCell(col).value = row.remarks || "-"
      r.getCell(col++).alignment = { horizontal: "left", vertical: "middle", wrapText: true }

      r.getCell(col).value = row.createdAtFormatted
      r.getCell(col).alignment = { horizontal: "center", vertical: "middle" }
      r.getCell(col++).font = { size: 9, color: { argb: MUTED } }

      for (let c = 1; c <= headers.length; c++) {
        r.getCell(c).border = allBorders
        if (idx % 2 === 1 && c !== 5) {
          r.getCell(c).fill = { type: "pattern", pattern: "solid", fgColor: { argb: ZEBRA } }
        }
      }
      currRow += 1
    })

    ws.autoFilter = {
      from: { row: headerRowNum, column: 1 },
      to: { row: currRow - 1, column: headers.length },
    }

    // Grand Total Row
    const qtyColIdx = 12
    const totalColIdx = includeMultCol ? 14 : 13
    const tRow = ws.getRow(currRow)
    tRow.height = 22
    tRow.getCell(2).value = "GRAND TOTAL"
    tRow.getCell(6).value = `${rows.length} Item(s)`
    tRow.getCell(qtyColIdx).value = sumQty
    tRow.getCell(qtyColIdx).numFmt = NUM
    tRow.getCell(totalColIdx).value = sumTotal
    tRow.getCell(totalColIdx).numFmt = NUM

    for (let c = 1; c <= headers.length; c++) {
      const cell = tRow.getCell(c)
      cell.font = { bold: true, size: 10, color: { argb: INK } }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } }
      cell.border = totalBorders
      if (c === qtyColIdx || c === totalColIdx) {
        cell.alignment = { horizontal: "right", vertical: "middle" }
      }
    }
  }

  const remarksColIdx = includeMultCol ? 15 : 14
  const tsColIdx = includeMultCol ? 16 : 15
  autoFitColumns(ws, headerRowNum - 1, 10, 34, {
    1: 6,
    4: 9,
    5: 8,
    [remarksColIdx]: 28,
    [tsColIdx]: 20,
  })
}

// =================================================================================================
// MAIN EXPORT ENTRYPOINT
// =================================================================================================
export async function buildTransferInWorkbook(
  report: TransferInLogReport,
  preparedBy: string,
  generatedAt: string
): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  wb.creator = "BubblesO2 AIO System"
  wb.created = new Date()

  const filterSummary = buildFilterSummaryText(report)
  const subtitle = `Period: ${report.periodLabel}   •   ${filterSummary}   •   Generated: ${generatedAt}   •   Prepared By: ${preparedBy}`

  // Core overview & log sheets
  buildSummaryDashboardSheet(wb, report, subtitle)
  buildDoSummarySheet(wb, report, subtitle)
  buildAllItemsSheet(wb, report, subtitle)

  // Material category sheets
  if (report.filters.category === "ALL") {
    const coreGroups: TransferInCategoryGroup[] = ["BOTTLE", "BOX", "CAP", "LABEL"]
    for (const group of coreGroups) {
      buildCategorySheet(wb, group, report.byCategoryGroup[group], subtitle)
    }
    if (report.byCategoryGroup.OTHERS.length > 0) {
      buildCategorySheet(wb, "OTHERS", report.byCategoryGroup.OTHERS, subtitle)
    }
  } else {
    const chosen = report.filters.category
    buildCategorySheet(wb, chosen, report.byCategoryGroup[chosen], subtitle)
  }

  const arrayBuffer = await wb.xlsx.writeBuffer()
  return Buffer.from(arrayBuffer)
}
