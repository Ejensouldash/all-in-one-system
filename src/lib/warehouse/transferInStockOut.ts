import { prisma } from "@/lib/prisma"
import { isSystemTransfer } from "./systemDo"
import { resolveRawMaterialSkuFromTransferItem } from "./rawMaterialSkus"
import { normaliseBatchNo } from "./batchFormat"

/**
 * Transfer In (carton box and label) as the warehouse's QUANTITY STOCK OUT.
 *
 * Boxes and labels arrive from the supplier in bulk, are received into the warehouse against the
 * supplier DO, and reach production by production staff filling in the Transfer In form. Until this
 * module existed, each such Transfer In was mirrored into Daily Raw Material (Warehouse) with
 * qtyIn = qtyOut, so the warehouse balance never went down. Warehouse now keys in the supplier DO as
 * QUANTITY STOCK IN, and every manual box/label Transfer In becomes QUANTITY STOCK OUT, in the same way an
 * Ambil Bahan withdrawal already does:
 *
 *   carryForward = balanceIn + qtyIn (supplier DO) − qtyOut (Ambil Bahan + Transfer In)
 *
 * A Transfer In is counted by the first ACTIVE manual DRM report created after it that lists its
 * batch. Until then it is pending, and live stock already subtracts it.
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

const HANDOVER_DO_PATTERN = /^DO-\d{4}[0-9A-F]{4}$/i

export function isHandoverTransfer(transfer: {
  doNumber?: string | null
  items?: { category: string }[]
}): boolean {
  const doNum = (transfer.doNumber || "").trim()
  if (HANDOVER_DO_PATTERN.test(doNum)) return true
  if (transfer.items && transfer.items.length > 0) {
    const allFinishedGoods = transfer.items.every(i => /^p\d+_/i.test((i.category || "").trim()))
    if (allFinishedGoods) return true
  }
  return false
}

/** A manual raw-material Transfer In: not a system DO (DO - WH / DO - WD) and not a handover. */
export function isEligibleRawMaterialTransfer(transfer: {
  doNumber?: string | null
  receiverName?: string | null
  items?: { category: string; mult: number; batchNo: string; bags: number }[]
}): boolean {
  if (isSystemTransfer(transfer)) return false
  if (isHandoverTransfer(transfer)) return false
  const items = transfer.items || []
  return items.some(
    i => Number(i.bags) > 0 && resolveRawMaterialSkuFromTransferItem(i.category, i.mult, i.batchNo) !== null
  )
}

/** The batch number a Transfer In item is booked under in Daily Raw Material. */
export function drmBatchNoForTransferItem(batchNo: string | null | undefined, category: string): string {
  return normaliseBatchNo(batchNo || "", category).trim() || (batchNo || "").trim() || "-"
}

export type TransferInOutLine = {
  transferInId: string
  doNumber: string
  createdAt: Date
  receiveDate: Date
  sku: string
  batchNo: string
  qty: number
}

type TransferForLines = {
  id: string
  doNumber: string | null
  receiverName: string | null
  receiveDate: Date
  createdAt: Date
  items: { category: string; mult: number; batchNo: string; bags: number }[]
}

/** Box stock-out lines of one Transfer In, grouped per batch. Empty when it does not qualify. */
export function boxStockOutLinesOf(transfer: TransferForLines): TransferInOutLine[] {
  if (!isStockOutReceiveDate(transfer.receiveDate)) return []
  if (!isEligibleRawMaterialTransfer(transfer)) return []

  const byKey = new Map<string, TransferInOutLine>()
  for (const item of transfer.items) {
    const qty = Number(item.bags) || 0
    if (qty <= 0) continue
    const sku = resolveRawMaterialSkuFromTransferItem(item.category, item.mult, item.batchNo)
    if (!sku || !isTransferInStockOutSku(sku.key)) continue
    const batchNo = drmBatchNoForTransferItem(item.batchNo, sku.category)
    const key = `${sku.key}|${batchNo}`
    const existing = byKey.get(key)
    if (existing) {
      existing.qty += qty
    } else {
      byKey.set(key, {
        transferInId: transfer.id,
        doNumber: (transfer.doNumber || "").trim() || transfer.id.slice(0, 8),
        createdAt: transfer.createdAt,
        receiveDate: transfer.receiveDate,
        sku: sku.key,
        batchNo,
        qty,
      })
    }
  }
  return [...byKey.values()]
}

