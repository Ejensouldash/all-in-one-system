import "server-only"

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import {
  AGING_BUCKETS,
  RISK_LEVELS,
  type AgingBucketKey,
  type DebtorTotals,
  type RiskLevel,
} from "@/lib/business-development/debtor-aging-shared"

type Db = Prisma.TransactionClient | typeof prisma

export const DEBTOR_PAGE_SIZE = 50

// ---------------------------------------------------------------------------------------------
// Snapshots
// ---------------------------------------------------------------------------------------------

export type SnapshotSummary = {
  id: string
  statementDate: string
  fileName: string
  sheetName: string
  source: string
  rowCount: number
  totals: DebtorTotals | null
  importedByName: string
  committedAt: string | null
}

/** Every committed week, newest first. Small: totals are a few numbers per week. */
export async function listDebtorSnapshots(): Promise<SnapshotSummary[]> {
  const rows = await prisma.bdDebtorSnapshot.findMany({
    where: { status: "COMMITTED" },
    orderBy: { statementDate: "desc" },
    select: {
      id: true,
      statementDate: true,
      fileName: true,
      sheetName: true,
      source: true,
      rowCount: true,
      totals: true,
      importedByName: true,
      committedAt: true,
    },
  })
  return rows.map((r) => ({
    ...r,
    totals: (r.totals as DebtorTotals | null) ?? null,
    committedAt: r.committedAt?.toISOString() ?? null,
  }))
}

/** Bucket totals of one snapshot, computed from its rows. */
export async function computeSnapshotTotals(db: Db, snapshotId: string): Promise<DebtorTotals> {
  const where = { snapshotId }
  const [sum, posSum, credSum, posD150Sum, customers] = await Promise.all([
    db.bdDebtorRow.aggregate({
      where,
      _sum: { current: true, d30: true, d60: true, d90: true, d120: true, d150: true, balance: true, pdc: true, mtdPay: true, mtdSales: true, ytdSales: true },
    }),
    db.bdDebtorRow.aggregate({
      where: { snapshotId, balance: { gt: 0.005 } },
      _sum: { balance: true },
      _count: { _all: true },
    }),
    db.bdDebtorRow.aggregate({
      where: { snapshotId, balance: { lt: -0.005 } },
      _sum: { balance: true },
      _count: { _all: true },
    }),
    db.bdDebtorRow.aggregate({
      where: { snapshotId, d150: { gt: 0.005 } },
      _sum: { d150: true },
      _count: { _all: true },
    }),
    db.bdDebtorRow.count({ where }),
  ])
  const r2 = (n: number | null | undefined) => Math.round((n ?? 0) * 100) / 100
  return {
    current: r2(sum._sum.current),
    d30: r2(sum._sum.d30),
    d60: r2(sum._sum.d60),
    d90: r2(sum._sum.d90),
    d120: r2(sum._sum.d120),
    d150: r2(sum._sum.d150),
    balance: r2(sum._sum.balance),
    pdc: r2(sum._sum.pdc),
    mtdPay: r2(sum._sum.mtdPay),
    mtdSales: r2(sum._sum.mtdSales),
    ytdSales: r2(sum._sum.ytdSales),
    positiveBalance: r2(posSum._sum.balance),
    creditBalance: r2(credSum._sum.balance),
    positiveD150: r2(posD150Sum._sum.d150),
    d150Debtors: posD150Sum._count._all,
    customers,
    debtors: posSum._count._all,
    creditAccounts: credSum._count._all,
  }
}

/**
 * Links a week to the week before it: prevBalance, and the payment received since then (Mtd-Pay
 * grows inside a month and restarts in a new one).
 */
