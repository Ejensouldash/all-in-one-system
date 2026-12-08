import { randomUUID } from "node:crypto"
import { PrismaClient, type GatePassStatus } from "@prisma/client"
import {
  buildGroupedDOsFromOutRows,
  getSkuLabel,
  type CommitWarehouseMovementPayload,
  type CommitWarehouseMovementResult,
  type WarehouseSkuId,
} from "./movement-excel-types"

/**
 * Converts a YYYY-MM-DD Malaysian date into a UTC Date at a specific MYT hour
 * (e.g., 08:00 MYT = 00:00 UTC), ensuring consistent MYT day grouping in reports.
 */
function mytDateAt(dateISO: string, hourMyt: number, minuteMyt = 0): Date {
  const [y, m, d] = dateISO.split("-").map(Number)
  return new Date(Date.UTC(y, m - 1, d, hourMyt - 8, minuteMyt, 0, 0))
}

function compactDateKey(dateISO: string): string {
  return dateISO.replace(/-/g, "")
}

export async function commitWarehouseMovementImport(
  prisma: PrismaClient,
  payload: CommitWarehouseMovementPayload,
  actorUserId: string,
  actorUserName: string
): Promise<CommitWarehouseMovementResult> {
  try {
    // 1. Idempotency check by fileHash unless forceReimport is explicitly enabled
    if (!payload.forceReimport) {
      const existingBatch = await prisma.warehouseMovementImportBatch.findFirst({
        where: {
          fileHash: payload.fileHash,
          status: "COMPLETED",
        },
        orderBy: { createdAt: "desc" },
      })
      if (existingBatch) {
        return {
          success: false,
          error: `This Excel file (${existingBatch.fileName}) was already imported on ${existingBatch.createdAt.toISOString().slice(0, 10)}. Enable "Force Re-import" if you intentionally want to import it again.`,
        }
      }
    }

    const includedInRows = payload.inRows.filter((r) => r.included && r.qty > 0 && r.batchNumber.trim())
    const includedOutRows = payload.outRows.filter((r) => r.included && r.qty > 0 && r.batchNumber.trim())
    const skippedDuplicates = payload.outRows.filter((r) => r.isDuplicate && !r.included).length

    if (includedInRows.length === 0 && includedOutRows.length === 0) {
      return {
        success: false,
        error: "No included IN or OUT movement rows were selected for import.",
      }
    }

    const groupedDOs = buildGroupedDOsFromOutRows(includedOutRows)

    // 2. Load existing ProductionTransfer records in the target month to avoid duplicating
    // transfers that already came from Production Daily Reports (e.g. Sept 7-11).
    const monthStartUtc = new Date(Date.UTC(payload.periodYear, payload.periodMonth - 1, 1, -8, 0, 0, 0))
    const monthEndUtc = new Date(Date.UTC(payload.periodYear, payload.periodMonth, 1, -8, 0, 0, 0))

    const existingMonthTransfers =
      payload.skipExistingTransfers !== false
        ? await prisma.productionTransfer.findMany({
            where: {
              status: "RECEIVED",
              receivedAt: {
                gte: monthStartUtc,
                lt: monthEndUtc,
              },
            },
            select: {
              sku: true,
              batchNumber: true,
              qtyProduced: true,
              receivedAt: true,
            },
          })
        : []

    // Index existing transfers by (dayMYT|sku|batch|qty) to skip exact matches safely
    const existingTransferCounts = new Map<string, number>()
    for (const tr of existingMonthTransfers) {
      if (!tr.receivedAt) continue
      const mytMs = tr.receivedAt.getTime() + 8 * 3600 * 1000
      const mytDate = new Date(mytMs).toISOString().slice(0, 10)
      const key = `${mytDate}|${tr.sku}|${tr.batchNumber.trim().toUpperCase()}|${tr.qtyProduced}`
      existingTransferCounts.set(key, (existingTransferCounts.get(key) || 0) + 1)
    }

    // Filter IN rows that are NOT already in ProductionTransfer
    const inRowsToInsert: typeof includedInRows = []
    let inTransfersSkippedExisting = 0

    for (const r of includedInRows) {
      const key = `${r.dateISO}|${r.sku}|${r.batchNumber.trim().toUpperCase()}|${r.qty}`
      const existingCount = existingTransferCounts.get(key) || 0
      if (existingCount > 0) {
        existingTransferCounts.set(key, existingCount - 1)
        inTransfersSkippedExisting++
      } else {
        inRowsToInsert.push(r)
      }
    }

    // 3. Load current InventoryBatch balances for all touched (sku, batchNumber) pairs
    const touchedKeys = new Set<string>()
    for (const r of inRowsToInsert) touchedKeys.add(`${r.sku}|${r.batchNumber}`)
    for (const r of includedOutRows) touchedKeys.add(`${r.sku}|${r.batchNumber}`)

    const uniqueBatches = Array.from(touchedKeys).map((k) => {
      const [sku, batchNumber] = k.split("|")
      return { sku, batchNumber }
    })

    const existingInventory =
      uniqueBatches.length > 0
        ? await prisma.inventoryBatch.findMany({
            where: {
              OR: uniqueBatches.map((b) => ({ sku: b.sku, batchNumber: b.batchNumber })),
            },
          })
        : []

    const balanceMap = new Map<string, number>()
    for (const inv of existingInventory) {
      balanceMap.set(`${inv.sku}|${inv.batchNumber}`, inv.availableBalance)
    }

    // Calculate net IN and OUT per (sku, batchNumber)
    const inQtyByBatch = new Map<string, number>()
    const outQtyByBatch = new Map<string, number>()
    for (const r of inRowsToInsert) {
      const k = `${r.sku}|${r.batchNumber}`
      inQtyByBatch.set(k, (inQtyByBatch.get(k) || 0) + r.qty)
    }
    for (const r of includedOutRows) {
      const k = `${r.sku}|${r.batchNumber}`
      outQtyByBatch.set(k, (outQtyByBatch.get(k) || 0) + r.qty)
    }

    // Determine exact Opening Stock shortfalls so availableBalance NEVER goes negative
    const topupsToApply: Array<{ sku: string; batchNumber: string; shortfall: number }> = []
    for (const [key, outQty] of outQtyByBatch.entries()) {
      const currentBal = balanceMap.get(key) || 0
      const addedIn = inQtyByBatch.get(key) || 0
      const projected = currentBal + addedIn - outQty
      if (projected < 0) {
        const [sku, batchNumber] = key.split("|")
        topupsToApply.push({ sku, batchNumber, shortfall: Math.abs(projected) })
      }
    }

    // 4. Determine next available DO and GatePass sequence numbers per date
    const distinctDates = Array.from(new Set(groupedDOs.map((g) => g.dateISO)))
    const doSeqByDate = new Map<string, number>()
    const gpSeqByDate = new Map<string, number>()

    for (const dateISO of distinctDates) {
      const dayKey = compactDateKey(dateISO)
      const [existingDOs, existingGPs] = await Promise.all([
        prisma.distributionOrder.findMany({
          where: { doNumber: { startsWith: `DO-${dayKey}-` } },
          select: { doNumber: true },
        }),
        prisma.warehouseGatePass.findMany({
          where: { gatePassNo: { startsWith: `GP-${dayKey}-` } },
          select: { gatePassNo: true },
        }),
      ])

      let maxDoSeq = 0
      for (const d of existingDOs) {
        const seq = parseInt(d.doNumber.split("-").pop() || "0", 10)
        if (Number.isFinite(seq) && seq > maxDoSeq) maxDoSeq = seq
      }
      doSeqByDate.set(dateISO, maxDoSeq)

      let maxGpSeq = 0
      for (const gp of existingGPs) {
        const seq = parseInt(gp.gatePassNo.split("-").pop() || "0", 10)
        if (Number.isFinite(seq) && seq > maxGpSeq) maxGpSeq = seq
      }
      gpSeqByDate.set(dateISO, maxGpSeq)
    }

    // 5. Commit in clean chunks (Supabase pgBouncer-safe; avoids single massive transaction timeout)
    // Step 5A: Bulk create ProductionTransfer (IN) rows
    if (inRowsToInsert.length > 0) {
      const CHUNK = 100
      for (let i = 0; i < inRowsToInsert.length; i += CHUNK) {
        const slice = inRowsToInsert.slice(i, i + CHUNK)
        await prisma.productionTransfer.createMany({
          data: slice.map((r) => ({
            sku: r.sku,
            batchNumber: r.batchNumber,
            qtyProduced: r.qty,
            status: "RECEIVED",
            receivedById: actorUserId,
            receivedAt: mytDateAt(r.dateISO, 9, 0),
          })),
        })
      }
    }

    // Step 5B: Upsert WarehouseOpeningStock for shortfalls (bounded concurrency)
    const BATCH_CONCURRENCY = 8
    for (let i = 0; i < topupsToApply.length; i += BATCH_CONCURRENCY) {
      await Promise.all(
        topupsToApply.slice(i, i + BATCH_CONCURRENCY).map((t) =>
          prisma.warehouseOpeningStock.upsert({
            where: {
              sku_batchNumber_month_year: {
                sku: t.sku,
                batchNumber: t.batchNumber,
                month: payload.periodMonth,
                year: payload.periodYear,
              },
            },
            create: {
              sku: t.sku,
              batchNumber: t.batchNumber,
              openingQty: t.shortfall,
              month: payload.periodMonth,
              year: payload.periodYear,
              setById: actorUserId,
            },
            update: {
              openingQty: { increment: t.shortfall },
            },
          })
        )
      )
    }

    // Step 5C: Upsert InventoryBatch for all IN + Opening Topups + OUT deltas
    const topupMap = new Map<string, number>()
    for (const t of topupsToApply) {
      topupMap.set(`${t.sku}|${t.batchNumber}`, t.shortfall)
    }

    for (let i = 0; i < uniqueBatches.length; i += BATCH_CONCURRENCY) {
      await Promise.all(
        uniqueBatches.slice(i, i + BATCH_CONCURRENCY).map(({ sku, batchNumber }) => {
          const key = `${sku}|${batchNumber}`
          const addIn = (inQtyByBatch.get(key) || 0) + (topupMap.get(key) || 0)
          const addOut = outQtyByBatch.get(key) || 0
          const netDelta = addIn - addOut

          return prisma.inventoryBatch.upsert({
            where: { sku_batchNumber: { sku, batchNumber } },
            create: {
              sku,
              batchNumber,
              totalQtyIn: addIn,
              totalQtyOut: addOut,
              availableBalance: Math.max(0, netDelta),
            },
            update: {
              totalQtyIn: { increment: addIn },
              totalQtyOut: { increment: addOut },
              availableBalance: { increment: netDelta },
            },
          })
        })
      )
    }

    // Step 5D: Bulk-prepare & createMany Grouped DistributionOrders, DOLineItems,
    // TrackingEvents, WarehouseGatePasses, GatePassItems, GatePassStatusEvents & Links
    const lifecycleChain: Array<{ from: GatePassStatus | null; to: GatePassStatus; minuteOffset: number; label: string }> = [
      { from: null, to: "DRAFT", minuteOffset: 0, label: "GatePass initialized from Excel import" },
      { from: "DRAFT", to: "AWAITING_CUSTOMER", minuteOffset: 5, label: "Dispatch scheduled" },
      { from: "AWAITING_CUSTOMER", to: "CUSTOMER_SUBMITTED", minuteOffset: 10, label: "Transport details confirmed" },
      { from: "CUSTOMER_SUBMITTED", to: "WAREHOUSE_ACKNOWLEDGED", minuteOffset: 15, label: "Warehouse acknowledged dispatch" },
      { from: "WAREHOUSE_ACKNOWLEDGED", to: "PREPARING", minuteOffset: 25, label: "Stock picking and staging" },
      { from: "PREPARING", to: "READY_FOR_PICKUP", minuteOffset: 40, label: "Order staged for loading" },
      { from: "READY_FOR_PICKUP", to: "CHECKED_IN", minuteOffset: 50, label: "Vehicle checked in at security gate" },
      { from: "CHECKED_IN", to: "LOADING", minuteOffset: 60, label: "Loading in progress" },
      { from: "LOADING", to: "CHECKED_OUT", minuteOffset: 90, label: "Vehicle checked out with DO" },
      { from: "CHECKED_OUT", to: "COMPLETED", minuteOffset: 180, label: "Delivery completed" },
    ]

    const doRows: Array<{
      id: string
      doNumber: string
      distributionDate: Date
      destination: string
      distributionMethod: string
      sponsorshipDetails: string | null
      vehicleNo: string | null
      driverName: string | null
      status: "DELIVERED"
      createdById: string
    }> = []

    const doItemRows: Array<{
      id: string
      distributionOrderId: string
      sku: string
      batchNumber: string
      qtySent: number
    }> = []

    const trackingRows: Array<{
      id: string
      distributionOrderId: string
      eventType: string
      locationStatus: string
      remarks: string
      recordedById: string
      recordedAt: Date
    }> = []

    const gpRows: Array<{
      id: string
      gatePassNo: string
      status: "COMPLETED"
      purpose: string
      requestedPickupAt: Date
      pickupLocation: string
      destination: string
      customerName: string
      vehicleNo: string | null
      checkedInVehicleNo: string | null
      internalRemarks: string
      createdById: string
      customerSubmittedAt: Date
      warehouseAcknowledgedAt: Date
      readyAt: Date
      checkedInAt: Date
      loadingStartedAt: Date
      loadingCompletedAt: Date
      checkedOutAt: Date
      completedAt: Date
    }> = []

    const gpItemRows: Array<{
      id: string
      gatePassId: string
      sku: string
      description: string
      uom: string
      plannedQty: number
      actualQty: number
      sortOrder: number
    }> = []

    const gpEventRows: Array<{
      id: string
      gatePassId: string
      fromStatus: GatePassStatus | null
      toStatus: GatePassStatus
      actorType: "INTERNAL_USER"
      actorUserId: string
      actorLabel: string
      remarks: string
      occurredAt: Date
    }> = []

    const gpLinkRows: Array<{
      gatePassId: string
      distributionOrderId: string
      isPrimary: boolean
      linkedById: string
      linkedAt: Date
    }> = []

    for (const group of groupedDOs) {
      const dayKey = compactDateKey(group.dateISO)
      const nextDoSeq = (doSeqByDate.get(group.dateISO) || 0) + 1
      doSeqByDate.set(group.dateISO, nextDoSeq)
      const doNumber = `DO-${dayKey}-${String(nextDoSeq).padStart(4, "0")}`

      const nextGpSeq = (gpSeqByDate.get(group.dateISO) || 0) + 1
      gpSeqByDate.set(group.dateISO, nextGpSeq)
      const gatePassNo = `GP-${dayKey}-${String(nextGpSeq).padStart(4, "0")}`

      const doId = randomUUID()
      const gpId = randomUUID()
      const baseTime = mytDateAt(group.dateISO, 8, 0)
      const atMin = (mins: number) => new Date(baseTime.getTime() + mins * 60 * 1000)

      const vehicleNo = group.vehicleNo || null
      const destination = group.destination || "GENERAL DELIVERY"

      doRows.push({
        id: doId,
        doNumber,
        distributionDate: baseTime,
        destination,
        distributionMethod: group.distributionMethod,
        sponsorshipDetails: group.sponsorshipDetails,
        vehicleNo,
        driverName: null,
        status: "DELIVERED",
        createdById: actorUserId,
      })

      group.items.forEach((item, idx) => {
        doItemRows.push({
          id: randomUUID(),
          distributionOrderId: doId,
          sku: item.sku,
          batchNumber: item.batchNumber,
          qtySent: item.qty,
        })
        gpItemRows.push({
          id: randomUUID(),
          gatePassId: gpId,
          sku: item.sku,
          description: `${getSkuLabel(item.sku)} (Batch ${item.batchNumber})`,
          uom: "CTN",
          plannedQty: item.qty,
          actualQty: item.qty,
          sortOrder: idx,
        })
      })

      trackingRows.push(
        {
          id: randomUUID(),
          distributionOrderId: doId,
          eventType: "DISPATCHED",
          locationStatus: "UNAVAILABLE",
          remarks: `Dispatched via ${group.distributionMethod}${vehicleNo ? ` (${vehicleNo})` : ""} — Imported from ${payload.fileName}`,
          recordedById: actorUserId,
          recordedAt: atMin(90),
        },
        {
          id: randomUUID(),
          distributionOrderId: doId,
          eventType: "ARRIVED",
          locationStatus: "UNAVAILABLE",
          remarks: `Arrived at ${destination}`,
          recordedById: actorUserId,
          recordedAt: atMin(150),
        },
        {
          id: randomUUID(),
          distributionOrderId: doId,
          eventType: "DELIVERED",
          locationStatus: "UNAVAILABLE",
          remarks: `Delivered to ${destination}`,
          recordedById: actorUserId,
          recordedAt: atMin(180),
        }
      )

      gpRows.push({
        id: gpId,
        gatePassNo,
        status: "COMPLETED",
        purpose: `Outbound Distribution (${group.distributionMethod})`,
        requestedPickupAt: atMin(45),
        pickupLocation: "BubblesO2 Rantau Warehouse",
        destination,
        customerName: destination,
        vehicleNo,
        checkedInVehicleNo: vehicleNo,
        internalRemarks: `Auto-generated via Warehouse Excel AI Import (${payload.fileName}) linked to ${doNumber}`,
        createdById: actorUserId,
        customerSubmittedAt: atMin(10),
        warehouseAcknowledgedAt: atMin(15),
        readyAt: atMin(40),
        checkedInAt: atMin(50),
        loadingStartedAt: atMin(60),
        loadingCompletedAt: atMin(85),
        checkedOutAt: atMin(90),
        completedAt: atMin(180),
      })

      for (const step of lifecycleChain) {
        gpEventRows.push({
          id: randomUUID(),
          gatePassId: gpId,
          fromStatus: step.from,
          toStatus: step.to,
          actorType: "INTERNAL_USER",
          actorUserId,
          actorLabel: actorUserName,
          remarks: step.label,
          occurredAt: atMin(step.minuteOffset),
        })
      }

      gpLinkRows.push({
        gatePassId: gpId,
        distributionOrderId: doId,
        isPrimary: true,
        linkedById: actorUserId,
        linkedAt: atMin(40),
      })
    }

    const BULK_CHUNK = 250
    const insertChunked = async <T,>(items: T[], fn: (chunk: T[]) => Promise<unknown>) => {
      for (let i = 0; i < items.length; i += BULK_CHUNK) {
        await fn(items.slice(i, i + BULK_CHUNK))
      }
    }

    await insertChunked(doRows, (data) => prisma.distributionOrder.createMany({ data }))
    await insertChunked(doItemRows, (data) => prisma.dOLineItem.createMany({ data }))
    await insertChunked(trackingRows, (data) => prisma.distributionTrackingEvent.createMany({ data }))
    await insertChunked(gpRows, (data) => prisma.warehouseGatePass.createMany({ data }))
    await insertChunked(gpItemRows, (data) => prisma.warehouseGatePassItem.createMany({ data }))
    await insertChunked(gpEventRows, (data) => prisma.gatePassStatusEvent.createMany({ data }))
    await insertChunked(gpLinkRows, (data) => prisma.gatePassDeliveryOrder.createMany({ data }))

    const dosCreated = doRows.length
    const doLineItemsCreated = doItemRows.length
    const gatePassesCreated = gpRows.length
    const trackingEventsCreated = trackingRows.length

    // 6. Compute final SKU totals & record WarehouseMovementImportBatch + AuditLog
    const skuTotalsIn: Record<WarehouseSkuId, number> = { p425_24: 0, p800_20: 0, p800_12: 0, p425_6: 0 }
    const skuTotalsOut: Record<WarehouseSkuId, number> = { p425_24: 0, p800_20: 0, p800_12: 0, p425_6: 0 }
    let totalInCartons = 0
    let totalOutCartons = 0

    for (const r of inRowsToInsert) {
      skuTotalsIn[r.sku] += r.qty
      totalInCartons += r.qty
    }
    for (const r of includedOutRows) {
      skuTotalsOut[r.sku] += r.qty
      totalOutCartons += r.qty
    }

    const openingTopupCartons = topupsToApply.reduce((s, t) => s + t.shortfall, 0)

    const summary = {
      inTransfersCreated: inRowsToInsert.length,
      inTransfersSkippedExisting,
      openingTopupsApplied: topupsToApply.length,
      openingTopupCartons,
      dosCreated,
      doLineItemsCreated,
      gatePassesCreated,
      trackingEventsCreated,
      skippedDuplicates,
      totalInCartons,
      totalOutCartons,
      skuTotalsIn,
      skuTotalsOut,
    }

    const importBatch = await prisma.warehouseMovementImportBatch.create({
      data: {
        fileName: payload.fileName,
        fileHash: payload.fileHash,
        sheetName: payload.sheetName,
        periodMonth: payload.periodMonth,
        periodYear: payload.periodYear,
        inRowsCount: inRowsToInsert.length,
        outRowsCount: includedOutRows.length,
        doCreatedCount: dosCreated,
        gatePassCount: gatePassesCreated,
        openingTopupCount: topupsToApply.length,
        skippedDuplicates,
        status: "COMPLETED",
        summaryJson: summary,
        importedById: actorUserId,
      },
    })

    await prisma.auditLog.create({
      data: {
        userId: actorUserId,
        userName: actorUserName,
        action: "WAREHOUSE_EXCEL_AI_IMPORT",
        details: `Imported ${payload.fileName} (${payload.periodYear}-${String(payload.periodMonth).padStart(2, "0")}): ${inRowsToInsert.length} IN transfers (${totalInCartons} ctn), ${dosCreated} DOs & GatePasses (${totalOutCartons} ctn), ${topupsToApply.length} opening stock auto-topups (${openingTopupCartons} ctn).`,
      },
    })

    return {
      success: true,
      importBatchId: importBatch.id,
      summary,
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to commit warehouse movement import."
    console.error("Warehouse movement commit failed:", error)
    return { success: false, error: message }
  }
}
