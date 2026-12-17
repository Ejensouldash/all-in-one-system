const fs = require("fs")
const path = require("path")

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

let connectionString = process.env.DATABASE_URL || ""
if (connectionString.includes("pooler.supabase.com")) {
  connectionString = connectionString.replace(":5432/", ":6543/")
  if (!connectionString.includes("pgbouncer=true")) {
    connectionString += connectionString.includes("?") ? "&pgbouncer=true" : "?pgbouncer=true"
  }
}

const pool = new Pool({ connectionString, connectionTimeoutMillis: 10000 })
const adapter = new PrismaPg(pool)
const prisma = new PrismaClient({ adapter })

const ACTIVATION_DATE = "2026-12-17"
const MATERIALIZE_THROUGH = "2027-03-31"
const DAILY_MODULE_ID = "REMINDERS_DAILY_ROUTINE"

function addDays(date, days) {
  return new Date(Date.parse(date + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10)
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
 * - 29 dated recurring schedules (generating exact 410 entries Jan 2026 – Mar 2027 with Sun→Mon +1 shift)
 * - 3 condition / operating-hours-based schedules (rows 413–415)
 */
const EXCEL_SCHEDULES = [
  // =========================================================================
  // 1. EVERY 2 WEEKS — Fortnightly Saturdays starting 03/01/2026 (6 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-e:3in1-cleaning",
    equipment: "ZONE E – 3-in-1 machine – full cleaning and sanitisation",
    srs: "24-24-8",
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    checklist: ["Cleaning Machine"],
  },
  {
    sourceKey: "excel2026:zone-e:3in1-greasing",
    equipment: "ZONE E – 3-in-1 machine – greasing and lubrication",
    srs: "24-24-8",
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    checklist: ["Do Greasing & Lubricating"],
  },
  {
    sourceKey: "excel2026:zone-e:autoscrambler",
    equipment: "ZONE E – Autoscrambler machine – check rotating parts, greasing and lubrication",
    srs: null,
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF",
    checklist: ["Check Rotating Part & Lubricating"],
  },
  {
    sourceKey: "excel2026:zone-f:labelling-greasing",
    equipment: "ZONE F – Labelling machine – greasing and lubrication",
    srs: "D200904-164 / 25051201 / 25051202",
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    checklist: ["Do Greasing & Lubricating"],
  },
  {
    sourceKey: "excel2026:zone-f:robotic-arm",
    equipment: "ZONE F – Robotic arm machine – inspect housing and rotating parts; lubricate moving parts",
    srs: null,
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Machine Housing"],
  },
  {
    sourceKey: "excel2026:zone-g:air-compressor-oil-filter",
    equipment: "ZONE G – Air compressor (3 units) – check engine oil and filter condition",
    srs: null,
    startDate: "2026-01-03",
    intervalUnit: "DAY",
    intervalCount: 14,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Engine Oil & Filter"],
  },

  // =========================================================================
  // 2. MONTHLY — Anchor dates 5th, 10th, 15th, 20th (Sun→Mon +1 day shifted) (12 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-b:transfer-pump-operation",
    equipment: "ZONE B – Transfer pump – check operation and performance",
    srs: null,
    startDate: "2026-01-05",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Pump Operation"],
  },
  {
    sourceKey: "excel2026:zone-e:blower",
    equipment: "ZONE E – Blower – cleaning and inspection",
    srs: null,
    startDate: "2026-01-05",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF",
    checklist: ["Cleaning Blower"],
  },
  {
    sourceKey: "excel2026:zone-a:raw-water-tank",
    equipment: "ZONE A – Raw water tank – cleaning and sanitisation",
    srs: null,
    startDate: "2026-01-10",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Cleaning Raw Tank"],
  },
  {
    sourceKey: "excel2026:zone-b:uv-unit",
    equipment: "ZONE B – UV unit – check lamp condition and indicator",
    srs: null,
    startDate: "2026-01-10",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "HASMI",
    checklist: ["Check Indicator on UV Light"],
  },
  {
    sourceKey: "excel2026:zone-c:filtered-water-tank",
    equipment: "ZONE C – Filtered water tank – cleaning and sanitisation",
    srs: null,
    startDate: "2026-01-10",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Cleaning Filtered Tank"],
  },
  {
    sourceKey: "excel2026:zone-f:labelling-monthly",
    equipment: "ZONE F – Labelling machine – check electrical components and clean machine",
    srs: "D200904-164 / 25051201 / 25051202",
    startDate: "2026-01-10",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Do Greasing, Check Electrical Part and Cleaning Machine"],
  },
  {
    sourceKey: "excel2026:zone-a:well-pump-flow",
    equipment: "ZONE A – Well pump – check flow rate and water condition",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Pump Condition / Flow Rate"],
  },
  {
    sourceKey: "excel2026:zone-c:filtered-water-piping",
    equipment: "ZONE C – Filtered water piping – cleaning and flushing",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Cleaning Filtered Water Piping"],
  },
  {
    sourceKey: "excel2026:zone-e:precision-filter",
    equipment: "ZONE E – Precision filter – replace filter cartridge",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Replace Precision Filter"],
  },
  {
    sourceKey: "excel2026:zone-b:transfer-pump-electrical",
    equipment: "ZONE B – Transfer pump – check electrical terminals and connections",
    srs: null,
    startDate: "2026-01-20",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Pump Operation"],
  },
  {
    sourceKey: "excel2026:zone-c:rinsing-piping",
    equipment: "ZONE C – Rinsing piping – cleaning and flushing",
    srs: null,
    startDate: "2026-01-20",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Cleaning Rinsing Piping"],
  },
  {
    sourceKey: "excel2026:zone-g:sealer-machine",
    equipment: "ZONE G – Sealer machine – check motor and belt system",
    srs: null,
    startDate: "2026-01-20",
    intervalUnit: "MONTH",
    intervalCount: 1,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Motor & Belt System"],
  },

  // =========================================================================
  // 3. EVERY 3 MONTHS — Quarterly (Sun→Mon +1 day shifted) (3 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-a:well-flushing",
    equipment: "ZONE A – Well (Well 3, 4, 7 & 8) – flushing",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 3,
    picRole: "ALIF_SYUKRI",
    checklist: ["Flushing"],
  },
  {
    sourceKey: "excel2026:zone-g:air-compressor-inlet-valve",
    equipment: "ZONE G – Air compressor – check inlet valve",
    srs: null,
    startDate: "2026-02-21",
    intervalUnit: "MONTH",
    intervalCount: 3,
    picRole: "ALIF",
    checklist: ["Check Inlet Valve"],
  },
  {
    sourceKey: "excel2026:zone-g:genset",
    equipment: "ZONE G – Genset – check engine oil and filter",
    srs: null,
    startDate: "2026-03-26",
    intervalUnit: "MONTH",
    intervalCount: 3,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Engine Oil & Filter"],
  },

  // =========================================================================
  // 4. EVERY 6 MONTHS — Half-Yearly (Sun→Mon +1 day shifted) (5 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-b:activated-carbon-6m",
    equipment: "ZONE B – Activated carbon filter – inspect / replace filter media",
    srs: "8613 2551 36362",
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Condition / Backwash / Replace Filter"],
  },
  {
    sourceKey: "excel2026:zone-b:precision-filter-6m",
    equipment: "ZONE B – Precision filter (5 & 10 micron) – replace cartridge",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    checklist: ["Replace Precision Filter"],
  },
  {
    sourceKey: "excel2026:zone-b:sand-filter-6m",
    equipment: "ZONE B – Sand filter – inspect / replace filter media",
    srs: null,
    startDate: "2026-01-15",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Condition / Backwash / Replace Filter"],
  },
  {
    sourceKey: "excel2026:zone-g:air-compressor-oil-separator",
    equipment: "ZONE G – Air compressor – check / replace oil separator",
    srs: null,
    startDate: "2026-02-21",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check / Change Oil Separator"],
  },
  {
    sourceKey: "excel2026:zone-b:hollow-membrane-6m",
    equipment: "ZONE B – Hollow membrane – inspect condition, backwash and check pressure gauge",
    srs: "8613 2551 36362",
    startDate: "2026-06-01",
    intervalUnit: "MONTH",
    intervalCount: 6,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Condition Backwash, Check Pressure Gauge"],
  },

  // =========================================================================
  // 5. YEARLY — Existing 2026 Zone B records (3 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-b:activated-carbon-yearly",
    equipment: "ZONE B – Activated carbon – annual replacement (confirm interval)",
    srs: "8613 2551 36362",
    startDate: "2026-06-16",
    intervalUnit: "MONTH",
    intervalCount: 12,
    picRole: "ALIF",
    checklist: ["Check Condition / Backwash / Replace Filter"],
  },
  {
    sourceKey: "excel2026:zone-b:hollow-membrane-yearly",
    equipment: "ZONE B – Hollow filter membrane – annual replacement (confirm interval)",
    srs: "8613 2551 36362",
    startDate: "2026-06-16",
    intervalUnit: "MONTH",
    intervalCount: 12,
    picRole: "ALIF",
    checklist: ["Annual replacement (confirm interval)"],
  },
  {
    sourceKey: "excel2026:zone-b:quartz-filter-yearly",
    equipment: "ZONE B – Quartz filter – replace filter media (confirm interval)",
    srs: "8613 2551 36362",
    startDate: "2026-06-16",
    intervalUnit: "MONTH",
    intervalCount: 12,
    picRole: "ALIF",
    checklist: ["Change Filter"],
  },

  // =========================================================================
  // 6. CONDITION / OPERATING-HOURS TRIGGERED (Rows 413–415) (3 schedules)
  // =========================================================================
  {
    sourceKey: "excel2026:zone-a:well-pump-corrective",
    equipment: "ZONE A – Well pump – replace if faulty / low flow rate persists",
    srs: null,
    startDate: ACTIVATION_DATE,
    intervalUnit: "CONDITION",
    intervalCount: 0,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Pump Condition / Flow Rate"],
  },
  {
    sourceKey: "excel2026:zone-b:transfer-pump-corrective",
    equipment: "ZONE B – Transfer pump – replace if faulty",
    srs: null,
    startDate: ACTIVATION_DATE,
    intervalUnit: "CONDITION",
    intervalCount: 0,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Pump Operation"],
  },
  {
    sourceKey: "excel2026:zone-g:air-compressor-filter-hours",
    equipment: "ZONE G – Air compressor (3 units) – replace filter",
    srs: null,
    startDate: ACTIVATION_DATE,
    intervalUnit: "CONDITION",
    intervalCount: 350,
    picRole: "ALIF_SYUKRI",
    checklist: ["Check Engine Oil & Filter", "Replace filter (every 300–400 operating hours)"],
  },
]