export async function linkSnapshotToPrevious(db: Db, snapshotId: string) {
  const snap = await db.bdDebtorSnapshot.findUnique({ where: { id: snapshotId }, select: { statementDate: true } })
  if (!snap) return
  const prev = await db.bdDebtorSnapshot.findFirst({
    where: { status: "COMMITTED", statementDate: { lt: snap.statementDate }, id: { not: snapshotId } },
    orderBy: { statementDate: "desc" },
    select: { id: true, statementDate: true },
  })
  if (!prev) {
    await db.$executeRaw`UPDATE "BdDebtorRow" SET "prevBalance" = NULL, "weekPay" = 0 WHERE "snapshotId" = ${snapshotId}`
    return
  }
  const sameMonth = prev.statementDate.slice(0, 7) === snap.statementDate.slice(0, 7)
  // New customers this week: no previous balance, all of this month's payments are new.
  await db.$executeRaw`UPDATE "BdDebtorRow" SET "prevBalance" = NULL, "weekPay" = GREATEST("mtdPay", 0) WHERE "snapshotId" = ${snapshotId}`
  if (sameMonth) {
    await db.$executeRaw`
      UPDATE "BdDebtorRow" AS r
      SET "prevBalance" = p."balance", "weekPay" = GREATEST(r."mtdPay" - p."mtdPay", 0)
      FROM "BdDebtorRow" AS p
      WHERE r."snapshotId" = ${snapshotId} AND p."snapshotId" = ${prev.id} AND p."customerCode" = r."customerCode"`
  } else {
    await db.$executeRaw`
      UPDATE "BdDebtorRow" AS r
      SET "prevBalance" = p."balance", "weekPay" = GREATEST(r."mtdPay", 0)
      FROM "BdDebtorRow" AS p
      WHERE r."snapshotId" = ${snapshotId} AND p."snapshotId" = ${prev.id} AND p."customerCode" = r."customerCode"`
  }
}

/** The committed week right after the given date, whose link to the previous week must be redone. */
export async function nextSnapshotAfter(db: Db, statementDate: string) {
  return db.bdDebtorSnapshot.findFirst({
    where: { status: "COMMITTED", statementDate: { gt: statementDate } },
    orderBy: { statementDate: "asc" },
    select: { id: true },
  })
}

// ---------------------------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------------------------

export const DEBTOR_SORTS = {
  balance_desc: { label: "Highest balance", orderBy: [{ balance: "desc" }] },
  overdue_desc: { label: "Highest overdue", orderBy: [{ overdueAmount: "desc" }, { balance: "desc" }] },
  d150_desc: { label: "Highest 150+ days", orderBy: [{ d150: "desc" }, { balance: "desc" }] },
  paid_desc: { label: "Most paid this week", orderBy: [{ weekPay: "desc" }, { balance: "desc" }] },
  balance_asc: { label: "Lowest balance", orderBy: [{ balance: "asc" }] },
  code_asc: { label: "Customer code", orderBy: [{ customerCode: "asc" }] },
} as const satisfies Record<string, { label: string; orderBy: Prisma.BdDebtorRowOrderByWithRelationInput[] }>

export type DebtorSort = keyof typeof DEBTOR_SORTS

export type DebtorFilters = {
  q?: string
  area?: string // comma separated
  term?: string // number of days, or NONE
  bucket?: string // current | d30 | ... | d150
  risk?: string
  agent?: string
  region?: string
  status?: string // follow-up status, or NONE
  pic?: string
  show?: string // outstanding (default) | credit | all
  sort?: string
  page?: number
}

export function debtorWhere(snapshotId: string, f: DebtorFilters): Prisma.BdDebtorRowWhereInput {
  const and: Prisma.BdDebtorRowWhereInput[] = [{ snapshotId }]
  const q = f.q?.trim()
  if (q) {
    and.push({
      OR: [
        { customerCode: { contains: q, mode: "insensitive" } },
        { name: { contains: q, mode: "insensitive" } },
        { outletName: { contains: q, mode: "insensitive" } },
        { phone: { contains: q } },
      ],
    })
  }
  const areas = (f.area || "").split(",").map((a) => a.trim()).filter(Boolean)
  if (areas.length) {
    and.push({ OR: areas.map((a) => (a === "(BLANK)" ? { area: null } : { area: a })) })
  }
  if (f.term) {
    if (f.term === "NONE") and.push({ termDays: null })
    else if (/^\d+$/.test(f.term)) and.push({ termDays: Number(f.term) })
  }
  if (f.bucket && AGING_BUCKETS.some((b) => b.key === f.bucket)) {
    and.push({ [f.bucket as AgingBucketKey]: { gt: 0 } })
  }
  if (f.risk && (RISK_LEVELS as readonly string[]).includes(f.risk)) and.push({ riskLevel: f.risk as RiskLevel })
  if (f.agent) and.push({ agent: f.agent })
  if (f.region) and.push({ region2: f.region === "(BLANK)" ? null : f.region })
  if (f.status) {
    and.push(f.status === "NONE" ? { account: { lastStatus: null } } : { account: { lastStatus: f.status } })
  }
  if (f.pic) and.push(f.pic === "NONE" ? { account: { picName: null } } : { account: { picName: f.pic } })
  const show = f.show || "active"
  if (show === "outstanding") and.push({ balance: { gt: 0.005 } })
  else if (show === "credit") and.push({ balance: { lt: -0.005 } })
  else if (show === "active") {
    and.push({
      OR: [
        { balance: { gt: 0.005 } },
        { balance: { lt: -0.005 } },
        { d150: { not: 0 } },
        { d120: { not: 0 } },
        { d90: { not: 0 } },
        { d60: { not: 0 } },
        { d30: { not: 0 } },
        { current: { not: 0 } },
      ],
    })
  }
  return { AND: and }
}

