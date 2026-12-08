/**
 * Script: scripts/import_warehouse_sept_2026.ts
 *
 * Uses the production Warehouse Movement Excel AI parser & commit engine to import
 * "SUM MOVEMENT SEPT 26.xlsx" cleanly into PostgreSQL:
 *   1. Backs up legacy September 2026 DistributionOrders & linked WarehouseGatePasses
 *      to backups/sept-2026-pre-import-backup.json
 *   2. Reverses InventoryBatch deltas and removes the legacy Sept 2026 DOs/GatePasses
 *      (preserving all 22 existing Sept 7-11 ProductionTransfers from Daily Reports)
 *   3. Runs parseWarehouseMovementWorkbook (Layer 1 deterministic + Layer 2 Gemini AI)
 *   4. Commits IN transfers, Opening Stock auto-topups, grouped DOs, GatePasses,
 *      Tracking Milestones, and WarehouseMovementImportBatch audit record.
 *
 * Usage:
 *   npx tsx scripts/import_warehouse_sept_2026.ts --dry-run
 *   npx tsx scripts/import_warehouse_sept_2026.ts --execute
 */

import fs from "node:fs"
import path from "node:path"
import dotenv from "dotenv"
import { PrismaClient } from "@prisma/client"
import { Pool } from "pg"
import { PrismaPg } from "@prisma/adapter-pg"
import { parseWarehouseMovementWorkbook } from "../src/lib/warehouse/movement-excel-parser"
import { commitWarehouseMovementImport } from "../src/lib/warehouse/movement-excel-commit"

// Load .env from current workspace or parent main repository
const localEnv = path.resolve(process.cwd(), ".env")
const mainRepoEnv = "C:/Users/user/Documents/All in One System/.env"
if (fs.existsSync(localEnv)) {
  dotenv.config({ path: localEnv })
} else if (fs.existsSync(mainRepoEnv)) {
  dotenv.config({ path: mainRepoEnv })
}

const EXCEL_PATH = "C:/Users/user/Documents/All in One System/public/assets/Warehouse/SUM MOVEMENT SEPT 26.xlsx"
const DINA_USER_ID = "b3d43c4a-7fb8-424e-ab94-9c42933b074a"
const DINA_USER_NAME = "Dina Warehouse"

const SEPT_START_UTC = new Date("2026-08-31T16:00:00.000Z") // 2026-09-01 00:00 MYT
const SEPT_END_UTC = new Date("2026-09-30T16:00:00.000Z")   // 2026-10-01 00:00 MYT

let connectionString = process.env.DATABASE_URL || ""
if (!connectionString.includes("pgbouncer=true") && connectionString.includes("pooler.supabase.com")) {
  connectionString += connectionString.includes("?") ? "&pgbouncer=true" : "?pgbouncer=true"
}

const pool = new Pool({ connectionString })
const adapter = new PrismaPg(pool)
const prisma = new PrismaClient({ adapter })

