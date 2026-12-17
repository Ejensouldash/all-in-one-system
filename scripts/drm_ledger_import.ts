/**
 * Backdated supplier DO import for carton box and label: recomputes Daily Raw Material (Warehouse)
 * day by day from the opening date. Rules in src/lib/warehouse/drmLedgerImport.ts.
 *
 * Usage:
 *   npx tsx scripts/drm_ledger_import.ts --json <file>.json [--preview <file>.xlsx]           dry run
 *   npx tsx scripts/drm_ledger_import.ts --json <file>.json --apply [--allow-negative]       write
 *
 * Dry run is read-only: it prints the checks and writes a preview workbook laid out like the paper
 * form (one table per day) for the warehouse to check.
 *
 * --apply, after a JSON backup in backups/, in one transaction:
 *   - creates one ledger report per day with box/label movement (preparedBy LEDGER_PREPARED_BY)
 *   - recomputes balanceIn / qtyOut / carryForward on manual box/label rows in the period (qtyIn kept)
 *   - removes box/label rows of auto-synced in=out reports in the period (pure mirrors)
 *   - writes an AuditLog marker; the script refuses to run twice
 * The JSON's "skus" limits the import to those SKUs (e.g. box only); every other SKU is left exactly
 * as it is, and can be imported later in its own run. The same SKU never runs twice.
 * It refuses to apply while TRANSFER_IN_STOCK_OUT_FROM is not the day after --json's endDate (the
 * daily form would count the same Transfer In again), or while any balance goes negative unless
 * --allow-negative is given.
 */

import "dotenv/config"
import fs from "fs"
import path from "path"
import ExcelJS from "exceljs"
import { prisma } from "../src/lib/prisma"
import { findSku, sectionRank, skuRank } from "../src/lib/warehouse/rawMaterialSkus"
import { TRANSFER_IN_STOCK_OUT_FROM } from "../src/lib/warehouse/transferInStockOut"
import { getBatchAnchors } from "../src/lib/warehouse/withdrawalService"
import { loadCarryForwardBefore, loadLedgerTransferOuts, loadManualLedgerRows } from "../src/lib/warehouse/drmLedgerData"
import {
  LEDGER_PREPARED_BY,
  computeLedger,
  ledgerKey,
  ledgerRowRemarks,
  ledgerSkus,
  looseBatch,
  validateLedgerJson,
  type LedgerJson,
} from "../src/lib/warehouse/drmLedgerImport"

const AUDIT_ACTION = "DRM ledger import box/label (script)"

const arg = (name: string) => {
  const i = process.argv.indexOf(name)
  return i > -1 ? process.argv[i + 1] : undefined
}
const flag = (name: string) => process.argv.includes(name)
const dayAfter = (d: string) => new Date(new Date(`${d}T00:00:00.000Z`).getTime() + 86_400_000).toISOString().split("T")[0]
const dmy = (iso: string) => iso.split("-").reverse().join("/")
const toDbDate = (d: string) => new Date(`${d}T00:00:00.000Z`)
/** 23:59:59 Malaysia time on day d. */
const endOfMalaysiaDay = (d: string) => new Date(`${d}T15:59:59.000Z`)