const ROW_SELECT = {
  id: true,
  customerCode: true,
  name: true,
  outletName: true,
  current: true,
  d30: true,
  d60: true,
  d90: true,
  d120: true,
  d150: true,
  balance: true,
  pdc: true,
  mtdPay: true,
  mtdSales: true,
  ytdSales: true,
  phone: true,
  lastPayDate: true,
  creditLimitRaw: true,
  termRaw: true,
  termDays: true,
  area: true,
  agent: true,
  region: true,
  region2: true,
  overdueAmount: true,
  riskLevel: true,
  prevBalance: true,
  weekPay: true,
  account: {
    select: {
      creditLimit: true,
      termDaysOverride: true,
      picName: true,
      onHold: true,
      lastStatus: true,
      lastStatusAt: true,
      promiseDate: true,
      lastRemark: true,
    },
  },
} satisfies Prisma.BdDebtorRowSelect

type RawDebtorRow = Prisma.BdDebtorRowGetPayload<{ select: typeof ROW_SELECT }>
export type DebtorRow = Omit<RawDebtorRow, "account"> & {
  account: Omit<RawDebtorRow["account"], "lastStatusAt"> & { lastStatusAt: string | null }
}

const serializeRow = (r: RawDebtorRow): DebtorRow => ({
  ...r,
  account: { ...r.account, lastStatusAt: r.account.lastStatusAt?.toISOString() ?? null },
})

export async function getDebtorPage(snapshotId: string, f: DebtorFilters) {
  const where = debtorWhere(snapshotId, f)
  const sort = (f.sort && f.sort in DEBTOR_SORTS ? f.sort : "balance_desc") as DebtorSort
  const page = Math.max(1, f.page || 1)
  const [rows, filtered, sums] = await Promise.all([
    prisma.bdDebtorRow.findMany({
      where,
      orderBy: [...DEBTOR_SORTS[sort].orderBy, { customerCode: "asc" }],
      skip: (page - 1) * DEBTOR_PAGE_SIZE,
      take: DEBTOR_PAGE_SIZE,
      select: ROW_SELECT,
    }),
    prisma.bdDebtorRow.count({ where }),
    prisma.bdDebtorRow.aggregate({
      where,
      _sum: {
        current: true,
        d30: true,
        d60: true,
        d90: true,
        d120: true,
        d150: true,
        balance: true,
        pdc: true,
        mtdPay: true,
        mtdSales: true,
        ytdSales: true,
        overdueAmount: true,
        weekPay: true,
      },
    }),
  ])
  return {
    rows: rows.map(serializeRow),
    filtered,
    page,
    pageCount: Math.max(1, Math.ceil(filtered / DEBTOR_PAGE_SIZE)),
    sums: {
      current: sums._sum.current ?? 0,
      d30: sums._sum.d30 ?? 0,
      d60: sums._sum.d60 ?? 0,
      d90: sums._sum.d90 ?? 0,
      d120: sums._sum.d120 ?? 0,
      d150: sums._sum.d150 ?? 0,
      balance: sums._sum.balance ?? 0,
      pdc: sums._sum.pdc ?? 0,
      mtdPay: sums._sum.mtdPay ?? 0,
      mtdSales: sums._sum.mtdSales ?? 0,
      ytdSales: sums._sum.ytdSales ?? 0,
      overdueAmount: sums._sum.overdueAmount ?? 0,
      weekPay: sums._sum.weekPay ?? 0,
    },
  }
}

