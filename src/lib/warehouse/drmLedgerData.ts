import { prisma } from "@/lib/prisma"
import { resolveRawMaterialSkuFromTransferItem } from "./rawMaterialSkus"
import { systemTransferSource } from "./systemDo"
import {
  isHandoverTransfer,
  isTransferInStockOutSku,
  drmBatchNoForTransferItem,
} from "./transferInStockOut"
import { LEDGER_PREPARED_BY, type LedgerTransferOut, type ManualLedgerRow } from "./drmLedgerImport"

/**
 * Database reads for the backdated box/label ledger import (drmLedgerImport.ts holds the pure logic).
 * Read-only. Signature columns are never selected: they are most of this table's bytes.
 */

const toDbDate = (d: string) => new Date(`${d}T00:00:00.000Z`)

/** receiveDate as the Malaysian calendar day, the same +8h rule transferIn.ts groups by. */
export const malaysiaDay = (d: Date) => new Date(d.getTime() + 8 * 60 * 60 * 1000).toISOString().split("T")[0]

/**
 * Every box/label Transfer In received in [from, to]: manual staff forms, DO - WH (old DRM stock out)
 * and DO - WD (Ambil Bahan). Finished-goods handovers are left out.
 */
export async function loadLedgerTransferOuts(
  from: string,
  to: string,
  inScope: (sku: string) => boolean = isTransferInStockOutSku
): Promise<LedgerTransferOut[]> {
  const transfers = await prisma.transferIn.findMany({
    // One day of slack each side; the Malaysian-day filter below is the real bound.
    where: {
      receiveDate: {
        gte: new Date(toDbDate(from).getTime() - 86_400_000),
        lte: new Date(toDbDate(to).getTime() + 86_400_000),
      },
    },
    orderBy: [{ receiveDate: "asc" }, { createdAt: "asc" }],
    select: {
      doNumber: true,
      receiverName: true,
      receiveDate: true,
      items: { select: { category: true, mult: true, batchNo: true, bags: true } },
    },
  })

  const out: LedgerTransferOut[] = []
  for (const t of transfers) {
    const date = malaysiaDay(t.receiveDate)
    if (date < from || date > to) continue
    if (isHandoverTransfer(t)) continue
    const sys = systemTransferSource(t)
    const source: LedgerTransferOut["source"] = sys === "DRM" ? "DRM" : sys === "WITHDRAWAL" ? "WITHDRAWAL" : "MANUAL"
    for (const item of t.items) {
      const qty = Number(item.bags) || 0
      if (qty <= 0) continue
      const sku = resolveRawMaterialSkuFromTransferItem(item.category, item.mult, item.batchNo)
      if (!sku || !inScope(sku.key)) continue
      out.push({
        date,
        sku: sku.key,
        batchNo: drmBatchNoForTransferItem(item.batchNo, sku.category),
        qty,
        doNumber: (t.doNumber || "").trim() || "-",
        source,
      })
    }
  }
  return out
}

/** Box/label rows on ACTIVE manual DRM reports dated in [from, to]. Generated ledger reports excluded. */
export async function loadManualLedgerRows(
  from: string,
  to: string,
  inScope: (sku: string) => boolean = isTransferInStockOutSku
): Promise<ManualLedgerRow[]> {
  const reports = await prisma.warehouseRawMaterialReport.findMany({
    where: {
      status: "ACTIVE",
      sourceTransferInId: null,
      preparedBy: { not: LEDGER_PREPARED_BY },
      date: { gte: toDbDate(from), lte: toDbDate(to) },
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      date: true,
      sequence: true,
      createdAt: true,
      items: {
        select: { id: true, sku: true, batchNo: true, qtyIn: true, balanceIn: true, qtyOut: true, carryForward: true },
      },
    },
  })

  return reports.flatMap(r => {
    const date = r.date.toISOString().split("T")[0]
    return r.items
      .filter(i => inScope(i.sku))
      .map(i => ({
        itemId: i.id,
        reportId: r.id,
        reportLabel: `${date} #${r.sequence}`,
        date,
        createdAt: r.createdAt,
        sku: i.sku,
        batchNo: i.batchNo,
        qtyIn: i.qtyIn,
        balanceIn: i.balanceIn,
        qtyOut: i.qtyOut,
        carryForward: i.carryForward,
      }))
  })
}

/**
 * Each box/label batch's carry forward on the last ACTIVE manual report dated before `day`, as a
 * suggestion for the opening balance sheet. Auto-synced in=out mirrors are ignored, as everywhere else.
 */
export async function loadCarryForwardBefore(
  day: string,
  inScope: (sku: string) => boolean = isTransferInStockOutSku
): Promise<Map<string, number>> {
  const reports = await prisma.warehouseRawMaterialReport.findMany({
    where: { status: "ACTIVE", sourceTransferInId: null, date: { lt: toDbDate(day) } },
    orderBy: { createdAt: "asc" },
    select: { items: { select: { sku: true, batchNo: true, carryForward: true } } },
  })
  const cf = new Map<string, number>()
  for (const r of reports) {
    for (const i of r.items) if (inScope(i.sku)) cf.set(`${i.sku}|${i.batchNo}`, i.carryForward)
  }
  return cf
}
