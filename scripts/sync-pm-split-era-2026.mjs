/**
 * Idempotent Split-Era Preventive Maintenance Sync:
 * - Jan–Jul 2026 (<= 2026-07-31): 96 exact legacy rows from PREV. MAINTENANCE SCHEDULE 26 (no ZONE prefix)
 * - Aug 2026–Mar 2027 (>= 2026-08-01): 218 new-format rows (ZONE X - Equipment Name, 0 Sundays)
 *   + 3 restored Zone B 6-monthly completed records moved back to true date 2026-10-03
 *   + 3 condition/operating-hour schedules
 * - Deletes synthetic 2026-07-15 auto-PMR/PMIR rows created during earlier backward remap
 * - Non-destructively links & syncs matched July 2026 PMC occurrences (02/07, 04/07, 18/07, 23/07)
 *   with existing real PMR & PMIR rows (without modifying any manual dates, ticks, or verifications).
 *
 * Usage:
 *   node --import ./scripts/register-ts.mjs scripts/sync-pm-split-era-2026.mjs --dry-run
 *   node --import ./scripts/register-ts.mjs scripts/sync-pm-split-era-2026.mjs
 */
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { LEGACY_2026_ROWS } from "../src/lib/reminders/pm-legacy-2026-catalog.ts"
import { pmrFieldsForEquipment, pmirFieldsForEquipment, PMR_MACHINE_FIELDS, PMIR_MACHINE_FIELDS } from "../src/lib/reminders/pm-pmr-map.ts"

const require = createRequire(import.meta.url)
const appDir = fs.existsSync(path.join(process.cwd(), "node_modules"))
  ? process.cwd()
  : "C:\\Users\\user\\Documents\\All in One System"
const envPath = fs.existsSync(path.join(process.cwd(), ".env"))
  ? path.join(process.cwd(), ".env")
  : "C:\\Users\\user\\Documents\\All in One System\\.env"

require(path.join(appDir, "node_modules", "dotenv")).config({ path: envPath, override: true })
const { Pool } = require(path.join(appDir, "node_modules", "pg"))
const { PrismaPg } = require(path.join(appDir, "node_modules", "@prisma", "adapter-pg"))
const { PrismaClient } = require(path.join(appDir, "node_modules", "@prisma", "client"))

let cs = process.env.DATABASE_URL || ""
if (cs.includes("pooler.supabase.com")) {
  cs = cs.replace(":5432/", ":6543/")
  if (!cs.includes("pgbouncer=true")) cs += cs.includes("?") ? "&pgbouncer=true" : "?pgbouncer=true"
}
const pool = new Pool({ connectionString: cs, connectionTimeoutMillis: 15000 })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })

const CUTOFF_DATE = "2026-08-01"
const ZONE_B_6M_KEYS = [
  "excel2026:zone-b:activated-carbon-6m",
  "excel2026:zone-b:precision-filter-6m",
  "excel2026:zone-b:sand-filter-6m",
]

function toMalaysiaDateStr(d) {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) return d.trim()
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d instanceof Date ? d : new Date(d))
}

function resolvePicIds(responsible, userLookup) {
  const ids = new Set()
  const lower = (responsible || "").toLowerCase()
  if (lower.includes("alif") && userLookup.alif) ids.add(userLookup.alif)
  if ((lower.includes("syukri") || lower.includes("shukri")) && userLookup.syukri) ids.add(userLookup.syukri)
  if (lower.includes("hasmi") && userLookup.hasmi) ids.add(userLookup.hasmi)
  if (lower.includes("syafiq") && userLookup.syafiq) ids.add(userLookup.syafiq)
  return Array.from(ids)
}

