/**
 * Idempotent August 2026 800ML Manual PMR -> PMC Sync:
 * - Aligns the 2 off-schedule verified manual 800ML PMR rows in August 2026 to their PMC schedule dates:
 *     - 2026-08-08 (Sat) -> 2026-08-01 (Sat)
 *     - 2026-08-23 (Sun) -> 2026-08-20 (Thu)
 * - Keeps 2026-08-15 (Sat) and 2026-08-29 (Sat) on their exact matching dates.
 * - Preserves ALL signatures, checkedBy, verifiedBy, and exact ticked machine columns (never fabricates ticks).
 * - Marks matching PMC ReminderPMOccurrence rows Completed (OK) and appends their IDs to PMR.pmcOccurrenceIds
 *   (and to existing same-day verified PMIR rows where the machine checkbox is already true).
 * - Leaves all 425ML rows (Taufik) and Sep-Dec 2026 manual rows (02/09, 13/10) completely untouched.
 *
 * Usage:
 *   node --import ./scripts/register-ts.mjs scripts/sync-pm-aug-2026-800ml.mjs --dry-run
 *   node --import ./scripts/register-ts.mjs scripts/sync-pm-aug-2026-800ml.mjs
 */
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"
import { pmrFieldsForEquipment, pmirFieldsForEquipment } from "../src/lib/reminders/pm-pmr-map.ts"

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

const DATE_REMAP = {
  "2026-08-08": "2026-08-01",
  "2026-08-23": "2026-08-20",
}
const TARGET_DATES = ["2026-08-01", "2026-08-15", "2026-08-20", "2026-08-29"]

function toMalaysiaDateStr(d) {
  if (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.trim())) return d.trim()
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d instanceof Date ? d : new Date(d))
}

function resolveUserByName(name, users) {
  const norm = (name || "").trim().toLowerCase()
  if (!norm) return null
  const exact = users.find((u) => (u.name || "").trim().toLowerCase() === norm)
  if (exact) return exact.id
  if (norm.includes("alif")) return users.find((u) => (u.email || "").toLowerCase() === "alif@bubbleso2.com")?.id || null
  if (norm.includes("shukri") || norm.includes("syukri")) return users.find((u) => (u.email || "").toLowerCase() === "shukri@bubbleso2.com")?.id || null
  if (norm.includes("hasmi")) return users.find((u) => (u.email || "").toLowerCase() === "hasmi@bubbleso2.com")?.id || null
  if (norm.includes("shafiq")) return users.find((u) => (u.email || "").toLowerCase() === "shafiq@bubbleso2.com")?.id || null
  if (norm.includes("syafiq")) return users.find((u) => (u.email || "").toLowerCase() === "capik@bubbleso2.com")?.id || null
  if (norm.includes("firdaus")) return users.find((u) => (u.email || "").toLowerCase() === "firdaus@bubbleso2.com")?.id || null
  return null
}