/** All rows that match the filters, for the Excel export (capped). */
export async function getDebtorExportRows(snapshotId: string, f: DebtorFilters) {
  const sort = (f.sort && f.sort in DEBTOR_SORTS ? f.sort : "balance_desc") as DebtorSort
  const rows = await prisma.bdDebtorRow.findMany({
    where: debtorWhere(snapshotId, f),
    orderBy: [...DEBTOR_SORTS[sort].orderBy, { customerCode: "asc" }],
    take: 5000,
    select: ROW_SELECT,
  })
  return rows.map(serializeRow)
}

// ---------------------------------------------------------------------------------------------
// Summary (KPIs, areas, risk)
// ---------------------------------------------------------------------------------------------

export type AreaSummary = {
  area: string | null
  customers: number // total accounts in area (or positive debtors when onlyOutstanding=true)
  debtors: number // positive balance customers
  balance: number // net balance matching unfiltered Excel (or positive balance when onlyOutstanding=true)
  positiveBalance: number
  overdueAmount: number
  current: number
  d30: number
  d60: number
  d90: number
  d120: number
  d150: number
  positiveD150: number
}

export async function getAreaSummary(snapshotId: string, onlyOutstanding = false): Promise<AreaSummary[]> {
  const [groups, posGroups, posD150Groups] = await Promise.all([
    prisma.bdDebtorRow.groupBy({
      by: ["area"],
      where: { snapshotId, ...(onlyOutstanding ? { balance: { gt: 0.005 } } : {}) },
      _count: { _all: true },
      _sum: { balance: true, overdueAmount: true, current: true, d30: true, d60: true, d90: true, d120: true, d150: true },
    }),
    prisma.bdDebtorRow.groupBy({
      by: ["area"],
      where: { snapshotId, balance: { gt: 0.005 } },
      _count: { _all: true },
      _sum: { balance: true },
    }),
    prisma.bdDebtorRow.groupBy({
      by: ["area"],
      where: { snapshotId, d150: { gt: 0.005 } },
      _sum: { d150: true },
    }),
  ])
  const posMap = new Map(posGroups.map((g) => [g.area ?? "__NULL__", { count: g._count._all, balance: g._sum.balance ?? 0 }]))
  const d150Map = new Map(posD150Groups.map((g) => [g.area ?? "__NULL__", g._sum.d150 ?? 0]))
  return groups
    .map((g) => {
      const key = g.area ?? "__NULL__"
      const pos = posMap.get(key)
      return {
        area: g.area,
        customers: g._count._all,
        debtors: pos?.count ?? 0,
        balance: Math.round((g._sum.balance ?? 0) * 100) / 100,
        positiveBalance: Math.round((pos?.balance ?? 0) * 100) / 100,
        overdueAmount: Math.round((g._sum.overdueAmount ?? 0) * 100) / 100,
        current: Math.round((g._sum.current ?? 0) * 100) / 100,
        d30: Math.round((g._sum.d30 ?? 0) * 100) / 100,
        d60: Math.round((g._sum.d60 ?? 0) * 100) / 100,
        d90: Math.round((g._sum.d90 ?? 0) * 100) / 100,
        d120: Math.round((g._sum.d120 ?? 0) * 100) / 100,
        d150: Math.round((g._sum.d150 ?? 0) * 100) / 100,
        positiveD150: Math.round((d150Map.get(key) ?? 0) * 100) / 100,
      }
    })
    .filter((a) => Math.abs(a.balance) > 0.005 || a.positiveBalance > 0.005)
    .sort((a, b) => b.balance - a.balance)
}