async function main() {
  const jsonPath = arg("--json")
  if (!jsonPath) throw new Error("Guna --json <fail>.json")
  const apply = flag("--apply")
  const { data: json, errors } = validateLedgerJson(JSON.parse(fs.readFileSync(jsonPath, "utf8")))
  if (!json) {
    console.error(`JSON tidak sah:\n${errors.map(e => `  - ${e}`).join("\n")}`)
    process.exitCode = 1
    return
  }
  const { openingDate: from, endDate: to } = json
  const skus = ledgerSkus(json)
  const inScope = (sku: string) => skus.includes(sku)
  console.log(`\n=== Import DO supplier ${dmy(from)} hingga ${dmy(to)} [${apply ? "APPLY" : "DRY RUN"}] ===`)
  console.log(`SKU: ${skus.join(", ")}\n`)

  // One run per SKU: a run's SKUs are kept in its marker ("SKUs a,b"); a marker without them covered all.
  const previousRuns = await prisma.auditLog.findMany({ where: { action: AUDIT_ACTION }, select: { createdAt: true, details: true } })
  for (const run of previousRuns) {
    const done = run.details?.match(/SKUs ([^.]+)\./)?.[1].split(",").map(s => s.trim()) ?? [...ledgerSkus({})]
    const overlap = skus.filter(s => done.includes(s))
    if (overlap.length > 0) {
      console.log(`${overlap.join(", ")} sudah di-import pada ${run.createdAt.toISOString()} (${run.details}). Tidak dijalankan lagi.`)
      return
    }
  }

  const cutoverOk = TRANSFER_IN_STOCK_OUT_FROM === dayAfter(to)
  if (!cutoverOk) {
    console.log(
      `AMARAN: TRANSFER_IN_STOCK_OUT_FROM = ${TRANSFER_IN_STOCK_OUT_FROM}, sepatutnya ${dayAfter(to)} (sehari lepas endDate). ` +
        `Kemaskini dan deploy dulu sebelum --apply.\n`
    )
  }

  const [manualRows, transferOuts, syncedReports, cfBefore] = await Promise.all([
    loadManualLedgerRows(from, to, inScope),
    loadLedgerTransferOuts(from, to, inScope),
    prisma.warehouseRawMaterialReport.findMany({
      where: { sourceTransferInId: { not: null }, date: { gte: toDbDate(from), lte: toDbDate(to) } },
      select: { id: true, date: true, sequence: true, items: { select: { id: true, sku: true, batchNo: true, qtyIn: true, qtyOut: true } } },
    }),
    loadCarryForwardBefore(from, inScope),
  ])

  // A batch with a DRM balance before the period that the warehouse left out of the opening sheet
  // opens at 0. Without a row saying so, its old balance would stay the live anchor.
  const listed = new Set(json.opening.map(o => ledgerKey(o.sku, o.batchNo)))
  const zeroed = [...cfBefore].filter(([key, cf]) => cf !== 0 && !listed.has(key))
  for (const [key] of zeroed) {
    const [sku, ...rest] = key.split("|")
    json.opening.push({ sku, batchNo: rest.join("|"), qty: 0, remarks: "Tiada dalam Baki Awal" })
  }

  const result = computeLedger({ json, manualRows, transferOuts })

  // ---- Checks -----------------------------------------------------------------------------------
  const ledgerRowCount = result.days.reduce((s, d) => s + d.rows.length, 0)
  console.log(`Baki awal: ${json.opening.length} batch · DO supplier: ${json.receipts.length} baris · Transfer In: ${transferOuts.length} baris`)
  console.log(`Borang ledger akan dibuat: ${result.days.length} hari, ${ledgerRowCount} baris`)
  console.log(`Batch ada baki DRM sebelum ${dmy(from)} tapi tiada dalam Baki Awal (dibuka pada 0): ${zeroed.length}`)
  for (const [key, cf] of zeroed) console.log(`    - ${key} (baki lama ${cf})`)
  console.log(`Baris DRM manual kotak/label dalam tempoh: ${manualRows.length} (berubah: ${result.manualUpdates.length})`)

  const syncedBoxItems = syncedReports.flatMap(r =>
    r.items.filter(i => inScope(i.sku)).map(i => ({ reportId: r.id, itemId: i.id }))
  )
  const emptiedSynced = syncedReports
    .filter(r => r.items.length > 0 && r.items.every(i => inScope(i.sku)))
    .map(r => r.id)
  console.log(`Baris kotak/label auto-sync (in=out) dibuang: ${syncedBoxItems.length} (borang kosong dipadam: ${emptiedSynced.length})`)

  console.log(`\n[1] Baris DO di-skip sebab sama dengan Stock In borang DRM manual: ${result.dedupedReceipts.length}`)
  for (const r of result.dedupedReceipts) console.log(`    - ${dmy(r.date)} ${r.doNumber} ${r.sku} ${r.batchNo} ${r.qty}`)

  // Near-misses: a DO batch that only matches a Transfer In batch once spelling is ignored.
  const exactKeys = new Set([
    ...transferOuts.map(t => ledgerKey(t.sku, t.batchNo)),
    ...json.opening.map(o => ledgerKey(o.sku, o.batchNo)),
    ...manualRows.map(m => ledgerKey(m.sku, m.batchNo)),
  ])
  const looseToExact = new Map<string, Set<string>>()
  for (const t of transferOuts) {
    const k = `${t.sku}|${looseBatch(t.batchNo)}`
    if (!looseToExact.has(k)) looseToExact.set(k, new Set())
    looseToExact.get(k)!.add(t.batchNo)
  }
  const nearMisses = new Map<string, string[]>()
  for (const r of [...json.receipts, ...json.opening]) {
    if (exactKeys.has(ledgerKey(r.sku, r.batchNo))) continue
    const candidates = looseToExact.get(`${r.sku}|${looseBatch(r.batchNo)}`)
    if (candidates) nearMisses.set(ledgerKey(r.sku, r.batchNo), [...candidates])
  }
  console.log(`\n[2] Batch DO yang ejaan lain sikit daripada batch Transfer In (betulkan dalam Excel): ${nearMisses.size}`)
  for (const [k, c] of nearMisses) console.log(`    - ${k}  ≈ Transfer In: ${c.join(", ")}`)

  const noTi = [...new Set(json.receipts.map(r => ledgerKey(r.sku, r.batchNo)))].filter(
    k => !transferOuts.some(t => ledgerKey(t.sku, t.batchNo) === k) && !nearMisses.has(k)
  )
  console.log(`\n[3] Batch DO yang belum pernah keluar melalui Transfer In (mungkin masih dalam stok): ${noTi.length}`)
  for (const k of noTi.slice(0, 30)) console.log(`    - ${k}`)
  if (noTi.length > 30) console.log(`    ... +${noTi.length - 30} lagi`)

  // Same batch, day and quantity on a staff Transfer In and a system one: probably keyed twice.
  const sysKeys = new Map<string, string>()
  for (const t of transferOuts) if (t.source !== "MANUAL") sysKeys.set(`${t.date}|${ledgerKey(t.sku, t.batchNo)}|${t.qty}`, t.doNumber)
  const dupes = transferOuts.filter(t => t.source === "MANUAL" && sysKeys.has(`${t.date}|${ledgerKey(t.sku, t.batchNo)}|${t.qty}`))
  console.log(`\n[4] Transfer In staff yang mungkin duplicate dengan DO sistem (WH/WD): ${dupes.length}`)
  for (const t of dupes) {
    console.log(`    - ${dmy(t.date)} ${t.sku} ${t.batchNo} ${t.qty}: ${t.doNumber} = ${sysKeys.get(`${t.date}|${ledgerKey(t.sku, t.batchNo)}|${t.qty}`)}`)
  }

  const firstNeg = new Map<string, { date: string; carryForward: number }>()
  for (const n of result.negatives) if (!firstNeg.has(n.key)) firstNeg.set(n.key, n)
  console.log(`\n[5] Batch yang baki jadi NEGATIF (Transfer In lebih dari DO + baki awal): ${firstNeg.size}`)
  console.table(
    [...firstNeg.entries()].map(([key, n]) => ({ batch: key, "mula negatif": dmy(n.date), baki: n.carryForward, "baki akhir": result.closing.get(key) }))
  )

  // ---- Preview workbook -------------------------------------------------------------------------
  const preview = arg("--preview") || jsonPath.replace(/\.json$/i, "") + "-preview.xlsx"
  await writePreview(preview, json, result, manualRows)
  console.log(`\nPreview: ${preview}`)

  if (!apply) {
    console.log(`\nDRY RUN sahaja. Tiada apa-apa ditulis.\n`)
    return
  }

  // ---- Apply ------------------------------------------------------------------------------------
  if (!cutoverOk) throw new Error(`Tidak apply: TRANSFER_IN_STOCK_OUT_FROM mesti ${dayAfter(to)} dan sudah deploy.`)
  if (firstNeg.size > 0 && !flag("--allow-negative")) {
    throw new Error(`Tidak apply: ${firstNeg.size} batch negatif. Betulkan Excel (DO / baki awal) atau guna --allow-negative.`)
  }

  const backup = {
    createdAt: new Date().toISOString(),
    json: path.basename(jsonPath),
    syncedReports: syncedReports.filter(r => syncedBoxItems.some(s => s.reportId === r.id)),
    manualRowsBefore: manualRows.filter(m => result.manualUpdates.some(u => u.itemId === m.itemId)),
  }
  fs.mkdirSync("backups", { recursive: true })
  const backupFile = path.join("backups", `drm-ledger-import-pre-apply-${new Date().toISOString().replace(/[:.]/g, "-")}.json`)
  fs.writeFileSync(backupFile, JSON.stringify(backup, null, 2))
  console.log(`\nBackup: ${backupFile}`)

  // createdAt drives getBatchAnchors, so it must climb in chain order: never before a manual report
  // that precedes the ledger row in the chain, never in the future.
  const now = Date.now()
  const manualCreatedByDate = new Map<string, number>()
  for (const m of manualRows) {
    manualCreatedByDate.set(m.date, Math.max(manualCreatedByDate.get(m.date) || 0, m.createdAt.getTime()))
  }
  let prev = 0
  let latestManualSoFar = 0
  const plannedAt = new Map<string, Date>()
  const allDates = [...new Set([...result.days.map(d => d.date), ...manualCreatedByDate.keys()])].sort()
  for (const date of allDates) {
    latestManualSoFar = Math.max(latestManualSoFar, manualCreatedByDate.get(date) || 0)
    if (!result.days.some(d => d.date === date)) continue
    const at = Math.max(Math.min(endOfMalaysiaDay(date).getTime(), now - 60_000), latestManualSoFar + 1000, prev + 1000)
    plannedAt.set(date, new Date(at))
    prev = at
  }

  await prisma.$transaction(
    async tx => {
      if (syncedBoxItems.length) await tx.warehouseRawMaterialItem.deleteMany({ where: { id: { in: syncedBoxItems.map(s => s.itemId) } } })
      if (emptiedSynced.length) await tx.warehouseRawMaterialReport.deleteMany({ where: { id: { in: emptiedSynced } } })

      for (const u of result.manualUpdates) {
        await tx.warehouseRawMaterialItem.update({ where: { id: u.itemId }, data: u.next })
      }

      for (const day of result.days) {
        const last = await tx.warehouseRawMaterialReport.findFirst({
          where: { date: toDbDate(day.date) },
          orderBy: { sequence: "desc" },
          select: { sequence: true },
        })
        const dos = [...new Set(day.rows.flatMap(r => r.doNumbers))]
        await tx.warehouseRawMaterialReport.create({
          data: {
            date: toDbDate(day.date),
            time: "23:59",
            shift: "PM",
            sequence: (last?.sequence || 0) + 1,
            preparedBy: LEDGER_PREPARED_BY,
            remarks:
              `Kotak & label dikira semula ikut tarikh (import ${json.source || path.basename(jsonPath)}).` +
              (dos.length ? ` DO supplier: ${dos.join(", ")}`.slice(0, 900) : ""),
            status: "ACTIVE",
            createdAt: plannedAt.get(day.date)!,
            items: {
              create: day.rows
                .sort((a, b) => skuRank(a.sku) - skuRank(b.sku) || a.batchNo.localeCompare(b.batchNo))
                .map(r => {
                  const sku = findSku(r.sku)!
                  return {
                    sku: sku.key,
                    category: sku.category,
                    mult: sku.mult,
                    batchNo: r.batchNo,
                    balanceIn: r.balanceIn,
                    qtyIn: r.qtyIn,
                    qtyOut: r.qtyOut,
                    carryForward: r.carryForward,
                    remarks: ledgerRowRemarks(r, day.date === json.openingDate && json.opening.some(o => ledgerKey(o.sku, o.batchNo) === ledgerKey(r.sku, r.batchNo))),
                  }
                }),
            },
          },
        })
      }

      await tx.auditLog.create({
        data: {
          userName: "System (script)",
          action: AUDIT_ACTION,
          details:
            `${from}..${to}, ${result.days.length} ledger reports, ${result.manualUpdates.length} manual rows recomputed, ` +
            `${syncedBoxItems.length} synced rows removed. SKUs ${skus.join(",")}. Source ${json.source}. Backup ${path.basename(backupFile)}`,
        },
      })
    },
    { timeout: 300_000, maxWait: 30_000 }
  )
  console.log(`\nSIAP: ${result.days.length} borang ledger dibuat, ${result.manualUpdates.length} baris manual dikira semula.`)

  // ---- Post-check: the live chain must now end on the recomputed figures --------------------------
  const anchors = await getBatchAnchors()
  const mismatch = [...result.closing].filter(([key, cf]) => {
    const a = anchors.get(key)
    return a ? a.carryForward !== cf : cf !== 0
  })
  console.log(
    mismatch.length === 0
      ? "Semakan anchor: OK, baki setiap batch dalam sistem sama dengan kiraan import."
      : `Semakan anchor: ${mismatch.length} batch TIDAK sama: ${mismatch.slice(0, 10).map(([k, cf]) => `${k} import ${cf} / sistem ${anchors.get(k)?.carryForward}`).join("; ")}`
  )
}

