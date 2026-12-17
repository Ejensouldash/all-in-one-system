import { NextResponse } from "next/server"
import ExcelJS from "exceljs"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { getProductHoldReleaseData } from "@/lib/production/productHoldRelease"
import {
  QA_APPROVAL_LABELS,
  displayLabStatus,
  type ProductHoldReleaseRow,
  type ProductSheetGroup,
} from "@/lib/production/productHoldReleaseTypes"

export const runtime = "nodejs"

// Same sheets as the QC team's workbook: both 800ML packs share one sheet.
const SHEET_DEFS: Array<{ name: string; groups: Array<Exclude<ProductSheetGroup, "ALL">> }> = [
  { name: "800MLX20, 800MLX12", groups: ["800MLX20", "800MLX12"] },
  { name: "425MLX24", groups: ["425MLX24"] },
  { name: "425MLX6", groups: ["425MLX6"] },
]

const HEADERS = [
  "WEEK",
  "DAY",
  "DATE",
  "SKU",
  "BATCH NUMBER",
  "QUANTITY",
  "TOTAL PALLET",
  "DATE VERIFIED",
  "QC CHECK (TASTE,SMELL)",
  "LAB RESULT",
  "DECISION",
  "REMARKS",
  // Kept by the system only, after the QC workbook's own columns.
  "LAB TEST STATUS",
  "QA APPROVAL",
]

const DECISION_COL = 2 + HEADERS.indexOf("DECISION")

function getDecisionFillArgb(category: string): string | null {
  if (category === "HOLD") return "FFFFFF00" // Yellow
  if (category === "RELEASE") return "FF92D050" // Green
  if (category === "DISPOSED") return "FFFF0000" // Red
  return null
}

