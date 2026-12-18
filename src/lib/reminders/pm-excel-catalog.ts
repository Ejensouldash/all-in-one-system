import { addDays, ruleLabel, type PMRule } from "./pm-core"
import { getLegacy2026Metadata, isLegacy2026SourceKey } from "./pm-legacy-2026-catalog"

/** Cutoff date separating legacy format (Jan–Jul 2026, no ZONE) from new format (Aug 2026+, ZONE X - Name). */
export const PM_NEW_FORMAT_CUTOFF_DATE = "2026-08-01"

export type ExcelScheduleDef = {
  sourceKey: string
  /** Strictly formatted as "ZONE X - Equipment Name" (no task/activity text appended). */
  equipment: string
  srs: string | null
  startDate: string
  intervalUnit: "DAY" | "MONTH" | "CONDITION"
  intervalCount: number
  picRole: "ALIF_SYUKRI" | "ALIF" | "HASMI"
  /** Verbatim FREQUENCY column */
  excelFrequency: string
  /** Verbatim MAINTENANCE RESPONSIBLE column */
  excelResponsible: string
  /** Separated MAINTENANCE ACTIVITY / work description */
  excelActivity: string
  /** Base REMARKS column (for non-shifted rows) */
  baseRemarks: string
  /** Exact DATE label for condition-based rows ("As required" / "Based on operating hours") */
  conditionDateLabel?: string
  checklist: string[]
}

/**
 * Single Source of Truth (Jan 2026 – Mar 2027):
 * - 29 dated recurring schedules -> exactly 410 dated tasks (03/01/2026 – 27/03/2027, 0 Sundays)
 * - 3 condition / operating-hour-based schedules
 * - Every EQUIPMENT NAME strictly follows "ZONE X - Equipment Name" with maintenance work
 *   cleanly separated into MAINTENANCE ACTIVITY / checklist.
 */
