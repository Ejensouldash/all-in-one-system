import ExcelJS from "exceljs"
import { prisma } from "@/lib/prisma"
import {
  addOfficialGmpHeader,
  addTableHeaders,
  addTableRows,
  buildMonthDateRange,
  finalizeGmpSheet,
  fmtCheck,
  fmtDate,
  fmtDateTime,
  matchesSearch,
  periodLabel,
  sanitizeSheetName,
  type GmpExportFilter,
  type GmpSheetBuildResult,
} from "./gmpExcelBase"

export async function buildProductRecallSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const recalls = await prisma.productRecall.findMany({
    where: range ? { recallDate: range } : undefined,
    include: { items: true },
    orderBy: { recallDate: "desc" },
  })

  const rows: (string | number)[][] = []
  let idx = 1
  for (const r of recalls) {
    if (r.items.length === 0) {
      if (!matchesSearch([r.recallNo, r.reason, r.preparedByName, r.remarks], filter.search)) continue
      rows.push([idx++, fmtDate(r.recallDate), r.recallNo || "-", "-", "-", "-", 0, r.reason || "-", r.preparedByName, r.remarks || "-"])
    } else {
      for (const item of r.items) {
        if (!matchesSearch([r.recallNo, item.customer, item.sku, item.batchNumber, r.reason, r.preparedByName], filter.search)) continue
        rows.push([
          idx++,
          fmtDate(r.recallDate),
          r.recallNo || "-",
          item.customer,
          item.sku,
          item.batchNumber,
          item.quantity,
          r.reason || "-",
          r.preparedByName,
          item.remarks || r.remarks || "-",
        ])
      }
    }
  }

  const sheetName = sanitizeSheetName("SGMP-22 PR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Recall Date", "Recall No", "Customer", "SKU", "Batch Number", "Quantity", "Reason", "Prepared By", "Remarks"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "PRODUCT RECALL RECORD",
      recNo: "SGMP/22/PR",
      issueNo: "1/10/2022",
      revNo: "0",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL ROWS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "center", "left", "center", "center", "right", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 16, 26, 16, 18, 12, 26, 18, 24], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildRetentionSampleSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.retentionSampleRecord.findMany({
    where: range ? { sampleDateTime: range } : undefined,
    orderBy: { sampleDateTime: "asc" },
  })
  const filtered = records.filter((r) => matchesSearch([r.sku, r.skuLabel, r.batchNo, r.preparedByName, r.verifiedBy, r.remarks], filter.search))

  const rows = filtered.map((r, i) => [
    i + 1,
    fmtDateTime(r.sampleDateTime),
    r.skuLabel || r.sku,
    r.batchNo,
    r.amountSample,
    r.status,
    r.preparedByName,
    r.verifiedBy || "-",
    r.remarks || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-21 RSR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date & Time", "SKU", "Batch No", "Sample Qty", "Status", "Prepared By", "Verified By", "Remarks"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "RETENTION SAMPLE RECORD",
      recNo: "SGMP/21/RSR",
      issueNo: "20/05/2025",
      revNo: "1",
      effectiveDate: "21/09/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "center", "center", "right", "center", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 18, 18, 18, 12, 12, 18, 18, 26], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildFinishedGoodsSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceFinishedGoods.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.qtyDamage425x24,
    r.qtyDamage425x6,
    r.qtyDamage800x12,
    r.qtyDamage800x20,
    r.actionTaken || "-",
    r.remarks || "-",
    r.performedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-21 FIR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "425ML x24", "425ML x6", "800ML x12", "800ML x20", "Action Taken", "Remarks", "Performed By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "FINISHED GOODS INSPECTION RECORD",
      recNo: "SGMP/21/FIR",
      issueNo: "1/10/2022",
      revNo: "2",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "Quantity Damage (Ctn/Pcs)", colSpan: 4 },
    { label: "Action Taken", rowSpan: 2 },
    { label: "Remarks", rowSpan: 2 },
    { label: "Performed By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "right", "right", "right", "right", "left", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 12, 12, 12, 12, 24, 24, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildChemicalControlSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceChemical.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.chemicalCode,
    r.timeTaken,
    r.takenBy,
    r.timeReturn || "-",
    r.returnBy || "-",
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-17 CCR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Chemical Code", "Time Taken", "Taken By", "Time Return", "Return By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "CHEMICAL CONTROL RECORDS",
      recNo: "SGMP/17/CCR",
      issueNo: "1/10/2022",
      revNo: "4",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "center", "center", "left", "center", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 20, 14, 20, 14, 20, 20], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildDQIPSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceDQIP.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows: (string | number)[][] = []
  let idx = 1
  const flattenEntry = (val: unknown): string => {
    if (val === null || val === undefined) return "-"
    if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") return String(val)
    if (Array.isArray(val)) return val.map(flattenEntry).join("; ")
    if (typeof val === "object") {
      return Object.entries(val as Record<string, unknown>)
        .filter(([, v]) => v !== null && v !== undefined && v !== "")
        .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`)
        .join(", ") || "-"
    }
    return String(val)
  }

  for (const r of records) {
    const e = (r.entries && typeof r.entries === "object" ? r.entries : {}) as Record<string, unknown>
    rows.push([
      idx++,
      fmtDate(r.date),
      flattenEntry(e.cap1881),
      flattenEntry(e.emptyBottle425),
      flattenEntry(e.emptyBottle800),
      flattenEntry(e.filledBottle425),
      flattenEntry(e.filledBottle800),
      flattenEntry(e.taste),
      flattenEntry(e.smell),
      flattenEntry(e.particle),
      r.checkedBy,
      r.verifiedBy || "-",
    ])
  }

  const sheetName = sanitizeSheetName("SGMP-18 DQIP", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date", "Cap 1881", "Empty Bottle 425ml", "Empty Bottle 800ml",
    "Filled Bottle 425ml", "Filled Bottle 800ml", "Taste", "Smell", "Particle",
    "Checked By", "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "DAILY QUALITY IN-PROCESS RECORDS",
      recNo: "SGMP/18/DQIP",
      issueNo: "1/10/2022",
      revNo: "2",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "left", "left", "left", "left", "center", "center", "center", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 20, 20, 20, 20, 20, 14, 14, 14, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildQCDRSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceQCDR.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows: (string | number)[][] = []
  let idx = 1
  for (const r of records) {
    const items = Array.isArray(r.rows) ? (r.rows as Record<string, any>[]) : []
    if (items.length === 0) {
      rows.push([idx++, fmtDate(r.date), "-", "-", "-", "-", r.checkedBy, r.verifiedBy || "-"])
    } else {
      for (const item of items) {
        rows.push([
          idx++,
          fmtDate(r.date),
          item.description || "-",
          item.results || "-",
          item.conclusion || "-",
          item.correctiveAction || "-",
          r.checkedBy,
          r.verifiedBy || "-",
        ])
      }
    }
  }

  const sheetName = sanitizeSheetName("SGMP-18 QCDR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Description", "Results", "Conclusion", "Corrective Action", "Prepared By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "QUALITY CONTROL DAILY REPORTS",
      recNo: "SGMP/18/QCDR",
      issueNo: "1/10/2022",
      revNo: "1",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL ROWS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "left", "left", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 28, 24, 22, 24, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildPCSSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenancePestControlSchedule.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.companyName,
    r.servicedBy,
    r.remark || "-",
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-06 PCS", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date of Service", "Company Name", "Serviced By", "Remark", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "PEST CONTROL SCHEDULE",
      recNo: "SGMP/06/PCS",
      issueNo: "1/10/2022",
      revNo: "1",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 16, 28, 22, 32, 20], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildPCDMSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenancePestControlDaily.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r: any, i) => [
    i + 1,
    fmtDate(r.date),
    ...Array.from({ length: 18 }, (_, s) => fmtCheck(r[`station${s + 1}`])),
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-06 PCDM", wb)
  const ws = wb.addWorksheet(sheetName)
  const leafHeaders = [
    "No", "Date",
    ...Array.from({ length: 14 }, (_, i) => `P${i + 1}`),
    ...Array.from({ length: 4 }, (_, i) => `G${i + 1}`),
    "Checked By", "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "PEST CONTROL DAILY MONITORING RECORDS",
      recNo: "SGMP/06/PCDM",
      issueNo: "1/10/2022",
      revNo: "1",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    leafHeaders.length
  )
  const dataStart = addTableHeaders(ws, tableStart, leafHeaders, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "EXBS STATIONS (P1 - P14)", colSpan: 14 },
    { label: "TRBS STATIONS (G1 - G4)", colSpan: 4 },
    { label: "Checked By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, leafHeaders.length, rows)
  finalizeGmpSheet(ws, [5, 12, ...Array(18).fill(5.5), 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildFTDMSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceFlyTrapDaily.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    fmtCheck(r.station1),
    fmtCheck(r.station2),
    fmtCheck(r.station3),
    fmtCheck(r.station4),
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-06 FTDM", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Station 1", "Station 2", "Station 3", "Station 4", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "FLY TRAP DAILY MONITORING RECORDS",
      recNo: "SGMP/06/FTDM",
      issueNo: "1/10/2022",
      revNo: "1",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "FLY TRAP STATIONS", colSpan: 4 },
    { label: "Checked By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [6, 14, 14, 14, 14, 14, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildFPIRSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceFPIR.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows: (string | number)[][] = []
  let idx = 1
  for (const r of records) {
    const items = Array.isArray(r.rows) ? (r.rows as Record<string, any>[]) : []
    if (items.length === 0) {
      rows.push([idx++, fmtDate(r.date), "-", "-", "-", "-", "-", "-", "-", r.remarks || "-", r.checkedBy, r.verifiedBy || "-"])
    } else {
      for (const item of items) {
        rows.push([
          idx++,
          fmtDate(r.date),
          item.line || "-",
          item.sku || "-",
          item.time || "-",
          item.weightKg ?? "-",
          item.boxSealing || "-",
          item.batchNumber || "-",
          item.pallet || "-",
          r.remarks || "-",
          r.checkedBy,
          r.verifiedBy || "-",
        ])
      }
    }
  }

  const sheetName = sanitizeSheetName("SGMP-18 FPIR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Line", "SKU", "Time", "Weight (Kg)", "Box Sealing", "Batch Number", "Pallet", "Remarks", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "FINISHED PRODUCT INSPECTION RECORD",
      recNo: "SGMP/18/FPIR",
      issueNo: "10/04/2025",
      revNo: "1",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL ROWS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "Line", rowSpan: 2 },
    { label: "SKU", rowSpan: 2 },
    { label: "Time", rowSpan: 2 },
    { label: "Weight (Kg)", rowSpan: 2 },
    { label: "CONDITIONS", colSpan: 3 },
    { label: "Remarks", rowSpan: 2 },
    { label: "Checked By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "center", "center", "center", "right", "center", "center", "center", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 12, 16, 10, 12, 14, 16, 14, 22, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildWQTRSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceWQTR.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows: (string | number)[][] = []
  let idx = 1
  for (const r of records) {
    const items = Array.isArray(r.rows) ? (r.rows as Record<string, any>[]) : []
    if (items.length === 0) {
      rows.push([idx++, fmtDate(r.date), "-", "-", "-", "-", "-", "-", "-", r.checkedBy, r.verifiedBy || "-"])
    } else {
      for (const item of items) {
        rows.push([
          idx++,
          fmtDate(r.date),
          item.time || "-",
          item.phUnfiltered ?? "-",
          item.phFiltered ?? "-",
          item.tdsUnfiltered ?? "-",
          item.tdsFiltered ?? "-",
          item.turbidity ?? "-",
          item.colour ?? "-",
          r.checkedBy,
          r.verifiedBy || "-",
        ])
      }
    }
  }

  const sheetName = sanitizeSheetName("SGMP-18 WQTR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Time", "pH Unfiltered", "pH Filtered", "TDS Unfiltered", "TDS Filtered", "Turbidity", "Colour", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "WATER QUALITY TESTING RECORD",
      recNo: "SGMP/18/WQTR",
      issueNo: "20/05/2025",
      revNo: "1",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL ROWS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "Time", rowSpan: 2 },
    { label: "pH", colSpan: 2 },
    { label: "TDS (ppm)", colSpan: 2 },
    { label: "Turbidity", rowSpan: 2 },
    { label: "Colour", rowSpan: 2 },
    { label: "Checked By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [6, 13, 10, 14, 14, 14, 14, 14, 14, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildSEFSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await (prisma as any).maintenanceSEF.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows: (string | number)[][] = []
  let idx = 1
  for (const r of records) {
    const batches = Array.isArray(r.batches) ? (r.batches as Record<string, any>[]) : []
    if (batches.length === 0) {
      rows.push([idx++, fmtDate(r.date), "-", "-", "-", "-", "-", "-", "-", r.remarks || "-", r.checkedBy, r.verifiedBy || "-"])
    } else {
      for (const b of batches) {
        const samples = Array.isArray(b.samples) ? b.samples : []
        const sampleSummary =
          samples.length > 0
            ? samples
                .map((s: any) => `#${s.sampleNo}: ${s.appearance || "-"}/${s.odour || "-"}/${s.taste || "-"}`)
                .join("; ")
            : "-"
        rows.push([
          idx++,
          fmtDate(r.date),
          b.batchNo || "-",
          b.productSize || b.product || b.sku || "-",
          b.sampleQuantity || "-",
          b.hold72HoursCompleted ? "YES" : "NO",
          sampleSummary,
          b.overallResult || "-",
          b.action || "-",
          r.remarks || "-",
          r.checkedBy,
          r.verifiedBy || "-",
        ])
      }
    }
  }

  const sheetName = sanitizeSheetName("SGMP-06 SEF", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date", "Batch No.", "Product / Size", "Sample Qty", "72h Hold Done",
    "Samples (Appearance/Odour/Taste)", "Overall Result", "Action", "Remarks", "Evaluated By", "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "SENSORY EVALUATION FORM",
      recNo: "SGMP/06/SEF",
      issueNo: "2/10/2026",
      revNo: "1",
      effectiveDate: "2/10/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL ROWS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "center", "center", "center", "center", "left", "center", "center", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 18, 16, 12, 13, 34, 15, 22, 22, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}
