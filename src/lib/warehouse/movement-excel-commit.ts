import "server-only"

import { randomBytes, randomUUID } from "node:crypto"
import type { PrismaClient } from "@prisma/client"
import {
  buildGroupedDOsFromOutRows,
  type CommitWarehouseMovementPayload,
  type CommitWarehouseMovementResult,
  type WarehouseSkuId,
} from "./movement-excel-types"
import { computeOpeningTopups } from "./movement-excel-parser"
import { normalizeBatchNumber } from "./batchFormat"
import { getBottlesPerCarton, toTotalBottles } from "./stockUnits"
import {
  postStockLedgerEntries,
  recomputeInventoryBatchFromLedger,
  resolveBatchAvailableBottles,
  resolveDeliveryChannelType,
  resolveOutMovementCategory,
  type StockLedgerEntryInput,
} from "./stock-ledger-service"

function mytDateFromISO(dateISO: string, hour = 10, minute = 0): Date {
  const safe = /^\d{4}-\d{2}-\d{2}$/.test(dateISO) ? dateISO : new Date().toISOString().slice(0, 10)
  return new Date(`${safe}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00+08:00`)
}

function mytDayKey(date: Date): string {
  return new Date(date.getTime() + 8 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

function skuLabel(sku: WarehouseSkuId): string {
  switch (sku) {
    case "p425_24":
      return "Bubbles O2 425ml x 24"
    case "p800_20":
      return "Bubbles O2 800ml x 20"
    case "p800_12":
      return "Bubbles O2 800ml x 12"
    case "p425_6":
      return "Bubbles O2 425ml x 6"
  }
}

export async function commitWarehouseMovementImport(
  prisma: PrismaClient,
  payload: CommitWarehouseMovementPayload,
  userId: string,
  userName: string
): Promise<CommitWarehouseMovementResult> {
  const includedInRows = payload.inRows.filter((r) => r.included && (r.totalBottles > 0 || r.qty > 0))
  const includedOutRows = payload.outRows.filter((r) => r.included && (r.totalBottles > 0 || r.qty > 0))
  const skippedDuplicates =
    payload.inRows.filter((r) => !r.included && r.isDuplicate).length +
    payload.outRows.filter((r) => !r.included && r.isDuplicate).length

  if (includedInRows.length === 0 && includedOutRows.length === 0) {
    return {
      success: false,
      error: "No rows selected for import. Please include at least one IN or OUT row.",
    }
  }

  // Normalize all rows' batch numbers and exact bottle totals before committing
  const cleanInRows = includedInRows.map((r) => {
    const batchNumber = normalizeBatchNumber(r.batchNumber)
    const totalBottles =
      r.totalBottles > 0 ? r.totalBottles : toTotalBottles(r.sku, r.qty, r.qtyLooseBottles || 0).totalBottles
    const pack = getBottlesPerCarton(r.sku)
    return {
      ...r,
      batchNumber,
      qty: Math.floor(totalBottles / pack),
      qtyLooseBottles: totalBottles % pack,
      totalBottles,
    }
  })

  const cleanOutRows = includedOutRows.map((r) => {
    const batchNumber = normalizeBatchNumber(r.batchNumber)
    const totalBottles =
      r.totalBottles > 0 ? r.totalBottles : toTotalBottles(r.sku, r.qty, r.qtyLooseBottles || 0).totalBottles
    const pack = getBottlesPerCarton(r.sku)
    return {
      ...r,
      batchNumber,
      qty: Math.floor(totalBottles / pack),
      qtyLooseBottles: totalBottles % pack,
      totalBottles,
    }
  })

  // Sort chronologically so ledger entries flow Jul -> Dec cleanly
  cleanInRows.sort((a, b) => a.dateISO.localeCompare(b.dateISO))
  cleanOutRows.sort((a, b) => a.dateISO.localeCompare(b.dateISO))

  // Check prior completed import of identical fileHash
  if (!payload.forceReimport) {
    const prior = await prisma.warehouseMovementImportBatch.findFirst({
      where: { fileHash: payload.fileHash, status: "COMPLETED" },
      orderBy: { createdAt: "desc" },
    })
    if (prior) {
      return {
        success: false,
        error: `This exact Excel file ("${prior.fileName}") was already imported on ${prior.createdAt.toLocaleString(
          "en-GB"
        )}. Enable "Force Re-import" or rollback the previous batch first.`,
      }
    }
  }

  const groupedDOs = buildGroupedDOsFromOutRows(cleanOutRows)

  // Fetch current live inventory balances (in exact bottles)
  const existingInvRows = await prisma.inventoryBatch.findMany({
    select: {
      sku: true,
      batchNumber: true,
      availableBalance: true,
      availableBottles: true,
      totalBottlesIn: true,
      totalBottlesOut: true,
    },
  })
  const existingBottlesMap = new Map<string, number>()
  for (const inv of existingInvRows) {
    existingBottlesMap.set(`${inv.sku}|${inv.batchNumber}`, resolveBatchAvailableBottles(inv))
  }

  // Fetch existing RECEIVED ProductionTransfers to avoid duplicating already-logged Production IN rows
  const existingTransfers = await prisma.productionTransfer.findMany({
    where: { status: "RECEIVED" },
    select: { sku: true, batchNumber: true, qtyProduced: true, receivedAt: true },
  })
  const existingTransferKeySet = new Set<string>()
  for (const t of existingTransfers) {
    if (!t.receivedAt) continue
    existingTransferKeySet.add(`${mytDayKey(t.receivedAt)}|${t.sku}|${t.batchNumber}|${t.qtyProduced}`)
  }

  const inRowsToCreate: typeof cleanInRows = []
  let inTransfersSkipped = 0
  for (const row of cleanInRows) {
    const key = `${row.dateISO}|${row.sku}|${row.batchNumber}|${row.qty}`
    if (!row.isReturn && existingTransferKeySet.has(key)) {
      inTransfersSkipped++
      continue
    }
    inRowsToCreate.push(row)
  }

  // Chronological exact-bottle Opening Stock shortfalls
  const openingTopups = computeOpeningTopups({
    inRows: inRowsToCreate,
    outRows: cleanOutRows,
    periodMonth: payload.periodMonth,
    periodYear: payload.periodYear,
    existingBottlesBalances: existingBottlesMap,
  })

  // Pre-compute existing DO & GatePass daily sequence counters
  const uniqueDateKeys = Array.from(new Set(groupedDOs.map((g) => g.dateISO.replace(/-/g, ""))))
  const doSeqByDate = new Map<string, number>()
  const gpSeqByDate = new Map<string, number>()

  for (const dateKey of uniqueDateKeys) {
    const [latestDo, latestGp] = await Promise.all([
      prisma.distributionOrder.findFirst({
        where: { doNumber: { startsWith: `DO-${dateKey}-` } },
        orderBy: { doNumber: "desc" },
        select: { doNumber: true },
      }),
      prisma.warehouseGatePass.findFirst({
        where: { gatePassNo: { startsWith: `GP-${dateKey}-` } },
        orderBy: { gatePassNo: "desc" },
        select: { gatePassNo: true },
      }),
    ])
    doSeqByDate.set(dateKey, Number(latestDo?.doNumber.slice(`DO-${dateKey}-`.length) || 0))
    gpSeqByDate.set(dateKey, Number(latestGp?.gatePassNo.slice(`GP-${dateKey}-`.length) || 0))
  }

  const sheetNames = payload.sheetNames?.length ? payload.sheetNames : [payload.sheetName]

  const result = await prisma.$transaction(
    async (tx) => {
      // Create Import Batch header first so every child record carries importBatchId for clean rollback
      const importBatch = await tx.warehouseMovementImportBatch.create({
        data: {
          fileName: payload.fileName,
          fileHash: payload.fileHash,
          sheetName: payload.sheetName,
          sheetCount: sheetNames.length,
          sheetNamesJson: sheetNames,
          periodMonth: payload.periodMonth,
          periodYear: payload.periodYear,
          inRowsCount: inRowsToCreate.length,
          outRowsCount: cleanOutRows.length,
          doCreatedCount: groupedDOs.length,
          gatePassCount: groupedDOs.length,
          openingTopupCount: openingTopups.length,
          skippedDuplicates,
          status: "COMPLETED",
          importedById: userId,
        },
      })

      const ledgerQueue: StockLedgerEntryInput[] = []

      // 1. Seed Opening Stock shortfalls (first day of the shortfall month)
      let openingTopupCartons = 0
      let openingTopupBottles = 0
      for (const topup of openingTopups) {
        const pack = getBottlesPerCarton(topup.sku)
        const addCartons = Math.floor(topup.shortfallBottles / pack)
        const addLoose = topup.shortfallBottles % pack
        openingTopupCartons += addCartons
        openingTopupBottles += topup.shortfallBottles

        const existingOs = await tx.warehouseOpeningStock.findUnique({
          where: {
            sku_batchNumber_month_year: {
              sku: topup.sku,
              batchNumber: topup.batchNumber,
              month: topup.month,
              year: topup.year,
            },
          },
        })

        let osId: string
        if (existingOs) {
          const updatedOs = await tx.warehouseOpeningStock.update({
            where: { id: existingOs.id },
            data: {
              openingQty: { increment: addCartons },
              openingLooseBottles: { increment: addLoose },
              openingTotalBottles: { increment: topup.shortfallBottles },
              setById: userId,
            },
          })
          osId = updatedOs.id
        } else {
          const createdOs = await tx.warehouseOpeningStock.create({
            data: {
              sku: topup.sku,
              batchNumber: topup.batchNumber,
              openingQty: addCartons,
              openingLooseBottles: addLoose,
              openingTotalBottles: topup.shortfallBottles,
              month: topup.month,
              year: topup.year,
              importBatchId: importBatch.id,
              setById: userId,
            },
          })
          osId = createdOs.id
        }

        ledgerQueue.push({
          idempotencyKey: `IMPORT:${importBatch.id}:OPEN:${topup.sku}:${topup.batchNumber}:${topup.year}${topup.month}`,
          movementDate: new Date(Date.UTC(topup.year, topup.month - 1, 1, 0, 0, 0)),
          direction: "IN",
          category: "OPENING_BALANCE",
          sku: topup.sku,
          batchNumber: topup.batchNumber,
          totalBottles: topup.shortfallBottles,
          destination: "WAREHOUSE",
          remarks: `Auto Opening Stock (${String(topup.month).padStart(2, "0")}/${topup.year} — ${payload.fileName})`,
          sourceType: "OPENING",
          sourceId: osId,
          sourceReferenceNo: `OPEN-${topup.year}${String(topup.month).padStart(2, "0")}`,
          importBatchId: importBatch.id,
          createdById: userId,
        })
      }

      // 2. Create ProductionTransfer (non-return IN) & GoodsReturnNote (customer return IN like RETURN MYNEWS)
      let inTransfersCreated = 0
      let inReturnsCreated = 0
      const transferRecordsToCreate: Array<{
        id: string
        sku: string
        batchNumber: string
        qtyProduced: number
        status: "RECEIVED"
        receivedById: string
        receivedAt: Date
        remarks: string
        importBatchId: string
      }> = []

      for (const row of inRowsToCreate) {
        const receivedAt = mytDateFromISO(row.dateISO, 9, 0)
        if (row.isReturn) {
          const retNote = await tx.goodsReturnNote.create({
            data: {
              distributionOrderId: null,
              customerName: row.remarks.replace(/^WAREHOUSE\s*\(?\s*/i, "").replace(/\)$/, "").trim() || "CUSTOMER RETURN",
              sku: row.sku,
              batchNumber: row.batchNumber,
              qtyReturned: row.qty,
              qtyLooseBottles: row.qtyLooseBottles,
              totalBottles: row.totalBottles,
              reason: "WRONG_PO",
              remarks: row.remarks,
              status: "RESTOCKED",
              loggedAt: receivedAt,
              restockedAt: receivedAt,
              restockedBy: userName,
              restockedReason: `Imported from ${payload.fileName} (${row.sheetName})`,
            },
          })
          inReturnsCreated++

          ledgerQueue.push({
            idempotencyKey: `IMPORT:${importBatch.id}:IN:${row.id}`,
            movementDate: receivedAt,
            direction: "IN",
            category: "CUSTOMER_RETURN_IN",
            sku: row.sku,
            batchNumber: row.batchNumber,
            totalBottles: row.totalBottles,
            destination: "WAREHOUSE",
            remarks: row.remarks,
            sourceType: "RETURN",
            sourceId: retNote.id,
            sourceReferenceNo: `RET-IMP-${retNote.id.slice(0, 6).toUpperCase()}`,
            importBatchId: importBatch.id,
            createdById: userId,
          })
        } else {
          const transferId = randomUUID()
          transferRecordsToCreate.push({
            id: transferId,
            sku: row.sku,
            batchNumber: row.batchNumber,
            qtyProduced: row.qty,
            status: "RECEIVED",
            receivedById: userId,
            receivedAt,
            remarks: row.remarks || "WAREHOUSE",
            importBatchId: importBatch.id,
          })
          inTransfersCreated++

          ledgerQueue.push({
            idempotencyKey: `IMPORT:${importBatch.id}:IN:${row.id}`,
            movementDate: receivedAt,
            direction: "IN",
            category: "PRODUCTION_TRANSFER",
            sku: row.sku,
            batchNumber: row.batchNumber,
            totalBottles: row.totalBottles,
            destination: "WAREHOUSE",
            remarks: row.remarks || "WAREHOUSE",
            sourceType: "TRANSFER",
            sourceId: transferId,
            sourceReferenceNo: `IMP-${row.sheetName}`,
            importBatchId: importBatch.id,
            createdById: userId,
          })
        }
      }

      if (transferRecordsToCreate.length > 0) {
        await tx.productionTransfer.createMany({ data: transferRecordsToCreate })
      }

      // 3. Bulk-prepare DistributionOrders, DOLineItems, TrackingEvents & Completed GatePasses
      const doRowsToCreate: Array<any> = []
      const doItemRowsToCreate: Array<any> = []
      const trackingEventsToCreate: Array<any> = []
      const gatePassRowsToCreate: Array<any> = []
      const gatePassItemRowsToCreate: Array<any> = []
      const gpTokenRowsToCreate: Array<any> = []
      const gpStatusEventRowsToCreate: Array<any> = []
      const gpDoLinkRowsToCreate: Array<any> = []

      for (const group of groupedDOs) {
        const dateKey = group.dateISO.replace(/-/g, "")
        const nextDoSeq = (doSeqByDate.get(dateKey) || 0) + 1
        doSeqByDate.set(dateKey, nextDoSeq)
        const doNumber = `DO-${dateKey}-${String(nextDoSeq).padStart(4, "0")}`

        const nextGpSeq = (gpSeqByDate.get(dateKey) || 0) + 1
        gpSeqByDate.set(dateKey, nextGpSeq)
        const gatePassNo = `GP-${dateKey}-${String(nextGpSeq).padStart(4, "0")}`

        const distOrderId = randomUUID()
        const gatePassId = randomUUID()
        const distributionDate = mytDateFromISO(group.dateISO, 10, 0)
        const deliveryType =
          group.deliveryType || resolveDeliveryChannelType(group.distributionMethod, group.destination)
        const movementCategory = resolveOutMovementCategory(group.distributionMethod, group.destination)

        doRowsToCreate.push({
          id: distOrderId,
          doNumber,
          distributionDate,
          destination: group.destination,
          distributionMethod: group.distributionMethod,
          movementCategory,
          deliveryType,
          vehicleNo: group.vehicleNo || null,
          driverName: null,
          sponsorshipDetails: group.distributionMethod === "Sponsorship" ? group.destination : null,
          importBatchId: importBatch.id,
          createdById: userId,
          status: "DELIVERED",
        })

        for (const item of group.items) {
          const lineId = randomUUID()
          doItemRowsToCreate.push({
            id: lineId,
            distributionOrderId: distOrderId,
            sku: item.sku,
            batchNumber: item.batchNumber,
            qtySent: item.qty,
            qtyLooseBottles: item.qtyLooseBottles,
            totalBottles: item.totalBottles,
          })

          ledgerQueue.push({
            idempotencyKey: `DO:${distOrderId}:${lineId}`,
            movementDate: distributionDate,
            direction: "OUT",
            category: movementCategory,
            sku: item.sku,
            batchNumber: item.batchNumber,
            qtyCartons: item.qty,
            qtyLooseBottles: item.qtyLooseBottles,
            totalBottles: item.totalBottles,
            vehicleNo: group.vehicleNo || null,
            deliveryType,
            destination: group.destination,
            remarks: group.destination,
            sourceType: "DO",
            sourceId: distOrderId,
            sourceReferenceNo: doNumber,
            importBatchId: importBatch.id,
            createdById: userId,
          })
        }

        trackingEventsToCreate.push(
          {
            distributionOrderId: distOrderId,
            eventType: "DISPATCHED",
            locationStatus: "UNAVAILABLE",
            remarks: `Imported from ${payload.fileName} (${group.sheetName})`,
            recordedById: userId,
            recordedAt: mytDateFromISO(group.dateISO, 10, 15),
          },
          {
            distributionOrderId: distOrderId,
            eventType: "DELIVERED",
            locationStatus: "UNAVAILABLE",
            remarks: `Historical delivery imported (${group.destination})`,
            recordedById: userId,
            recordedAt: mytDateFromISO(group.dateISO, 15, 0),
          }
        )

        const tCreate = mytDateFromISO(group.dateISO, 8, 30)
        const tAck = mytDateFromISO(group.dateISO, 8, 45)
        const tReady = mytDateFromISO(group.dateISO, 9, 0)
        const tCheckIn = mytDateFromISO(group.dateISO, 9, 15)
        const tLoadStart = mytDateFromISO(group.dateISO, 9, 25)
        const tLoadEnd = mytDateFromISO(group.dateISO, 9, 55)
        const tCheckOut = mytDateFromISO(group.dateISO, 10, 5)
        const tComplete = mytDateFromISO(group.dateISO, 10, 10)

        gatePassRowsToCreate.push({
          id: gatePassId,
          gatePassNo,
          status: "COMPLETED",
          purpose: deliveryType === "PICKUP" ? "Customer Self-Pickup" : "Outbound Delivery",
          requestedPickupAt: distributionDate,
          pickupLocation: "Bubbles O2 Factory Warehouse",
          destination: group.destination,
          customerName: group.destination,
          plannedPalletQty: 0,
          actualPalletQty: 0,
          transportCompany: group.distributionMethod,
          vehicleNo: group.vehicleNo || null,
          checkedInVehicleNo: group.vehicleNo || null,
          internalRemarks: `Imported from ${payload.fileName} (${group.sheetName}) [batch:${importBatch.id}]`,
          warehouseRemarks: `Linked to ${doNumber}`,
          createdById: userId,
          customerSubmittedAt: tCreate,
          warehouseAcknowledgedAt: tAck,
          readyAt: tReady,
          checkedInAt: tCheckIn,
          loadingStartedAt: tLoadStart,
          loadingCompletedAt: tLoadEnd,
          checkedOutAt: tCheckOut,
          completedAt: tComplete,
        })

        const skuTotals = new Map<WarehouseSkuId, number>()
        for (const item of group.items) {
          skuTotals.set(item.sku, (skuTotals.get(item.sku) || 0) + Math.max(1, item.qty))
        }
        let sortIdx = 0
        for (const [sku, qty] of skuTotals.entries()) {
          gatePassItemRowsToCreate.push({
            gatePassId,
            sku,
            description: skuLabel(sku),
            uom: "BOX",
            plannedQty: qty,
            actualQty: qty,
            sortOrder: sortIdx++,
          })
        }

        gpTokenRowsToCreate.push({
          gatePassId,
          publicCode: `GP${randomBytes(5).toString("hex").toUpperCase()}`,
        })

        gpStatusEventRowsToCreate.push(
          {
            gatePassId,
            fromStatus: null,
            toStatus: "COMPLETED",
            actorType: "SYSTEM",
            actorUserId: userId,
            actorLabel: `${userName} (Excel Import)`,
            remarks: `Historical gatepass imported for ${doNumber} (${group.sheetName})`,
            occurredAt: tComplete,
          }
        )

        gpDoLinkRowsToCreate.push({
          gatePassId,
          distributionOrderId: distOrderId,
          isPrimary: true,
          linkedById: userId,
          linkedAt: tLoadEnd,
        })
      }

      if (doRowsToCreate.length > 0) {
        await tx.distributionOrder.createMany({ data: doRowsToCreate })
        await tx.dOLineItem.createMany({ data: doItemRowsToCreate })
        await tx.distributionTrackingEvent.createMany({ data: trackingEventsToCreate })
        await tx.warehouseGatePass.createMany({ data: gatePassRowsToCreate })
        await tx.warehouseGatePassItem.createMany({ data: gatePassItemRowsToCreate })
        await tx.gatePassVerificationToken.createMany({ data: gpTokenRowsToCreate })
        await tx.gatePassStatusEvent.createMany({ data: gpStatusEventRowsToCreate })
        await tx.gatePassDeliveryOrder.createMany({ data: gpDoLinkRowsToCreate })
      }

      // 4. Post ALL entries atomically into WarehouseStockLedger & update InventoryBatch
      const ledgerResult = await postStockLedgerEntries(tx, ledgerQueue, {
        allowNegativeBalance: true, // Opening top-ups already cover shortfalls chronologically
        skipAdvisoryLock: true,
      })

      const totalInCartons = inRowsToCreate.reduce((s, r) => s + r.qty, 0)
      const totalInBottles = inRowsToCreate.reduce((s, r) => s + r.totalBottles, 0)
      const totalOutCartons = cleanOutRows.reduce((s, r) => s + r.qty, 0)
      const totalOutBottles = cleanOutRows.reduce((s, r) => s + r.totalBottles, 0)

      const summary = {
        inTransfersCreated,
        inReturnsCreated,
        inTransfersSkipped,
        openingTopupsCreated: openingTopups.length,
        openingTopupCartons,
        openingTopupBottles,
        dosCreated: groupedDOs.length,
        doLineItemsCreated: doItemRowsToCreate.length,
        gatePassesCreated: groupedDOs.length,
        ledgerEntriesPosted: ledgerResult.postedCount,
        totalInCartons,
        totalOutCartons,
        totalInBottles,
        totalOutBottles,
        skippedDuplicates,
      }

      await tx.warehouseMovementImportBatch.update({
        where: { id: importBatch.id },
        data: { summaryJson: summary },
      })

      await tx.auditLog.create({
        data: {
          userId,
          userName,
          action: "WAREHOUSE_EXCEL_MOVEMENT_IMPORTED",
          details: JSON.stringify({
            batchId: importBatch.id,
            fileName: payload.fileName,
            sheetNames,
            summary,
          }),
        },
      })

      return { batchId: importBatch.id, summary }
    },
    { maxWait: 15000, timeout: 120000 }
  )

  return {
    success: true,
    batchId: result.batchId,
    summary: result.summary,
  }
}

/**
 * Cleanly roll back a committed WarehouseMovementImportBatch:
 * deletes all ledger rows, DOs, linked GatePasses, ProductionTransfers, and OpeningStocks
 * tagged with `importBatchId`, then recomputes every affected `InventoryBatch` from the ledger.
 */
export async function rollbackWarehouseMovementImport(
  prisma: PrismaClient,
  batchId: string,
  actorId: string,
  actorName: string
): Promise<{ success: boolean; error?: string; affectedBatches?: number; removedLedgerEntries?: number }> {
  try {
    const batch = await prisma.warehouseMovementImportBatch.findUnique({
      where: { id: batchId },
    })
    if (!batch) {
      return { success: false, error: "Import batch not found." }
    }
    if (batch.status === "ROLLED_BACK" || batch.rolledBackAt) {
      return { success: false, error: "This import batch has already been rolled back." }
    }

    const res = await prisma.$transaction(
      async (tx) => {
        // 1. Collect all affected (sku, batchNumber) pairs from ledger entries before deletion
        const ledgerRows = await tx.warehouseStockLedger.findMany({
          where: { importBatchId: batchId },
          select: { id: true, sku: true, batchNumber: true, sourceType: true, sourceId: true },
        })
        const affectedPairs = new Set<string>()
        const returnIds: string[] = []
        for (const r of ledgerRows) {
          affectedPairs.add(`${r.sku}|${r.batchNumber}`)
          if (r.sourceType === "RETURN" && r.sourceId) returnIds.push(r.sourceId)
        }

        // 2. Delete ledger entries for this batch
        const deletedLedger = await tx.warehouseStockLedger.deleteMany({
          where: { importBatchId: batchId },
        })

        // 3. Find and delete linked GatePasses & DOs created by this batch
        const batchDOs = await tx.distributionOrder.findMany({
          where: { importBatchId: batchId },
          select: { id: true, gatePassLinks: { select: { gatePassId: true } } },
        })
        const gpIds = Array.from(
          new Set(batchDOs.flatMap((d) => d.gatePassLinks.map((l) => l.gatePassId)))
        )

        if (batchDOs.length > 0) {
          await tx.distributionOrder.deleteMany({
            where: { importBatchId: batchId },
          })
        }
        if (gpIds.length > 0) {
          await tx.warehouseGatePass.deleteMany({
            where: { id: { in: gpIds } },
          })
        }

        // 4. Delete ProductionTransfers, GoodsReturnNotes, and WarehouseOpeningStocks created by this batch
        await tx.productionTransfer.deleteMany({ where: { importBatchId: batchId } })
        await tx.warehouseOpeningStock.deleteMany({ where: { importBatchId: batchId } })
        if (returnIds.length > 0) {
          await tx.goodsReturnNote.deleteMany({ where: { id: { in: returnIds } } })
        }

        // 5. Recompute every affected InventoryBatch strictly from remaining WarehouseStockLedger
        for (const pair of affectedPairs) {
          const [sku, batchNumber] = pair.split("|")
          await recomputeInventoryBatchFromLedger(tx, sku, batchNumber)
        }

        // 6. Mark batch ROLLED_BACK
        await tx.warehouseMovementImportBatch.update({
          where: { id: batchId },
          data: {
            status: "ROLLED_BACK",
            rolledBackAt: new Date(),
            rolledBackById: actorId,
          },
        })

        await tx.auditLog.create({
          data: {
            userId: actorId,
            userName: actorName,
            action: "WAREHOUSE_EXCEL_MOVEMENT_ROLLED_BACK",
            details: JSON.stringify({
              batchId,
              fileName: batch.fileName,
              removedLedgerEntries: deletedLedger.count,
              affectedBatches: affectedPairs.size,
            }),
          },
        })

        return {
          affectedBatches: affectedPairs.size,
          removedLedgerEntries: deletedLedger.count,
        }
      },
      { maxWait: 15000, timeout: 120000 }
    )

    return { success: true, ...res }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to roll back import batch."
    console.error("Rollback import error:", error)
    return { success: false, error: message }
  }
}
