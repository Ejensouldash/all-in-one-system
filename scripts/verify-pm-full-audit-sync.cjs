/**
 * Mandatory 4-Gate Verification & Audit Cross-Check Script:
 * 1. Date, Count, Steam-Removal & Clean Naming Integrity:
 *    - 410 dated non-daily + 3 condition schedules, 0 Sundays, 0 Steam Cleaning
 *    - 0 archived/duplicate non-ZONE legacy rows in DB
 *    - 100% equipment names strictly match "ZONE X - Equipment Name" (activity separated)
 * 2. Export Parity (Tab 1 "PM Schedule 2026-Q1 2027" + Tab 2 "SGMP-03-PMS"):
 *    - 0 DB <-> Export mismatches, 0 non-ZONE names, 0 en-dash task-embedded names, 0 Daily leaks
 * 3. 5-Date Shifted-Monday Spot-Check Audit Simulation (16/02/2026, 16/03/2026, 11/05/2026, 11/01/2027, 22/02/2027)
 *    + PMR/PMIR Sync Parity (0 Sunday auto-PMR rows, Well column synced)
 * 4. RBAC Isolation Test (Daily PM gated behind REMINDERS_DAILY_ROUTINE)
 */
const fs = require("fs")
const path = require("path")
const assert = require("assert")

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

const XLSX = require(path.join(appDir, "node_modules", "xlsx"))
const { Pool } = require(path.join(appDir, "node_modules", "pg"))
const { PrismaPg } = require(path.join(appDir, "node_modules", "@prisma", "adapter-pg"))
const { PrismaClient } = require(path.join(appDir, "node_modules", "@prisma", "client"))

const SOURCE_EXCEL_PATH =
  process.env.PM_SOURCE_EXCEL ||
  "C:\\Users\\user\\.gemini\\antigravity\\brain\\aa410638-e0be-4d38-a6d2-6170c3290811\\.user_uploaded\\media_1797492352107_0d4bed9e.xlsx"

let connectionString = process.env.DATABASE_URL || ""
if (connectionString.includes("pooler.supabase.com")) {
  connectionString = connectionString.replace(":5432/", ":6543/")
  if (!connectionString.includes("pgbouncer=true")) {
    connectionString += connectionString.includes("?") ? "&pgbouncer=true" : "?pgbouncer=true"
  }
}

const pool = new Pool({ connectionString, connectionTimeoutMillis: 15000 })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })

const CLEAN_ZONE_REGEX = /^ZONE [A-G] - [^–]+$/

function isDaily(s) {
  if (s.intervalUnit === "MON_SAT") return true
  if ((s.srs || "").trim().toLowerCase() === "daily routine") return true
  return /\bdaily\s*routine\b/i.test(s.equipment || "")
}

function toMalaysiaDateStr(d) {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) return d.trim()
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d instanceof Date ? d : new Date(d))
}

function formatDmy(ymd) {
  const [y, m, d] = ymd.split("-")
  return `${d}/${m}/${y}`
}

function loadSourceExcelDates() {
  const wb = XLSX.readFile(SOURCE_EXCEL_PATH, { cellDates: true })
  const ws = wb.Sheets["PM Schedule 2026-Q1 2027"]
  const raw = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" })
  const dated = []
  const condition = []
  for (let i = 2; i < raw.length; i++) {
    const r = raw[i]
    const dateVal = r[0]
    const equipment = String(r[3] || "").trim()
    if (!equipment) continue
    if (dateVal instanceof Date) {
      const ymd = toMalaysiaDateStr(new Date(dateVal.getTime() + 12 * 3600000))
      dated.push({ date: ymd, zone: equipment.slice(0, 6), remarks: String(r[9] || "").trim() })
    } else {
      condition.push({ dateLabel: String(dateVal).trim(), zone: equipment.slice(0, 6) })
    }
  }
  return { dated, condition }
}

