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
import { findSku, sectionRank, skuRank } from "@/lib/warehouse/rawMaterialSkus"
import { LEDGER_PREPARED_BY } from "@/lib/warehouse/drmLedgerImport"
import { groupRmirwLines, sanitizeRmirwLines } from "@/app/forms/maintenance/rmir-w/types"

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

  // "B4/162/ 045126-01 40 bag, 035126-02 111 bag = 24,462 pcs | B8/ ..." from the breakdown table.
  const formatBreakdown = (raw: unknown) => {
    const groups = groupRmirwLines(sanitizeRmirwLines(raw))
    if (groups.length === 0) return "-"
    return groups
      .map(
        (g) =>
          `${g.prefix} ${g.lines
            .map((l) => `${l.batchNo || "-"} ${l.qty} ${g.unit.toLowerCase()}`)
            .join(", ")} = ${g.totalPcs.toLocaleString("en-US")} pcs`
      )
      .join(" | ")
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
    formatBreakdown(r.receivedLines),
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
    "No", "Date", "Name of Item", "Batch No.", "PO No.", "DO No.",
    "Date Received", "Qty Received", "Qty Breakdown", "Qty Balance", "Labels",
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
      revNo: "2",
      effectiveDate: "1/12/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, [
    "center", "center", "left", "center", "center", "center",
    "center", "center", "left", "center", "center",
    "center", "left", "left", "center", "center",
    "left", "left", "left", "left", "left",
  ])
  finalizeGmpSheet(ws, [6, 12, 22, 16, 15, 15, 13, 14, 36, 13, 12, 12, 24, 18, 8, 8, 22, 18, 16, 16, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

/**
 * SGMP/15/DRM (W) Daily Raw Material (Warehouse): one row per batch line, in form order (date, then
 * the report's sequence, then the paper form's section order). VOID reports are left out, as they
 * are from every balance. The Source column separates manual forms, the backdated ledger import
 * and Transfer In mirrors (qty in = qty out, no change to the balance).
 */
export async function buildDRMWSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const reports = await prisma.warehouseRawMaterialReport.findMany({
    where: { status: "ACTIVE", ...(range ? { date: range } : {}) },
    orderBy: [{ date: "asc" }, { sequence: "asc" }],
    // Signature columns are most of this table's bytes and the sheet does not show them.
    select: {
      date: true,
      shift: true,
      sequence: true,
      preparedBy: true,
      verifiedBy: true,
      linkedDoNumber: true,
      referenceDoNumber: true,
      sourceTransferInId: true,
      items: {
        select: { sku: true, batchNo: true, balanceIn: true, qtyIn: true, qtyOut: true, carryForward: true, remarks: true },
      },
    },
  })

  const sourceOf = (r: (typeof reports)[number]) =>
    r.sourceTransferInId ? "Transfer In" : r.preparedBy === LEDGER_PREPARED_BY ? "Ledger (DO Supplier)" : "Manual"

  const lines = reports.flatMap(r => {
    const items = [...r.items].sort((a, b) => {
      const sa = findSku(a.sku)
      const sb = findSku(b.sku)
      return (
        sectionRank(sa?.section || "") - sectionRank(sb?.section || "") ||
        skuRank(a.sku) - skuRank(b.sku) ||
        a.batchNo.localeCompare(b.batchNo)
      )
    })
    return items.map(i => ({ r, i, sku: findSku(i.sku) }))
  })

  const filtered = lines.filter(({ r, i, sku }) =>
    matchesSearch(
      [i.sku, sku?.label, i.batchNo, r.linkedDoNumber, r.referenceDoNumber, r.preparedBy, r.verifiedBy, i.remarks, sourceOf(r)],
      filter.search
    )
  )

  const rows = filtered.map(({ r, i, sku }, idx) => [
    idx + 1,
    fmtDate(r.date),
    r.shift,
    `#${r.sequence}`,
    sku?.label || i.sku,
    i.batchNo,
    sku?.unit || "-",
    i.balanceIn,
    i.qtyIn || "",
    i.qtyOut || "",
    i.carryForward,
    r.linkedDoNumber || r.referenceDoNumber || "-",
    sourceOf(r),
    r.preparedBy,
    r.verifiedBy || "-",
    i.remarks || "",
  ])

  const sheetName = sanitizeSheetName("SGMP-15 DRM(W)", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No", "Date", "Shift", "Form No", "Item", "Batch Number", "Unit",
    "Balance In Warehouse", "Quantity Stock In", "Quantity Stock Out", "Balance Carry Forward",
    "DO Ref", "Source", "Prepared By", "Verified By", "Remarks",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "DAILY RAW MATERIAL (WAREHOUSE)",
      recNo: "SGMP/15/DRM (W)",
      issueNo: "1/10/22",
      revNo: "3",
      effectiveDate: "01/07/2026",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `FORMS: ${new Set(filtered.map(l => l.r)).size} · LINES: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, [
    "center", "center", "center", "center", "left", "center", "center",
    "right", "right", "right", "right",
    "center", "center", "left", "left", "left",
  ])
  // Quantities read as quantities, with thousands separators.
  for (let r = dataStart; r < dataStart + rows.length; r++) {
    for (const c of [8, 9, 10, 11]) ws.getCell(r, c).numFmt = "#,##0"
  }
  finalizeGmpSheet(ws, [6, 12, 7, 9, 18, 18, 7, 14, 13, 13, 14, 18, 18, 24, 18, 24], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}

export async function buildMTFSheet(wb: ExcelJS.Workbook, filter: GmpExportFilter): Promise<GmpSheetBuildResult> {
  const range = buildMonthDateRange(filter.month, filter.year)
  const records = await prisma.maintenanceMTF.findMany({
    where: range ? { transferDate: range } : undefined,
    orderBy: { transferDate: "asc" },
  })

  const filtered = records.filter((r) =>
    matchesSearch(
      [r.transferInLocation, ...(r.preparedBy || []), ...(r.receivedBy || []), r.remarks, r.verifiedBy],
      filter.search
    )
  )

  const fmtDateTime = (d: Date | string) => {
    const dt = new Date(d)
    if (Number.isNaN(dt.getTime())) return "-"
    const datePart = dt.toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })
    const timePart = dt.toLocaleTimeString("en-US", {
      timeZone: "Asia/Kuala_Lumpur",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
    return `${datePart} ${timePart}`
  }

  type BottleSec = {
    size?: string
    entries?: Array<{ batchNumber?: string; quantityBag?: string; pcsPerBag?: number }>
    totalBag?: number
    totalPieces?: number
  }
  type LabelRow = {
    size?: string
    batchNumber?: string
    quantityRoll?: string
    standardLabel?: string
    customDesign?: string
  }
  type CartonRow = { size?: string; batchNumber?: string; quantityPcs?: string }
  type CapRow = { type?: string; batchNumber?: string; quantityBox?: string }

  const fmtBottle = (bottles: BottleSec[], size: string) => {
    const sec = bottles.find((b) => b.size === size)
    if (!sec || (!sec.totalBag && (!sec.entries || sec.entries.length === 0))) return "-"
    const batches = (sec.entries || [])
      .map((e) => {
        const bagSize = typeof e.pcsPerBag === "number" && e.pcsPerBag > 0 ? ` x ${e.pcsPerBag}` : ""
        return `${e.batchNumber || "-"} (${e.quantityBag || "0"} bag${bagSize})`
      })
      .join("; ")
    return `${batches ? `${batches} | ` : ""}Total: ${sec.totalBag ?? 0} bag (${sec.totalPieces ?? 0} pcs)`
  }

  const fmtLabel = (labels: LabelRow[], size: string) => {
    const matching = labels.filter((l) => l.size === size)
    if (matching.length === 0) return "-"
    return matching
      .map((l) => {
        const parts = [`Batch: ${l.batchNumber || "-"}`, `Qty: ${l.quantityRoll || "0"} roll`]
        if (l.standardLabel) parts.push(`Std: ${l.standardLabel}`)
        if (l.customDesign) parts.push(`Design: ${l.customDesign}`)
        return parts.join(", ")
      })
      .join(" ; ")
  }

  const rows = filtered.map((r, i) => {
    const bottles = Array.isArray(r.bottles) ? (r.bottles as BottleSec[]) : []
    const labels = Array.isArray(r.labels) ? (r.labels as LabelRow[]) : []
    const cartons = Array.isArray(r.cartonBoxes) ? (r.cartonBoxes as CartonRow[]) : []
    const caps = Array.isArray(r.caps) ? (r.caps as CapRow[]) : []

    const cartonText =
      cartons.length > 0
        ? cartons
            .map((c) => `${c.size}: Batch ${c.batchNumber || "-"} (${c.quantityPcs || "0"} pcs)`)
            .join(" ; ")
        : "-"

    const capText =
      caps.length > 0
        ? caps
            .map((c) => `${c.type}: Batch ${c.batchNumber || "-"} (${c.quantityBox || "0"} box)`)
            .join(" ; ")
        : "-"

    return [
      i + 1,
      fmtDateTime(r.transferDate),
      fmtDate(r.requestDate),
      r.transferInLocation,
      (r.preparedBy || []).join(" / ") || "-",
      (r.receivedBy || []).join(" / ") || "-",
      fmtBottle(bottles, "425 ML"),
      fmtBottle(bottles, "800 ML"),
      fmtLabel(labels, "425 ML"),
      fmtLabel(labels, "800 ML"),
      cartonText,
      capText,
      r.remarks || "-",
      r.verifiedBy || "-",
    ]
  })

  const sheetName = sanitizeSheetName("SGMP-15 MTF", wb)
  const ws = wb.addWorksheet(sheetName)
  const headers = [
    "No",
    "Transfer Date & Time",
    "Request Date",
    "Transfer In Location",
    "Prepared By",
    "Received By",
    "Bottle 425 ML (1 Bag=162/181 Pcs)",
    "Bottle 800 ML (1 Bag=225 Pcs)",
    "Label 425 ML",
    "Label 800 ML",
    "Carton Box",
    "Cap (CAP 1881)",
    "Remarks",
    "Verified By",
  ]
  const tableStart = addOfficialGmpHeader(
    wb,
    ws,
    {
      title: "MATERIAL TRANSFER FORM",
      recNo: "SGMP/15/MTF",
      issueNo: "1/10/22",
      revNo: "1",
      effectiveDate: "01/04/2023",
      periodText: periodLabel(filter.month, filter.year),
      extraMeta: `TOTAL RECORDS: ${rows.length}`,
    },
    headers.length
  )
  const dataStart = addTableHeaders(ws, tableStart, headers)
  addTableRows(ws, dataStart, headers.length, rows, [
    "center", "center", "center", "center", "left", "left",
    "left", "left", "left", "left", "left", "left", "left", "left",
  ])
  finalizeGmpSheet(ws, [6, 18, 13, 18, 20, 20, 28, 28, 26, 26, 28, 24, 20, 16], dataStart - 1, true)
  return { sheetName, recordCount: rows.length }
}
