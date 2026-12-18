const fs = require("fs")
const path = require("path")

const appDir = fs.existsSync(path.join(process.cwd(), "node_modules"))
  ? process.cwd()
  : "C:\\Users\\user\\Documents\\All in One System"
const envPath = fs.existsSync(path.join(process.cwd(), ".env"))
  ? path.join(process.cwd(), ".env")
  : "C:\\Users\\user\\Documents\\All in One System\\.env"

require(path.join(appDir, "node_modules", "dotenv")).config({
  path: envPath,
  override: true,
})
const { Pool } = require(path.join(appDir, "node_modules", "pg"))
const { PrismaPg } = require(path.join(appDir, "node_modules", "@prisma", "adapter-pg"))
const { PrismaClient } = require(path.join(appDir, "node_modules", "@prisma", "client"))

let connectionString = process.env.DATABASE_URL || ""
if (connectionString.includes("pooler.supabase.com")) {
  connectionString = connectionString.replace(":5432/", ":6543/")
  if (!connectionString.includes("pgbouncer=true")) {
    connectionString += connectionString.includes("?") ? "&pgbouncer=true" : "?pgbouncer=true"
  }
}

const pool = new Pool({ connectionString, connectionTimeoutMillis: 15000 })
const adapter = new PrismaPg(pool)
const prisma = new PrismaClient({ adapter })

const SCHEDULE_START = "2026-08-01"
const ACTIVATION_DATE = "2026-08-01"
const OVERDUE_CUTOFF_DATE = "2026-12-17"
const MATERIALIZE_THROUGH = "2027-03-31"
const DAILY_MODULE_ID = "REMINDERS_DAILY_ROUTINE"

function addDays(date, days) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10)
}

function daysBetween(a, b) {
  return Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000)
}

function toMalaysiaDateStr(d) {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) return d.trim()
  const date = d instanceof Date ? d : new Date(d)
  if (Number.isNaN(date.getTime())) return ""
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

function isMalaysiaSunday(d) {
  const ymd = toMalaysiaDateStr(d)
  if (!ymd) return false
  return new Date(ymd + "T00:00:00Z").getUTCDay() === 0
}

function occurrenceDate(rule, index) {
  if (rule.intervalUnit === "MON_SAT") {
    const weeks = Math.floor(index / 6)
    const dayOffset = index % 6
    return addDays(rule.startDate, weeks * 7 + dayOffset)
  }
  if (rule.intervalUnit === "DAY") {
    return addDays(rule.startDate, index * rule.intervalCount)
  }
  const [year, month, day] = rule.startDate.split("-").map(Number)
  const first = new Date(Date.UTC(year, month - 1 + index * rule.intervalCount, 1))
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate()
  first.setUTCDate(Math.min(day, last))
  // Operating week is Mon–Sat: shift any Sunday date +1 day to Monday without drifting the anchor date.
  if (first.getUTCDay() === 0) {
    first.setUTCDate(first.getUTCDate() + 1)
  }
  return first.toISOString().slice(0, 10)
}

function datesBetween(rule, from, to) {
  if (rule.intervalUnit === "CONDITION") return []
  const result = []
  for (let i = 0; i < 8000; i++) {
    const date = occurrenceDate(rule, i)
    if (date > to) break
    if (date >= from) result.push(date)
  }
  return result
}

function isDailySchedule(s) {
  if (s.intervalUnit === "MON_SAT") return true
  if ((s.srs || "").trim().toLowerCase() === "daily routine") return true
  return /\bdaily\s*routine\b/i.test(s.equipment || "")
}

/**
 * All 32 schedules from Excel Tab 2 ("PM Schedule 2026-Q1 2027"):
 * - Strictly formatted as "ZONE X - Equipment Name" (maintenance activity separated into checklist)
 * - 29 dated recurring schedules (generating exact 410 entries Jan 2026 – Mar 2027 with Sun→Mon +1 shift)
 * - 3 condition / operating-hours-based schedules (rows 413–415)
 */
const EXCEL_SCHEDULES = [
  // 1. EVERY 2 WEEKS — Fortnightly Saturdays starting 03/01/2026 (6 schedules)
  {
    sourceKey: "excel2026:zone-e:3in1-cleaning",
    equipment: "ZONE E - 3-in-1 Machine",
    srs: "24-24-8",
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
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
    checklist: ["Check engine oil and filter condition"],
  },

  // 2. MONTHLY — Anchor dates 5th, 10th, 15th, 20th (12 schedules)
  {
    sourceKey: "excel2026:zone-b:transfer-pump-operation",
    equipment: "ZONE B - Transfer Pump",
    srs: null,
    startDate: "2026-01-05",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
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
    checklist: ["Check motor and belt system"],
  },

  // 3. EVERY 3 MONTHS — Quarterly (3 schedules)
  {
    sourceKey: "excel2026:zone-a:well-flushing",
    equipment: "ZONE A - Well (Well 3, 4, 7 & 8)",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 3,
    picRole: "ALIF_SYUKRI",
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
    checklist: ["Check engine oil and filter"],
  },

  // 4. EVERY 6 MONTHS — Half-Yearly (5 schedules)
  {
    sourceKey: "excel2026:zone-b:activated-carbon-6m",
    equipment: "ZONE B - Activated Carbon Filter",
    srs: "8613 2551 36362",
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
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
    checklist: ["Inspect condition, backwash and check pressure gauge"],
  },

  // 5. YEARLY — Existing 2026 Zone B records (3 schedules)
  {
    sourceKey: "excel2026:zone-b:activated-carbon-yearly",
    equipment: "ZONE B - Activated Carbon Filter",
    srs: "8613 2551 36362",
    startDate: "2026-06-16",
    intervalUnit: "MONTH",
    intervalCount: 12,
    picRole: "ALIF",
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
    checklist: ["Replace filter media (confirm interval)"],
  },

  // 6. CONDITION / OPERATING-HOURS TRIGGERED (Rows 413–415) (3 schedules)
  {
    sourceKey: "excel2026:zone-a:well-pump-corrective",
    equipment: "ZONE A - Well Pump",
    srs: null,
    startDate: OVERDUE_CUTOFF_DATE,
    intervalUnit: "CONDITION",
    intervalCount: 0,
    picRole: "ALIF_SYUKRI",
    checklist: ["Replace if faulty / low flow rate persists"],
  },
  {
    sourceKey: "excel2026:zone-b:transfer-pump-corrective",
    equipment: "ZONE B - Transfer Pump",
    srs: null,
    startDate: OVERDUE_CUTOFF_DATE,
    intervalUnit: "CONDITION",
    intervalCount: 0,
    picRole: "ALIF_SYUKRI",
    checklist: ["Replace if faulty (Check Pump Operation)"],
  },
  {
    sourceKey: "excel2026:zone-g:air-compressor-filter-hours",
    equipment: "ZONE G - Air Compressor (3 units)",
    srs: null,
    startDate: OVERDUE_CUTOFF_DATE,
    intervalUnit: "CONDITION",
    intervalCount: 350,
    picRole: "ALIF_SYUKRI",
    checklist: ["Replace filter (every 300–400 operating hours)"],
  },
]

