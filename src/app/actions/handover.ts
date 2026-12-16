"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { randomBytes } from "crypto"
import { logUserAction } from "./audit"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { normalizeBatchNumber } from "@/lib/warehouse/batchFormat"
import { postStockLedgerEntries } from "@/lib/warehouse/stock-ledger-service"

// Fetch daily reports that are approved and don't have a handover yet
export async function getEligibleDailyReports() {
  try {
    const reports = await prisma.dailyReport.findMany({
      where: {
        status: 'APPROVED',
        productionHandovers: {
          none: {}
        },
        productions: {
          some: {
            batches: {
              some: {
                qty: { gt: 0 }
              }
            }
          }
        }
      },
      include: {
        productions: {
          include: {
            batches: true
          }
        },
        createdBy: true
      },
      orderBy: { createdAt: 'desc' }
    })
    return { success: true, data: reports }
  } catch (error: any) {
    console.error("Error fetching eligible reports:", error)
    return { success: false, error: error.message }
  }
}

export async function createHandover(data: any) {
  try {
    const access = await getAccessInfo()
    if (!access || !hasAnyModule(access, ["HANDOVER"])) {
      return { success: false, error: "Tiada akses untuk mencipta Production Handover." }
    }

    const rawDate = String(data.date || "").trim()
    if (!/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      return { success: false, error: "Tarikh Handover tidak sah." }
    }
    const parsedDate = new Date(`${rawDate}T00:00:00.000Z`)
    if (Number.isNaN(parsedDate.getTime())) {
      return { success: false, error: "Tarikh Handover tidak sah." }
    }

    if (!data.items || !Array.isArray(data.items) || data.items.length === 0) {
      return { success: false, error: "Handover mesti mempunyai sekurang-kurangnya 1 item pengeluaran." }
    }

    const totalNet = data.items.reduce((sum: number, item: any) => sum + (Number(item.netToWarehousePcs) || 0), 0)
    if (totalNet <= 0) {
      return { success: false, error: "Jumlah bersih ke warehouse mesti melebihi 0." }
    }

    const handoverNumber = `HO-${new Date().getFullYear().toString().substring(2)}${(new Date().getMonth() + 1).toString().padStart(2, '0')}${randomBytes(2).toString('hex').toUpperCase()}`

    const handover = await prisma.productionHandover.create({
      data: {
        handoverNumber,
        date: parsedDate,
        dailyReportId: data.dailyReportId,
        productionStaffId: access.userId,
        productionSign: data.signature,
        items: {
          create: data.items.map((item: any) => ({
            category: item.category,
            batchNo: normalizeBatchNumber(item.batchNo),
            type: item.type || "Standard",
            remarks: item.remarks ? String(item.remarks).trim() : null,
            totalProducedPcs: Number(item.totalProducedPcs),
            netToWarehousePcs: Number(item.netToWarehousePcs),
            deductions: item.deductions?.length > 0 ? {
              create: item.deductions.map((d: any) => ({
                destination: d.destination,
                qtyPcs: Number(d.qtyPcs),
                remarks: d.remarks
              }))
            } : undefined
          }))
        }
      }
    })

    revalidatePath("/forms/production")
    revalidatePath("/forms/warehouse")

    await logUserAction(
      "Created Production Handover",
      `Handover No: ${handoverNumber}, Daily Report ID: ${data.dailyReportId}. Payload: ${JSON.stringify(data)}`
    )

    return { success: true, data: handover }
  } catch (error: any) {
    console.error("Error creating handover:", error)
    return { success: false, error: error.message }
  }
}