function resolveUserByName(name, users) {
  const norm = (name || "").trim().toLowerCase()
  if (!norm) return null
  const exact = users.find((u) => (u.name || "").trim().toLowerCase() === norm)
  if (exact) return exact.id
  if (norm.includes("alif")) return users.find((u) => (u.email || "").toLowerCase() === "alif@bubbleso2.com")?.id || null
  if (norm.includes("shukri") || norm.includes("syukri")) return users.find((u) => (u.email || "").toLowerCase() === "shukri@bubbleso2.com")?.id || null
  if (norm.includes("hasmi")) return users.find((u) => (u.email || "").toLowerCase() === "hasmi@bubbleso2.com")?.id || null
  if (norm.includes("syafiq")) return users.find((u) => (u.email || "").toLowerCase() === "capik@bubbleso2.com")?.id || null
  if (norm.includes("firdaus")) return users.find((u) => (u.email || "").toLowerCase() === "firdaus@bubbleso2.com")?.id || null
  if (norm.includes("iskandar")) return users.find((u) => (u.email || "").toLowerCase() === "iskandar23113@gmail.com")?.id || null
  return null
}

async function main() {
  const isDryRun = process.argv.includes("--dry-run")
  console.log(`=== PMC Split-Era Sync (${isDryRun ? "DRY-RUN PREVIEW — ZERO DB WRITES" : "LIVE APPLY"}) ===`)

  // Verify uniqueness of (sourceKey, date) across all 96 legacy rows
  const seen = new Set()
  for (const r of LEGACY_2026_ROWS) {
    const k = `${r.sourceKey}|${r.date}`
    if (seen.has(k)) throw new Error(`Duplicate legacy (sourceKey, date): ${k}`)
    seen.add(k)
  }

  const allUsers = await prisma.user.findMany({ select: { id: true, name: true, email: true } })
  const userLookup = {
    alif: allUsers.find((u) => u.email?.toLowerCase() === "alif@bubbleso2.com")?.id,
    syukri: allUsers.find((u) => u.email?.toLowerCase() === "shukri@bubbleso2.com")?.id,
    hasmi: allUsers.find((u) => u.email?.toLowerCase() === "hasmi@bubbleso2.com")?.id,
    syafiq: allUsers.find((u) => u.email?.toLowerCase() === "capik@bubbleso2.com")?.id,
    iskandar: allUsers.find((u) => u.email?.toLowerCase() === "iskandar23113@gmail.com")?.id,
  }
  const createdById = userLookup.iskandar || userLookup.alif
  if (!createdById) throw new Error("Could not resolve creator user account.")

  // 1. Inspect the 3 Zone B 6-monthly records currently at 2026-07-15
  const july15Completed = await prisma.reminderPMOccurrence.findMany({
    where: {
      dueDate: "2026-07-15",
      completedAt: { not: null },
      schedule: { sourceKey: { in: ZONE_B_6M_KEYS } },
    },
    include: { schedule: { select: { id: true, sourceKey: true, equipment: true } } },
    orderBy: { equipment: "asc" },
  })
  const oct3Existing = await prisma.reminderPMOccurrence.findMany({
    where: {
      dueDate: "2026-10-03",
      schedule: { sourceKey: { in: ZONE_B_6M_KEYS } },
    },
    include: { schedule: { select: { sourceKey: true } } },
  })
  const oct3ExistingKeys = new Set(oct3Existing.map((o) => o.schedule.sourceKey))

  const excelJanJulCount = await prisma.reminderPMOccurrence.count({
    where: {
      dueDate: { lte: "2026-07-31" },
      schedule: { sourceKey: { startsWith: "excel2026:" } },
    },
  })

  const synthPmrJul15 = await prisma.maintenancePreventiveRecord.findMany({
    where: {
      date: new Date("2026-07-15T00:00:00.000Z"),
      verifiedBy: null,
      verifiedSignature: null,
      NOT: { pmcOccurrenceIds: { isEmpty: true } },
    },
    select: { id: true, line: true, checkedBy: true, pmcOccurrenceIds: true },
  })
  const synthPmirJul15 = await prisma.maintenancePreventiveInspection.findMany({
    where: {
      date: new Date("2026-07-15T00:00:00.000Z"),
      time: "PM Calendar",
      verifiedBy: null,
      verifiedSignature: null,
    },
    select: { id: true, checkedBy: true, pmcOccurrenceIds: true },
  })

  console.log(`\n[1] ERA REPLACEMENT SUMMARY:`)
  console.log(`  - excel2026:* rows in Jan–Jul 2026 to remove : ${excelJanJulCount}`)
  console.log(`  - legacy2026:* rows in Jan–Jul 2026 to seed  : ${LEGACY_2026_ROWS.length} (no ZONE prefix)`)
  console.log(`  - excel2026:* activationDate cutoff          : ${CUTOFF_DATE}`)

  console.log(`\n[2] 3 ZONE B 6-MONTHLY RECORDS (2026-07-15 -> 2026-10-03):`)
  if (july15Completed.length === 0) {
    console.log(`  - None found at 2026-07-15 (already restored at 2026-10-03: ${oct3Existing.length})`)
  } else {
    for (const o of july15Completed) {
      const ver = o.verifiedAt ? "VERIFIED" : "DONE"
      console.log(`  - [${ver}] 2026-07-15 "${o.equipment}" -> 2026-10-03 (already exists on 10-03: ${oct3ExistingKeys.has(o.schedule.sourceKey)})`)
    }
  }
  console.log(`  - Synthetic 2026-07-15 auto-PMR to delete  : ${synthPmrJul15.length} (${synthPmrJul15.map((r) => r.id.slice(0, 8)).join(", ") || "none"})`)
  console.log(`  - Synthetic 2026-07-15 auto-PMIR to delete : ${synthPmirJul15.length} (${synthPmirJul15.map((r) => r.id.slice(0, 8)).join(", ") || "none"})`)

  // 2. Preview July 2026 PMR & PMIR matches (12 legacy rows)
  const julyRows = LEGACY_2026_ROWS.filter((r) => r.date.startsWith("2026-07"))
  const julPmrRows = await prisma.maintenancePreventiveRecord.findMany({
    where: {
      date: { gte: new Date("2026-07-01T00:00:00.000Z"), lte: new Date("2026-07-31T23:59:59.999Z") },
      id: { notIn: synthPmrJul15.map((r) => r.id) },
    },
    orderBy: [{ date: "asc" }, { line: "desc" }],
  })
  const julPmirRows = await prisma.maintenancePreventiveInspection.findMany({
    where: {
      date: { gte: new Date("2026-07-01T00:00:00.000Z"), lte: new Date("2026-07-31T23:59:59.999Z") },
      id: { notIn: synthPmirJul15.map((r) => r.id) },
    },
    orderBy: [{ date: "asc" }, { time: "asc" }],
  })

  const julyMatchPlan = []
  console.log(`\n[3] JULY 2026 NON-DESTRUCTIVE PMR/PMIR SYNC (${julyRows.length} rows):`)
  for (const row of julyRows) {
    const pmrFields = pmrFieldsForEquipment(row.equipment)
    const pmirFields = pmirFieldsForEquipment(row.equipment)
    const sameDayPmr = julPmrRows.filter((p) => toMalaysiaDateStr(p.date) === row.date)
    // Prefer verified PMR row first, then 800ML line, where mapped machine is ticked
    const sortedPmr = [...sameDayPmr].sort((a, b) => {
      const av = a.verifiedBy || a.verifiedSignature ? 0 : 1
      const bv = b.verifiedBy || b.verifiedSignature ? 0 : 1
      if (av !== bv) return av - bv
      return a.line === "800ML" ? -1 : b.line === "800ML" ? 1 : 0
    })
    const matchedPmr = pmrFields.length > 0 ? sortedPmr.find((p) => pmrFields.some((f) => Boolean(p[f]))) : null

    const sameDayPmir = julPmirRows.filter((p) => toMalaysiaDateStr(p.date) === row.date)
    const matchedPmir = pmirFields.length > 0 ? sameDayPmir.find((p) => pmirFields.some((f) => Boolean(p[f]))) : null

    julyMatchPlan.push({ row, pmrFields, matchedPmr, matchedPmir })
    const pmrTag = matchedPmr
      ? `MATCH PMR ${matchedPmr.id.slice(0, 8)} (${matchedPmr.line}, by="${matchedPmr.checkedBy.trim()}", ver=${matchedPmr.verifiedBy ? "YES" : "NO"})`
      : `NO PMR TICK (stays Scheduled)`
    const pmirTag = matchedPmir ? ` + PMIR ${matchedPmir.id.slice(0, 8)}` : ""
    console.log(`  - ${row.date} "${row.equipment}" [${row.frequency}] -> ${pmrTag}${pmirTag}`)
  }

  // Distinct legacy schedule headers
  const legacySchedMap = new Map()
  for (const r of LEGACY_2026_ROWS) {
    if (!legacySchedMap.has(r.sourceKey)) {
      legacySchedMap.set(r.sourceKey, {
        sourceKey: r.sourceKey,
        equipment: r.equipment,
        srs: r.srs,
        startDate: r.date,
        intervalUnit: r.intervalUnit,
        intervalCount: r.intervalCount,
        checklist: [r.activity],
        picIds: resolvePicIds(r.responsible, userLookup),
      })
    }
  }
  console.log(`\n[4] LEGACY SCHEDULE HEADERS: ${legacySchedMap.size} distinct schedules (generationFrom = 2099-12-31, never auto-generates future rows).`)

  if (isDryRun) {
    console.log("\n=== DRY-RUN COMPLETE — NO DATABASE CHANGES WERE MADE ===")
    return
  }

  // =========================================================================
  // LIVE APPLY (IDEMPOTENT TRANSACTION)
  // =========================================================================
  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73032026)`

      // 1. Move 3 Zone B 6-monthly completed records from 2026-07-15 -> 2026-10-03
      const restoredOct3Occs = []
      for (const occ of july15Completed) {
        const existingOct3 = await tx.reminderPMOccurrence.findUnique({
          where: { scheduleId_dueDate: { scheduleId: occ.scheduleId, dueDate: "2026-10-03" } },
        })
        if (existingOct3) {
          restoredOct3Occs.push(existingOct3)
        } else {
          const created = await tx.reminderPMOccurrence.create({
            data: {
              scheduleId: occ.scheduleId,
              dueDate: "2026-10-03",
              equipment: occ.equipment,
              srs: occ.srs,
              checklist: occ.checklist,
              picIds: occ.picIds,
              completedChecklist: occ.completedChecklist,
              pmrLine: occ.pmrLine,
              result: occ.result,
              notes: occ.notes,
              inspectedDate: "2026-10-03",
              performedSignature: occ.performedSignature,
              completedById: occ.completedById,
              completedAt: occ.completedAt,
              verifiedById: occ.verifiedById,
              verifiedSignature: occ.verifiedSignature,
              verifiedAt: occ.verifiedAt,
            },
          })
          restoredOct3Occs.push(created)
        }
      }

      // 2. Delete synthetic 2026-07-15 auto-PMR & auto-PMIR rows
      if (synthPmrJul15.length > 0) {
        await tx.maintenancePreventiveRecord.deleteMany({
          where: { id: { in: synthPmrJul15.map((r) => r.id) } },
        })
      }
      if (synthPmirJul15.length > 0) {
        await tx.maintenancePreventiveInspection.deleteMany({
          where: { id: { in: synthPmirJul15.map((r) => r.id) } },
        })
      }

      // 3. Upsert auto-PMR & auto-PMIR link for the restored 2026-10-03 Zone B records (if any)
      if (restoredOct3Occs.length > 0) {
        const oct3PmrMapped = restoredOct3Occs.filter((o) => pmrFieldsForEquipment(o.equipment).length > 0)
        if (oct3PmrMapped.length > 0) {
          const date = new Date("2026-10-03T00:00:00.000Z")
          const occIds = oct3PmrMapped.map((o) => o.id)
          const ticked = new Set()
          for (const o of oct3PmrMapped) pmrFieldsForEquipment(o.equipment).forEach((f) => ticked.add(f))
          const ticks = Object.fromEntries(PMR_MACHINE_FIELDS.map((f) => [f, ticked.has(f)]))
          const primary = oct3PmrMapped.find((o) => o.performedSignature) || oct3PmrMapped[0]
          const checkedBy = allUsers.find((u) => u.id === primary.completedById)?.name || "PM Calendar"

          const existingPmr = await tx.maintenancePreventiveRecord.findFirst({
            where: { date, line: "800ML", NOT: { pmcOccurrenceIds: { isEmpty: true } } },
          })
          if (existingPmr) {
            await tx.maintenancePreventiveRecord.update({
              where: { id: existingPmr.id },
              data: { ...ticks, pmcOccurrenceIds: Array.from(new Set([...existingPmr.pmcOccurrenceIds, ...occIds])) },
            })
          } else {
            await tx.maintenancePreventiveRecord.create({
              data: {
                date,
                line: "800ML",
                ...ticks,
                checkedBy,
                performedSignature: primary.performedSignature || null,
                pmcOccurrenceIds: occIds,
              },
            })
          }

          // Mirror to PMIR on 2026-10-03
          const pmirTicked = new Set()
          for (const o of oct3PmrMapped) pmirFieldsForEquipment(o.equipment).forEach((f) => pmirTicked.add(f))
          const existingPmir = await tx.maintenancePreventiveInspection.findFirst({
            where: { date, time: "PM Calendar" },
          })
          if (existingPmir) {
            const patch = {}
            for (const f of pmirTicked) patch[f] = true
            await tx.maintenancePreventiveInspection.update({
              where: { id: existingPmir.id },
              data: { ...patch, pmcOccurrenceIds: Array.from(new Set([...existingPmir.pmcOccurrenceIds, ...occIds])) },
            })
          } else {
            const pmirTicks = Object.fromEntries(PMIR_MACHINE_FIELDS.map((f) => [f, pmirTicked.has(f)]))
            await tx.maintenancePreventiveInspection.create({
              data: {
                date,
                time: "PM Calendar",
                ...pmirTicks,
                checkedBy,
                performedSignature: primary.performedSignature || null,
                pmcOccurrenceIds: occIds,
              },
            })
          }
        }
      }

      // 4. Remove all excel2026:* occurrences <= 2026-07-31 & set activationDate = 2026-08-01
      const excelScheds = await tx.reminderPMSchedule.findMany({
        where: { sourceKey: { startsWith: "excel2026:" } },
        select: { id: true, intervalUnit: true },
      })
      const excelIds = excelScheds.map((s) => s.id)
      const delExcel = await tx.reminderPMOccurrence.deleteMany({
        where: { scheduleId: { in: excelIds }, dueDate: { lte: "2026-07-31" } },
      })
      await tx.reminderPMSchedule.updateMany({
        where: { id: { in: excelScheds.filter((s) => s.intervalUnit !== "CONDITION").map((s) => s.id) } },
        data: { activationDate: CUTOFF_DATE },
      })

      // 5. Upsert legacy2026:* schedules (generationFrom = 2099-12-31 so materializePM skips them forever)
      const schedIdByKey = new Map()
      for (const [key, def] of legacySchedMap.entries()) {
        const existing = await tx.reminderPMSchedule.findUnique({ where: { sourceKey: key } })
        const sched = existing
          ? await tx.reminderPMSchedule.update({
              where: { id: existing.id },
              data: {
                equipment: def.equipment,
                srs: def.srs,
                startDate: def.startDate,
                intervalUnit: def.intervalUnit,
                intervalCount: def.intervalCount,
                activationDate: "2026-01-01",
                generationFrom: "2099-12-31",
                checklist: def.checklist,
                picIds: def.picIds,
                archivedAt: null,
              },
            })
          : await tx.reminderPMSchedule.create({
              data: {
                sourceKey: key,
                equipment: def.equipment,
                srs: def.srs,
                startDate: def.startDate,
                intervalUnit: def.intervalUnit,
                intervalCount: def.intervalCount,
                activationDate: "2026-01-01",
                generationFrom: "2099-12-31",
                checklist: def.checklist,
                picIds: def.picIds,
                createdById,
              },
            })
        schedIdByKey.set(key, sched.id)
      }

      // 6. Materialize exact 96 legacy2026:* occurrences (preserving any existing completion on re-run)
      const legacyBatch = LEGACY_2026_ROWS.map((r) => ({
        scheduleId: schedIdByKey.get(r.sourceKey),
        dueDate: r.date,
        equipment: r.equipment,
        srs: r.srs,
        checklist: [r.activity],
        picIds: resolvePicIds(r.responsible, userLookup),
      }))
      await tx.reminderPMOccurrence.createMany({ data: legacyBatch, skipDuplicates: true })

      // Keep names/checklist synced for each (scheduleId, dueDate) without touching completedAt
      for (const r of LEGACY_2026_ROWS) {
        await tx.reminderPMOccurrence.update({
          where: { scheduleId_dueDate: { scheduleId: schedIdByKey.get(r.sourceKey), dueDate: r.date } },
          data: {
            equipment: r.equipment,
            srs: r.srs,
            checklist: [r.activity],
            picIds: resolvePicIds(r.responsible, userLookup),
          },
        })
      }

      // 7. Non-destructively link & sync matched July 2026 PMC occurrences with real PMR & PMIR rows
      let syncedJulCount = 0
      const pmrIdAppend = new Map()
      const pmirIdAppend = new Map()
      for (const m of julyMatchPlan) {
        if (!m.matchedPmr) continue
        const occ = await tx.reminderPMOccurrence.findUnique({
          where: { scheduleId_dueDate: { scheduleId: schedIdByKey.get(m.row.sourceKey), dueDate: m.row.date } },
        })
        if (!occ) continue
        if (!occ.completedAt) {
          const completedById = resolveUserByName(m.matchedPmr.checkedBy, allUsers)
          const verifiedById = resolveUserByName(m.matchedPmr.verifiedBy, allUsers)
          await tx.reminderPMOccurrence.update({
            where: { id: occ.id },
            data: {
              result: "OK",
              inspectedDate: m.row.date,
              pmrLine: m.matchedPmr.line === "425ML" ? "425ML" : "800ML",
              completedChecklist: [m.row.activity],
              performedSignature: m.matchedPmr.performedSignature || null,
              completedById,
              completedAt: m.matchedPmr.createdAt || new Date(`${m.row.date}T09:00:00.000Z`),
              verifiedById,
              verifiedSignature: m.matchedPmr.verifiedSignature || null,
              verifiedAt: m.matchedPmr.verifiedBy || m.matchedPmr.verifiedSignature ? (m.matchedPmr.updatedAt || new Date(`${m.row.date}T10:00:00.000Z`)) : null,
            },
          })
          syncedJulCount++
        }
        if (!pmrIdAppend.has(m.matchedPmr.id)) pmrIdAppend.set(m.matchedPmr.id, new Set(m.matchedPmr.pmcOccurrenceIds || []))
        pmrIdAppend.get(m.matchedPmr.id).add(occ.id)

        if (m.matchedPmir) {
          if (!pmirIdAppend.has(m.matchedPmir.id)) pmirIdAppend.set(m.matchedPmir.id, new Set(m.matchedPmir.pmcOccurrenceIds || []))
          pmirIdAppend.get(m.matchedPmir.id).add(occ.id)
        }
      }

      for (const [pmrId, idSet] of pmrIdAppend.entries()) {
        await tx.maintenancePreventiveRecord.update({
          where: { id: pmrId },
          data: { pmcOccurrenceIds: Array.from(idSet) },
        })
      }
      for (const [pmirId, idSet] of pmirIdAppend.entries()) {
        await tx.maintenancePreventiveInspection.update({
          where: { id: pmirId },
          data: { pmcOccurrenceIds: Array.from(idSet) },
        })
      }

      console.log(
        `\nLIVE APPLY COMPLETE: removed ${delExcel.count} excel2026 Jan–Jul rows, restored ${restoredOct3Occs.length} Zone B rows to 2026-10-03, ` +
          `deleted ${synthPmrJul15.length} synth PMR + ${synthPmirJul15.length} synth PMIR, ` +
          `seeded ${legacySchedMap.size} legacy schedules (${LEGACY_2026_ROWS.length} rows), synced ${syncedJulCount} July 2026 occurrences to real PMR/PMIR.`
      )
    },
    { timeout: 120000 }
  )
}

main()
  .catch((err) => {
    console.error("Split-era sync error:", err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
    await pool.end()
  })