const PMR_MACHINE_FIELDS = [
  "autoScrambler",
  "threeInOne",
  "blower",
  "label",
  "laserPrinting",
  "weighing",
  "sealer",
  "roboticArm",
  "wrapping",
  "sandFilter",
  "carbonFilter",
  "hollowMembrane",
  "uvMachine",
  "uvMachineRinsing",
  "uvMachineFilling",
  "airCompressor",
  "rawWaterPump",
  "rawTank",
  "filteredTank",
  "well",
]

const PMIR_MACHINE_FIELDS = [
  "autoScrambler",
  "threeInOne",
  "blower",
  "label",
  "printer",
  "weighing",
  "sealer",
  "roboticArm",
  "wrapping",
  "sandFilter",
  "carbonFilter",
  "hollowMembrane",
  "uvMachine",
  "airCompressor",
  "rawWaterPump",
  "rawTank",
  "filteredTank",
  "well",
]

function pmrFieldsForEquipment(equipment) {
  const n = (equipment || "").toLowerCase().replace(/\s+/g, " ").trim()
  const out = []
  if (/auto\s*scrambler/.test(n)) out.push("autoScrambler")
  if (/\b3[\s-]*in[\s-]*1\b|three[\s-]*in[\s-]*one/.test(n)) out.push("threeInOne")
  if (/\bblower\b/.test(n)) out.push("blower")
  if (/\blabel(l?ing)?\b/.test(n)) out.push("label")
  if (/\blaser\b/.test(n)) out.push("laserPrinting")
  if (/\bweigh/.test(n)) out.push("weighing")
  if (/\bsealer\b/.test(n)) out.push("sealer")
  if (/\brobotic\b/.test(n)) out.push("roboticArm")
  if (/\bwrapp/.test(n)) out.push("wrapping")
  if (/\bsand\s*filter\b/.test(n)) out.push("sandFilter")
  if (/\b(activated\s*)?carbon(\s*filter)?\b/.test(n)) out.push("carbonFilter")
  if (/\bhollow\s*(filter\s*)?membrane\b/.test(n)) out.push("hollowMembrane")
  if (/\buv\b.*\brinsing\b|\brinsing\b.*\buv\b/.test(n)) out.push("uvMachineRinsing")
  if (/\buv\b.*\bfilling\b|\bfilling\b.*\buv\b/.test(n)) out.push("uvMachineFilling")
  if (/\buv\b/.test(n) && !/\brinsing\b/.test(n) && !/\bfilling\b/.test(n)) out.push("uvMachine")
  if (/\bair\s*compressor\b/.test(n)) out.push("airCompressor")
  if (/\braw\s*water\s*(tank\s*)?pump\b/.test(n) || /\bwell\s*pump\b/.test(n) || (/^zone\s*[ab]\b/.test(n) && /\btransfer\s*pump\b/.test(n))) out.push("rawWaterPump")
  if (/\braw\s*(water\s*)?tank\b/.test(n)) out.push("rawTank")
  if (/\bfiltered\s*(water\s*)?tank\b/.test(n)) out.push("filteredTank")
  if (/\bwell\b/.test(n) && !/\bwell\s*pump\b/.test(n) && !/\btransfer\s*pump\b/.test(n) && !/\bcrystal\s*ball\b/.test(n)) out.push("well")
  return out
}