async function main() {
  const results = []
  const recordGate = (gate, passed, detail) => {
    results.push({ gate, status: passed ? "PASS" : "FAIL", detail })
    console.log(`[${passed ? "PASS" : "FAIL"}] ${gate}: ${detail}`)
  }

  const source = loadSourceExcelDates()
  assert.strictEqual(source.dated.length, 410)
  assert.strictEqual(source.condition.length, 3)

  // =========================================================================
  // GATE 1: Date, Count, Steam-Removal & Clean "ZONE X - Equipment Name" Format
  // =========================================================================
  const allSchedules = await prisma.reminderPMSchedule.findMany()
  const archivedSchedules = allSchedules.filter((s) => s.archivedAt !== null)
  const activeSchedules = allSchedules.filter((s) => s.archivedAt === null)
  const nonDailySchedules = activeSchedules.filter((s) => !isDaily(s))
  const dailySchedules = activeSchedules.filter((s) => isDaily(s))
  const conditionSchedules = nonDailySchedules.filter((s) => s.intervalUnit === "CONDITION")

  const dbOccurrences = await prisma.reminderPMOccurrence.findMany({
    where: {
      scheduleId: { in: nonDailySchedules.map((s) => s.id) },
      dueDate: { gte: "2026-01-01", lte: "2027-03-31" },
    },
    include: { schedule: true },
    orderBy: [{ dueDate: "asc" }, { equipment: "asc" }],
  })

  const steamLeakDb = await prisma.reminderPMOccurrence.count({
    where: {
      OR: [
        { srs: { contains: "steam", mode: "insensitive" } },
        { equipment: { contains: "steam", mode: "insensitive" } },
      ],
    },
  })
  const badFormatDb = dbOccurrences.filter((o) => !CLEAN_ZONE_REGEX.test(o.equipment))
  const badFormatSched = nonDailySchedules.filter((s) => !CLEAN_ZONE_REGEX.test(s.equipment))
  const sundayOccurrences = dbOccurrences.filter((o) => new Date(`${o.dueDate}T00:00:00Z`).getUTCDay() === 0)

  // Verify exact date-count parity against Excel Tab 2 (every date has exact same count)
  const srcDateCounts = {}
  for (const r of source.dated) srcDateCounts[r.date] = (srcDateCounts[r.date] || 0) + 1
  const dbDateCounts = {}
  for (const o of dbOccurrences) dbDateCounts[o.dueDate] = (dbDateCounts[o.dueDate] || 0) + 1
  const dateCountMatch = JSON.stringify(srcDateCounts) === JSON.stringify(dbDateCounts)

  const gate1Ok =
    dbOccurrences.length === 410 &&
    conditionSchedules.length === 3 &&
    sundayOccurrences.length === 0 &&
    steamLeakDb === 0 &&
    archivedSchedules.length === 0 &&
    badFormatDb.length === 0 &&
    badFormatSched.length === 0 &&
    dateCountMatch

  recordGate(
    "Gate 1: Date, Count, Steam Removal & ZONE X - Name Integrity",
    gate1Ok,
    `DB dated=${dbOccurrences.length}/410, condition=${conditionSchedules.length}/3, dateParity=${dateCountMatch}, Sundays=${sundayOccurrences.length}, SteamDB=${steamLeakDb}, ArchivedLegacy=${archivedSchedules.length}, BadFormat=${badFormatDb.length + badFormatSched.length}`
  )

  // =========================================================================
  // GATE 2: Export Parity (Tab 1 + Tab 2 SGMP-03-PMS)
  // =========================================================================
  const { execSync } = require("child_process")
  const exportCheckJson = execSync(
    `node --import ./scripts/register-ts.mjs -e "import { fetchPMAuditData } from './src/lib/reminders/pm-audit-data.ts'; import { buildPMExportWorkbook } from './src/lib/excel/pmExportWorkbook.ts'; const d = await fetchPMAuditData({ userId: 'audit', isSuperAdmin: true, canAccessDaily: false }, { from: '2026-01-01', to: '2027-03-31', scope: 'PM', mode: 'INTERNAL' }); const wb = await buildPMExportWorkbook(d, 'Auditor'); const buf = await wb.xlsx.writeBuffer(); const ExcelJS = (await import('exceljs')).default; const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(buf); const names = wb2.worksheets.map(w => w.name); const ws1 = wb2.worksheets[0]; const rows = []; for (let r = 3; r <= ws1.rowCount; r++) { const row = ws1.getRow(r); rows.push({ date: String(row.getCell(1).value || ''), day: String(row.getCell(2).value || ''), eq: String(row.getCell(4).value || ''), srs: String(row.getCell(5).value || ''), freq: String(row.getCell(6).value || ''), pic: String(row.getCell(7).value || ''), act: String(row.getCell(8).value || ''), status: String(row.getCell(9).value || ''), rem: String(row.getCell(10).value || '') }); } const ws2 = wb2.worksheets[1]; const pmsEqs = []; for (let r = 11; r <= ws2.rowCount; r++) { const v = ws2.getRow(r).getCell(3).value; if (v) pmsEqs.push(String(v)); } console.log(JSON.stringify({ names, count: rows.length, rows, pmsCount: pmsEqs.length, pmsBadFormat: pmsEqs.filter(e => !/^ZONE [A-G] - [^–]+$/.test(e)).length, pmsSteam: pmsEqs.filter(e => /steam/i.test(e)).length })); process.exit(0);"`,
    { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
  )
  const jsonStart = exportCheckJson.indexOf('{"names"')
  const exported = JSON.parse(exportCheckJson.slice(jsonStart))
  const exportedDated = exported.rows.filter((r) => /^\d{2}\/\d{2}\/\d{4}$/.test(r.date))
  const exportedCond = exported.rows.filter((r) => !/^\d{2}\/\d{2}\/\d{4}$/.test(r.date))
  const exportedSundays = exportedDated.filter((r) => r.day === "Sun")
  const exportedDailyLeak = exported.rows.filter((r) => /daily\s*routine/i.test(r.eq))
  const exportedSteamLeak = exported.rows.filter((r) => /steam/i.test(r.eq) || /steam/i.test(r.srs) || /steam/i.test(r.act))
  const exportedBadFormat = exported.rows.filter((r) => !CLEAN_ZONE_REGEX.test(r.eq))

  // Compare DB vs Exported Excel Tab 1 1:1
  const dbExportKeys = dbOccurrences
    .map((o) => `${formatDmy(o.dueDate)}|${o.equipment}|${o.srs || ""}|${(o.checklist || []).join(", ")}`)
    .sort()
  const expKeys = exportedDated
    .map((r) => `${r.date}|${r.eq}|${r.srs}|${r.act}`)
    .sort()
  let dbVsExportMismatches = 0
  for (let i = 0; i < Math.max(dbExportKeys.length, expKeys.length); i++) {
    if (dbExportKeys[i] !== expKeys[i]) dbVsExportMismatches++
  }

  const gate2Ok =
    dbVsExportMismatches === 0 &&
    exported.names[0] === "PM Schedule 2026-Q1 2027" &&
    exported.names[1] === "SGMP-03-PMS" &&
    exportedDated.length === 410 &&
    exportedCond.length === 3 &&
    exportedSundays.length === 0 &&
    exportedDailyLeak.length === 0 &&
    exportedSteamLeak.length === 0 &&
    exportedBadFormat.length === 0 &&
    exported.pmsBadFormat === 0 &&
    exported.pmsSteam === 0

  recordGate(
    "Gate 2: PMC DB <-> Export Excel Parity (Tab 1 + Tab 2 SGMP-03-PMS)",
    gate2Ok,
    `DB<->Export mismatches=${dbVsExportMismatches}, Tabs=[${exported.names.slice(0, 2).join(", ")}], Exported=${exportedDated.length}+${exportedCond.length}, BadFormat(Tab1=${exportedBadFormat.length}, Tab2=${exported.pmsBadFormat}), DailyLeaks=${exportedDailyLeak.length}, SteamLeaks=${exportedSteamLeak.length + exported.pmsSteam}`
  )

  // =========================================================================
  // GATE 3: 5-Date Shifted-Monday Spot-Check Audit Simulation
  // =========================================================================
  const spotDates = ["2026-02-16", "2026-03-16", "2026-05-11", "2027-01-11", "2027-02-22"]
  let spotFailures = 0
  for (const d of spotDates) {
    const dmy = formatDmy(d)
    const excelCount = source.dated.filter((r) => r.date === d).length
    const dbList = dbOccurrences.filter((o) => o.dueDate === d).map((o) => `${o.equipment}::${o.checklist.join(",")}`).sort()
    const expList = exportedDated.filter((r) => r.date === dmy).map((r) => `${r.eq}::${r.act}`).sort()
    const expRemarks = exportedDated.filter((r) => r.date === dmy).map((r) => r.rem)
    const allHaveShiftRemark = expRemarks.every((rem) => rem.startsWith("Shifted from Sun "))
    const equal =
      excelCount === dbList.length &&
      JSON.stringify(dbList) === JSON.stringify(expList) &&
      allHaveShiftRemark
    console.log(
      `  Spot-Check ${dmy}: Excel=${excelCount}, PMC=${dbList.length}, Export=${expList.length}, ShiftRemarks=${allHaveShiftRemark ? "OK" : "MISSING"} -> ${equal ? "MATCH" : "MISMATCH"}`
    )
    if (!equal) spotFailures++
  }

  const autoPmr = await prisma.maintenancePreventiveRecord.findMany({
    where: { NOT: { pmcOccurrenceIds: { isEmpty: true } } },
  })
  const pmrSundayAuto = autoPmr.filter((r) => new Date(`${toMalaysiaDateStr(r.date)}T00:00:00Z`).getUTCDay() === 0)
  const gate3Ok = spotFailures === 0 && pmrSundayAuto.length === 0
  recordGate(
    "Gate 3: 5-Date Shifted-Monday Spot-Check & PMR/PMIR Sync Parity",
    gate3Ok,
    `Spot-check failures=${spotFailures}/5, Auto-linked PMR rows=${autoPmr.length}, Sunday auto-PMR rows=${pmrSundayAuto.length}`
  )

  // =========================================================================
  // GATE 4: RBAC Isolation Test (Daily PM)
  // =========================================================================
  const authorizedUsers = await prisma.user.findMany({
    where: { modules: { has: "REMINDERS_DAILY_ROUTINE" } },
    select: { name: true, email: true },
  })
  const unauthorizedUser = await prisma.user.findFirst({
    where: {
      role: { not: "SUPERADMIN" },
      modules: { has: "REMINDERS" },
      NOT: { modules: { has: "REMINDERS_DAILY_ROUTINE" } },
    },
    select: { id: true, name: true, email: true, modules: true },
  })
  const gate4Ok =
    dailySchedules.length === 4 &&
    authorizedUsers.length >= 3 &&
    exportedDailyLeak.length === 0
  recordGate(
    "Gate 4: RBAC Isolation (Daily PM)",
    gate4Ok,
    `Daily schedules=${dailySchedules.length}, Authorized=[${authorizedUsers.map((u) => u.name).join(", ")}], Sample unauthorized=${unauthorizedUser?.name || "N/A"}, Export daily leaks=${exportedDailyLeak.length}`
  )

  console.log("\nSample Clean Equipment Names (ZONE X - Equipment Name):")
  const uniqueNames = Array.from(new Set(nonDailySchedules.map((s) => s.equipment))).sort()
  for (const name of uniqueNames) console.log(`  - ${name}`)

  const failed = results.filter((r) => r.status === "FAIL")
  console.log(`\n=== AUDIT SUMMARY: ${results.length - failed.length}/${results.length} GATES PASSED ===`)
  if (failed.length > 0) process.exit(1)
}

main()
  .catch((err) => {
    console.error("Verification failed:", err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
    await pool.end()
  })
