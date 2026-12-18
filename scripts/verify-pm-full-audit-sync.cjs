/**
 * Mandatory 4-Gate Split-Era Verification & Audit Cross-Check Script:
 * 1. Split-Era Date, Count, Steam-Removal & Format Integrity:
 *    - Jan–Jul 2026 (<= 2026-07-31): 96 legacy2026:* rows (12,14,18,11,14,15,12), 0 ZONE prefixes, 0 excel2026:* rows
 *    - Aug 2026–Mar 2027 (>= 2026-08-01): 218 scheduled + 3 restored 2026-10-03 = 221 excel2026:* rows + 3 condition
 *      schedules, 0 Sundays, 100% strict "ZONE X - Equipment Name" format, 0 Steam Cleaning
 * 2. PMC DB <-> Export Excel Parity (Tab 1 "PM Schedule 2026-Q1 2027" + Tab 2 "SGMP-03-PMS"):
 *    - 317 dated rows (96 legacy + 221 new) + 3 condition rows, 0 DB<->Export mismatches,
 *      0 ZONE prefixes in Jan–Jul, 100% ZONE X - in Aug–Mar, 0 Daily leaks, 0 Steam leaks
 * 3. Spot-Checks & PMR/PMIR Preservation:
 *    - Legacy Jul 2026 dates: 02/07 (1), 04/07 (5), 18/07 (5), 23/07 (1); 0 synthetic 2026-07-15 PMR/PMIR rows
 *    - New-era shifted Mondays: 21/09/2026, 16/11/2026, 21/12/2026, 11/01/2027, 22/02/2027 (5/5 MATCH)
 *    - Restored 2026-10-03 Zone B completed records = 3; 0 Sunday auto-PMR rows
 * 4. RBAC Isolation Test (Daily PM gated behind REMINDERS_DAILY_ROUTINE)
 */
const fs = require("fs")
const path = require("path")
const { execSync } = require("child_process")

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
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })

const CLEAN_ZONE_REGEX = /^ZONE [A-G] - [^–]+$/
const CUTOFF = "2026-08-01"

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

