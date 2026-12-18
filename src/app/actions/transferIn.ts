"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import { logUserAction } from "./audit"
import { getAccessInfo, hasAnyModule } from "@/lib/access"
import { isSystemDo, isSystemTransfer, systemTransferSource, systemDoLockMessage } from "@/lib/warehouse/systemDo"
import { isOtherLineLabel } from "@/lib/production/lineScope"
import {
  syncTransferInToWarehouseDrm,
  deleteSyncedWarehouseDrmForTransferIn,
} from "@/lib/warehouse/transferInToDrmSync"
import { getDrmReportsCountingTransferIn } from "@/lib/warehouse/transferInStockOut"
import { getTransferInBatchOptions, validateTransferInBatches } from "@/lib/warehouse/transferInBatchCheck"

// Module access must come from the DB, never from session.user.modules: the JWT
// snapshots modules at login, so a freshly granted module stays invisible to the
// gate until the user logs out and back in. See the note in src/lib/access.ts.
async function hasTransferInHistoryAccess() {
  const access = await getAccessInfo()
  if (!access) return false
  return hasAnyModule(access, ["TRANSFER_IN_HISTORY"])
}

const normTransferValue = (value: unknown) => String(value || "").trim().toUpperCase()

/**
 * A box Transfer In already counted as QUANTITY STOCK OUT by a filed Daily Raw Material (Warehouse)
 * report must not change underneath it: that report's carry forward would be wrong with nothing on
 * screen to say so. Returns the blocking message, or null when every id is free to change.
 */
async function drmCountedLockMessage(ids: { id: string; doNumber: string }[]): Promise<string | null> {
  const blocked: string[] = []
  for (const t of ids) {
    const reports = await getDrmReportsCountingTransferIn(t.id)
    if (reports.length > 0) blocked.push(`${t.doNumber.trim()} (DRM ${reports.join(", ")})`)
  }
  if (blocked.length === 0) return null
  return (
    `Transfer In ini sudah dikira sebagai Quantity Stock Out dalam borang Daily Raw Material (Warehouse): ` +
    `${blocked.join("; ")}. Minta warehouse batalkan (VOID) borang DRM itu dahulu, barulah Transfer In boleh diubah atau dipadam.`
  )
}

const toMalaysiaDateStr = (d: Date) => {
  const offsetDate = new Date(new Date(d).getTime() + 8 * 60 * 60 * 1000)
  return offsetDate.toISOString().split("T")[0]
}

function resolveDailyReportTarget(
  category: string,
  batchNo: string
): { sectionKey: string; matchesLine: (line: string) => boolean } | null {
  const c = (category || "").trim().toUpperCase()
  if (c.includes("BOTTLE")) {
    if (c.includes("800")) return { sectionKey: "BOTTLE", matchesLine: (line) => line.includes("800") }
    if (c.includes("425")) return { sectionKey: "BOTTLE", matchesLine: (line) => line.includes("425") }
    return null
  }
  if (c.includes("CAP") && !c.includes("CARTON")) {
    return { sectionKey: "CAP", matchesLine: () => true }
  }
  if (c.includes("LABEL")) {
    return { sectionKey: "LABEL", matchesLine: (line) => !isOtherLineLabel(batchNo, line) }
  }
  const boxMatch = c.match(/^BOX\s*(\d+)X(\d+)$/)
  if (boxMatch) {
    const [, size, pack] = boxMatch
    return { sectionKey: `BOX_p${size}_${pack}`, matchesLine: (line) => line.includes(size) }
  }
  return null
}

