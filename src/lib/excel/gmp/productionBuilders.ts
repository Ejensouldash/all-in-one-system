import ExcelJS from "exceljs"
import { prisma } from "@/lib/prisma"
import {
  getResolvedDfgdrDays,
  getResolvedDailyStfRecords,
} from "@/lib/gmp/finishedGoodsDistribution"
import {
  formatIsoToDisplayDate,
} from "@/lib/gmp/finishedGoodsDistributionTypes"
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

const CLEANING_META: Record<string, { label: string; recNo: string; revNo: string; effectiveDate: string }> = {
  "meeting-changing": { label: "Meeting & Changing Area", recNo: "SGMP/05/CMCA", revNo: "3", effectiveDate: "1/7/2026" },
  "filtration-uv": { label: "Filtration & UV System Area", recNo: "SGMP/05/FUVS", revNo: "3", effectiveDate: "1/7/2026" },
  labelling: { label: "Labelling Area", recNo: "SGMP/05/CIL", revNo: "4", effectiveDate: "1/7/2026" },
  "raw-material": { label: "Raw Material Area", recNo: "SGMP/05/CIRMA", revNo: "0", effectiveDate: "1/7/2026" },
  packing: { label: "Packing Area", recNo: "SGMP/05/CIP", revNo: "3", effectiveDate: "1/7/2026" },
  "machine-3in1": { label: "3 In 1 Machine Area", recNo: "SGMP/05/CIM", revNo: "3", effectiveDate: "1/7/2026" },
  finishing: { label: "Finishing Area", recNo: "SGMP/05/CIFA", revNo: "3", effectiveDate: "1/7/2026" },
  "blower-buffer": { label: "Blower & Buffer Area", recNo: "SGMP/05/CIBBA", revNo: "0", effectiveDate: "1/7/2026" },
  "auto-scrambler": { label: "Auto Scrambler Area", recNo: "SGMP/05/CIAS", revNo: "3", effectiveDate: "1/7/2026" },
}

