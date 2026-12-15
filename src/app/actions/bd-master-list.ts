"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canManageBdOrderTracking } from "@/lib/business-development/access"
import { logBdActivity } from "@/lib/business-development/activity-log"
import type { MasterListRowInput } from "@/lib/business-development/master-list-parse"

// The Master List is imported as a snapshot in three steps: start, send rows in chunks, commit. Until
// the commit the new rows are invisible; the commit swaps the year's active import in one transaction.

const MAX_CHUNK = 1500
const asDay = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00.000Z`) : null)
const clip = (v: string | null, n = 500) => (v ? v.slice(0, n) : null)
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0)
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null)

async function requireImporter() {
  const access = await getAccessInfo()
  if (!access || !canManageBdOrderTracking(access)) return null
  return access
}

export async function startMasterListImport(input: { fileName: string; year: number; sheetName: string }) {
  const access = await requireImporter()
  if (!access) return { success: false as const, error: "You do not have permission to import the Master List." }
  if (!Number.isInteger(input.year) || input.year < 2024 || input.year > 2100) {
    return { success: false as const, error: "Invalid year." }
  }

  // Imports abandoned half-way (closed tab, lost connection) are cleared after a day.
  await prisma.bdMasterListImport.deleteMany({
    where: { status: "IN_PROGRESS", createdAt: { lt: new Date(Date.now() - 24 * 3600 * 1000) } },
  })

  const created = await prisma.bdMasterListImport.create({
    data: {
      sourceYear: input.year,
      fileName: input.fileName.slice(0, 200),
      sheetName: input.sheetName.slice(0, 40),
      importedById: access.userId,
      importedByName: access.name || "Unknown User",
    },
    select: { id: true },
  })
  return { success: true as const, importId: created.id }
}

export async function appendMasterListRows(input: { importId: string; rows: MasterListRowInput[] }) {
  const access = await requireImporter()
  if (!access) return { success: false as const, error: "You do not have permission to import the Master List." }
  if (!Array.isArray(input.rows) || input.rows.length === 0) return { success: true as const, inserted: 0 }
  if (input.rows.length > MAX_CHUNK) return { success: false as const, error: "Too many rows in one batch." }

  const batch = await prisma.bdMasterListImport.findUnique({
    where: { id: input.importId },
    select: { status: true, importedById: true },
  })
  if (!batch || batch.status !== "IN_PROGRESS" || batch.importedById !== access.userId) {
    return { success: false as const, error: "This import is no longer open. Please start again." }
  }

  const result = await prisma.bdMasterListRow.createMany({
    data: input.rows
      .filter((r) => r && typeof r.customerName === "string" && /^\d{4}-\d{2}$/.test(r.monthKey))
      .map((r) => ({
        importId: input.importId,
        rowKey: String(r.rowKey).slice(0, 400),
        sheetRow: Math.trunc(num(r.sheetRow)),
        monthKey: r.monthKey,
        poDate: asDay(r.poDate),
        poNumber: clip(r.poNumber, 120),
        customerCode: clip(r.customerCode, 60),
        customerName: r.customerName.slice(0, 300),
        stationName: clip(r.stationName, 300),
        area: clip(r.area, 80),
        agent: clip(r.agent, 120),
        state: clip(r.state, 80),
        deliveryTo: clip(r.deliveryTo, 1000),
        reqDelivery: clip(r.reqDelivery, 300),
        qty425x24: num(r.qty425x24),
        price425x24: numOrNull(r.price425x24),
        qty425x6: num(r.qty425x6),
        price425x6: numOrNull(r.price425x6),
        qty800x12: num(r.qty800x12),
        price800x12: numOrNull(r.price800x12),
        qty800x20: num(r.qty800x20),
        price800x20: numOrNull(r.price800x20),
        totalQty: num(r.totalQty),
        totalPrice: numOrNull(r.totalPrice),
        soNumber: clip(r.soNumber, 60),
        soDate: asDay(r.soDate),
        doNumber: clip(r.doNumber, 120),
        doDate: asDay(r.doDate),
        deliveryDate: asDay(r.deliveryDate),
        deliveredQty: num(r.deliveredQty),
        invoiceNo: clip(r.invoiceNo, 60),
        method: r.method === "PICKUP" ? "PICKUP" : "DELIVERY",
        rowFlag: r.rowFlag === "CANCEL" || r.rowFlag === "HOLD" ? r.rowFlag : null,
        remarks: clip(r.remarks, 1000),
      })),
  })
  return { success: true as const, inserted: result.count }
}

export async function commitMasterListImport(input: { importId: string; expectedRows: number }) {
  const access = await requireImporter()
  if (!access) return { success: false as const, error: "You do not have permission to import the Master List." }

  const batch = await prisma.bdMasterListImport.findUnique({
    where: { id: input.importId },
    select: { status: true, importedById: true, sourceYear: true, fileName: true },
  })
  if (!batch || batch.status !== "IN_PROGRESS" || batch.importedById !== access.userId) {
    return { success: false as const, error: "This import is no longer open. Please start again." }
  }

  const rowCount = await prisma.bdMasterListRow.count({ where: { importId: input.importId } })
  if (rowCount !== input.expectedRows) {
    await prisma.bdMasterListImport.delete({ where: { id: input.importId } })
    return {
      success: false as const,
      error: `Only ${rowCount} of ${input.expectedRows} rows arrived. Nothing was changed; please import again.`,
    }
  }

  const previous = await prisma.bdMasterListImport.findMany({
    where: { sourceYear: batch.sourceYear, status: "ACTIVE" },
    select: { id: true, rowCount: true },
  })

  await prisma.$transaction(async (tx) => {
    await tx.bdMasterListImport.update({
      where: { id: input.importId },
      data: { status: "ACTIVE", rowCount, committedAt: new Date() },
    })
    if (previous.length > 0) {
      const ids = previous.map((p) => p.id)
      await tx.bdMasterListRow.deleteMany({ where: { importId: { in: ids } } })
      await tx.bdMasterListImport.updateMany({ where: { id: { in: ids } }, data: { status: "SUPERSEDED" } })
    }
    await logBdActivity(
      access,
      {
        module: "MASTER_LIST",
        action: "IMPORT_COMMITTED",
        referenceId: input.importId,
        previousValue: previous.length ? `${previous[0].rowCount} rows` : null,
        newValue: `${rowCount} rows`,
        details: `${batch.fileName} (tab ${batch.sourceYear})`,
      },
      tx,
    )
  }, { timeout: 60_000 })

  revalidatePath("/business-development")
  revalidatePath("/business-development/tracking")
  revalidatePath("/business-development/expedite")
  return { success: true as const, rowCount }
}

export async function cancelMasterListImport(importId: string) {
  const access = await requireImporter()
  if (!access) return { success: false as const }
  await prisma.bdMasterListImport.deleteMany({
    where: { id: importId, status: "IN_PROGRESS", importedById: access.userId },
  })
  return { success: true as const }
}
