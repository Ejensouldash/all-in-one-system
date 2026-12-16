// Shared by the browser parser, the server actions and the Credit Control pages.

export const AGING_BUCKETS = [
  { key: "current", label: "Current", months: 0 },
  { key: "d30", label: "30 Days", months: 1 },
  { key: "d60", label: "60 Days", months: 2 },
  { key: "d90", label: "90 Days", months: 3 },
  { key: "d120", label: "120 Days", months: 4 },
  { key: "d150", label: "150+ Days", months: 5 },
] as const

/** Exact left-to-right column order and header spelling from DEBTORS AGING Excel. */
export const EXCEL_AGING_BUCKETS = [
  { key: "d150", label: "150 DAYS", months: 5 },
  { key: "d120", label: "120 DAYS", months: 4 },
  { key: "d90", label: "90 DAYS", months: 3 },
  { key: "d60", label: "60 DAYS", months: 2 },
  { key: "d30", label: "30 DAYS", months: 1 },
  { key: "current", label: "Current", months: 0 },
] as const

export type AgingBucketKey = (typeof AGING_BUCKETS)[number]["key"]
export type AgingBuckets = Record<AgingBucketKey, number>

/** A blank credit term is treated as 30 days (the most common term in the file). */
export const DEFAULT_TERM_DAYS = 30

export const RISK_LEVELS = ["CREDIT_HOLD", "CRITICAL", "OVERDUE", "CURRENT", "CLEAR"] as const
export type RiskLevel = (typeof RISK_LEVELS)[number]

export const RISK_META: Record<RiskLevel, { label: string; tone: string; hint: string }> = {
  CREDIT_HOLD: { label: "Credit Hold", tone: "bg-rose-600 text-white", hint: "Over the credit limit, or put on hold by BD" },
  CRITICAL: { label: "Critical 150+", tone: "bg-rose-50 text-rose-700 ring-1 ring-rose-200", hint: "Has debt aged 150 days or more" },
  OVERDUE: { label: "Overdue", tone: "bg-amber-50 text-amber-700 ring-1 ring-amber-200", hint: "Has debt older than its credit term" },
  CURRENT: { label: "Within Term", tone: "bg-sky-50 text-sky-700 ring-1 ring-sky-200", hint: "Owes money, all within its credit term" },
  CLEAR: { label: "Clear", tone: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200", hint: "Nothing owed (zero or credit balance)" },
}

export const FOLLOW_UP_STATUSES = [
  "UNPAID",
  "CONTACTED",
  "PROMISE_TO_PAY",
  "PARTIAL_PAID",
  "PAID",
  "DISPUTE",
  "CREDIT_HOLD",
  "LEGAL",
] as const
export type FollowUpStatus = (typeof FOLLOW_UP_STATUSES)[number]

export const FOLLOW_UP_META: Record<FollowUpStatus, { label: string; tone: string }> = {
  UNPAID: { label: "Unpaid", tone: "bg-slate-100 text-slate-700" },
  CONTACTED: { label: "Contacted", tone: "bg-indigo-50 text-indigo-700" },
  PROMISE_TO_PAY: { label: "Promise to Pay", tone: "bg-violet-50 text-violet-700" },
  PARTIAL_PAID: { label: "Partial Paid", tone: "bg-teal-50 text-teal-700" },
  PAID: { label: "Paid", tone: "bg-emerald-100 text-emerald-800" },
  DISPUTE: { label: "Dispute", tone: "bg-orange-50 text-orange-700" },
  CREDIT_HOLD: { label: "Credit Hold", tone: "bg-rose-100 text-rose-700" },
  LEGAL: { label: "Legal Action", tone: "bg-rose-600 text-white" },
}

export const FOLLOW_UP_CHANNELS = ["CALL", "WHATSAPP", "VISIT", "EMAIL", "OTHER"] as const
export type FollowUpChannel = (typeof FOLLOW_UP_CHANNELS)[number]
export const CHANNEL_LABEL: Record<FollowUpChannel, string> = {
  CALL: "Phone call",
  WHATSAPP: "WhatsApp",
  VISIT: "Visit",
  EMAIL: "Email",
  OTHER: "Other",
}

/** "30", "30 DAYS", "30 days" → 30; CASH / COD → 0; blank or anything else → null. */
export function parseTermDays(raw: string | null | undefined): number | null {
  const v = (raw ?? "").trim().toUpperCase()
  if (!v) return null
  if (v === "CASH" || v === "COD" || v === "C.O.D") return 0
  const m = /^(\d{1,3})\s*(DAYS?|D)?$/.exec(v)
  return m ? Number(m[1]) : null
}

export function effectiveTermDays(termDays: number | null | undefined, override?: number | null): number {
  if (typeof override === "number" && override >= 0) return override
  if (typeof termDays === "number" && termDays >= 0) return termDays
  return DEFAULT_TERM_DAYS
}

/**
 * The Sage buckets are by month: Current ≈ this month, 30 Days ≈ one month old, and so on.
 * A bucket is overdue only when its age is past the credit term (AGENTS.md: a 30-day term
 * still allows the 30 Days bucket). So term 30 → 60 Days and older; term 60 → 90 Days and older;
 * cash/COD or 7/14 days → 30 Days and older.
 */
export function overdueAmountOf(b: AgingBuckets, termDays: number): number {
  let sum = 0
  for (const bucket of AGING_BUCKETS) {
    if (bucket.months * 30 > termDays && b[bucket.key] > 0) sum += b[bucket.key]
  }
  return Math.round(sum * 100) / 100
}

export function computeRisk(input: {
  buckets: AgingBuckets
  balance: number
  termDays: number | null
  account?: { creditLimit?: number | null; termDaysOverride?: number | null; onHold?: boolean | null } | null
}): { riskLevel: RiskLevel; overdueAmount: number } {
  const term = effectiveTermDays(input.termDays, input.account?.termDaysOverride)
  const overdueAmount = input.balance > 0 ? overdueAmountOf(input.buckets, term) : 0
  const limit = input.account?.creditLimit
  // AGENTS.md: going over a set credit limit is a hold even when nothing is overdue.
  if (input.account?.onHold || (typeof limit === "number" && limit > 0 && input.balance > limit)) {
    return { riskLevel: "CREDIT_HOLD", overdueAmount }
  }
  if (input.balance <= 0) return { riskLevel: "CLEAR", overdueAmount: 0 }
  if (input.buckets.d150 > 0) return { riskLevel: "CRITICAL", overdueAmount }
  if (overdueAmount > 0) return { riskLevel: "OVERDUE", overdueAmount }
  return { riskLevel: "CURRENT", overdueAmount: 0 }
}

/** Tab name "10.12.2026", "9.5.25" or "31.12.25 (2)" → "2026-12-10". */
export function statementDateFromTab(name: string): string | null {
  const m = /^\s*(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2}|\d{4})\s*(\(\d+\))?\s*$/.exec(name)
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2])
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** "2026-12-10" → "10 Dec 2026". */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "—"
  const [y, m, d] = iso.split("-").map(Number)
  if (!y || !m || !d) return iso
  return `${d} ${MONTH_SHORT[m - 1]} ${y}`
}

