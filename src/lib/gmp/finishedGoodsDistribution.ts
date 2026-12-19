import { prisma } from "@/lib/prisma"
import {
  DEFAULT_DESTINATION,
  DEFAULT_DFGDR_PREPARED_BY,
  STF_SKU_ROWS,
  normalizeFinishedGoodsSku,
  type FinishedGoodsSkuKey,
  type ResolvedDfgdrDay,
  type ResolvedDfgdrRow,
  type ResolvedStfRecord,
  type StfBatchLine,
  type StfSkuRowData,
} from "./finishedGoodsDistributionTypes"

export function toIsoDateUTC(d: Date): string {
  const yyyy = d.getUTCFullYear()
  const mm = String(d.getUTCMonth() + 1).padStart(2, "0")
  const dd = String(d.getUTCDate()).padStart(2, "0")
  return `${yyyy}-${mm}-${dd}`
}

export function formatMytTime(d: Date): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kuala_Lumpur",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    })
      .format(d)
      .toUpperCase()
  } catch {
    return ""
  }
}

function buildMonthRange(month?: number, year?: number): { gte: Date; lt: Date } | undefined {
  if (!year) return undefined
  if (month && month >= 1 && month <= 12) {
    return {
      gte: new Date(Date.UTC(year, month - 1, 1, 0, 0, 0)),
      lt: new Date(Date.UTC(year, month, 1, 0, 0, 0)),
    }
  }
  return {
    gte: new Date(Date.UTC(year, 0, 1, 0, 0, 0)),
    lt: new Date(Date.UTC(year + 1, 0, 1, 0, 0, 0)),
  }
}

function parseOverrideItemsJson(raw: unknown): Record<FinishedGoodsSkuKey, StfBatchLine[]> | null {
  if (!raw || typeof raw !== "object") return null
  const map: Record<FinishedGoodsSkuKey, StfBatchLine[]> = {
    p425_24: [],
    p425_6: [],
    p800_12: [],
    p800_20: [],
  }
  if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (!entry || typeof entry !== "object") continue
      const obj = entry as Record<string, unknown>
      const sku = normalizeFinishedGoodsSku(String(obj.sku || ""))
      const lines = Array.isArray(obj.lines)
        ? obj.lines
            .map((l) => {
              const lo = (l || {}) as Record<string, unknown>
              return {
                batchNumber: String(lo.batchNumber || "").trim(),
                qty: Number(lo.qty) || 0,
              }
            })
            .filter((l) => l.batchNumber || l.qty > 0)
        : []
      map[sku] = lines
    }
    return map
  }
  return null
}

function buildEmptyStfRows(): StfSkuRowData[] {
  return STF_SKU_ROWS.map((meta) => ({
    itemNo: meta.itemNo,
    sku: meta.key,
    line1: meta.line1,
    line2: meta.line2,
    description: meta.description,
    lines: [],
  }))
}

export async function getDefaultUserSignatureByName(nameFragment: string): Promise<string | null> {
  const trimmed = nameFragment.trim()
  if (!trimmed) return null
  const firstToken = trimmed.split(/\s+/)[0] || trimmed
  const user = await prisma.user.findFirst({
    where: {
      signatureUrl: { not: null },
      OR: [
        { name: { contains: trimmed, mode: "insensitive" } },
        { name: { contains: firstToken, mode: "insensitive" } },
      ],
    },
    select: { name: true, signatureUrl: true },
    orderBy: { signatureUpdatedAt: "desc" },
  })
  return user?.signatureUrl || null
}

