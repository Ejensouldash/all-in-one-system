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
  matchesSearch,
  periodLabel,
  sanitizeSheetName,
  type GmpExportFilter,
  type GmpSheetBuildResult,
} from "./gmpExcelBase"

export async function buildIVVISheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.securityIncomingVehicle.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })
  const filtered = records.filter((r) => matchesSearch([r.vehicleNo, r.companyName, r.purpose, r.product, r.checkedBy], filter.search))

  const rows = filtered.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.vehicleNo,
    r.companyName,
    r.purpose,
    r.product,
    r.visualInspection ? "OK" : "NOT OK",
    r.reason || "-",
    r.furtherAction || "-",
    r.checkedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-14 IVVI", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = ["No", "Date", "Vehicle No", "Company Name", "Purpose", "Product", "Visual Inspection", "Reason (If Not OK)", "Further Action", "Checked By", "Verified By"]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "INCOMING VEHICLE VISUAL INSPECTION RECORDS",
      recNo: "SGMP/14/IVVI",
      issueNo: "1/10/2022",
      revNo: "2",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "center", "left", "center", "center", "center", "left", "left", "left", "left"])
  finalizeGmpSheet(ws, [6, 13, 15, 24, 14, 16, 16, 22, 22, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildVCHIFSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.securityVehicleHygiene.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })
  const filtered = records.filter((r) => matchesSearch([r.vehicleNo, r.companyName, r.driverName, r.inspectorName], filter.search))

  const rows = filtered.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.companyName,
    r.vehicleNo,
    r.vehicleType,
    r.driverName,
    fmtCheck(r.extClean),
    fmtCheck(r.intClean),
    fmtCheck(r.noTrash),
    fmtCheck(r.seatsClean),
    fmtCheck(r.floorClean),
    fmtCheck(r.noOdor),
    fmtCheck(r.windowsClean),
    fmtCheck(r.noSpills),
    fmtCheck(r.wasteBinEmpty),
    fmtCheck(r.noPests),
    fmtCheck(r.noChemicals),
    fmtCheck(r.suitableCondition),
    fmtCheck(r.noHazardous),
    fmtCheck(r.noIllegal),
    r.issues || "-",
    r.correctiveAction || "-",
    r.inspectorName,
  ])

  const sheetName = sanitizeSheetName("SGMP-14 VCHIF", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date", "Company", "Vehicle No", "Vehicle Type", "Driver",
    "Ext Clean", "Int Clean", "No Trash", "Seats Clean", "Floor Clean", "No Odor",
    "Windows Clean", "No Spills", "Waste Bin Empty", "No Pests", "No Chemicals",
    "Suitable Cond.", "No Hazardous", "No Illegal",
    "Issues", "Corrective Action", "Inspector",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "VEHICLE CLEANING & HYGIENE INSPECTION RECORD",
      recNo: "SGMP/14/VCHIF",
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
    { label: "VEHICLE DETAILS", colSpan: 4 },
    { label: "CLEANING & HYGIENE CHECKLIST", colSpan: 14 },
    { label: "Issues", rowSpan: 2 },
    { label: "Corrective Action", rowSpan: 2 },
    { label: "Inspector", rowSpan: 2 },
  ])
  addTableRows(ws, dataStart, headers.length, rows)
  finalizeGmpSheet(ws, [5, 12, 20, 14, 14, 16, ...Array(14).fill(8), 20, 20, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildPalletTransferSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const transfers = await prisma.palletTransfer.findMany({
    where: range ? { occurredAt: range } : undefined,
    include: {
      fromCustodian: { select: { name: true } },
      toCustodian: { select: { name: true } },
      lines: { include: { palletType: { select: { name: true, code: true } } } },
    },
    orderBy: { occurredAt: "asc" },
  })

  const filtered = transfers.filter((t) =>
    matchesSearch(
      [t.transferNo, t.movementType, t.fromCustodian?.name, t.toCustodian?.name, t.vehicleNo, t.driverName, t.status],
      filter.search
    )
  )

  const rows = filtered.map((t, i) => [
    i + 1,
    fmtDate(t.occurredAt),
    t.transferNo,
    t.movementType,
    t.fromCustodian?.name || "-",
    t.toCustodian?.name || "-",
    t.lines.map((l) => `${l.palletType?.name || l.palletType?.code || "Pallet"} x ${l.quantity}`).join(", ") || "-",
    t.lines.reduce((s, l) => s + (Number(l.quantity) || 0), 0),
    t.transportCompany || "-",
    t.driverName || "-",
    t.vehicleNo || "-",
    t.status,
    t.remarks || "-",
  ])

  const sheetName = sanitizeSheetName("PALLET LEDGER", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date", "Transfer No", "Movement Type", "From Custodian", "To Custodian",
    "Pallet Breakdown", "Total Qty", "Transport Co.", "Driver", "Vehicle No", "Status", "Remarks",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "PALLET TRANSFER LEDGER REPORT",
      recNo: "PALLET-LEDGER",
      issueNo: "1/10/2022",
      revNo: "1",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, ["center", "center", "center", "center", "left", "left", "left", "right", "left", "left", "center", "center", "left"])
  finalizeGmpSheet(ws, [6, 13, 18, 16, 22, 22, 26, 11, 18, 16, 14, 13, 24], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildRMIRWSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceRMIRW.findMany({
    where: range ? { date: range } : undefined,
    orderBy: { date: "asc" },
  })

  const filtered = records.filter((r) =>
    matchesSearch(
      [r.itemName, r.batchNo, r.purchaseOrderNo, r.invoiceNo, r.supplierName, r.transporterName, r.preparedBy, r.verifiedBy],
      filter.search
    )
  )

  const formatIntegrity = (arr: string[], others?: string | null) => {
    const labels: Record<string, string> = {
      PROPERLY_SEALED: "Properly Sealed",
      SEAL_BROKEN: "Seal Broken",
      SPILLAGE: "Spillage",
      DAMAGED: "Damaged",
    }
    const parts = (arr || []).map((k) => labels[k] || k)
    if (others && others.trim()) parts.push(`Others: ${others.trim()}`)
    return parts.join(", ") || "-"
  }

  const rows = filtered.map((r, i) => [
    i + 1,
    fmtDate(r.date),
    r.itemName,
    r.batchNo,
    r.purchaseOrderNo || "-",
    r.invoiceNo || "-",
    fmtDate(r.dateReceived),
    r.quantityReceived,
    r.quantityBalance || "-",
    r.labelsOnPackaging === "PRESENT" ? "Present" : "Not Present",
    r.packagingCleanliness === "CLEAN" ? "Clean" : "Not Clean",
    formatIntegrity(r.packagingIntegrity, r.packagingOthers),
    r.transporterName || "-",
    r.coaReceived ? "Yes" : "No",
    r.msdsReceived ? "Yes" : "No",
    r.supplierName,
    r.toBeStoredAt || "-",
    r.typeOfPacking || "-",
    r.preparedBy,
    r.verifiedBy || "-",
  ])

  const sheetName = sanitizeSheetName("SGMP-15 RMIR(W)", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date", "Name of Item", "Batch No.", "PO No.", "Invoice No.",
    "Date Received", "Qty Received", "Qty Balance", "Labels",
    "Cleanliness", "Packaging Condition", "Transporter", "COA", "MSDS",
    "Supplier Name", "To Be Stored At", "Type of Packing", "Prepared By", "Checked By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "RAW MATERIAL INSPECTION REPORT (WAREHOUSE)",
      recNo: "SGMP/15/RMIR (W)",
      issueNo: "1/10/2022",
      revNo: "1",
      effectiveDate: "1/4/2023",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, [
    "center", "center", "left", "center", "center", "center",
    "center", "center", "center", "center",
    "center", "left", "left", "center", "center",
    "left", "left", "left", "left", "left",
  ])
  finalizeGmpSheet(ws, [6, 12, 22, 16, 15, 15, 13, 14, 13, 12, 12, 24, 18, 8, 8, 22, 18, 16, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}
