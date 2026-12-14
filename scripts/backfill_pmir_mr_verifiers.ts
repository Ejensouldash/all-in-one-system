/**
 * Legacy Data Backfill: SGMP/03/PMIR & SGMP/04/MR Verified By -> "Firdaus"
 *
 * Updates existing records where a verifier name or verifier signature is ALREADY filled in
 * (and is not already "Firdaus" or "Hasmi") so they display "Firdaus".
 * Unverified (blank) records are intentionally left untouched.
 *
 * Usage:
 *   npx tsx scripts/backfill_pmir_mr_verifiers.ts --dry-run
 *   npx tsx scripts/backfill_pmir_mr_verifiers.ts
 */

import "dotenv/config"
import { prisma } from "../src/lib/prisma"
import { DEFAULT_LEGACY_PMIR_MR_VERIFIER, isValidPmirMrVerifier } from "../src/lib/maintenanceVerifiers"

function needsBackfill(name?: string | null, sig?: string | null): boolean {
  const hasAny = Boolean((name && name.trim()) || (sig && sig.trim()))
  if (!hasAny) return false
  return !isValidPmirMrVerifier(name)
}

async function main() {
  const dryRun = process.argv.includes("--dry-run")
  console.log(`\n=== Backfill PMIR & MR Legacy Verified By -> ${DEFAULT_LEGACY_PMIR_MR_VERIFIER} [${dryRun ? "DRY RUN" : "LIVE"}] ===\n`)

  // 1. SGMP/03/PMIR (MaintenancePreventiveInspection)
  const pmirRows = await prisma.maintenancePreventiveInspection.findMany({
    select: { id: true, verifiedBy: true, verifiedSignature: true },
  })
  const pmirToUpdate = pmirRows.filter(r => needsBackfill(r.verifiedBy, r.verifiedSignature))

  if (!dryRun && pmirToUpdate.length > 0) {
    await prisma.maintenancePreventiveInspection.updateMany({
      where: { id: { in: pmirToUpdate.map(r => r.id) } },
      data: { verifiedBy: DEFAULT_LEGACY_PMIR_MR_VERIFIER },
    })
  }

  // 2. SGMP/04/MR (MaintenanceEquipmentRecord)
  const mrRows = await prisma.maintenanceEquipmentRecord.findMany({
    select: {
      id: true,
      verifiedBy: true,
      verifiedSignature: true,
      verifiedBy800M: true,
      verifiedSig800M: true,
      verifiedBy800N: true,
      verifiedSig800N: true,
      verifiedBy425M: true,
      verifiedSig425M: true,
      verifiedBy425N: true,
      verifiedSig425N: true,
    },
  })

  let mrUpdatedCount = 0
  for (const r of mrRows) {
    const patch: Record<string, string> = {}
    if (needsBackfill(r.verifiedBy, r.verifiedSignature)) patch.verifiedBy = DEFAULT_LEGACY_PMIR_MR_VERIFIER
    if (needsBackfill(r.verifiedBy800M, r.verifiedSig800M)) patch.verifiedBy800M = DEFAULT_LEGACY_PMIR_MR_VERIFIER
    if (needsBackfill(r.verifiedBy800N, r.verifiedSig800N)) patch.verifiedBy800N = DEFAULT_LEGACY_PMIR_MR_VERIFIER
    if (needsBackfill(r.verifiedBy425M, r.verifiedSig425M)) patch.verifiedBy425M = DEFAULT_LEGACY_PMIR_MR_VERIFIER
    if (needsBackfill(r.verifiedBy425N, r.verifiedSig425N)) patch.verifiedBy425N = DEFAULT_LEGACY_PMIR_MR_VERIFIER

    if (Object.keys(patch).length > 0) {
      mrUpdatedCount++
      if (!dryRun) {
        await prisma.maintenanceEquipmentRecord.update({
          where: { id: r.id },
          data: patch,
        })
      }
    }
  }

  console.log("Summary:")
  console.log(`  SGMP/03/PMIR scanned          : ${pmirRows.length}`)
  console.log(`  SGMP/03/PMIR to update/updated: ${pmirToUpdate.length}`)
  console.log(`  SGMP/04/MR scanned            : ${mrRows.length}`)
  console.log(`  SGMP/04/MR to update/updated  : ${mrUpdatedCount}`)
  console.log("")
}

main()
  .catch(err => {
    console.error("Backfill failed:", err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
