"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import {
  AlertOctagon,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Download,
  HandCoins,
  Loader2,
  Search,
  Wallet,
  X,
} from "lucide-react"
import {
  EXCEL_AGING_BUCKETS,
  FOLLOW_UP_META,
  FOLLOW_UP_STATUSES,
  RISK_LEVELS,
  RISK_META,
  formatAmount,
  formatDay,
  formatExcelDate,
  formatRM,
  type FollowUpStatus,
  type RiskLevel,
} from "@/lib/business-development/debtor-aging-shared"
import type {
  AreaSummary,
  DebtorFilterOptions,
  DebtorFilters,
  DebtorPage,
  DebtorRow,
  SnapshotKpis,
  SnapshotSummary,
} from "@/lib/business-development/debtor-aging-server"
import { DebtorDrawer } from "./DebtorDrawer"

const SORT_OPTIONS: [string, string][] = [
  ["balance_desc", "Highest balance"],
  ["overdue_desc", "Highest overdue"],
  ["d150_desc", "Highest 150+ days"],
  ["paid_desc", "Most paid this week"],
  ["balance_asc", "Lowest balance"],
  ["code_asc", "Customer code"],
]

const BUCKET_TONE: Record<string, string> = {
  current: "text-slate-700",
  d30: "text-sky-700",
  d60: "text-amber-700",
  d90: "text-orange-700",
  d120: "text-rose-700",
  d150: "text-rose-700 font-black",
}

export function useCreditControlNav() {
  const router = useRouter()
  const params = useSearchParams()
  const [pending, start] = useTransition()
  const go = (patch: Record<string, string | null | undefined>, opts: { keepPage?: boolean } = {}) => {
    const next = new URLSearchParams(params?.toString() || "")
    if (!opts.keepPage) next.delete("page")
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined || v === "" || v === "ALL") next.delete(k)
      else next.set(k, v)
    }
    const qs = next.toString()
    start(() => router.push(`/business-development/credit-control${qs ? `?${qs}` : ""}`, { scroll: false }))
  }
  return { go, pending, params }
}

