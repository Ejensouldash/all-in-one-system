import { findSku } from "./rawMaterialSkus"
import { validateBatchNo } from "./batchFormat"
import { TRANSFER_IN_STOCK_OUT_SKUS, drmBatchNoForTransferItem } from "./transferInStockOut"

/**
 * Backdated supplier DO import for carton box and label — Daily Raw Material (Warehouse).
 *
 * Boxes and labels arrive in bulk and are received against the supplier DO, but many DOs were never
 * keyed in, so the Transfer In stock out drove balances negative. The warehouse lists every supplier
 * DO (backdated) in Excel; that Excel is turned into the JSON below and replayed day by day:
 *
 *   balanceIn (day D) = carryForward (day D−1), opening balance on the first day
 *   qtyIn             = supplier DO from the import + qtyIn already on manual DRM rows (kept)
 *   qtyOut            = every box/label Transfer In received on D (manual, DO - WH, DO - WD)
 *
 * Every earlier stock out (a DRM qtyOut, an Ambil Bahan withdrawal) also minted a Transfer In, so the
 * Transfer In table is the one source of stock out that cannot double count.
 *
 * Pure: no database access, so the scripts and the checks share exactly one implementation.
 */

export const LEDGER_PREPARED_BY = "Import DO Supplier (Ledger)"

export type LedgerOpeningRow = { sku: string; batchNo: string; qty: number; remarks?: string }
export type LedgerReceiptRow = {
  date: string
  doNumber: string
  sku: string
  batchNo: string
  qty: number
  remarks?: string
}
export type LedgerJson = {
  source: string
  openingDate: string
  endDate: string
  opening: LedgerOpeningRow[]
  receipts: LedgerReceiptRow[]
  /**
   * SKUs this import recomputes; left out = every box/label SKU. Other SKUs are not touched at all
   * (their Transfer In, manual rows and synced rows stay as they are), so labels can be imported
   * later from their own Excel.
   */
  skus?: string[]
}

/** The SKUs an import covers (validated JSON). */
export const ledgerSkus = (json: Pick<LedgerJson, "skus">): string[] =>
  json.skus && json.skus.length > 0 ? json.skus : [...TRANSFER_IN_STOCK_OUT_SKUS]

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

export const ledgerKey = (sku: string, batchNo: string) => `${sku}|${batchNo}`

/** Spelling-insensitive key, only to point out near-misses ("8-STDB-301126" vs "8STDB-301126"). */
export const looseBatch = (batchNo: string) => (batchNo || "").toUpperCase().replace(/[\s\-_.]/g, "")

/**
 * Validates and normalises the import JSON. SKUs must be box/label catalogue keys, batches are
 * normalised exactly as Transfer In batches are (so they meet on the same key), dates must fall in
 * [openingDate, endDate]. Returns every problem at once rather than stopping at the first.
 */