async function main() {
  const isDryRun = process.argv.includes("--dry-run")
  console.log(`=== PMC August 2026 800ML Sync (${isDryRun ? "DRY-RUN PREVIEW" : "LIVE APPLY"}) ===`)

  const allUsers = await prisma.user.findMany({ select: { id: true, name: true, email: true } })
  const userNameById = new Map(allUsers.map((u) => [u.id, `${u.name} <${u.email}>`]))

  // Fetch all August 2026 800ML PMR rows
  const augPmrRows = await prisma.maintenancePreventiveRecord.findMany({
    where: {
      line: "800ML",
      date: {
        gte: new Date("2026-08-01T00:00:00.000Z"),
        lte: new Date("2026-08-31T23:59:59.999Z"),
      },
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  })

  // Fetch all August 2026 excel2026:* PMC occurrences
  const augOccs = await prisma.reminderPMOccurrence.findMany({
    where: {
      dueDate: { in: TARGET_DATES },
      schedule: { sourceKey: { startsWith: "excel2026:" }, archivedAt: null },
    },
    include: { schedule: { select: { sourceKey: true } } },
    orderBy: [{ dueDate: "asc" }, { equipment: "asc" }],
  })

  // Fetch existing verified PMIR rows on TARGET_DATES
  const augPmirRows = await prisma.maintenancePreventiveInspection.findMany({
    where: {
      date: {
        gte: new Date("2026-08-01T00:00:00.000Z"),
        lte: new Date("2026-08-31T23:59:59.999Z"),
      },
      verifiedBy: { not: null },
    },
    orderBy: [{ date: "asc" }, { time: "asc" }],
  })

  const occsByDate = new Map()
  for (const o of augOccs) {
    if (!occsByDate.has(o.dueDate)) occsByDate.set(o.dueDate, [])
    occsByDate.get(o.dueDate).push(o)
  }

  const pmirByDate = new Map()
  for (const r of augPmirRows) {
    const dt = toMalaysiaDateStr(r.date)
    if (!pmirByDate.has(dt)) pmirByDate.set(dt, [])
    pmirByDate.get(dt).push(r)
  }

  console.log(`\nFound ${augPmrRows.length} August 2026 800ML PMR row(s):`)
  const plan = []
  for (const pmr of augPmrRows) {
    const oldDate = toMalaysiaDateStr(pmr.date)
    const targetDate = DATE_REMAP[oldDate] || oldDate
    const needsMove = oldDate !== targetDate
    const candidates = occsByDate.get(targetDate) || []
    const matchedOccs = candidates.filter((o) => {
      const fields = pmrFieldsForEquipment(o.equipment)
      return fields.length > 0 && fields.every((f) => pmr[f] === true)
    })
    const completedById = resolveUserByName(pmr.checkedBy, allUsers)
    const verifiedById = resolveUserByName(pmr.verifiedBy, allUsers)

    console.log(
      `\n  PMR ${pmr.id.slice(0, 8)} | ${oldDate}${needsMove ? ` -> ${targetDate}` : " (unchanged)"} | by="${pmr.checkedBy}" (${completedById ? userNameById.get(completedById) : "UNRESOLVED"}) | ver="${pmr.verifiedBy || "-"}" (${verifiedById ? userNameById.get(verifiedById) : "UNRESOLVED"})`
    )
    console.log(`    Matched PMC occurrences on ${targetDate}: ${matchedOccs.length}/${candidates.length}`)
    for (const o of matchedOccs) {
      const already = o.completedAt ? "already done" : "WILL MARK DONE"
      console.log(`      - ${o.id.slice(0, 8)} | ${o.equipment} (${o.schedule.sourceKey}) [${already}]`)
    }
    const skipped = candidates.filter((o) => !matchedOccs.includes(o))
    if (skipped.length > 0) {
      console.log(`    Unmatched on ${targetDate} (kept Scheduled — not ticked in PMR):`)
      for (const o of skipped) {
        console.log(`      - ${o.equipment} (fields=${JSON.stringify(pmrFieldsForEquipment(o.equipment))})`)
      }
    }

    // Matching existing verified PMIR row on targetDate
    const pmirCandidates = pmirByDate.get(targetDate) || []
    const matchedPmir = pmirCandidates.find((r) =>
      matchedOccs.some((o) => pmirFieldsForEquipment(o.equipment).some((f) => r[f] === true))
    )
    if (matchedPmir) {
      const pmirOccIds = matchedOccs
        .filter((o) => {
          const fs = pmirFieldsForEquipment(o.equipment)
          return fs.length > 0 && fs.every((f) => matchedPmir[f] === true)
        })
        .map((o) => o.id)
      console.log(`    Existing verified PMIR on ${targetDate}: ${matchedPmir.id.slice(0, 8)} (${matchedPmir.time}, by="${matchedPmir.checkedBy}") -> link ${pmirOccIds.length} occ(s)`)
      plan.push({ pmr, oldDate, targetDate, needsMove, matchedOccs, completedById, verifiedById, matchedPmir, pmirOccIds })
    } else {
      console.log(`    Existing verified PMIR on ${targetDate}: none (no synthetic PMIR created)`)
      plan.push({ pmr, oldDate, targetDate, needsMove, matchedOccs, completedById, verifiedById, matchedPmir: null, pmirOccIds: [] })
    }
  }

  if (isDryRun) {
    console.log("\nDRY-RUN COMPLETE — zero database writes performed.")
    return
  }

  // Save backup of original 4 rows in scratch dir if present (never overwrite existing pre-sync backup)
  const backupDir = "C:\\Users\\user\\.gemini\\antigravity\\brain\\aa410638-e0be-4d38-a6d2-6170c3290811\\scratch"
  const backupFile = path.join(backupDir, "aug-2026-800ml-pmr-backup.json")
  if (fs.existsSync(backupDir) && !fs.existsSync(backupFile)) {
    fs.writeFileSync(backupFile, JSON.stringify(augPmrRows, null, 2))
  }

  let movedCount = 0
  let occsMarked = 0
  let pmirLinked = 0

  await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(73032026)`
      for (const item of plan) {
        const occIdSet = new Set(item.pmr.pmcOccurrenceIds || [])
        for (const o of item.matchedOccs) {
          occIdSet.add(o.id)
          if (!o.completedAt) {
            await tx.reminderPMOccurrence.update({
              where: { id: o.id },
              data: {
                result: "OK",
                inspectedDate: item.targetDate,
                pmrLine: "800ML",
                completedChecklist: Array.isArray(o.checklist) ? o.checklist : [],
                performedSignature: item.pmr.performedSignature || null,
                completedById: item.completedById,
                completedAt: item.pmr.createdAt || new Date(`${item.targetDate}T09:00:00.000Z`),
                verifiedById: item.verifiedById,
                verifiedSignature: item.pmr.verifiedSignature || null,
                verifiedAt:
                  item.pmr.verifiedBy || item.pmr.verifiedSignature
                    ? item.pmr.updatedAt || new Date(`${item.targetDate}T10:00:00.000Z`)
                    : null,
              },
            })
            occsMarked++
          }
        }

        const pmrData = { pmcOccurrenceIds: Array.from(occIdSet) }
        if (item.needsMove) {
          pmrData.date = new Date(`${item.targetDate}T00:00:00.000Z`)
          movedCount++
        }
        await tx.maintenancePreventiveRecord.update({
          where: { id: item.pmr.id },
          data: pmrData,
        })

        if (item.matchedPmir && item.pmirOccIds.length > 0) {
          const pmirSet = new Set(item.matchedPmir.pmcOccurrenceIds || [])
          const before = pmirSet.size
          for (const id of item.pmirOccIds) pmirSet.add(id)
          if (pmirSet.size > before) {
            await tx.maintenancePreventiveInspection.update({
              where: { id: item.matchedPmir.id },
              data: { pmcOccurrenceIds: Array.from(pmirSet) },
            })
            pmirLinked += pmirSet.size - before
          }
        }
      }
    },
    { timeout: 60000 }
  )

  console.log(`\nLIVE APPLY COMPLETE: moved ${movedCount} PMR date(s), marked ${occsMarked} PMC occurrence(s) Done, linked ${pmirLinked} occurrence(s) to existing verified PMIR row(s).`)
}

main()
  .catch((err) => {
    console.error("Aug 2026 sync error:", err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
    await pool.end()
  })