export async function getResolvedStfRecords(options?: {
  month?: number
  year?: number
  handoverId?: string
  overrideId?: string
}): Promise<ResolvedStfRecord[]> {
  const range = buildMonthRange(options?.month, options?.year)

  const handoverWhere: Record<string, unknown> = {}
  if (options?.handoverId) {
    handoverWhere.id = options.handoverId
  } else if (range) {
    handoverWhere.date = range
  }

  const overrideWhere: Record<string, unknown> = {}
  if (options?.handoverId) {
    overrideWhere.handoverId = options.handoverId
  } else if (options?.overrideId) {
    overrideWhere.id = options.overrideId
  } else if (range) {
    overrideWhere.OR = [
      { transferDate: range },
      { handoverId: { not: null } },
    ]
  }

  const [handovers, overrides] = await Promise.all([
    options?.overrideId
      ? Promise.resolve([])
      : prisma.productionHandover.findMany({
          where: handoverWhere,
          include: {
            productionStaff: { select: { id: true, name: true, signatureUrl: true } },
            warehouseStaff: { select: { id: true, name: true, signatureUrl: true } },
            items: { orderBy: { id: "asc" } },
          },
          orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        }),
    prisma.gmpStockTransferOverride.findMany({
      where: overrideWhere,
      orderBy: [{ transferDate: "desc" }, { createdAt: "desc" }],
    }),
  ])

  const overrideByHandoverId = new Map(
    overrides.filter((o) => o.handoverId).map((o) => [o.handoverId as string, o])
  )

  const results: ResolvedStfRecord[] = []

  for (const h of handovers) {
    const ov = overrideByHandoverId.get(h.id) || null
    const overrideItemsMap = parseOverrideItemsJson(ov?.itemsJson)

    const items: StfSkuRowData[] = STF_SKU_ROWS.map((meta) => {
      if (overrideItemsMap) {
        return {
          itemNo: meta.itemNo,
          sku: meta.key,
          line1: meta.line1,
          line2: meta.line2,
          description: meta.description,
          lines: overrideItemsMap[meta.key] || [],
        }
      }

      const matching = h.items.filter(
        (it) => normalizeFinishedGoodsSku(it.category) === meta.key && it.netToWarehousePcs > 0
      )
      // Aggregate same batchNo within same handover if duplicated
      const batchMap = new Map<string, number>()
      for (const it of matching) {
        const bn = (it.batchNo || "").trim()
        batchMap.set(bn, (batchMap.get(bn) || 0) + it.netToWarehousePcs)
      }
      const lines: StfBatchLine[] = Array.from(batchMap.entries()).map(([batchNumber, qty]) => ({
        batchNumber,
        qty,
      }))

      return {
        itemNo: meta.itemNo,
        sku: meta.key,
        line1: meta.line1,
        line2: meta.line2,
        description: meta.description,
        lines,
      }
    })

    const totalBoxes = items.reduce(
      (sum, row) => sum + row.lines.reduce((s, l) => s + (Number(l.qty) || 0), 0),
      0
    )

    const isReceived =
      h.status === "RECEIVED" || h.status === "ACKNOWLEDGED" || Boolean(h.warehouseSign)

    const effectiveDate = ov?.transferDate ? toIsoDateUTC(ov.transferDate) : toIsoDateUTC(h.date)

    results.push({
      id: ov?.id || `ho:${h.id}`,
      overrideId: ov?.id || null,
      handoverId: h.id,
      handoverIds: [h.id],
      handoverNumbers: [h.handoverNumber],
      dayDate: null,
      handoverNumber: ov?.transferNo || h.handoverNumber,
      isManual: false,
      hasOverride: Boolean(ov),
      isReceived,
      receivedCount: isReceived ? 1 : 0,
      status: h.status,
      transferDate: effectiveDate,
      transferTo: ov?.transferTo || DEFAULT_DESTINATION,
      transferTime: ov?.transferTime ?? formatMytTime(h.createdAt),
      items,
      totalBoxes,
      senderName: ov?.senderNameOverride || h.productionStaff?.name || DEFAULT_DFGDR_PREPARED_BY,
      senderSignature: h.productionSign || h.productionStaff?.signatureUrl || null,
      showSenderStamp: ov ? ov.showSenderStamp : true,
      recipientName: ov?.recipientNameOverride || h.warehouseStaff?.name || "",
      recipientSignature: h.warehouseSign || (isReceived ? h.warehouseStaff?.signatureUrl || null : null),
      showRecipientStamp:
        ov?.showRecipientStamp !== null && ov?.showRecipientStamp !== undefined
          ? ov.showRecipientStamp
          : isReceived,
      remarks: ov?.remarks || "",
      createdAt: h.createdAt.toISOString(),
    })
  }

  // Append manual STF records (not tied to a ProductionHandover). Handover overrides and daily-form
  // overrides (isManual false, no handoverId) are applied elsewhere, never shown as forms of their own.
  for (const ov of overrides) {
    if (!ov.isManual) continue
    if (options?.handoverId) continue
    const effectiveDate = ov.transferDate ? toIsoDateUTC(ov.transferDate) : toIsoDateUTC(ov.createdAt)
    if (range) {
      const d = new Date(`${effectiveDate}T00:00:00.000Z`)
      if (d < range.gte || d >= range.lt) continue
    }
    const overrideItemsMap = parseOverrideItemsJson(ov.itemsJson)
    const items: StfSkuRowData[] = overrideItemsMap
      ? STF_SKU_ROWS.map((meta) => ({
          itemNo: meta.itemNo,
          sku: meta.key,
          line1: meta.line1,
          line2: meta.line2,
          description: meta.description,
          lines: overrideItemsMap[meta.key] || [],
        }))
      : buildEmptyStfRows()

    const totalBoxes = items.reduce(
      (sum, row) => sum + row.lines.reduce((s, l) => s + (Number(l.qty) || 0), 0),
      0
    )

    results.push({
      id: ov.id,
      overrideId: ov.id,
      handoverId: null,
      handoverIds: [],
      handoverNumbers: [],
      dayDate: null,
      handoverNumber: ov.transferNo || `STF-${effectiveDate.replace(/-/g, "")}`,
      isManual: true,
      hasOverride: true,
      isReceived: false,
      receivedCount: 0,
      status: "MANUAL",
      transferDate: effectiveDate,
      transferTo: ov.transferTo || DEFAULT_DESTINATION,
      transferTime: ov.transferTime || "",
      items,
      totalBoxes,
      senderName: ov.senderNameOverride || DEFAULT_DFGDR_PREPARED_BY,
      senderSignature: null,
      showSenderStamp: ov.showSenderStamp,
      recipientName: ov.recipientNameOverride || "",
      recipientSignature: null,
      showRecipientStamp: ov.showRecipientStamp ?? false,
      remarks: ov.remarks || "",
      createdAt: ov.createdAt.toISOString(),
    })
  }

  // Re-filter by effective transferDate if month/year was specified (in case an override changed date)
  const filtered = range
    ? results.filter((r) => {
        const d = new Date(`${r.transferDate}T00:00:00.000Z`)
        return d >= range.gte && d < range.lt
      })
    : results

  filtered.sort((a, b) => {
    if (a.transferDate !== b.transferDate) return b.transferDate.localeCompare(a.transferDate)
    return b.createdAt.localeCompare(a.createdAt)
  })

  return filtered
}