export async function buildWasteManagementSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceWasteManagement.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.line || "-",
    r.shift || "-",
    r.recyclePlasticBottle || "-",
    r.recycleCap || "-",
    r.recycleCartonBox || "-",
    r.recycleLabel || "-",
    r.recycleOthers || "-",
    r.disposalPlasticBottle || "-",
    r.disposalCap || "-",
    r.disposalCartonBox || "-",
    r.disposalLabel || "-",
    r.disposalOthers || "-",
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-07 WMDR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date", "Line", "Shift",
    "Plastic Bottle", "Cap", "Carton Box", "Label", "Others",
    "Plastic Bottle", "Cap", "Carton Box", "Label", "Others",
    "Checked By", "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "WASTE MANAGEMENT DISPOSAL RECORDS",
      recNo: "SGMP/07/WMDR",
      issueNo: "1/10/2022",
      revNo: "3",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "Line", rowSpan: 2 },
    { label: "Shift", rowSpan: 2 },
    { label: "METHOD OF DISPOSAL — RECYCLE", colSpan: 5 },
    { label: "METHOD OF DISPOSAL — DISPOSAL", colSpan: 5 },
    { label: "Checked By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [5, 12, 10, 10, 12, 10, 12, 10, 12, 12, 10, 12, 10, 12, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildWasteDisposalSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceWasteDisposal.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.line || "-",
    r.inspectionTime,
    fmtCheck(r.feederArea),
    fmtCheck(r.labelArea),
    fmtCheck(r.fillingArea),
    fmtCheck(r.packagingArea),
    fmtCheck(r.changingRoom),
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-07 WDIR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Line", "Inspection Time", "Feeder Area", "Label Area", "Filling Area", "Packaging Area", "Changing Room", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "WASTE DISPOSAL INSPECTION RECORDS",
      recNo: "SGMP/07/WDIR",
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
    { label: "Line", rowSpan: 2 },
    { label: "Inspection Time", rowSpan: 2 },
    { label: "WASTE DISPOSAL AREA", colSpan: 5 },
    { label: "Checked By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [6, 13, 12, 15, 13, 13, 13, 15, 15, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildFoodHandlerSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceFoodHandler.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.employeeName,
    fmtCheck(r.hairnet),
    fmtCheck(r.facemask),
    fmtCheck(r.cleanUniform),
    fmtCheck(r.shoes),
    fmtCheck(r.glove),
    fmtCheck(r.fingernails),
    fmtCheck(r.noJewellery),
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-09 FHDIR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Name of Employee", "Hairnet", "Facemask", "Clean Uniform", "Shoes", "Glove", "Fingernails", "No Jewellery", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "FOOD HANDLER DAILY INSPECTION RECORDS",
      recNo: "SGMP/09/FHDIR",
      issueNo: "1/10/2022",
      revNo: "4",
      effectiveDate: "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "center", "center", "center", "center", "center", "center", "center", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 24, 11, 11, 14, 10, 10, 12, 13, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildCleaningSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const where: any = {}
  if (range) where.date = range
  if (filter.area && CLEANING_META[filter.area]) {
    where.section = filter.area
  }
  const records = await prisma.maintenanceCleaning.findMany({
    where,
    orderBy: [{ date: "asc" }, { section: "asc" }, { shift: "asc" }],
  })

  const areaMeta = filter.area && CLEANING_META[filter.area] ? CLEANING_META[filter.area] : null
  const rows = records.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    CLEANING_META[r.section]?.label || r.section,
    r.line || "-",
    r.shift,
    r.floorOk ? `✓${r.floorCleaner ? ` (${r.floorCleaner})` : ""}` : "✗",
    r.platformOk ? `✓${r.platformCleaner ? ` (${r.platformCleaner})` : ""}` : "-",
    r.machineOk ? `✓${r.machineCleaner ? ` (${r.machineCleaner})` : ""}` : "-",
    r.trashOk ? `✓${r.trashCleaner ? ` (${r.trashCleaner})` : ""}` : "-",
    r.mirrorOk ? `✓${r.mirrorCleaner ? ` (${r.mirrorCleaner})` : ""}` : "-",
    r.ceilingOk ? `✓${r.ceilingCleaner ? ` (${r.ceilingCleaner})` : ""}` : "-",
    r.shutterOk ? `✓${r.shutterCleaner ? ` (${r.shutterCleaner})` : ""}` : "-",
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName(areaMeta ? areaMeta.recNo.replace(/\//g, "-") : "SGMP-05 Cleaning", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date", "Section / Area", "Line", "Shift",
    "Floor", "Platform", "Machine / Tank", "Trash Bin", "Mirror / Door", "Ceiling / Wall", "Shutterdoor",
    "Checked By", "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: areaMeta ? `CLEANING INSPECTION RECORD — ${areaMeta.label.toUpperCase()}` : "CLEANING & SANITIZATION INSPECTION RECORDS (ALL 9 AREAS)",
      recNo: areaMeta ? areaMeta.recNo : "SGMP/05",
      issueNo: "1/10/2022",
      revNo: areaMeta ? areaMeta.revNo : "3",
      effectiveDate: areaMeta ? areaMeta.effectiveDate : "1/7/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "Section / Area", rowSpan: 2 },
    { label: "Line", rowSpan: 2 },
    { label: "Shift", rowSpan: 2 },
    { label: "CLEANING TASKS (STATUS & CLEANER)", colSpan: 7 },
    { label: "Checked By", rowSpan: 2 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "center", "center", "center", "center", "center", "center", "center", "center", "center", "left", "left"])
  finalizeGmpSheet(ws, [5, 12, 24, 10, 8, 16, 14, 16, 14, 14, 14, 14, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildCIPSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceCIP.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const rows = records.map((r, i) => {
    const checklist = Array.isArray(r.checklist) ? (r.checklist as any[]) : []
    const doneCount = checklist.filter((c) => c?.done).length
    const params = (r.parameters && typeof r.parameters === "object" ? r.parameters : {}) as any
    const chemNames = Array.isArray(params.chemicalNames) ? params.chemicalNames.filter(Boolean).join(", ") : "-"
    const chemConc = Array.isArray(params.chemicalConcentrations) ? params.chemicalConcentrations.filter(Boolean).join(", ") : "-"
    const temps = Array.isArray(params.waterTemperatures) ? params.waterTemperatures.filter(Boolean).join(", ") : "-"
    const times = Array.isArray(params.circulationTimes) ? params.circulationTimes.filter(Boolean).join(", ") : "-"
    const qcList = Array.isArray(r.qcVerification) ? (r.qcVerification as any[]) : []
    const qcSummary = qcList
      .map((q) => `${q.inspection || q.no}: ${q.actualResult || "-"} (${q.status || "PENDING"})`)
      .join("; ") || "-"

    return [
      i + 1,
      fmtDate(r.date),
      r.equipment,
      r.productionLine,
      `${r.cleaningStartTime} - ${r.cleaningEndTime}`,
      `${doneCount}/${checklist.length} Done`,
      chemNames || "-",
      chemConc || "-",
      temps || "-",
      times || "-",
      qcSummary,
      r.overallQcResult || "PENDING",
      r.cleanedBy,
      r.checkedBy || "-",
      r.verifiedBy || "-",
    ]
  })

  const sheetName = sanitizeSheetName("SGMP-05 CIP", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date", "Equipment", "Line", "Time (Start - End)",
    "10-Step Checklist", "Chemicals", "Concentrations", "Water Temp (°C)", "Circulation (min)",
    "QC Verification Details", "Overall QC", "Cleaned By", "Checked By (Sup.)", "Approved By (QA/QC)",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "CIP CLEANING RECORD",
      recNo: "SGMP/05/CIP",
      issueNo: "6/10/2026",
      revNo: "0",
      effectiveDate: "6/10/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "GENERAL INFO", colSpan: 3 },
    { label: "CHECKLIST", colSpan: 1 },
    { label: "CLEANING PARAMETERS (4 CHEMICALS)", colSpan: 4 },
    { label: "FINAL QC VERIFICATION", colSpan: 2 },
    { label: "FINAL APPROVAL", colSpan: 3 },
  ])
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "center", "center", "center", "left", "left", "left", "left", "left", "center", "left", "left", "left"])
  finalizeGmpSheet(ws, [5, 12, 20, 14, 16, 14, 24, 18, 16, 16, 32, 12, 16, 16, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildLFCRSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionLightingFixture.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })
  const filtered = records.filter((r) => matchesSearch([r.cleaningLocation, r.activityPerformed, r.condition, r.supervisedBy, r.checkedBy], filter.search))

  const rows = filtered.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.cleaningLocation,
    r.activityPerformed,
    r.condition,
    r.nextCourseOfAction || "-",
    r.supervisedBy,
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-08 LFCR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Cleaning Location", "Activity Performed", "Condition", "Next Course of Action", "Supervised By", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "LIGHTING FIXTURES CLEANING RECORDS",
      recNo: "SGMP/08/LFCR",
      issueNo: "1/10/2022",
      revNo: "2",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "left", "center", "left", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 24, 26, 14, 24, 18, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

async function buildMonthlyMaterialLogSheet(
  wb: ExcelJS.Workbook,
  filter: GmpExportFilter,
  opts: {
    sheetTitle: string
    title: string
    recNo: string
    conditionHeader: string
    rows: (string | number)[][]
  }
): Promise<GmpSheetBuildResult> {
  const sheetName = sanitizeSheetName(opts.sheetTitle, wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Inspection Month", "Inspection Area", opts.conditionHeader, "Remarks", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: opts.title,
      recNo: opts.recNo,
      issueNo: "1/10/2022",
      revNo: "2",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${opts.rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, opts.rows, ["center", "center", "left", "left", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 18, 26, 26, 28, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: opts.rows.length }
}

async function buildMonthlyMaterialBreakageSheet(
  wb: ExcelJS.Workbook,
  filter: GmpExportFilter,
  opts: {
    sheetTitle: string
    title: string
    recNo: string
    rows: (string | number)[][]
  }
): Promise<GmpSheetBuildResult> {
  const sheetName = sanitizeSheetName(opts.sheetTitle, wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Inspection Month", "Area of Interest", "Caused By", "Next Course of Action", "Remarks", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: opts.title,
      recNo: opts.recNo,
      issueNo: "1/10/2022",
      revNo: "2",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${opts.rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, opts.rows, ["center", "center", "left", "left", "left", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 18, 24, 24, 26, 24, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: opts.rows.length }
}

export async function buildMGLSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter) {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionGlassLog.findMany({ where: range ? { createdAt: range } : undefined, orderBy: { createdAt: "asc" } })
  const filtered = records.filter((r) => matchesSearch([r.inspectionMonth, r.inspectionArea, r.conditionOfGlass, r.remarks, r.checkedBy], filter.search))
  return buildMonthlyMaterialLogSheet(wb, filter, {
    sheetTitle: "SGMP-12 MGL",
    title: "MONTHLY GLASS LOG RECORDS",
    recNo: "SGMP/12/MGL",
    conditionHeader: "Condition of Glass",
    rows: filtered.map((r, i) => [i + 1, r.inspectionMonth, r.inspectionArea, r.conditionOfGlass, r.remarks || "-", r.checkedBy, r.verifiedBy || "-"]),
  })
}

export async function buildMGBSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter) {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionGlassBreakage.findMany({ where: range ? { createdAt: range } : undefined, orderBy: { createdAt: "asc" } })
  const filtered = records.filter((r) => matchesSearch([r.inspectionMonth, r.areaOfInterest, r.causedBy, r.nextCourseOfAction, r.remarks, r.checkedBy], filter.search))
  return buildMonthlyMaterialBreakageSheet(wb, filter, {
    sheetTitle: "SGMP-12 MGB",
    title: "MONTHLY GLASS BREAKAGE RECORDS",
    recNo: "SGMP/12/MGB",
    rows: filtered.map((r, i) => [i + 1, r.inspectionMonth, r.areaOfInterest, r.causedBy, r.nextCourseOfAction || "-", r.remarks || "-", r.checkedBy, r.verifiedBy || "-"]),
  })
}

export async function buildMWLSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter) {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionWoodLog.findMany({ where: range ? { createdAt: range } : undefined, orderBy: { createdAt: "asc" } })
  const filtered = records.filter((r) => matchesSearch([r.inspectionMonth, r.inspectionArea, r.conditionOfWood, r.remarks, r.checkedBy], filter.search))
  return buildMonthlyMaterialLogSheet(wb, filter, {
    sheetTitle: "SGMP-13 MWL",
    title: "MONTHLY WOOD LOG RECORDS",
    recNo: "SGMP/13/MWL",
    conditionHeader: "Condition of Wood",
    rows: filtered.map((r, i) => [i + 1, r.inspectionMonth, r.inspectionArea, r.conditionOfWood, r.remarks || "-", r.checkedBy, r.verifiedBy || "-"]),
  })
}

export async function buildMWBSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter) {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionWoodBreakage.findMany({ where: range ? { createdAt: range } : undefined, orderBy: { createdAt: "asc" } })
  const filtered = records.filter((r) => matchesSearch([r.inspectionMonth, r.areaOfInterest, r.causedBy, r.nextCourseOfAction, r.remarks, r.checkedBy], filter.search))
  return buildMonthlyMaterialBreakageSheet(wb, filter, {
    sheetTitle: "SGMP-13 MWB",
    title: "MONTHLY WOOD BREAKAGE RECORDS",
    recNo: "SGMP/13/MWB",
    rows: filtered.map((r, i) => [i + 1, r.inspectionMonth, r.areaOfInterest, r.causedBy, r.nextCourseOfAction || "-", r.remarks || "-", r.checkedBy, r.verifiedBy || "-"]),
  })
}

export async function buildMPLSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter) {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionPlasticLog.findMany({ where: range ? { createdAt: range } : undefined, orderBy: { createdAt: "asc" } })
  const filtered = records.filter((r) => matchesSearch([r.inspectionMonth, r.inspectionArea, r.conditionOfPlastic, r.remarks, r.checkedBy], filter.search))
  return buildMonthlyMaterialLogSheet(wb, filter, {
    sheetTitle: "SGMP-13 MPL",
    title: "MONTHLY PLASTIC LOG RECORDS",
    recNo: "SGMP/13/MPL",
    conditionHeader: "Condition of Plastic",
    rows: filtered.map((r, i) => [i + 1, r.inspectionMonth, r.inspectionArea, r.conditionOfPlastic, r.remarks || "-", r.checkedBy, r.verifiedBy || "-"]),
  })
}

export async function buildMPBSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter) {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionPlasticBreakage.findMany({ where: range ? { createdAt: range } : undefined, orderBy: { createdAt: "asc" } })
  const filtered = records.filter((r) => matchesSearch([r.inspectionMonth, r.areaOfInterest, r.causedBy, r.nextCourseOfAction, r.remarks, r.checkedBy], filter.search))
  return buildMonthlyMaterialBreakageSheet(wb, filter, {
    sheetTitle: "SGMP-13 MPB",
    title: "MONTHLY PLASTIC BREAKAGE RECORDS",
    recNo: "SGMP/13/MPB",
    rows: filtered.map((r, i) => [i + 1, r.inspectionMonth, r.areaOfInterest, r.causedBy, r.nextCourseOfAction || "-", r.remarks || "-", r.checkedBy, r.verifiedBy || "-"]),
  })
}

