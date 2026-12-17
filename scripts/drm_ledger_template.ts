/**
 * Generates the Excel template the warehouse fills in for the backdated box/label supplier DO import.
 *
 * Usage:
 *   npx tsx scripts/drm_ledger_template.ts --out "<path>.xlsx" [--from 2026-08-01] [--to 2026-12-17]
 *
 * Read-only against the database. Sheets:
 *   Cara Isi            how to fill it in
 *   Baki Awal           opening balance per batch on --from (batches pre-listed, quantity left blank)
 *   DO Supplier         one row per batch per supplier DO received
 *   Rujukan Transfer In every box/label Transfer In in the period, for matching batch numbers
 *   Ringkasan Batch     Transfer In totals per batch
 * The filled file goes through scripts/drm_ledger_excel_to_json.ts, then scripts/drm_ledger_import.ts.
 */

import "dotenv/config"
import ExcelJS from "exceljs"
import { prisma } from "../src/lib/prisma"
import { findSku } from "../src/lib/warehouse/rawMaterialSkus"
import { TRANSFER_IN_STOCK_OUT_SKUS } from "../src/lib/warehouse/transferInStockOut"
import { loadCarryForwardBefore, loadLedgerTransferOuts, malaysiaDay } from "../src/lib/warehouse/drmLedgerData"

const arg = (name: string) => {
  const i = process.argv.indexOf(name)
  return i > -1 ? process.argv[i + 1] : undefined
}

const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F2937" } }
const REF_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } }
const SOURCE_LABEL = { MANUAL: "Transfer In staff", DRM: "DO - WH (borang DRM)", WITHDRAWAL: "DO - WD (Ambil Bahan)" }

function styleHeader(ws: ExcelJS.Worksheet) {
  const row = ws.getRow(1)
  row.font = { bold: true, color: { argb: "FFFFFFFF" } }
  row.fill = HEADER_FILL
  row.alignment = { vertical: "middle", wrapText: true }
  row.height = 30
  ws.views = [{ state: "frozen", ySplit: 1 }]
}

const dmy = (iso: string) => {
  const [y, m, d] = iso.split("-")
  return `${d}/${m}/${y}`
}

