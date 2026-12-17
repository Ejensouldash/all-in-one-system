"use server"

import { prisma } from "@/lib/prisma"
import { startOfDay, endOfDay, endOfMonth, parseISO, isBefore, isAfter, isEqual } from "date-fns"
import { revalidatePath } from "next/cache"
import { decodeBatchProductionDate, normalizeBatchNumber } from "@/lib/warehouse/batchFormat"
import { formatStockQty, fromTotalBottles, normalizeWarehouseSku, toTotalBottles } from "@/lib/warehouse/stockUnits"
import { postStockLedgerEntries } from "@/lib/warehouse/stock-ledger-service"

// 1. Fetch Daily Distribution Report Data (excludes voided DOs)
export async function getDailyDistributionReport(dateStr: string) {
  try {
    const targetDate = parseISO(dateStr)

    const dos = await prisma.distributionOrder.findMany({
      where: {
        voidedAt: null,
        distributionDate: {
          gte: startOfDay(targetDate),
          lte: endOfDay(targetDate),
        },
      },
      include: {
        items: true,
        createdBy: true,
      },
      orderBy: {
        createdAt: "asc",
      },
    })

    return { success: true, data: dos }
  } catch (error) {
    console.error("Error fetching daily report:", error)
    return { success: false, error: "Failed to fetch daily report" }
  }
}

