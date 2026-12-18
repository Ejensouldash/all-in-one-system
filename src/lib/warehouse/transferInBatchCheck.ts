import { getLiveWarehouseStock } from "./withdrawalService"
import { isEligibleRawMaterialTransfer } from "./transferInStockOut"
import {
  checkTransferInBatches,
  describeBatchIssue,
  isStockOutReceiveDate,
  isTransferInStockOutSku,
  type BatchStockCheck,
  type TransferInBatchOption,
  type TransferInBatchRow,
} from "./transferInBatchRules"

/**
 * Server side of the Transfer In batch picker. Since TRANSFER_IN_STOCK_OUT_FROM every box/label
 * Transfer In is a stock out on the batch it names, so a batch the warehouse does not hold goes
 * negative while the real DO batch keeps its stock. The form offers only batches in live stock;
 * this re-checks on save, because the form can be stale and is not the only caller.
 */

/** Box/label batches in live warehouse stock, oldest first within each SKU. */
export async function getTransferInBatchOptions(excludeTransferInId?: string): Promise<TransferInBatchOption[]> {
  const stock = await getLiveWarehouseStock({ excludeTransferInId })
  return stock
    .filter(r => isTransferInStockOutSku(r.sku))
    .map(r => ({
      key: r.key,
      sku: r.sku,
      label: r.label,
      category: r.category,
      unit: r.unit,
      batchNo: r.batchNo,
      available: r.available,
    }))
}

export type TransferInBatchValidation =
  | { ok: true; check: BatchStockCheck; overrideNote: string | null }
  | { ok: false; error: string; check: BatchStockCheck }

const EMPTY: BatchStockCheck = { issues: [], overrides: [] }

/**
 * Validates the box/label rows of a Transfer In about to be saved. `excludeTransferInId` is the
 * record being edited. Rows marked batchOverride are accepted as typed when a reason is given.
 */
export async function validateTransferInBatches(
  data: {
    receiveDate: string | Date
    doNumber?: string | null
    receiverName?: string | null
    items: TransferInBatchRow[]
    batchOverrideReason?: string | null
  },
  excludeTransferInId?: string
): Promise<TransferInBatchValidation> {
  const receiveDate = new Date(data.receiveDate)
  if (isNaN(receiveDate.getTime()) || !isStockOutReceiveDate(receiveDate)) return { ok: true, check: EMPTY, overrideNote: null }

  const items = (data.items || []).map(i => ({
    category: String(i.category || ""),
    mult: Number(i.mult) || 0,
    batchNo: String(i.batchNo || ""),
    bags: Number(i.bags) || 0,
    batchOverride: i.batchOverride === true,
  }))
  if (!isEligibleRawMaterialTransfer({ doNumber: data.doNumber, receiverName: data.receiverName, items })) {
    return { ok: true, check: EMPTY, overrideNote: null }
  }

  const options = await getTransferInBatchOptions(excludeTransferInId)
  const check = checkTransferInBatches(items, options)

  if (check.issues.length > 0) {
    return {
      ok: false,
      check,
      error:
        `Batch kotak/label tiada stok yang cukup dalam warehouse: ${check.issues.map(describeBatchIssue).join("; ")}. ` +
        `Pilih batch dari senarai stok, atau tanda "Taip manual" dengan sebab jika DO supplier belum dikunci masuk.`,
    }
  }

  const reason = (data.batchOverrideReason || "").trim()
  if (check.overrides.length > 0 && !reason) {
    return {
      ok: false,
      check,
      error: `Sebab wajib diisi untuk batch yang ditaip manual: ${check.overrides.map(describeBatchIssue).join("; ")}.`,
    }
  }

  const overrideNote =
    check.overrides.length > 0
      ? `BATCH OVERRIDE (${reason}): ${check.overrides.map(describeBatchIssue).join("; ")}`
      : null
  return { ok: true, check, overrideNote }
}