export const EXCEL_PM_CATALOG: readonly ExcelScheduleDef[] = [
  // =========================================================================
  // 1. EVERY 2 WEEKS — Fortnightly Saturdays starting 03/01/2026 (6 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-e:3in1-cleaning",
    equipment: "ZONE E - 3-in-1 Machine",
    srs: "24-24-8",
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 2 weeks",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Full cleaning and sanitisation (Cleaning Machine)",
    baseRemarks: "",
    checklist: ["Full cleaning and sanitisation (Cleaning Machine)"],
  },
  {
    sourceKey: "excel2026:zone-e:3in1-greasing",
    equipment: "ZONE E - 3-in-1 Machine",
    srs: "24-24-8",
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 2 weeks",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Greasing and lubrication (Do Greasing & Lubricating)",
    baseRemarks: "",
    checklist: ["Greasing and lubrication (Do Greasing & Lubricating)"],
  },
  {
    sourceKey: "excel2026:zone-e:autoscrambler",
    equipment: "ZONE E - Autoscrambler Machine",
    srs: null,
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF",
    excelFrequency: "Every 2 weeks",
    excelResponsible: "Alif",
    excelActivity: "Check rotating parts, greasing and lubrication",
    baseRemarks: "",
    checklist: ["Check rotating parts, greasing and lubrication"],
  },
  {
    sourceKey: "excel2026:zone-f:labelling-greasing",
    equipment: "ZONE F - Labelling Machine",
    srs: "D200904-164 / 25051201 / 25051202",
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 2 weeks",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Greasing and lubrication (Do Greasing & Lubricating)",
    baseRemarks: "",
    checklist: ["Greasing and lubrication (Do Greasing & Lubricating)"],
  },
  {
    sourceKey: "excel2026:zone-f:robotic-arm",
    equipment: "ZONE F - Robotic Arm Machine",
    srs: null,
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 2 weeks",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Inspect housing and rotating parts; lubricate moving parts",
    baseRemarks: "",
    checklist: ["Inspect housing and rotating parts; lubricate moving parts"],
  },
  {
    sourceKey: "excel2026:zone-g:air-compressor-oil-filter",
    equipment: "ZONE G - Air Compressor (3 units)",
    srs: null,
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 2 weeks",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Check engine oil and filter condition",
    baseRemarks: "",
    checklist: ["Check engine oil and filter condition"],
  },

  // =========================================================================
  // 2. MONTHLY — Anchor dates 5th, 10th, 15th, 20th (Sun→Mon +1 day shifted) (12 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-b:transfer-pump-operation",
    equipment: "ZONE B - Transfer Pump",
    srs: null,
    startDate: "2026-01-05",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Check operation and performance (Check Pump Operation)",
    baseRemarks: "",
    checklist: ["Check operation and performance (Check Pump Operation)"],
  },
  {
    sourceKey: "excel2026:zone-e:blower",
    equipment: "ZONE E - Blower",
    srs: null,
    startDate: "2026-01-05",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF",
    excelFrequency: "Monthly",
    excelResponsible: "Alif",
    excelActivity: "Cleaning and inspection (Cleaning Blower)",
    baseRemarks: "",
    checklist: ["Cleaning and inspection (Cleaning Blower)"],
  },
  {
    sourceKey: "excel2026:zone-a:raw-water-tank",
    equipment: "ZONE A - Raw Water Tank",
    srs: null,
    startDate: "2026-01-10",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Cleaning and sanitisation (Cleaning Raw Tank)",
    baseRemarks: "",
    checklist: ["Cleaning and sanitisation (Cleaning Raw Tank)"],
  },
  {
    sourceKey: "excel2026:zone-b:uv-unit",
    equipment: "ZONE B - UV Unit",
    srs: null,
    startDate: "2026-01-10",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "HASMI",
    excelFrequency: "Monthly",
    excelResponsible: "Hasmi",
    excelActivity: "Check lamp condition and indicator (Check Indicator on UV Light)",
    baseRemarks: "",
    checklist: ["Check lamp condition and indicator (Check Indicator on UV Light)"],
  },
  {
    sourceKey: "excel2026:zone-c:filtered-water-tank",
    equipment: "ZONE C - Filtered Water Tank",
    srs: null,
    startDate: "2026-01-10",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Cleaning and sanitisation (Cleaning Filtered Tank)",
    baseRemarks: "",
    checklist: ["Cleaning and sanitisation (Cleaning Filtered Tank)"],
  },
  {
    sourceKey: "excel2026:zone-f:labelling-monthly",
    equipment: "ZONE F - Labelling Machine",
    srs: "D200904-164 / 25051201 / 25051202",
    startDate: "2026-01-10",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Check electrical components, greasing and clean machine",
    baseRemarks: "",
    checklist: ["Check electrical components, greasing and clean machine"],
  },
  {
    sourceKey: "excel2026:zone-a:well-pump-flow",
    equipment: "ZONE A - Well Pump",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Check flow rate and water condition",
    baseRemarks: "",
    checklist: ["Check flow rate and water condition"],
  },
  {
    sourceKey: "excel2026:zone-c:filtered-water-piping",
    equipment: "ZONE C - Filtered Water Piping",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Cleaning and flushing (Cleaning Filtered Water Piping)",
    baseRemarks: "",
    checklist: ["Cleaning and flushing (Cleaning Filtered Water Piping)"],
  },
  {
    sourceKey: "excel2026:zone-e:precision-filter",
    equipment: "ZONE E - Precision Filter",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Replace filter cartridge (Replace Precision Filter)",
    baseRemarks: "",
    checklist: ["Replace filter cartridge (Replace Precision Filter)"],
  },
  {
    sourceKey: "excel2026:zone-b:transfer-pump-electrical",
    equipment: "ZONE B - Transfer Pump",
    srs: null,
    startDate: "2026-01-20",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Check electrical terminals and connections",
    baseRemarks: "",
    checklist: ["Check electrical terminals and connections"],
  },
  {
    sourceKey: "excel2026:zone-c:rinsing-piping",
    equipment: "ZONE C - Rinsing Piping",
    srs: null,
    startDate: "2026-01-20",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Cleaning and flushing (Cleaning Rinsing Piping)",
    baseRemarks: "",
    checklist: ["Cleaning and flushing (Cleaning Rinsing Piping)"],
  },
  {
    sourceKey: "excel2026:zone-g:sealer-machine",
    equipment: "ZONE G - Sealer Machine",
    srs: null,
    startDate: "2026-01-20",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Monthly",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Check motor and belt system",
    baseRemarks: "",
    checklist: ["Check motor and belt system"],
  },

  // =========================================================================
  // 3. EVERY 3 MONTHS — Quarterly (Sun→Mon +1 day shifted) (3 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-a:well-flushing",
    equipment: "ZONE A - Well (Well 3, 4, 7 & 8)",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 3,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 3 months",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Flushing",
    baseRemarks: "",
    checklist: ["Flushing"],
  },
  {
    sourceKey: "excel2026:zone-g:air-compressor-inlet-valve",
    equipment: "ZONE G - Air Compressor (3 units)",
    srs: null,
    startDate: "2026-02-21",
    intervalUnit: "MONTH",
    intervalCount: 3,
    picRole: "ALIF",
    excelFrequency: "Every 3 months",
    excelResponsible: "Alif",
    excelActivity: "Check inlet valve",
    baseRemarks: "",
    checklist: ["Check inlet valve"],
  },
  {
    sourceKey: "excel2026:zone-g:genset",
    equipment: "ZONE G - Genset",
    srs: null,
    startDate: "2026-03-26",
    intervalUnit: "MONTH",
    intervalCount: 3,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 3 months",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Check engine oil and filter",
    baseRemarks: "",
    checklist: ["Check engine oil and filter"],
  },

  // =========================================================================
  // 4. EVERY 6 MONTHS — Half-Yearly (Sun→Mon +1 day shifted) (5 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-b:activated-carbon-6m",
    equipment: "ZONE B - Activated Carbon Filter",
    srs: "8613 2551 36362",
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 6 months",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Inspect / backwash / replace filter media",
    baseRemarks: "",
    checklist: ["Inspect / backwash / replace filter media"],
  },
  {
    sourceKey: "excel2026:zone-b:precision-filter-6m",
    equipment: "ZONE B - Precision Filter (5 & 10 micron)",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 6 months",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Replace filter cartridge (Replace Precision Filter)",
    baseRemarks: "",
    checklist: ["Replace filter cartridge (Replace Precision Filter)"],
  },
  {
    sourceKey: "excel2026:zone-b:sand-filter-6m",
    equipment: "ZONE B - Sand Filter",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 6 months",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Inspect / backwash / replace filter media",
    baseRemarks: "",
    checklist: ["Inspect / backwash / replace filter media"],
  },
  {
    sourceKey: "excel2026:zone-g:air-compressor-oil-separator",
    equipment: "ZONE G - Air Compressor (3 units)",
    srs: null,
    startDate: "2026-02-21",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 6 months",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Check / replace oil separator",
    baseRemarks: "",
    checklist: ["Check / replace oil separator"],
  },
  {
    sourceKey: "excel2026:zone-b:hollow-membrane-6m",
    equipment: "ZONE B - Hollow Membrane",
    srs: "8613 2551 36362",
    startDate: "2026-06-01",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 6 months",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Inspect condition, backwash and check pressure gauge",
    baseRemarks: "",
    checklist: ["Inspect condition, backwash and check pressure gauge"],
  },

  // =========================================================================
  // 5. YEARLY — Existing 2026 Zone B records (3 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-b:activated-carbon-yearly",
    equipment: "ZONE B - Activated Carbon Filter",
    srs: "8613 2551 36362",
    startDate: "2026-06-16",
    intervalUnit: "MONTH",
    intervalCount: 12,
    picRole: "ALIF",
    excelFrequency: "Yearly (existing 2026 record)",
    excelResponsible: "Alif",
    excelActivity: "Annual replacement (confirm interval)",
    baseRemarks: "Verify Zone B interval (6-monthly vs yearly)",
    checklist: ["Annual replacement (confirm interval)"],
  },
  {
    sourceKey: "excel2026:zone-b:hollow-membrane-yearly",
    equipment: "ZONE B - Hollow Membrane",
    srs: "8613 2551 36362",
    startDate: "2026-06-16",
    intervalUnit: "MONTH",
    intervalCount: 12,
    picRole: "ALIF",
    excelFrequency: "Yearly (existing 2026 record)",
    excelResponsible: "Alif",
    excelActivity: "Annual replacement (confirm interval)",
    baseRemarks: "Verify Zone B interval (6-monthly vs yearly)",
    checklist: ["Annual replacement (confirm interval)"],
  },
  {
    sourceKey: "excel2026:zone-b:quartz-filter-yearly",
    equipment: "ZONE B - Quartz Filter",
    srs: "8613 2551 36362",
    startDate: "2026-06-16",
    intervalUnit: "MONTH",
    intervalCount: 12,
    picRole: "ALIF",
    excelFrequency: "Yearly (existing 2026 record)",
    excelResponsible: "Alif",
    excelActivity: "Replace filter media (confirm interval)",
    baseRemarks: "Verify Zone B interval (6-monthly vs yearly)",
    checklist: ["Replace filter media (confirm interval)"],
  },

  // =========================================================================
  // 6. CONDITION / OPERATING-HOURS TRIGGERED (Rows 413–415) (3 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-a:well-pump-corrective",
    equipment: "ZONE A - Well Pump",
    srs: null,
    startDate: "2026-12-17",
    intervalUnit: "CONDITION",
    intervalCount: 0,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "As required (corrective)",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Replace if faulty / low flow rate persists",
    baseRemarks: "Condition / Operating-hour triggered",
    conditionDateLabel: "As required",
    checklist: ["Replace if faulty / low flow rate persists"],
  },
  {
    sourceKey: "excel2026:zone-b:transfer-pump-corrective",
    equipment: "ZONE B - Transfer Pump",
    srs: null,
    startDate: "2026-12-17",
    intervalUnit: "CONDITION",
    intervalCount: 0,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "As required (corrective)",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Replace if faulty (Check Pump Operation)",
    baseRemarks: "Condition / Operating-hour triggered",
    conditionDateLabel: "As required",
    checklist: ["Replace if faulty (Check Pump Operation)"],
  },
  {
    sourceKey: "excel2026:zone-g:air-compressor-filter-hours",
    equipment: "ZONE G - Air Compressor (3 units)",
    srs: null,
    startDate: "2026-12-17",
    intervalUnit: "CONDITION",
    intervalCount: 350,
    picRole: "ALIF_SYUKRI",
    excelFrequency: "Every 300–400 operating hours",
    excelResponsible: "Alif / Syukri",
    excelActivity: "Replace filter (every 300–400 operating hours)",
    baseRemarks: "Condition / Operating-hour triggered",
    conditionDateLabel: "Based on operating hours",
    checklist: ["Replace filter (every 300–400 operating hours)"],
  },
] as const