export function DebtorListing(props: {
  snapshot: SnapshotSummary
  isLatest: boolean
  page: DebtorPage
  kpis: SnapshotKpis
  areas: AreaSummary[]
  options: DebtorFilterOptions
  filters: DebtorFilters
}) {
  const { go, pending, params } = useCreditControlNav()
  const [search, setSearch] = useState(props.filters.q ?? "")
  const [selected, setSelected] = useState<DebtorRow | null>(null)
  const f = props.filters
  const activeAreas = (f.area || "").split(",").filter(Boolean)

  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(() => go({ q: search.trim() || null }), 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  const toggleArea = (area: string) => {
    const next = activeAreas.includes(area) ? activeAreas.filter((a) => a !== area) : [...activeAreas, area]
    go({ area: next.join(",") || null })
  }

  const totalBalance = props.kpis.netBalance
  const positiveBalance = props.kpis.positiveBalance
  const followUpsThisWeek = Object.values(props.kpis.followUps).reduce((s, n) => s + n, 0)
  const cards = [
    {
      label: "Total Outstanding (Net)",
      value: formatRM(totalBalance),
      hint: `Positive: ${formatRM(positiveBalance)} (${props.kpis.positiveCustomers.toLocaleString("en-MY")}) · Credit: ${formatRM(props.kpis.creditBalance)} (${props.kpis.creditCustomers.toLocaleString("en-MY")})`,
      icon: Wallet,
      tone: "bg-slate-100 text-slate-700",
      onClick: () => go({ risk: null, show: null }),
    },
    {
      label: "Overdue Past Term",
      value: formatRM(props.kpis.overdueAmount),
      hint: `${props.kpis.overdueCustomers.toLocaleString("en-MY")} customers · ${positiveBalance > 0 ? ((props.kpis.overdueAmount / positiveBalance) * 100).toFixed(1) : "0"}% of positive debtors`,
      icon: Clock3,
      tone: "bg-amber-50 text-amber-700",
      onClick: () => go({ risk: "OVERDUE", sort: "overdue_desc" }),
    },
    {
      label: "150 DAYS (Critical)",
      value: formatRM(props.kpis.critical.netAmount),
      hint: `Positive 150+: ${formatRM(props.kpis.critical.amount)} · ${props.kpis.critical.customers.toLocaleString("en-MY")} customers`,
      icon: AlertOctagon,
      tone: "bg-rose-50 text-rose-700",
      onClick: () => go({ bucket: "d150", sort: "d150_desc" }),
    },
    {
      label: "Collected This Week",
      value: formatRM(props.kpis.weekPay.amount),
      hint: `${props.kpis.weekPay.customers.toLocaleString("en-MY")} customers paid · ${followUpsThisWeek} follow-ups logged`,
      icon: HandCoins,
      tone: "bg-emerald-50 text-emerald-700",
      onClick: () => go({ sort: "paid_desc", show: "all" }),
    },
  ]

  const exportQuery = new URLSearchParams(params?.toString() || "")
  exportQuery.set("week", props.snapshot.id)
  exportQuery.delete("tab")
  exportQuery.delete("page")

  const anyFilter = !!(f.q || f.area || f.term || f.bucket || f.risk || f.agent || f.region || f.status || f.pic || (f.show && f.show !== "active"))

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon
          return (
            <button
              key={c.label}
              type="button"
              onClick={c.onClick}
              className="rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-xs transition hover:border-teal-300 hover:shadow-sm"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">{c.label}</p>
                <span className={`rounded-lg p-1.5 ${c.tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-black tracking-tight text-slate-950">{c.value}</p>
              <p className="mt-0.5 text-[11px] text-slate-500">{c.hint}</p>
            </button>
          )
        })}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-black text-slate-950">Outstanding by Area (Net — matches Excel)</h2>
            <p className="text-[11px] text-slate-500">Click one or more areas to filter the list · badge shows positive debtors count</p>
          </div>
          {activeAreas.length > 0 && (
            <button type="button" onClick={() => go({ area: null })} className="text-[11px] font-bold text-teal-700 hover:underline">
              Clear areas
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {props.areas.slice(0, 12).map((a) => {
            const key = a.area ?? "(BLANK)"
            const active = activeAreas.includes(key)
            const share = totalBalance > 0 ? Math.max(0, (a.balance / totalBalance) * 100) : 0
            return (
              <button
                key={key}
                type="button"
                title={`Net: ${formatRM(a.balance)} · Positive debtors: ${formatRM(a.positiveBalance)} (${a.debtors} of ${a.customers} accounts) · Net 150 DAYS: ${formatRM(a.d150)}`}
                onClick={() => toggleArea(key)}
                className={`rounded-xl border p-3 text-left transition ${active ? "border-teal-500 bg-teal-50 ring-1 ring-teal-500" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"}`}
              >
                <div className="flex items-center justify-between gap-1">
                  <p className="truncate text-[11px] font-black text-slate-700">{a.area ?? "No area"}</p>
                  <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-bold text-slate-500">{a.debtors}</span>
                </div>
                <p className={`mt-1 text-sm font-black ${a.balance < 0 ? "text-emerald-700" : "text-slate-950"}`}>{formatRM(a.balance, { compact: true })}</p>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-teal-500" style={{ width: `${Math.min(100, Math.max(2, share))}%` }} />
                </div>
                <p className="mt-1 text-[10px] text-rose-600">{a.d150 !== 0 ? `150D: ${formatRM(a.d150, { compact: true })}` : " "}</p>
              </button>
            )
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="space-y-3 border-b border-slate-100 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative min-w-[240px] flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search code, customer, outlet or phone…"
                className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"
              />
            </label>
            <Select
              value={f.show || "active"}
              onChange={(v) => go({ show: v === "active" ? null : v })}
              options={[
                ["active", "Active / Net (matches Excel)"],
                ["outstanding", "Owes money (> 0)"],
                ["credit", "Credit balance (< 0)"],
                ["all", "All customers (incl. RM 0)"],
              ]}
            />
            <Select value={f.risk || ""} onChange={(v) => go({ risk: v })} options={[["", "All risk levels"], ...RISK_LEVELS.map((r) => [r, RISK_META[r].label] as [string, string])]} />
            <Select value={f.bucket || ""} onChange={(v) => go({ bucket: v })} options={[["", "Any aging"], ...EXCEL_AGING_BUCKETS.map((b) => [b.key, `Has ${b.label}`] as [string, string])]} />
            <Select value={f.term || ""} onChange={(v) => go({ term: v })} options={[["", "All terms"], ...props.options.terms.map((t) => [t, t === "NONE" ? "No term set" : t === "0" ? "Cash / COD" : `${t} days`] as [string, string])]} />
            <Select value={f.status || ""} onChange={(v) => go({ status: v })} options={[["", "Any follow-up"], ["NONE", "Not followed up"], ...FOLLOW_UP_STATUSES.map((s) => [s, FOLLOW_UP_META[s].label] as [string, string])]} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={f.agent || ""} onChange={(v) => go({ agent: v })} options={[["", "All agents"], ...props.options.agents.slice(0, 200).map((a) => [a, a] as [string, string])]} />
            <Select value={f.region || ""} onChange={(v) => go({ region: v })} options={[["", "All regions"], ...props.options.regions.map((r) => [r, r === "(BLANK)" ? "No region" : r] as [string, string])]} />
            {props.options.pics.length > 0 && (
              <Select value={f.pic || ""} onChange={(v) => go({ pic: v })} options={[["", "All PICs"], ["NONE", "No PIC"], ...props.options.pics.map((p) => [p, p] as [string, string])]} />
            )}
            <Select value={f.sort || "balance_desc"} onChange={(v) => go({ sort: v === "balance_desc" ? null : v })} options={SORT_OPTIONS} />
            {anyFilter && (
              <button
                type="button"
                onClick={() => {
                  setSearch("")
                  go({ q: null, area: null, term: null, bucket: null, risk: null, agent: null, region: null, status: null, pic: null, show: null })
                }}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-100"
              >
                <X className="h-3.5 w-3.5" /> Reset filters
              </button>
            )}
            <a
              href={`/api/business-development/credit-control/export?${exportQuery.toString()}`}
              className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Download className="h-3.5 w-3.5" /> Export filtered (.xlsx)
            </a>
          </div>
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 text-xs text-slate-500">
          <p>
            {pending && <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin text-teal-600" />}
            <span className="font-bold text-slate-800">{props.page.filtered.toLocaleString("en-MY")}</span> customers · balance{" "}
            <span className="font-bold text-slate-800">{formatRM(props.page.sums.balance)}</span> · overdue{" "}
            <span className="font-bold text-amber-700">{formatRM(props.page.sums.overdueAmount)}</span>
          </p>
          <Pager page={props.page.page} pageCount={props.page.pageCount} onPage={(p) => go({ page: String(p) }, { keepPage: true })} />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[2450px] text-xs">
            <thead className="bg-slate-50 text-[10px] tracking-wide text-slate-600">
              <tr>
                <th className="sticky left-0 z-20 w-[96px] min-w-[96px] bg-slate-50 px-3 py-2.5 text-left font-black">Cust.No.</th>
                <th className="sticky left-[96px] z-20 min-w-[230px] max-w-[260px] border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-left font-black">Name</th>
                <th className="min-w-[180px] px-3 py-2.5 text-left font-black">Name(2)</th>
                {EXCEL_AGING_BUCKETS.map((b) => (
                  <th key={b.key} className="whitespace-nowrap px-3 py-2.5 text-right font-black">{b.label}</th>
                ))}
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-black text-slate-900">Balance</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-black">P.D.C.</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-black">Mtd-Pay</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-black">Mtd-Sales</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-black">Ytd-Sales</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-black">Telephone</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-black">Last Pay</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-black">Cr-Limit</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-black">Term</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-black">Area</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-black">Agent</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-black">REGION</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-black">REGION2</th>
                <th className="whitespace-nowrap border-l border-slate-200 bg-slate-100/70 px-3 py-2.5 text-right font-black">vs Last Wk</th>
                <th className="whitespace-nowrap bg-slate-100/70 px-3 py-2.5 text-left font-black">Risk</th>
                <th className="whitespace-nowrap bg-slate-100/70 px-3 py-2.5 text-left font-black">Follow-up</th>
                <th className="bg-slate-100/70 px-3 py-2.5" />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {props.page.rows.map((r) => {
                const change = r.prevBalance === null ? null : r.balance - r.prevBalance
                const status = r.account.lastStatus as FollowUpStatus | null
                const effectiveCrLimit = r.account.creditLimit ?? r.creditLimitRaw
                return (
                  <tr key={r.id} className="group hover:bg-slate-50/70">
                    <td className="sticky left-0 z-10 w-[96px] min-w-[96px] whitespace-nowrap bg-white px-3 py-2.5 group-hover:bg-slate-50">
                      <button type="button" onClick={() => setSelected(r)} className="font-mono text-[11px] font-bold text-teal-700 hover:underline">
                        {r.customerCode}
                      </button>
                    </td>
                    <td className="sticky left-[96px] z-10 min-w-[230px] max-w-[260px] border-r border-slate-100 bg-white px-3 py-2.5 group-hover:bg-slate-50">
                      <button type="button" onClick={() => setSelected(r)} className="block w-full truncate text-left font-bold text-slate-900 hover:text-teal-700" title={r.name}>
                        {r.name}
                      </button>
                    </td>
                    <td className="max-w-[220px] truncate px-3 py-2.5 text-slate-600" title={r.outletName ?? ""}>
                      {r.outletName || <span className="text-slate-300">-</span>}
                    </td>
                    {EXCEL_AGING_BUCKETS.map((b) => {
                      const v = r[b.key]
                      return (
                        <td key={b.key} className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${Math.abs(v) < 0.005 ? "text-slate-300" : v < 0 ? "text-emerald-700" : BUCKET_TONE[b.key]}`}>
                          {formatAmount(v)}
                        </td>
                      )
                    })}
                    <td className={`whitespace-nowrap px-3 py-2.5 text-right font-black tabular-nums ${r.balance < -0.005 ? "text-emerald-700" : "text-slate-950"}`}>
                      {formatAmount(r.balance)}
                    </td>
                    <td className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${Math.abs(r.pdc) < 0.005 ? "text-slate-300" : "text-slate-700"}`}>
                      {formatAmount(r.pdc)}
                    </td>
                    <td className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${Math.abs(r.mtdPay) < 0.005 ? "text-slate-300" : "text-emerald-700"}`}>
                      {formatAmount(r.mtdPay)}
                    </td>
                    <td className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${Math.abs(r.mtdSales) < 0.005 ? "text-slate-300" : "text-slate-700"}`}>
                      {formatAmount(r.mtdSales)}
                    </td>
                    <td className={`whitespace-nowrap px-3 py-2.5 text-right tabular-nums ${Math.abs(r.ytdSales) < 0.005 ? "text-slate-300" : "text-slate-700"}`}>
                      {formatAmount(r.ytdSales)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                      {r.phone || <span className="text-slate-300">-</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 tabular-nums text-slate-600">
                      {r.lastPayDate ? formatExcelDate(r.lastPayDate) : <span className="text-slate-300">-</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-slate-700">
                      {effectiveCrLimit && effectiveCrLimit > 0 ? (
                        <span title={r.account.creditLimit ? "Overridden in Credit Control" : "From Excel"}>
                          {formatAmount(effectiveCrLimit)}
                          {r.account.creditLimit ? "*" : ""}
                        </span>
                      ) : (
                        <span className="text-slate-300">-</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                      {r.account.termDaysOverride !== null ? (
                        <span title="Set in Credit Control">{r.account.termDaysOverride} DAYS*</span>
                      ) : r.termRaw ? (
                        r.termRaw
                      ) : r.termDays !== null ? (
                        r.termDays === 0 ? "CASH" : `${r.termDays} DAYS`
                      ) : (
                        <span className="text-slate-300" title="No term in Excel; treated as 30 days">-</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-semibold text-slate-700">
                      {r.area || <span className="text-slate-300">-</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                      {r.agent || <span className="text-slate-300">-</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                      {r.region || <span className="text-slate-300">-</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-slate-600">
                      {r.region2 || <span className="text-slate-300">-</span>}
                    </td>
                    <td className="whitespace-nowrap border-l border-slate-100 px-3 py-2.5 text-right tabular-nums">
                      {change === null ? (
                        <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">NEW</span>
                      ) : Math.abs(change) < 0.005 ? (
                        <span className="text-slate-300">-</span>
                      ) : (
                        <span className={change < 0 ? "font-bold text-emerald-600" : "font-bold text-rose-600"}>
                          {change < 0 ? "▼" : "▲"} {formatAmount(Math.abs(change))}
                        </span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <RiskChip level={r.riskLevel as RiskLevel} />
                      {r.overdueAmount > 0 && <p className="mt-0.5 text-[10px] text-amber-700">Overdue {formatAmount(r.overdueAmount)}</p>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      {status ? (
                        <>
                          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${FOLLOW_UP_META[status]?.tone ?? "bg-slate-100"}`}>
                            {FOLLOW_UP_META[status]?.label ?? status}
                          </span>
                          <p className="mt-0.5 text-[10px] text-slate-400">
                            {r.account.promiseDate ? `Promise ${formatDay(r.account.promiseDate)}` : r.account.lastStatusAt ? new Date(r.account.lastStatusAt).toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" }) : ""}
                          </p>
                        </>
                      ) : (
                        <span className="text-[11px] text-slate-300">Not yet</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setSelected(r)}
                        className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white opacity-80 hover:opacity-100"
                      >
                        Update
                      </button>
                    </td>
                  </tr>
                )
              })}
              {props.page.rows.length === 0 && (
                <tr>
                  <td colSpan={26} className="px-4 py-12 text-center text-sm text-slate-400">
                    No customers match these filters.
                  </td>
                </tr>
              )}
            </tbody>
            {props.page.rows.length > 0 && (
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 text-[11px] font-black text-slate-700">
                <tr>
                  <td className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5" colSpan={2}>
                    Total ({props.page.filtered.toLocaleString("en-MY")} filtered)
                  </td>
                  <td />
                  {EXCEL_AGING_BUCKETS.map((b) => (
                    <td key={b.key} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{formatAmount(props.page.sums[b.key])}</td>
                  ))}
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums text-slate-950">{formatAmount(props.page.sums.balance)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{formatAmount(props.page.sums.pdc)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{formatAmount(props.page.sums.mtdPay)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{formatAmount(props.page.sums.mtdSales)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{formatAmount(props.page.sums.ytdSales)}</td>
                  <td colSpan={12} />
                </tr>
              </tfoot>
            )}
          </table>
        </div>

        <div className="flex justify-end px-4 py-3">
          <Pager page={props.page.page} pageCount={props.page.pageCount} onPage={(p) => go({ page: String(p) }, { keepPage: true })} />
        </div>
      </section>

      {selected && (
        <DebtorDrawer
          row={selected}
          weekDate={props.snapshot.statementDate}
          isLatest={props.isLatest}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  )
}

export function RiskChip({ level }: { level: RiskLevel }) {
  const meta = RISK_META[level] ?? RISK_META.CLEAR
  return (
    <span title={meta.hint} className={`inline-block rounded-md px-1.5 py-0.5 text-[10px] font-black ${meta.tone}`}>
      {meta.label}
    </span>
  )
}

function Select({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-teal-500"
    >
      {options.map(([v, l]) => (
        <option key={v} value={v}>
          {l}
        </option>
      ))}
    </select>
  )
}

function Pager({ page, pageCount, onPage }: { page: number; pageCount: number; onPage: (p: number) => void }) {
  if (pageCount <= 1) return null
  return (
    <div className="flex items-center gap-1">
      <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-30">
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <span className="px-2 text-xs font-bold text-slate-600">
        {page} / {pageCount}
      </span>
      <button type="button" disabled={page >= pageCount} onClick={() => onPage(page + 1)} className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-30">
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  )
}