async function main() {
  const results = []
  const recordGate = (gate, passed, detail) => {
    results.push({ gate, status: passed ? "PASS" : "FAIL", detail })
    console.log(`[${passed ? "PASS" : "FAIL"}] ${gate}: ${detail}`)
  }

  // =========================================================================
  // GATE 1: Split-Era Integrity
  // =========================================================================
  const allSchedules = await prisma.reminderPMSchedule.findMany()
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

  const legacyOccs = dbOccurrences.filter((o) => o.dueDate < CUTOFF)
  const newOccs = dbOccurrences.filter((o) => o.dueDate >= CUTOFF)

  const legacyMonthly = {}
  for (const o of legacyOccs) legacyMonthly[o.dueDate.slice(0, 7)] = (legacyMonthly[o.dueDate.slice(0, 7)] || 0) + 1
  const expectedLegacyMonthly = { "2026-01": 12, "2026-02": 14, "2026-03": 18, "2026-04": 11, "2026-05": 14, "2026-06": 15, "2026-07": 12 }
  const legacyMonthlyOk = JSON.stringify(legacyMonthly) === JSON.stringify(expectedLegacyMonthly)

  const legacyWithZone = legacyOccs.filter((o) => /^ZONE\s/i.test(o.equipment))
  const legacyWrongKey = legacyOccs.filter((o) => !(o.schedule.sourceKey || "").startsWith("legacy2026:"))
  const newBadFormat = newOccs.filter((o) => !CLEAN_ZONE_REGEX.test(o.equipment))
  const newWrongKey = newOccs.filter((o) => !(o.schedule.sourceKey || "").startsWith("excel2026:"))
  const newSundays = newOccs.filter((o) => new Date(`${o.dueDate}T00:00:00Z`).getUTCDay() === 0)

  const steamLeakDb = await prisma.reminderPMOccurrence.count({
    where: {
      OR: [
        { srs: { contains: "steam", mode: "insensitive" } },
        { equipment: { contains: "steam", mode: "insensitive" } },
      ],
    },
  })

  const gate1Ok =
    legacyOccs.length === 96 &&
    legacyMonthlyOk &&
    legacyWithZone.length === 0 &&
    legacyWrongKey.length === 0 &&
    newOccs.length === 221 &&
    conditionSchedules.length === 3 &&
    newBadFormat.length === 0 &&
    newWrongKey.length === 0 &&
    newSundays.length === 0 &&
    steamLeakDb === 0

  recordGate(
    "Gate 1: Split-Era Date, Count & Format Integrity",
    gate1Ok,
    `Legacy(Jan-Jul)=${legacyOccs.length}/96 (zoneLeaks=${legacyWithZone.length}, wrongKey=${legacyWrongKey.length}, monthlyOk=${legacyMonthlyOk}), New(Aug-Mar)=${newOccs.length}/221 + ${conditionSchedules.length}/3 cond (badFmt=${newBadFormat.length}, wrongKey=${newWrongKey.length}, Sundays=${newSundays.length}), SteamDB=${steamLeakDb}`
  )

  // =========================================================================
  // GATE 2: Export Parity (Tab 1 + Tab 2 SGMP-03-PMS)
  // =========================================================================
  const exportCheckJson = execSync(
    `node --import ./scripts/register-ts.mjs -e "import { fetchPMAuditData } from './src/lib/reminders/pm-audit-data.ts'; import { buildPMExportWorkbook } from './src/lib/excel/pmExportWorkbook.ts'; const d = await fetchPMAuditData({ userId: 'audit', isSuperAdmin: true, canAccessDaily: false }, { from: '2026-01-01', to: '2027-03-31', scope: 'PM', mode: 'INTERNAL' }); const wb = await buildPMExportWorkbook(d, 'Auditor'); const buf = await wb.xlsx.writeBuffer(); const ExcelJS = (await import('exceljs')).default; const wb2 = new ExcelJS.Workbook(); await wb2.xlsx.load(buf); const names = wb2.worksheets.map(w => w.name); const ws1 = wb2.worksheets[0]; const rows = []; for (let r = 3; r <= ws1.rowCount; r++) { const row = ws1.getRow(r); rows.push({ date: String(row.getCell(1).value || ''), day: String(row.getCell(2).value || ''), eq: String(row.getCell(4).value || ''), srs: String(row.getCell(5).value || ''), freq: String(row.getCell(6).value || ''), pic: String(row.getCell(7).value || ''), act: String(row.getCell(8).value || ''), status: String(row.getCell(9).value || ''), rem: String(row.getCell(10).value || '') }); } const ws2 = wb2.worksheets[1]; const pmsRows = []; for (let r = 11; r <= ws2.rowCount; r++) { const eq = ws2.getRow(r).getCell(3).value; if (eq) pmsRows.push(String(eq)); } console.log(JSON.stringify({ names, rows, pmsCount: pmsRows.length, pmsSteam: pmsRows.filter(e => /steam/i.test(e)).length })); process.exit(0);"`,
    { encoding: "utf8", maxBuffer: 10 * 1024 * 1024 }
  )
  const jsonStart = exportCheckJson.indexOf('{"names"')
  const exported = JSON.parse(exportCheckJson.slice(jsonStart))
  const exportedDated = exported.rows.filter((r) => /^\d{2}\/\d{2}\/\d{4}$/.test(r.date))
  const exportedCond = exported.rows.filter((r) => !/^\d{2}\/\d{2}\/\d{4}$/.test(r.date))
  const exportedDailyLeak = exported.rows.filter((r) => /daily\s*routine/i.test(r.eq))
  const exportedSteamLeak = exported.rows.filter((r) => /steam/i.test(r.eq) || /steam/i.test(r.srs))

  const dmyToYmd = (dmy) => {
    const [d, m, y] = dmy.split("/")
    return `${y}-${m}-${d}`
  }
  const expLegacy = exportedDated.filter((r) => dmyToYmd(r.date) < CUTOFF)
  const expNew = exportedDated.filter((r) => dmyToYmd(r.date) >= CUTOFF)
  const expLegacyZoneLeak = expLegacy.filter((r) => /^ZONE\s/i.test(r.eq))
  const expNewBadFmt = expNew.filter((r) => !CLEAN_ZONE_REGEX.test(r.eq))

  const dbExportKeys = dbOccurrences.map((o) => `${formatDmy(o.dueDate)}|${o.equipment}|${o.srs || ""}|${(o.checklist || []).join(", ")}`).sort()
  const expKeys = exportedDated.map((r) => `${r.date}|${r.eq}|${r.srs}|${r.act}`).sort()
  let mismatches = 0
  for (let i = 0; i < Math.max(dbExportKeys.length, expKeys.length); i++) {
    if (dbExportKeys[i] !== expKeys[i]) mismatches++
  }

  const gate2Ok =
    mismatches === 0 &&
    exported.names[0] === "PM Schedule 2026-Q1 2027" &&
    exported.names[1] === "SGMP-03-PMS" &&
    exportedDated.length === 317 &&
    exportedCond.length === 3 &&
    expLegacy.length === 96 &&
    expNew.length === 221 &&
    expLegacyZoneLeak.length === 0 &&
    expNewBadFmt.length === 0 &&
    exportedDailyLeak.length === 0 &&
    exportedSteamLeak.length === 0 &&
    exported.pmsSteam === 0

  recordGate(
    "Gate 2: PMC DB <-> Export Excel Parity (Tab 1 + Tab 2 SGMP-03-PMS)",
    gate2Ok,
    `DB<->Export mismatches=${mismatches}, Tabs=[${exported.names.slice(0, 2).join(", ")}], Exported=${exportedDated.length}(${expLegacy.length} legacy + ${expNew.length} new)+${exportedCond.length} cond, PMS rows=${exported.pmsCount}, DailyLeaks=${exportedDailyLeak.length}`
  )

  // =========================================================================
  // GATE 3: Spot-Checks & PMR/PMIR Preservation
  // =========================================================================
  const julExpected = { "2026-07-02": 1, "2026-07-04": 5, "2026-07-18": 5, "2026-07-23": 1 }
  let spotFailures = 0
  for (const [d, expCnt] of Object.entries(julExpected)) {
    const dbCnt = legacyOccs.filter((o) => o.dueDate === d).length
    const expCntOut = expLegacy.filter((r) => dmyToYmd(r.date) === d).length
    const ok = dbCnt === expCnt && expCntOut === expCnt
    console.log(`  Legacy Jul Spot-Check ${formatDmy(d)}: expected=${expCnt}, PMC=${dbCnt}, Export=${expCntOut} -> ${ok ? "MATCH" : "MISMATCH"}`)
    if (!ok) spotFailures++
  }

  const shiftedMondays = [
    ["2026-09-21", 3],
    ["2026-11-16", 3],
    ["2026-12-21", 3],
    ["2027-01-11", 4],
    ["2027-02-22", 2],
  ]
  for (const [d, expCnt] of shiftedMondays) {
    const dmy = formatDmy(d)
    const dbCnt = newOccs.filter((o) => o.dueDate === d).length
    const expRows = expNew.filter((r) => r.date === dmy)
    const shiftOk = expRows.every((r) => r.rem.startsWith("Shifted from Sun "))
    const ok = dbCnt === expCnt && expRows.length === expCnt && shiftOk
    console.log(`  New-Era Shifted Mon ${dmy}: expected=${expCnt}, PMC=${dbCnt}, Export=${expRows.length}, ShiftRemarks=${shiftOk ? "OK" : "MISSING"} -> ${ok ? "MATCH" : "MISMATCH"}`)
    if (!ok) spotFailures++
  }

  const jul15SynthPmr = await prisma.maintenancePreventiveRecord.count({
    where: { date: new Date("2026-07-15T00:00:00.000Z"), verifiedBy: null, NOT: { pmcOccurrenceIds: { isEmpty: true } } },
  })
  const jul15SynthPmir = await prisma.maintenancePreventiveInspection.count({
    where: { date: new Date("2026-07-15T00:00:00.000Z"), time: "PM Calendar", verifiedBy: null },
  })
  const oct3Restored = await prisma.reminderPMOccurrence.count({
    where: { dueDate: "2026-10-03", completedAt: { not: null }, schedule: { sourceKey: { startsWith: "excel2026:zone-b:" } } },
  })
  const autoPmr = await prisma.maintenancePreventiveRecord.findMany({
    where: { NOT: { pmcOccurrenceIds: { isEmpty: true } }, verifiedBy: null },
  })
  const pmrSundayAuto = autoPmr.filter((r) => toMalaysiaDateStr(r.date) >= CUTOFF && new Date(`${toMalaysiaDateStr(r.date)}T00:00:00Z`).getUTCDay() === 0)
  const julManualPmr = await prisma.maintenancePreventiveRecord.count({
    where: { date: { gte: new Date("2026-07-01T00:00:00.000Z"), lte: new Date("2026-07-31T23:59:59.999Z") }, verifiedBy: { not: null } },
  })
  const julVerifiedPmir = await prisma.maintenancePreventiveInspection.count({
    where: { date: { gte: new Date("2026-07-01T00:00:00.000Z"), lte: new Date("2026-07-31T23:59:59.999Z") }, verifiedBy: { not: null } },
  })
  const julCompletedPmc = legacyOccs.filter((o) => o.dueDate.startsWith("2026-07") && o.completedAt).length
  const augCompletedPmc = newOccs.filter((o) => o.dueDate.startsWith("2026-08") && o.completedAt).length
  const aug800mlPmr = await prisma.maintenancePreventiveRecord.findMany({
    where: { line: "800ML", date: { gte: new Date("2026-08-01T00:00:00.000Z"), lte: new Date("2026-08-31T23:59:59.999Z") } },
    select: { date: true, pmcOccurrenceIds: true },
  })
  const aug800mlDates = aug800mlPmr.map((r) => toMalaysiaDateStr(r.date)).sort()
  const aug800mlOk =
    JSON.stringify(aug800mlDates) === JSON.stringify(["2026-08-01", "2026-08-15", "2026-08-20", "2026-08-29"]) &&
    aug800mlPmr.every((r) => Array.isArray(r.pmcOccurrenceIds) && r.pmcOccurrenceIds.length > 0)
  const augDec425mlCount = await prisma.maintenancePreventiveRecord.count({
    where: { line: "425ML", date: { gte: new Date("2026-08-01T00:00:00.000Z"), lte: new Date("2026-12-31T23:59:59.999Z") } },
  })
  const totalCompletedExcel = newOccs.filter((o) => o.completedAt).length

  const gate3Ok =
    spotFailures === 0 &&
    jul15SynthPmr === 0 &&
    jul15SynthPmir === 0 &&
    oct3Restored === 3 &&
    pmrSundayAuto.length === 0 &&
    julManualPmr === 6 &&
    julVerifiedPmir === 24 &&
    aug800mlOk &&
    augCompletedPmc >= 17 &&
    augDec425mlCount === 8 &&
    totalCompletedExcel >= 86

  recordGate(
    "Gate 3: Spot-Checks, Oct-3 Restore & PMR/PMIR Preservation",
    gate3Ok,
    `spotFail=${spotFailures}, synthJul15(PMR=${jul15SynthPmr}, PMIR=${jul15SynthPmir}), oct3Restored=${oct3Restored}/3, aug+SunAutoPMR=${pmrSundayAuto.length}, julVerifiedPMR=${julManualPmr}/6, julVerifiedPMIR=${julVerifiedPmir}/24, julSyncedPMC=${julCompletedPmc}/12, aug800ml=[${aug800mlDates.join(",")}], augDonePMC=${augCompletedPmc}, 425mlPreserved=${augDec425mlCount}/8, aug+DonePMC=${totalCompletedExcel}`
  )

  // =========================================================================
  // GATE 4: RBAC Isolation
  // =========================================================================
  const authorizedUsers = await prisma.user.findMany({
    where: { modules: { has: "REMINDERS_DAILY_ROUTINE" } },
    select: { name: true },
  })
  const gate4Ok = dailySchedules.length === 4 && authorizedUsers.length >= 3 && exportedDailyLeak.length === 0
  recordGate(
    "Gate 4: RBAC Isolation (Daily PM)",
    gate4Ok,
    `Daily schedules=${dailySchedules.length}, Authorized=[${authorizedUsers.map((u) => u.name).join(", ")}], Export daily leaks=${exportedDailyLeak.length}`
  )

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
