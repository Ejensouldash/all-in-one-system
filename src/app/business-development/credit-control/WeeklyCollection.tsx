"use client"

import { useState } from "react"
import { Check, ClipboardCopy, Download } from "lucide-react"
import { FOLLOW_UP_META, formatAmount, formatDay, formatRM, type FollowUpStatus } from "@/lib/business-development/debtor-aging-shared"
import type { SnapshotSummary, WeeklyCollection as Collection } from "@/lib/business-development/debtor-aging-server"

export function WeeklyCollection(props: { snapshot: SnapshotSummary; previous: SnapshotSummary | null; collection: Collection }) {
  const { paidRows, reducedRows, followUps } = props.collection
  const [copied, setCopied] = useState(false)
  const paidTotal = paidRows.reduce((s, r) => s + r.weekPay, 0)
  const reducedTotal = reducedRows.reduce((s, r) => s + (r.prevBalance - r.balance), 0)
  const keyedPaid = followUps.filter((f) => f.status === "PAID" || f.status === "PARTIAL_PAID")
  const promises = followUps.filter((f) => f.status === "PROMISE_TO_PAY")

  const copyList = async () => {
    const lines = [
      `Payments received — week of ${formatDay(props.snapshot.statementDate)}${props.previous ? ` (since ${formatDay(props.previous.statementDate)})` : ""}`,
      "Code\tCustomer\tOutlet\tPaid (RM)\tBalance now (RM)",
      ...paidRows.map((r) => `${r.customerCode}\t${r.name}\t${r.outletName ?? ""}\t${r.weekPay.toFixed(2)}\t${r.balance.toFixed(2)}`),
      `TOTAL\t\t\t${paidTotal.toFixed(2)}`,
    ]
    await navigator.clipboard.writeText(lines.join("\n"))
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const exportHref = `/api/business-development/credit-control/export?week=${props.snapshot.id}&show=all&sort=paid_desc&paid=1`

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card label="Paid since last upload" value={formatRM(paidTotal)} hint={`${paidRows.length} customers · from Mtd-Pay in Excel`} tone="text-emerald-700" />
        <Card label="Balance reduced, no payment" value={formatRM(reducedTotal)} hint={`${reducedRows.length} customers · credit notes / contra / corrections`} tone="text-sky-700" />
        <Card label="Keyed in by BD this week" value={`${keyedPaid.length} paid · ${promises.length} promised`} hint={`${formatRM(keyedPaid.reduce((s, f) => s + (f.amount ?? 0), 0))} reported paid`} tone="text-violet-700" />
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="text-sm font-black text-slate-950">Payments received this week</h3>
            <p className="text-[11px] text-slate-500">
              {props.previous
                ? `Compared with the upload of ${formatDay(props.previous.statementDate)}. Mtd-Pay restarts each month, so a new month counts its whole Mtd-Pay.`
                : "This is the first uploaded week; the whole Mtd-Pay is shown."}
            </p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => void copyList()} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700">
              {copied ? <Check className="h-3.5 w-3.5" /> : <ClipboardCopy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy list for Finance"}
            </button>
            <a href={exportHref} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <Download className="h-3.5 w-3.5" /> Export (.xlsx)
            </a>
          </div>
        </div>
        <Table
          empty="No payments recorded since the previous upload."
          head={["Customer", "Area", "Paid this week", "Balance last week", "Balance now"]}
          rows={paidRows.map((r) => [
            <Name key="n" code={r.customerCode} name={r.name} outlet={r.outletName} />,
            r.area ?? "—",
            <span key="p" className="font-black text-emerald-700">{formatAmount(r.weekPay)}</span>,
            r.prevBalance === null ? <span key="b" className="text-sky-700">new</span> : formatAmount(r.prevBalance),
            <span key="c" className="font-bold">{formatAmount(r.balance)}</span>,
          ])}
        />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-sm font-black text-slate-950">Follow-ups keyed in this week</h3>
          <p className="text-[11px] text-slate-500">Paid, partial and promise-to-pay entries filed under {formatDay(props.snapshot.statementDate)}</p>
        </div>
        <Table
          empty="No paid or promise-to-pay follow-ups this week yet."
          right={[2]}
          head={["Customer", "Status", "Amount", "Promise date", "Remark", "By"]}
          rows={followUps.map((f) => {
            const meta = FOLLOW_UP_META[f.status as FollowUpStatus]
            return [
              <Name key="n" code={f.customerCode} name={f.account.name} />,
              <span key="s" className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${meta?.tone ?? ""}`}>{meta?.label ?? f.status}</span>,
              f.amount !== null ? formatAmount(f.amount) : "—",
              formatDay(f.promiseDate),
              <span key="r" className="line-clamp-2 max-w-xs text-slate-600">{f.remark ?? ""}</span>,
              <span key="b" className="text-slate-500">{f.createdByName}</span>,
            ]
          })}
        />
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-100 px-5 py-4">
          <h3 className="text-sm font-black text-slate-950">Balance reduced without a payment</h3>
          <p className="text-[11px] text-slate-500">Worth checking with Finance: credit notes, contra or corrections in Sage</p>
        </div>
        <Table
          empty="None this week."
          head={["Customer", "Area", "Balance last week", "Balance now", "Reduced by"]}
          rows={reducedRows.map((r) => [
            <Name key="n" code={r.customerCode} name={r.name} outlet={r.outletName} />,
            r.area ?? "—",
            formatAmount(r.prevBalance),
            formatAmount(r.balance),
            <span key="d" className="font-bold text-sky-700">{formatAmount(r.prevBalance - r.balance)}</span>,
          ])}
        />
      </section>
    </div>
  )
}

function Card({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
      <p className="text-[11px] font-black uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-black tracking-tight ${tone}`}>{value}</p>
      <p className="mt-0.5 text-[11px] text-slate-500">{hint}</p>
    </div>
  )
}

function Name({ code, name, outlet }: { code: string; name: string; outlet?: string | null }) {
  return (
    <div className="max-w-[300px]">
      <p className="font-mono text-[11px] font-bold text-teal-700">{code}</p>
      <p className="truncate font-bold text-slate-900">{name}</p>
      {outlet && <p className="truncate text-[11px] text-slate-500">{outlet}</p>}
    </div>
  )
}

function Table({ head, rows, empty, right = [2, 3, 4] }: { head: string[]; rows: React.ReactNode[][]; empty: string; right?: number[] }) {
  if (rows.length === 0) return <p className="px-5 py-8 text-center text-sm text-slate-400">{empty}</p>
  return (
    <div className="max-h-[520px] overflow-auto">
      <table className="w-full text-xs">
        <thead className="sticky top-0 bg-slate-50 text-[10px] uppercase tracking-wide text-slate-500">
          <tr>
            {head.map((h, i) => (
              <th key={h} className={`px-4 py-2 font-black ${right.includes(i) ? "text-right" : "text-left"}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((cells, r) => (
            <tr key={r} className="hover:bg-slate-50/60">
              {cells.map((c, i) => (
                <td key={i} className={`px-4 py-2 tabular-nums ${right.includes(i) ? "text-right" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