async function main() {
  const out = arg("--out")
  if (!out) throw new Error('Guna --out "<path>.xlsx"')
  const from = arg("--from") || "2026-08-01"
  const to = arg("--to") || malaysiaDay(new Date())

  const [outs, cfBefore] = await Promise.all([loadLedgerTransferOuts(from, to), loadCarryForwardBefore(from)])

  const wb = new ExcelJS.Workbook()
  wb.creator = "AIO System"

  // Hidden list for the SKU dropdowns.
  const list = wb.addWorksheet("Senarai", { state: "veryHidden" })
  TRANSFER_IN_STOCK_OUT_SKUS.forEach((s, i) => (list.getCell(`A${i + 1}`).value = s))
  const skuRange = `Senarai!$A$1:$A$${TRANSFER_IN_STOCK_OUT_SKUS.length}`
  const skuValidation: ExcelJS.DataValidation = {
    type: "list",
    allowBlank: true,
    formulae: [skuRange],
    showErrorMessage: true,
    errorTitle: "SKU tidak sah",
    error: "Pilih SKU dari senarai.",
  }

  // --- Cara Isi --------------------------------------------------------------------------------
  const guide = wb.addWorksheet("Cara Isi")
  guide.getColumn(1).width = 110
  const lines = [
    "TEMPLATE DO SUPPLIER — KOTAK & LABEL (Daily Raw Material Warehouse)",
    "",
    `Tempoh: ${dmy(from)} hingga ${dmy(to)}.`,
    "Sistem akan kira semula setiap hari, ikut no. batch:",
    "   Balance In (hari ini) = Carry Forward semalam",
    "   Stock In  = DO supplier dalam sheet 'DO Supplier'",
    "   Stock Out = Transfer In staff production (auto, tak perlu isi)",
    "   Carry Forward = Balance In + Stock In − Stock Out",
    "",
    "1. Sheet 'Baki Awal': isi kolum Kuantiti dengan baki setiap batch dalam warehouse pada " + dmy(from) + ".",
    "   Batch dah disenaraikan. Kosongkan Kuantiti kalau batch tu tiada / 0. Boleh tambah baris batch lain.",
    "2. Sheet 'DO Supplier': satu baris untuk setiap batch dalam setiap DO supplier yang diterima.",
    "   Tarikh Terima = tarikh barang sampai (boleh backdated). SKU pilih dari dropdown.",
    "3. No. batch MESTI sama ejaan dengan batch yang staff guna dalam Transfer In (rujuk sheet 'Rujukan Transfer In').",
    "   Contoh: kalau Transfer In tulis 100826-42524, DO pun tulis 100826-42524.",
    "4. Unit: KOTAK = PCS, LABEL = ROLL. Nombor bulat sahaja.",
    "5. Label 425 vs 800 ikut SKU (LABEL 425ml / LABEL 800ml); batch label macam 4STDF-111126 / 8STDB-011226.",
    "",
    "Contoh: batch 100826-42524 (BOX 425x24)",
    "   10/8/2026 DO supplier 10,800  → Stock In 10,800, Transfer In 2,700 → Carry Forward 8,100",
    "   11/8/2026 tiada DO            → Balance In 8,100, Transfer In 1,800 → Carry Forward 6,300",
    "   (Dalam sheet 'DO Supplier', cuma tulis satu baris: 10/8/2026, DO, BOX 425x24, 100826-42524, 10800.)",
    "",
    "Jangan ubah nama sheet atau tajuk kolum. Jangan key in kotak/label dalam borang DRM sehingga import siap.",
  ]
  lines.forEach((l, i) => {
    const c = guide.getCell(`A${i + 1}`)
    c.value = l
    if (i === 0) c.font = { bold: true, size: 14 }
  })

  // --- Baki Awal -------------------------------------------------------------------------------
  const opening = wb.addWorksheet("Baki Awal")
  opening.columns = [
    { header: "SKU", key: "sku", width: 16 },
    { header: "Batch No", key: "batchNo", width: 24 },
    { header: `Kuantiti (baki ${dmy(from)})`, key: "qty", width: 18 },
    { header: "Remarks", key: "remarks", width: 28 },
    { header: "Rujukan: baki DRM sebelum " + dmy(from), key: "drm", width: 20 },
    { header: "Rujukan: Transfer In pertama", key: "firstTi", width: 18 },
    { header: "Rujukan: jumlah Transfer In dalam tempoh", key: "tiTotal", width: 20 },
  ]
  styleHeader(opening)

  const perBatch = new Map<string, { sku: string; batchNo: string; total: number; first: string; last: string; count: number }>()
  for (const o of outs) {
    const key = `${o.sku}|${o.batchNo}`
    const e = perBatch.get(key)
    if (e) {
      e.total += o.qty
      e.count++
      if (o.date < e.first) e.first = o.date
      if (o.date > e.last) e.last = o.date
    } else {
      perBatch.set(key, { sku: o.sku, batchNo: o.batchNo, total: o.qty, first: o.date, last: o.date, count: 1 })
    }
  }

  // Pre-list: batches with a DRM balance before the period, and batches first taken in its first month.
  const firstMonthEnd = `${from.slice(0, 7)}-31`
  const openingKeys = new Set<string>()
  for (const [key, cf] of cfBefore) if (cf > 0) openingKeys.add(key)
  for (const [key, e] of perBatch) if (e.first <= firstMonthEnd) openingKeys.add(key)
  const skuOrder = (k: string) => TRANSFER_IN_STOCK_OUT_SKUS.indexOf(k.split("|")[0])
  for (const key of [...openingKeys].sort((a, b) => skuOrder(a) - skuOrder(b) || a.localeCompare(b))) {
    const [sku, ...rest] = key.split("|")
    const e = perBatch.get(key)
    const row = opening.addRow({
      sku,
      batchNo: rest.join("|"),
      qty: null,
      remarks: "",
      drm: cfBefore.get(key) ?? null,
      firstTi: e ? dmy(e.first) : null,
      tiTotal: e?.total ?? null,
    })
    for (const col of [5, 6, 7]) row.getCell(col).fill = REF_FILL
  }
  const openingRows = Math.max(opening.rowCount + 100, 300) // fixed first: getCell below grows rowCount
  for (let r = 2; r <= openingRows; r++) {
    opening.getCell(`A${r}`).dataValidation = skuValidation
    opening.getCell(`C${r}`).numFmt = "#,##0"
  }

  // --- DO Supplier -----------------------------------------------------------------------------
  const dos = wb.addWorksheet("DO Supplier")
  dos.columns = [
    { header: "Tarikh Terima", key: "date", width: 14 },
    { header: "No DO Supplier", key: "doNumber", width: 20 },
    { header: "SKU", key: "sku", width: 16 },
    { header: "Batch No", key: "batchNo", width: 24 },
    { header: "Kuantiti (PCS / ROLL)", key: "qty", width: 16 },
    { header: "Remarks", key: "remarks", width: 30 },
  ]
  styleHeader(dos)
  for (let r = 2; r <= 2000; r++) {
    dos.getCell(`A${r}`).numFmt = "dd/mm/yyyy"
    dos.getCell(`A${r}`).dataValidation = {
      type: "date",
      operator: "between",
      allowBlank: true,
      formulae: [new Date(`${from}T00:00:00Z`), new Date(`${to}T00:00:00Z`)],
      showErrorMessage: true,
      errorTitle: "Tarikh di luar tempoh",
      error: `Tarikh mesti antara ${dmy(from)} dan ${dmy(to)}.`,
    }
    dos.getCell(`C${r}`).dataValidation = skuValidation
    dos.getCell(`E${r}`).numFmt = "#,##0"
  }

  // --- Rujukan Transfer In ---------------------------------------------------------------------
  const ref = wb.addWorksheet("Rujukan Transfer In")
  ref.columns = [
    { header: "Tarikh", key: "date", width: 12 },
    { header: "No DO (Transfer In)", key: "doNumber", width: 22 },
    { header: "Sumber", key: "source", width: 22 },
    { header: "SKU", key: "sku", width: 16 },
    { header: "Batch No", key: "batchNo", width: 24 },
    { header: "Kuantiti", key: "qty", width: 12 },
    { header: "Unit", key: "unit", width: 8 },
  ]
  styleHeader(ref)
  for (const o of outs) {
    ref.addRow({
      date: dmy(o.date),
      doNumber: o.doNumber,
      source: SOURCE_LABEL[o.source],
      sku: o.sku,
      batchNo: o.batchNo,
      qty: o.qty,
      unit: findSku(o.sku)?.unit === "ROLL" ? "ROLL" : "PCS",
    }).getCell(6).numFmt = "#,##0"
  }
  ref.autoFilter = { from: "A1", to: "G1" }

  // --- Ringkasan Batch -------------------------------------------------------------------------
  const sum = wb.addWorksheet("Ringkasan Batch")
  sum.columns = [
    { header: "SKU", key: "sku", width: 16 },
    { header: "Batch No", key: "batchNo", width: 24 },
    { header: "Jumlah Transfer In", key: "total", width: 18 },
    { header: "Bil. Transfer In", key: "count", width: 14 },
    { header: "Pertama", key: "first", width: 12 },
    { header: "Terakhir", key: "last", width: 12 },
  ]
  styleHeader(sum)
  for (const e of [...perBatch.values()].sort(
    (a, b) => skuOrder(`${a.sku}|`) - skuOrder(`${b.sku}|`) || a.first.localeCompare(b.first) || a.batchNo.localeCompare(b.batchNo)
  )) {
    sum.addRow({ ...e, first: dmy(e.first), last: dmy(e.last) }).getCell(3).numFmt = "#,##0"
  }
  sum.autoFilter = { from: "A1", to: "F1" }

  await wb.xlsx.writeFile(out)
  console.log(`Template: ${out}`)
  console.log(`Tempoh ${from} hingga ${to} · Transfer In kotak/label: ${outs.length} baris, ${perBatch.size} batch · Baki Awal disenaraikan: ${openingKeys.size} batch`)
}

main()
  .catch(e => {
    console.error(e)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