export function validateLedgerJson(raw: unknown): { data: LedgerJson | null; errors: string[] } {
  const errors: string[] = []
  const j = raw as Partial<LedgerJson> | null
  if (!j || typeof j !== "object") return { data: null, errors: ["JSON kosong atau tidak sah"] }

  if (!ISO_DATE.test(j.openingDate || "")) errors.push(`openingDate tidak sah: ${j.openingDate}`)
  if (!ISO_DATE.test(j.endDate || "")) errors.push(`endDate tidak sah: ${j.endDate}`)
  if (j.openingDate && j.endDate && j.endDate < j.openingDate) errors.push("endDate sebelum openingDate")

  let skus: string[] | undefined
  if (j.skus !== undefined) {
    if (!Array.isArray(j.skus) || j.skus.length === 0) errors.push("skus mesti senarai SKU (atau buang untuk semua kotak/label)")
    else {
      skus = [...new Set(j.skus.map(s => String(s).trim()))]
      for (const s of skus) {
        if (!TRANSFER_IN_STOCK_OUT_SKUS.includes(s)) errors.push(`skus: "${s}" bukan kotak/label`)
      }
    }
  }
  const scope = skus ?? TRANSFER_IN_STOCK_OUT_SKUS

  const normSku = (sku: unknown, at: string) => {
    const key = String(sku || "").trim()
    if (!TRANSFER_IN_STOCK_OUT_SKUS.includes(key)) {
      errors.push(`${at}: SKU "${key}" bukan kotak/label. Guna salah satu: ${TRANSFER_IN_STOCK_OUT_SKUS.join(", ")}`)
      return null
    }
    if (!scope.includes(key)) {
      errors.push(`${at}: SKU "${key}" bukan dalam skop import ini (${scope.join(", ")})`)
      return null
    }
    return findSku(key)!
  }
  const normBatch = (batchNo: unknown, category: string, at: string) => {
    const b = drmBatchNoForTransferItem(String(batchNo ?? "").trim(), category)
    const err = validateBatchNo(b === "-" ? "" : b, category)
    if (err) errors.push(`${at}: ${err}`)
    return b
  }
  const normQty = (qty: unknown, at: string) => {
    const n = Number(qty)
    if (!Number.isFinite(n) || n <= 0) errors.push(`${at}: kuantiti mesti lebih dari 0 (dapat "${qty}")`)
    else if (!Number.isInteger(n)) errors.push(`${at}: kuantiti mesti nombor bulat (dapat ${n})`)
    return n
  }

  const opening: LedgerOpeningRow[] = []
  const seenOpening = new Set<string>()
  for (const [i, r] of (j.opening || []).entries()) {
    const at = `Baki Awal baris ${i + 1}`
    const sku = normSku(r?.sku, at)
    if (!sku) continue
    const batchNo = normBatch(r?.batchNo, sku.category, at)
    const qty = normQty(r?.qty, at)
    const key = ledgerKey(sku.key, batchNo)
    if (seenOpening.has(key)) errors.push(`${at}: ${sku.key} batch ${batchNo} berulang dalam Baki Awal`)
    seenOpening.add(key)
    opening.push({ sku: sku.key, batchNo, qty, remarks: (r?.remarks || "").trim() || undefined })
  }

  const receipts: LedgerReceiptRow[] = []
  for (const [i, r] of (j.receipts || []).entries()) {
    const at = `DO Supplier baris ${i + 1}`
    const date = String(r?.date || "")
    if (!ISO_DATE.test(date)) errors.push(`${at}: tarikh tidak sah "${date}" (guna YYYY-MM-DD)`)
    else if ((j.openingDate && date < j.openingDate) || (j.endDate && date > j.endDate)) {
      errors.push(`${at}: tarikh ${date} di luar tempoh ${j.openingDate} hingga ${j.endDate}`)
    }
    const doNumber = String(r?.doNumber || "").trim()
    if (!doNumber) errors.push(`${at}: No DO wajib diisi`)
    const sku = normSku(r?.sku, at)
    if (!sku) continue
    const batchNo = normBatch(r?.batchNo, sku.category, at)
    const qty = normQty(r?.qty, at)
    receipts.push({ date, doNumber, sku: sku.key, batchNo, qty, remarks: (r?.remarks || "").trim() || undefined })
  }

  if (errors.length > 0) return { data: null, errors }
  return {
    data: {
      source: String(j.source || ""),
      openingDate: j.openingDate!,
      endDate: j.endDate!,
      opening,
      receipts: receipts.sort((a, b) => a.date.localeCompare(b.date)),
      ...(skus ? { skus } : {}),
    },
    errors,
  }
}

// ---------------------------------------------------------------------------------------------
// Ledger
// ---------------------------------------------------------------------------------------------

/** An existing box/label row on a manual DRM report inside the period. Kept; only its derived figures change. */
export type ManualLedgerRow = {
  itemId: string
  reportId: string
  reportLabel: string
  date: string
  createdAt: Date
  sku: string
  batchNo: string
  qtyIn: number
  balanceIn: number
  qtyOut: number
  carryForward: number
}

/** A box/label Transfer In line, already resolved to its DRM SKU and batch. */
export type LedgerTransferOut = {
  date: string
  sku: string
  batchNo: string
  qty: number
  doNumber: string
  source: "MANUAL" | "DRM" | "WITHDRAWAL"
}

export type LedgerRow = {
  sku: string
  batchNo: string
  balanceIn: number
  qtyIn: number
  qtyOut: number
  carryForward: number
  doNumbers: string[]
  transferInDos: string[]
}

export type LedgerDay = { date: string; rows: LedgerRow[] }

export type ManualRowUpdate = {
  itemId: string
  reportLabel: string
  sku: string
  batchNo: string
  old: { balanceIn: number; qtyOut: number; carryForward: number }
  next: { balanceIn: number; qtyOut: number; carryForward: number }
}

