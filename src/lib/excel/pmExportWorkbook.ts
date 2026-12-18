import ExcelJS from "exceljs"
import { buildPMSWorkbook, type PMSRow } from "./pmsTemplate"
import { isPMDailyRoutine } from "@/lib/reminders/pm-pmr-map"

export interface PMExportRecord {
  id: string
  dueDate: string
  inspectedDate: string | null
  equipment: string
  srs: string | null
  frequency: string
  excelResponsible?: string | null
  excelActivity?: string | null
  excelRemarks?: string | null
  intervalUnit?: string | null
  checklist: string[]
  completedChecklist: string[]
  pics: string[]
  status: "DONE" | "ISSUE" | "OVERDUE" | "PENDING"
  result: string | null
  notes: string | null
  performedSignature: string | null
  completedBy: string | null
  completedAt: string | null
  verifiedByName: string | null
  verifiedSignature: string | null
  verifiedAt: string | null
}

export interface PMExportConditionSchedule {
  id: string
  sourceKey: string | null
  dateLabel: string
  equipment: string
  srs: string | null
  frequency: string
  responsible: string
  activity: string
  remarks: string
}

export interface PMExportData {
  today: string
  from: string
  to: string
  scope?: "PM" | "DAILY"
  mode: "AUDITOR" | "INTERNAL"
  executiveSummary: string
  filterSettings?: {
    hideOverduePending?: boolean
    hidePersonalContact?: boolean
  }
  summary: {
    totalTasks: number
    completedTasks: number
    issueTasks: number
    overdueTasks: number
    pendingTasks: number
    complianceRate: number
  }
  records: PMExportRecord[]
  conditionSchedules?: PMExportConditionSchedule[]
  calendarMatrix: {
    equipment: string
    srs: string | null
    frequency: string
    months: Record<number, { status: string; count: number }>
    totalCompleted: number
    totalScheduled: number
  }[]
}

const DAY_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const

function formatDmy(ymd: string | null | undefined): string {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ""
  const [y, m, d] = ymd.split("-")
  return `${d}/${m}/${y}`
}

function dayNameFromYmd(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "-"
  return DAY_SHORT[new Date(`${ymd}T00:00:00Z`).getUTCDay()]
}

function isoWeekLabel(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return "-"
  const d = new Date(`${ymd}T00:00:00Z`)
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  const weekNo = Math.ceil((((d.getTime() - yearStart.getTime()) / 86400000) + 1) / 7)
  return `W${String(weekNo).padStart(2, "0")}`
}

/**
 * Builds the official synchronized PMC Excel workbook:
 * - Tab 1: "PM Schedule 2026-Q1 2027" (full synchronized schedule 1:1 verbatim with source Excel
 *          + condition/operating-hour tasks + live completion status, excluding Daily by default)
 * - Tab 2: "SGMP-03-PMS" (controlled GMP template with logo/layout/styling 100% preserved and
 *          ONLY equipment names updated verbatim)
 * - Tab 3: "Verification & Sign-off"
 * - Tab 4: "Calendar Matrix & KPI"
 */