const CATALOG_BY_KEY = new Map<string, ExcelScheduleDef>(
  EXCEL_PM_CATALOG.map((item) => [item.sourceKey, item])
)

const CATALOG_BY_EQUIPMENT = new Map<string, ExcelScheduleDef>(
  EXCEL_PM_CATALOG.map((item) => [item.equipment.trim().toLowerCase(), item])
)

export function getExcelCatalogEntry(schedule: {
  sourceKey?: string | null
  equipment?: string | null
}): ExcelScheduleDef | null {
  if (schedule.sourceKey) {
    const byKey = CATALOG_BY_KEY.get(schedule.sourceKey)
    if (byKey) return byKey
  }
  if (schedule.equipment) {
    const byEq = CATALOG_BY_EQUIPMENT.get(schedule.equipment.trim().toLowerCase())
    if (byEq) return byEq
  }
  return null
}

function formatDmy(ymd: string): string {
  const [y, m, d] = ymd.split("-")
  return `${d}/${m}/${y}`
}

/**
 * Computes the exact REMARKS string for an occurrence, including the
 * Sunday -> Monday (+1 day) shift remark (e.g., "Shifted from Sun 15/02/2026 (+1 day)").
 */
export function computeExcelRemarks(
  schedule: {
    sourceKey?: string | null
    equipment?: string | null
    startDate: string
    intervalUnit: string
    intervalCount: number
  },
  dueDate?: string | null
): string {
  if (isLegacy2026SourceKey(schedule.sourceKey)) {
    return ""
  }
  if (
    dueDate === "2026-10-03" &&
    (schedule.sourceKey === "excel2026:zone-b:activated-carbon-6m" ||
      schedule.sourceKey === "excel2026:zone-b:precision-filter-6m" ||
      schedule.sourceKey === "excel2026:zone-b:sand-filter-6m")
  ) {
    return "Completed 03/10/2026 (original legacy record)"
  }
  const catalog = getExcelCatalogEntry(schedule)
  if (schedule.intervalUnit === "CONDITION") {
    return catalog?.baseRemarks || "Condition / Operating-hour triggered"
  }
  if (dueDate && schedule.intervalUnit === "MONTH") {
    const dueDow = new Date(`${dueDate}T00:00:00Z`).getUTCDay()
    if (dueDow === 1) {
      const prevDay = addDays(dueDate, -1)
      const [anchorY, anchorM, anchorD] = schedule.startDate.split("-").map(Number)
      const [prevY, prevM, prevD] = prevDay.split("-").map(Number)
      const lastDayOfPrevMonth = new Date(Date.UTC(prevY, prevM, 0)).getUTCDate()
      const expectedDay = Math.min(anchorD, lastDayOfPrevMonth)
      const monthsDiff = (prevY - anchorY) * 12 + (prevM - anchorM)
      if (
        prevD === expectedDay &&
        monthsDiff >= 0 &&
        monthsDiff % Math.max(1, schedule.intervalCount) === 0
      ) {
        const shiftNote = `Shifted from Sun ${formatDmy(prevDay)} (+1 day)`
        return catalog?.baseRemarks ? `${shiftNote}; ${catalog.baseRemarks}` : shiftNote
      }
    }
  }
  return catalog?.baseRemarks || ""
}

export function getExcelDisplayMetadata(
  schedule: {
    sourceKey?: string | null
    equipment: string
    srs?: string | null
    startDate: string
    intervalUnit: string
    intervalCount: number
    checklist?: string[]
  },
  dueDate?: string | null
) {
  if (isLegacy2026SourceKey(schedule.sourceKey)) {
    const legacy = getLegacy2026Metadata(schedule.sourceKey!, dueDate)
    if (legacy) return legacy
  }
  const catalog = getExcelCatalogEntry(schedule)
  return {
    equipment: catalog?.equipment || schedule.equipment,
    srs: catalog ? catalog.srs : (schedule.srs ?? null),
    frequency: catalog?.excelFrequency || ruleLabel(schedule as PMRule),
    responsible: catalog?.excelResponsible || null,
    activity: catalog?.excelActivity || (schedule.checklist?.join(", ") || "-"),
    remarks: computeExcelRemarks(schedule, dueDate),
    conditionDateLabel: catalog?.conditionDateLabel || null,
  }
}

export function formatPmsEquipmentName(equipment: string): string {
  return equipment
}
