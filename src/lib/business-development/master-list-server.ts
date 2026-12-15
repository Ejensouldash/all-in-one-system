import "server-only"

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { MASTER_LIST_YEAR } from "@/lib/business-development/ops-shared"

// Read-side of the imported Master List. Every query reads only the ACTIVE import of a year and picks
// its columns, so the tracker never loads the full 8,000-row sheet.

/** Prisma's `not` drops NULLs, and most rows have no flag at all. */
const NOT_CANCELLED: Prisma.BdMasterListRowWhereInput = { OR: [{ rowFlag: null }, { rowFlag: { not: "CANCEL" } }] }

export async function getActiveMasterListImport(year: number = MASTER_LIST_YEAR) {
  return prisma.bdMasterListImport.findFirst({
    where: { sourceYear: year, status: "ACTIVE" },
    orderBy: { committedAt: "desc" },
    select: {
      id: true,
      sourceYear: true,
      fileName: true,
      rowCount: true,
      importedByName: true,
      committedAt: true,
    },
  })
}

export async function getMasterListYears(): Promise<number[]> {
  const rows = await prisma.bdMasterListImport.findMany({
    where: { status: "ACTIVE" },
    distinct: ["sourceYear"],
    select: { sourceYear: true },
  })
  return rows.map((r) => r.sourceYear)
}

export type FlowMonth = { month: number; po: number; so: number; do: number; pending: number }
export type OperationalFlow = {
  year: number
  months: FlowMonth[]
  totals: { po: number; so: number; do: number; pending: number }
  importInfo: { fileName: string; importedByName: string; committedAt: string | null } | null
}

/**
 * PO by PO month, SO by SO date, DO by DO date, Pending = PO rows of that month with no DO yet.
 * Cancelled rows are left out. An SO or DO with no usable date counts in its PO month.
 */
export async function getOperationalFlow(year: number): Promise<OperationalFlow> {
  const months: FlowMonth[] = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, po: 0, so: 0, do: 0, pending: 0 }))
  const active = await prisma.bdMasterListImport.findFirst({
    where: { status: "ACTIVE", sourceYear: year },
    orderBy: { committedAt: "desc" },
    select: { id: true, fileName: true, importedByName: true, committedAt: true },
  })
  // SOs and DOs of December POs can fall in January, so the next year's import is read too.
  const imports = await prisma.bdMasterListImport.findMany({
    where: { status: "ACTIVE", sourceYear: { in: [year - 1, year, year + 1] } },
    select: { id: true },
  })
  const ids = imports.map((i) => i.id)
  if (ids.length > 0) {
    const yearPrefix = `${year}-`
    const rows = await prisma.$queryRaw<{ kind: string; m: string; n: number }[]>`
      SELECT 'po' AS kind, "monthKey" AS m, COUNT(*)::int AS n
        FROM "BdMasterListRow"
       WHERE "importId" = ANY(${ids}) AND "rowFlag" IS DISTINCT FROM 'CANCEL' AND "monthKey" LIKE ${yearPrefix + "%"}
       GROUP BY 2
      UNION ALL
      SELECT 'pending', "monthKey", COUNT(*)::int
        FROM "BdMasterListRow"
       WHERE "importId" = ANY(${ids}) AND "rowFlag" IS DISTINCT FROM 'CANCEL' AND "doNumber" IS NULL
         AND "monthKey" LIKE ${yearPrefix + "%"}
       GROUP BY 2
      UNION ALL
      SELECT 'so', COALESCE(to_char("soDate", 'YYYY-MM'), "monthKey"), COUNT(*)::int
        FROM "BdMasterListRow"
       WHERE "importId" = ANY(${ids}) AND "rowFlag" IS DISTINCT FROM 'CANCEL' AND "soNumber" IS NOT NULL
       GROUP BY 2
      UNION ALL
      SELECT 'do', COALESCE(to_char("doDate", 'YYYY-MM'), "monthKey"), COUNT(*)::int
        FROM "BdMasterListRow"
       WHERE "importId" = ANY(${ids}) AND "rowFlag" IS DISTINCT FROM 'CANCEL' AND "doNumber" IS NOT NULL
       GROUP BY 2
    `
    for (const r of rows) {
      if (!r.m?.startsWith(yearPrefix)) continue
      const month = Number(r.m.slice(5, 7))
      const target = months[month - 1]
      if (!target) continue
      if (r.kind === "po") target.po += r.n
      else if (r.kind === "so") target.so += r.n
      else if (r.kind === "do") target.do += r.n
      else if (r.kind === "pending") target.pending += r.n
    }
  }
  const totals = months.reduce(
    (t, m) => ({ po: t.po + m.po, so: t.so + m.so, do: t.do + m.do, pending: t.pending + m.pending }),
    { po: 0, so: 0, do: 0, pending: 0 },
  )
  return {
    year,
    months,
    totals,
    importInfo: active
      ? {
          fileName: active.fileName,
          importedByName: active.importedByName,
          committedAt: active.committedAt?.toISOString() ?? null,
        }
      : null,
  }
}

