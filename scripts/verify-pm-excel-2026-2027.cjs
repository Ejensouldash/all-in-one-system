const fs = require("fs")
const path = require("path")
const assert = require("assert")

const appDir = fs.existsSync(path.join(process.cwd(), "node_modules"))
  ? process.cwd()
  : "C:\\Users\\user\\Documents\\All in One System"

require(path.join(appDir, "node_modules", "dotenv")).config({
  path: path.join(appDir, ".env"),
  override: true,
})
const { Pool } = require(path.join(appDir, "node_modules", "pg"))
const { PrismaPg } = require(path.join(appDir, "node_modules", "@prisma", "adapter-pg"))
const { PrismaClient } = require(path.join(appDir, "node_modules", "@prisma", "client"))

const {
  EXCEL_SCHEDULES,
  datesBetween,
  ACTIVATION_DATE,
  MATERIALIZE_THROUGH,
} = require("./seed-pm-excel-2026-2027.cjs")

let connectionString = process.env.DATABASE_URL || ""
if (connectionString.includes("pooler.supabase.com")) {
  connectionString = connectionString.replace(":5432/", ":6543/")
  if (!connectionString.includes("pgbouncer=true")) {
    connectionString += connectionString.includes("?") ? "&pgbouncer=true" : "?pgbouncer=true"
  }
}

const pool = new Pool({ connectionString, connectionTimeoutMillis: 10000 })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })

// Expected monthly totals from Excel Sheet 1 ("Dashboard & Summary")
const EXPECTED_MONTHLY = {
  "2026-01": 34,
  "2026-02": 26,
  "2026-03": 25,
  "2026-04": 25,
  "2026-05": 25,
  "2026-06": 29,
  "2026-07": 28,
  "2026-08": 32,
  "2026-09": 25,
  "2026-10": 25,
  "2026-11": 25,
  "2026-12": 26,
  "2027-01": 34,
  "2027-02": 26,
  "2027-03": 25,
}

// Expected zone counts (dated + condition) from Excel Sheet 1
const EXPECTED_ZONES = {
  "ZONE A": 36,
  "ZONE B": 60,
  "ZONE C": 45,
  "ZONE E": 129,
  "ZONE F": 81,
  "ZONE G": 62,
}

// Expected 10 shifted Monday dates from Excel Sheet 3 ("Sunday Shift Log")
const EXPECTED_SHIFTED_MONDAYS = {
  "2026-02-16": 3,
  "2026-03-16": 3,
  "2026-04-06": 2,
  "2026-05-11": 4,
  "2026-07-06": 2,
  "2026-09-21": 3,
  "2026-11-16": 3,
  "2026-12-21": 3,
  "2027-01-11": 4,
  "2027-02-22": 2,
}

function verifyExcelRulesMath() {
  console.log("--- 1. Verifying 15-Month Excel Rule Math (Jan 2026 – Mar 2027) ---")
  const datedEntries = []
  const zoneCounts = {}

  for (const s of EXCEL_SCHEDULES) {
    const zone = s.equipment.slice(0, 6)
    if (s.intervalUnit === "CONDITION") {
      zoneCounts[zone] = (zoneCounts[zone] || 0) + 1
      continue
    }
    const dates = datesBetween(s, "2026-01-01", "2027-03-31")
    for (const d of dates) {
      const dow = new Date(d + "T00:00:00Z").getUTCDay()
      assert.notStrictEqual(dow, 0, `Sunday date leaked: ${d} for ${s.equipment}`)
      datedEntries.push({ date: d, schedule: s })
      zoneCounts[zone] = (zoneCounts[zone] || 0) + 1
    }
  }

  assert.strictEqual(datedEntries.length, 410, `Expected 410 dated tasks, got ${datedEntries.length}`)

  // Monthly breakdown
  const monthly = {}
  for (const e of datedEntries) {
    const ym = e.date.slice(0, 7)
    monthly[ym] = (monthly[ym] || 0) + 1
  }
  for (const [ym, expected] of Object.entries(EXPECTED_MONTHLY)) {
    assert.strictEqual(monthly[ym], expected, `Month ${ym}: expected ${expected}, got ${monthly[ym]}`)
  }

  // Zone breakdown
  for (const [zone, expected] of Object.entries(EXPECTED_ZONES)) {
    assert.strictEqual(zoneCounts[zone], expected, `Zone ${zone}: expected ${expected}, got ${zoneCounts[zone]}`)
  }

  // Sunday→Monday shift breakdown
  for (const [monDate, expectedCount] of Object.entries(EXPECTED_SHIFTED_MONDAYS)) {
    const actual = datedEntries.filter((e) => e.date === monDate).length
    assert.strictEqual(actual, expectedCount, `Shifted Mon ${monDate}: expected ${expectedCount}, got ${actual}`)
  }

  // PIC workload breakdown (Alif/Syukri: 339 dated + 3 cond; Alif: 56; Hasmi: 15)
  const picCounts = {}
  for (const e of datedEntries) {
    picCounts[e.schedule.picRole] = (picCounts[e.schedule.picRole] || 0) + 1
  }
  assert.strictEqual(picCounts.ALIF_SYUKRI, 339, `Alif/Syukri dated expected 339, got ${picCounts.ALIF_SYUKRI}`)
  assert.strictEqual(picCounts.ALIF, 56, `Alif dated expected 56, got ${picCounts.ALIF}`)
  assert.strictEqual(picCounts.HASMI, 15, `Hasmi dated expected 15, got ${picCounts.HASMI}`)

  console.log("[PASS] 410 dated entries + 3 condition entries match Excel Sheet 1, 2 & 3 100%!")
}

