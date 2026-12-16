"use client"

import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { ArrowDownRight, ArrowUpRight, Loader2 } from "lucide-react"
import { AGING_BUCKETS, formatDay, formatRM } from "@/lib/business-development/debtor-aging-shared"
import type { AreaSummary, SnapshotComparison, SnapshotSummary } from "@/lib/business-development/debtor-aging-server"
import { useCreditControlNav } from "./DebtorListing"

const BUCKET_COLORS: Record<string, string> = {
  current: "#0d9488",
  d30: "#0ea5e9",
  d60: "#6366f1",
  d90: "#f59e0b",
  d120: "#f97316",
  d150: "#e11d48",
}

const compactTick = (v: number) => (Math.abs(v) >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}K` : String(v))

export function AgingAnalysis(props: {
  snapshot: SnapshotSummary
  snapshots: SnapshotSummary[]
  areas: AreaSummary[]
  comparison: SnapshotComparison
  compareA: SnapshotSummary
  compareB: SnapshotSummary
  compareArea: string | null
}) {
  const { go, pending } = useCreditControlNav()
  const t = props.snapshot.totals
  // Only money owed counts in the aging split; credit balances would make slices negative.
  const positiveBuckets = AGING_BUCKETS.map((b) => {
    const v = props.areas.reduce((s, a) => s + Math.max(0, a[b.key]), 0)
    return { key: b.key, name: b.label, value: Math.round(v * 100) / 100 }
  })
  const owed = positiveBuckets.reduce((s, b) => s + b.value, 0)
  const largest = [...positiveBuckets].sort((a, b) => b.value - a.value)[0]
  const topArea = props.areas[0]
  const outstanding = props.areas.reduce((s, a) => s + a.balance, 0)

  const trend = [...props.snapshots]
    .reverse()
    .filter((s) => s.totals)
    .map((s) => ({
      label: formatDay(s.statementDate).replace(/ (\d{4})$/, " '$1").replace(/'20/, "'"),
      balance: s.totals!.balance,
      overdue90: s.totals!.d90 + s.totals!.d120 + s.totals!.d150,
    }))

  const { a, b } = props.comparison
  const compareRows: { label: string; key: keyof typeof a | "over90"; tone: string; outlets?: (x: typeof a) => number }[] = [
    { label: "Sum of Balance", key: "balance", tone: "border-slate-200 bg-slate-50 text-slate-800", outlets: (x) => x.debtors },
    { label: "Current", key: "current", tone: "border-teal-200 bg-teal-50 text-teal-800", outlets: (x) => x.outlets.current },
    { label: "30 Days", key: "d30", tone: "border-sky-200 bg-sky-50 text-sky-800", outlets: (x) => x.outlets.d30 },
    { label: "60 Days", key: "d60", tone: "border-indigo-200 bg-indigo-50 text-indigo-800", outlets: (x) => x.outlets.d60 },
    { label: "> 90 Days", key: "over90", tone: "border-rose-200 bg-rose-50 text-rose-800", outlets: (x) => Math.max(x.outlets.d90, x.outlets.d120, x.outlets.d150) },
  ]
  const valueOf = (x: typeof a, key: (typeof compareRows)[number]["key"]) =>
    key === "over90" ? x.d90 + x.d120 + x.d150 : (x[key as "balance"] as number)

  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-950 px-6 py-5 text-white">
        <div>
          <p className="text-[11px] font-black uppercase tracking-[0.2em] text-teal-300">Week of {formatDay(props.snapshot.statementDate)}</p>
          <h2 className="mt-1 text-xl font-black">Debtors Aging &amp; Area Concentration</h2>
          <p className="text-xs text-slate-400">Click an area bar to open its customers in the listing</p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Hero label="Total outstanding" value={formatRM(t?.balance)} />
          <Hero label="Highest debt area" value={topArea ? `${topArea.area ?? "No area"} (${outstanding > 0 ? ((topArea.balance / outstanding) * 100).toFixed(1) : 0}%)` : "—"} />
          <Hero label="Largest aging bucket" value={largest ? `${largest.name} (${owed > 0 ? ((largest.value / owed) * 100).toFixed(1) : 0}%)` : "—"} />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-2">
          <h3 className="text-sm font-black text-slate-950">1. Aging distribution</h3>
          <p className="text-[11px] text-slate-500">Money owed by age (credit balances left out) · click a bucket to list those customers</p>
          <div className="mt-3 flex flex-col items-center gap-4 sm:flex-row">
            <div className="h-48 w-48 shrink-0">
              <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 192, height: 192 }}>
                <PieChart>
                  <Pie data={positiveBuckets} dataKey="value" nameKey="name" innerRadius={50} outerRadius={88} paddingAngle={1} stroke="none">
                    {positiveBuckets.map((b) => (
                      <Cell key={b.key} fill={BUCKET_COLORS[b.key]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => formatRM(Number(v))} contentStyle={{ fontSize: 11, borderRadius: 10 }} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="w-full space-y-1.5">
              {positiveBuckets.map((b) => (
                <li key={b.key}>
                  <button
                    type="button"
                    onClick={() => go({ tab: null, bucket: b.key, sort: b.key === "d150" ? "d150_desc" : null })}
                    className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50"
                  >
                    <span className="flex items-center gap-2 font-semibold text-slate-700">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: BUCKET_COLORS[b.key] }} />
                      {b.name}
                    </span>
                    <span className="text-right">
                      <span className="font-black text-slate-900">{formatRM(b.value, { compact: true })}</span>
                      <span className="ml-2 text-[10px] text-slate-400">{owed > 0 ? ((b.value / owed) * 100).toFixed(1) : 0}%</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-3">
          <h3 className="text-sm font-black text-slate-950">2. Outstanding by area</h3>
          <p className="text-[11px] text-slate-500">Highest to lowest, stacked by aging bucket</p>
          <div className="mt-3 h-64">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 700, height: 256 }}>
              <BarChart
                data={props.areas.slice(0, 16).map((x) => ({ ...x, name: x.area ?? "No area" }))}
                margin={{ top: 5, right: 8, left: 0, bottom: 30 }}
                onClick={(e) => {
                  const label = (e as { activeLabel?: string } | null)?.activeLabel
                  if (label) go({ tab: null, area: label === "No area" ? "(BLANK)" : label })
                }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: "#475569" }} angle={-35} textAnchor="end" interval={0} height={40} />
                <YAxis tick={{ fontSize: 10, fill: "#64748b" }} tickFormatter={compactTick} width={48} />
                <Tooltip formatter={(v) => formatRM(Number(v))} contentStyle={{ fontSize: 11, borderRadius: 10 }} cursor={{ fill: "#f1f5f9" }} />
                {AGING_BUCKETS.map((bk) => (
                  <Bar key={bk.key} dataKey={bk.key} name={bk.label} stackId="a" fill={BUCKET_COLORS[bk.key]} className="cursor-pointer" />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="text-sm font-black text-slate-950">3. Aging progress — week vs week</h3>
            <p className="text-[11px] text-slate-500">Pick any two weeks and, if needed, one area (e.g. PETROMART)</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {pending && <Loader2 className="h-4 w-4 animate-spin text-teal-600" />}
            <WeekSelect value={props.compareA.id} snapshots={props.snapshots} onChange={(v) => go({ a: v }, { keepPage: true })} />
            <span className="font-bold text-slate-400">vs</span>
            <WeekSelect value={props.compareB.id} snapshots={props.snapshots} onChange={(v) => go({ b: v }, { keepPage: true })} />
            <select
              value={props.compareArea ?? ""}
              onChange={(e) => go({ carea: e.target.value || null }, { keepPage: true })}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700"
            >
              <option value="">All areas</option>
              {props.areas.map((x) => (
                <option key={x.area ?? "(BLANK)"} value={x.area ?? "(BLANK)"}>
                  {x.area ?? "No area"}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-y-2 text-xs">
            <thead>
              <tr className="text-[10px] font-black uppercase tracking-wide text-slate-500">
                <th className="text-left" />
                <th className="rounded-lg bg-slate-100 px-3 py-2">{formatDay(props.compareA.statementDate)}</th>
                <th className="rounded-lg bg-slate-100 px-3 py-2">{formatDay(props.compareB.statementDate)}</th>
                <th className="rounded-lg bg-slate-100 px-3 py-2">Difference</th>
                <th className="rounded-lg bg-slate-100 px-3 py-2">Change</th>
              </tr>
            </thead>
            <tbody>
              {compareRows.map((row) => {
                const va = valueOf(a, row.key)
                const vb = valueOf(b, row.key)
                const diff = vb - va
                const pct = Math.abs(va) > 0.005 ? (diff / Math.abs(va)) * 100 : null
                const better = diff <= 0
                return (
                  <tr key={row.label}>
                    <td className="pr-3 text-[11px] font-black uppercase text-slate-600">{row.label}</td>
                    {[a, b].map((x, i) => (
                      <td key={i} className={`rounded-xl border px-3 py-2.5 text-center ${row.tone}`}>
                        <p className="text-sm font-black">{formatRM(valueOf(x, row.key))}</p>
                        {row.outlets && <p className="text-[10px] font-semibold opacity-70">{row.outlets(x).toLocaleString("en-MY")} outlets</p>}
                      </td>
                    ))}
                    <td className={`rounded-xl border px-3 py-2.5 text-center ${row.tone}`}>
                      <p className={`text-sm font-black ${better ? "text-emerald-700" : "text-rose-700"}`}>
                        {diff > 0 ? "+" : ""}
                        {formatRM(diff)}
                      </p>
                      {row.outlets && (
                        <p className="text-[10px] font-semibold opacity-70">
                          {row.outlets(b) - row.outlets(a) > 0 ? "+" : ""}
                          {(row.outlets(b) - row.outlets(a)).toLocaleString("en-MY")} outlets
                        </p>
                      )}
                    </td>
                    <td className="rounded-xl border border-slate-200 px-3 py-2.5 text-center">
                      {pct === null ? (
                        <span className="text-slate-400">—</span>
                      ) : (
                        <span className={`inline-flex items-center gap-1 text-sm font-black ${better ? "text-emerald-700" : "text-rose-700"}`}>
                          {better ? <ArrowDownRight className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                          {Math.abs(pct).toFixed(1)}%
                        </span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-black text-slate-950">4. Weekly trend</h3>
        <p className="text-[11px] text-slate-500">Total outstanding and 90+ days debt across every uploaded week</p>
        {trend.length < 2 ? (
          <p className="mt-4 text-sm text-slate-400">The trend appears once two or more weeks are uploaded.</p>
        ) : (
          <div className="mt-3 h-64">
            <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 900, height: 256 }}>
              <LineChart data={trend} margin={{ top: 5, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} minTickGap={20} />
                <YAxis tick={{ fontSize: 10, fill: "#64748b" }} tickFormatter={compactTick} width={52} />
                <Tooltip formatter={(v) => formatRM(Number(v))} contentStyle={{ fontSize: 11, borderRadius: 10 }} />
                <Line type="monotone" dataKey="balance" name="Total outstanding" stroke="#0f172a" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="overdue90" name="90+ days" stroke="#e11d48" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="px-5 pt-5">
          <h3 className="text-sm font-black text-slate-950">5. Area summary</h3>
          <p className="text-[11px] text-slate-500">Customers who owe money, per area</p>
        </div>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[900px] text-xs">
            <thead className="bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2 text-left font-black">Area</th>
                <th className="px-3 py-2 text-right font-black">Customers</th>
                {AGING_BUCKETS.map((bk) => (
                  <th key={bk.key} className="px-3 py-2 text-right font-black">{bk.label}</th>
                ))}
                <th className="px-3 py-2 text-right font-black">Balance</th>
                <th className="px-3 py-2 text-right font-black">Share</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {props.areas.map((x) => (
                <tr key={x.area ?? "(BLANK)"} className="cursor-pointer hover:bg-slate-50" onClick={() => go({ tab: null, area: x.area ?? "(BLANK)" })}>
                  <td className="px-4 py-2 font-bold text-slate-800">{x.area ?? "No area"}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{x.customers}</td>
                  {AGING_BUCKETS.map((bk) => (
                    <td key={bk.key} className="px-3 py-2 text-right tabular-nums text-slate-600">{formatRM(x[bk.key], { compact: true })}</td>
                  ))}
                  <td className="px-3 py-2 text-right font-black tabular-nums text-slate-950">{formatRM(x.balance)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-slate-500">{outstanding > 0 ? ((x.balance / outstanding) * 100).toFixed(1) : 0}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function Hero({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      <p className="text-base font-black text-teal-300">{value}</p>
    </div>
  )
}

function WeekSelect({ value, snapshots, onChange }: { value: string; snapshots: SnapshotSummary[]; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700">
      {snapshots.map((s) => (
        <option key={s.id} value={s.id}>
          {formatDay(s.statementDate)}
        </option>
      ))}
    </select>
  )
}