async function syncTransferInGroupToDailyReports(receiveDate: Date, shift: string, doNumber: string) {
  const normalizedDo = normTransferValue(doNumber)
  if (!normalizedDo) return

  const dateStr = toMalaysiaDateStr(receiveDate)
  const windowStart = new Date(`${dateStr}T00:00:00.000Z`)
  windowStart.setUTCDate(windowStart.getUTCDate() - 1)
  const windowEnd = new Date(`${dateStr}T23:59:59.999Z`)
  windowEnd.setUTCDate(windowEnd.getUTCDate() + 1)

  const [candidates, reports] = await Promise.all([
    prisma.transferIn.findMany({
      where: {
        receiveDate: { gte: windowStart, lte: windowEnd },
        shift,
      },
      include: { items: true },
    }),
    prisma.dailyReport.findMany({
      where: {
        date: { gte: windowStart, lte: windowEnd },
        shift,
        status: "DRAFT",
      },
      include: { inventory: true },
    }),
  ])

  const matchingTransfers = candidates.filter(
    (t) => toMalaysiaDateStr(t.receiveDate) === dateStr && normTransferValue(t.doNumber) === normalizedDo
  )
  const matchingReports = reports.filter((r) => toMalaysiaDateStr(r.date) === dateStr)
  if (matchingReports.length === 0) return

  const allItems = matchingTransfers.flatMap((t) =>
    t.items.map((item) => ({
      category: item.category,
      batchNo: item.batchNo,
      bags: Number(item.bags) || 0,
      mult: Number(item.mult) || 1,
      doNumber: t.doNumber,
    }))
  )

  for (const report of matchingReports) {
    const existingLogIdsToDelete = report.inventory
      .filter((log) => log.type === "TransferIn" && normTransferValue(log.labelType) === normalizedDo)
      .map((log) => log.id)

    if (existingLogIdsToDelete.length > 0) {
      await prisma.inventoryLog.deleteMany({
        where: { id: { in: existingLogIdsToDelete } },
      })
    }

    const logsToCreate: {
      reportId: string
      sectionKey: string
      type: string
      batchNo: string
      bags: number
      mult: number
      labelType?: string | null
    }[] = []

    for (const item of allItems) {
      if (item.bags <= 0) continue
      const target = resolveDailyReportTarget(item.category, item.batchNo)
      if (!target || !target.matchesLine(report.line)) continue
      logsToCreate.push({
        reportId: report.id,
        sectionKey: target.sectionKey,
        type: "TransferIn",
        batchNo: item.batchNo,
        bags: item.bags,
        mult: item.mult,
        labelType: item.doNumber,
      })
    }

    const hasFlag = report.inventory.some((log) => log.type === "TransferInFlag")
    if (!hasFlag && logsToCreate.length > 0) {
      logsToCreate.push({
        reportId: report.id,
        sectionKey: "SYSTEM",
        type: "TransferInFlag",
        batchNo: "FLAG",
        bags: 0,
        mult: 0,
      })
    }

    if (logsToCreate.length > 0) {
      await prisma.inventoryLog.createMany({ data: logsToCreate })
    }

    revalidatePath(`/forms/production/daily-report/${report.id}`)
    revalidatePath(`/forms/production/daily-report/${report.id}/edit`)
  }
}

function transferItemSignature(items: any[]) {
  return (items || [])
    .map(item => ({
      category: normTransferValue(item.category),
      batchNo: normTransferValue(item.batchNo),
      bags: Number(item.bags),
      mult: Number(item.mult),
    }))
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
}

function sameTransferItems(left: any[], right: any[]) {
  return JSON.stringify(transferItemSignature(left)) === JSON.stringify(transferItemSignature(right))
}