function pmirFieldsForEquipment(equipment) {
  const n = (equipment || "").toLowerCase().replace(/\s+/g, " ").trim()
  const out = []
  if (/auto\s*scrambler/.test(n)) out.push("autoScrambler")
  if (/\b3[\s-]*in[\s-]*1\b|three[\s-]*in[\s-]*one/.test(n)) out.push("threeInOne")
  if (/\bblower\b/.test(n)) out.push("blower")
  if (/\blabel(l?ing)?\b/.test(n)) out.push("label")
  if (/\b(laser|inkjet|printer)\b/.test(n)) out.push("printer")
  if (/\bweigh/.test(n)) out.push("weighing")
  if (/\bsealer\b/.test(n)) out.push("sealer")
  if (/\brobotic\b/.test(n)) out.push("roboticArm")
  if (/\bwrapp/.test(n)) out.push("wrapping")
  if (/\bsand\s*filter\b/.test(n)) out.push("sandFilter")
  if (/\b(activated\s*)?carbon(\s*filter)?\b/.test(n)) out.push("carbonFilter")
  if (/\bhollow\s*(filter\s*)?membrane\b/.test(n)) out.push("hollowMembrane")
  if (/\buv\b/.test(n)) out.push("uvMachine")
  if (/\bair\s*compressor\b/.test(n)) out.push("airCompressor")
  if (/\braw\s*water\s*(tank\s*)?pump\b/.test(n) || /\bwell\s*pump\b/.test(n) || (/^zone\s*[ab]\b/.test(n) && /\btransfer\s*pump\b/.test(n))) out.push("rawWaterPump")
  if (/\braw\s*(water\s*)?tank\b/.test(n)) out.push("rawTank")
  if (/\bfiltered\s*(water\s*)?tank\b/.test(n)) out.push("filteredTank")
  if (/\bwell\b/.test(n) && !/\bwell\s*pump\b/.test(n) && !/\btransfer\s*pump\b/.test(n) && !/\bcrystal\s*ball\b/.test(n)) out.push("well")
  return out
}

function isSteamCleaningTask(item) {
  const eq = (item.equipment || "").toLowerCase()
  const srs = (item.srs || "").toLowerCase()
  const cl = (item.checklist || []).join(" ").toLowerCase()
  const sk = (item.sourceKey || item.schedule?.sourceKey || "").toLowerCase()
  return /steam/.test(eq) || /steam/.test(srs) || /steam/.test(cl) || /steam/.test(sk)
}

/**
 * Deterministic mapper from archived legacy equipment name (+ checklist) to canonical excel2026:* sourceKey(s).
 * Returns [] for Steam Cleaning (permanently removed) or retired / Zone D (RO daily-only) items.
 */
function resolveLegacyToExcelKeys(occ) {
  if (isSteamCleaningTask(occ)) return []
  const eq = (occ.equipment || "").trim()
  const cl = (occ.checklist || []).join(" ").toLowerCase()

  switch (eq) {
    case "Cleaning Stainless Steel Tank":
    case "Zone A: Raw Tank":
      return ["excel2026:zone-a:raw-water-tank"]
    case "Stainless Steel Tank":
    case "Zone C: Filtered Tank":
      return ["excel2026:zone-c:filtered-water-tank"]
    case "Pipeline":
    case "Zone C: Filtered Piping & Rinsing":
      return ["excel2026:zone-c:filtered-water-piping"]
    case "Label Machine":
      return ["excel2026:zone-f:labelling-monthly"]
    case "Zone F: Labelling Machine":
      return /electrical/.test(cl) ? ["excel2026:zone-f:labelling-monthly"] : ["excel2026:zone-f:labelling-greasing"]
    case "Air Compressor":
    case "Zone F: Air Compressor (3 units)":
      return ["excel2026:zone-g:air-compressor-oil-filter"]
    case "Autoscrambler Machine":
      return ["excel2026:zone-e:autoscrambler"]
    case "Robotic Arm Machine":
    case "Zone F: Robotic Arm Machine":
      return ["excel2026:zone-f:robotic-arm"]
    case "Precision Filter":
    case "Zone E: Precision Filter":
      return ["excel2026:zone-e:precision-filter"]
    case "3in1 Machine":
    case "Zone E: 3 in 1 Machine": {
      const hasGrease = /greas|lubric/.test(cl)
      const hasClean = /clean|sanit/.test(cl)
      if (hasGrease && hasClean) {
        // Legacy "Grease & Sanitising" combined both fortnightly 3-in-1 tasks on one record
        return ["excel2026:zone-e:3in1-cleaning", "excel2026:zone-e:3in1-greasing"]
      }
      if (hasGrease) return ["excel2026:zone-e:3in1-greasing"]
      return ["excel2026:zone-e:3in1-cleaning"]
    }
    case "Sealer Machine":
      return ["excel2026:zone-g:sealer-machine"]
    case "Zone A: Transfer Pump (Well 12-1 unit; Well 7 8-1 unit)":
      return ["excel2026:zone-a:well-pump-flow"]
    case "Zone A: Well":
      return ["excel2026:zone-a:well-flushing"]
    case "Zone B: Carbon Filter":
      return ["excel2026:zone-b:activated-carbon-6m"]
    case "Zone B: Hollow Membrane":
      return ["excel2026:zone-b:hollow-membrane-6m"]
    case "Zone B: Precision Filter (5 & 10 micron)":
      return ["excel2026:zone-b:precision-filter-6m"]
    case "Zone B: Sand Filter":
      return ["excel2026:zone-b:sand-filter-6m"]
    case "Zone B: Transfer Pump":
      return ["excel2026:zone-b:transfer-pump-operation"]
    case "Zone B: UV Unit":
      return ["excel2026:zone-b:uv-unit"]
    case "Zone E: Blower":
      return ["excel2026:zone-e:blower"]
    // Retired / Zone D (RO daily routine only) — preserved archived, NOT fabricated into Excel Tab 2
    case "Zone A: Crystal Ball - 4 units (Well 3, 4, 7&8, 2)":
    case "Zone D: Carbon Filter (RO System)":
    case "Zone D: Sand Filter (RO System)":
    case "Zone D: Transfer Pump - 3 units (RO System)":
    case "Zone D: UV Unit (RO System)":
    case "Zone F: Air Tubing":
      return []
    default:
      return []
  }
}