export async function getPendingHandovers() {
  try {
    const handovers = await prisma.productionHandover.findMany({
      where: { status: 'PENDING' },
      include: {
        productionStaff: true,
        items: {
          include: { deductions: true }
        }
      },
      orderBy: { createdAt: 'desc' }
    })
    return { success: true, data: handovers }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function getHandover(id: string) {
  try {
    const handover = await prisma.productionHandover.findUnique({
      where: { id },
      include: {
        productionStaff: true,
        warehouseStaff: true,
        dailyReport: true,
        items: {
          include: { deductions: true }
        }
      }
    })
    return { success: true, data: handover }
  } catch (error: any) {
    return { success: false, error: error.message }
  }
}

export async function receiveHandover(id: string, signature: string, receiverId: string) {
  try {
    const access = await getAccessInfo()
    const effectiveReceiverId = access?.userId || receiverId

    const result = await prisma.$transaction(async (tx) => {
      // Prevent double-receive race conditions on rapid double-clicks
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`handover-receive:${id}`}))`

      const handover = await tx.productionHandover.findUnique({
        where: { id },
        include: { items: true }
      })
      if (!handover) throw new Error("Handover not found")

      // Idempotency guard: if already received/acknowledged, do NOT re-post stock
      if (handover.status === "RECEIVED" || handover.status === "ACKNOWLEDGED") {
        return { alreadyReceived: true }
      }

      // 1. Update Handover Status
      await tx.productionHandover.update({
        where: { id },
        data: {
          status: "RECEIVED",
          warehouseStaffId: effectiveReceiverId,
          warehouseSign: signature
        }
      })

      // Fetch receiver details for accurate audit in TransferIn
      const receiver = await tx.user.findUnique({
        where: { id: effectiveReceiverId },
        select: { name: true }
      })
      const receiverName = receiver?.name || "System (Auto Handover)"

      const netItems = handover.items.filter((item) => item.netToWarehousePcs > 0)

      // 2. Automatically create TransferIn Record (Warehouse Receiving) — skip if already exists
      const doNumber = `DO-${handover.handoverNumber.replace("HO-", "")}`
      const existingTransferIn = await tx.transferIn.findFirst({
        where: { doNumber },
        select: { id: true }
      })
      if (!existingTransferIn && netItems.length > 0) {
        await tx.transferIn.create({
          data: {
            doNumber,
            // The handover date is the production day the user chose, which can be backdated.
            // The warehouse record follows it, not the day the warehouse signs.
            receiveDate: handover.date,
            // Malaysia time as HH:mm, the format shift matching in daily reports parses.
            receiveTime: new Date().toLocaleTimeString("en-GB", {
              timeZone: "Asia/Kuala_Lumpur",
              hour: "2-digit",
              minute: "2-digit",
              hour12: false,
            }),
            receiverName,
            items: {
              create: netItems.map((item) => ({
                category: item.category,
                batchNo: normalizeBatchNumber(item.batchNo),
                bags: 1,
                mult: item.netToWarehousePcs
              }))
            }
          }
        })
      }

      // 3. Post immutable Stock IN entries to WarehouseStockLedger & atomically update InventoryBatch
      if (netItems.length > 0) {
        await postStockLedgerEntries(
          tx,
          netItems.map((item) => ({
            idempotencyKey: `HANDOVER:${handover.id}:${item.id}`,
            movementDate: handover.date,
            direction: "IN",
            category: "PRODUCTION_HANDOVER",
            sku: item.category,
            batchNumber: normalizeBatchNumber(item.batchNo),
            qtyCartons: item.netToWarehousePcs,
            qtyLooseBottles: 0,
            destination: "WAREHOUSE",
            remarks: item.remarks || (item.type && item.type !== "Standard" ? item.type : "WAREHOUSE"),
            sourceType: "HANDOVER",
            sourceId: handover.id,
            sourceReferenceNo: handover.handoverNumber,
            createdById: effectiveReceiverId,
          }))
        )
      }

      return { alreadyReceived: false }
    })

    revalidatePath("/forms/warehouse")
    revalidatePath("/forms/warehouse/dashboard")
    revalidatePath("/forms/warehouse/overview")
    revalidatePath("/forms/warehouse/reports/monthly")
    revalidatePath("/forms/warehouse/reports/balancing")
    revalidatePath("/forms/production")

    return { success: true, alreadyReceived: result.alreadyReceived }
  } catch (error: any) {
    console.error("Error receiving handover:", error)
    return { success: false, error: error.message }
  }
}
