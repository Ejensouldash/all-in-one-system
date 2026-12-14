/**
 * Historical Backfill: Manual Raw-Material TransferIn -> WarehouseRawMaterialReport (Daily Raw Material Warehouse)
 *
 * Usage:
 *   npx tsx scripts/backfill_transfer_in_to_drm.ts --dry-run
 *   npx tsx scripts/backfill_transfer_in_to_drm.ts
 *
 * Idempotent: skips any TransferIn already synced via `WarehouseRawMaterialReport.sourceTransferInId`,
 * and excludes system DOs (DO - WH..., DO - WD..., System Warehouse DRM, Production Withdrawal)
 * as well as finished-goods Production Handover records (p800_*, p425_*, DO-YYMMXXXX).
 */

import "dotenv/config"
import { prisma } from "../src/lib/prisma"
import { isSystemTransfer } from "../src/lib/warehouse/systemDo"
import {
  isHandoverTransfer,
  isEligibleRawMaterialTransfer,
  syncTransferInToWarehouseDrm,
} from "../src/lib/warehouse/transferInToDrmSync"

async function main() {
  const dryRun = process.argv.includes("--dry-run")
  console.log(`\n=== Backfill Transfer In -> Daily Raw Material (Warehouse) [${dryRun ? "DRY RUN" : "LIVE"}] ===\n`)

  const [allTransfers, existingSynced] = await Promise.all([
    prisma.transferIn.findMany({
      include: { items: true },
      orderBy: [{ receiveDate: "asc" }, { createdAt: "asc" }],
    }),
    prisma.warehouseRawMaterialReport.findMany({
      where: { sourceTransferInId: { not: null } },
      select: { sourceTransferInId: true },
    }),
  ])

  const alreadySyncedIds = new Set(existingSynced.map(r => r.sourceTransferInId!))

  let skippedSystem = 0
  let skippedHandover = 0
  let skippedNoItems = 0
  let skippedAlreadySynced = 0
  let eligibleCount = 0
  let createdCount = 0
  let failedCount = 0

  for (const t of allTransfers) {
    if (isSystemTransfer(t)) {
      skippedSystem++
      continue
    }
    if (isHandoverTransfer(t)) {
      skippedHandover++
      continue
    }
    if (!isEligibleRawMaterialTransfer(t)) {
      skippedNoItems++
      continue
    }
    if (alreadySyncedIds.has(t.id)) {
      skippedAlreadySynced++
      continue
    }

    eligibleCount++
    if (dryRun) continue

    try {
      const res = await syncTransferInToWarehouseDrm(t.id, {
        preserveCreatedAt: true,
        skipAnchorLookup: true,
      })
      if (res.synced) {
        createdCount++
      }
    } catch (err: any) {
      failedCount++
      console.error(`  [ERROR] TransferIn ${t.id} (${t.doNumber}):`, err?.message || err)
    }
  }

  console.log("Summary:")
  console.log(`  Total TransferIn scanned      : ${allTransfers.length}`)
  console.log(`  Skipped (System DO-WH / WD)   : ${skippedSystem}`)
  console.log(`  Skipped (Production Handover) : ${skippedHandover}`)
  console.log(`  Skipped (No mappable items)   : ${skippedNoItems}`)
  console.log(`  Skipped (Already synced)      : ${skippedAlreadySynced}`)
  console.log(`  Eligible to backfill          : ${eligibleCount}`)
  if (!dryRun) {
    console.log(`  Created DRM reports           : ${createdCount}`)
    console.log(`  Failed                        : ${failedCount}`)
  }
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