// 2. Fetch Monthly Finished Goods Report Data (BOMSB-LNW-850-001-QR02)
// Reads from unified WarehouseStockLedger (single source of truth), grouped by (sku, batchNumber),
// with legacy fallback that includes ProductionHandover (RECEIVED/ACKNOWLEDGED) + GoodsReturnNote (RESTOCKED).
export async function getMonthlyDistributionReport(month: number, year: number) {
  try {
    const startISO = `${year}-${String(month).padStart(2, "0")}-01T00:00:00+08:00`
    const nextYear = month === 12 ? year + 1 : year
    const nextMonth = month === 12 ? 1 : month + 1
    const endISO = `${nextYear}-${String(nextMonth).padStart(2, "0")}-01T00:00:00+08:00`
    const startDate = new Date(startISO)
    const endDate = new Date(endISO)

    const ledgerCount = await prisma.warehouseStockLedger.count()

    if (ledgerCount > 0) {
      const [priorAgg, monthEntries] = await Promise.all([
        prisma.warehouseStockLedger.groupBy({
          by: ["sku", "batchNumber"],
          where: { movementDate: { lt: startDate } },
          _sum: { signedBottles: true },
        }),
        prisma.warehouseStockLedger.findMany({
          where: { movementDate: { gte: startDate, lt: endDate } },
          include: { createdBy: { select: { name: true } } },
          orderBy: [{ movementDate: "asc" }, { createdAt: "asc" }],
        }),
      ])

      const pairMap = new Map<
        string,
        {
          sku: string
          batchNumber: string
          openingBottles: number
          inBottles: number
          outBottles: number
          firstDate: Date | null
          preparedBy: string
        }
      >()

      const getPair = (sku: string, batchNumber: string) => {
        const key = `${sku}|${batchNumber}`
        let row = pairMap.get(key)
        if (!row) {
          row = {
            sku,
            batchNumber,
            openingBottles: 0,
            inBottles: 0,
            outBottles: 0,
            firstDate: null,
            preparedBy: "-",
          }
          pairMap.set(key, row)
        }
        return row
      }

      for (const prior of priorAgg) {
        const sum = prior._sum.signedBottles ?? 0
        if (sum === 0) continue
        getPair(prior.sku, prior.batchNumber).openingBottles += sum
      }

      for (const e of monthEntries) {
        const p = getPair(e.sku, e.batchNumber)
        if (e.category === "OPENING_BALANCE") {
          p.openingBottles += e.signedBottles
        } else if (e.direction === "IN") {
          p.inBottles += e.totalBottles
        } else {
          p.outBottles += e.totalBottles
        }
        if (!p.firstDate) p.firstDate = e.movementDate
        if (p.preparedBy === "-" && e.createdBy?.name) p.preparedBy = e.createdBy.name
      }

      const reportData = []
      for (const p of pairMap.values()) {
        const closingBottles = p.openingBottles + p.inBottles - p.outBottles
        if (p.openingBottles === 0 && p.inBottles === 0 && p.outBottles === 0 && closingBottles === 0) {
          continue
        }
        const dateVal = p.firstDate || startDate
        const mytDate = new Date(dateVal.getTime() + 8 * 60 * 60 * 1000)
        const formattedDate = `${String(mytDate.getUTCDate()).padStart(2, "0")}/${String(
          mytDate.getUTCMonth() + 1
        ).padStart(2, "0")}/${mytDate.getUTCFullYear()}`

        const openQty = fromTotalBottles(p.sku, p.openingBottles)
        const inQty = fromTotalBottles(p.sku, p.inBottles)
        const outQty = fromTotalBottles(p.sku, p.outBottles)
        const closeQty = fromTotalBottles(p.sku, closingBottles)

        reportData.push({
          date: formattedDate,
          productionDate: decodeBatchProductionDate(p.batchNumber),
          sku: p.sku,
          batchNumber: p.batchNumber,
          balanceOpening: openQty.qtyCartons,
          transferIn: inQty.qtyCartons,
          transferOut: outQty.qtyCartons,
          balanceCarryForward: closeQty.qtyCartons,
          balanceOpeningDisplay: formatStockQty(p.sku, p.openingBottles),
          transferInDisplay: formatStockQty(p.sku, p.inBottles),
          transferOutDisplay: formatStockQty(p.sku, p.outBottles),
          balanceCarryForwardDisplay: formatStockQty(p.sku, closingBottles),
          openingBottles: p.openingBottles,
          inBottles: p.inBottles,
          outBottles: p.outBottles,
          closingBottles,
          preparedBy: p.preparedBy,
        })
      }

      reportData.sort((a, b) => {
        const [ad, am, ay] = a.date.split("/").map(Number)
        const [bd, bm, by] = b.date.split("/").map(Number)
        const diff = new Date(ay, am - 1, ad).getTime() - new Date(by, bm - 1, bd).getTime()
        if (diff !== 0) return diff
        return a.batchNumber.localeCompare(b.batchNumber)
      })

      return { success: true, data: reportData }
    }

    // Legacy fallback (when DB has not been backfilled yet) — fixed to group by (sku, batchNumber)
    // AND include ProductionHandover (RECEIVED/ACKNOWLEDGED) + GoodsReturnNote (RESTOCKED)
    const legacyStart = new Date(year, month - 1, 1)
    const legacyEnd = endOfMonth(legacyStart)

    const [allOpeningStocks, allTransfers, allHandovers, allReturns, allDOItems] = await Promise.all([
      prisma.warehouseOpeningStock.findMany(),
      prisma.productionTransfer.findMany({
        where: { status: "RECEIVED", receivedAt: { lte: legacyEnd } },
      }),
      prisma.handoverItem.findMany({
        where: {
          netToWarehousePcs: { gt: 0 },
          handover: { status: { in: ["RECEIVED", "ACKNOWLEDGED"] }, date: { lte: legacyEnd } },
        },
        include: { handover: true },
      }),
      prisma.goodsReturnNote.findMany({
        where: { status: "RESTOCKED", restockedAt: { lte: legacyEnd } },
      }),
      prisma.dOLineItem.findMany({
        where: {
          distributionOrder: { voidedAt: null, distributionDate: { lte: legacyEnd } },
        },
        include: { distributionOrder: { include: { createdBy: true } } },
      }),
    ])

    const pairKeys = new Set<string>()
    allOpeningStocks.forEach((os) => pairKeys.add(`${os.sku}|${normalizeBatchNumber(os.batchNumber)}`))
    allTransfers.forEach((pt) => pairKeys.add(`${pt.sku}|${normalizeBatchNumber(pt.batchNumber)}`))
    allHandovers.forEach((h) => pairKeys.add(`${h.category}|${normalizeBatchNumber(h.batchNo)}`))
    allReturns.forEach((r) => pairKeys.add(`${r.sku}|${normalizeBatchNumber(r.batchNumber)}`))
    allDOItems.forEach((item) => pairKeys.add(`${item.sku}|${normalizeBatchNumber(item.batchNumber)}`))

    const reportData = []
    for (const pairKey of pairKeys) {
      const [sku, batchNumber] = pairKey.split("|")
      const openings = allOpeningStocks.filter(
        (os) => os.sku === sku && normalizeBatchNumber(os.batchNumber) === batchNumber
      )
      const openingBeforeOrAt = openings.filter(
        (os) => os.year < year || (os.year === year && os.month <= month)
      )
      const baselineQty = openingBeforeOrAt.reduce((s, o) => s + o.openingQty, 0)

      const sumInBefore =
        allTransfers
          .filter(
            (pt) =>
              pt.sku === sku &&
              normalizeBatchNumber(pt.batchNumber) === batchNumber &&
              pt.receivedAt &&
              isBefore(pt.receivedAt, legacyStart)
          )
          .reduce((s, pt) => s + pt.qtyProduced, 0) +
        allHandovers
          .filter(
            (h) =>
              h.category === sku &&
              normalizeBatchNumber(h.batchNo) === batchNumber &&
              isBefore(h.handover.date, legacyStart)
          )
          .reduce((s, h) => s + h.netToWarehousePcs, 0) +
        allReturns
          .filter(
            (r) =>
              r.sku === sku &&
              normalizeBatchNumber(r.batchNumber) === batchNumber &&
              r.restockedAt &&
              isBefore(r.restockedAt, legacyStart)
          )
          .reduce((s, r) => s + r.qtyReturned, 0)

      const sumOutBefore = allDOItems
        .filter(
          (item) =>
            item.sku === sku &&
            normalizeBatchNumber(item.batchNumber) === batchNumber &&
            isBefore(item.distributionOrder.distributionDate, legacyStart)
        )
        .reduce((s, item) => s + item.qtySent, 0)

      const balanceOpening = baselineQty + sumInBefore - sumOutBefore

      const inMonth = (d: Date | null) =>
        d !== null &&
        (isEqual(d, legacyStart) || isAfter(d, legacyStart)) &&
        (isEqual(d, legacyEnd) || isBefore(d, legacyEnd))

      const transferIn =
        allTransfers
          .filter(
            (pt) =>
              pt.sku === sku && normalizeBatchNumber(pt.batchNumber) === batchNumber && inMonth(pt.receivedAt)
          )
          .reduce((s, pt) => s + pt.qtyProduced, 0) +
        allHandovers
          .filter(
            (h) =>
              h.category === sku && normalizeBatchNumber(h.batchNo) === batchNumber && inMonth(h.handover.date)
          )
          .reduce((s, h) => s + h.netToWarehousePcs, 0) +
        allReturns
          .filter(
            (r) =>
              r.sku === sku && normalizeBatchNumber(r.batchNumber) === batchNumber && inMonth(r.restockedAt)
          )
          .reduce((s, r) => s + r.qtyReturned, 0)

      const doItemsDuringMonth = allDOItems.filter(
        (item) =>
          item.sku === sku &&
          normalizeBatchNumber(item.batchNumber) === batchNumber &&
          inMonth(item.distributionOrder.distributionDate)
      )
      const transferOut = doItemsDuringMonth.reduce((s, item) => s + item.qtySent, 0)
      const balanceCarryForward = balanceOpening + transferIn - transferOut

      if (balanceOpening !== 0 || transferIn !== 0 || transferOut !== 0 || balanceCarryForward !== 0) {
        const formattedDate = `01/${String(month).padStart(2, "0")}/${year}`
        reportData.push({
          date: formattedDate,
          productionDate: decodeBatchProductionDate(batchNumber),
          sku,
          batchNumber,
          balanceOpening,
          transferIn,
          transferOut,
          balanceCarryForward,
          preparedBy: doItemsDuringMonth[0]?.distributionOrder.createdBy?.name || "-",
        })
      }
    }

    reportData.sort((a, b) => a.batchNumber.localeCompare(b.batchNumber))
    return { success: true, data: reportData }
  } catch (error) {
    console.error("Error fetching monthly report:", error)
    return { success: false, error: "Failed to fetch monthly report" }
  }
}

