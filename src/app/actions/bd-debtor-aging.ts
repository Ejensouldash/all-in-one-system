"use server"

import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdCreditControl } from "@/lib/business-development/access"
import { logBdActivity } from "@/lib/business-development/activity-log"
import {
  FOLLOW_UP_CHANNELS,
  FOLLOW_UP_STATUSES,
  bucketsOf,
  computeRisk,
  formatRM,
  type DebtorRowInput,
  type DebtorTotals,
} from "@/lib/business-development/debtor-aging-shared"
import {
  computeSnapshotTotals,
  getDebtorDetail,
  linkSnapshotToPrevious,
  nextSnapshotAfter,
} from "@/lib/business-development/debtor-aging-server"

// A week is imported in three steps: start, send rows in chunks, commit. Until the commit the rows are
// invisible. Committing a week that already exists replaces that week only; other weeks stay as history.

const PAGE = "/business-development/credit-control"
const MAX_CHUNK = 1500
const DAY = /^\d{4}-\d{2}-\d{2}$/

const clip = (v: unknown, n = 300) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null)
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : 0)
const numOrNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : null)
const day = (v: unknown) => (typeof v === "string" && DAY.test(v) ? v : null)

async function requireCreditControl() {
  const access = await getAccessInfo()
  if (!access || !canAccessBdCreditControl(access)) return null
  return access
}

const DENIED = { success: false as const, error: "You do not have access to Credit Control." }

// ---------------------------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------------------------

/** The week before the one being imported, for the preview's "vs last week" figures. */
export async function getDebtorImportBaseline(input: { statementDate: string }) {
  const access = await requireCreditControl()
  if (!access) return DENIED
  const statementDate = day(input.statementDate)
  if (!statementDate) return { success: false as const, error: "Invalid statement date." }
  const [existing, prev] = await Promise.all([
    prisma.bdDebtorSnapshot.findFirst({
      where: { status: "COMMITTED", statementDate },
      select: { id: true, fileName: true, importedByName: true, committedAt: true },
    }),
    prisma.bdDebtorSnapshot.findFirst({
      where: { status: "COMMITTED", statementDate: { lt: statementDate } },
      orderBy: { statementDate: "desc" },
      select: { id: true, statementDate: true, totals: true },
    }),
  ])
  const balances = prev
    ? await prisma.bdDebtorRow.findMany({ where: { snapshotId: prev.id }, select: { customerCode: true, balance: true } })
    : []
  return {
    success: true as const,
    existing: existing
      ? { fileName: existing.fileName, importedByName: existing.importedByName, committedAt: existing.committedAt?.toISOString() ?? null }
      : null,
    previous: prev
      ? {
          statementDate: prev.statementDate,
          totals: (prev.totals as DebtorTotals | null) ?? null,
          balances: balances.map((b) => [b.customerCode, b.balance] as [string, number]),
        }
      : null,
  }
}

export async function startDebtorImport(input: { fileName: string; sheetName: string; statementDate: string; source?: "UPLOAD" | "BACKFILL" }) {
  const access = await requireCreditControl()
  if (!access) return DENIED
  const statementDate = day(input.statementDate)
  if (!statementDate) return { success: false as const, error: "Invalid statement date." }

  // Imports abandoned half-way (closed tab, lost connection) are cleared after a day.
  await prisma.bdDebtorSnapshot.deleteMany({
    where: { status: "IN_PROGRESS", createdAt: { lt: new Date(Date.now() - 24 * 3600 * 1000) } },
  })

  const created = await prisma.bdDebtorSnapshot.create({
    data: {
      statementDate,
      fileName: String(input.fileName || "upload.xlsx").slice(0, 200),
      sheetName: String(input.sheetName || "").slice(0, 60),
      source: input.source === "BACKFILL" ? "BACKFILL" : "UPLOAD",
      importedById: access.userId,
      importedByName: access.name || "Unknown User",
    },
    select: { id: true },
  })
  return { success: true as const, snapshotId: created.id }
}

