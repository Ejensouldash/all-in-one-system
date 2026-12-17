import ExcelJS from "exceljs"
import {
  MFG_BLANK_ROWS,
  MFG_DOC,
  MFG_MONTH_NAMES,
  mfgRowQuantities,
  mfgSkuLabel,
  type MfgReportGroup,
} from "@/lib/warehouse/monthlyFinishedGoods"

/**
 * Builds the Monthly Finished Good Report (BOMSB-LNW-850-001-QR02) as a ready-to-present Excel file,
 * laid out like the printed GMP form: document header box, title, two-level table header,
 * rows grouped by date + product type, and the verifier's signature on every line.
 * Runs in the browser (logo and signature are fetched as images).
 */

const COLS = 14
const FONT = "Arial"
const BLACK = { argb: "FF000000" }
const HEAD_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } }

const thin: ExcelJS.Border = { style: "thin", color: BLACK }
const medium: ExcelJS.Border = { style: "medium", color: BLACK }
const box = (b: ExcelJS.Border): Partial<ExcelJS.Borders> => ({ top: b, left: b, bottom: b, right: b })

type LoadedImage = { base64: string; extension: "png" | "jpeg" | "gif"; width: number; height: number }

async function loadImage(src: string): Promise<LoadedImage | null> {
  try {
    const res = await fetch(src)
    if (!res.ok) return null
    const blob = await res.blob()
    const extension = blob.type.includes("jpeg") || blob.type.includes("jpg")
      ? "jpeg"
      : blob.type.includes("gif") ? "gif" : "png"
    const base64 = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result).split(",")[1] || "")
      reader.onerror = reject
      reader.readAsDataURL(blob)
    })
    const size = await new Promise<{ width: number; height: number }>((resolve) => {
      const img = new Image()
      img.onload = () => resolve({ width: img.naturalWidth || 1, height: img.naturalHeight || 1 })
      img.onerror = () => resolve({ width: 1, height: 1 })
      img.src = `data:${blob.type || "image/png"};base64,${base64}`
    })
    return base64 ? { base64, extension, ...size } : null
  } catch {
    return null
  }
}

const EMU_PER_PX = 9525
/** Excel column width (characters) → pixels, as Excel renders it at 100%. */
const colPx = (chars: number) => Math.round(chars * 7 + 5)

/** Image anchor at an exact pixel offset inside a cell (exceljs' fractional col/row offsets are not pixel-true). */
function anchorAt(col0: number, row0: number, offX: number, offY: number) {
  return {
    nativeCol: col0,
    nativeColOff: Math.max(0, Math.round(offX * EMU_PER_PX)),
    nativeRow: row0,
    nativeRowOff: Math.max(0, Math.round(offY * EMU_PER_PX)),
  } as unknown as ExcelJS.Anchor
}

/** Fit an image inside a box (px), keeping its aspect ratio. */
function fit(img: LoadedImage, maxW: number, maxH: number) {
  const scale = Math.min(maxW / img.width, maxH / img.height)
  return { width: Math.round(img.width * scale), height: Math.round(img.height * scale) }
}

function setCell(
  ws: ExcelJS.Worksheet,
  r: number,
  c: number,
  value: ExcelJS.CellValue,
  opts: { bold?: boolean; size?: number; underline?: boolean; h?: "left" | "center"; v?: "top" | "middle" } = {}
) {
  const cell = ws.getCell(r, c)
  cell.value = value
  cell.font = { name: FONT, size: opts.size ?? 9, bold: opts.bold, underline: opts.underline }
  cell.alignment = { horizontal: opts.h ?? "center", vertical: opts.v ?? "middle", wrapText: true }
  return cell
}

/** Border every cell of a merged block; thick (medium) on its outer edge. */
function frame(ws: ExcelJS.Worksheet, r1: number, c1: number, r2: number, c2: number, outer = medium) {
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      ws.getCell(r, c).border = {
        top: r === r1 ? outer : thin,
        bottom: r === r2 ? outer : thin,
        left: c === c1 ? outer : thin,
        right: c === c2 ? outer : thin,
      }
    }
  }
}