// ---------------------------------------------------------------------------------------------
// Tracker table
// ---------------------------------------------------------------------------------------------

export type TrackerFilters = {
  q?: string
  customer?: string
  month?: string // yyyy-mm
  date?: string // yyyy-mm-dd, matches PO date or DO date
  sku?: string // 425x24 | 425x6 | 800x12 | 800x20
  status?: string // ALL | DELIVERED | PENDING
  method?: string // ALL | PICKUP | DELIVERY
  page?: number
}

export const TRACKER_PAGE_SIZE = 20

const SKU_QTY_FIELD: Record<string, keyof Prisma.BdMasterListRowWhereInput> = {
  "425x24": "qty425x24",
  "425x6": "qty425x6",
  "800x12": "qty800x12",
  "800x20": "qty800x20",
}

export function buildTrackerWhere(importId: string, f: TrackerFilters): Prisma.BdMasterListRowWhereInput {
  const and: Prisma.BdMasterListRowWhereInput[] = [{ importId }]
  const q = f.q?.trim()
  if (q) {
    const contains = { contains: q, mode: "insensitive" as const }
    and.push({
      OR: [
        { customerName: contains },
        { stationName: contains },
        { customerCode: contains },
        { poNumber: contains },
        { soNumber: contains },
        { doNumber: contains },
        { state: contains },
      ],
    })
  }
  if (f.customer) and.push({ customerName: f.customer })
  if (f.month && /^\d{4}-\d{2}$/.test(f.month)) and.push({ monthKey: f.month })
  if (f.date && /^\d{4}-\d{2}-\d{2}$/.test(f.date)) {
    const day = new Date(`${f.date}T00:00:00.000Z`)
    and.push({ OR: [{ poDate: day }, { doDate: day }] })
  }
  if (f.sku && SKU_QTY_FIELD[f.sku]) and.push({ [SKU_QTY_FIELD[f.sku]]: { gt: 0 } })
  if (f.status === "DELIVERED") and.push({ doNumber: { not: null } })
  if (f.status === "PENDING") and.push({ doNumber: null }, NOT_CANCELLED)
  if (f.method === "PICKUP" || f.method === "DELIVERY") and.push({ method: f.method })
  return { AND: and }
}

const TRACKER_ROW_SELECT = {
  id: true,
  rowKey: true,
  sheetRow: true,
  monthKey: true,
  poDate: true,
  poNumber: true,
  customerCode: true,
  customerName: true,
  stationName: true,
  area: true,
  agent: true,
  state: true,
  deliveryTo: true,
  reqDelivery: true,
  qty425x24: true,
  price425x24: true,
  qty425x6: true,
  price425x6: true,
  qty800x12: true,
  price800x12: true,
  qty800x20: true,
  price800x20: true,
  totalQty: true,
  totalPrice: true,
  soNumber: true,
  soDate: true,
  doNumber: true,
  doDate: true,
  deliveryDate: true,
  deliveredQty: true,
  invoiceNo: true,
  method: true,
  rowFlag: true,
  remarks: true,
} satisfies Prisma.BdMasterListRowSelect

type TrackerRowRecord = Prisma.BdMasterListRowGetPayload<{ select: typeof TRACKER_ROW_SELECT }>

const isoDay = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null)

export function serializeTrackerRow(r: TrackerRowRecord) {
  return { ...r, poDate: isoDay(r.poDate), soDate: isoDay(r.soDate), doDate: isoDay(r.doDate), deliveryDate: isoDay(r.deliveryDate) }
}

export type TrackerRow = ReturnType<typeof serializeTrackerRow>