export async function appendDebtorRows(input: { snapshotId: string; rows: DebtorRowInput[] }) {
  const access = await requireCreditControl()
  if (!access) return DENIED
  if (!Array.isArray(input.rows) || input.rows.length === 0) return { success: true as const, inserted: 0 }
  if (input.rows.length > MAX_CHUNK) return { success: false as const, error: "Too many rows in one batch." }

  const snap = await prisma.bdDebtorSnapshot.findUnique({
    where: { id: input.snapshotId },
    select: { status: true, importedById: true },
  })
  if (!snap || snap.status !== "IN_PROGRESS" || snap.importedById !== access.userId) {
    return { success: false as const, error: "This import is no longer open. Please start again." }
  }

  const rows = input.rows
    .filter((r) => r && typeof r.customerCode === "string" && r.customerCode.trim())
    .map((r) => {
      const code = r.customerCode.trim().toUpperCase().slice(0, 40)
      const termDays = typeof r.termDays === "number" && Number.isInteger(r.termDays) && r.termDays >= 0 && r.termDays < 1000 ? r.termDays : null
      return {
        customerCode: code,
        name: clip(r.name, 300) || code,
        outletName: clip(r.outletName, 300),
        current: num(r.current),
        d30: num(r.d30),
        d60: num(r.d60),
        d90: num(r.d90),
        d120: num(r.d120),
        d150: num(r.d150),
        balance: num(r.balance),
        pdc: num(r.pdc),
        mtdPay: num(r.mtdPay),
        mtdSales: num(r.mtdSales),
        ytdSales: num(r.ytdSales),
        phone: clip(r.phone, 80),
        lastPayDate: day(r.lastPayDate),
        creditLimitRaw: numOrNull(r.creditLimitRaw),
        termRaw: clip(r.termRaw, 40),
        termDays,
        area: clip(r.area, 80),
        agent: clip(r.agent, 120),
        region: clip(r.region, 40),
        region2: clip(r.region2, 40),
      }
    })
  const codes = [...new Set(rows.map((r) => r.customerCode))]

  // Every customer gets an account the first time it appears; BD settings live there across weeks.
  await prisma.bdDebtorAccount.createMany({
    data: rows.map((r) => ({ customerCode: r.customerCode, name: r.name })),
    skipDuplicates: true,
  })
  const accounts = await prisma.bdDebtorAccount.findMany({
    where: {
      customerCode: { in: codes },
      OR: [{ creditLimit: { not: null } }, { termDaysOverride: { not: null } }, { onHold: true }],
    },
    select: { customerCode: true, creditLimit: true, termDaysOverride: true, onHold: true },
  })
  const accountOf = new Map(accounts.map((a) => [a.customerCode, a]))

  const result = await prisma.bdDebtorRow.createMany({
    data: rows.map((r) => {
      const account = accountOf.get(r.customerCode)
      // The Excel's Cr-Limit counts when BD has not set one in the system.
      const creditLimit = account?.creditLimit ?? r.creditLimitRaw
      const risk = computeRisk({
        buckets: bucketsOf(r),
        balance: r.balance,
        termDays: r.termDays,
        account: { creditLimit, termDaysOverride: account?.termDaysOverride, onHold: account?.onHold },
      })
      return { ...r, snapshotId: input.snapshotId, riskLevel: risk.riskLevel, overdueAmount: risk.overdueAmount }
    }),
    skipDuplicates: true,
  })
  return { success: true as const, inserted: result.count }
}

export async function commitDebtorImport(input: { snapshotId: string; expectedRows: number }) {
  const access = await requireCreditControl()
  if (!access) return DENIED

  const snap = await prisma.bdDebtorSnapshot.findUnique({
    where: { id: input.snapshotId },
    select: { status: true, importedById: true, statementDate: true, fileName: true, sheetName: true, source: true },
  })
  if (!snap || snap.status !== "IN_PROGRESS" || snap.importedById !== access.userId) {
    return { success: false as const, error: "This import is no longer open. Please start again." }
  }

  const rowCount = await prisma.bdDebtorRow.count({ where: { snapshotId: input.snapshotId } })
  if (rowCount !== input.expectedRows) {
    await prisma.bdDebtorSnapshot.delete({ where: { id: input.snapshotId } })
    return {
      success: false as const,
      error: `Only ${rowCount} of ${input.expectedRows} rows arrived. Nothing was changed; please import again.`,
    }
  }

  const replaced = await prisma.bdDebtorSnapshot.findMany({
    where: { status: "COMMITTED", statementDate: snap.statementDate },
    select: { id: true, rowCount: true },
  })

  const totals = await prisma.$transaction(
    async (tx) => {
      if (replaced.length) await tx.bdDebtorSnapshot.deleteMany({ where: { id: { in: replaced.map((r) => r.id) } } })
      const t = await computeSnapshotTotals(tx, input.snapshotId)
      await tx.bdDebtorSnapshot.update({
        where: { id: input.snapshotId },
        data: { status: "COMMITTED", rowCount, totals: t, committedAt: new Date() },
      })
      await linkSnapshotToPrevious(tx, input.snapshotId)
      const next = await nextSnapshotAfter(tx, snap.statementDate)
      if (next) await linkSnapshotToPrevious(tx, next.id)
      await logBdActivity(
        access,
        {
          module: "CREDIT_CONTROL",
          action: replaced.length ? "AGING_REPLACED" : "AGING_IMPORTED",
          referenceId: input.snapshotId,
          referenceNo: snap.statementDate,
          previousValue: replaced.length ? `${replaced[0].rowCount} rows` : null,
          newValue: `${rowCount} rows · ${formatRM(t.balance)}`,
          details: `${snap.fileName} (tab ${snap.sheetName}, ${snap.source})`,
        },
        tx,
      )
      return t
    },
    { timeout: 60_000 },
  )

  revalidatePath(PAGE)
  return { success: true as const, rowCount, totals }
}

