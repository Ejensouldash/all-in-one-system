import { NextRequest, NextResponse } from "next/server"
import ExcelJS from "exceljs"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import {
  formatExactBottlesAsExcelCell,
  getStockBalancingReport,
} from "@/lib/warehouse/balancing-report-service"
import { WAREHOUSE_SKU_ORDER, formatStockQty } from "@/lib/warehouse/stockUnits"

const MONTH_NAMES_UPPER = [
  "JANUARY",
  "FEBRUARY",
  "MARCH",
  "APRIL",
  "MAY",
  "JUNE",
  "JULY",
  "AUGUST",
  "SEPTEMBER",
  "OCTOBER",
  "NOVEMBER",
  "DECEMBER",
]

const MONTH_SHORT = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
]

function formatDDMMYYYY(dateISO: string): string {
  const [y, m, d] = dateISO.split("-")
  return y && m && d ? `${d}/${m}/${y}` : dateISO
}

export async function GET(request: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }
    if (!hasAnyModule(access, ["WAREHOUSE"])) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 })
    }

    const { searchParams } = new URL(request.url)
    const now = new Date()
    const month = Math.min(12, Math.max(1, Number(searchParams.get("month")) || now.getMonth() + 1))
    const year = Math.min(2035, Math.max(2020, Number(searchParams.get("year")) || now.getFullYear()))
    const sku = searchParams.get("sku") || "ALL"
    const batchSearch = searchParams.get("batch") || ""

    const report = await getStockBalancingReport({ month, year, sku, batchSearch })

    const wb = new ExcelJS.Workbook()
    wb.creator = "Bubbles O2 All-in-One Warehouse System"
    wb.created = new Date()

    // =========================================================================
    // TAB 1: Side-by-Side IN / OUT Movement Sheet (Matches REPORT BALANCING STOCK)
    // =========================================================================
    const tab1Name = `${MONTH_SHORT[month - 1]} ${String(year).slice(-2)}`
    const ws1 = wb.addWorksheet(tab1Name, {
      views: [{ state: "frozen", ySplit: 2 }],
    })

    // Row 1: Title Banner
    ws1.mergeCells("A1:H1")
    ws1.getCell("A1").value = `MOVEMENT OF ${MONTH_NAMES_UPPER[month - 1]} ${year} — STOCK IN (PRODUCTION & RETURNS)`
    ws1.getCell("A1").font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } }
    ws1.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF065F46" } }
    ws1.getCell("A1").alignment = { horizontal: "center", vertical: "middle" }

    ws1.mergeCells("J1:S1")
    ws1.getCell("J1").value = `MOVEMENT OF ${MONTH_NAMES_UPPER[month - 1]} ${year} — STOCK OUT (DISPATCHES & NON-SO)`
    ws1.getCell("J1").font = { bold: true, size: 12, color: { argb: "FFFFFFFF" } }
    ws1.getCell("J1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }
    ws1.getCell("J1").alignment = { horizontal: "center", vertical: "middle" }
    ws1.getRow(1).height = 24

    // Row 2: Column Headers
    const headers = [
      "DATE",
      "BATCH NO",
      "425x24",
      "800x20",
      "800x12",
      "425X6",
      "REMARKS",
      "STATUS",
      "", // Col I separator
      "DATE",
      "BATCH NO",
      "425x24",
      "800x20",
      "800x12",
      "425X6",
      "NO PLATE",
      "REMARKS",
      "DELIVERY TYPE",
      "STATUS",
    ]
    const headerRow = ws1.addRow(headers)
    headerRow.height = 22
    headerRow.eachCell((cell, colNumber) => {
      if (colNumber === 9) return
      cell.font = { bold: true, size: 10, color: { argb: "FF0F172A" } }
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: colNumber <= 8 ? "FFD1FAE5" : "FFDBEAFE" },
      }
      cell.alignment = { horizontal: "center", vertical: "middle" }
      cell.border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "medium" },
        right: { style: "thin" },
      }
    })

    const maxRows = Math.max(report.inMovements.length, report.outMovements.length)
    for (let i = 0; i < maxRows; i++) {
      const inRow = report.inMovements[i]
      const outRow = report.outMovements[i]

      const skuCellVal = (row: typeof inRow, targetSku: string) => {
        if (!row || row.sku !== targetSku) return ""
        return formatExactBottlesAsExcelCell(row.sku, row.totalBottles)
      }

      const dataRow = ws1.addRow([
        inRow ? formatDDMMYYYY(inRow.dateISO) : "",
        inRow ? inRow.batchNumber : "",
        skuCellVal(inRow, "p425_24"),
        skuCellVal(inRow, "p800_20"),
        skuCellVal(inRow, "p800_12"),
        skuCellVal(inRow, "p425_6"),
        inRow ? inRow.remarks : "",
        inRow ? "IN" : "",
        "",
        outRow ? formatDDMMYYYY(outRow.dateISO) : "",
        outRow ? outRow.batchNumber : "",
        skuCellVal(outRow, "p425_24"),
        skuCellVal(outRow, "p800_20"),
        skuCellVal(outRow, "p800_12"),
        skuCellVal(outRow, "p425_6"),
        outRow ? outRow.vehicleNo : "",
        outRow ? outRow.remarks : "",
        outRow ? outRow.deliveryType : "",
        outRow ? "OUT" : "",
      ])

      dataRow.eachCell((cell, colNumber) => {
        if (colNumber === 9) return
        cell.font = { size: 10 }
        cell.border = {
          top: { style: "hair", color: { argb: "FFCBD5E1" } },
          left: { style: "thin", color: { argb: "FFE2E8F0" } },
          bottom: { style: "hair", color: { argb: "FFCBD5E1" } },
          right: { style: "thin", color: { argb: "FFE2E8F0" } },
        }
        if ([1, 2, 8, 10, 11, 16, 18, 19].includes(colNumber)) {
          cell.alignment = { horizontal: "center", vertical: "middle" }
        } else if ([3, 4, 5, 6, 12, 13, 14, 15].includes(colNumber)) {
          cell.alignment = { horizontal: "right", vertical: "middle" }
        }
      })
    }

    // Exact Totals Row (exact Carton + Loose Bottle totals from DB, never broken by text loose cells)
    const skuInTotals = new Map<string, number>()
    const skuOutTotals = new Map<string, number>()
    for (const s of WAREHOUSE_SKU_ORDER) {
      skuInTotals.set(s, 0)
      skuOutTotals.set(s, 0)
    }
    for (const r of report.inMovements) {
      skuInTotals.set(r.sku, (skuInTotals.get(r.sku) || 0) + r.totalBottles)
    }
    for (const r of report.outMovements) {
      skuOutTotals.set(r.sku, (skuOutTotals.get(r.sku) || 0) + r.totalBottles)
    }

    const totalRow = ws1.addRow([
      "TOTAL IN",
      `${report.inMovements.length} rows`,
      formatExactBottlesAsExcelCell("p425_24", skuInTotals.get("p425_24") || 0) || 0,
      formatExactBottlesAsExcelCell("p800_20", skuInTotals.get("p800_20") || 0) || 0,
      formatExactBottlesAsExcelCell("p800_12", skuInTotals.get("p800_12") || 0) || 0,
      formatExactBottlesAsExcelCell("p425_6", skuInTotals.get("p425_6") || 0) || 0,
      "",
      "IN",
      "",
      "TOTAL OUT",
      `${report.outMovements.length} rows`,
      formatExactBottlesAsExcelCell("p425_24", skuOutTotals.get("p425_24") || 0) || 0,
      formatExactBottlesAsExcelCell("p800_20", skuOutTotals.get("p800_20") || 0) || 0,
      formatExactBottlesAsExcelCell("p800_12", skuOutTotals.get("p800_12") || 0) || 0,
      formatExactBottlesAsExcelCell("p425_6", skuOutTotals.get("p425_6") || 0) || 0,
      "",
      "",
      "",
      "OUT",
    ])
    totalRow.height = 22
    totalRow.eachCell((cell, colNumber) => {
      if (colNumber === 9) return
      cell.font = { bold: true, size: 10 }
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: colNumber <= 8 ? "FFECFDF5" : "FFEFF6FF" },
      }
      cell.border = { top: { style: "medium" }, bottom: { style: "double" } }
    })

    ws1.columns = [
      { width: 12 }, // A DATE
      { width: 14 }, // B BATCH
      { width: 11 }, // C 425x24
      { width: 11 }, // D 800x20
      { width: 11 }, // E 800x12
      { width: 11 }, // F 425X6
      { width: 24 }, // G REMARKS
      { width: 9 },  // H STATUS
      { width: 3 },  // I GAP
      { width: 12 }, // J DATE
      { width: 14 }, // K BATCH
      { width: 11 }, // L 425x24
      { width: 11 }, // M 800x20
      { width: 11 }, // N 800x12
      { width: 11 }, // O 425X6
      { width: 14 }, // P NO PLATE
      { width: 28 }, // Q REMARKS
      { width: 14 }, // R DELIVERY TYPE
      { width: 9 },  // S STATUS
    ]

    // =========================================================================
    // TAB 2: BALANCING SUMMARY (SKU Summary + Detailed Batch Balance)
    // =========================================================================
    const ws2 = wb.addWorksheet("BALANCING SUMMARY", {
      views: [{ state: "frozen", ySplit: 3 }],
    })

    ws2.mergeCells("A1:I1")
    ws2.getCell("A1").value = `WAREHOUSE STOCK BALANCING SUMMARY — ${MONTH_NAMES_UPPER[month - 1]} ${year}`
    ws2.getCell("A1").font = { bold: true, size: 13, color: { argb: "FFFFFFFF" } }
    ws2.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F172A" } }
    ws2.getCell("A1").alignment = { horizontal: "center", vertical: "middle" }
    ws2.getRow(1).height = 26

    ws2.addRow([])
    const skuHeader = ws2.addRow([
      "SKU",
      "PACK SIZE",
      "OPENING BALANCE",
      "TOTAL IN",
      "TOTAL OUT",
      "CLOSING BALANCE",
      "OPENING (BTL)",
      "CLOSING (BTL)",
    ])
    skuHeader.height = 22
    skuHeader.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF065F46" } }
      cell.alignment = { horizontal: "center", vertical: "middle" }
    })

    for (const s of report.skuSummaries) {
      const r = ws2.addRow([
        `${s.shortLabel} (${s.label})`,
        `${s.packSize} btl/ctn`,
        s.openingFormatted,
        s.inFormatted,
        s.outFormatted,
        s.closingFormatted,
        s.openingBottles,
        s.closingBottles,
      ])
      r.eachCell((cell, col) => {
        cell.font = { size: 10, bold: col === 1 || col === 6 }
        cell.border = { bottom: { style: "thin", color: { argb: "FFE2E8F0" } } }
        if (col >= 3) cell.alignment = { horizontal: "right" }
      })
    }

    ws2.addRow([])
    const batchTitleRow = ws2.addRow(["DETAILED BALANCE BY SKU & BATCH NO"])
    batchTitleRow.getCell(1).font = { bold: true, size: 11, color: { argb: "FF0F172A" } }

    const batchHeader = ws2.addRow([
      "SKU",
      "BATCH NO",
      "PRODUCTION DATE",
      "OPENING BALANCE",
      "PRODUCTION IN",
      "RETURN IN",
      "SALES / COURIER OUT",
      "NON-SO OUT",
      "CLOSING BALANCE",
    ])
    batchHeader.height = 22
    batchHeader.eachCell((cell) => {
      cell.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } }
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }
      cell.alignment = { horizontal: "center", vertical: "middle" }
    })

    for (const b of report.batchBalances) {
      const r = ws2.addRow([
        b.skuLabel,
        b.batchNumber,
        b.productionDate,
        b.openingFormatted,
        formatStockQty(b.sku, b.productionInBottles),
        formatStockQty(b.sku, b.returnInBottles),
        formatStockQty(b.sku, b.salesOutBottles),
        formatStockQty(b.sku, b.nonSoOutBottles),
        b.closingFormatted,
      ])
      r.eachCell((cell, col) => {
        cell.font = { size: 10, bold: col === 2 || col === 9 }
        cell.border = { bottom: { style: "hair", color: { argb: "FFCBD5E1" } } }
        if (col >= 4) cell.alignment = { horizontal: "right" }
        if (col === 2 || col === 3) cell.alignment = { horizontal: "center" }
      })
    }

    ws2.columns = [
      { width: 24 },
      { width: 16 },
      { width: 18 },
      { width: 18 },
      { width: 18 },
      { width: 18 },
      { width: 20 },
      { width: 16 },
      { width: 20 },
    ]

    const buffer = await wb.xlsx.writeBuffer()
    const fileName = `REPORT_BALANCING_STOCK_${MONTH_SHORT[month - 1]}_${year}.xlsx`

    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Cache-Control": "no-store",
      },
    })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to generate Excel balancing report."
    console.error("Balancing Excel export error:", error)
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
