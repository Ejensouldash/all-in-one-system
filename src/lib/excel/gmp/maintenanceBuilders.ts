import ExcelJS from "exceljs"
import { prisma } from "@/lib/prisma"
import { normalizePmirMrVerifier } from "@/lib/maintenanceVerifiers"
import {
  addOfficialGmpHeader,
  addTableHeaders,
  addTableRows,
  buildMonthDateRange,
  finalizeGmpSheet,
  fmtCheck,
  fmtDate,
  periodLabel,
  sanitizeSheetName,
  type GmpExportFilter,
  type GmpSheetBuildResult,
} from "./gmpExcelBase"

export async function buildLightingSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceLighting.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.coverageArea,
    r.results,
    r.action || "-",
    r.performedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-02 LIR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Coverage Area", "Results", "Action Taken", "Performed By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "LIGHTING INSPECTION RECORD",
      recNo: "SGMP/02/LIR",
      issueNo: "1/10/2022",
      revNo: "2",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "center", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 26, 18, 28, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildMaintenanceRecordSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceEquipmentRecord.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows: (string | number)[][] = []
  for (const r of records) {
    const acts = Array.isArray(r.activities) ? (r.activities as Record<string, any>[]) : []
    const v800M = normalizePmirMrVerifier(r.verifiedBy800M || (r.signature800M && r.verifiedBy ? r.verifiedBy : "")) || (r.verifiedSig800M ? "Firdaus" : "-")
    const v800N = normalizePmirMrVerifier(r.verifiedBy800N || (r.signature800N && r.verifiedBy ? r.verifiedBy : "")) || (r.verifiedSig800N ? "Firdaus" : "-")
    const v425M = normalizePmirMrVerifier(r.verifiedBy425M || (r.signature425M && r.verifiedBy ? r.verifiedBy : "")) || (r.verifiedSig425M ? "Firdaus" : "-")
    const v425N = normalizePmirMrVerifier(r.verifiedBy425N || (r.signature425N && r.verifiedBy ? r.verifiedBy : "")) || (r.verifiedSig425N ? "Firdaus" : "-")
    const verifiedSummary = [
      v800M !== "-" ? `800M:${v800M}` : null,
      v800N !== "-" ? `800N:${v800N}` : null,
      v425M !== "-" ? `425M:${v425M}` : null,
      v425N !== "-" ? `425N:${v425N}` : null,
    ].filter(Boolean).join(", ") || normalizePmirMrVerifier(r.verifiedBy) || "-"
    const checkedSummary = [
      r.checkedBy800M ? `800M:${r.checkedBy800M}` : null,
      r.checkedBy800N ? `800N:${r.checkedBy800N}` : null,
      r.checkedBy425M ? `425M:${r.checkedBy425M}` : null,
      r.checkedBy425N ? `425N:${r.checkedBy425N}` : null,
    ].filter(Boolean).join(", ") || r.checkedBy || "-"

    if (acts.length === 0) {
      rows.push([fmtDate(r.date), "-", "-", "-", "-", "-", checkedSummary, verifiedSummary, r.remarks || "-"])
    } else {
      for (const a of acts) {
        if (!a.ml800Morning && !a.ml800Night && !a.ml425Morning && !a.ml425Night) continue
        rows.push([
          fmtDate(r.date),
          a.activity || "-",
          a.ml800Morning || "-",
          a.ml800Night || "-",
          a.ml425Morning || "-",
          a.ml425Night || "-",
          checkedSummary,
          verifiedSummary,
          r.remarks || "-",
        ])
      }
    }
  }

  const sheetName = sanitizeSheetName("SGMP-04 MR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "Date", "Maintenance Activity",
    "800ML Morning", "800ML Night", "425ML Morning", "425ML Night",
    "Checked By", "Verified By", "Remarks",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "MAINTENANCE RECORDS",
      recNo: "SGMP/04/MR",
      issueNo: "1/10/2022",
      revNo: "3",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL ROWS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "Date", rowSpan: 2 },
    { label: "Maintenance Activity", rowSpan: 2 },
    { label: "PRODUCTION LINE — 800ML", colSpan: 2 },
    { label: "PRODUCTION LINE — 425ML", colSpan: 2 },
    { label: "Checked By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
    { label: "Remarks", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows, ["center", "left", "center", "center", "center", "center", "left", "left", "left"])
  finalizeGmpSheet(ws, [13, 24, 16, 16, 16, 16, 22, 20, 24], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

const PMIR_MACHINES = [
  { key: "autoScrambler", label: "Auto Scrambler" },
  { key: "threeInOne", label: "3 In 1" },
  { key: "blower", label: "Blower" },
  { key: "label", label: "Label" },
  { key: "printer", label: "Printer" },
  { key: "steamGenerator", label: "Steam Gen." },
  { key: "weighing", label: "Weighing" },
  { key: "sealer", label: "Sealer" },
  { key: "roboticArm", label: "Robotic Arm" },
  { key: "wrapping", label: "Wrapping" },
  { key: "sandFilter", label: "Sand Filter" },
  { key: "carbonFilter", label: "Carbon Filter" },
  { key: "hollowMembrane", label: "Hollow Memb." },
  { key: "uvMachine", label: "UV Machine" },
  { key: "airCompressor", label: "Air Comp." },
  { key: "rawWaterPump", label: "Raw Pump" },
  { key: "rawTank", label: "Raw Tank" },
  { key: "filteredTank", label: "Filt. Tank" },
  { key: "well", label: "Well" },
]

export async function buildPMIRSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenancePreventiveInspection.findMany({
    where: range ? { date: range } : undefined,
    orderBy: [{ date: "asc" }, { time: "asc" }],
  })

  const rows = records.map((r: any) => [
    fmtDate(r.date),
    r.time,
    ...PMIR_MACHINES.map((m) => fmtCheck(r[m.key])),
    r.checkedBy,
    normalizePmirMrVerifier(r.verifiedBy) || (r.verifiedSignature ? "Firdaus" : "-"),
  ])

  const sheetName = sanitizeSheetName("SGMP-03 PMIR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["Date", "Time", ...PMIR_MACHINES.map((m) => m.label), "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "PREVENTIVE MAINTENANCE INSPECTION RECORDS",
      recNo: "SGMP/03/PMIR",
      issueNo: "1/10/2022",
      revNo: "2",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "Date", rowSpan: 2 },
    { label: "Time", rowSpan: 2 },
    { label: "MAINTENANCE ACTIVITY", colSpan: PMIR_MACHINES.length },
    { label: "VERIFICATION", colSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [12, 9, ...Array(PMIR_MACHINES.length).fill(8.5), 16, 14], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

const PMR_MACHINES = [
  { key: "autoScrambler", label: "Auto Scrambler" },
  { key: "threeInOne", label: "3 In 1" },
  { key: "blower", label: "Blower" },
  { key: "label", label: "Label" },
  { key: "laserPrinting", label: "Laser Printing" },
  { key: "weighing", label: "Weighing" },
  { key: "sealer", label: "Sealer" },
  { key: "roboticArm", label: "Robotic Arm" },
  { key: "wrapping", label: "Wrapping" },
  { key: "sandFilter", label: "Sand Filter" },
  { key: "carbonFilter", label: "Carbon Filter" },
  { key: "hollowMembrane", label: "Hollow Memb." },
  { key: "uvMachine", label: "UV Machine" },
  { key: "airCompressor", label: "Air Comp." },
  { key: "rawWaterPump", label: "Raw Pump" },
  { key: "rawTank", label: "Raw Tank" },
  { key: "filteredTank", label: "Filt. Tank" },
]

export async function buildPMRSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenancePreventiveRecord.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r: any) => [
    fmtDate(r.date),
    r.line,
    ...PMR_MACHINES.map((m) => fmtCheck(r[m.key])),
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-03 PMR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["Date", "Line", ...PMR_MACHINES.map((m) => m.label), "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "PREVENTIVE MAINTENANCE RECORDS",
      recNo: "SGMP/03/PMR",
      issueNo: "1/10/2022",
      revNo: "3",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "Date", rowSpan: 2 },
    { label: "Line", rowSpan: 2 },
    { label: "MAINTENANCE ACTIVITY", colSpan: PMR_MACHINES.length },
    { label: "VERIFICATION", colSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [12, 10, ...Array(PMR_MACHINES.length).fill(8.5), 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildFBSRSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceFiltrationBackwash.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.quartzStart || "-",
    r.quartzStop || "-",
    r.carbonStart || "-",
    r.carbonStop || "-",
    r.membraneStart || "-",
    r.membraneStop || "-",
    r.doneBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-19 FBSR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date",
    "Start Time", "Stop Time",
    "Start Time", "Stop Time",
    "Start Time", "Stop Time",
    "Done By", "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "FILTRATION BACKWASH SYSTEM RECORDS",
      recNo: "SGMP/19/FBSR",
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
    { label: "QUARTZ SAND FILTER", colSpan: 2 },
    { label: "ACTIVATED CARBON FILTER", colSpan: 2 },
    { label: "HOLLOW MEMBRANE FILTER", colSpan: 2 },
    { label: "Done By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [6, 13, 13, 13, 13, 13, 13, 13, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

const MER_EQUIP = [
  { key: "autoScrambler", label: "Auto Scrambler" },
  { key: "threeInOne", label: "3 In 1" },
  { key: "blower", label: "Blower" },
  { key: "labeling", label: "Labeling" },
  { key: "printer", label: "Printer" },
  { key: "weighing", label: "Weighing" },
  { key: "sealer", label: "Sealer" },
  { key: "roboticArm", label: "Robotic Arm" },
  { key: "wrapping", label: "Wrapping" },
  { key: "airCompressor", label: "Air Comp." },
  { key: "rawWaterTankPump", label: "Raw Pump" },
  { key: "rawTank", label: "Raw Tank" },
  { key: "filteredTank", label: "Filt. Tank" },
]

export async function buildMERSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceMonitoringEquipment.findMany({
    where: range ? { date: range } : undefined,
    orderBy: [{ date: "asc" }, { line: "asc" }, { shift: "asc" }],
  })

  const rows = records.map((r: any) => [
    fmtDate(r.date),
    r.line,
    r.shift,
    r.inspectionTime,
    ...MER_EQUIP.map((e) => (r[e.key] === "NOT_GOOD" ? "X" : "✓")),
    r.remarks || "-",
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-11 MER", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["Date", "Line", "Shift", "Time", ...MER_EQUIP.map((e) => e.label), "Remarks", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "MONITORING OF EQUIPMENT RECORDS",
      recNo: "SGMP/11/MER",
      issueNo: "1/10/2022",
      revNo: "3",
      effectiveDate: "09/09/2025",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "Date", rowSpan: 2 },
    { label: "Line", rowSpan: 2 },
    { label: "Shift", rowSpan: 2 },
    { label: "Time", rowSpan: 2 },
    { label: "EQUIPMENTS (✓ GOOD / X NOT GOOD)", colSpan: MER_EQUIP.length },
    { label: "Remarks", rowSpan: 2 },
    { label: "VERIFICATION", colSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [12, 15, 7, 9, ...Array(MER_EQUIP.length).fill(8.5), 22, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}