export const STF_DAY_ID_PREFIX = "day:"

export function parseStfDayId(id: string): string | null {
  if (!id.startsWith(STF_DAY_ID_PREFIX)) return null
  const date = id.slice(STF_DAY_ID_PREFIX.length)
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null
}

/** The daily form's override: not manual and tied to no handover, keyed by its transfer date. */
export async function findStfDayOverride(dayDate: string) {
  return prisma.gmpStockTransferOverride.findFirst({
    where: {
      isManual: false,
      handoverId: null,
      transferDate: new Date(`${dayDate}T00:00:00.000Z`),
    },
    orderBy: { updatedAt: "desc" },
  })
}

function joinUnique(values: (string | null | undefined)[], separator = " / "): string {
  const seen: string[] = []
  for (const raw of values) {
    const v = String(raw || "").trim()
    if (v && !seen.some((s) => s.toLowerCase() === v.toLowerCase())) seen.push(v)
  }
  return seen.join(separator)
}

/**
 * One SGMP/22/STF per transfer date: every Production Handover of that date goes on the same form,
 * with the same batch of the same SKU added up. Manual STFs stay forms of their own. A daily-form
 * override (isManual false, no handoverId, transferDate = the day) replaces the auto values it sets.
 */
export async function getResolvedDailyStfRecords(options?: {
  month?: number
  year?: number
}): Promise<ResolvedStfRecord[]> {
  const range = buildMonthRange(options?.month, options?.year)

  const [perRecords, dayOverrides] = await Promise.all([
    getResolvedStfRecords(options),
    prisma.gmpStockTransferOverride.findMany({
      where: {
        isManual: false,
        handoverId: null,
        ...(range ? { transferDate: range } : {}),
      },
      orderBy: { updatedAt: "desc" },
    }),
  ])

  const dayOverrideByDate = new Map<string, (typeof dayOverrides)[number]>()
  for (const ov of dayOverrides) {
    if (!ov.transferDate) continue
    const date = toIsoDateUTC(ov.transferDate)
    if (!dayOverrideByDate.has(date)) dayOverrideByDate.set(date, ov)
  }

  const results: ResolvedStfRecord[] = []
  const handoversByDate = new Map<string, ResolvedStfRecord[]>()
  for (const r of perRecords) {
    if (r.isManual) {
      results.push(r)
      continue
    }
    const list = handoversByDate.get(r.transferDate) || []
    list.push(r)
    handoversByDate.set(r.transferDate, list)
  }

  const dates = new Set<string>([...handoversByDate.keys(), ...dayOverrideByDate.keys()])

  for (const date of dates) {
    const hs = (handoversByDate.get(date) || []).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    const ov = dayOverrideByDate.get(date) || null
    const overrideItemsMap = parseOverrideItemsJson(ov?.itemsJson)

    const items: StfSkuRowData[] = STF_SKU_ROWS.map((meta) => {
      let lines: StfBatchLine[]
      if (overrideItemsMap) {
        lines = overrideItemsMap[meta.key] || []
      } else {
        const qtyByBatch = new Map<string, number>()
        for (const h of hs) {
          const row = h.items.find((it) => it.sku === meta.key)
          for (const line of row?.lines || []) {
            const batch = String(line.batchNumber || "").trim()
            qtyByBatch.set(batch, (qtyByBatch.get(batch) || 0) + (Number(line.qty) || 0))
          }
        }
        lines = Array.from(qtyByBatch.entries()).map(([batchNumber, qty]) => ({ batchNumber, qty }))
      }
      return {
        itemNo: meta.itemNo,
        sku: meta.key,
        line1: meta.line1,
        line2: meta.line2,
        description: meta.description,
        lines,
      }
    })

    const totalBoxes = items.reduce(
      (sum, row) => sum + row.lines.reduce((s, l) => s + (Number(l.qty) || 0), 0),
      0
    )

    const receivedCount = hs.filter((h) => h.isReceived).length
    const isReceived = hs.length > 0 && receivedCount === hs.length
    const status =
      hs.length === 0 ? "PENDING" : isReceived ? "RECEIVED" : receivedCount > 0 ? "PARTIAL" : "PENDING"
    const last = hs[hs.length - 1]
    const lastSignedReceipt = [...hs].reverse().find((h) => h.isReceived && h.recipientSignature)

    results.push({
      id: `${STF_DAY_ID_PREFIX}${date}`,
      overrideId: ov?.id || null,
      handoverId: null,
      handoverIds: hs.map((h) => h.handoverId as string),
      handoverNumbers: hs.map((h) => h.handoverNumbers[0] || h.handoverNumber),
      dayDate: date,
      dayOverride: ov
        ? {
            transferNo: ov.transferNo,
            transferTo: ov.transferTo,
            transferTime: ov.transferTime,
            senderName: ov.senderNameOverride,
            recipientName: ov.recipientNameOverride,
            showRecipientStamp: ov.showRecipientStamp,
            remarks: ov.remarks,
            hasItems: Boolean(overrideItemsMap),
          }
        : null,
      handoverNumber: ov?.transferNo || `STF-${date.replace(/-/g, "")}`,
      isManual: false,
      hasOverride: Boolean(ov),
      isReceived,
      receivedCount,
      status,
      transferDate: date,
      transferTo: ov?.transferTo || joinUnique(hs.map((h) => h.transferTo)) || DEFAULT_DESTINATION,
      // The day's last handover is when the last stock left for the warehouse.
      transferTime: ov?.transferTime || last?.transferTime || "",
      items,
      totalBoxes,
      senderName:
        ov?.senderNameOverride || joinUnique(hs.map((h) => h.senderName)) || DEFAULT_DFGDR_PREPARED_BY,
      senderSignature: hs.find((h) => h.senderSignature)?.senderSignature || null,
      showSenderStamp: ov ? ov.showSenderStamp : true,
      recipientName: ov?.recipientNameOverride || joinUnique(hs.map((h) => h.recipientName)),
      // The receipt is complete only when every handover of the day has been received.
      recipientSignature: isReceived ? lastSignedReceipt?.recipientSignature || null : null,
      showRecipientStamp:
        ov?.showRecipientStamp !== null && ov?.showRecipientStamp !== undefined
          ? ov.showRecipientStamp
          : isReceived,
      remarks: ov?.remarks || joinUnique(hs.map((h) => h.remarks), "; "),
      createdAt: last?.createdAt || ov?.createdAt.toISOString() || `${date}T00:00:00.000Z`,
    })
  }

  results.sort((a, b) => {
    if (a.transferDate !== b.transferDate) return b.transferDate.localeCompare(a.transferDate)
    return b.createdAt.localeCompare(a.createdAt)
  })

  return results
}

