import { resolveRawMaterialSkuFromTransferItem } from "./rawMaterialSkus"
import { normaliseBatchNo } from "./batchFormat"

/**
 * Pure rules for box/label Transfer In as a warehouse stock out. No database access, so the
 * Transfer In form (a client component) and the server action apply the same check.
 * transferInStockOut.ts re-exports the constants and holds the database side.
 */

/** SKUs whose Transfer In is a stock out from the warehouse. Add a key here to extend it. */
export const TRANSFER_IN_STOCK_OUT_SKUS: readonly string[] = [
  "BOX 425x6",
  "BOX 425x24",
  "BOX 800x12",
  "BOX 800x20",
  "LABEL 425ml",
  "LABEL 800ml",
]

/**
 * Go-live: Transfer Ins received before this day stay as they were (no stock out). The warehouse
 * takes a box stock count on its first DRM form from this day. Recomputing from August was tried in
 * a dry run and rejected: months of box/label Transfer In for batches never stocked in on DRM, plus August
 * reports that already typed the same stock out by hand, would have double counted.
 */
export const TRANSFER_IN_STOCK_OUT_FROM = "2026-12-17"

export function isTransferInStockOutSku(sku: string): boolean {
  return TRANSFER_IN_STOCK_OUT_SKUS.includes(sku)
}

/** Whether a Transfer In received on this day falls inside the stock-out rule. */
export function isStockOutReceiveDate(receiveDate: Date): boolean {
  return receiveDate >= new Date(`${TRANSFER_IN_STOCK_OUT_FROM}T00:00:00.000Z`)
}

/** The batch number a Transfer In item is booked under in Daily Raw Material. */
export function drmBatchNoForTransferItem(batchNo: string | null | undefined, category: string): string {
  return normaliseBatchNo(batchNo || "", category).trim() || (batchNo || "").trim() || "-"
}

/** A warehouse batch a box/label Transfer In may be booked against. */
export type TransferInBatchOption = {
  key: string // `${sku}|${batchNo}`
  sku: string
  label: string
  /** Transfer In category (BOX 800x20, LABEL). */
  category: string
  unit: string
  batchNo: string
  available: number
}

/** The stock-out SKU a Transfer In row books against, or null when the row is not a stock out. */
export function stockOutSkuOfRow(category: string, mult: number, batchNo: string): string | null {
  const sku = resolveRawMaterialSkuFromTransferItem(category, Number(mult), batchNo)
  return sku && isTransferInStockOutSku(sku.key) ? sku.key : null
}

/**
 * Whether a category's rows take their batch from the picker. LABEL rows resolve to a size by the
 * batch prefix, so the category alone decides it: every BOX and LABEL category is a stock out.
 */
export function isStockOutCategory(category: string): boolean {
  const c = (category || "").trim()
  if (c.toUpperCase() === "LABEL") return true
  return isTransferInStockOutSku(c)
}

/**
 * Options a row of this category can pick, oldest batch first. A LABEL option is offered only when
 * its batch resolves back to its own SKU, so the row books on the key the warehouse holds.
 */
export function batchOptionsForCategory(
  options: TransferInBatchOption[],
  category: string
): TransferInBatchOption[] {
  const c = (category || "").trim().toUpperCase()
  return options.filter(
    o => o.category.toUpperCase() === c && stockOutSkuOfRow(o.category, 1, o.batchNo) === o.sku
  )
}

export type TransferInBatchRow = {
  category: string
  mult: number | string
  batchNo: string
  bags: number | string
  /** Booked on a batch typed by hand, accepted without a stock check. Needs a reason. */
  batchOverride?: boolean
}

export type BatchStockIssue = {
  key: string
  /** 0-based row indexes booked on this batch. */
  rows: number[]
  sku: string
  batchNo: string
  qty: number
  /** 0 when the warehouse holds no stock of the batch. */
  available: number
  reason: "NO_STOCK" | "OVER_QTY"
}

export type BatchStockCheck = {
  /** Batches that fail and have no override: the save must stop. */
  issues: BatchStockIssue[]
  /** Batches booked by hand under an override, with what the warehouse holds of them. */
  overrides: BatchStockIssue[]
}

/**
 * Checks every stock-out row against live warehouse stock. Rows of the same batch are summed. A
 * batch with any row marked batchOverride is accepted as typed and reported under `overrides`
 * when it would have failed.
 */
export function checkTransferInBatches(
  rows: TransferInBatchRow[],
  options: TransferInBatchOption[]
): BatchStockCheck {
  const byKey = new Map(options.map(o => [o.key, o]))
  const groups = new Map<string, { sku: string; batchNo: string; rows: number[]; qty: number; override: boolean }>()

  rows.forEach((row, index) => {
    const qty = Number(row.bags) || 0
    if (qty <= 0) return
    const sku = resolveRawMaterialSkuFromTransferItem(row.category, Number(row.mult), row.batchNo)
    if (!sku || !isTransferInStockOutSku(sku.key)) return
    const batchNo = drmBatchNoForTransferItem(row.batchNo, sku.category)
    const key = `${sku.key}|${batchNo}`
    const group = groups.get(key) || { sku: sku.key, batchNo, rows: [], qty: 0, override: false }
    group.rows.push(index)
    group.qty += qty
    if (row.batchOverride) group.override = true
    groups.set(key, group)
  })

  const issues: BatchStockIssue[] = []
  const overrides: BatchStockIssue[] = []
  for (const [key, g] of groups) {
    const available = byKey.get(key)?.available ?? 0
    if (available > 0 && g.qty <= available) continue
    const issue: BatchStockIssue = {
      key,
      rows: g.rows,
      sku: g.sku,
      batchNo: g.batchNo,
      qty: g.qty,
      available,
      reason: available > 0 ? "OVER_QTY" : "NO_STOCK",
    }
    if (g.override) overrides.push(issue)
    else issues.push(issue)
  }
  return { issues, overrides }
}

export function describeBatchIssue(issue: BatchStockIssue): string {
  return issue.reason === "NO_STOCK"
    ? `${issue.sku} batch ${issue.batchNo}: tiada stok dalam warehouse`
    : `${issue.sku} batch ${issue.batchNo}: ${issue.qty} diminta, baki hanya ${issue.available}`
}