export async function createTransferIn(data: any) {
  const session = await auth()
  if (!session) return { success: false, error: "Unauthorized" }

  // Reserve the generated shapes. A hand-typed `DO - WD260804-002` would look like the withdrawal's
  // own document to every reconciliation while having no record behind it.
  if (isSystemDo(data.doNumber)) {
    return {
      success: false,
      error:
        `Nombor DO ${String(data.doNumber).trim()} berformat DO janaan sistem dan tidak boleh ditaip secara manual. ` +
        `Guna nombor lain, atau rekod melalui Ambil Bahan / borang Daily Raw Material.`,
    }
  }

  try {
    // Box/label rows are a stock out on the batch they name: refuse a batch the warehouse lacks.
    const batchCheck = await validateTransferInBatches(data)
    if (!batchCheck.ok) return { success: false, error: batchCheck.error, batchIssues: batchCheck.check.issues }

    const receiveDate = new Date(data.receiveDate)
    const shift = data.shift || "AM"
    const sameDayShift = await prisma.transferIn.findMany({
      where: { receiveDate, shift },
      include: { items: true },
    })
    const exactDuplicate = sameDayShift.find(existing =>
      normTransferValue(existing.doNumber) === normTransferValue(data.doNumber) &&
      sameTransferItems(existing.items, data.items)
    )
    if (exactDuplicate) {
      return {
        success: false,
        error:
          `Exact duplicate dikesan untuk ${exactDuplicate.doNumber} pada ${data.receiveDate} shift ${shift}. ` +
          `Rekod sedia ada: ${exactDuplicate.id.split("-")[0]}. Split delivery dengan item atau kuantiti berbeza masih dibenarkan.`,
      }
    }

    const transferIn = await prisma.transferIn.create({
      data: {
        receiveDate,
        receiveTime: data.receiveTime,
        shift,
        doNumber: data.doNumber,
        receiverName: data.receiverName,
        items: {
          create: data.items.map((item: any) => ({
            category: item.category,
            batchNo: item.batchNo,
            bags: Number(item.bags),
            mult: Number(item.mult),
          }))
        }
      }
    })

    await syncTransferInGroupToDailyReports(receiveDate, shift, data.doNumber)
    await syncTransferInToWarehouseDrm(transferIn.id)

    revalidatePath("/forms")
    revalidatePath("/forms/production/stock")
    revalidatePath("/forms/production/transfer-in")
    revalidatePath("/forms/production/daily-report", "layout")
    revalidatePath("/forms/warehouse/reports/raw-material")

    await logUserAction(
      "Created Transfer In DO",
      `DO: ${data.doNumber}, Receiver: ${data.receiverName}.` +
        (batchCheck.overrideNote ? ` ${batchCheck.overrideNote}.` : "") +
        ` Payload: ${JSON.stringify(data)}`
    )

    return { success: true, data: transferIn }
  } catch (error: any) {
    console.error("Failed to create Transfer In:", error)
    return { success: false, error: error.message }
  }
}

/**
 * Box/label batches the Transfer In form may pick, from live warehouse stock. Any signed-in user:
 * production staff fill this form without warehouse access. `excludeTransferInId` is the record
 * being edited, whose own boxes are added back.
 */
export async function getTransferInBatchStock(excludeTransferInId?: string) {
  const session = await auth()
  if (!session) return { success: false as const, error: "Unauthorized", data: [] }
  try {
    return { success: true as const, data: await getTransferInBatchOptions(excludeTransferInId) }
  } catch (error: any) {
    console.error("Failed to load Transfer In batch stock:", error)
    return { success: false as const, error: error.message as string, data: [] }
  }
}

export async function updateTransferIn(id: string, data: any) {
  const session = await auth()
  if (!session) return { success: false, error: "Unauthorized" }

  try {
    const existing = await prisma.transferIn.findUnique({
      where: { id }
    })
    
    if (!existing) return { success: false, error: "Not found" }

    // Judge the DO stored in the database, never data.doNumber: rewriting the number is exactly how
    // a system DO used to escape this check and lose its link to the record behind it.
    if (isSystemDo(existing.doNumber) || isSystemTransfer(existing)) {
      return { success: false, error: systemDoLockMessage(existing.doNumber, systemTransferSource(existing)) }
    }

    const drmLock = await drmCountedLockMessage([{ id: existing.id, doNumber: existing.doNumber }])
    if (drmLock) return { success: false, error: drmLock }

    const hasAccess = await hasTransferInHistoryAccess()

    // Check if within 30 minutes for normal users
    if (!hasAccess) {
      const thirtyMinutes = 30 * 60 * 1000
      if (Date.now() - existing.createdAt.getTime() > thirtyMinutes) {
        return { success: false, error: "Time limit exceeded. You can only edit within 30 minutes of submission." }
      }
    }

    // Checked against stock without this record's own boxes, which live stock already subtracts.
    const batchCheck = await validateTransferInBatches(data, id)
    if (!batchCheck.ok) return { success: false, error: batchCheck.error, batchIssues: batchCheck.check.issues }

    // Delete existing items to replace them (simplified approach)
    await prisma.transferInItem.deleteMany({
      where: { transferInId: id }
    })

    const updated = await prisma.transferIn.update({
      where: { id },
      data: {
        receiveDate: new Date(data.receiveDate),
        receiveTime: data.receiveTime,
        shift: data.shift || "AM",
        doNumber: data.doNumber,
        receiverName: data.receiverName,
        items: {
          create: data.items.map((item: any) => ({
            category: item.category,
            batchNo: item.batchNo,
            bags: Number(item.bags),
            mult: Number(item.mult),
          }))
        }
      }
    })

    const oldDateStr = toMalaysiaDateStr(existing.receiveDate)
    const newDateStr = toMalaysiaDateStr(updated.receiveDate)
    const oldShift = existing.shift || "AM"
    const newShift = updated.shift || "AM"
    if (
      oldDateStr !== newDateStr ||
      oldShift !== newShift ||
      normTransferValue(existing.doNumber) !== normTransferValue(updated.doNumber)
    ) {
      await syncTransferInGroupToDailyReports(existing.receiveDate, oldShift, existing.doNumber)
    }
    await syncTransferInGroupToDailyReports(updated.receiveDate, newShift, updated.doNumber)
    await syncTransferInToWarehouseDrm(updated.id)

    revalidatePath("/forms")
    revalidatePath("/forms/production/stock")
    revalidatePath("/forms/production/transfer-in")
    revalidatePath("/forms/production/daily-report", "layout")
    revalidatePath("/forms/warehouse/reports/raw-material")

    await logUserAction(
      "Updated Transfer In DO",
      `DO: ${data.doNumber}, Edited within 30 minutes limit.` +
        (batchCheck.overrideNote ? ` ${batchCheck.overrideNote}.` : "") +
        ` Payload: ${JSON.stringify(data)}`
    )

    return { success: true, data: updated }
  } catch (error: any) {
    console.error("Failed to update Transfer In:", error)
    return { success: false, error: error.message }
  }
}

