/**
 * Filled box/label supplier DO template (scripts/drm_ledger_template.ts) -> validated import JSON.
 *
 * Usage:
 *   npx tsx scripts/drm_ledger_excel_to_json.ts --in "<filled>.xlsx" --end YYYY-MM-DD [--from 2026-08-01] [--skus box|label|<SKU,SKU>] [--out <file>.json]
 *
 * --skus limits the import to box or label (or listed SKUs); left out, it covers both.
 *
 * --end is the last day the import covers. Every Transfer In up to and including that day is counted
 * by the import, and the daily DRM form takes over from the day after.
 *
 * Writes nothing to the database. Prints every problem it finds; no JSON is written while any remain.
 * If the warehouse's Excel strays from the template, convert it by hand into the same JSON shape
 * (see LedgerJson in src/lib/warehouse/drmLedgerImport.ts) and run it through --validate instead:
 *   npx tsx scripts/drm_ledger_excel_to_json.ts --validate <file>.json
 */

import fs from "fs"
import path from "path"
import ExcelJS from "exceljs"
import { RAW_MATERIAL_SKUS } from "../src/lib/warehouse/rawMaterialSkus"
import { validateLedgerJson, type LedgerJson } from "../src/lib/warehouse/drmLedgerImport"
import { TRANSFER_IN_STOCK_OUT_SKUS } from "../src/lib/warehouse/transferInStockOut"

const arg = (name: string) => {
  const i = process.argv.indexOf(name)
  return i > -1 ? process.argv[i + 1] : undefined
}

const pad = (n: number) => String(n).padStart(2, "0")

/** Date cell -> YYYY-MM-DD. Accepts a real date, an Excel serial, or text d/m/yyyy or yyyy-mm-dd. */
function toIsoDate(v: ExcelJS.CellValue): string {
  if (v == null || v === "") return ""
  if (v instanceof Date) return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`
  if (typeof v === "number") return toIsoDate(new Date(Math.round((v - 25569) * 86_400_000)))
  const s = String(typeof v === "object" && "text" in v ? (v as any).text : v).trim()
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s)
  if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${pad(+m[2])}-${pad(+m[1])}`
  return s
}

function text(v: ExcelJS.CellValue): string {
  if (v == null) return ""
  if (typeof v === "object") {
    if ("result" in (v as any)) return text((v as any).result)
    if ("text" in (v as any)) return String((v as any).text)
    if ("richText" in (v as any)) return (v as any).richText.map((r: any) => r.text).join("")
  }
  return String(v).trim()
}

function num(v: ExcelJS.CellValue): number | null {
  const t = text(v).replace(/,/g, "")
  if (!t) return null
  return Number(t)
}

/** Catalogue key from the dropdown value, or from the human label ("BOX 425ml x 24"). */
function skuKey(v: string): string {
  const s = v.trim()
  const byKey = RAW_MATERIAL_SKUS.find(k => k.key.toUpperCase() === s.toUpperCase())
  if (byKey) return byKey.key
  const byLabel = RAW_MATERIAL_SKUS.find(k => k.label.toUpperCase() === s.toUpperCase())
  return byLabel ? byLabel.key : s
}

function report(errors: string[]) {
  console.error(`\n${errors.length} masalah ditemui:`)
  for (const e of errors) console.error(`  - ${e}`)
  process.exitCode = 1
}

async function main() {
  const validateOnly = arg("--validate")
  if (validateOnly) {
    const { data, errors } = validateLedgerJson(JSON.parse(fs.readFileSync(validateOnly, "utf8")))
    if (!data) return report(errors)
    console.log(`OK: ${data.opening.length} baki awal, ${data.receipts.length} baris DO (${data.openingDate} hingga ${data.endDate})`)
    return
  }

  const input = arg("--in")
  const endDate = arg("--end")
  if (!input || !endDate) throw new Error('Guna --in "<fail>.xlsx" --end YYYY-MM-DD')
  const openingDate = arg("--from") || "2026-08-01"

  const wb = new ExcelJS.Workbook()
  await wb.xlsx.readFile(input)
  const openingWs = wb.getWorksheet("Baki Awal")
  const dosWs = wb.getWorksheet("DO Supplier")
  if (!openingWs || !dosWs) throw new Error("Sheet 'Baki Awal' atau 'DO Supplier' tiada. Fail ini bukan template, tukar ke JSON secara manual.")

  const json: LedgerJson = { source: path.basename(input), openingDate, endDate, opening: [], receipts: [] }
  const skusArg = arg("--skus")
  if (skusArg) {
    const prefix = skusArg.toLowerCase() === "box" ? "BOX " : skusArg.toLowerCase() === "label" ? "LABEL " : null
    json.skus = prefix ? TRANSFER_IN_STOCK_OUT_SKUS.filter(s => s.startsWith(prefix)) : skusArg.split(",").map(s => s.trim())
  }

  openingWs.eachRow((row, r) => {
    if (r === 1) return
    const qty = num(row.getCell(3).value)
    const sku = text(row.getCell(1).value)
    const batchNo = text(row.getCell(2).value)
    if (!qty || (!sku && !batchNo)) return // blank quantity = no opening balance for that batch
    json.opening.push({ sku: skuKey(sku), batchNo, qty, remarks: text(row.getCell(4).value) })
  })

  dosWs.eachRow((row, r) => {
    if (r === 1) return
    const cells = [1, 2, 3, 4, 5].map(c => text(row.getCell(c).value))
    if (cells.every(c => !c)) return
    json.receipts.push({
      date: toIsoDate(row.getCell(1).value),
      doNumber: cells[1],
      sku: skuKey(cells[2]),
      batchNo: cells[3],
      qty: num(row.getCell(5).value) ?? 0,
      remarks: text(row.getCell(6).value),
    })
  })

  const { data, errors } = validateLedgerJson(json)
  if (!data) return report(errors)

  const out = arg("--out") || path.join("backups", `drm-ledger-import-${new Date().toISOString().replace(/[:.]/g, "-")}.json`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, JSON.stringify(data, null, 2))
  console.log(`JSON: ${out}`)
  console.log(`${data.opening.length} baki awal, ${data.receipts.length} baris DO (${data.openingDate} hingga ${data.endDate})`)
}

main().catch(e => {
  console.error(e.message || e)
  process.exitCode = 1
})
