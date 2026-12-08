import { unstable_cache } from 'next/cache'
import { prisma } from '@/lib/prisma'

export const getDashboardStats = unstable_cache(
  async (unitId: string | null, isSuperAdmin: boolean) => {
    const ticketScope = isSuperAdmin ? {} : { unitId }

    const todayStart = new Date()
    todayStart.setHours(0, 0, 0, 0)

    const todayEnd = new Date()
    todayEnd.setHours(23, 59, 59, 999)

    const [
      statusGroups,
      resolvedToday,
      activeAssets,
      upcomingEvents,
      deptStats,
    ] = await Promise.all([
      prisma.ticket.groupBy({
        by: ['status'],
        where: ticketScope as any,
        _count: { id: true },
      }),
      prisma.ticket.count({
        where: {
          ...ticketScope,
          status: "RESOLVED",
          updatedAt: { gte: todayStart, lte: todayEnd },
        } as any,
      }),
      isSuperAdmin
        ? prisma.asset.count({ where: { status: "AVAILABLE" } })
        : Promise.resolve(0),
      prisma.event.count({
        where: {
          startDateTime: { gte: todayStart },
        },
      }),
      isSuperAdmin
        ? prisma.ticket.groupBy({
            by: ['unitId'],
            _count: { id: true },
            orderBy: { _count: { id: 'desc' } },
            take: 6,
          })
        : Promise.resolve([]),
    ])

    const countsByStatus = new Map<string, number>()
    let totalTickets = 0
    for (const row of statusGroups) {
      countsByStatus.set(row.status, row._count.id)
      totalTickets += row._count.id
    }

    const openCount = countsByStatus.get("OPEN") ?? 0
    const inProgressCount = countsByStatus.get("IN_PROGRESS") ?? 0
    const resolvedCount = countsByStatus.get("RESOLVED") ?? 0
    const pendingTickets = openCount + inProgressCount

    const statusData = [
      { name: 'Resolved', value: resolvedCount },
      { name: 'In Progress', value: inProgressCount },
      { name: 'Open', value: openCount },
    ]

    let departmentData: { name: string; tickets: number }[] = []
    if (isSuperAdmin && deptStats.length > 0) {
      const unitIds = deptStats
        .map((stat) => stat.unitId)
        .filter((id): id is string => Boolean(id))

      const units = unitIds.length > 0
        ? await prisma.unit.findMany({
            where: { id: { in: unitIds } },
            select: { id: true, name: true },
          })
        : []

      const unitMap = new Map(units.map((u) => [u.id, u.name]))
      departmentData = deptStats.map((stat) => ({
        name: stat.unitId ? unitMap.get(stat.unitId) || "Unknown" : "Unknown",
        tickets: stat._count.id,
      }))
    }

    return {
      totalTickets,
      pendingTickets,
      resolvedToday,
      activeAssets,
      upcomingEvents,
      statusData,
      departmentData,
    }
  },
  ['dashboard-kpi-stats'], // Cache key prefix
  { revalidate: 60, tags: ['dashboard'] }
)