export async function getSnapshotKpis(snapshotId: string) {
  const [risk, netAgg, posAgg, credAgg, posD150Agg, paid, followUpWeek] = await Promise.all([
    prisma.bdDebtorRow.groupBy({
      by: ["riskLevel"],
      where: { snapshotId },
      _count: { _all: true },
      _sum: { balance: true, overdueAmount: true, d150: true },
    }),
    prisma.bdDebtorRow.aggregate({ where: { snapshotId }, _sum: { balance: true, d150: true } }),
    prisma.bdDebtorRow.aggregate({ where: { snapshotId, balance: { gt: 0.005 } }, _sum: { balance: true }, _count: { _all: true } }),
    prisma.bdDebtorRow.aggregate({ where: { snapshotId, balance: { lt: -0.005 } }, _sum: { balance: true }, _count: { _all: true } }),
    prisma.bdDebtorRow.aggregate({ where: { snapshotId, d150: { gt: 0.005 } }, _sum: { d150: true }, _count: { _all: true } }),
    prisma.bdDebtorRow.aggregate({ where: { snapshotId, weekPay: { gt: 0 } }, _sum: { weekPay: true }, _count: { _all: true } }),
    prisma.bdDebtorSnapshot.findUnique({ where: { id: snapshotId }, select: { statementDate: true } }),
  ])
  const byRisk = Object.fromEntries(
    RISK_LEVELS.map((lvl) => {
      const g = risk.find((x) => x.riskLevel === lvl)
      return [lvl, { customers: g?._count._all ?? 0, balance: g?._sum.balance ?? 0, overdueAmount: g?._sum.overdueAmount ?? 0 }]
    }),
  ) as Record<RiskLevel, { customers: number; balance: number; overdueAmount: number }>
  const r2 = (n: number | null | undefined) => Math.round((n ?? 0) * 100) / 100
  const overdueAmount = r2(risk.reduce((s, g) => s + (g._sum.overdueAmount ?? 0), 0))
  const overdueCustomers = risk.filter((g) => g.riskLevel !== "CLEAR" && g.riskLevel !== "CURRENT").reduce((s, g) => s + g._count._all, 0)
  const followUps = followUpWeek
    ? await prisma.bdDebtorFollowUp.groupBy({ by: ["status"], where: { weekDate: followUpWeek.statementDate }, _count: { _all: true } })
    : []
  return {
    byRisk,
    netBalance: r2(netAgg._sum.balance),
    positiveBalance: r2(posAgg._sum.balance),
    positiveCustomers: posAgg._count._all,
    creditBalance: r2(credAgg._sum.balance),
    creditCustomers: credAgg._count._all,
    overdueAmount,
    overdueCustomers,
    critical: {
      customers: posD150Agg._count._all,
      amount: r2(posD150Agg._sum.d150),
      netAmount: r2(netAgg._sum.d150),
    },
    weekPay: { amount: r2(paid._sum.weekPay), customers: paid._count._all },
    followUps: Object.fromEntries(followUps.map((f) => [f.status, f._count._all])) as Record<string, number>,
  }
}

export async function getFilterOptions(snapshotId: string) {
  const [areas, agents, regions, terms, pics] = await Promise.all([
    prisma.bdDebtorRow.groupBy({ by: ["area"], where: { snapshotId }, _count: { _all: true } }),
    prisma.bdDebtorRow.groupBy({ by: ["agent"], where: { snapshotId, balance: { gt: 0.005 } }, _count: { _all: true } }),
    prisma.bdDebtorRow.groupBy({ by: ["region2"], where: { snapshotId }, _count: { _all: true } }),
    prisma.bdDebtorRow.groupBy({ by: ["termDays"], where: { snapshotId }, _count: { _all: true } }),
    prisma.bdDebtorAccount.groupBy({ by: ["picName"], where: { picName: { not: null } } }),
  ])
  return {
    areas: areas.map((a) => a.area ?? "(BLANK)").sort(),
    agents: agents
      .filter((a) => a.agent)
      .sort((a, b) => b._count._all - a._count._all)
      .map((a) => a.agent as string),
    regions: regions.map((r) => r.region2 ?? "(BLANK)").sort(),
    terms: terms
      .map((t) => t.termDays)
      .sort((a, b) => (a ?? 9999) - (b ?? 9999))
      .map((t) => (t === null ? "NONE" : String(t))),
    pics: pics.map((p) => p.picName as string).sort(),
  }
}

// ---------------------------------------------------------------------------------------------
// Week vs week, trend, weekly collection, customer detail
// ---------------------------------------------------------------------------------------------

export async function compareSnapshots(aId: string, bId: string, area?: string | null) {
  const one = async (snapshotId: string) => {
    const where: Prisma.BdDebtorRowWhereInput = { snapshotId, ...(area ? { area: area === "(BLANK)" ? null : area } : {}) }
    const [sum, buckets] = await Promise.all([
      prisma.bdDebtorRow.aggregate({
        where,
        _sum: { balance: true, current: true, d30: true, d60: true, d90: true, d120: true, d150: true },
      }),
      Promise.all(
        AGING_BUCKETS.map((b) => prisma.bdDebtorRow.count({ where: { ...where, [b.key]: { gt: 0.005 } } })),
      ),
    ])
    const outlets = Object.fromEntries(AGING_BUCKETS.map((b, i) => [b.key, buckets[i]])) as Record<AgingBucketKey, number>
    const debtors = await prisma.bdDebtorRow.count({ where: { ...where, balance: { gt: 0.005 } } })
    return {
      balance: sum._sum.balance ?? 0,
      current: sum._sum.current ?? 0,
      d30: sum._sum.d30 ?? 0,
      d60: sum._sum.d60 ?? 0,
      d90: sum._sum.d90 ?? 0,
      d120: sum._sum.d120 ?? 0,
      d150: sum._sum.d150 ?? 0,
      outlets,
      debtors,
    }
  }
  const [a, b] = await Promise.all([one(aId), one(bId)])
  return { a, b }
}