export async function cancelDebtorImport(snapshotId: string) {
  const access = await requireCreditControl()
  if (!access) return { success: false as const }
  await prisma.bdDebtorSnapshot.deleteMany({
    where: { id: snapshotId, status: "IN_PROGRESS", importedById: access.userId },
  })
  return { success: true as const }
}

/** Removes one week (for a wrong upload). Follow-ups are kept: they belong to the customer. */
export async function deleteDebtorSnapshot(snapshotId: string) {
  const access = await requireCreditControl()
  if (!access) return DENIED
  const snap = await prisma.bdDebtorSnapshot.findUnique({
    where: { id: snapshotId },
    select: { statementDate: true, rowCount: true, fileName: true, status: true },
  })
  if (!snap || snap.status !== "COMMITTED") return { success: false as const, error: "Week not found." }
  await prisma.$transaction(async (tx) => {
    await tx.bdDebtorSnapshot.delete({ where: { id: snapshotId } })
    const next = await nextSnapshotAfter(tx, snap.statementDate)
    if (next) await linkSnapshotToPrevious(tx, next.id)
    await logBdActivity(
      access,
      {
        module: "CREDIT_CONTROL",
        action: "AGING_DELETED",
        referenceId: snapshotId,
        referenceNo: snap.statementDate,
        previousValue: `${snap.rowCount} rows`,
        details: snap.fileName,
      },
      tx,
    )
  })
  revalidatePath(PAGE)
  return { success: true as const }
}

// ---------------------------------------------------------------------------------------------
// Follow-ups and account settings
// ---------------------------------------------------------------------------------------------

/** Re-rates the customer's line in the latest week after its limit, term or hold changes. */
async function rerateLatest(customerCode: string) {
  const latest = await prisma.bdDebtorSnapshot.findFirst({
    where: { status: "COMMITTED" },
    orderBy: { statementDate: "desc" },
    select: { id: true },
  })
  if (!latest) return
  const [row, account] = await Promise.all([
    prisma.bdDebtorRow.findUnique({
      where: { snapshotId_customerCode: { snapshotId: latest.id, customerCode } },
      select: { id: true, current: true, d30: true, d60: true, d90: true, d120: true, d150: true, balance: true, termDays: true, creditLimitRaw: true },
    }),
    prisma.bdDebtorAccount.findUnique({
      where: { customerCode },
      select: { creditLimit: true, termDaysOverride: true, onHold: true },
    }),
  ])
  if (!row) return
  const risk = computeRisk({
    buckets: bucketsOf(row),
    balance: row.balance,
    termDays: row.termDays,
    account: { creditLimit: account?.creditLimit ?? row.creditLimitRaw, termDaysOverride: account?.termDaysOverride, onHold: account?.onHold },
  })
  await prisma.bdDebtorRow.update({ where: { id: row.id }, data: risk })
}