async function main() {
  console.log("=== Migrating PMC to Excel Tab 2 (PM Schedule 2026-Q1 2027) ===")

  const [alif, syukri, hasmi, iskandar] = await Promise.all([
    prisma.user.findFirst({ where: { email: { equals: "alif@bubbleso2.com", mode: "insensitive" } } }),
    prisma.user.findFirst({ where: { email: { equals: "shukri@bubbleso2.com", mode: "insensitive" } } }),
    prisma.user.findFirst({ where: { email: { equals: "hasmi@bubbleso2.com", mode: "insensitive" } } }),
    prisma.user.findFirst({ where: { email: { contains: "iskandar", mode: "insensitive" } } }),
  ])

  if (!alif || !syukri || !hasmi) {
    throw new Error(
      `Missing expected maintenance user accounts: alif=${!!alif}, shukri=${!!syukri}, hasmi=${!!hasmi}`
    )
  }

  const createdById = iskandar?.id || alif.id
  const picByRole = {
    ALIF_SYUKRI: [alif.id, syukri.id],
    ALIF: [alif.id],
    HASMI: [hasmi.id],
  }

  console.log("Resolved PICs:", {
    alif: `${alif.name} (${alif.id})`,
    syukri: `${syukri.name} (${syukri.id})`,
    hasmi: `${hasmi.name} (${hasmi.id})`,
  })

  // 1. Grant REMINDERS_DAILY_ROUTINE module to Shukri, Alif & Hasmi
  for (const user of [syukri, alif, hasmi]) {
    if (!user.modules.includes(DAILY_MODULE_ID)) {
      await prisma.user.update({
        where: { id: user.id },
        data: { modules: [...user.modules, DAILY_MODULE_ID] },
      })
      console.log(`Granted ${DAILY_MODULE_ID} to ${user.name}`)
    } else {
      console.log(`${user.name} already holds ${DAILY_MODULE_ID}`)
    }
  }

  // 2. Migrate schedules atomically under PM advisory lock
  const excelSourceKeys = new Set(EXCEL_SCHEDULES.map((s) => s.sourceKey))

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73032026)`

      const activeSchedules = await tx.reminderPMSchedule.findMany({
        where: { archivedAt: null },
      })

      const dailyKept = activeSchedules.filter((s) => isDailySchedule(s))
      const oldNonDailyToArchive = activeSchedules.filter(
        (s) => !isDailySchedule(s) && !excelSourceKeys.has(s.sourceKey || "")
      )

      console.log(
        `Active schedules found: ${activeSchedules.length} | Daily routines kept active: ${dailyKept.length} | Old non-daily to archive: ${oldNonDailyToArchive.length}`
      )

      if (oldNonDailyToArchive.length > 0) {
        const archiveIds = oldNonDailyToArchive.map((s) => s.id)
        await tx.reminderPMSchedule.updateMany({
          where: { id: { in: archiveIds } },
          data: { archivedAt: new Date() },
        })
        const deletedPending = await tx.reminderPMOccurrence.deleteMany({
          where: {
            scheduleId: { in: archiveIds },
            completedAt: null,
          },
        })
        console.log(
          `Archived ${archiveIds.length} old non-daily schedules and removed ${deletedPending.count} pending occurrences (all completed history preserved).`
        )
      }

      // Upsert the 32 Excel schedules (activationDate = 2026-12-17)
      const upsertedSchedules = []
      const nextGenerationFrom = addDays(MATERIALIZE_THROUGH, 1)

      for (const item of EXCEL_SCHEDULES) {
        const picIds = picByRole[item.picRole]
        const data = {
          equipment: item.equipment,
          srs: item.srs,
          startDate: item.startDate,
          intervalUnit: item.intervalUnit,
          intervalCount: item.intervalCount,
          activationDate: ACTIVATION_DATE,
          generationFrom: item.intervalUnit === "CONDITION" ? ACTIVATION_DATE : nextGenerationFrom,
          checklist: item.checklist,
          picIds,
          archivedAt: null,
        }

        const existing = await tx.reminderPMSchedule.findUnique({
          where: { sourceKey: item.sourceKey },
        })

        let sched
        if (existing) {
          sched = await tx.reminderPMSchedule.update({
            where: { id: existing.id },
            data,
          })
          // Remove any uncompleted occurrences outside the active rule dates before re-materializing
          await tx.reminderPMOccurrence.deleteMany({
            where: { scheduleId: sched.id, completedAt: null },
          })
        } else {
          sched = await tx.reminderPMSchedule.create({
            data: {
              ...data,
              sourceKey: item.sourceKey,
              createdById,
            },
          })
        }
        upsertedSchedules.push(sched)
      }

      console.log(`Upserted ${upsertedSchedules.length} Excel Tab 2 schedules (29 dated + 3 condition-based).`)

      // Materialize occurrences from ACTIVATION_DATE (2026-12-17) through MATERIALIZE_THROUGH (2027-03-31)
      let totalMaterialized = 0
      const batch = []
      for (const sched of upsertedSchedules) {
        if (sched.intervalUnit === "CONDITION") continue
        const dates = datesBetween(sched, ACTIVATION_DATE, MATERIALIZE_THROUGH)
        for (const dueDate of dates) {
          batch.push({
            scheduleId: sched.id,
            dueDate,
            equipment: sched.equipment,
            srs: sched.srs,
            checklist: sched.checklist,
            picIds: sched.picIds,
          })
          totalMaterialized++
        }
      }

      if (batch.length > 0) {
        await tx.reminderPMOccurrence.createMany({
          data: batch,
          skipDuplicates: true,
        })
      }

      console.log(
        `Materialized ${totalMaterialized} occurrences from ${ACTIVATION_DATE} through ${MATERIALIZE_THROUGH}.`
      )
    },
    { timeout: 60000 }
  )

  console.log("=== Excel Tab 2 PM Migration Completed Successfully ===")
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

module.exports = { EXCEL_SCHEDULES, occurrenceDate, datesBetween, ACTIVATION_DATE, MATERIALIZE_THROUGH }