export async function getWeeklyCollection(snapshotId: string) {
  const snap = await prisma.bdDebtorSnapshot.findUnique({ where: { id: snapshotId }, select: { statementDate: true } })
  if (!snap) return { paidRows: [], reducedRows: [], followUps: [] }
  const [paidRows, reducedRows, followUps] = await Promise.all([
    prisma.bdDebtorRow.findMany({
      where: { snapshotId, weekPay: { gt: 0.005 } },
      orderBy: [{ weekPay: "desc" }],
      take: 500,
      select: ROW_SELECT,
    }),
    // Balance went down without a recorded payment this week (credit note, contra, correction).
    prisma.$queryRaw<{ customerCode: string; name: string; outletName: string | null; area: string | null; balance: number; prevBalance: number }[]>`
      SELECT "customerCode", "name", "outletName", "area", "balance", "prevBalance"
      FROM "BdDebtorRow"
      WHERE "snapshotId" = ${snapshotId} AND "prevBalance" IS NOT NULL
        AND "balance" < "prevBalance" - 0.005 AND "weekPay" <= 0.005
      ORDER BY ("prevBalance" - "balance") DESC
      LIMIT 300`,
    prisma.bdDebtorFollowUp.findMany({
      where: { weekDate: snap.statementDate, status: { in: ["PAID", "PARTIAL_PAID", "PROMISE_TO_PAY"] } },
      orderBy: { createdAt: "desc" },
      take: 500,
      select: {
        id: true,
        customerCode: true,
        status: true,
        amount: true,
        promiseDate: true,
        remark: true,
        createdByName: true,
        createdAt: true,
        account: { select: { name: true } },
      },
    }),
  ])
  return {
    paidRows: paidRows.map(serializeRow),
    reducedRows,
    followUps: followUps.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() })),
  }
}

export async function getDebtorDetail(customerCode: string) {
  const [account, followUps, history] = await Promise.all([
    prisma.bdDebtorAccount.findUnique({ where: { customerCode } }),
    prisma.bdDebtorFollowUp.findMany({
      where: { customerCode },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        weekDate: true,
        status: true,
        amount: true,
        promiseDate: true,
        channel: true,
        remark: true,
        createdByName: true,
        createdAt: true,
      },
    }),
    prisma.bdDebtorRow.findMany({
      where: { customerCode, snapshot: { status: "COMMITTED" } },
      select: {
        balance: true,
        current: true,
        d30: true,
        d60: true,
        d90: true,
        d120: true,
        d150: true,
        weekPay: true,
        riskLevel: true,
        mtdPay: true,
        snapshot: { select: { statementDate: true } },
      },
    }),
  ])
  if (!account) return null
  return {
    account: {
      ...account,
      lastStatusAt: account.lastStatusAt?.toISOString() ?? null,
      createdAt: account.createdAt.toISOString(),
      updatedAt: account.updatedAt.toISOString(),
    },
    followUps: followUps.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() })),
    history: history
      .map(({ snapshot, ...h }) => ({ ...h, statementDate: snapshot.statementDate }))
      .sort((a, b) => a.statementDate.localeCompare(b.statementDate)),
  }
}

export type DebtorDetail = NonNullable<Awaited<ReturnType<typeof getDebtorDetail>>>
export type WeeklyCollection = Awaited<ReturnType<typeof getWeeklyCollection>>
export type SnapshotKpis = Awaited<ReturnType<typeof getSnapshotKpis>>
export type SnapshotComparison = Awaited<ReturnType<typeof compareSnapshots>>
export type DebtorFilterOptions = Awaited<ReturnType<typeof getFilterOptions>>
export type DebtorPage = Awaited<ReturnType<typeof getDebtorPage>>