/** Every box stock-out line since TRANSFER_IN_STOCK_OUT_FROM, oldest first. */
export async function loadBoxTransferInOutLines(): Promise<TransferInOutLine[]> {
  const transfers = await prisma.transferIn.findMany({
    where: { receiveDate: { gte: new Date(`${TRANSFER_IN_STOCK_OUT_FROM}T00:00:00.000Z`) } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      doNumber: true,
      receiverName: true,
      receiveDate: true,
      createdAt: true,
      items: { select: { category: true, mult: true, batchNo: true, bags: true } },
    },
  })
  return transfers.flatMap(boxStockOutLinesOf)
}

export type TransferInOut = { qty: number; doNumbers: string[]; transferInIds: string[] }

/**
 * Box Transfer In not yet counted by any report, per batch: those created after the batch's own
 * anchor report. A batch with no anchor counts every line.
 *
 * `upToCreatedAt` closes the window, so an existing report is shown with only what it counted.
 */
export async function getTransferInOutSincePerKey(
  anchors: Map<string, { createdAt: Date }>,
  options?: { upToCreatedAt?: Date; lines?: TransferInOutLine[] }
): Promise<Map<string, TransferInOut>> {
  const lines = options?.lines ?? (await loadBoxTransferInOutLines())
  const upTo = options?.upToCreatedAt

  const totals = new Map<string, TransferInOut>()
  for (const line of lines) {
    const key = `${line.sku}|${line.batchNo}`
    const anchor = anchors.get(key)
    if (anchor && line.createdAt <= anchor.createdAt) continue
    if (upTo && line.createdAt > upTo) continue
    const entry = totals.get(key) || { qty: 0, doNumbers: [], transferInIds: [] }
    entry.qty += line.qty
    if (!entry.doNumbers.includes(line.doNumber)) entry.doNumbers.push(line.doNumber)
    if (!entry.transferInIds.includes(line.transferInId)) entry.transferInIds.push(line.transferInId)
    totals.set(key, entry)
  }
  return totals
}

/**
 * DRM reports that already counted this Transfer In in their QUANTITY STOCK OUT: an ACTIVE manual
 * report created after it that lists one of its box batches. Changing such a Transfer In would
 * leave that report's figure wrong, so callers block the change.
 */
export async function getDrmReportsCountingTransferIn(transferInId: string): Promise<string[]> {
  const transfer = await prisma.transferIn.findUnique({
    where: { id: transferInId },
    select: {
      id: true,
      doNumber: true,
      receiverName: true,
      receiveDate: true,
      createdAt: true,
      items: { select: { category: true, mult: true, batchNo: true, bags: true } },
    },
  })
  if (!transfer) return []
  const keys = new Set(boxStockOutLinesOf(transfer).map(l => `${l.sku}|${l.batchNo}`))
  if (keys.size === 0) return []

  const reports = await prisma.warehouseRawMaterialReport.findMany({
    where: { status: "ACTIVE", sourceTransferInId: null, createdAt: { gt: transfer.createdAt } },
    orderBy: { createdAt: "asc" },
    select: { date: true, sequence: true, items: { select: { sku: true, batchNo: true } } },
  })
  return reports
    .filter(r => r.items.some(i => keys.has(`${i.sku}|${i.batchNo}`)))
    .map(r => `${r.date.toISOString().split("T")[0]} #${r.sequence}`)
}
