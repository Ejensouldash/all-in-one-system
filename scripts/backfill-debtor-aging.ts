/**
 * One-off backfill: old weekly tabs of DEBTORS AGING.xlsx → Credit Control history (BdDebtorSnapshot).
 *
 * Usage:
 *   npx tsx scripts/backfill-debtor-aging.ts "C:/path/DEBTORS AGING.xlsx" --dry-run
 *   npx tsx scripts/backfill-debtor-aging.ts "C:/path/DEBTORS AGING.xlsx"
 * Options:
 *   --from 2026-01-01   first statement date to import (default 2026-01-01)
 *   --include-green     also import the green tab (normally uploaded from the page)
 *
 * Idempotent: a week already in the system is skipped, never replaced. Hidden tabs and tabs not named
 * as a date are skipped. After importing, every week from the first backfilled date onward is re-linked
 * to the week before it (prevBalance / paid this week).
 */

import "dotenv/config"
import { readFileSync } from "fs"
import * as XLSX from "xlsx"
import { prisma } from "../src/lib/prisma"
import { listAgingTabs, parseAgingSheet } from "../src/lib/business-development/debtor-aging-parse"
import { bucketsOf, computeRisk, formatRM, sumTotals } from "../src/lib/business-development/debtor-aging-shared"

const CHUNK = 1000

function arg(name: string) {
  const i = process.argv.indexOf(name)
  return i >= 0 ? process.argv[i + 1] : undefined
}

async function linkToPrevious(snapshotId: string, statementDate: string) {
  const prev = await prisma.bdDebtorSnapshot.findFirst({
    where: { status: "COMMITTED", statementDate: { lt: statementDate } },
    orderBy: { statementDate: "desc" },
    select: { id: true, statementDate: true },
  })
  if (!prev) {
    await prisma.$executeRaw`UPDATE "BdDebtorRow" SET "prevBalance" = NULL, "weekPay" = 0 WHERE "snapshotId" = ${snapshotId}`
    return
  }
  await prisma.$executeRaw`UPDATE "BdDebtorRow" SET "prevBalance" = NULL, "weekPay" = GREATEST("mtdPay", 0) WHERE "snapshotId" = ${snapshotId}`
  if (prev.statementDate.slice(0, 7) === statementDate.slice(0, 7)) {
    await prisma.$executeRaw`
      UPDATE "BdDebtorRow" AS r SET "prevBalance" = p."balance", "weekPay" = GREATEST(r."mtdPay" - p."mtdPay", 0)
      FROM "BdDebtorRow" AS p
      WHERE r."snapshotId" = ${snapshotId} AND p."snapshotId" = ${prev.id} AND p."customerCode" = r."customerCode"`
  } else {
    await prisma.$executeRaw`
      UPDATE "BdDebtorRow" AS r SET "prevBalance" = p."balance", "weekPay" = GREATEST(r."mtdPay", 0)
      FROM "BdDebtorRow" AS p
      WHERE r."snapshotId" = ${snapshotId} AND p."snapshotId" = ${prev.id} AND p."customerCode" = r."customerCode"`
  }
}