export async function addDebtorFollowUp(input: {
  customerCode: string
  weekDate: string
  status: string
  amount?: number | null
  promiseDate?: string | null
  channel?: string | null
  remark?: string | null
}) {
  const access = await requireCreditControl()
  if (!access) return DENIED
  const status = (FOLLOW_UP_STATUSES as readonly string[]).includes(input.status) ? input.status : null
  if (!status) return { success: false as const, error: "Choose a status." }
  const weekDate = day(input.weekDate)
  if (!weekDate) return { success: false as const, error: "Invalid week." }
  const channel = input.channel && (FOLLOW_UP_CHANNELS as readonly string[]).includes(input.channel) ? input.channel : null
  const amount = numOrNull(input.amount)
  if (amount !== null && amount < 0) return { success: false as const, error: "Amount cannot be negative." }
  const promiseDate = day(input.promiseDate)
  if (status === "PROMISE_TO_PAY" && !promiseDate) return { success: false as const, error: "Enter the promised payment date." }
  if ((status === "PAID" || status === "PARTIAL_PAID") && amount === null) {
    return { success: false as const, error: "Enter the amount paid." }
  }
  const remark = clip(input.remark, 2000)

  const account = await prisma.bdDebtorAccount.findUnique({ where: { customerCode: input.customerCode }, select: { customerCode: true, onHold: true } })
  if (!account) return { success: false as const, error: "Customer not found." }

  await prisma.$transaction(async (tx) => {
    await tx.bdDebtorFollowUp.create({
      data: {
        customerCode: account.customerCode,
        weekDate,
        status,
        amount,
        promiseDate,
        channel,
        remark,
        createdById: access.userId,
        createdByName: access.name || "Unknown User",
      },
    })
    await tx.bdDebtorAccount.update({
      where: { customerCode: account.customerCode },
      data: {
        lastStatus: status,
        lastStatusAt: new Date(),
        lastStatusBy: access.name || "Unknown User",
        promiseDate: status === "PROMISE_TO_PAY" ? promiseDate : null,
        lastRemark: remark,
        ...(status === "CREDIT_HOLD" ? { onHold: true } : {}),
      },
    })
    await logBdActivity(
      access,
      {
        module: "CREDIT_CONTROL",
        action: "FOLLOW_UP",
        referenceNo: account.customerCode,
        newValue: [status, amount !== null ? formatRM(amount) : null, promiseDate ? `promise ${promiseDate}` : null].filter(Boolean).join(" · "),
        details: remark,
      },
      tx,
    )
  })
  if (status === "CREDIT_HOLD" && !account.onHold) await rerateLatest(account.customerCode)

  revalidatePath(PAGE)
  return { success: true as const, detail: await getDebtorDetail(account.customerCode) }
}

export async function updateDebtorAccount(input: {
  customerCode: string
  creditLimit: number | null
  termDaysOverride: number | null
  picName: string | null
  onHold: boolean
  holdReason: string | null
  notes: string | null
}) {
  const access = await requireCreditControl()
  if (!access) return DENIED
  const before = await prisma.bdDebtorAccount.findUnique({ where: { customerCode: input.customerCode } })
  if (!before) return { success: false as const, error: "Customer not found." }

  const creditLimit = numOrNull(input.creditLimit)
  if (creditLimit !== null && creditLimit < 0) return { success: false as const, error: "Credit limit cannot be negative." }
  const term = input.termDaysOverride
  const termDaysOverride = typeof term === "number" && Number.isInteger(term) && term >= 0 && term < 1000 ? term : null
  const data = {
    creditLimit: creditLimit && creditLimit > 0 ? creditLimit : null,
    termDaysOverride,
    picName: clip(input.picName, 120),
    onHold: !!input.onHold,
    holdReason: input.onHold ? clip(input.holdReason, 500) : null,
    notes: clip(input.notes, 4000),
  }

  const changes: string[] = []
  if (before.creditLimit !== data.creditLimit) changes.push(`limit ${before.creditLimit ?? "—"} → ${data.creditLimit ?? "—"}`)
  if (before.termDaysOverride !== data.termDaysOverride) changes.push(`term ${before.termDaysOverride ?? "Excel"} → ${data.termDaysOverride ?? "Excel"}`)
  if (before.picName !== data.picName) changes.push(`PIC ${before.picName ?? "—"} → ${data.picName ?? "—"}`)
  if (before.onHold !== data.onHold) changes.push(data.onHold ? "put on hold" : "hold released")

  await prisma.$transaction(async (tx) => {
    await tx.bdDebtorAccount.update({ where: { customerCode: input.customerCode }, data })
    if (changes.length) {
      await logBdActivity(
        access,
        {
          module: "CREDIT_CONTROL",
          action: "ACCOUNT_UPDATED",
          referenceNo: input.customerCode,
          newValue: changes.join("; "),
          details: data.onHold ? data.holdReason : null,
        },
        tx,
      )
    }
  })
  if (
    before.creditLimit !== data.creditLimit ||
    before.termDaysOverride !== data.termDaysOverride ||
    before.onHold !== data.onHold
  ) {
    await rerateLatest(input.customerCode)
  }

  revalidatePath(PAGE)
  return { success: true as const, detail: await getDebtorDetail(input.customerCode) }
}

export async function loadDebtorDetail(customerCode: string) {
  const access = await requireCreditControl()
  if (!access) return DENIED
  const detail = await getDebtorDetail(String(customerCode).slice(0, 40))
  if (!detail) return { success: false as const, error: "Customer not found." }
  return { success: true as const, detail }
}
