import { prisma } from "@/lib/prisma"
import { resolveRawMaterialSkuFromTransferItem, skuRank } from "./rawMaterialSkus"
import { getBatchAnchors } from "./withdrawalService"
import {
  isEligibleRawMaterialTransfer,
  isTransferInStockOutSku,
  isStockOutReceiveDate,
  drmBatchNoForTransferItem,
} from "./transferInStockOut"

// Moved to transferInStockOut.ts; re-exported for existing importers (scripts/backfill_transfer_in_to_drm.ts).
export { isHandoverTransfer, isEligibleRawMaterialTransfer } from "./transferInStockOut"

export type SyncTransferInResult = {
  synced: boolean
  reason?: string
  reportId?: string
  itemCount?: number
}

/**
 * Reverse-syncs a single manual raw-material TransferIn record into Daily Raw Material (Warehouse).
 *
 * Sets both `qtyIn = bags` and `qtyOut = bags` on every mapped item so the warehouse ledger
 * records both the incoming and outgoing quantity from Transfer In without producing negative
 * carry-forward balances (`carryForward = balanceIn + qtyIn - qtyOut = balanceIn`).
 *
 * Carton box and label items are skipped: their Transfer In is a real stock out, counted into the next manual
 * DRM report's QUANTITY STOCK OUT instead (see transferInStockOut.ts).
 */
export async function syncTransferInToWarehouseDrm(
  transferInId: string,
  options?: { preserveCreatedAt?: boolean; skipAnchorLookup?: boolean }
): Promise<SyncTransferInResult> {
  const transfer = await prisma.transferIn.findUnique({
    where: { id: transferInId },
    include: { items: true },
  })

  if (!transfer) {
    await prisma.warehouseRawMaterialReport.deleteMany({
      where: { sourceTransferInId: transferInId },
    })
    return { synced: false, reason: "TRANSFER_NOT_FOUND" }
  }

  if (!isEligibleRawMaterialTransfer(transfer)) {
    await prisma.warehouseRawMaterialReport.deleteMany({
      where: { sourceTransferInId: transferInId },
    })
    return { synced: false, reason: "NOT_ELIGIBLE" }
  }

  // Group duplicate (sku, batchNo) rows within the same TransferIn
  const grouped = new Map<
    string,
    { sku: string; category: string; mult: number; batchNo: string; qty: number }
  >()
  const boxIsStockOut = isStockOutReceiveDate(transfer.receiveDate)

  for (const item of transfer.items) {
    const qty = Number(item.bags) || 0
    if (qty <= 0) continue
    const skuDef = resolveRawMaterialSkuFromTransferItem(item.category, item.mult, item.batchNo)
    if (!skuDef) continue
    if (boxIsStockOut && isTransferInStockOutSku(skuDef.key)) continue

    const batchNo = drmBatchNoForTransferItem(item.batchNo, skuDef.category)
    const key = `${skuDef.key}|${batchNo}`
    const existing = grouped.get(key)
    if (existing) {
      existing.qty += qty
    } else {
      grouped.set(key, {
        sku: skuDef.key,
        category: skuDef.category,
        mult: Number(item.mult) > 0 ? Number(item.mult) : skuDef.mult,
        batchNo,
        qty,
      })
    }
  }

  if (grouped.size === 0) {
    await prisma.warehouseRawMaterialReport.deleteMany({
      where: { sourceTransferInId: transferInId },
    })
    // Box/label-only Transfer In: nothing to mirror, it is a stock out in the next manual report.
    return { synced: false, reason: "NO_MAPPED_ITEMS" }
  }

  const existingReport = await prisma.warehouseRawMaterialReport.findUnique({
    where: { sourceTransferInId: transferInId },
    select: { id: true, sequence: true, date: true },
  })

  const anchors = options?.skipAnchorLookup
    ? new Map<string, { carryForward: number }>()
    : await getBatchAnchors(existingReport?.id)

  const drmItems = [...grouped.values()]
    .sort((a, b) => skuRank(a.sku) - skuRank(b.sku) || a.batchNo.localeCompare(b.batchNo))
    .map(row => {
      const balanceIn = anchors.get(`${row.sku}|${row.batchNo}`)?.carryForward ?? 0
      const qtyIn = row.qty
      const qtyOut = row.qty
      const carryForward = balanceIn + qtyIn - qtyOut
      return {
        sku: row.sku,
        category: row.category,
        mult: row.mult,
        batchNo: row.batchNo,
        balanceIn,
        qtyIn,
        qtyOut,
        carryForward,
        remarks: `Transfer In (${transfer.doNumber})`,
      }
    })

  const reportDate = new Date(`${transfer.receiveDate.toISOString().split("T")[0]}T00:00:00.000Z`)
  const reportTime = (transfer.receiveTime || "00:00").trim()
  const reportShift = transfer.shift === "PM" ? "PM" : "AM"
  const preparedBy = (transfer.receiverName || "Transfer In").trim()
  const doRef = (transfer.doNumber || "").trim() || null

  const saved = await prisma.$transaction(async tx => {
    if (existingReport) {
      await tx.warehouseRawMaterialItem.deleteMany({
        where: { reportId: existingReport.id },
      })
      return tx.warehouseRawMaterialReport.update({
        where: { id: existingReport.id },
        data: {
          date: reportDate,
          time: reportTime,
          shift: reportShift,
          preparedBy,
          referenceDoNumber: doRef,
          linkedDoNumber: doRef,
          remarks: `Auto-sync dari Transfer In (${doRef || transfer.id.slice(0, 8)})`,
          status: "ACTIVE",
          voidedAt: null,
          voidedById: null,
          voidReason: null,
          items: { create: drmItems },
        },
        select: { id: true },
      })
    }

    const existingCount = await tx.warehouseRawMaterialReport.count({
      where: { date: reportDate },
    })

    return tx.warehouseRawMaterialReport.create({
      data: {
        date: reportDate,
        time: reportTime,
        shift: reportShift,
        sequence: existingCount + 1,
        preparedBy,
        referenceDoNumber: doRef,
        linkedDoNumber: doRef,
        sourceTransferInId: transferInId,
        remarks: `Auto-sync dari Transfer In (${doRef || transfer.id.slice(0, 8)})`,
        status: "ACTIVE",
        ...(options?.preserveCreatedAt ? { createdAt: transfer.createdAt } : {}),
        items: { create: drmItems },
      },
      select: { id: true },
    })
  })

  return { synced: true, reportId: saved.id, itemCount: drmItems.length }
}

export async function deleteSyncedWarehouseDrmForTransferIn(transferInIds: string[]) {
  if (!transferInIds || transferInIds.length === 0) return
  await prisma.warehouseRawMaterialReport.deleteMany({
    where: { sourceTransferInId: { in: transferInIds } },
  })
}