// 3. Set Opening Stock (System Initialization) — writes atomically to WarehouseStockLedger & InventoryBatch
export async function setOpeningStock(data: {
  batchNumber: string
  sku: string
  openingQty: number
  openingLooseBottles?: number
  month: number
  year: number
  userId: string
  mode?: "add" | "set"
}) {
  try {
    const normSku = normalizeWarehouseSku(data.sku) || data.sku.trim()
    const normBatch = normalizeBatchNumber(data.batchNumber)
    const normQty = toTotalBottles(normSku, Number(data.openingQty) || 0, Number(data.openingLooseBottles) || 0)

    const existing = await prisma.warehouseOpeningStock.findFirst({
      where: {
        sku: normSku,
        batchNumber: normBatch,
        month: data.month,
        year: data.year,
      },
    })

    const openingDate = new Date(Date.UTC(data.year, data.month - 1, 1, 0, 0, 0))

    if (existing) {
      const isSetMode = data.mode === "set"
      const prevBottles =
        existing.openingTotalBottles > 0
          ? existing.openingTotalBottles
          : toTotalBottles(normSku, existing.openingQty, existing.openingLooseBottles || 0).totalBottles

      const deltaBottles = isSetMode ? normQty.totalBottles - prevBottles : normQty.totalBottles
      const nextTotalBottles = Math.max(0, prevBottles + deltaBottles)
      const nextSplit = fromTotalBottles(normSku, nextTotalBottles)

      await prisma.$transaction(async (tx) => {
        await tx.warehouseOpeningStock.update({
          where: { id: existing.id },
          data: {
            openingQty: nextSplit.qtyCartons,
            openingLooseBottles: nextSplit.qtyLooseBottles,
            openingTotalBottles: nextTotalBottles,
            setById: data.userId,
          },
        })

        if (deltaBottles !== 0) {
          await postStockLedgerEntries(
            tx,
            [
              {
                idempotencyKey: `OPENING-ADJ:${existing.id}:${Date.now()}`,
                movementDate: openingDate,
                direction: deltaBottles > 0 ? "IN" : "OUT",
                category: deltaBottles > 0 ? "OPENING_BALANCE" : "ADJUSTMENT_OUT",
                sku: normSku,
                batchNumber: normBatch,
                totalBottles: Math.abs(deltaBottles),
                destination: "WAREHOUSE",
                remarks: `Opening Stock ${isSetMode ? "Adjusted" : "Added"} (${String(data.month).padStart(
                  2,
                  "0"
                )}/${data.year})`,
                sourceType: "OPENING",
                sourceId: existing.id,
                sourceReferenceNo: `OPEN-${data.year}${String(data.month).padStart(2, "0")}`,
                createdById: data.userId,
              },
            ],
            { allowNegativeBalance: true }
          )
        }
      })
    } else {
      await prisma.$transaction(async (tx) => {
        const created = await tx.warehouseOpeningStock.create({
          data: {
            batchNumber: normBatch,
            sku: normSku,
            openingQty: normQty.qtyCartons,
            openingLooseBottles: normQty.qtyLooseBottles,
            openingTotalBottles: normQty.totalBottles,
            month: data.month,
            year: data.year,
            setById: data.userId,
          },
        })

        if (normQty.totalBottles > 0) {
          await postStockLedgerEntries(tx, [
            {
              idempotencyKey: `OPENING:${created.id}`,
              movementDate: openingDate,
              direction: "IN",
              category: "OPENING_BALANCE",
              sku: normSku,
              batchNumber: normBatch,
              totalBottles: normQty.totalBottles,
              destination: "WAREHOUSE",
              remarks: `Opening Stock (${String(data.month).padStart(2, "0")}/${data.year})`,
              sourceType: "OPENING",
              sourceId: created.id,
              sourceReferenceNo: `OPEN-${data.year}${String(data.month).padStart(2, "0")}`,
              createdById: data.userId,
            },
          ])
        }
      })
    }

    revalidatePath("/forms/warehouse/reports/opening-stock")
    revalidatePath("/forms/warehouse/reports/monthly")
    revalidatePath("/forms/warehouse/reports/balancing")
    revalidatePath("/forms/warehouse/dashboard")
    revalidatePath("/forms/warehouse/overview")

    return { success: true }
  } catch (error) {
    console.error("Error setting opening stock:", error)
    return { success: false, error: "Failed to set opening stock" }
  }
}

// 4. Get Existing Opening Stocks
export async function getOpeningStocks() {
  try {
    const data = await prisma.warehouseOpeningStock.findMany({
      include: {
        setBy: true,
      },
      orderBy: [{ year: "desc" }, { month: "desc" }, { createdAt: "desc" }],
    })
    return { success: true, data }
  } catch (error) {
    console.error("Error fetching opening stocks:", error)
    return { success: false, error: "Failed to fetch opening stocks" }
  }
}