async function main() {
  const isExecute = process.argv.includes("--execute")
  const skipAI = process.argv.includes("--skip-ai")

  console.log(`\n=== Warehouse Sept 2026 Import (${isExecute ? "EXECUTE" : "DRY-RUN"}) ===`)
  if (!fs.existsSync(EXCEL_PATH)) {
    throw new Error(`Excel file not found at: ${EXCEL_PATH}`)
  }

  const buffer = fs.readFileSync(EXCEL_PATH)
  const fileName = path.basename(EXCEL_PATH)

  // 1. Inspect legacy Sept 2026 DOs & GatePasses
  const legacyDOs = await prisma.distributionOrder.findMany({
    where: {
      distributionDate: { gte: SEPT_START_UTC, lt: SEPT_END_UTC },
    },
    include: {
      items: true,
      returns: true,
      palletTransfers: true,
      gatePassLinks: {
        include: {
          gatePass: {
            include: { items: true, statusEvents: true },
          },
        },
      },
      trackingEvents: true,
    },
  })

  const legacyStandaloneGPs = await prisma.warehouseGatePass.findMany({
    where: {
      requestedPickupAt: { gte: SEPT_START_UTC, lt: SEPT_END_UTC },
    },
    select: { id: true, gatePassNo: true, status: true, destination: true, vehicleNo: true },
  })

  const dosWithReturns = legacyDOs.filter((d) => d.returns.length > 0 || d.palletTransfers.length > 0)
  console.log(
    `Found ${legacyDOs.length} existing Sept 2026 DOs (${dosWithReturns.length} with returns/palletTransfers) and ${legacyStandaloneGPs.length} Sept 2026 GatePasses.`
  )

  if (dosWithReturns.length > 0) {
    throw new Error(
      `Refusing to replace ${dosWithReturns.length} Sept 2026 DOs that have GoodsReturnNote or PalletTransfer links attached.`
    )
  }

  // Compute legacy DO qty reversals per (sku|batch) so dry-run & live stock simulation are exact
  const legacyReversalMap = new Map<string, number>()
  for (const d of legacyDOs) {
    for (const item of d.items) {
      const k = `${item.sku}|${item.batchNumber}`
      legacyReversalMap.set(k, (legacyReversalMap.get(k) || 0) + item.qtySent)
    }
  }

  // Load current inventory balances + simulate reversal for accurate preview
  const invRows = await prisma.inventoryBatch.findMany({
    select: { sku: true, batchNumber: true, availableBalance: true },
  })
  const simulatedBalances = new Map<string, number>()
  for (const inv of invRows) {
    const k = `${inv.sku}|${inv.batchNumber}`
    simulatedBalances.set(k, inv.availableBalance + (legacyReversalMap.get(k) || 0))
  }

  // 2. Parse workbook with Layer 1 + Layer 2 Gemini AI
  const parsed = await parseWarehouseMovementWorkbook({
    buffer,
    fileName,
    skipAI,
    existingBalances: simulatedBalances,
  })

  console.log("\n--- Parse & AI Analysis Summary ---")
  console.log("Sheet:", parsed.sheetName)
  console.log("Period:", `${parsed.periodYear}-${String(parsed.periodMonth).padStart(2, "0")}`)
  console.log("AI Used:", parsed.aiUsed)
  console.log("AI Summary:", parsed.aiSummary)
  console.log("Stats:", JSON.stringify(parsed.stats, null, 2))

  // Verify every single date is within 2026-09-01..2026-09-30
  const badInDates = parsed.inRows.filter((r) => !r.dateISO.startsWith("2026-09-"))
  const badOutDates = parsed.outRows.filter((r) => !r.dateISO.startsWith("2026-09-"))
  console.log("Date Validation (out-of-month rows):", { badInDates: badInDates.length, badOutDates: badOutDates.length })

  const sampleWarnings = parsed.warnings.slice(0, 15)
  console.log(`Warnings (${parsed.warnings.length} total, showing up to 15):`)
  sampleWarnings.forEach((w) => console.log(`  [Row ${w.rowNumber} ${w.side} ${w.severity}] ${w.message}`))

  const sampleBatchFixes = [...parsed.inRows, ...parsed.outRows]
    .filter((r) => r.rawBatchNumber !== r.batchNumber)
    .slice(0, 10)
    .map((r) => `${r.rawBatchNumber} -> ${r.batchNumber}`)
  console.log("Sample normalized batches:", sampleBatchFixes)

  if (!isExecute) {
    console.log("\nDry-run complete. Re-run with --execute to apply changes to database.")
    return
  }

  // 3. EXECUTE MODE: Backup legacy Sept 2026 DOs & GatePasses first
  const backupDir = path.resolve(process.cwd(), "backups")
  if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true })
  const backupPath = path.join(backupDir, "sept-2026-pre-import-backup.json")
  fs.writeFileSync(
    backupPath,
    JSON.stringify(
      {
        backedUpAt: new Date().toISOString(),
        legacyDOCount: legacyDOs.length,
        legacyGPCount: legacyStandaloneGPs.length,
        legacyDOs,
        legacyStandaloneGPs,
      },
      null,
      2
    ),
    "utf8"
  )
  console.log(`\nBackup saved to ${backupPath}`)

  // 4. Reverse InventoryBatch deltas & delete legacy Sept 2026 DOs and linked GatePasses
  if (legacyDOs.length > 0 || legacyStandaloneGPs.length > 0) {
    console.log("Reversing legacy Sept 2026 DO inventory deltas...")
    for (const [key, qtyToRestore] of legacyReversalMap.entries()) {
      const [sku, batchNumber] = key.split("|")
      const existing = await prisma.inventoryBatch.findUnique({
        where: { sku_batchNumber: { sku, batchNumber } },
      })
      if (existing) {
        await prisma.inventoryBatch.update({
          where: { sku_batchNumber: { sku, batchNumber } },
          data: {
            totalQtyOut: Math.max(0, existing.totalQtyOut - qtyToRestore),
            availableBalance: existing.availableBalance + qtyToRestore,
          },
        })
      }
    }

    const legacyDoIds = legacyDOs.map((d) => d.id)
    const legacyGpIds = Array.from(
      new Set([
        ...legacyDOs.flatMap((d) => d.gatePassLinks.map((l) => l.gatePassId)),
        ...legacyStandaloneGPs.map((gp) => gp.id),
      ])
    )

    if (legacyDoIds.length > 0) {
      await prisma.distributionOrder.deleteMany({
        where: { id: { in: legacyDoIds } },
      })
    }
    if (legacyGpIds.length > 0) {
      await prisma.warehouseGatePass.deleteMany({
        where: { id: { in: legacyGpIds } },
      })
    }
    console.log(`Removed ${legacyDoIds.length} legacy Sept 2026 DOs and ${legacyGpIds.length} legacy GatePasses.`)
  }

  // 5. Commit full Sept 2026 movement import
  console.log("\nCommitting full September 2026 warehouse movements...")
  const commitRes = await commitWarehouseMovementImport(
    prisma,
    {
      fileName: parsed.fileName,
      fileHash: parsed.fileHash,
      sheetName: parsed.sheetName,
      periodMonth: parsed.periodMonth,
      periodYear: parsed.periodYear,
      inRows: parsed.inRows,
      outRows: parsed.outRows,
      forceReimport: true,
      skipExistingTransfers: true,
    },
    DINA_USER_ID,
    DINA_USER_NAME
  )

  if (!commitRes.success) {
    throw new Error(`Commit failed: ${commitRes.error}`)
  }

  console.log("\n=== COMMIT SUCCESSFUL ===")
  console.log("Import Batch ID:", commitRes.importBatchId)
  console.log("Summary:", JSON.stringify(commitRes.summary, null, 2))

  // 6. Post-Import Integrity Checks
  const [negBatches, septDoCount, septGpCount, septTransferCount, septOpeningCount] = await Promise.all([
    prisma.inventoryBatch.count({ where: { availableBalance: { lt: 0 } } }),
    prisma.distributionOrder.count({ where: { distributionDate: { gte: SEPT_START_UTC, lt: SEPT_END_UTC } } }),
    prisma.warehouseGatePass.count({ where: { requestedPickupAt: { gte: SEPT_START_UTC, lt: SEPT_END_UTC } } }),
    prisma.productionTransfer.count({ where: { receivedAt: { gte: SEPT_START_UTC, lt: SEPT_END_UTC } } }),
    prisma.warehouseOpeningStock.count({ where: { year: 2026, month: 9 } }),
  ])

  console.log("\n=== POST-IMPORT DATABASE RECONCILIATION ===")
  console.log({
    negativeInventoryBatches: negBatches,
    septDistributionOrders: septDoCount,
    septGatePasses: septGpCount,
    septProductionTransfers: septTransferCount,
    septOpeningStockRows: septOpeningCount,
  })
}

main()
  .catch((err) => {
    console.error("Fatal import error:", err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
    await pool.end()
  })
