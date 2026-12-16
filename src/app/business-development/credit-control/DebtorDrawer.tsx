"use client"

import { useEffect, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { History, Loader2, Phone, Save, Settings2, X } from "lucide-react"
import {
  CHANNEL_LABEL,
  DEFAULT_TERM_DAYS,
  FOLLOW_UP_CHANNELS,
  FOLLOW_UP_META,
  FOLLOW_UP_STATUSES,
  formatAmount,
  formatDay,
  formatRM,
  type FollowUpChannel,
  type FollowUpStatus,
  type RiskLevel,
} from "@/lib/business-development/debtor-aging-shared"
import type { DebtorDetail, DebtorRow } from "@/lib/business-development/debtor-aging-server"
import { addDebtorFollowUp, loadDebtorDetail, updateDebtorAccount } from "@/app/actions/bd-debtor-aging"
import { RiskChip } from "./DebtorListing"

type Section = "followup" | "history" | "settings"

export function DebtorDrawer(props: { row: DebtorRow; weekDate: string; isLatest: boolean; onClose: () => void }) {
  const router = useRouter()
  const [, startRefresh] = useTransition()
  const [detail, setDetail] = useState<DebtorDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [section, setSection] = useState<Section>("followup")
  const r = props.row

  useEffect(() => {
    let alive = true
    loadDebtorDetail(r.customerCode).then((res) => {
      if (!alive) return
      if (res.success) setDetail(res.detail)
      else setLoadError(res.error)
    })
    return () => {
      alive = false
    }
  }, [r.customerCode])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && props.onClose()
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [props])

  const onSaved = (next: DebtorDetail | null) => {
    if (next) setDetail(next)
    startRefresh(() => router.refresh())
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/30" onClick={props.onClose}>
      <aside className="flex h-full w-full max-w-xl flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="border-b border-slate-100 px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-xs font-bold text-teal-700">{r.customerCode}</p>
              <h2 className="truncate text-lg font-black text-slate-950">{r.name}</h2>
              {r.outletName && <p className="truncate text-sm text-slate-500">{r.outletName}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                <RiskChip level={r.riskLevel as RiskLevel} />
                {r.area && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-bold">{r.area}</span>}
                {r.agent && <span>{r.agent}</span>}
                {r.phone && (
                  <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className="inline-flex items-center gap-1 font-semibold text-teal-700">
                    <Phone className="h-3 w-3" /> {r.phone}
                  </a>
                )}
              </div>
            </div>
            <button type="button" onClick={props.onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <Mini label="Balance" value={formatRM(r.balance)} strong />
            <Mini label="Overdue past term" value={formatRM(r.overdueAmount)} tone={r.overdueAmount > 0 ? "text-amber-700" : undefined} />
            <Mini label="150+ days" value={formatRM(r.d150)} tone={r.d150 > 0 ? "text-rose-700" : undefined} />
            <Mini label="Paid this week" value={formatRM(r.weekPay)} tone={r.weekPay > 0 ? "text-emerald-700" : undefined} />
            <Mini label="Last payment" value={formatDay(r.lastPayDate)} />
            <Mini
              label="Term · Limit"
              value={`${r.account.termDaysOverride ?? r.termDays ?? `${DEFAULT_TERM_DAYS}?`}d · ${r.account.creditLimit ? formatRM(r.account.creditLimit, { compact: true }) : "no limit"}`}
            />
          </div>
        </div>

        <div className="flex gap-1 border-b border-slate-100 px-5 py-2">
          {(
            [
              ["followup", "Follow-up", Save],
              ["history", "History", History],
              ["settings", "Account settings", Settings2],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black ${section === id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100"}`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {loadError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{loadError}</p>}
          {!detail && !loadError && (
            <p className="flex items-center gap-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading…
            </p>
          )}
          {detail && section === "followup" && (
            <FollowUpSection detail={detail} row={r} weekDate={props.weekDate} isLatest={props.isLatest} onSaved={onSaved} />
          )}
          {detail && section === "history" && <HistorySection detail={detail} />}
          {detail && section === "settings" && <SettingsSection detail={detail} row={r} onSaved={onSaved} />}
        </div>
      </aside>
    </div>
  )
}

function Mini({ label, value, tone, strong }: { label: string; value: string; tone?: string; strong?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2">
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p>
      <p className={`truncate text-sm ${strong ? "font-black" : "font-bold"} ${tone ?? "text-slate-900"}`}>{value}</p>
    </div>
  )
}

const inputCls = "w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-100"

function FollowUpSection(props: { detail: DebtorDetail; row: DebtorRow; weekDate: string; isLatest: boolean; onSaved: (d: DebtorDetail | null) => void }) {
  const [status, setStatus] = useState<FollowUpStatus>((props.detail.account.lastStatus as FollowUpStatus) || "CONTACTED")
  const [channel, setChannel] = useState<FollowUpChannel>("CALL")
  const [amount, setAmount] = useState("")
  const [promiseDate, setPromiseDate] = useState("")
  const [remark, setRemark] = useState("")
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const needsAmount = status === "PAID" || status === "PARTIAL_PAID"

  const save = async () => {
    setSaving(true)
    setMsg(null)
    const res = await addDebtorFollowUp({
      customerCode: props.row.customerCode,
      weekDate: props.weekDate,
      status,
      channel,
      amount: amount.trim() ? Number(amount.replace(/,/g, "")) : null,
      promiseDate: promiseDate || null,
      remark,
    })
    setSaving(false)
    if (!res.success) {
      setMsg({ ok: false, text: res.error })
      return
    }
    setAmount("")
    setPromiseDate("")
    setRemark("")
    setMsg({ ok: true, text: "Follow-up saved." })
    props.onSaved(res.detail)
  }

  return (
    <div className="space-y-5">
      {!props.isLatest && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
          This is an older week. A follow-up saved here is filed under {formatDay(props.weekDate)}.
        </p>
      )}
      <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
        <p className="text-xs font-black uppercase tracking-wide text-slate-500">New follow-up</p>
        <div className="flex flex-wrap gap-1.5">
          {FOLLOW_UP_STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(s)}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${status === s ? "ring-2 ring-teal-500 " + FOLLOW_UP_META[s].tone : "bg-slate-50 text-slate-500 hover:bg-slate-100"}`}
            >
              {FOLLOW_UP_META[s].label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-xs font-semibold text-slate-600">
            Channel
            <select value={channel} onChange={(e) => setChannel(e.target.value as FollowUpChannel)} className={`mt-1 ${inputCls}`}>
              {FOLLOW_UP_CHANNELS.map((c) => (
                <option key={c} value={c}>
                  {CHANNEL_LABEL[c]}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs font-semibold text-slate-600">
            Amount (RM){needsAmount && <span className="text-rose-500"> *</span>}
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={needsAmount ? "Amount paid" : "Optional"} className={`mt-1 ${inputCls}`} />
          </label>
          {(status === "PROMISE_TO_PAY" || promiseDate) && (
            <label className="col-span-2 text-xs font-semibold text-slate-600">
              Promised payment date{status === "PROMISE_TO_PAY" && <span className="text-rose-500"> *</span>}
              <input type="date" value={promiseDate} onChange={(e) => setPromiseDate(e.target.value)} className={`mt-1 ${inputCls}`} />
            </label>
          )}
          <label className="col-span-2 text-xs font-semibold text-slate-600">
            Remark
            <textarea value={remark} onChange={(e) => setRemark(e.target.value)} rows={3} placeholder="What did the customer say? Next step?" className={`mt-1 ${inputCls}`} />
          </label>
        </div>
        <div className="flex items-center justify-between">
          {msg ? <p className={`text-xs font-semibold ${msg.ok ? "text-emerald-700" : "text-rose-600"}`}>{msg.text}</p> : <span />}
          <button type="button" disabled={saving} onClick={() => void save()} className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2 text-xs font-black text-white hover:bg-teal-700 disabled:opacity-50">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save follow-up
          </button>
        </div>
      </div>

      <div>
        <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">Follow-up trail ({props.detail.followUps.length})</p>
        {props.detail.followUps.length === 0 ? (
          <p className="text-sm text-slate-400">No follow-ups yet.</p>
        ) : (
          <ol className="relative space-y-3 border-l-2 border-slate-100 pl-4">
            {props.detail.followUps.map((fu) => {
              const meta = FOLLOW_UP_META[fu.status as FollowUpStatus]
              return (
                <li key={fu.id} className="relative">
                  <span className="absolute -left-[22px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-teal-500" />
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className={`rounded-md px-1.5 py-0.5 font-bold ${meta?.tone ?? "bg-slate-100"}`}>{meta?.label ?? fu.status}</span>
                    {fu.amount !== null && <span className="font-bold text-slate-800">{formatRM(fu.amount)}</span>}
                    {fu.promiseDate && <span className="text-violet-700">promise {formatDay(fu.promiseDate)}</span>}
                    {fu.channel && <span className="text-slate-400">via {CHANNEL_LABEL[fu.channel as FollowUpChannel] ?? fu.channel}</span>}
                  </div>
                  {fu.remark && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{fu.remark}</p>}
                  <p className="mt-0.5 text-[10px] text-slate-400">
                    {fu.createdByName} · {new Date(fu.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur", dateStyle: "medium", timeStyle: "short" })} · week {formatDay(fu.weekDate)}
                  </p>
                </li>
              )
            })}
          </ol>
        )}
      </div>
    </div>
  )
}

function HistorySection({ detail }: { detail: DebtorDetail }) {
  const data = detail.history.map((h) => ({ ...h, label: formatDay(h.statementDate).replace(/ \d{4}$/, "") }))
  if (data.length === 0) return <p className="text-sm text-slate-400">No weekly history yet.</p>
  return (
    <div className="space-y-4">
      <div className="h-48 rounded-2xl border border-slate-200 p-3">
        <ResponsiveContainer width="100%" height="100%" initialDimension={{ width: 480, height: 170 }}>
          <AreaChart data={data} margin={{ top: 5, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="label" tick={{ fontSize: 10, fill: "#64748b" }} minTickGap={16} />
            <YAxis tick={{ fontSize: 10, fill: "#64748b" }} width={56} tickFormatter={(v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(0)}K` : String(v))} />
            <Tooltip formatter={(v) => formatRM(Number(v))} labelStyle={{ fontSize: 11 }} contentStyle={{ fontSize: 11, borderRadius: 10 }} />
            <Area type="monotone" dataKey="balance" name="Balance" stroke="#0d9488" fill="#ccfbf1" strokeWidth={2} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200">
        <table className="w-full text-[11px]">
          <thead className="bg-slate-50 text-[10px] uppercase text-slate-500">
            <tr>
              <th className="px-2 py-2 text-left">Week</th>
              <th className="px-2 py-2 text-right">Current</th>
              <th className="px-2 py-2 text-right">30</th>
              <th className="px-2 py-2 text-right">60</th>
              <th className="px-2 py-2 text-right">90+</th>
              <th className="px-2 py-2 text-right">Balance</th>
              <th className="px-2 py-2 text-right">Paid</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {[...detail.history].reverse().map((h) => (
              <tr key={h.statementDate}>
                <td className="px-2 py-1.5 font-semibold text-slate-700">{formatDay(h.statementDate)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{formatAmount(h.current)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{formatAmount(h.d30)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{formatAmount(h.d60)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-rose-700">{formatAmount(h.d90 + h.d120 + h.d150)}</td>
                <td className="px-2 py-1.5 text-right font-bold tabular-nums">{formatAmount(h.balance)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums text-emerald-700">{formatAmount(h.weekPay)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SettingsSection(props: { detail: DebtorDetail; row: DebtorRow; onSaved: (d: DebtorDetail | null) => void }) {
  const a = props.detail.account
  const [creditLimit, setCreditLimit] = useState(a.creditLimit ? String(a.creditLimit) : "")
  const [term, setTerm] = useState(a.termDaysOverride !== null ? String(a.termDaysOverride) : "")
  const [pic, setPic] = useState(a.picName ?? "")
  const [onHold, setOnHold] = useState(a.onHold)
  const [holdReason, setHoldReason] = useState(a.holdReason ?? "")
  const [notes, setNotes] = useState(a.notes ?? "")
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const save = async () => {
    setSaving(true)
    setMsg(null)
    const res = await updateDebtorAccount({
      customerCode: a.customerCode,
      creditLimit: creditLimit.trim() ? Number(creditLimit.replace(/,/g, "")) : null,
      termDaysOverride: term.trim() ? Number(term) : null,
      picName: pic,
      onHold,
      holdReason,
      notes,
    })
    setSaving(false)
    if (!res.success) {
      setMsg({ ok: false, text: res.error })
      return
    }
    setMsg({ ok: true, text: "Saved. Risk for the latest week has been re-rated." })
    props.onSaved(res.detail)
  }

  return (
    <div className="space-y-4">
      <p className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
        These settings stay with the customer every week. The Excel&apos;s Cr-Limit column is empty, so set the limit here: any balance above it
        puts the customer on <span className="font-bold text-rose-700">Credit Hold</span>, even when nothing is overdue.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-xs font-semibold text-slate-600">
          Credit limit (RM)
          <input inputMode="decimal" value={creditLimit} onChange={(e) => setCreditLimit(e.target.value)} placeholder="No limit" className={`mt-1 ${inputCls}`} />
        </label>
        <label className="text-xs font-semibold text-slate-600">
          Credit term (days)
          <input
            inputMode="numeric"
            value={term}
            onChange={(e) => setTerm(e.target.value.replace(/[^\d]/g, ""))}
            placeholder={props.row.termDays !== null ? `Excel: ${props.row.termDays}` : `Excel blank → ${DEFAULT_TERM_DAYS}`}
            className={`mt-1 ${inputCls}`}
          />
        </label>
        <label className="col-span-2 text-xs font-semibold text-slate-600">
          PIC / collector
          <input value={pic} onChange={(e) => setPic(e.target.value)} placeholder="Who follows up this customer" className={`mt-1 ${inputCls}`} />
        </label>
        <label className="col-span-2 flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-semibold text-slate-700">
          <input type="checkbox" checked={onHold} onChange={(e) => setOnHold(e.target.checked)} className="h-4 w-4 accent-rose-600" />
          Put on Credit Hold (block new orders)
        </label>
        {onHold && (
          <label className="col-span-2 text-xs font-semibold text-slate-600">
            Hold reason
            <input value={holdReason} onChange={(e) => setHoldReason(e.target.value)} className={`mt-1 ${inputCls}`} />
          </label>
        )}
        <label className="col-span-2 text-xs font-semibold text-slate-600">
          Notes
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={4} className={`mt-1 ${inputCls}`} />
        </label>
      </div>
      <div className="flex items-center justify-between">
        {msg ? <p className={`text-xs font-semibold ${msg.ok ? "text-emerald-700" : "text-rose-600"}`}>{msg.text}</p> : <span />}
        <button type="button" disabled={saving} onClick={() => void save()} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-800 disabled:opacity-50">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save settings
        </button>
      </div>
    </div>
  )
}