async function writePreview(
  file: string,
  json: LedgerJson,
  result: ReturnType<typeof computeLedger>,
  manualRows: Awaited<ReturnType<typeof loadManualLedgerRows>>
) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet("Preview DRM")
  ws.columns = [{ width: 34 }, { width: 16 }, { width: 14 }, { width: 14 }, { width: 16 }, { width: 60 }]
  const updates = new Map(result.manualUpdates.map(u => [u.itemId, u]))
  const thin = { style: "thin" as const }
  const border = { top: thin, left: thin, bottom: thin, right: thin }

  type Line = { section: string; sku: string; label: string; bal: number; qin: number; qout: number; cf: number; remarks: string }
  const byDate = new Map<string, Line[]>()
  const push = (date: string, l: Line) => {
    if (!byDate.has(date)) byDate.set(date, [])
    byDate.get(date)!.push(l)
  }
  for (const m of manualRows) {
    const u = updates.get(m.itemId)
    const next = u?.next ?? { balanceIn: m.balanceIn, qtyOut: m.qtyOut, carryForward: m.carryForward }
    const sku = findSku(m.sku)!
    push(m.date, {
      section: sku.section, sku: m.sku, label: `(${sku.label}) ${m.batchNo}`,
      bal: next.balanceIn, qin: m.qtyIn, qout: next.qtyOut, cf: next.carryForward,
      remarks: `Borang manual ${m.reportLabel}`,
    })
  }
  for (const d of result.days) {
    for (const r of d.rows) {
      const sku = findSku(r.sku)!
      push(d.date, {
        section: sku.section, sku: r.sku, label: `(${sku.label}) ${r.batchNo}`,
        bal: r.balanceIn, qin: r.qtyIn, qout: r.qtyOut, cf: r.carryForward,
        remarks: ledgerRowRemarks(r, false) || "",
      })
    }
  }

  for (const date of [...byDate.keys()].sort()) {
    ws.addRow([dmy(date)]).font = { bold: true, size: 13 }
    const lines = byDate.get(date)!.sort((a, b) => sectionRank(a.section) - sectionRank(b.section) || skuRank(a.sku) - skuRank(b.sku))
    let section = ""
    for (const l of lines) {
      if (l.section !== section) {
        section = l.section
        const h = ws.addRow([section, "BALANCE IN WARE HOUSE", "QUANTITY STOCK IN", "QUANTITY STOCK OUT", "BALANCE CARRY FORWARD", "REMARKS"])
        h.font = { bold: true }
        h.eachCell(c => {
          c.border = border
          c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } }
        })
      }
      const row = ws.addRow([l.label, l.bal, l.qin || null, l.qout || null, l.cf, l.remarks])
      row.eachCell({ includeEmpty: true }, (c, col) => {
        c.border = border
        if (col >= 2 && col <= 5) c.numFmt = "#,##0"
      })
      row.getCell(3).font = { color: { argb: "FF047857" }, bold: true }
      row.getCell(4).font = { color: { argb: "FFB91C1C" }, bold: true }
      if (l.cf < 0) row.getCell(5).font = { color: { argb: "FFB91C1C" }, bold: true }
    }
    ws.addRow([])
  }

  const closing = wb.addWorksheet("Baki Akhir")
  closing.columns = [
    { header: "SKU", width: 16 },
    { header: "Batch No", width: 26 },
    { header: `Baki ${dmy(json.endDate)}`, width: 16 },
  ]
  closing.getRow(1).font = { bold: true }
  for (const [key, cf] of [...result.closing].sort((a, b) => skuRank(a[0].split("|")[0]) - skuRank(b[0].split("|")[0]) || a[0].localeCompare(b[0]))) {
    const [sku, ...rest] = key.split("|")
    const row = closing.addRow([sku, rest.join("|"), cf])
    row.getCell(3).numFmt = "#,##0"
    if (cf < 0) row.getCell(3).font = { color: { argb: "FFB91C1C" }, bold: true }
  }

  await wb.xlsx.writeFile(file)
}

main()
  .catch(e => {
    console.error(e.message || e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