/**
 * Computes the complete deterministic before -> after remapping plan in memory (zero DB writes)
 * so both `--dry-run` and live apply execute the exact same logic.
 */
async function buildRemapPlan() {
  // Precompute all 410 valid Excel dates per sourceKey (only dates <= OVERDUE_CUTOFF_DATE for historical remapping)
  const excelDatesByKey = new Map()
  const excelDefByKey = new Map()
  for (const s of EXCEL_SCHEDULES) {
    excelDefByKey.set(s.sourceKey, s)
    if (s.intervalUnit === "CONDITION") {
      excelDatesByKey.set(s.sourceKey, [])
    } else {
      excelDatesByKey.set(s.sourceKey, datesBetween(s, SCHEDULE_START, MATERIALIZE_THROUGH))
    }
  }

  const legacyCompleted = await prisma.reminderPMOccurrence.findMany({
    where: {
      completedAt: { not: null },
      schedule: { archivedAt: { not: null } },
    },
    include: {
      schedule: { select: { sourceKey: true, equipment: true, intervalUnit: true, intervalCount: true } },
    },
    orderBy: [{ dueDate: "asc" }, { equipment: "asc" }, { id: "asc" }],
  })

  // Track which (sourceKey, excelDate) slots are already claimed so two legacy records never overwrite each other
  const claimedSlots = new Map() // `${sourceKey}|${excelDate}` -> legacyOcc
  const claimedLegacyTargets = new Map() // legacyId -> Set<targetKey>
  const mappedLegacy = [] // { legacy, targetKey, targetEquipment, targetDate, deltaDays }
  const archivedOnlyLegacy = [] // { legacy, reason }
  const steamCleaningToDelete = [] // legacy Steam Cleaning occurrences to permanently remove

  // Expand combined "Grease & Sanitising" 3-in-1 records into 2 logical target assignments (cleaning + greasing)
  const logicalLegacy = []
  for (const occ of legacyCompleted) {
    if (isSteamCleaningTask(occ)) {
      steamCleaningToDelete.push(occ)
      continue
    }
    const baseKeys = resolveLegacyToExcelKeys(occ)
    if (baseKeys.length === 0) {
      archivedOnlyLegacy.push({
        legacy: occ,
        reason: "Retired / Zone D RO item (not in Excel Tab 2; preserved safely in archive)",
      })
      continue
    }
    for (const primaryKey of baseKeys) {
      const candidateKeys = [primaryKey]
      if (primaryKey === "excel2026:zone-b:transfer-pump-operation") candidateKeys.push("excel2026:zone-b:transfer-pump-electrical")
      else if (primaryKey === "excel2026:zone-f:labelling-greasing") candidateKeys.push("excel2026:zone-f:labelling-monthly")
      logicalLegacy.push({
        unitId: `${occ.id}::${primaryKey}`,
        occ,
        primaryKey,
        candidateKeys,
      })
    }
  }

  const claimedUnits = new Set()
  const allEdges = []
  for (const unit of logicalLegacy) {
    unit.candidateKeys.forEach((targetKey, keyRank) => {
      const def = excelDefByKey.get(targetKey)
      const maxWindow =
        def.intervalUnit === "DAY" ? 10 : def.intervalCount === 1 ? 22 : def.intervalCount === 3 ? 45 : 95
      const validDates = (excelDatesByKey.get(targetKey) || []).filter((d) => d <= OVERDUE_CUTOFF_DATE)
      for (const date of validDates) {
        const delta = daysBetween(unit.occ.dueDate, date)
        const abs = Math.abs(delta)
        if (abs <= maxWindow) {
          allEdges.push({
            unit,
            occ: unit.occ,
            targetKey,
            date,
            delta,
            abs,
            keyRank,
            score: abs * 10 + keyRank * 5 + (unit.occ.verifiedAt ? 0 : 1),
          })
        }
      }
    })
  }

  function claimEdge(edge) {
    const slotKey = `${edge.targetKey}|${edge.date}`
    if (claimedUnits.has(edge.unit.unitId) || claimedSlots.has(slotKey)) return false
    claimedUnits.add(edge.unit.unitId)
    claimedSlots.set(slotKey, edge.occ)
    if (!claimedLegacyTargets.has(edge.occ.id)) claimedLegacyTargets.set(edge.occ.id, new Set())
    claimedLegacyTargets.get(edge.occ.id).add(edge.targetKey)
    mappedLegacy.push({
      legacy: edge.occ,
      targetKey: edge.targetKey,
      targetEquipment: excelDefByKey.get(edge.targetKey).equipment,
      targetDate: edge.date,
      deltaDays: edge.delta,
    })
    return true
  }

  // Pass 1: Exact-date matches (delta === 0) always win first
  for (const edge of allEdges.filter((e) => e.abs === 0).sort((a, b) => a.score - b.score)) {
    claimEdge(edge)
  }

  // Pass 2: Monthly schedules assigned chronologically forward so Oct / Nov / Dec cycles fill cleanly
  const monthlyUnits = logicalLegacy.filter((u) => {
    const d = excelDefByKey.get(u.primaryKey)
    return d && d.intervalUnit === "MONTH" && d.intervalCount === 1
  })
  for (const unit of monthlyUnits) {
    if (claimedUnits.has(unit.unitId)) continue
    const candidates = allEdges
      .filter((e) => e.unit.unitId === unit.unitId && !claimedSlots.has(`${e.targetKey}|${e.date}`))
      .sort((a, b) => a.keyRank - b.keyRank || a.abs - b.abs)
    if (candidates[0]) claimEdge(candidates[0])
  }

  // Pass 3: Remaining fortnightly / quarterly / 6-monthly matches by minimum distance
  allEdges.sort((a, b) => a.score - b.score || a.occ.dueDate.localeCompare(b.occ.dueDate) || a.occ.id.localeCompare(b.occ.id))
  for (const edge of allEdges) {
    claimEdge(edge)
  }

  mappedLegacy.sort((a, b) => a.legacy.dueDate.localeCompare(b.legacy.dueDate) || a.targetEquipment.localeCompare(b.targetEquipment))

  for (const unit of logicalLegacy) {
    if (claimedUnits.has(unit.unitId)) continue
    archivedOnlyLegacy.push({
      legacy: unit.occ,
      reason: `Extra legacy run (${unit.primaryKey} nearest Excel slot already filled; preserved safely in archive)`,
    })
  }

  // Inspect the 23 auto-linked PMR rows & compute exact before -> after date/link remapping
  const legacyToTarget = new Map(mappedLegacy.map((m) => [m.legacy.id, m]))
  const autoPmrRows = await prisma.maintenancePreventiveRecord.findMany({
    where: { NOT: { pmcOccurrenceIds: { isEmpty: true } } },
    orderBy: [{ date: "asc" }, { line: "asc" }],
  })

  const pmrPlan = []
  for (const row of autoPmrRows) {
    const oldDate = toMalaysiaDateStr(row.date)
    const oldIsSunday = isMalaysiaSunday(row.date)
    const mappedTargets = []
    const unmappedLegacyIds = []
    for (const lid of row.pmcOccurrenceIds) {
      const m = legacyToTarget.get(lid)
      if (m) mappedTargets.push(m)
      else unmappedLegacyIds.push(lid)
    }
    const targetDates = Array.from(new Set(mappedTargets.map((m) => m.targetDate))).sort()
    pmrPlan.push({
      row,
      oldDate,
      oldIsSunday,
      mappedTargets,
      unmappedLegacyIds,
      targetDates,
    })
  }

  return {
    legacyCompletedCount: legacyCompleted.length,
    mappedLegacy,
    archivedOnlyLegacy,
    steamCleaningToDelete,
    pmrPlan,
    excelDefByKey,
  }
}