export type LedgerResult = {
  days: LedgerDay[]
  manualUpdates: ManualRowUpdate[]
  /** Excel rows that repeat a qtyIn already on a manual DRM row (date + SKU + batch + qty). */
  dedupedReceipts: LedgerReceiptRow[]
  /** Every point where a batch's balance went below zero. */
  negatives: { date: string; key: string; carryForward: number }[]
  /** Final carry forward per batch at endDate. */
  closing: Map<string, number>
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Replays the period day by day. Within a day, manual rows come first (in createdAt order) and the
 * ledger row last; the ledger row carries that day's import qtyIn and the whole day's Transfer In
 * qtyOut, so a manual row's qtyOut becomes 0. The first day's ledger row also lists every opening
 * balance, so the starting figures appear on paper.
 */
export function computeLedger(input: {
  json: LedgerJson
  manualRows: ManualLedgerRow[]
  transferOuts: LedgerTransferOut[]
}): LedgerResult {
  const { json } = input

  // Dedupe import rows against qtyIn already typed on manual rows, one-to-one.
  const manualInPool = input.manualRows
    .filter(m => m.qtyIn > 0)
    .map(m => ({ k: `${m.date}|${ledgerKey(m.sku, m.batchNo)}|${m.qtyIn}`, used: false }))
  const dedupedReceipts: LedgerReceiptRow[] = []
  const receipts: LedgerReceiptRow[] = []
  for (const r of json.receipts) {
    const match = manualInPool.find(p => !p.used && p.k === `${r.date}|${ledgerKey(r.sku, r.batchNo)}|${r.qty}`)
    if (match) {
      match.used = true
      dedupedReceipts.push(r)
    } else {
      receipts.push(r)
    }
  }

  const inside = (d: string) => d >= json.openingDate && d <= json.endDate
  const byDay = <T extends { date: string }>(rows: T[]) => {
    const m = new Map<string, T[]>()
    for (const r of rows) {
      if (!inside(r.date)) continue
      if (!m.has(r.date)) m.set(r.date, [])
      m.get(r.date)!.push(r)
    }
    return m
  }
  const receiptsByDay = byDay(receipts)
  const outsByDay = byDay(input.transferOuts)
  const manualByDay = byDay(input.manualRows)
  for (const rows of manualByDay.values()) rows.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())

  const dates = [...new Set([json.openingDate, ...receiptsByDay.keys(), ...outsByDay.keys(), ...manualByDay.keys()])].sort()

  const running = new Map<string, number>()
  for (const o of json.opening) running.set(ledgerKey(o.sku, o.batchNo), o.qty)

  const days: LedgerDay[] = []
  const manualUpdates: ManualRowUpdate[] = []
  const negatives: LedgerResult["negatives"] = []

  for (const date of dates) {
    for (const m of manualByDay.get(date) || []) {
      const key = ledgerKey(m.sku, m.batchNo)
      const balanceIn = round2(running.get(key) || 0)
      const next = { balanceIn, qtyOut: 0, carryForward: round2(balanceIn + m.qtyIn) }
      running.set(key, next.carryForward)
      if (next.carryForward < 0) negatives.push({ date, key, carryForward: next.carryForward })
      if (next.balanceIn !== m.balanceIn || next.qtyOut !== m.qtyOut || next.carryForward !== m.carryForward) {
        manualUpdates.push({
          itemId: m.itemId,
          reportLabel: m.reportLabel,
          sku: m.sku,
          batchNo: m.batchNo,
          old: { balanceIn: m.balanceIn, qtyOut: m.qtyOut, carryForward: m.carryForward },
          next,
        })
      }
    }

    const rows = new Map<string, LedgerRow>()
    const rowFor = (sku: string, batchNo: string) => {
      const key = ledgerKey(sku, batchNo)
      if (!rows.has(key)) {
        rows.set(key, { sku, batchNo, balanceIn: 0, qtyIn: 0, qtyOut: 0, carryForward: 0, doNumbers: [], transferInDos: [] })
      }
      return rows.get(key)!
    }
    if (date === json.openingDate) for (const o of json.opening) rowFor(o.sku, o.batchNo)
    for (const r of receiptsByDay.get(date) || []) {
      const row = rowFor(r.sku, r.batchNo)
      row.qtyIn = round2(row.qtyIn + r.qty)
      if (!row.doNumbers.includes(r.doNumber)) row.doNumbers.push(r.doNumber)
    }
    for (const t of outsByDay.get(date) || []) {
      const row = rowFor(t.sku, t.batchNo)
      row.qtyOut = round2(row.qtyOut + t.qty)
      if (!row.transferInDos.includes(t.doNumber)) row.transferInDos.push(t.doNumber)
    }

    for (const [key, row] of rows) {
      row.balanceIn = round2(running.get(key) || 0)
      row.carryForward = round2(row.balanceIn + row.qtyIn - row.qtyOut)
      running.set(key, row.carryForward)
      if (row.carryForward < 0) negatives.push({ date, key, carryForward: row.carryForward })
    }
    if (rows.size > 0) days.push({ date, rows: [...rows.values()] })
  }

  return { days, manualUpdates, dedupedReceipts, negatives, closing: running }
}

/** Remarks for a generated ledger row: which supplier DOs and Transfer In DOs it carries. */
export function ledgerRowRemarks(row: LedgerRow, isOpening: boolean): string | null {
  const parts: string[] = []
  if (isOpening) parts.push("Baki awal")
  if (row.doNumbers.length) parts.push(`DO supplier: ${row.doNumbers.join(", ")}`)
  if (row.transferInDos.length) parts.push(`Transfer In: ${row.transferInDos.join(", ")}`)
  const text = parts.join(" · ")
  return text ? (text.length > 480 ? `${text.slice(0, 477)}...` : text) : null
}