export async function buildFUVSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceHazardProcessControl.findMany({
    where: range ? { date: range } : undefined,
    orderBy: [{ date: "asc" }, { shift: "asc" }],
  })

  const rows: (string | number)[][] = []
  for (const r of records) {
    const items = Array.isArray(r.rows) ? (r.rows as Record<string, any>[]) : []
    for (const item of items) {
      if (item?.isOff) {
        rows.push([
          fmtDate(r.date), r.shift, item.time || "-", "OFF",
          ...Array(20).fill("-"),
          item.checkedBy || r.checkedBy,
          item.verifiedBy || r.verifiedBy || "-",
        ])
        continue
      }
      rows.push([
        fmtDate(r.date),
        r.shift,
        item.time || "-",
        item.vfd01 || "-",
        item.vfd02 || "-",
        [item.sp01Ph, item.sp01Status].filter(Boolean).join(" / ") || "-",
        item.cs02 || "-",
        item.pg01 || "-",
        item.pt01 || "-",
        [item.sp02Ph, item.sp02Status].filter(Boolean).join(" / ") || "-",
        [item.sp03Ph, item.sp03Status].filter(Boolean).join(" / ") || "-",
        item.pg02 || "-",
        item.pg03 || "-",
        item.pt02 || "-",
        item.pt03 || "-",
        item.pg04 || "-",
        item.pg05 || "-",
        item.cs01 || "-",
        item.fm01 || "-",
        item.pg06 || "-",
        item.fm02 || "-",
        item.uvIntensity || "-",
        item.operatingHour || "-",
        item.totalRunningDays || "-",
        item.checkedBy || r.checkedBy,
        item.verifiedBy || r.verifiedBy || "-",
      ])
    }
  }

  const sheetName = sanitizeSheetName("SGMP-19 FUV", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "Date", "Shift", "Time", "VFD01", "VFD02", "SP01", "CS02", "PG01", "PT01",
    "SP02", "SP03", "PG02", "PG03", "PT02", "PT03", "PG04", "PG05", "CS01", "FM01",
    "PG06", "FM02", "UV Intensity", "Op. Hour", "Run Days", "Checked By", "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "HAZARD AND PROCESS CONTROL RECORDS",
      recNo: "SGMP/19/FUV",
      issueNo: "1/10/2022",
      revNo: "4",
      effectiveDate: "1/9/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL ROWS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "Date", rowSpan: 2 },
    { label: "Shift", rowSpan: 2 },
    { label: "Time", rowSpan: 2 },
    { label: "PUMPS", colSpan: 2 },
    { label: "SOURCE WATER LINE", colSpan: 4 },
    { label: "SAND & CARBON (CCP1)", colSpan: 3 },
    { label: "PRECISION FILTERS", colSpan: 3 },
    { label: "UF MEMBRANE (CCP1)", colSpan: 6 },
    { label: "UV SYSTEM (CCP2)", colSpan: 3 },
    { label: "VERIFICATION", colSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [11, 8, 8, ...Array(21).fill(9), 14, 14], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildWellFlowrateSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionWellFlowrate.findMany({
    where: range ? { dateTime: range } : undefined,
    orderBy: { dateTime: "asc" },
  })
  const filtered = records.filter((r) => matchesSearch([r.picName, r.remarks], filter.search))

  const rows = filtered.map((r, i) => [
    i + 1,
    fmtDateTime(r.dateTime),
    r.picName,
    r.well2 || "-",
    r.well3 || "-",
    r.well4 || "-",
    r.well7 || "-",
    r.well8 || "-",
    r.well12 || "-",
    r.remarks || "-",
  ])

  const sheetName = sanitizeSheetName("WELL FLOWRATE", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date & Time", "PIC Name", "Well 2", "Well 3", "Well 4", "Well 7", "Well 8", "Well 12", "Remarks"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "WELL FLOWRATE MONITORING REPORT (18L CONTAINER FILLING METHOD)",
      recNo: "WELL-FLOWRATE",
      issueNo: "-",
      revNo: "1",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "center", "center", "center", "center", "center", "center", "left"])
  finalizeGmpSheet(ws, [6, 18, 20, 12, 12, 12, 12, 12, 12, 26], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildUVMachineSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionUVMachineChecklist.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })
  const filtered = records.filter((r) => matchesSearch([r.line1Pic, r.line2Pic, r.verifiedBy, r.line2MachineStatus], filter.search))

  const rows = filtered.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.line1Intensity || "-",
    r.line1OperatingHours || "-",
    r.line1RunningDays || "-",
    r.line1Time || "-",
    r.line1Pic || "-",
    r.line1Remarks || "-",
    r.line2MachineStatus || "-",
    r.line2Time || "-",
    r.line2Pic || "-",
    r.line2Remarks || "-",
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("UV MACHINE 3 IN 1", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date",
    "Intensity", "Op. Hours", "Run Days", "Time", "PIC", "Remarks",
    "Machine Status", "Time", "PIC", "Remarks",
    "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "UV MACHINE 3 IN 1 CHECKLIST REPORT",
      recNo: "UV-3IN1",
      issueNo: "-",
      revNo: "1",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "LINE 1 (800ML) — UV STERILIZER", colSpan: 6 },
    { label: "LINE 2 (425ML) — UV MACHINE", colSpan: 4 },
    { label: "Verified By", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [5, 12, 12, 11, 11, 10, 16, 20, 15, 10, 16, 20, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildWaterQualityROSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionWaterQualityRO.findMany({
    where: range ? { dateTime: range } : undefined,
    orderBy: { dateTime: "asc" },
  })
  const filtered = records.filter((r) => matchesSearch([r.picName, r.remarks, r.ph, r.colour, r.smell], filter.search))

  const rows = filtered.map((r, i) => [
    i + 1,
    fmtDateTime(r.dateTime),
    r.picName,
    r.ph,
    r.turbidity,
    r.colour,
    r.smell,
    r.condBefore ?? "-",
    r.condAfter ?? "-",
    r.condPerformance !== null && r.condPerformance !== undefined ? `${Number(r.condPerformance).toFixed(1)}%` : "-",
    r.uvIntensity || "-",
    r.uvOperatingHours || "-",
    r.uvRunningDays || "-",
    r.remarks || "-",
  ])

  const sheetName = sanitizeSheetName("WATER QUALITY RO", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date & Time", "PIC Name", "pH", "Turbidity", "Colour", "Smell",
    "Cond. Before", "Cond. After", "Performance %",
    "UV Intensity", "UV Op. Hours", "UV Run Days", "Remarks",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "WATER QUALITY TESTING REPORT (RO SYSTEM)",
      recNo: "RO-WQTR",
      issueNo: "-",
      revNo: "1",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date & Time", rowSpan: 2 },
    { label: "PIC Name", rowSpan: 2 },
    { label: "WATER PARAMETERS", colSpan: 4 },
    { label: "CONDUCTIVITY", colSpan: 3 },
    { label: "UV SYSTEM", colSpan: 3 },
    { label: "Remarks", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "center", "center", "center", "center", "right", "right", "right", "center", "center", "center", "left"])
  finalizeGmpSheet(ws, [5, 18, 18, 9, 11, 11, 11, 13, 13, 14, 13, 13, 12, 24], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildStfSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const records = await getResolvedDailyStfRecords({ month: filter.month, year: filter.year })
  const filtered = records.filter((r) =>
    matchesSearch(
      [r.handoverNumber, ...r.handoverNumbers, r.transferTo, r.senderName, r.recipientName, r.remarks],
      filter.search
    )
  )

  const rows: (string | number)[][] = []
  let rowNo = 1
  for (const r of filtered) {
    // Daily form: list the day's handovers so each line traces back to its source.
    const ref = r.dayDate && r.handoverNumbers.length > 0 ? r.handoverNumbers.join(", ") : r.handoverNumber
    for (const skuRow of r.items) {
      if (skuRow.lines.length === 0) continue
      for (const line of skuRow.lines) {
        rows.push([
          rowNo++,
          formatIsoToDisplayDate(r.transferDate),
          r.transferTime || "-",
          ref,
          r.transferTo,
          skuRow.description,
          line.batchNumber || "-",
          line.qty,
          r.senderName,
          r.showSenderStamp ? "STAMPED (BO2SB)" : "-",
          r.recipientName || "-",
          r.showRecipientStamp ? "STAMPED (BOMSB)" : "PENDING",
          r.status,
        ])
      }
    }
  }

  const sheetName = sanitizeSheetName("SGMP-22 STF", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Transfer Date", "Time", "Ref / Handover No", "Transfer To",
    "Description (SKU)", "Product Batch Number", "Quantity (Box)",
    "Sender (BO2SB)", "Sender Stamp", "Recipient (BOMSB)", "Recipient Stamp", "Status",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "STOCK TRANSFER FORM",
      recNo: "SGMP/22/STF",
      issueNo: "1/10/2022",
      revNo: "1",
      effectiveDate: "01/10/2025",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL FORMS: ${filtered.length} | TOTAL LINES: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, [
    "center", "center", "center", "center", "center",
    "left", "center", "right", "left", "center", "left", "center", "center",
  ])
  finalizeGmpSheet(ws, [5, 13, 11, 16, 12, 24, 18, 13, 18, 16, 18, 16, 12], dataStart - 1, true)
  return { sheetName, recordCount: filtered.length }
}

export async function buildDfgdrSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const days = await getResolvedDfgdrDays({ month: filter.month, year: filter.year })

  const rows: (string | number)[][] = []
  let rowNo = 1
  for (const day of days) {
    for (const r of day.rows) {
      if (
        !matchesSearch(
          [r.batchNumber, r.remarks, r.destination, r.internalVehicleNo, r.externalVehicleNo, day.preparedBy, day.verifiedBy],
          filter.search
        )
      ) {
        continue
      }
      rows.push([
        rowNo++,
        formatIsoToDisplayDate(day.distributionDate),
        r.sku === "p425_6" ? "/" : "",
        r.sku === "p425_24" ? "/" : "",
        r.sku === "p800_12" ? "/" : "",
        r.sku === "p800_20" ? "/" : "",
        r.qtyBox,
        r.remarks || "",
        r.batchNumber,
        r.destination || "BOMSB",
        r.internalVehicleNo || "",
        r.externalVehicleNo || "",
        day.preparedBy,
        day.verifiedBy || "Pending",
      ])
    }
  }

  const sheetName = sanitizeSheetName("SGMP-22 DFGDR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Distribution Date",
    "425ml x 6", "425ml x 24", "800ml x 12", "800ml x 20",
    "BOX", "REMARKS", "BATCH NUMBER", "DESTINATION",
    "INTERNAL VEHICLE NO", "EXTERNAL VEHICLE NO",
    "PREPARED BY", "VERIFIED BY",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "DAILY FINISHED GOODS DISTRIBUTION RECORDS",
      recNo: "SGMP/22/DFGDR",
      issueNo: "1/10/22",
      revNo: "1",
      effectiveDate: "12/4/23",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL DAYS: ${days.length} | TOTAL ROWS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers, [
    { label: "No", rowSpan: 2 },
    { label: "Date", rowSpan: 2 },
    { label: "TYPE OF FINISHED GOODS", colSpan: 4 },
    { label: "QUANTITY", colSpan: 2 },
    { label: "BATCH NUMBER", rowSpan: 2 },
    { label: "DESTINATION", rowSpan: 2 },
    { label: "METHOD DISTRIBUTION", colSpan: 2 },
    { label: "PREPARED BY", rowSpan: 2 },
    { label: "VERIFIED BY", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows, [
    "center", "center",
    "center", "center", "center", "center",
    "right", "left", "center", "center",
    "center", "center",
    "left", "left",
  ])
  finalizeGmpSheet(ws, [5, 13, 10, 10, 10, 10, 9, 16, 16, 13, 16, 16, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildCCLRSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionChemicalControlList.findMany({
    where: range ? { date: range } : undefined,
    orderBy: [{ no: "asc" }, { createdAt: "asc" }],
  })

  const filtered = records.filter((r) =>
    matchesSearch(
      [r.chemicalName, r.hazardClassification, r.useInstruction, r.storageLocation, r.responsiblePerson, r.preparedBy],
      filter.search
    )
  )

  const rows = filtered.map((r, i) => [
    r.no ?? i + 1,
    fmtDate(r.date),
    r.chemicalName,
    r.hazardClassification || "-",
    r.useInstruction || "-",
    r.storageLocation || "-",
    r.responsiblePerson || "-",
    r.preparedBy || "-",
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-17 CCLR", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "NO.",
    "DATE",
    "CHEMICAL NAME",
    "HAZARD CLASSIFICATION",
    "USE INSTRUCTION",
    "STORAGE LOCATION",
    "RESPONSIBLE PERSON",
    "PREPARED BY",
    "VERIFIED BY",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "CHEMICAL CONTROL LIST RECORD",
      recNo: "SGMP/17/CCLR",
      issueNo: "1/10/2022",
      revNo: "1",
      effectiveDate: "17/4/2023",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL CHEMICALS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "left", "left", "left", "left", "left", "left", "left"])
  finalizeGmpSheet(ws, [8, 13, 24, 24, 38, 22, 20, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildIEMLSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionInstrumentMasterList.findMany({
    where: range ? { date: range } : undefined,
    orderBy: [{ srNo: "asc" }, { createdAt: "asc" }],
  })

  const filtered = records.filter((r) =>
    matchesSearch(
      [r.instrumentEquipmentName, r.model, r.location, r.qualificationStatus, r.operationCalibrationSop, r.preparedBy],
      filter.search
    )
  )

  const rows = filtered.map((r, i) => [
    r.srNo ?? i + 1,
    fmtDate(r.date),
    r.instrumentEquipmentName,
    r.model || "-",
    r.location || "-",
    r.qualificationStatus || "-",
    r.operationCalibrationSop || "-",
    r.historyCard || "-",
    r.updateExternalCalibrationSchedule || "-",
    r.preparedBy || "-",
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-10 IEML", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "Sr No",
    "Date",
    "Instrument/Equipment Name",
    "Model",
    "Location",
    "Qualification Status",
    "Operation & Calibration SOP",
    "History Card",
    "Update in External Cal. Schedule",
    "Prepared By",
    "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "INSTRUMENT MASTER LIST",
      recNo: "SGMP/10/IEML",
      issueNo: "6/2/2023",
      revNo: "0",
      effectiveDate: "15/2/2023",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL INSTRUMENTS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, [
    "center", "center", "left", "left", "left", "center", "left", "center", "center", "left", "left",
  ])
  finalizeGmpSheet(ws, [8, 13, 28, 18, 18, 18, 26, 16, 22, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildExCSSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.productionExternalCalibrationSchedule.findMany({
    where: range
      ? {
          OR: [
            { calibrationDueDate: range },
            { AND: [{ calibrationDueDate: null }, { date: range }] },
            { date: range },
          ],
        }
      : undefined,
    orderBy: [{ srNo: "asc" }, { createdAt: "asc" }],
  })

  const filtered = records.filter((r) =>
    matchesSearch(
      [r.instrumentEquipment, r.thirdParty, r.frequency, r.tolerance, r.calibrationDueSign, r.preparedBy],
      filter.search
    )
  )

  const rows = filtered.map((r, i) => [
    r.srNo ?? i + 1,
    fmtDate(r.date),
    r.instrumentEquipment,
    r.thirdParty,
    r.frequency,
    r.tolerance || "-",
    r.calibrationDueSign || "-",
    r.calibrationDueDate ? fmtDate(r.calibrationDueDate) : "-",
    r.preparedBy || "-",
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-10 ExCS", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "Sr No",
    "Record Date",
    "Instrument/Equipment",
    "Third Party",
    "Frequency",
    "Tolerance",
    "Calibration Due Sign",
    "Calibration Due Date",
    "Prepared By",
    "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "EXTERNAL CALIBRATION SCHEDULE",
      recNo: "SGMP/10/ExCS",
      issueNo: "6/2/2023",
      revNo: "0",
      effectiveDate: "15/2/2023",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, [
    "center", "center", "left", "left", "center", "center", "center", "center", "left", "left",
  ])
  finalizeGmpSheet(ws, [8, 13, 28, 22, 18, 16, 18, 16, 18, 18], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}