export async function deleteTransferIn(id: string) {
  const session = await auth()
  if (!session) return { success: false, error: "Unauthorized" }

  if (!(await hasTransferInHistoryAccess())) {
    return { success: false, error: "Unauthorized. You do not have permission to delete Transfer In records." }
  }

  try {
    const existing = await prisma.transferIn.findUnique({ where: { id } })
    if (!existing) return { success: false, error: "Not found" }

    if (isSystemDo(existing.doNumber) || isSystemTransfer(existing)) {
      return { success: false, error: systemDoLockMessage(existing.doNumber, systemTransferSource(existing)) }
    }

    const drmLock = await drmCountedLockMessage([{ id: existing.id, doNumber: existing.doNumber }])
    if (drmLock) return { success: false, error: drmLock }

    await prisma.transferIn.delete({ where: { id } })
    await deleteSyncedWarehouseDrmForTransferIn([id])
    await syncTransferInGroupToDailyReports(existing.receiveDate, existing.shift || "AM", existing.doNumber)
    
    revalidatePath("/forms")
    revalidatePath("/forms/production/stock")
    revalidatePath("/forms/production/transfer-in")
    revalidatePath("/forms/production/daily-report", "layout")
    revalidatePath("/forms/warehouse/reports/raw-material")
    
    await logUserAction(
      "Deleted Transfer In DO",
      `DO: ${existing.doNumber}, Date: ${existing.receiveDate}`
    )

    return { success: true }
  } catch (error: any) {
    console.error("Failed to delete Transfer In:", error)
    return { success: false, error: error.message }
  }
}

export async function getTodayTransferIn() {
  try {
    // For prototyping we might just pull the last 20 items ordered descending to ensure we see them
    const transfers = await prisma.transferIn.findMany({
      orderBy: { createdAt: 'desc' },
      take: 20,
      include: { items: true }
    })
    
    // Flatten the items out
    const flattened = transfers.flatMap(t => t.items.map(i => ({
      category: i.category,
      batchNo: i.batchNo,
      bags: i.bags,
      mult: i.mult,
      doNumber: t.doNumber
    })))

    return { success: true, data: flattened }
  } catch (error: any) {
    console.error("Failed to fetch Transfer In:", error)
    return { success: false, data: [] }
  }
}