export async function buildPMExportWorkbook(
  data: PMExportData,
  modifiedBy = "Bubbles O2 User"
): Promise<ExcelJS.Workbook> {
  const isDailyScope = data.scope === "DAILY"

  // Guard: never let Daily routines leak into standard PM export
  const exportRecords = isDailyScope
    ? data.records
    : data.records.filter(
        (rec) => !isPMDailyRoutine({ intervalUnit: rec.intervalUnit, srs: rec.srs, equipment: rec.equipment })
      )

  // Start from the controlled SGMP/03/PMS template workbook so its embedded logo,
  // header block, fonts, borders, merges, and print setup remain 100% intact.
  const pmsSource = data.filterSettings?.hideOverduePending
    ? exportRecords.filter((rec) => Boolean(rec.completedAt))
    : exportRecords

  const pmsRows: PMSRow[] = pmsSource
    .map((rec) => {
      const done = rec.completedChecklist && rec.completedChecklist.length > 0 ? rec.completedChecklist : rec.checklist
      const activityText = rec.excelActivity || done.join(", ")
      const picLabel =
        data.mode === "AUDITOR" && data.filterSettings?.hidePersonalContact
          ? rec.pics.join("/") || "-"
          : rec.excelResponsible || (rec.pics.length > 0 ? rec.pics.join("/") : rec.completedBy || "-")
      return {
        date: rec.completedAt && rec.inspectedDate ? rec.inspectedDate : rec.dueDate,
        equipment: rec.equipment,
        srs: rec.srs,
        frequency: rec.frequency,
        pic: picLabel,
        status: activityText + (rec.status === "ISSUE" ? " (Issue reported)" : ""),
      }
    })
    .sort((x, y) => x.date.localeCompare(y.date) || x.equipment.localeCompare(y.equipment) || x.status.localeCompare(y.status))

  const workbook = await buildPMSWorkbook(pmsRows, "SGMP-03-PMS")
  const wsPms = workbook.worksheets[0]

  workbook.creator = "Bubbles O2 All-in-One System"
  workbook.lastModifiedBy = modifiedBy
  workbook.created = new Date()
  workbook.modified = new Date()

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: "thin", color: { argb: "FFD1D5DB" } },
    left: { style: "thin", color: { argb: "FFD1D5DB" } },
    bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
    right: { style: "thin", color: { argb: "FFD1D5DB" } },
  }

  const headerBorder: Partial<ExcelJS.Borders> = {
    top: { style: "medium", color: { argb: "FF0F172A" } },
    left: { style: "thin", color: { argb: "FF0F172A" } },
    bottom: { style: "medium", color: { argb: "FF0F172A" } },
    right: { style: "thin", color: { argb: "FF0F172A" } },
  }

  // =========================================================================
  // TAB 1: PM Schedule 2026-Q1 2027 (Verbatim Single Source of Truth)
  // =========================================================================
  const tab1Name = isDailyScope ? "Daily Routines Schedule" : "PM Schedule 2026-Q1 2027"
  const wsSchedule = workbook.addWorksheet(tab1Name)
  wsSchedule.views = [{ showGridLines: true, state: "frozen", ySplit: 2 }]

  wsSchedule.mergeCells("A1:M1")
  const titleCell = wsSchedule.getCell("A1")
  titleCell.value = isDailyScope
    ? "DAILY PREVENTIVE MAINTENANCE ROUTINES (MON – SAT)"
    : "ANNUAL PREVENTIVE MAINTENANCE SCHEDULE – JAN 2026 TO MARCH 2027 (JAN–JUL LEGACY • AUG+ NEW FORMAT)"
  titleCell.font = { name: "Calibri", size: 12, bold: true, color: { argb: "FFFFFFFF" } }
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } }
  titleCell.alignment = { vertical: "middle", horizontal: "center" }
  wsSchedule.getRow(1).height = 28

  const tab1Headers = [
    { header: "DATE", width: 14 },
    { header: "DAY", width: 8 },
    { header: "WEEK", width: 8 },
    { header: "EQUIPMENT NAME", width: 58 },
    { header: "SRS NUMBER", width: 28 },
    { header: "FREQUENCY", width: 26 },
    { header: "MAINTENANCE RESPONSIBLE", width: 22 },
    { header: "MAINTENANCE ACTIVITY", width: 42 },
    { header: "COMPLETION STATUS", width: 18 },
    { header: "REMARKS", width: 38 },
    { header: "INSPECTED DATE", width: 15 },
    { header: "COMPLETED BY", width: 22 },
    { header: "VERIFIED BY", width: 22 },
  ]
  tab1Headers.forEach((col, i) => {
    wsSchedule.getColumn(i + 1).width = col.width
  })

  const hRow1 = wsSchedule.getRow(2)
  hRow1.height = 24
  tab1Headers.forEach((col, i) => {
    const cell = hRow1.getCell(i + 1)
    cell.value = col.header
    cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } }
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E40AF" } }
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    cell.border = headerBorder
  })

  const sortedRecords = [...exportRecords].sort(
    (a, b) =>
      a.dueDate.localeCompare(b.dueDate) ||
      a.equipment.localeCompare(b.equipment) ||
      (a.excelActivity || "").localeCompare(b.excelActivity || "")
  )

  let r1 = 3
  for (const rec of sortedRecords) {
    const row = wsSchedule.getRow(r1)
    row.height = 21
    const statusLabel =
      rec.status === "DONE"
        ? "Completed (OK)"
        : rec.status === "ISSUE"
        ? "Issue Reported"
        : rec.status === "OVERDUE"
        ? "Overdue"
        : "Pending"

    const responsible =
      data.mode === "AUDITOR" && data.filterSettings?.hidePersonalContact
        ? rec.pics.join(" / ") || "-"
        : rec.excelResponsible || rec.pics.join(" / ") || "-"

    row.getCell(1).value = formatDmy(rec.dueDate)
    row.getCell(2).value = dayNameFromYmd(rec.dueDate)
    row.getCell(3).value = isoWeekLabel(rec.dueDate)
    row.getCell(4).value = rec.equipment
    row.getCell(5).value = rec.srs || ""
    row.getCell(6).value = rec.frequency
    row.getCell(7).value = responsible
    row.getCell(8).value = rec.excelActivity || rec.checklist.join(", ")
    row.getCell(9).value = statusLabel
    row.getCell(10).value = rec.excelRemarks || ""
    row.getCell(11).value = formatDmy(rec.inspectedDate)
    row.getCell(12).value = rec.completedBy || ""
    row.getCell(13).value = rec.verifiedByName || ""

    const isShifted = Boolean(rec.excelRemarks && rec.excelRemarks.startsWith("Shifted from Sun"))
    for (let c = 1; c <= 13; c++) {
      const cell = row.getCell(c)
      cell.font = { name: "Calibri", size: 9.5, color: { argb: "FF0F172A" } }
      cell.border = thinBorder
      if (isShifted) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFBEB" } }
      }
      if ([1, 2, 3, 5, 6, 7, 9, 11].includes(c)) {
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
      } else {
        cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true }
      }
    }
    row.getCell(9).font = {
      name: "Calibri",
      size: 9.5,
      bold: true,
      color: {
        argb:
          rec.status === "DONE"
            ? "FF15803D"
            : rec.status === "ISSUE"
            ? "FFB45309"
            : rec.status === "OVERDUE"
            ? "FFB91C1C"
            : "FF475569",
      },
    }
    r1++
  }

  // Append the 3 condition / operating-hour tasks for standard PM scope (matching Excel rows 413–415)
  if (!isDailyScope && data.conditionSchedules && data.conditionSchedules.length > 0) {
    for (const cond of data.conditionSchedules) {
      const row = wsSchedule.getRow(r1)
      row.height = 21
      row.getCell(1).value = cond.dateLabel
      row.getCell(2).value = "-"
      row.getCell(3).value = "-"
      row.getCell(4).value = cond.equipment
      row.getCell(5).value = cond.srs || ""
      row.getCell(6).value = cond.frequency
      row.getCell(7).value = cond.responsible
      row.getCell(8).value = cond.activity
      row.getCell(9).value = "Pending"
      row.getCell(10).value = cond.remarks
      row.getCell(11).value = ""
      row.getCell(12).value = ""
      row.getCell(13).value = ""

      for (let c = 1; c <= 13; c++) {
        const cell = row.getCell(c)
        cell.font = { name: "Calibri", size: 9.5, italic: c === 1, color: { argb: "FF334155" } }
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } }
        cell.border = thinBorder
        cell.alignment = {
          vertical: "middle",
          horizontal: [1, 2, 3, 5, 6, 7, 9, 11].includes(c) ? "center" : "left",
          wrapText: true,
        }
      }
      r1++
    }
  }

  // =========================================================================
  // TAB 3: Verification & Sign-off
  // =========================================================================
  const ws3 = workbook.addWorksheet("Verification & Sign-off")
  ws3.views = [{ showGridLines: true }]
  ws3.columns = [
    { header: "No", key: "no", width: 6 },
    { header: "Scheduled Date", key: "dueDate", width: 14 },
    { header: "Inspected Date", key: "inspectedDate", width: 16 },
    { header: "Equipment Name", key: "equipment", width: 46 },
    { header: "Inspector (Checked By)", key: "completedBy", width: 26 },
    { header: "Inspector Signature Status", key: "performedSig", width: 24 },
    { header: "Supervisor (Verified By)", key: "verifiedBy", width: 26 },
    { header: "Supervisor Signature Status", key: "verifiedSig", width: 24 },
    { header: "Verification Timestamp", key: "verifiedAt", width: 24 },
    { header: "Audit Status", key: "status", width: 20 },
  ]

  const hRow3 = ws3.getRow(1)
  hRow3.height = 26
  for (let c = 1; c <= 10; c++) {
    const cell = hRow3.getCell(c)
    cell.font = { name: "Calibri", size: 9.5, bold: true, color: { argb: "FFFFFFFF" } }
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF047857" } }
    cell.alignment = { vertical: "middle", horizontal: "center" }
    cell.border = headerBorder
  }

  let currentR3 = 2
  sortedRecords.forEach((rec, idx) => {
    const row = ws3.getRow(currentR3)
    row.height = 20
    const isVerified = Boolean(rec.verifiedAt)

    row.getCell(1).value = idx + 1
    row.getCell(2).value = formatDmy(rec.dueDate)
    row.getCell(3).value = formatDmy(rec.inspectedDate) || "-"
    row.getCell(4).value = rec.equipment
    row.getCell(5).value = rec.completedBy || "-"
    row.getCell(6).value = rec.performedSignature ? "Valid Digital Signature" : "-"
    row.getCell(7).value = rec.verifiedByName || (isVerified ? "Operations Supervisor" : "Pending Verification")
    row.getCell(8).value = rec.verifiedSignature ? "Supervisor Signature Valid" : isVerified ? "Digital Verified" : "-"
    row.getCell(9).value = rec.verifiedAt ? new Date(rec.verifiedAt).toLocaleString("en-GB") : "-"
    row.getCell(10).value = isVerified
      ? "COMPLETE & VERIFIED"
      : rec.status === "DONE"
      ? "PENDING VERIFICATION"
      : rec.status

    for (let c = 1; c <= 10; c++) {
      row.getCell(c).border = thinBorder
      if (c !== 4) row.getCell(c).alignment = { vertical: "middle", horizontal: "center" }
    }
    row.getCell(10).font = {
      name: "Calibri",
      size: 9,
      bold: true,
      color: { argb: isVerified ? "FF15803D" : "FFB45309" },
    }
    currentR3++
  })

  // =========================================================================
  // TAB 4: Calendar Matrix & KPI
  // =========================================================================
  const ws4 = workbook.addWorksheet("Calendar Matrix & KPI")
  ws4.views = [{ showGridLines: true }]
  ws4.mergeCells("A1:Q1")
  ws4.getCell("A1").value = "BUBBLES O2 SDN. BHD. · PREVENTIVE MAINTENANCE MATRIX & KPI COMPLIANCE (SGMP-03)"
  ws4.getCell("A1").font = { name: "Calibri", size: 13, bold: true, color: { argb: "FFFFFFFF" } }
  ws4.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } }
  ws4.getCell("A1").alignment = { vertical: "middle", horizontal: "center" }
  ws4.getRow(1).height = 30

  ws4.mergeCells("A3:Q3")
  ws4.getCell("A3").value = "EXECUTIVE SUMMARY"
  ws4.getCell("A3").font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF4338CA" } }

  ws4.mergeCells("A4:Q5")
  const execCell = ws4.getCell("A4")
  execCell.value = data.executiveSummary || "Preventive maintenance compliance report for SGMP-03 equipment."
  execCell.font = { name: "Calibri", size: 9, italic: true, color: { argb: "FF334155" } }
  execCell.alignment = { vertical: "top", wrapText: true }

  const kpiData = [
    { label: "Total Tasks", val: data.summary.totalTasks, color: "FF0F172A" },
    { label: "Completed (OK)", val: data.summary.completedTasks, color: "FF15803D" },
    { label: "Issues / Remarks", val: data.summary.issueTasks, color: "FFB45309" },
    { label: "Overdue", val: data.summary.overdueTasks, color: "FFB91C1C" },
    { label: "Scheduled / Upcoming", val: data.summary.pendingTasks, color: "FF4338CA" },
    { label: "Compliance Rate (%)", val: `${data.summary.complianceRate.toFixed(1)}%`, color: "FF15803D" },
  ]
  kpiData.forEach((kpi, idx) => {
    const colIdx = idx + 1
    const colLetter = String.fromCharCode(64 + colIdx)
    const valCell = ws4.getCell(`${colLetter}7`)
    valCell.value = kpi.val
    valCell.font = { name: "Calibri", size: 14, bold: true, color: { argb: kpi.color } }
    valCell.alignment = { vertical: "middle", horizontal: "center" }
    valCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } }
    valCell.border = thinBorder

    const lblCell = ws4.getCell(`${colLetter}8`)
    lblCell.value = kpi.label
    lblCell.font = { name: "Calibri", size: 8, bold: true, color: { argb: "FF64748B" } }
    lblCell.alignment = { vertical: "middle", horizontal: "center", wrapText: true }
    lblCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } }
    lblCell.border = thinBorder
    ws4.getColumn(colIdx).width = 18
  })
  ws4.getRow(7).height = 24
  ws4.getRow(8).height = 20

  const monthNamesShort = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
  ws4.getCell("A10").value = "MONTHLY SCHEDULE MATRIX (JANUARY - DECEMBER)"
  ws4.getCell("A10").font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF1E293B" } }

  const mHeaderRow = ws4.getRow(11)
  mHeaderRow.height = 24
  mHeaderRow.getCell(1).value = "EQUIPMENT / MACHINE NAME"
  mHeaderRow.getCell(2).value = "SRS"
  mHeaderRow.getCell(3).value = "FREQUENCY"
  ws4.getColumn(1).width = 46
  ws4.getColumn(2).width = 18
  ws4.getColumn(3).width = 18

  monthNamesShort.forEach((mName, idx) => {
    mHeaderRow.getCell(idx + 4).value = mName
    ws4.getColumn(idx + 4).width = 9
  })
  mHeaderRow.getCell(16).value = "COMPLETED"
  mHeaderRow.getCell(17).value = "TOTAL"
  ws4.getColumn(16).width = 12
  ws4.getColumn(17).width = 12

  for (let c = 1; c <= 17; c++) {
    const cell = mHeaderRow.getCell(c)
    cell.font = { name: "Calibri", size: 9, bold: true, color: { argb: "FFFFFFFF" } }
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } }
    cell.alignment = { vertical: "middle", horizontal: "center" }
    cell.border = headerBorder
  }

  let currentR4 = 12
  data.calendarMatrix.forEach((row) => {
    const r = ws4.getRow(currentR4)
    r.height = 20
    r.getCell(1).value = row.equipment
    r.getCell(2).value = row.srs || "-"
    r.getCell(3).value = row.frequency
    r.getCell(2).alignment = { vertical: "middle", horizontal: "center" }
    r.getCell(3).alignment = { vertical: "middle", horizontal: "center" }

    for (let m = 1; m <= 12; m++) {
      const cell = row.months[m]
      const mCell = r.getCell(m + 3)
      if (cell && cell.status !== "NONE") {
        let label = cell.status === "DONE" ? "OK" : cell.status === "ISSUE" ? "ISSUE" : cell.status === "OVERDUE" ? "LATE" : "PLAN"
        if (cell.count > 1) label += `(${cell.count})`
        mCell.value = label
        mCell.font = {
          name: "Calibri",
          size: 8,
          bold: true,
          color: {
            argb:
              cell.status === "DONE"
                ? "FF15803D"
                : cell.status === "ISSUE"
                ? "FFB45309"
                : cell.status === "OVERDUE"
                ? "FFB91C1C"
                : "FF4338CA",
          },
        }
      } else {
        mCell.value = "-"
        mCell.font = { name: "Calibri", size: 8, color: { argb: "FFCBD5E1" } }
      }
      mCell.alignment = { vertical: "middle", horizontal: "center" }
    }
    r.getCell(16).value = row.totalCompleted
    r.getCell(16).alignment = { vertical: "middle", horizontal: "center" }
    r.getCell(16).font = { name: "Calibri", size: 9, bold: true, color: { argb: "FF15803D" } }
    r.getCell(17).value = row.totalScheduled
    r.getCell(17).alignment = { vertical: "middle", horizontal: "center" }
    r.getCell(17).font = { name: "Calibri", size: 9, bold: true }
    for (let c = 1; c <= 17; c++) r.getCell(c).border = thinBorder
    currentR4++
  })

  // Order worksheets so Tab 1 = "PM Schedule 2026-Q1 2027" and Tab 2 = "SGMP-03-PMS" (controlled GMP template)
  ;(wsSchedule as unknown as { orderNo: number }).orderNo = 0
  ;(wsPms as unknown as { orderNo: number }).orderNo = 1
  ;(ws3 as unknown as { orderNo: number }).orderNo = 2
  ;(ws4 as unknown as { orderNo: number }).orderNo = 3

  return workbook
}