export async function exportMonthlyFinishedGoodsExcel(opts: {
  groups: MfgReportGroup[]
  month: number
  year: number
  signatureSrc: string | null
}) {
  const { groups, month, year, signatureSrc } = opts
  const monthLabel = `${MFG_MONTH_NAMES[month - 1]} ${year}`.toUpperCase()

  const [logo, signature] = await Promise.all([
    loadImage("/assets/BubblesO2_Logo.png"),
    signatureSrc ? loadImage(signatureSrc) : Promise.resolve(null),
  ])

  const wb = new ExcelJS.Workbook()
  wb.creator = "BubblesO2 AIO System"
  wb.created = new Date()
  const ws = wb.addWorksheet("Monthly Finished Good", {
    views: [{ state: "frozen", ySplit: 12, showGridLines: false }],
  })

  // A DATE | B PRODUCT | C BATCH | D PROD DATE | E..L qty/remark pairs | M PREPARED | N VERIFIED
  const widths = [12, 13, 12, 13, 10, 10, 10, 10, 10, 10, 11, 10, 20, 16]
  widths.forEach((w, i) => (ws.getColumn(i + 1).width = w))

  // ── Document header box (rows 1–6), same blocks as the on-screen GMP header ──
  for (let r = 1; r <= 6; r++) ws.getRow(r).height = 16

  ws.mergeCells(1, 1, 3, 2)
  ws.mergeCells(1, 3, 3, 6)
  setCell(ws, 1, 3, "Document Type: Level 4\nSUPPORTING DOCUMENTATION", { bold: true })
  ws.mergeCells(1, 7, 3, 10)
  setCell(ws, 1, 7, `DOCUMENT TITLE:\n${MFG_DOC.title}`, { bold: true })
  ws.mergeCells(1, 11, 3, 14)
  setCell(ws, 1, 11, `Document Number:\n${MFG_DOC.documentNumber}`, { bold: true })

  ws.mergeCells(4, 1, 6, 2)
  setCell(ws, 4, 1, "Co. No. 201401003259\n(1079333-K)")
  ws.mergeCells(4, 3, 6, 10)
  setCell(ws, 4, 3, "HEAD OF LOGISTICS AND WAREHOUSE\nBUBBLES O2 MARKETING SDN BHD (BOMSB)", { bold: true })
  ws.mergeCells(4, 11, 4, 14)
  ws.getCell(4, 11).value = { richText: [{ text: "Page: ", font: { name: FONT, size: 9, bold: true } }, { text: "1 of 1", font: { name: FONT, size: 9 } }] }
  ws.mergeCells(5, 11, 5, 14)
  ws.getCell(5, 11).value = { richText: [{ text: "Issue: ", font: { name: FONT, size: 9, bold: true } }, { text: MFG_DOC.issue, font: { name: FONT, size: 9 } }] }
  ws.mergeCells(6, 11, 6, 14)
  ws.getCell(6, 11).value = { richText: [{ text: "Date: ", font: { name: FONT, size: 9, bold: true } }, { text: MFG_DOC.date, font: { name: FONT, size: 9 } }] }
  for (const r of [4, 5, 6]) ws.getCell(r, 11).alignment = { horizontal: "left", vertical: "middle", indent: 1 }

  frame(ws, 1, 1, 3, 2)
  frame(ws, 1, 3, 3, 6)
  frame(ws, 1, 7, 3, 10)
  frame(ws, 1, 11, 3, 14)
  frame(ws, 4, 1, 6, 2)
  frame(ws, 4, 3, 6, 10)
  frame(ws, 4, 11, 6, 14)
  for (const r of [4, 5]) ws.getCell(r, 11).border = { ...ws.getCell(r, 11).border, bottom: medium }
  for (const r of [5, 6]) ws.getCell(r, 11).border = { ...ws.getCell(r, 11).border, top: medium }

  if (logo) {
    const id = wb.addImage({ base64: logo.base64, extension: logo.extension })
    const { width, height } = fit(logo, 150, 38)
    // Centre in A1:B3 (columns A+B wide, rows 1–3 at 16pt ≈ 21px each).
    const blockW = colPx(widths[0]) + colPx(widths[1])
    ws.addImage(id, {
      tl: anchorAt(0, 0, (blockW - width) / 2, (64 - height) / 2),
      ext: { width, height },
      editAs: "oneCell",
    })
  } else {
    setCell(ws, 1, 1, "Bubbles O2", { bold: true, size: 14 })
  }

  // ── Title (rows 8–9) ──
  ws.getRow(7).height = 8
  ws.mergeCells(8, 1, 8, COLS)
  setCell(ws, 8, 1, MFG_DOC.title, { bold: true, size: 13, underline: true })
  ws.getRow(8).height = 22
  ws.mergeCells(9, 1, 9, COLS)
  setCell(ws, 9, 1, `MONTH: ${monthLabel}`, { bold: true, size: 10 })
  ws.getRow(9).height = 16
  ws.getRow(10).height = 8

  // ── Two-level table header (rows 11–12) ──
  const H1 = 11
  const H2 = 12
  const single: [number, string][] = [[1, "DATE"], [2, "PRODUCT TYPE"], [3, "BATCH NO"], [4, "PRODUCTION DATE"], [13, "PREPARED BY"], [14, "VERIFIED BY"]]
  for (const [c, label] of single) {
    ws.mergeCells(H1, c, H2, c)
    setCell(ws, H1, c, label, { bold: true, size: 8.5 })
  }
  const pairs: [number, string][] = [[5, "BALANCE IN WAREHOUSE"], [7, "TRANSFER IN"], [9, "TRANSFER OUT"], [11, "BALANCE CARRY FORWARD"]]
  for (const [c, label] of pairs) {
    ws.mergeCells(H1, c, H1, c + 1)
    setCell(ws, H1, c, label, { bold: true, size: 8.5 })
    setCell(ws, H2, c, "QTY (BOX)", { bold: true, size: 8 })
    setCell(ws, H2, c + 1, "REMARK (PALLET)", { bold: true, size: 8 })
  }
  ws.getRow(H1).height = 26
  ws.getRow(H2).height = 24
  for (let r = H1; r <= H2; r++) {
    for (let c = 1; c <= COLS; c++) {
      const cell = ws.getCell(r, c)
      cell.fill = HEAD_FILL
      cell.border = {
        top: r === H1 ? medium : thin,
        bottom: r === H2 ? medium : thin,
        left: c === 1 ? medium : thin,
        right: c === COLS ? medium : thin,
      }
    }
  }

  // ── Data rows ──
  const ROW_H = 18 // points
  const sigId = signature ? wb.addImage({ base64: signature.base64, extension: signature.extension }) : null
  const sigSize = signature ? fit(signature, 70, 16) : null
  let r = H2 + 1

  const styleRow = (rowNum: number, groupStart: boolean, groupCont: boolean) => {
    for (let c = 1; c <= COLS; c++) {
      const cell = ws.getCell(rowNum, c)
      const mergedLook = groupCont && (c === 1 || c === 2)
      cell.border = {
        top: groupStart ? medium : mergedLook ? undefined : thin,
        bottom: thin,
        left: c === 1 ? medium : thin,
        right: c === COLS ? medium : thin,
      }
      if (!cell.font) cell.font = { name: FONT, size: 9 }
      if (mergedLook) {
        // Hide the line between rows of one group in DATE / PRODUCT TYPE, so they read as merged.
        const above = ws.getCell(rowNum - 1, c)
        above.border = { ...above.border, bottom: undefined }
      }
    }
  }

  if (groups.length === 0) {
    ws.mergeCells(r, 1, r, COLS)
    const cell = setCell(ws, r, 1, "No data for this month.", {})
    cell.font = { name: FONT, size: 9, italic: true, color: { argb: "FF6B7280" } }
    styleRow(r, true, false)
    ws.getRow(r).height = 22
    r++
  }

  for (const group of groups) {
    group.rows.forEach((row, i) => {
      const q = mfgRowQuantities(row)
      const first = i === 0
      if (first) {
        setCell(ws, r, 1, group.date, { bold: true, v: "top" })
        setCell(ws, r, 2, mfgSkuLabel(group.sku), { bold: true, v: "top" })
      }
      setCell(ws, r, 3, row.batchNumber, { bold: true })
      setCell(ws, r, 4, row.productionDate)
      const qtyCols: [number, string | number][] = [[5, q.opening], [7, q.in], [9, q.out], [11, q.closing]]
      for (const [c, v] of qtyCols) {
        const cell = setCell(ws, r, c, v, { bold: c === 11 })
        if (typeof v === "number") cell.numFmt = "#,##0"
      }
      setCell(ws, r, 13, row.preparedBy && row.preparedBy !== "-" ? row.preparedBy : "-")
      if (sigId !== null && sigSize) {
        // Centre in the VERIFIED BY cell (row height 18pt = 24px).
        ws.addImage(sigId, {
          tl: anchorAt(13, r - 1, (colPx(widths[13]) - sigSize.width) / 2, (24 - sigSize.height) / 2),
          ext: sigSize,
          editAs: "oneCell",
        })
      }
      styleRow(r, first, !first)
      ws.getRow(r).height = ROW_H
      r++
    })
  }

  // Blank rows for hand entries, like the paper form.
  for (let i = 0; i < MFG_BLANK_ROWS; i++) {
    styleRow(r, i === 0, false)
    ws.getRow(r).height = ROW_H
    r++
  }
  // Close the table with a thick bottom rule.
  for (let c = 1; c <= COLS; c++) {
    const cell = ws.getCell(r - 1, c)
    cell.border = { ...cell.border, bottom: medium }
  }

  // ── Print setup: A4 landscape, one page wide, header repeats on every page ──
  ws.pageSetup = {
    paperSize: 9,
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0,
    horizontalCentered: true,
    printArea: `A1:N${r - 1}`,
    printTitlesRow: `1:${H2}`,
    margins: { left: 0.3, right: 0.3, top: 0.4, bottom: 0.5, header: 0.2, footer: 0.25 },
  }
  ws.headerFooter = {
    oddFooter: `&L&8${MFG_DOC.documentNumber}&C&8${MFG_DOC.title} – ${monthLabel}&R&8Page &P of &N`,
  }

  const buffer = await wb.xlsx.writeBuffer()
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = `Monthly_Finished_Good_Report_${MFG_MONTH_NAMES[month - 1]}_${year}.xlsx`
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