function buildWorksheet(wb: ExcelJS.Workbook, sheetName: string, rows: ProductHoldReleaseRow[]) {
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 3 }],
  })

  ws.columns = [
    { width: 3 },  // A spacer
    { width: 9 },  // B WEEK
    { width: 13 }, // C DAY
    { width: 14 }, // D DATE
    { width: 13 }, // E SKU
    { width: 16 }, // F BATCH NUMBER
    { width: 12 }, // G QUANTITY
    { width: 14 }, // H TOTAL PALLET
    { width: 20 }, // I DATE VERIFIED
    { width: 34 }, // J QC CHECK (TASTE,SMELL)
    { width: 22 }, // K LAB RESULT
    { width: 30 }, // L DECISION
    { width: 26 }, // M REMARKS
    { width: 22 }, // N LAB TEST STATUS
    { width: 16 }, // O QA APPROVAL
  ]

  // Header on Row 3 (Columns B..L) matching original spreadsheet layout
  const headerRow = ws.getRow(3)
  headerRow.height = 26
  HEADERS.forEach((title, idx) => {
    const cell = headerRow.getCell(idx + 2)
    cell.value = title
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF000000" } }
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF9BC2E6" } }
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    cell.border = {
      top: { style: "thin", color: { argb: "FF000000" } },
      bottom: { style: "thin", color: { argb: "FF000000" } },
      left: { style: "thin", color: { argb: "FF000000" } },
      right: { style: "thin", color: { argb: "FF000000" } },
    }
  })

  let currentRowNum = 4
  let prevWeek: number | null = null
  let dateGroupStartRow: number | null = null
  let prevDateIso: string | null = null

  const flushDateMerge = (endRowNum: number) => {
    if (dateGroupStartRow !== null && endRowNum > dateGroupStartRow) {
      ws.mergeCells(dateGroupStartRow, 2, endRowNum, 2) // WEEK
      ws.mergeCells(dateGroupStartRow, 3, endRowNum, 3) // DAY
      ws.mergeCells(dateGroupStartRow, 4, endRowNum, 4) // DATE
    }
  }

  for (const row of rows) {
    // Blue horizontal separator between different weeks
    if (prevWeek !== null && row.week !== prevWeek) {
      flushDateMerge(currentRowNum - 1)
      dateGroupStartRow = null
      prevDateIso = null

      const sepRow = ws.getRow(currentRowNum)
      sepRow.height = 14
      ws.mergeCells(currentRowNum, 2, currentRowNum, HEADERS.length + 1)
      for (let col = 2; col <= HEADERS.length + 1; col++) {
        const c = sepRow.getCell(col)
        c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF00B0F0" } }
        c.border = {
          top: { style: "thin", color: { argb: "FF000000" } },
          bottom: { style: "thin", color: { argb: "FF000000" } },
          left: { style: "thin", color: { argb: "FF000000" } },
          right: { style: "thin", color: { argb: "FF000000" } },
        }
      }
      currentRowNum += 1
    }

    if (prevDateIso !== row.productionDate) {
      flushDateMerge(currentRowNum - 1)
      dateGroupStartRow = currentRowNum
      prevDateIso = row.productionDate
    }

    const r = ws.getRow(currentRowNum)
    r.height = 20

    const latestCoa = row.coaAttachments[0]
    const labResultText = row.labResultLabel
      ? latestCoa && latestCoa.reportStage === "PRELIMINARY"
        ? `${row.labResultLabel} (PRELIM)`
        : row.labResultLabel
      : ""

    const values = [
      row.week,
      row.dayName,
      row.dateDisplay,
      row.sku,
      row.batchNo,
      row.quantity,
      row.totalPalletText,
      row.dateVerifiedText,
      row.qcCheckText,
      labResultText,
      row.decisionLabel,
      row.remarks,
      displayLabStatus(row),
      row.qaApproval === "PENDING" ? "" : QA_APPROVAL_LABELS[row.qaApproval].toUpperCase(),
    ]

    values.forEach((val, idx) => {
      const col = idx + 2
      const cell = r.getCell(col)
      cell.value = val
      cell.font = { name: "Calibri", size: 10 }
      cell.alignment = {
        vertical: "middle",
        horizontal:
          col === 2 || col === 3 || col === 4 || col === 5 || col === 8 || col === 11 || col === DECISION_COL
            ? "center"
            : col === 7
            ? "right"
            : "left",
        wrapText: true,
      }
      cell.border = {
        top: { style: "thin", color: { argb: "FF000000" } },
        bottom: { style: "thin", color: { argb: "FF000000" } },
        left: { style: "thin", color: { argb: "FF000000" } },
        right: { style: "thin", color: { argb: "FF000000" } },
      }

      // Color the DECISION cell
      if (col === DECISION_COL) {
        const argb = getDecisionFillArgb(row.decisionCategory)
        if (argb) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb } }
          cell.font = {
            name: "Calibri",
            size: 10,
            bold: true,
            color: { argb: row.decisionCategory === "DISPOSED" ? "FFFFFFFF" : "FF000000" },
          }
        }
      }
    })

    prevWeek = row.week
    currentRowNum += 1
  }

  flushDateMerge(currentRowNum - 1)
}

export async function GET() {
  const access = await getAccessInfo()
  if (!access || !hasAnyModule(access, ["PRODUCT_HOLD_RELEASE"])) {
    return NextResponse.json({ error: "Access denied." }, { status: 403 })
  }

  try {
    const data = await getProductHoldReleaseData({ sheet: "ALL", sort: "asc" })
    const wb = new ExcelJS.Workbook()
    wb.creator = "BubblesO2 AIO System"
    wb.created = new Date()

    for (const def of SHEET_DEFS) {
      const sheetRows = data.allRows.filter((r) => def.groups.includes(r.sheetGroup))
      buildWorksheet(wb, def.name, sheetRows)
    }

    const buffer = await wb.xlsx.writeBuffer()
    const today = new Date().toISOString().slice(0, 10)

    return new Response(Buffer.from(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="Positive-Release-System-${today}.xlsx"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (error) {
    console.error("GET /api/production/product-hold-release/export error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to export Excel workbook." },
      { status: 500 },
    )
  }
}
