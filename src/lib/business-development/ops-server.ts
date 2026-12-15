import "server-only"

import { prisma } from "@/lib/prisma"
import { malaysiaDayKey, malaysiaDayStart, shiftDayKey } from "@/lib/dateTime"
import { isExpediteLate } from "@/lib/business-development/ops-shared"

// ---------------------------------------------------------------------------------------------
// Customer Delivery Schedule (LNW), read from warehouse delivery orders. Read-only.
// ---------------------------------------------------------------------------------------------

export type ScheduleDelivery = {
  id: string
  doNumber: string
  destination: string
  method: string
  status: string
  vehicleNo: string | null
  driverName: string | null
  cartons: number
}

export type ScheduleDay = {
  date: string
  total: number
  scheduled: number
  enRoute: number
  completed: number
  deliveries: ScheduleDelivery[]
}

/** Monday to Sunday (Malaysia) of the week that contains `today`. */
export async function getWeeklyDeliverySchedule(now: Date = new Date()): Promise<{ weekStart: string; days: ScheduleDay[] }> {
  const today = malaysiaDayKey(now)
  const weekday = (new Date(`${today}T00:00:00.000Z`).getUTCDay() + 6) % 7 // Monday = 0
  const weekStart = shiftDayKey(today, -weekday)
  const days: ScheduleDay[] = Array.from({ length: 7 }, (_, i) => ({
    date: shiftDayKey(weekStart, i),
    total: 0,
    scheduled: 0,
    enRoute: 0,
    completed: 0,
    deliveries: [],
  }))

  const orders = await prisma.distributionOrder.findMany({
    where: {
      distributionDate: { gte: malaysiaDayStart(weekStart), lt: malaysiaDayStart(shiftDayKey(weekStart, 7)) },
    },
    orderBy: { distributionDate: "asc" },
    select: {
      id: true,
      doNumber: true,
      distributionDate: true,
      destination: true,
      distributionMethod: true,
      status: true,
      vehicleNo: true,
      driverName: true,
      items: { select: { qtySent: true } },
    },
  })

  for (const o of orders) {
    const day = days.find((d) => d.date === malaysiaDayKey(o.distributionDate))
    if (!day) continue
    day.total++
    if (o.status === "PREPARING") day.scheduled++
    else if (o.status === "SHIPPED") day.enRoute++
    else if (o.status === "DELIVERED") day.completed++
    day.deliveries.push({
      id: o.id,
      doNumber: o.doNumber,
      destination: o.destination,
      method: o.distributionMethod,
      status: o.status,
      vehicleNo: o.vehicleNo,
      driverName: o.driverName,
      cartons: o.items.reduce((sum, i) => sum + i.qtySent, 0),
    })
  }
  return { weekStart, days }
}

// ---------------------------------------------------------------------------------------------
// Expedite Delivery
// ---------------------------------------------------------------------------------------------

const EXPEDITE_SELECT = {
  id: true,
  referenceNo: true,
  rowKey: true,
  customerCode: true,
  customerName: true,
  poNumber: true,
  poDate: true,
  poMonth: true,
  soNumber: true,
  itemSummary: true,
  urgencyNote: true,
  status: true,
  requestedById: true,
  requestedByName: true,
  decidedByName: true,
  decidedAt: true,
  cancelledAt: true,
  createdAt: true,
  updatedAt: true,
} as const

export async function listExpediteRequests(options: { includeClosed?: boolean; take?: number } = {}) {
  const rows = await prisma.bdExpediteRequest.findMany({
    where: options.includeClosed ? {} : { status: { not: "CANCELLED" } },
    orderBy: { createdAt: "desc" },
    take: options.take ?? 300,
    select: EXPEDITE_SELECT,
  })
  const now = new Date()
  return rows.map((r) => ({
    ...r,
    poDate: r.poDate ? r.poDate.toISOString().slice(0, 10) : null,
    decidedAt: r.decidedAt?.toISOString() ?? null,
    cancelledAt: r.cancelledAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    isLate: isExpediteLate(r.status, r.createdAt, now),
  }))
}

export type ExpediteRequestView = Awaited<ReturnType<typeof listExpediteRequests>>[number]

/** Dashboard widget: requests SOD still has to act on first, then the latest answered ones. */
export async function getExpediteSummary() {
  const [pending, recentDecided] = await Promise.all([
    prisma.bdExpediteRequest.findMany({
      where: { status: "PENDING" },
      orderBy: { createdAt: "asc" },
      take: 20,
      select: EXPEDITE_SELECT,
    }),
    prisma.bdExpediteRequest.findMany({
      where: { status: { in: ["APPROVED", "QC_HOLD", "PAYMENT_HOLD"] } },
      orderBy: { decidedAt: "desc" },
      take: 5,
      select: EXPEDITE_SELECT,
    }),
  ])
  const now = new Date()
  const items = [...pending, ...recentDecided].slice(0, 6).map((r) => ({
    id: r.id,
    referenceNo: r.referenceNo,
    customerName: r.customerName,
    poNumber: r.poNumber,
    status: r.status,
    isLate: isExpediteLate(r.status, r.createdAt, now),
  }))
  return {
    pendingCount: pending.length,
    lateCount: pending.filter((r) => isExpediteLate(r.status, r.createdAt, now)).length,
    items,
  }
}

export async function getActivityFeed(module: "EXPEDITE" | "KPI" | "PO_SUBMISSION", take = 30) {
  const rows = await prisma.bdActivityLog.findMany({
    where: { module },
    orderBy: { createdAt: "desc" },
    take,
    select: {
      id: true,
      action: true,
      referenceNo: true,
      actorName: true,
      actorRole: true,
      previousValue: true,
      newValue: true,
      details: true,
      createdAt: true,
    },
  })
  return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))
}

export type ActivityFeedEntry = Awaited<ReturnType<typeof getActivityFeed>>[number]