async function verifyDatabaseState() {
  console.log("--- 2. Verifying Live Database State ---")
  const activeSchedules = await prisma.reminderPMSchedule.findMany({
    where: { archivedAt: null },
    include: { occurrences: true },
  })

  const excelScheds = activeSchedules.filter((s) => (s.sourceKey || "").startsWith("excel2026:"))
  const dailyScheds = activeSchedules.filter((s) => s.intervalUnit === "MON_SAT")
  const otherScheds = activeSchedules.filter(
    (s) => !(s.sourceKey || "").startsWith("excel2026:") && s.intervalUnit !== "MON_SAT"
  )

  assert.strictEqual(excelScheds.length, 32, `Expected 32 active excel2026 schedules, got ${excelScheds.length}`)
  assert.strictEqual(dailyScheds.length, 4, `Expected 4 active daily routine schedules, got ${dailyScheds.length}`)
  assert.strictEqual(otherScheds.length, 0, `Unexpected leftover active schedules: ${otherScheds.map((s) => s.equipment).join(", ")}`)

  let totalOccs = 0
  let sundayViolations = 0
  let overdueNew = 0
  for (const s of excelScheds) {
    for (const o of s.occurrences) {
      totalOccs++
      const dow = new Date(o.dueDate + "T00:00:00Z").getUTCDay()
      if (dow === 0) sundayViolations++
      if (o.dueDate < ACTIVATION_DATE && !o.completedAt) overdueNew++
    }
  }

  // Expected occurrences from 2026-12-17 through 2027-03-31:
  // Dec 19 (6) + Dec 21 (3) + Dec 26 (1) = 10 in Dec 2026
  // Jan 2027 (34) + Feb 2027 (26) + Mar 2027 (25) = 85 in Q1 2027
  // Total = 95
  assert.strictEqual(totalOccs, 95, `Expected 95 materialized Excel occurrences (${ACTIVATION_DATE}..${MATERIALIZE_THROUGH}), got ${totalOccs}`)
  assert.strictEqual(sundayViolations, 0, `Found ${sundayViolations} Sunday occurrences!`)
  assert.strictEqual(overdueNew, 0, `Found ${overdueNew} false overdue occurrences before ${ACTIVATION_DATE}!`)

  // Verify completed history preservation (all 343 historical completed records still intact)
  const completedTotal = await prisma.reminderPMOccurrence.count({
    where: { completedAt: { not: null } },
  })
  assert(completedTotal >= 343, `Expected >= 343 preserved completed records, got ${completedTotal}`)

  // Verify daily module access granted to Shukri, Alif & Hasmi
  const dailyHolders = await prisma.user.findMany({
    where: { modules: { has: "REMINDERS_DAILY_ROUTINE" } },
    select: { name: true, email: true },
  })
  const holderEmails = new Set(dailyHolders.map((u) => u.email.toLowerCase()))
  for (const email of ["shukri@bubbleso2.com", "alif@bubbleso2.com", "hasmi@bubbleso2.com"]) {
    assert(holderEmails.has(email), `Expected ${email} to hold REMINDERS_DAILY_ROUTINE`)
  }

  console.log(
    `[PASS] DB verified: ${excelScheds.length} Excel schedules (${totalOccs} upcoming occurrences through ${MATERIALIZE_THROUGH}, 0 Sundays, 0 false overdue), ${dailyScheds.length} Daily routines preserved, ${completedTotal} historical completed records intact, ${dailyHolders.length} users granted REMINDERS_DAILY_ROUTINE.`
  )
}

async function main() {
  verifyExcelRulesMath()
  await verifyDatabaseState()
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