export async function bulkDeleteTransferIn(ids: string[]) {
  const session = await auth()
  if (!session) return { success: false, error: "Unauthorized" }

  if (!(await hasTransferInHistoryAccess())) {
    return { success: false, error: "Unauthorized. You do not have permission to delete Transfer In records." }
  }

  try {
    const existing = await prisma.transferIn.findMany({
      where: { id: { in: ids } },
      select: { id: true, doNumber: true, receiverName: true, receiveDate: true, shift: true }
    })

    if (existing.length === 0) return { success: false, error: "No records found" }

    // All-or-nothing: a partial delete would leave the caller believing the whole selection went.
    const locked = existing.filter(e => isSystemDo(e.doNumber) || isSystemTransfer(e))
    if (locked.length > 0) {
      return {
        success: false,
        error:
          `${locked.length} DO dalam pilihan ini dijana oleh sistem dan tidak boleh dipadam: ` +
          `${locked.map(e => e.doNumber.trim()).join(", ")}. Buang DO tersebut dari pilihan, ` +
          `atau betulkan rekod asalnya (Ambil Bahan / borang Daily Raw Material).`,
      }
    }

    const drmLock = await drmCountedLockMessage(existing)
    if (drmLock) return { success: false, error: drmLock }

    await prisma.transferIn.deleteMany({ where: { id: { in: ids } } })
    await deleteSyncedWarehouseDrmForTransferIn(ids)

    const seenGroups = new Set<string>()
    for (const e of existing) {
      const groupKey = `${toMalaysiaDateStr(e.receiveDate)}|${e.shift || "AM"}|${normTransferValue(e.doNumber)}`
      if (!seenGroups.has(groupKey)) {
        seenGroups.add(groupKey)
        await syncTransferInGroupToDailyReports(e.receiveDate, e.shift || "AM", e.doNumber)
      }
    }
    
    revalidatePath("/forms")
    revalidatePath("/forms/production/stock")
    revalidatePath("/forms/production/transfer-in")
    revalidatePath("/forms/production/daily-report", "layout")
    revalidatePath("/forms/warehouse/reports/raw-material")
    
    const details = existing.map(e => `${e.doNumber}`).join(", ")
    await logUserAction(
      "Bulk Deleted Transfer In DOs",
      `Deleted ${existing.length} DOs: ${details}`
    )

    return { success: true }
  } catch (error: any) {
    console.error("Failed to bulk delete Transfer In:", error)
    return { success: false, error: error.message }
  }
}

export async function getTransferInHistory(page: number = 1, pageSize: number = 20) {
  try {
    const skip = (page - 1) * pageSize
    
    const [transfers, totalCount] = await Promise.all([
      prisma.transferIn.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize
      }),
      prisma.transferIn.count()
    ])

    return { 
      success: true, 
      data: transfers,
      totalPages: Math.ceil(totalCount / pageSize),
      totalCount
    }
  } catch (error: any) {
    console.error("Failed to fetch Transfer In history:", error)
    return { success: false, data: [], totalPages: 0 }
  }
}

export async function getTransferInById(id: string) {
  try {
    const transfer = await prisma.transferIn.findUnique({
      where: { id },
      include: { items: true }
    })
    return { success: true, data: transfer }
  } catch (error: any) {
    console.error("Failed to fetch Transfer In details:", error)
    return { success: false, data: null, error: error.message }
  }
}

export async function deleteTransferInItem(batchNo: string, doNumber: string) {
  const session = await auth()
  if (!session) return { success: false, error: "Unauthorized" }

  const user = session.user as any
  const role = user.trueRole || user.role
  const modules = user.modules || []
  
  if (role !== "SUPERADMIN" && !modules.includes("PRODUCTION_STOCK")) {
    return { success: false, error: "Unauthorized. You do not have permission to delete stock items." }
  }

  try {
    const transferIn = await prisma.transferIn.findFirst({ where: { doNumber } })
    if (!transferIn) return { success: false, error: "DO Not found" }

    if (isSystemDo(transferIn.doNumber) || isSystemTransfer(transferIn)) {
      return { success: false, error: systemDoLockMessage(transferIn.doNumber, systemTransferSource(transferIn)) }
    }

    const drmLock = await drmCountedLockMessage([{ id: transferIn.id, doNumber: transferIn.doNumber }])
    if (drmLock) return { success: false, error: drmLock }

    const item = await prisma.transferInItem.findFirst({
      where: { transferInId: transferIn.id, batchNo }
    })
    
    if (!item) return { success: false, error: "Item not found in DO" }

    // Find all reports that might be affected by this deletion (reports on or after the Transfer In date)
    const affectedReports = await prisma.dailyReport.findMany({
      where: {
        date: { gte: transferIn.receiveDate }
      },
      select: { id: true }
    })

    await prisma.transferInItem.delete({ where: { id: item.id } })
    await syncTransferInGroupToDailyReports(transferIn.receiveDate, transferIn.shift || "AM", transferIn.doNumber)
    
    revalidatePath("/forms")
    revalidatePath("/forms/production/stock")
    revalidatePath("/forms/production/transfer-in")
    revalidatePath("/forms/production/daily-report", "layout")
    
    // Revalidate specific affected report pages
    for (const report of affectedReports) {
      revalidatePath(`/forms/production/daily-report/${report.id}`)
    }
    
    await logUserAction(
      "Deleted Production Stock Item",
      `Batch: ${batchNo}, DO: ${doNumber}`
    )

    return { success: true }
  } catch (error: any) {
    console.error("Failed to delete stock item:", error)
    return { success: false, error: error.message }
  }
}