export async function getTrackerPage(importId: string, filters: TrackerFilters) {
  const where = buildTrackerWhere(importId, filters)
  const page = Math.max(1, filters.page || 1)
  // The four KPI cards come from one query; the page and its count are the only other round trips.
  const [rows, filtered, [summary]] = await Promise.all([
    prisma.bdMasterListRow.findMany({
      where,
      orderBy: [{ poDate: { sort: "desc", nulls: "last" } }, { sheetRow: "desc" }],
      skip: (page - 1) * TRACKER_PAGE_SIZE,
      take: TRACKER_PAGE_SIZE,
      select: TRACKER_ROW_SELECT,
    }),
    prisma.bdMasterListRow.count({ where }),
    prisma.$queryRaw<{ total: number; issuedSo: number; delivered: number; pending: number }[]>`
      SELECT
        count(*)::int AS "total",
        count(*) FILTER (WHERE "soNumber" IS NOT NULL)::int AS "issuedSo",
        count(*) FILTER (WHERE "doNumber" IS NOT NULL)::int AS "delivered",
        count(*) FILTER (WHERE "doNumber" IS NULL AND ("rowFlag" IS NULL OR "rowFlag" <> 'CANCEL'))::int AS "pending"
      FROM "BdMasterListRow"
      WHERE "importId" = ${importId}`,
  ])
  return {
    rows: rows.map(serializeTrackerRow),
    filtered,
    page,
    pageCount: Math.max(1, Math.ceil(filtered / TRACKER_PAGE_SIZE)),
    summary: {
      total: summary?.total ?? 0,
      issuedSo: summary?.issuedSo ?? 0,
      delivered: summary?.delivered ?? 0,
      pending: summary?.pending ?? 0,
    },
  }
}

export async function getTrackerFilterOptions(importId: string) {
  // One round trip with SQL DISTINCT. Prisma's `distinct` pulls every row and de-duplicates in memory,
  // which took ~15 s over 8,000 rows and starved the connection pool.
  const [result] = await prisma.$queryRaw<{ customers: string[] | null; months: string[] | null; states: string[] | null }[]>`
    SELECT
      ARRAY(SELECT DISTINCT "customerName" FROM "BdMasterListRow" WHERE "importId" = ${importId} ORDER BY 1) AS "customers",
      ARRAY(SELECT DISTINCT "monthKey" FROM "BdMasterListRow" WHERE "importId" = ${importId} ORDER BY 1) AS "months",
      ARRAY(SELECT DISTINCT "state" FROM "BdMasterListRow" WHERE "importId" = ${importId} AND "state" IS NOT NULL ORDER BY 1) AS "states"`
  return {
    customers: result?.customers ?? [],
    months: result?.months ?? [],
    states: result?.states ?? [],
  }
}

/** Rows that have no DO yet (and are not cancelled), for the expedite request picker. */
export async function getUndeliveredRows(params: { customer: string; month?: string; poNumber?: string }) {
  const active = await getActiveMasterListImport()
  if (!active) return []
  const and: Prisma.BdMasterListRowWhereInput[] = [
    { importId: active.id, customerName: params.customer, doNumber: null },
    NOT_CANCELLED,
  ]
  if (params.month && /^\d{4}-\d{2}$/.test(params.month)) and.push({ monthKey: params.month })
  if (params.poNumber?.trim()) and.push({ poNumber: { contains: params.poNumber.trim(), mode: "insensitive" } })
  const rows = await prisma.bdMasterListRow.findMany({
    where: { AND: and },
    orderBy: [{ poDate: { sort: "desc", nulls: "last" } }, { sheetRow: "desc" }],
    take: 100,
    select: TRACKER_ROW_SELECT,
  })
  return rows.map(serializeTrackerRow)
}

/** Short "425x24: 100, 800x20: 200" description of what a row ordered. */
export function describeRowItems(r: {
  qty425x24: number
  qty425x6: number
  qty800x12: number
  qty800x20: number
}): string {
  const parts: string[] = []
  if (r.qty425x24) parts.push(`425ml x24: ${r.qty425x24} ctn`)
  if (r.qty425x6) parts.push(`425ml x6: ${r.qty425x6} ctn`)
  if (r.qty800x12) parts.push(`800ml x12: ${r.qty800x12} ctn`)
  if (r.qty800x20) parts.push(`800ml x20: ${r.qty800x20} ctn`)
  return parts.join(", ")
}

/**
 * Dashboard cards from the active Master List (cancelled rows excluded):
 * outstanding = no DO yet, pendingSo = no SO yet, pendingDelivery = SO issued but no DO yet.
 * Null when no Master List has been imported, so the dashboard can fall back to the older figures.
 */
export async function getMasterListPipelineCounts(year: number = MASTER_LIST_YEAR) {
  const active = await getActiveMasterListImport(year)
  if (!active) return null
  const [row] = await prisma.$queryRaw<{ outstanding: number; pendingSo: number; pendingDelivery: number }[]>`
    SELECT
      count(*) FILTER (WHERE "doNumber" IS NULL)::int AS "outstanding",
      count(*) FILTER (WHERE "soNumber" IS NULL)::int AS "pendingSo",
      count(*) FILTER (WHERE "soNumber" IS NOT NULL AND "doNumber" IS NULL)::int AS "pendingDelivery"
    FROM "BdMasterListRow"
    WHERE "importId" = ${active.id} AND ("rowFlag" IS NULL OR "rowFlag" <> 'CANCEL')`
  return row ?? { outstanding: 0, pendingSo: 0, pendingDelivery: 0 }
}