async function main() {
  const file = process.argv[2]
  if (!file || file.startsWith("--")) throw new Error('Pass the workbook path: npx tsx scripts/backfill-debtor-aging.ts "C:/.../DEBTORS AGING.xlsx" --dry-run')
  const dryRun = process.argv.includes("--dry-run")
  const includeGreen = process.argv.includes("--include-green")
  const from = arg("--from") || "2026-01-01"
  console.log(`\n=== Backfill Debtors Aging [${dryRun ? "DRY RUN" : "LIVE"}] from ${from} ===\n`)

  const buffer = readFileSync(file)
  const tabs = listAgingTabs(XLSX, new Uint8Array(buffer))
    .filter((t) => !t.hidden && t.statementDate && t.statementDate >= from)
    .filter((t) => includeGreen || t.color !== "GREEN")
    .sort((a, b) => a.statementDate!.localeCompare(b.statementDate!))

  // A dry run works before the migration too: the tables are only read when they exist.
  const safe = async <T,>(q: () => Promise<T[]>): Promise<T[]> => {
    try {
      return await q()
    } catch (e) {
      if (!dryRun) throw e
      console.log("(Credit Control tables not found yet; dry run continues as if empty.)")
      return []
    }
  }
  const existing = new Set(
    (await safe(() => prisma.bdDebtorSnapshot.findMany({ where: { status: "COMMITTED" }, select: { statementDate: true } }))).map((s) => s.statementDate),
  )

  // Two tabs can name the same day; keep the later one in the workbook.
  const byDate = new Map(tabs.map((t) => [t.statementDate!, t]))
  const todo = [...byDate.values()].filter((t) => !existing.has(t.statementDate!))
  console.log(`${tabs.length} tabs in range, ${tabs.length - todo.length} already in the system, ${todo.length} to import.\n`)

  const accounts = await safe(() =>
    prisma.bdDebtorAccount.findMany({
      where: { OR: [{ creditLimit: { not: null } }, { termDaysOverride: { not: null } }, { onHold: true }] },
      select: { customerCode: true, creditLimit: true, termDaysOverride: true, onHold: true },
    }),
  )
  const accountOf = new Map(accounts.map((a) => [a.customerCode, a]))

  const imported: { id: string; statementDate: string }[] = []
  for (const tab of todo) {
    const wb = XLSX.read(buffer, { type: "buffer", cellDates: true, sheets: [tab.name] })
    const parsed = parseAgingSheet(XLSX, wb.Sheets[tab.name])
    const totals = sumTotals(parsed.rows)
    console.log(
      `${tab.name.padEnd(12)} ${tab.statementDate}  ${String(parsed.rows.length).padStart(5)} rows  ${formatRM(totals.balance).padStart(18)}` +
        (parsed.warnings.length ? `  ⚠ ${parsed.warnings.join(" | ")}` : ""),
    )
    if (dryRun || parsed.rows.length === 0) continue

    const snap = await prisma.bdDebtorSnapshot.create({
      data: {
        statementDate: tab.statementDate!,
        fileName: file.split(/[\\/]/).pop()!.slice(0, 200),
        sheetName: tab.name,
        source: "BACKFILL",
        importedById: "SYSTEM",
        importedByName: "System backfill",
      },
      select: { id: true },
    })
    try {
      for (let i = 0; i < parsed.rows.length; i += CHUNK) {
        const chunk = parsed.rows.slice(i, i + CHUNK)
        await prisma.bdDebtorAccount.createMany({ data: chunk.map((r) => ({ customerCode: r.customerCode, name: r.name })), skipDuplicates: true })
        await prisma.bdDebtorRow.createMany({
          data: chunk.map((r) => {
            const account = accountOf.get(r.customerCode)
            const risk = computeRisk({
              buckets: bucketsOf(r),
              balance: r.balance,
              termDays: r.termDays,
              account: { creditLimit: account?.creditLimit ?? r.creditLimitRaw, termDaysOverride: account?.termDaysOverride, onHold: account?.onHold },
            })
            return { ...r, snapshotId: snap.id, riskLevel: risk.riskLevel, overdueAmount: risk.overdueAmount }
          }),
          skipDuplicates: true,
        })
      }
      await prisma.bdDebtorSnapshot.update({
        where: { id: snap.id },
        data: { status: "COMMITTED", rowCount: parsed.rows.length, totals, committedAt: new Date() },
      })
      imported.push({ id: snap.id, statementDate: tab.statementDate! })
    } catch (e) {
      await prisma.bdDebtorSnapshot.delete({ where: { id: snap.id } }).catch(() => undefined)
      throw e
    }
  }

  if (!dryRun && imported.length) {
    const first = imported[0].statementDate
    const relink = await prisma.bdDebtorSnapshot.findMany({
      where: { status: "COMMITTED", statementDate: { gte: first } },
      orderBy: { statementDate: "asc" },
      select: { id: true, statementDate: true },
    })
    console.log(`\nRe-linking ${relink.length} weeks to the week before…`)
    for (const s of relink) await linkToPrevious(s.id, s.statementDate)
    await prisma.bdActivityLog.create({
      data: {
        module: "CREDIT_CONTROL",
        action: "AGING_BACKFILLED",
        actorName: "System backfill",
        actorRole: "Script",
        newValue: `${imported.length} weeks (${imported[0].statementDate} → ${imported[imported.length - 1].statementDate})`,
        details: file.split(/[\\/]/).pop() ?? null,
      },
    })
  }
  console.log(dryRun ? "\nDry run only: nothing was written." : `\nDone: ${imported.length} weeks imported.`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