export async function bulkDeleteTransferInItems(items: { batchNo: string, doNumber: string }[]) {
  const session = await auth()
  if (!session) return { success: false, error: "Unauthorized" }

  const user = session.user as any
  const role = user.trueRole || user.role
  const modules = user.modules || []
  
  if (role !== "SUPERADMIN" && !modules.includes("PRODUCTION_STOCK")) {
    return { success: false, error: "Unauthorized. You do not have permission to delete stock items." }
  }

  const transferIns = await prisma.transferIn.findMany({
    where: { doNumber: { in: items.map(i => i.doNumber) } },
    select: { id: true, doNumber: true, receiverName: true }
  })
  const lockedDos = [...new Set(transferIns.filter(t => isSystemDo(t.doNumber) || isSystemTransfer(t)).map(t => t.doNumber))]

  if (lockedDos.length > 0) {
    return {
      success: false,
      error:
        `${lockedDos.length} DO dalam pilihan ini dijana oleh sistem dan tidak boleh dipadam: ` +
        `${lockedDos.map(d => d.trim()).join(", ")}. Buang DO tersebut dari pilihan, ` +
        `atau betulkan rekod asalnya (Ambil Bahan / borang Daily Raw Material).`,
    }
  }

  const drmLock = await drmCountedLockMessage(transferIns)
  if (drmLock) return { success: false, error: drmLock }

  try {
    let deletedCount = 0;
    const affectedDates: Date[] = []
    const affectedGroups = new Map<string, { receiveDate: Date; shift: string; doNumber: string }>()

    for (const { batchNo, doNumber } of items) {
      if (!doNumber) continue;
      const transferIn = await prisma.transferIn.findFirst({ where: { doNumber } })
      if (!transferIn) continue;
      
      affectedDates.push(transferIn.receiveDate)

      const item = await prisma.transferInItem.findFirst({
        where: { transferInId: transferIn.id, batchNo }
      })
      
      if (item) {
        await prisma.transferInItem.delete({ where: { id: item.id } })
        deletedCount++;
        const groupKey = `${toMalaysiaDateStr(transferIn.receiveDate)}|${transferIn.shift || "AM"}|${normTransferValue(transferIn.doNumber)}`
        if (!affectedGroups.has(groupKey)) {
          affectedGroups.set(groupKey, {
            receiveDate: transferIn.receiveDate,
            shift: transferIn.shift || "AM",
            doNumber: transferIn.doNumber,
          })
        }
      }
    }

    for (const g of affectedGroups.values()) {
      await syncTransferInGroupToDailyReports(g.receiveDate, g.shift, g.doNumber)
    }
    
    // Find all reports affected by these deletions
    const earliestDate = affectedDates.length > 0 ? new Date(Math.min(...affectedDates.map(d => d.getTime()))) : new Date()
    const affectedReports = await prisma.dailyReport.findMany({
      where: {
        date: { gte: earliestDate }
      },
      select: { id: true }
    })
    
    revalidatePath("/forms")
    revalidatePath("/forms/production/stock")
    revalidatePath("/forms/production/transfer-in")
    revalidatePath("/forms/production/daily-report", "layout")
    
    // Revalidate specific affected report pages
    for (const report of affectedReports) {
      revalidatePath(`/forms/production/daily-report/${report.id}`)
    }
    
    await logUserAction(
      "Bulk Deleted Production Stock Items",
      `Deleted ${deletedCount} item(s).`
    )

    return { success: true, count: deletedCount }
  } catch (error: any) {
    console.error("Failed to bulk delete stock items:", error)
    return { success: false, error: error.message }
  }
}
