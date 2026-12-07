import "server-only"

import ExcelJS from "exceljs"
import { SENIORITY_LABELS, type ExecutiveSeniorityValue } from "./types"

export interface ExportableExecutiveRow {
  organizationShortName: string
  organizationName: string
  salutation: string | null
  fullName: string
  designation: string
  division: string | null
  seniority: string
  email: string | null
  phone: string | null
  officeLocation: string | null
  status: string
  sourceUrl: string | null
  lastSeenAt: Date
}

export async function buildCorporateExecutivesWorkbook(
  rows: ExportableExecutiveRow[]
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook()
  workbook.creator = "BubblesO2 AIO System — Corporate"
  workbook.created = new Date()

  // Sheet 1: Executive Directory
  const sheet = workbook.addWorksheet("Executive Directory", {
    views: [{ state: "frozen", ySplit: 4 }],
  })

  sheet.mergeCells("A1:K1")
  const titleCell = sheet.getCell("A1")
  titleCell.value = "CORPORATE CUSTOMER EXECUTIVE DIRECTORY"
  titleCell.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } }
  titleCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF1E3A8A" },
  }
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 }
  sheet.getRow(1).height = 30

  sheet.mergeCells("A2:K2")
  const subCell = sheet.getCell("A2")
  subCell.value = `Generated on ${new Date().toLocaleString("en-MY", { timeZone: "Asia/Kuala_Lumpur" })}  |  Total Records: ${rows.length}`
  subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF475569" } }
  subCell.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF1F5F9" },
  }
  sheet.getRow(2).height = 20

  sheet.getRow(3).height = 8

  const headers = [
    "No.",
    "Organization",
    "Salutation",
    "Full Name",
    "Designation / Title",
    "Division / Department",
    "Seniority Tier",
    "Email",
    "Phone / Ext",
    "Status",
    "Last Verified",
  ]

  const headerRow = sheet.getRow(4)
  headerRow.values = headers
  headerRow.height = 24
  headerRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } }
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF334155" },
    }
    cell.alignment = { vertical: "middle", horizontal: "left" }
    cell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "medium", color: { argb: "FF1E293B" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    }
  })

  rows.forEach((row, idx) => {
    const seniorityLabel =
      SENIORITY_LABELS[row.seniority as ExecutiveSeniorityValue] ?? row.seniority
    const excelRow = sheet.addRow([
      idx + 1,
      row.organizationShortName,
      row.salutation ?? "",
      row.fullName,
      row.designation,
      row.division ?? "",
      seniorityLabel,
      row.email ?? "",
      row.phone ?? "",
      row.status,
      row.lastSeenAt.toISOString().slice(0, 10),
    ])
    excelRow.height = 20
    const isAlt = idx % 2 === 1
    excelRow.eachCell((cell, colNumber) => {
      cell.font = { name: "Calibri", size: 10, color: { argb: "FF0F172A" } }
      cell.alignment = {
        vertical: "middle",
        horizontal: colNumber === 1 ? "center" : "left",
        wrapText: true,
      }
      if (isAlt) {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF8FAFC" },
        }
      }
      cell.border = {
        top: { style: "hair", color: { argb: "FFE2E8F0" } },
        bottom: { style: "hair", color: { argb: "FFE2E8F0" } },
        left: { style: "hair", color: { argb: "FFE2E8F0" } },
        right: { style: "hair", color: { argb: "FFE2E8F0" } },
      }
    })
  })

  sheet.columns = [
    { width: 6 },
    { width: 18 },
    { width: 16 },
    { width: 32 },
    { width: 36 },
    { width: 28 },
    { width: 20 },
    { width: 28 },
    { width: 18 },
    { width: 18 },
    { width: 14 },
  ]
  sheet.autoFilter = {
    from: { row: 4, column: 1 },
    to: { row: Math.max(4, rows.length + 4), column: 11 },
  }

  // Sheet 2: Organization Summary
  const summarySheet = workbook.addWorksheet("Summary by Organization")
  const byOrg = new Map<string, { name: string; total: number; active: number; withContact: number }>()
  for (const r of rows) {
    const cur = byOrg.get(r.organizationShortName) ?? {
      name: r.organizationName,
      total: 0,
      active: 0,
      withContact: 0,
    }
    cur.total += 1
    if (r.status === "ACTIVE") cur.active += 1
    if (r.email || r.phone) cur.withContact += 1
    byOrg.set(r.organizationShortName, cur)
  }

  summarySheet.addRow(["Short Name", "Full Organization Name", "Total Executives", "Active", "With Email/Phone"])
  const sHeader = summarySheet.getRow(1)
  sHeader.font = { bold: true, color: { argb: "FFFFFFFF" } }
  sHeader.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } }
  })
  for (const [shortName, stats] of byOrg.entries()) {
    summarySheet.addRow([shortName, stats.name, stats.total, stats.active, stats.withContact])
  }
  summarySheet.columns = [
    { width: 18 },
    { width: 48 },
    { width: 18 },
    { width: 12 },
    { width: 18 },
  ]

  const buffer = await workbook.xlsx.writeBuffer()
  return Buffer.from(buffer)
}
