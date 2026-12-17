/**
 * One-off repair: Product Release records imported from Excel with day and month swapped.
 *
 * Excel saved some typed dates the wrong way round (12/11/2026 stored as 11 Dec), so earlier imports
 * created standalone rows on the wrong day, next to the real Daily KAR row of the same batch. The
 * batch number carries the real production day (DDWWYY), which tells us the intended date.
 *
 * Usage:
 *   npx tsx scripts/fix-product-release-swapped-dates.ts            (dry run: prints the plan only)
 *   npx tsx scripts/fix-product-release-swapped-dates.ts --apply    (writes a JSON backup, then fixes)
 *
 * Only EXCEL_IMPORT records are touched, and only when swapping day and month lands on (or within
 * 7 days of) the batch-code date while the stored date does not. For each one:
 *   - no record yet on the corrected date: the record is moved to that date;
 *   - a record already there: its empty cells are filled from the misdated one, the audit trail and
 *     COA links are moved over, and the misdated record is deleted.
 * Safe to run twice: a second run finds nothing to fix.
 */

import "dotenv/config"
import { mkdirSync, writeFileSync } from "fs"
import { prisma } from "../src/lib/prisma"
import { productionDateFromBatchNo } from "../src/lib/production/productHoldReleaseTypes"

const DAY_MS = 86400000
const MAX_DRIFT_DAYS = 7
const apply = process.argv.includes("--apply")

// Explicit select so the script also runs before the labStatusText column exists.
const SELECT = {
  id: true,
  productionDate: true,
  sku: true,
  bottleSize: true,
  batchNo: true,
  allocationType: true,
  importedQuantity: true,
  totalPalletText: true,
  dateVerifiedText: true,
  decisionCategory: true,
  decisionLabel: true,
  qcCheckText: true,
  labStatus: true,
  labSentDate: true,
  labVendorName: true,
  labResultLabel: true,
  qaApproval: true,
  qaApprovedByName: true,
  qaApprovedAt: true,
  remarks: true,
  source: true,
  updatedAt: true,
} as const

function iso(d: Date) {
  return d.toISOString().slice(0, 10)
}

function correctedDate(stored: Date, batchNo: string): Date | null {
  const batchIso = productionDateFromBatchNo(batchNo.replace(/-+$/, ""))
  if (!batchIso || batchIso === iso(stored)) return null
  const day = stored.getUTCDate()
  const month = stored.getUTCMonth() + 1
  if (day > 12 || day === month) return null
  const swapped = new Date(Date.UTC(stored.getUTCFullYear(), day - 1, month))
  const batchMs = Date.parse(`${batchIso}T00:00:00.000Z`)
  const storedDrift = Math.abs(stored.getTime() - batchMs) / DAY_MS
  const swappedDrift = Math.abs(swapped.getTime() - batchMs) / DAY_MS
  return swappedDrift < storedDrift && swappedDrift <= MAX_DRIFT_DAYS ? swapped : null
}

const isBlank = (v: string | null | undefined) => !v || !v.trim()