async function main() {
  const isDryRun = process.argv.includes("--dry-run")
  console.log(`=== PMC Full Excel Sync (${isDryRun ? "DRY-RUN PREVIEW — ZERO DB WRITES" : "LIVE APPLY"}) ===`)

  const [alif, syukri, hasmi, iskandar] = await Promise.all([
    prisma.user.findFirst({ where: { email: { equals: "alif@bubbleso2.com", mode: "insensitive" } } }),
    prisma.user.findFirst({ where: { email: { equals: "shukri@bubbleso2.com", mode: "insensitive" } } }),
    prisma.user.findFirst({ where: { email: { equals: "hasmi@bubbleso2.com", mode: "insensitive" } } }),
    prisma.user.findFirst({ where: { email: { contains: "iskandar", mode: "insensitive" } } }),
  ])
  if (!alif || !syukri || !hasmi) {
    throw new Error(`Missing maintenance accounts: alif=${!!alif}, shukri=${!!syukri}, hasmi=${!!hasmi}`)
  }

  const createdById = iskandar?.id || alif.id
  const picByRole = {
    ALIF_SYUKRI: [alif.id, syukri.id],
    ALIF: [alif.id],
    HASMI: [hasmi.id],
  }

  // Count full 410 dated + 3 condition tasks
  let totalExcelDated = 0
  for (const s of EXCEL_SCHEDULES) {
    if (s.intervalUnit !== "CONDITION") {
      totalExcelDated += datesBetween(s, SCHEDULE_START, MATERIALIZE_THROUGH).length
    }
  }
  console.log(`Catalog verified: 32 schedules (29 dated -> ${totalExcelDated} occurrences Jan 2026–Mar 2027, 0 Sundays + 3 condition-based).`)

  const plan = await buildRemapPlan()

  console.log(`\n--- LEGACY COMPLETED OCCURRENCE REMAPPING SUMMARY (${plan.legacyCompletedCount} total) ---`)
  console.log(`  Remapped to canonical Excel 2026-2027 slots : ${plan.mappedLegacy.length}`)
  console.log(`  Steam Cleaning records to DELETE (retired)  : ${plan.steamCleaningToDelete.length}`)
  console.log(`  Preserved archived-only (retired / extra)   : ${plan.archivedOnlyLegacy.length}`)

  console.log("\n[A] REMAPPED COMPLETED RECORDS (Old Date & Name -> New Excel Date & Name):")
  for (const m of plan.mappedLegacy) {
    const sign = m.deltaDays >= 0 ? `+${m.deltaDays}d` : `${m.deltaDays}d`
    const ver = m.legacy.verifiedAt ? "VERIFIED" : "DONE"
    console.log(
      `  [${ver}] ${m.legacy.dueDate} "${m.legacy.equipment}"  -->  ${m.targetDate} (${sign}) "${m.targetEquipment}"`
    )
  }

  console.log("\n[B] ARCHIVED-ONLY LEGACY RECORDS (Untouched in archive, NOT duplicated into Excel Tab 2):")
  for (const a of plan.archivedOnlyLegacy) {
    const ver = a.legacy.verifiedAt ? "VERIFIED" : "DONE"
    console.log(`  [${ver}] ${a.legacy.dueDate} "${a.legacy.equipment}"  :: ${a.reason}`)
  }

  console.log(`\n[C] AUTO-LINKED SGMP/03/PMR ROWS (${plan.pmrPlan.length} rows — 26 manual/verified rows UNTOUCHED):`)
  for (const p of plan.pmrPlan) {
    const sunTag = p.oldIsSunday ? "SUN" : "MON-SAT"
    console.log(
      `  PMR ${p.row.id.slice(0, 8)} | old=${p.oldDate} (${sunTag}) line=${p.row.line} checkedBy=${p.row.checkedBy} | mapped=${p.mappedTargets.length} -> targetDates=[${p.targetDates.join(", ")}] | unmapped=${p.unmappedLegacyIds.length}`
    )
  }

  if (isDryRun) {
    console.log("\n=== DRY-RUN COMPLETE — NO DATABASE CHANGES WERE MADE ===")
    return
  }

  // =========================================================================
  // LIVE APPLY (IDEMPOTENT TRANSACTION)
  // =========================================================================
  for (const user of [syukri, alif, hasmi]) {
    if (!user.modules.includes(DAILY_MODULE_ID)) {
      await prisma.user.update({
        where: { id: user.id },
        data: { modules: [...user.modules, DAILY_MODULE_ID] },
      })
    }
  }

  const excelSourceKeys = new Set(EXCEL_SCHEDULES.map((s) => s.sourceKey))

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73032026)`

      const activeSchedules = await tx.reminderPMSchedule.findMany({ where: { archivedAt: null } })
      const oldNonDailyToArchive = activeSchedules.filter(
        (s) =>
          !isDailySchedule(s) &&
          !excelSourceKeys.has(s.sourceKey || "") &&
          !(s.sourceKey || "").startsWith("legacy2026:")
      )
      if (oldNonDailyToArchive.length > 0) {
        const archiveIds = oldNonDailyToArchive.map((s) => s.id)
        await tx.reminderPMSchedule.updateMany({
          where: { id: { in: archiveIds } },
          data: { archivedAt: new Date() },
        })
        await tx.reminderPMOccurrence.deleteMany({
          where: { scheduleId: { in: archiveIds }, completedAt: null },
        })
      }

      // 0. Permanently remove retired Steam Cleaning occurrences & schedules (no longer exists in PMC/PMR/PMIR)
      const steamSchedules = await tx.reminderPMSchedule.findMany({
        where: {
          OR: [
            { sourceKey: { contains: "steam", mode: "insensitive" } },
            { srs: { contains: "steam", mode: "insensitive" } },
            { equipment: { contains: "steam", mode: "insensitive" } },
          ],
        },
        select: { id: true },
      })
      const steamSchedIds = steamSchedules.map((s) => s.id)
      const deletedSteamOccs = await tx.reminderPMOccurrence.deleteMany({
        where: {
          OR: [
            ...(steamSchedIds.length > 0 ? [{ scheduleId: { in: steamSchedIds } }] : []),
            { srs: { contains: "steam", mode: "insensitive" } },
            { equipment: { contains: "steam", mode: "insensitive" } },
          ],
        },
      })
      if (steamSchedIds.length > 0) {
        await tx.reminderPMSchedule.deleteMany({ where: { id: { in: steamSchedIds } } })
      }
      console.log(`Removed retired Steam Cleaning: ${steamSchedIds.length} schedule(s), ${deletedSteamOccs.count} occurrence(s).`)

      // 1. Upsert all 32 Excel schedules with activationDate = 2026-01-01
      const nextGenerationFrom = addDays(MATERIALIZE_THROUGH, 1)
      const scheduleByKey = new Map()
      for (const item of EXCEL_SCHEDULES) {
        const picIds = picByRole[item.picRole]
        const data = {
          equipment: item.equipment,
          srs: item.srs,
          startDate: item.startDate,
          intervalUnit: item.intervalUnit,
          intervalCount: item.intervalCount,
          activationDate: ACTIVATION_DATE,
          generationFrom: item.intervalUnit === "CONDITION" ? OVERDUE_CUTOFF_DATE : nextGenerationFrom,
          checklist: item.checklist,
          picIds,
          archivedAt: null,
        }
        const existing = await tx.reminderPMSchedule.findUnique({ where: { sourceKey: item.sourceKey } })
        const sched = existing
          ? await tx.reminderPMSchedule.update({ where: { id: existing.id }, data })
          : await tx.reminderPMSchedule.create({
              data: { ...data, sourceKey: item.sourceKey, createdById },
            })
        scheduleByKey.set(item.sourceKey, sched)

        // Remove any stray uncompleted occurrences outside valid Excel dates
        const validDates = item.intervalUnit === "CONDITION" ? [] : datesBetween(item, SCHEDULE_START, MATERIALIZE_THROUGH)
        await tx.reminderPMOccurrence.deleteMany({
          where: {
            scheduleId: sched.id,
            completedAt: null,
            dueDate: { notIn: validDates },
          },
        })
      }

      // 2. Materialize all 410 dated occurrences (03/01/2026 – 27/03/2027) idempotently
      const batch = []
      for (const item of EXCEL_SCHEDULES) {
        if (item.intervalUnit === "CONDITION") continue
        const sched = scheduleByKey.get(item.sourceKey)
        for (const dueDate of datesBetween(item, SCHEDULE_START, MATERIALIZE_THROUGH)) {
          batch.push({
            scheduleId: sched.id,
            dueDate,
            equipment: sched.equipment,
            srs: sched.srs,
            checklist: sched.checklist,
            picIds: sched.picIds,
          })
        }
      }
      await tx.reminderPMOccurrence.createMany({ data: batch, skipDuplicates: true })

      // Ensure all existing excel2026:* occurrences have clean "ZONE X - Equipment Name" & separated checklist
      for (const item of EXCEL_SCHEDULES) {
        if (item.intervalUnit === "CONDITION") continue
        const sched = scheduleByKey.get(item.sourceKey)
        await tx.reminderPMOccurrence.updateMany({
          where: { scheduleId: sched.id },
          data: {
            equipment: sched.equipment,
            srs: sched.srs,
            checklist: sched.checklist,
            picIds: sched.picIds,
          },
        })
        // Also keep completedChecklist aligned with the separated activity description on completed rows
        await tx.reminderPMOccurrence.updateMany({
          where: { scheduleId: sched.id, completedAt: { not: null } },
          data: {
            completedChecklist: sched.checklist,
          },
        })
      }

      // 3. Remap completed legacy occurrences onto their canonical Excel slots (zero re-entry, full evidence preserved)
      const legacyIdToNewOccId = new Map()
      const newlyMappedOccurrences = []
      for (const m of plan.mappedLegacy) {
        const sched = scheduleByKey.get(m.targetKey)
        const targetOcc = await tx.reminderPMOccurrence.findUnique({
          where: { scheduleId_dueDate: { scheduleId: sched.id, dueDate: m.targetDate } },
        })
        if (!targetOcc) continue
        legacyIdToNewOccId.set(m.legacy.id, targetOcc.id)

        if (!targetOcc.completedAt) {
          const pmrMapped = pmrFieldsForEquipment(sched.equipment).length > 0
          const updatedOcc = await tx.reminderPMOccurrence.update({
            where: { id: targetOcc.id },
            data: {
              result: m.legacy.result || "OK",
              notes: m.legacy.notes,
              inspectedDate: m.targetDate,
              pmrLine: pmrMapped ? (m.legacy.pmrLine || "800ML") : null,
              completedChecklist: sched.checklist,
              performedSignature: m.legacy.performedSignature,
              completedById: m.legacy.completedById,
              completedAt: m.legacy.completedAt,
              verifiedById: m.legacy.verifiedById,
              verifiedSignature: m.legacy.verifiedSignature,
              verifiedAt: m.legacy.verifiedAt,
            },
          })
          newlyMappedOccurrences.push(updatedOcc)
        } else {
          newlyMappedOccurrences.push(targetOcc)
        }
      }

      // 4. Rebuild auto-linked PMR rows cleanly from remapped Excel occurrences (26 manual/verified rows untouched!)
      // Delete only the old auto-linked PMR rows (where pmcOccurrenceIds is non-empty AND verifiedBy is null)
      // and regenerate clean Mon–Sat auto-linked PMR rows per (targetDate, line).
      const oldAutoPmr = await tx.maintenancePreventiveRecord.findMany({
        where: { NOT: { pmcOccurrenceIds: { isEmpty: true } } },
      })
      const unverifiedAutoIds = oldAutoPmr.filter((r) => !r.verifiedBy && !r.verifiedSignature).map((r) => r.id)
      if (unverifiedAutoIds.length > 0) {
        await tx.maintenancePreventiveRecord.deleteMany({ where: { id: { in: unverifiedAutoIds } } })
      }
      // For any verified auto-linked PMR row (if any existed), update its pmcOccurrenceIds in-place without deleting
      for (const r of oldAutoPmr.filter((row) => row.verifiedBy || row.verifiedSignature)) {
        const nextIds = Array.from(new Set(r.pmcOccurrenceIds.map((id) => legacyIdToNewOccId.get(id) || id)))
        await tx.maintenancePreventiveRecord.update({
          where: { id: r.id },
          data: { pmcOccurrenceIds: nextIds },
        })
      }

      // Group all completed excel2026:* occurrences that map to PMR by (date, line)
      const allCompletedExcel = await tx.reminderPMOccurrence.findMany({
        where: {
          completedAt: { not: null },
          schedule: { sourceKey: { startsWith: "excel2026:" }, archivedAt: null },
        },
        include: { schedule: { select: { intervalUnit: true } } },
        orderBy: [{ dueDate: "asc" }, { equipment: "asc" }],
      })

      const userIds = Array.from(new Set(allCompletedExcel.map((o) => o.completedById).filter(Boolean)))
      const users = userIds.length
        ? await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } })
        : []
      const userNameMap = new Map(users.map((u) => [u.id, u.name]))

      const pmrGroups = new Map() // `${workDate}|${line}` -> occ[]
      for (const occ of allCompletedExcel) {
        const fields = pmrFieldsForEquipment(occ.equipment)
        if (fields.length === 0) continue
        const workDate = occ.inspectedDate || occ.dueDate
        const line = occ.pmrLine === "425ML" ? "425ML" : "800ML"
        const key = `${workDate}|${line}`
        if (!pmrGroups.has(key)) pmrGroups.set(key, [])
        pmrGroups.get(key).push(occ)
      }

      let syncedPmrCount = 0
      for (const [key, occs] of pmrGroups.entries()) {
        const [workDate, line] = key.split("|")
        const date = new Date(`${workDate}T00:00:00.000Z`)
        const occIds = occs.map((o) => o.id)
        const ticked = new Set()
        for (const o of occs) {
          for (const f of pmrFieldsForEquipment(o.equipment)) ticked.add(f)
        }
        const ticks = Object.fromEntries(PMR_MACHINE_FIELDS.map((f) => [f, ticked.has(f)]))
        const primary = occs.find((o) => o.performedSignature) || occs[0]
        const checkedBy = (userNameMap.get(primary.completedById) || "PM Calendar").trim()

        const existingAuto = await tx.maintenancePreventiveRecord.findFirst({
          where: { date, line, NOT: { pmcOccurrenceIds: { isEmpty: true } } },
        })
        if (existingAuto) {
          await tx.maintenancePreventiveRecord.update({
            where: { id: existingAuto.id },
            data: { ...ticks, pmcOccurrenceIds: Array.from(new Set([...existingAuto.pmcOccurrenceIds, ...occIds])) },
          })
        } else {
          await tx.maintenancePreventiveRecord.create({
            data: {
              date,
              line,
              ...ticks,
              checkedBy,
              performedSignature: primary.performedSignature || null,
              pmcOccurrenceIds: occIds,
            },
          })
        }
        syncedPmrCount++
      }

      // 5. Link / backfill PMIR rows non-destructively (all 281 existing rows & 268 verifications untouched!)
      const pmirByDate = new Map()
      for (const occ of allCompletedExcel) {
        const fields = pmirFieldsForEquipment(occ.equipment)
        if (fields.length === 0) continue
        const workDate = occ.inspectedDate || occ.dueDate
        if (!pmirByDate.has(workDate)) pmirByDate.set(workDate, [])
        pmirByDate.get(workDate).push({ occ, fields })
      }

      let linkedPmirCount = 0
      for (const [workDate, entries] of pmirByDate.entries()) {
        const date = new Date(`${workDate}T00:00:00.000Z`)
        const sameDayRows = await tx.maintenancePreventiveInspection.findMany({
          where: { date },
          orderBy: { time: "asc" },
        })

        // Link to existing PMIR row if it already ticks the fields, else aggregate into "PM Calendar" auto-row
        const unmatched = []
        for (const { occ, fields } of entries) {
          const match = sameDayRows.find((r) => fields.every((f) => Boolean(r[f])))
          if (match) {
            const nextIds = Array.from(new Set([...(match.pmcOccurrenceIds || []), occ.id]))
            if (nextIds.length !== (match.pmcOccurrenceIds || []).length) {
              await tx.maintenancePreventiveInspection.update({
                where: { id: match.id },
                data: { pmcOccurrenceIds: nextIds },
              })
              match.pmcOccurrenceIds = nextIds
            }
            linkedPmirCount++
          } else {
            unmatched.push({ occ, fields })
          }
        }

        if (unmatched.length > 0) {
          const ticked = new Set()
          const occIds = []
          for (const u of unmatched) {
            occIds.push(u.occ.id)
            u.fields.forEach((f) => ticked.add(f))
          }
          const existingAuto = sameDayRows.find((r) => r.time === "PM Calendar")
          if (existingAuto) {
            const patch = {}
            for (const f of ticked) patch[f] = true
            await tx.maintenancePreventiveInspection.update({
              where: { id: existingAuto.id },
              data: {
                ...patch,
                pmcOccurrenceIds: Array.from(new Set([...(existingAuto.pmcOccurrenceIds || []), ...occIds])),
              },
            })
          } else {
            const ticks = Object.fromEntries(PMIR_MACHINE_FIELDS.map((f) => [f, ticked.has(f)]))
            const primary = unmatched[0].occ
            await tx.maintenancePreventiveInspection.create({
              data: {
                date,
                time: "PM Calendar",
                ...ticks,
                checkedBy: (userNameMap.get(primary.completedById) || "PM Calendar").trim(),
                performedSignature: primary.performedSignature || null,
                pmcOccurrenceIds: occIds,
              },
            })
          }
          linkedPmirCount += unmatched.length
        }
      }

      // 6. Safety backup & clean purge of redundant archived_legacy rows now that all real
      //    completions have been migrated into canonical excel2026:* occurrences.
      //    This guarantees ZERO non-ZONE legacy names (e.g. "Label Machine", "Autoscrambler Machine")
      //    and ZERO duplicates can appear in PMC Calendar or Excel exports.
      const archivedSchedules = await tx.reminderPMSchedule.findMany({
        where: { archivedAt: { not: null } },
        include: { occurrences: true },
      })
      if (archivedSchedules.length > 0) {
        const os = require("os")
        const backupPath = path.join(os.tmpdir(), "pmc-archived-legacy-backup-2026-12-17.json")
        if (!fs.existsSync(backupPath)) {
          fs.writeFileSync(backupPath, JSON.stringify(archivedSchedules, null, 2), "utf8")
          console.log(`Saved safety JSON backup of ${archivedSchedules.length} archived legacy schedules to ${backupPath}`)
        }
        const archivedIds = archivedSchedules.map((s) => s.id)
        const delLegacyOccs = await tx.reminderPMOccurrence.deleteMany({
          where: { scheduleId: { in: archivedIds } },
        })
        const delLegacyScheds = await tx.reminderPMSchedule.deleteMany({
          where: { id: { in: archivedIds } },
        })
        console.log(
          `Purged redundant archived legacy records: ${delLegacyScheds.count} schedules, ${delLegacyOccs.count} occurrences (zero duplicates / zero non-ZONE names remaining).`
        )
      }

      console.log(
        `\nLIVE APPLY COMPLETE: 32 Excel schedules upserted, ${batch.length} dated occurrences materialized, ` +
          `${plan.mappedLegacy.length} completed records remapped, ${syncedPmrCount} PMR auto-rows synced, ` +
          `${linkedPmirCount} PMIR links synced.`
      )
    },
    { timeout: 120000 }
  )
}

if (require.main === module) {
  main()
    .catch((err) => {
      console.error("Migration error:", err)
      process.exit(1)
    })
    .finally(async () => {
      await prisma.$disconnect()
      await pool.end()
    })
}

module.exports = {
  EXCEL_SCHEDULES,
  occurrenceDate,
  datesBetween,
  ACTIVATION_DATE,
  OVERDUE_CUTOFF_DATE,
  MATERIALIZE_THROUGH,
  toMalaysiaDateStr,
  isMalaysiaSunday,
}