/** "2025-07-24" → "24/07/2025" (matches Excel Last Pay column). */
export function formatExcelDate(iso: string | null | undefined): string {
  if (!iso) return ""
  const [y, m, d] = iso.split("-")
  if (!y || !m || !d) return iso
  return `${d.padStart(2, "0")}/${m.padStart(2, "0")}/${y}`
}

export function formatRM(n: number | null | undefined, opts: { compact?: boolean } = {}): string {
  const v = typeof n === "number" && Number.isFinite(n) ? n : 0
  if (opts.compact && Math.abs(v) >= 1000) {
    const abs = Math.abs(v)
    const s = abs >= 1_000_000 ? `${(abs / 1_000_000).toFixed(2)}M` : `${(abs / 1000).toFixed(1)}K`
    return `${v < 0 ? "-" : ""}RM ${s}`
  }
  return `${v < 0 ? "-" : ""}RM ${Math.abs(v).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function formatAmount(n: number | null | undefined): string {
  const v = typeof n === "number" && Number.isFinite(n) ? n : 0
  if (Math.abs(v) < 0.005) return "-"
  return v.toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export type DebtorRowInput = {
  customerCode: string
  name: string
  outletName: string | null
  current: number
  d30: number
  d60: number
  d90: number
  d120: number
  d150: number
  balance: number
  pdc: number
  mtdPay: number
  mtdSales: number
  ytdSales: number
  phone: string | null
  lastPayDate: string | null
  creditLimitRaw: number | null
  termRaw: string | null
  termDays: number | null
  area: string | null
  agent: string | null
  region: string | null
  region2: string | null
}

export type DebtorTotals = AgingBuckets & {
  balance: number
  pdc?: number
  mtdPay: number
  mtdSales: number
  ytdSales: number
  positiveBalance?: number
  creditBalance?: number
  positiveD150?: number
  d150Debtors?: number
  customers: number
  debtors: number // balance > 0
  creditAccounts: number // balance < 0
}

export function bucketsOf(r: AgingBuckets): AgingBuckets {
  return { current: r.current, d30: r.d30, d60: r.d60, d90: r.d90, d120: r.d120, d150: r.d150 }
}

export function sumTotals(rows: DebtorRowInput[]): DebtorTotals {
  const t: Required<DebtorTotals> = {
    current: 0, d30: 0, d60: 0, d90: 0, d120: 0, d150: 0,
    balance: 0, pdc: 0, mtdPay: 0, mtdSales: 0, ytdSales: 0,
    positiveBalance: 0, creditBalance: 0, positiveD150: 0, d150Debtors: 0,
    customers: rows.length, debtors: 0, creditAccounts: 0,
  }
  for (const r of rows) {
    for (const b of AGING_BUCKETS) t[b.key] += r[b.key]
    t.balance += r.balance
    t.pdc += r.pdc
    t.mtdPay += r.mtdPay
    t.mtdSales += r.mtdSales
    t.ytdSales += r.ytdSales
    if (r.balance > 0.005) {
      t.debtors++
      t.positiveBalance += r.balance
    } else if (r.balance < -0.005) {
      t.creditAccounts++
      t.creditBalance += r.balance
    }
    if (r.d150 > 0.005) {
      t.positiveD150 += r.d150
      t.d150Debtors++
    }
  }
  for (const k of ["current", "d30", "d60", "d90", "d120", "d150", "balance", "pdc", "mtdPay", "mtdSales", "ytdSales", "positiveBalance", "creditBalance", "positiveD150"] as const) {
    t[k] = Math.round(t[k] * 100) / 100
  }
  return t
}