async function main() {
  const records = await prisma.productHoldReleaseRecord.findMany({ select: SELECT })
  const byKey = new Map(records.map((r) => [`${iso(r.productionDate)}|${r.sku}|${r.batchNo}|${r.allocationType}`, r]))

  type Rec = (typeof records)[number]
  const moves: Array<{ rec: Rec; to: Date }> = []
  const merges: Array<{ rec: Rec; to: Date; target: Rec }> = []

  for (const rec of records) {
    if (rec.source !== "EXCEL_IMPORT") continue
    const to = correctedDate(rec.productionDate, rec.batchNo)
    if (!to) continue
    const target = byKey.get(`${iso(to)}|${rec.sku}|${rec.batchNo}|${rec.allocationType}`)
    if (target) {
      merges.push({ rec, to, target })
    } else {
      moves.push({ rec, to })
      // Moves run before merges, so a second misdated copy of the same batch merges into this one.
      byKey.set(`${iso(to)}|${rec.sku}|${rec.batchNo}|${rec.allocationType}`, rec)
    }
  }

  console.log(`Records checked: ${records.length}`)
  console.log(`Move to corrected date: ${moves.length}`)
  console.log(`Merge into a record already on the corrected date: ${merges.length}`)
  for (const { rec, to } of moves.slice(0, 15)) {
    console.log(`  move  ${iso(rec.productionDate)} → ${iso(to)}  ${rec.sku} ${rec.batchNo} ${rec.allocationType}`)
  }
  if (moves.length > 15) console.log(`  ... and ${moves.length - 15} more moves`)
  for (const { rec, to, target } of merges.slice(0, 15)) {
    console.log(
      `  merge ${iso(rec.productionDate)} → ${iso(to)}  ${rec.sku} ${rec.batchNo} ${rec.allocationType} (into ${target.source} record)`,
    )
  }
  if (merges.length > 15) console.log(`  ... and ${merges.length - 15} more merges`)

  if (!apply) {
    console.log("\nDry run only. Run again with --apply to fix.")
    return
  }

  const ids = [...moves.map((m) => m.rec.id), ...merges.map((m) => m.rec.id)]
  const backup = {
    takenAt: new Date().toISOString(),
    moves: moves.map((m) => ({ ...m.rec, to: iso(m.to) })),
    merges: merges.map((m) => ({ ...m.rec, to: iso(m.to), target: m.target })),
    audits: await prisma.productHoldReleaseAudit.findMany({ where: { recordId: { in: ids } } }),
    coaLinks: await prisma.productHoldReleaseCoaLink.findMany({ where: { recordId: { in: ids } } }),
  }
  mkdirSync("backups", { recursive: true })
  const backupPath = `backups/product-release-swapped-dates-${backup.takenAt.replace(/[:.]/g, "-")}.json`
  writeFileSync(backupPath, JSON.stringify(backup, null, 2))
  console.log(`\nBackup written: ${backupPath}`)

  for (const { rec, to } of moves) {
    await prisma.$transaction([
      prisma.productHoldReleaseRecord.update({ where: { id: rec.id }, data: { productionDate: to } }),
      prisma.productHoldReleaseAudit.create({
        data: {
          recordId: rec.id,
          field: "PRODUCTION_DATE",
          oldValue: iso(rec.productionDate),
          newValue: iso(to),
          note: "Date fixed: Excel import had day and month swapped (checked against the batch code)",
          actorName: "System",
        },
      }),
    ])
  }

  for (const { rec, to, target } of merges) {
    const fill: Record<string, unknown> = {}
    if (isBlank(target.totalPalletText) && !isBlank(rec.totalPalletText)) fill.totalPalletText = rec.totalPalletText
    if (isBlank(target.dateVerifiedText) && !isBlank(rec.dateVerifiedText)) fill.dateVerifiedText = rec.dateVerifiedText
    if (isBlank(target.qcCheckText) && !isBlank(rec.qcCheckText)) fill.qcCheckText = rec.qcCheckText
    if (isBlank(target.labResultLabel) && !isBlank(rec.labResultLabel)) fill.labResultLabel = rec.labResultLabel
    if (isBlank(target.remarks) && !isBlank(rec.remarks)) fill.remarks = rec.remarks
    if (target.labStatus === "NOT_SENT" && rec.labStatus !== "NOT_SENT") {
      fill.labStatus = rec.labStatus
      fill.labSentDate = rec.labSentDate
      fill.labVendorName = rec.labVendorName
    }
    // A decision still at the default HOLD takes the one set on the misdated row.
    if (target.decisionCategory === "HOLD" && /^HOLD( \(.+\))?$/.test(target.decisionLabel) && rec.decisionLabel !== target.decisionLabel) {
      fill.decisionLabel = rec.decisionLabel
      fill.decisionCategory = rec.decisionCategory
    }
    if (target.qaApproval === "PENDING" && rec.qaApproval !== "PENDING") {
      fill.qaApproval = rec.qaApproval
      fill.qaApprovedByName = rec.qaApprovedByName
      fill.qaApprovedAt = rec.qaApprovedAt
    }

    const targetCoa = await prisma.productHoldReleaseCoaLink.findMany({
      where: { recordId: target.id },
      select: { sampleId: true },
    })
    const targetSamples = new Set(targetCoa.map((c) => c.sampleId))

    await prisma.$transaction([
      ...(Object.keys(fill).length > 0
        ? [prisma.productHoldReleaseRecord.update({ where: { id: target.id }, data: fill })]
        : []),
      prisma.productHoldReleaseAudit.updateMany({ where: { recordId: rec.id }, data: { recordId: target.id } }),
      prisma.productHoldReleaseCoaLink.updateMany({
        where: { recordId: rec.id, sampleId: { notIn: [...targetSamples] } },
        data: { recordId: target.id },
      }),
      prisma.productHoldReleaseAudit.create({
        data: {
          recordId: target.id,
          field: "MERGED_DUPLICATE",
          oldValue: `${iso(rec.productionDate)} ${rec.sku} ${rec.batchNo}`,
          newValue: Object.keys(fill).length > 0 ? `Filled: ${Object.keys(fill).join(", ")}` : "No empty cells to fill",
          note: `Merged the misdated Excel row (${iso(rec.productionDate)}) into ${iso(to)}: Excel import had day and month swapped`,
          actorName: "System",
        },
      }),
      prisma.productHoldReleaseRecord.delete({ where: { id: rec.id } }),
    ])
  }

  console.log(`Done: ${moves.length} moved, ${merges.length} merged.`)
}

main()
  .catch((err) => {
    console.error(err)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
