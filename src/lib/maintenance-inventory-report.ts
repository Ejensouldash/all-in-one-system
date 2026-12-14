import { prisma } from "@/lib/prisma"
import type { Prisma } from "@prisma/client"

export const SPARE_PART_INVENTORY_DOC_META = {
  documentTypeLabel: "Document Type: Level 4",
  documentTypeValue: "SUPPORTING DOCUMENTATION",
  documentTitleLabel: "Document Title:",
  documentTitleValue: "SPARE PART INVENTORY",
  documentNumberLabel: "Document Number:",
  documentNumberValue: "BOSB-MNT-P-850-001-QR02",
  companyRegLine1: "Co. No.201601013208",
  companyRegLine2: "(1184139-H)",
  departmentTitle: "HEAD OF MAINTENANCE DEPARTMENT",
  companyTitle: "BUBBLES O2 SDN BHD (BOSB)",
  issueNo: "03",
  effectiveDate: "01/07/2026",
} as const

const MYT_TIME_ZONE = "Asia/Kuala_Lumpur"
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export interface MaintenanceStockReportRow {
  id: string
  itemId: string
  type: string
  quantity: number
  balanceAfter: number
  totalPrice: number | null
  pricePerUnit: number | null
  department: string | null
  handledBy: string
  remarks: string | null
  createdAt: Date
  dateStr: string
  partNo: string
  partName: string
  inDate: string
  inQuantity: string
  inBalance: string
  outDate: string
  outQuantity: string
  outBalance: string
  pic: string
  item: {
    id: string
    name: string
    brand: string | null
    unit: string
    location: string
    department: string | null
    quantity: number
  }
}

export function formatMytDate(date: Date | string): string {
  const parsed = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(parsed.getTime())) return ""
  return parsed.toLocaleDateString("en-GB", {
    timeZone: MYT_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })
}

function parseStartDateMyt(dateStr: string): Date | undefined {
  const trimmed = dateStr.trim()
  if (!trimmed) return undefined
  if (ISO_DATE_RE.test(trimmed)) {
    return new Date(`${trimmed}T00:00:00.000+08:00`)
  }
  const d = new Date(trimmed)
  return Number.isNaN(d.getTime()) ? undefined : d
}

function parseEndDateMyt(dateStr: string): Date | undefined {
  const trimmed = dateStr.trim()
  if (!trimmed) return undefined
  if (ISO_DATE_RE.test(trimmed)) {
    return new Date(`${trimmed}T23:59:59.999+08:00`)
  }
  const d = new Date(trimmed)
  if (Number.isNaN(d.getTime())) return undefined
  d.setHours(23, 59, 59, 999)
  return d
}

/**
 * Fetches stock movement logs for the given MYT date range and department scope,
 * and reconstructs the exact post-transaction running balance for every log
 * by walking backwards from each item's current stock quantity.
 */
export async function fetchMaintenanceStockReport(filters: {
  startDate?: string
  endDate?: string
  department?: string
  departments?: string[]
}): Promise<MaintenanceStockReportRow[]> {
  const where: Prisma.MaintenanceStockLogWhereInput = {}

  const start = filters.startDate ? parseStartDateMyt(filters.startDate) : undefined
  const end = filters.endDate ? parseEndDateMyt(filters.endDate) : undefined

  if (start || end) {
    where.createdAt = {}
    if (start) where.createdAt.gte = start
    if (end) where.createdAt.lte = end
  }

  // Scope by item.department (with null fallback for legacy BOS/BOM items)
  // so OUT logs that didn't stamp log.department are never accidentally excluded.
  if (filters.departments && filters.departments.length > 0) {
    where.item = {
      OR: [
        { department: { in: filters.departments } },
        { department: null },
      ],
    }
  } else if (filters.department) {
    where.item = {
      department: filters.department,
    }
  }

  const filteredLogs = await prisma.maintenanceStockLog.findMany({
    where,
    include: {
      item: {
        select: {
          id: true,
          name: true,
          brand: true,
          unit: true,
          location: true,
          department: true,
          quantity: true,
        },
      },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })

  if (filteredLogs.length === 0) {
    return []
  }

  // Reconstruct exact post-transaction balance per log by walking newest -> oldest
  // from each item's current quantity across all logs >= earliest matched log.
  const itemIds = Array.from(new Set(filteredLogs.map((l) => l.itemId)))
  const earliestCreatedAt = filteredLogs[0].createdAt

  const allSubsequentLogs = await prisma.maintenanceStockLog.findMany({
    where: {
      itemId: { in: itemIds },
      createdAt: { gte: earliestCreatedAt },
    },
    select: {
      id: true,
      itemId: true,
      type: true,
      quantity: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  })

  const currentQtyByItem = new Map<string, number>()
  for (const log of filteredLogs) {
    if (!currentQtyByItem.has(log.itemId)) {
      currentQtyByItem.set(log.itemId, log.item.quantity)
    }
  }

  const runningByItem = new Map<string, number>(currentQtyByItem)
  const balanceAfterByLogId = new Map<string, number>()

  for (const log of allSubsequentLogs) {
    const balanceAfter = runningByItem.get(log.itemId) ?? 0
    balanceAfterByLogId.set(log.id, balanceAfter)

    // Reverse this movement to recover the balance prior to this log
    const isIn = log.type.toUpperCase() === "IN"
    const balanceBefore = isIn
      ? balanceAfter - log.quantity
      : balanceAfter + log.quantity
    runningByItem.set(log.itemId, Math.max(0, balanceBefore))
  }

  return filteredLogs.map((log) => {
    const isIn = log.type.toUpperCase() === "IN"
    const dateStr = formatMytDate(log.createdAt)
    const balanceAfter = balanceAfterByLogId.get(log.id) ?? log.item.quantity

    return {
      id: log.id,
      itemId: log.itemId,
      type: log.type,
      quantity: log.quantity,
      balanceAfter,
      totalPrice: log.totalPrice,
      pricePerUnit: log.pricePerUnit,
      department: log.department,
      handledBy: log.handledBy,
      remarks: log.remarks,
      createdAt: log.createdAt,
      dateStr,
      partNo: "",
      partName: log.item.name,
      inDate: isIn ? dateStr : "",
      inQuantity: isIn ? String(log.quantity) : "",
      inBalance: isIn ? String(balanceAfter) : "",
      outDate: !isIn ? dateStr : "",
      outQuantity: !isIn ? String(log.quantity) : "",
      outBalance: !isIn ? String(balanceAfter) : "",
      pic: log.handledBy,
      item: log.item,
    }
  })
}