export async function getResolvedDfgdrDays(options?: {
  month?: number
  year?: number
  date?: string // YYYY-MM-DD
}): Promise<ResolvedDfgdrDay[]> {
  let range: { gte: Date; lt: Date } | undefined
  if (options?.date && /^\d{4}-\d{2}-\d{2}$/.test(options.date)) {
    const start = new Date(`${options.date}T00:00:00.000Z`)
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000)
    range = { gte: start, lt: end }
  } else {
    range = buildMonthRange(options?.month, options?.year)
  }

  const [handovers, savedRecords, ariffinProfileSig] = await Promise.all([
    prisma.productionHandover.findMany({
      where: range ? { date: range } : undefined,
      include: {
        productionStaff: { select: { id: true, name: true, signatureUrl: true } },
        items: {
          include: { deductions: { orderBy: { id: "asc" } } },
          orderBy: { id: "asc" },
        },
      },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    }),
    prisma.gmpDfgdrRecord.findMany({
      where: range ? { distributionDate: range } : undefined,
      include: {
        rowOverrides: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      },
      orderBy: { distributionDate: "asc" },
    }),
    getDefaultUserSignatureByName(DEFAULT_DFGDR_PREPARED_BY),
  ])

  const handoversByDate = new Map<string, typeof handovers>()
  for (const h of handovers) {
    const dateStr = toIsoDateUTC(h.date)
    const list = handoversByDate.get(dateStr) || []
    list.push(h)
    handoversByDate.set(dateStr, list)
  }

  const savedByDate = new Map(savedRecords.map((r) => [toIsoDateUTC(r.distributionDate), r]))

  const allDatesSet = new Set<string>([
    ...Array.from(handoversByDate.keys()),
    ...Array.from(savedByDate.keys()),
  ])
  if (options?.date && /^\d{4}-\d{2}-\d{2}$/.test(options.date)) {
    allDatesSet.add(options.date)
  }

  const allDates = Array.from(allDatesSet).sort((a, b) => b.localeCompare(a))

  const days: ResolvedDfgdrDay[] = []

  for (const dateStr of allDates) {
    const dayHandovers = handoversByDate.get(dateStr) || []
    const saved = savedByDate.get(dateStr) || null

    const overrideBySourceKey = new Map(
      (saved?.rowOverrides || [])
        .filter((o) => !o.isManual && o.sourceKey)
        .map((o) => [o.sourceKey as string, o])
    )
    const manualOverrides = (saved?.rowOverrides || []).filter((o) => o.isManual)

    const allRows: ResolvedDfgdrRow[] = []
    let autoIndex = 0

    // Deduction rows first, then net-to-warehouse rows per handover (matching Image 1 layout where
    // TAHFIZ / STAFF / SAMPLE rows appear cleanly alongside regular warehouse distribution rows)
    const deductionCandidates: ResolvedDfgdrRow[] = []
    const netCandidates: ResolvedDfgdrRow[] = []

    for (const h of dayHandovers) {
      for (const item of h.items) {
        const defaultSku = normalizeFinishedGoodsSku(item.category)

        for (const ded of item.deductions) {
          if (ded.qtyPcs <= 0) continue
          const sourceKey = `hd:${ded.id}`
          const ov = overrideBySourceKey.get(sourceKey)
          const defaultRemarks = [ded.destination, ded.remarks]
            .map((v) => String(v || "").trim())
            .filter(Boolean)
            .join(" - ")
            .toUpperCase()

          deductionCandidates.push({
            rowKey: sourceKey,
            overrideId: ov?.id || null,
            sourceKey,
            handoverId: h.id,
            handoverNumber: h.handoverNumber,
            isManual: false,
            isHidden: ov?.isHidden ?? false,
            isEdited: Boolean(ov),
            sortOrder: ov ? ov.sortOrder : autoIndex++,
            sku: ov ? normalizeFinishedGoodsSku(ov.sku) : defaultSku,
            qtyBox: ov ? ov.qtyBox : ded.qtyPcs,
            remarks: ov ? ov.remarks || "" : defaultRemarks,
            batchNumber: ov ? ov.batchNumber : item.batchNo,
            destination: ov ? ov.destination : DEFAULT_DESTINATION,
            internalVehicleNo: ov?.internalVehicleNo || "",
            externalVehicleNo: ov?.externalVehicleNo || "",
          })
        }

        if (item.netToWarehousePcs > 0) {
          const sourceKey = `hi:${item.id}`
          const ov = overrideBySourceKey.get(sourceKey)
          netCandidates.push({
            rowKey: sourceKey,
            overrideId: ov?.id || null,
            sourceKey,
            handoverId: h.id,
            handoverNumber: h.handoverNumber,
            isManual: false,
            isHidden: ov?.isHidden ?? false,
            isEdited: Boolean(ov),
            sortOrder: ov ? ov.sortOrder : 1000 + autoIndex++,
            sku: ov ? normalizeFinishedGoodsSku(ov.sku) : defaultSku,
            qtyBox: ov ? ov.qtyBox : item.netToWarehousePcs,
            remarks: ov ? ov.remarks || "" : "",
            batchNumber: ov ? ov.batchNumber : item.batchNo,
            destination: ov ? ov.destination : DEFAULT_DESTINATION,
            internalVehicleNo: ov?.internalVehicleNo || "",
            externalVehicleNo: ov?.externalVehicleNo || "",
          })
        }
      }
    }

    allRows.push(...deductionCandidates, ...netCandidates)

    for (const m of manualOverrides) {
      allRows.push({
        rowKey: `manual:${m.id}`,
        overrideId: m.id,
        sourceKey: null,
        handoverId: null,
        handoverNumber: null,
        isManual: true,
        isHidden: m.isHidden,
        isEdited: true,
        sortOrder: m.sortOrder,
        sku: normalizeFinishedGoodsSku(m.sku),
        qtyBox: m.qtyBox,
        remarks: m.remarks || "",
        batchNumber: m.batchNumber,
        destination: m.destination || DEFAULT_DESTINATION,
        internalVehicleNo: m.internalVehicleNo || "",
        externalVehicleNo: m.externalVehicleNo || "",
      })
    }

    allRows.sort((a, b) => a.sortOrder - b.sortOrder)
    const visibleRows = allRows.filter((r) => !r.isHidden)
    const totalBoxes = visibleRows.reduce((sum, r) => sum + (Number(r.qtyBox) || 0), 0)

    // Auto-resolve Ariffin's handover signature on that day if available, else Ariffin's saved profile sig
    const ariffinHandoverSign =
      dayHandovers.find(
        (h) =>
          h.productionSign &&
          h.productionStaff?.name?.toLowerCase().includes("ariffin")
      )?.productionSign ||
      dayHandovers.find((h) => h.productionSign)?.productionSign ||
      null

    const preparedBy = saved?.preparedBy || DEFAULT_DFGDR_PREPARED_BY
    const preparedSignature =
      saved?.preparedSignature ||
      (preparedBy.toLowerCase().includes("ariffin")
        ? ariffinHandoverSign || ariffinProfileSig
        : ariffinHandoverSign) ||
      null

    days.push({
      id: saved?.id || `date:${dateStr}`,
      recordId: saved?.id || null,
      distributionDate: dateStr,
      handoverIds: dayHandovers.map((h) => h.id),
      handoverNumbers: dayHandovers.map((h) => h.handoverNumber),
      hasOverrides: Boolean(saved && (saved.rowOverrides.length > 0 || saved.remarks)),
      rows: visibleRows,
      allRows,
      totalBoxes,
      preparedBy,
      preparedSignature,
      verifiedBy: saved?.verifiedBy || null,
      verifiedSignature: saved?.verifiedSignature || null,
      verifiedAt: saved?.verifiedAt ? saved.verifiedAt.toISOString() : null,
      remarks: saved?.remarks || "",
    })
  }

  return days
}
