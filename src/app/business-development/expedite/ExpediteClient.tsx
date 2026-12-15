"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Columns2,
  Eye,
  History,
  Loader2,
  Pencil,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  Zap,
} from "lucide-react"
import {
  EXPEDITE_DECISIONS,
  EXPEDITE_LATE_HOURS,
  displayDate,
  expediteStatusClass,
  expediteStatusLabel,
  monthKeyLabel,
} from "@/lib/business-development/ops-shared"
import type { ActivityFeedEntry, ExpediteRequestView } from "@/lib/business-development/ops-server"
import type { TrackerRow } from "@/lib/business-development/master-list-server"
import {
  cancelExpediteRequest,
  createExpediteRequest,
  decideExpediteRequest,
  updateExpediteNote,
} from "@/app/actions/bd-expedite"
import { searchUndeliveredPos } from "@/app/actions/bd-tracker"

export type ExpediteView = "request" | "monitor" | "sod" | "split"

type Props = {
  view: ExpediteView
  views: ExpediteView[]
  currentUserId: string
  canRequest: boolean
  canDecide: boolean
  requests: ExpediteRequestView[]
  activity: ActivityFeedEntry[]
  customers: string[]
  months: string[]
  hasMasterList: boolean
}

const VIEW_META: Record<ExpediteView, { label: string; icon: typeof Zap }> = {
  request: { label: "BD Request Portal", icon: Plus },
  monitor: { label: "BD Monitor (Read-only)", icon: Eye },
  sod: { label: "SOD Urgent Queue", icon: ShieldAlert },
  split: { label: "Superadmin Split View", icon: Columns2 },
}

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })

function hoursWaiting(iso: string) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / 3600000)
}

export function ExpediteClient(props: Props) {
  const router = useRouter()
  const [, startNav] = useTransition()
  const open = props.requests.filter((r) => r.status !== "CANCELLED")
  const pending = open.filter((r) => r.status === "PENDING")
  const late = pending.filter((r) => r.isLate)

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Stat label="Pending SOD Review" value={pending.length} tone="text-sky-700" />
        <Stat label={`Late Alert (>${EXPEDITE_LATE_HOURS / 24} days)`} value={late.length} tone="text-rose-700" />
        {EXPEDITE_DECISIONS.map((d) => (
          <Stat key={d.id} label={d.short} value={open.filter((r) => r.status === d.id).length} tone={d.tone === "green" ? "text-emerald-700" : d.tone === "yellow" ? "text-amber-700" : "text-rose-700"} />
        ))}
      </div>

      {late.length > 0 && (
        <div className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div>
            <p className="font-bold">LATE ALERT: {late.length} request{late.length === 1 ? "" : "s"} with no SOD response after 3 days</p>
            <p className="text-xs">{late.map((r) => `${r.referenceNo} (${r.customerName})`).join(" · ")}</p>
          </div>
        </div>
      )}

      <nav className="flex flex-wrap gap-2" aria-label="Expedite views">
        {props.views.map((v) => {
          const Icon = VIEW_META[v].icon
          const active = v === props.view
          return (
            <button
              key={v}
              type="button"
              onClick={() => startNav(() => router.push(`/business-development/expedite?view=${v}`, { scroll: false }))}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${active ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              <Icon className="h-3.5 w-3.5" /> {VIEW_META[v].label}
            </button>
          )
        })}
      </nav>

      {props.view === "request" && (
        <div className="grid gap-5 xl:grid-cols-[1.1fr_1fr]">
          <RequestPortal {...props} />
          <MyRequests requests={props.requests.filter((r) => r.requestedById === props.currentUserId)} />
        </div>
      )}
      {props.view === "monitor" && (
        <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
          <RequestTable title="All Expedite Requests" requests={props.requests} />
          <ActivityFeed entries={props.activity} />
        </div>
      )}
      {props.view === "sod" && (
        <div className="grid gap-5 xl:grid-cols-[1.6fr_1fr]">
          <SodQueue requests={open} />
          <ActivityFeed entries={props.activity} />
        </div>
      )}
      {props.view === "split" && (
        <div className="space-y-5">
          <div className="grid gap-5 xl:grid-cols-2">
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">BD side: what BD sees</p>
              <RequestTable title="BD Monitor" requests={props.requests} compact />
            </div>
            <div>
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-500">SOD side: Urgent Queue</p>
              {props.canDecide ? <SodQueue requests={open} /> : <RequestTable title="SOD Urgent Queue (view only)" requests={open} compact />}
            </div>
          </div>
          <ActivityFeed entries={props.activity} />
        </div>
      )}
    </div>
  )
}

function Stat({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold ${tone}`}>{value}</p>
    </div>
  )
}

function StatusBadge({ status, isLate }: { status: string; isLate?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${expediteStatusClass(status)}`}>{expediteStatusLabel(status)}</span>
      {isLate && <span className="animate-pulse rounded-full bg-rose-600 px-2 py-0.5 text-[10px] font-bold text-white">LATE ALERT</span>}
    </span>
  )
}

function RequestPortal(props: Props) {
  const router = useRouter()
  const [customer, setCustomer] = useState("")
  const [month, setMonth] = useState("")
  const [poNumber, setPoNumber] = useState("")
  const [rows, setRows] = useState<TrackerRow[] | null>(null)
  const [searching, setSearching] = useState(false)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null)

  const listed = useMemo(() => {
    const map = new Map<string, ExpediteRequestView>()
    for (const r of props.requests) if (r.status !== "CANCELLED" && r.rowKey) map.set(r.rowKey, r)
    return map
  }, [props.requests])

  const validCustomer = props.customers.includes(customer.toUpperCase())

  const search = async () => {
    if (!validCustomer) {
      setMessage({ tone: "error", text: "Pick a customer from the list first." })
      return
    }
    setSearching(true)
    setMessage(null)
    setSelectedId(null)
    const res = await searchUndeliveredPos({ customer: customer.toUpperCase(), month: month || undefined, poNumber: poNumber || undefined })
    setSearching(false)
    if (!res.success) {
      setMessage({ tone: "error", text: res.error })
      return
    }
    setRows(res.rows)
  }

  const submit = async () => {
    if (!selectedId) return
    setBusy(true)
    const res = await createExpediteRequest({ rowId: selectedId, urgencyNote: note })
    setBusy(false)
    if (!res.success) {
      setMessage({ tone: "error", text: res.error })
      return
    }
    setMessage({ tone: "ok", text: `${res.referenceNo} added to the SOD Urgent List. SOD has been notified.` })
    setSelectedId(null)
    setNote("")
    router.refresh()
  }

  if (!props.hasMasterList) {
    return (
      <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-800">
        <p className="font-bold">The Master List has not been imported yet.</p>
        <p className="mt-1 text-xs">
          Expedite requests are picked from undelivered POs in the Master List. Import it from{" "}
          <Link href="/business-development/tracking" className="font-bold underline">PO &amp; SO Tracking</Link> first.
        </p>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
        <Zap className="h-4 w-4 text-amber-500" /> Add Expedite Request
      </h2>
      <p className="text-xs text-slate-500">Search a customer, filter their undelivered POs, pick one and tell SOD why it is urgent.</p>

      <div className="mt-4 grid gap-3 md:grid-cols-[1.6fr_1fr_1fr_auto]">
        <div>
          <input
            list="expedite-customers"
            value={customer}
            onChange={(e) => setCustomer(e.target.value)}
            placeholder="Search customer…"
            aria-label="Customer"
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <datalist id="expedite-customers">
            {props.customers.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </div>
        <select aria-label="PO month" value={month} onChange={(e) => setMonth(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
          <option value="">All Months</option>
          {props.months.map((m) => (
            <option key={m} value={m}>{monthKeyLabel(m)}</option>
          ))}
        </select>
        <input value={poNumber} onChange={(e) => setPoNumber(e.target.value)} placeholder="PO number" aria-label="PO number" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        <button
          type="button"
          onClick={search}
          disabled={searching}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-bold text-white hover:bg-slate-800 disabled:opacity-60"
        >
          {searching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />} Find POs
        </button>
      </div>

      {rows && (
        <div className="mt-4 max-h-[360px] overflow-y-auto rounded-xl border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="sticky top-0 bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2"></th>
                <th className="px-3 py-2">Month</th>
                <th className="px-3 py-2">PO Ref</th>
                <th className="px-3 py-2">Station / Outlet</th>
                <th className="px-3 py-2 text-right">Qty</th>
                <th className="px-3 py-2">SO</th>
                <th className="px-3 py-2">Expedite</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((r) => {
                const existing = listed.get(r.rowKey)
                return (
                  <tr key={r.id} className={existing ? "bg-slate-50 text-slate-400" : selectedId === r.id ? "bg-teal-50" : "hover:bg-slate-50"}>
                    <td className="px-3 py-2">
                      <input
                        type="radio"
                        name="expedite-row"
                        aria-label={`Select PO ${r.poNumber ?? ""}`}
                        disabled={!!existing}
                        checked={selectedId === r.id}
                        onChange={() => setSelectedId(r.id)}
                      />
                    </td>
                    <td className="px-3 py-2">{monthKeyLabel(r.monthKey)}</td>
                    <td className="px-3 py-2 font-mono">
                      {r.poNumber ?? "—"}
                      <span className="block text-[10px] text-slate-400">{displayDate(r.poDate)}</span>
                    </td>
                    <td className="max-w-[200px] truncate px-3 py-2">{r.stationName ?? r.customerName}</td>
                    <td className="px-3 py-2 text-right font-semibold">{r.totalQty.toLocaleString("en-MY")}</td>
                    <td className="px-3 py-2 font-mono">{r.soNumber ?? "N/A"}</td>
                    <td className="px-3 py-2">{existing ? <StatusBadge status={existing.status} /> : <span className="text-[10px] text-slate-400">Not listed</span>}</td>
                  </tr>
                )
              })}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-center text-slate-400">No undelivered POs found for this customer.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <label className="mt-4 block text-xs font-semibold text-slate-600">
        Urgency note for SOD
        <textarea
          value={note}
          maxLength={500}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          placeholder="e.g. Customer stock running out before the weekend promotion"
          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
        />
        <span className="block text-right text-[10px] text-slate-400">{note.length}/500</span>
      </label>

      {message && <p className={`mt-2 rounded-lg px-3 py-2 text-xs font-semibold ${message.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{message.text}</p>}

      <div className="mt-3 flex justify-end">
        <button
          type="button"
          disabled={!selectedId || busy}
          onClick={submit}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Zap className="h-4 w-4" />} Add to SOD Urgent List
        </button>
      </div>
    </section>
  )
}

function MyRequests({ requests }: { requests: ExpediteRequestView[] }) {
  const router = useRouter()
  const [editing, setEditing] = useState<string | null>(null)
  const [draft, setDraft] = useState("")
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const save = async (id: string) => {
    setBusyId(id)
    const res = await updateExpediteNote({ id, urgencyNote: draft })
    setBusyId(null)
    if (!res.success) return setError(res.error ?? "Something went wrong.")
    setEditing(null)
    router.refresh()
  }
  const cancel = async (id: string, ref: string) => {
    if (!window.confirm(`Withdraw ${ref} from the SOD Urgent List?`)) return
    setBusyId(id)
    const res = await cancelExpediteRequest({ id })
    setBusyId(null)
    if (!res.success) return setError(res.error ?? "Something went wrong.")
    router.refresh()
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">My Expedite Requests</h2>
      <p className="text-xs text-slate-500">You can edit the note or withdraw a request until SOD answers it.</p>
      {error && <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
      <ul className="mt-3 space-y-3">
        {requests.map((r) => (
          <li key={r.id} className={`rounded-xl border p-3 ${r.isLate ? "border-rose-300 bg-rose-50/40" : "border-slate-200"}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-400">{r.referenceNo} · {dateTime(r.createdAt)}</p>
                <p className="truncate text-sm font-bold text-slate-900">{r.customerName}</p>
                <p className="text-xs text-slate-600">PO {r.poNumber}{r.poMonth ? ` · ${monthKeyLabel(r.poMonth)}` : ""}{r.itemSummary ? ` · ${r.itemSummary}` : ""}</p>
              </div>
              <StatusBadge status={r.status} isLate={r.isLate} />
            </div>
            {editing === r.id ? (
              <div className="mt-2">
                <textarea value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)} rows={2} className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs" aria-label="Urgency note" />
                <div className="mt-1 flex justify-end gap-2">
                  <button type="button" onClick={() => setEditing(null)} className="text-xs font-semibold text-slate-500">Discard</button>
                  <button type="button" disabled={busyId === r.id} onClick={() => save(r.id)} className="rounded-lg bg-slate-900 px-2.5 py-1 text-xs font-bold text-white disabled:opacity-60">Save Note</button>
                </div>
              </div>
            ) : (
              r.urgencyNote && <p className="mt-2 rounded-lg bg-slate-50 px-2 py-1.5 text-xs text-slate-700">“{r.urgencyNote}”</p>
            )}
            {r.decidedByName && <p className="mt-1 text-[11px] text-slate-500">Answered by {r.decidedByName}{r.decidedAt ? ` on ${dateTime(r.decidedAt)}` : ""}</p>}
            {r.status === "PENDING" && editing !== r.id && (
              <div className="mt-2 flex gap-3 text-xs font-bold">
                <button type="button" onClick={() => { setEditing(r.id); setDraft(r.urgencyNote ?? "") }} className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900">
                  <Pencil className="h-3 w-3" /> Edit Note
                </button>
                <button type="button" disabled={busyId === r.id} onClick={() => cancel(r.id, r.referenceNo)} className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800">
                  <Trash2 className="h-3 w-3" /> Withdraw
                </button>
              </div>
            )}
          </li>
        ))}
        {requests.length === 0 && <li className="py-6 text-center text-xs text-slate-400">You have not listed any PO for expedite yet.</li>}
      </ul>
    </section>
  )
}

function RequestTable({ title, requests, compact }: { title: string; requests: ExpediteRequestView[]; compact?: boolean }) {
  const sorted = [...requests].sort((a, b) => Number(b.isLate) - Number(a.isLate) || b.createdAt.localeCompare(a.createdAt))
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">{title}</h2>
      <p className="text-xs text-slate-500">Read-only. Late requests are listed first.</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-xs">
          <thead className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
            <tr>
              <th className="py-2 pr-3">Ref / Submitted</th>
              <th className="py-2 pr-3">Customer &amp; PO</th>
              {!compact && <th className="py-2 pr-3">Urgency Note</th>}
              <th className="py-2 pr-3">Requested By</th>
              <th className="py-2">SOD Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {sorted.map((r) => (
              <tr key={r.id} className={r.isLate ? "bg-rose-50/50" : ""}>
                <td className="py-2.5 pr-3">
                  <p className="font-mono font-semibold text-slate-800">{r.referenceNo}</p>
                  <p className="text-[10px] text-slate-400">{dateTime(r.createdAt)}</p>
                </td>
                <td className="py-2.5 pr-3">
                  <p className="font-semibold text-slate-900">{r.customerName}</p>
                  <p className="text-[11px] text-slate-500">PO {r.poNumber}{r.soNumber ? ` · SO ${r.soNumber}` : ""}</p>
                </td>
                {!compact && <td className="max-w-[220px] py-2.5 pr-3 text-slate-600">{r.urgencyNote ?? "—"}</td>}
                <td className="py-2.5 pr-3 text-slate-700">{r.requestedByName}</td>
                <td className="py-2.5"><StatusBadge status={r.status} isLate={r.isLate} /></td>
              </tr>
            ))}
            {sorted.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-slate-400">No expedite requests yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}

const QUEUE_FILTERS = [
  { id: "ALL", label: "All" },
  { id: "PENDING", label: "Pending" },
  { id: "PAYMENT_HOLD", label: "Payment Hold" },
  { id: "QC_HOLD", label: "QC Hold" },
  { id: "APPROVED", label: "Approved" },
] as const

const DECISION_BUTTON: Record<string, string> = {
  APPROVED: "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100",
  QC_HOLD: "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100",
  PAYMENT_HOLD: "border-rose-300 bg-rose-50 text-rose-800 hover:bg-rose-100",
}
const DECISION_ACTIVE: Record<string, string> = {
  APPROVED: "border-emerald-600 bg-emerald-600 text-white",
  QC_HOLD: "border-amber-500 bg-amber-500 text-white",
  PAYMENT_HOLD: "border-rose-600 bg-rose-600 text-white",
}

function SodQueue({ requests }: { requests: ExpediteRequestView[] }) {
  const router = useRouter()
  const [filter, setFilter] = useState<string>("ALL")
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const shown = requests
    .filter((r) => filter === "ALL" || r.status === filter)
    .sort((a, b) => Number(b.isLate) - Number(a.isLate) || Number(b.status === "PENDING") - Number(a.status === "PENDING") || a.createdAt.localeCompare(b.createdAt))

  const decide = async (id: string, decision: string) => {
    setBusy(`${id}:${decision}`)
    setError(null)
    const res = await decideExpediteRequest({ id, decision })
    setBusy(null)
    if (!res.success) return setError(res.error ?? "Something went wrong.")
    router.refresh()
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><ShieldAlert className="h-4 w-4 text-rose-600" /> SOD Urgent Queue</h2>
          <p className="text-xs text-slate-500">Pick one of the 3 official statuses for each request. You can change it later if the situation changes.</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUEUE_FILTERS.map((f) => {
            const count = f.id === "ALL" ? requests.length : requests.filter((r) => r.status === f.id).length
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-full border px-3 py-1 text-[11px] font-bold ${filter === f.id ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 text-slate-600 hover:bg-slate-50"}`}
              >
                {f.label} ({count})
              </button>
            )
          })}
        </div>
      </div>
      {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{error}</p>}
      <ul className="mt-4 space-y-3">
        {shown.map((r) => (
          <li key={r.id} className={`rounded-xl border p-4 ${r.isLate ? "border-rose-300 bg-rose-50/40" : "border-slate-200"}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="flex items-center gap-1.5 text-[10px] font-bold text-slate-400">
                  {r.referenceNo} · {dateTime(r.createdAt)}
                  {r.status === "PENDING" && (
                    <span className={`inline-flex items-center gap-0.5 ${r.isLate ? "text-rose-600" : "text-slate-500"}`}>
                      <Clock className="h-3 w-3" /> waiting {hoursWaiting(r.createdAt)}h
                    </span>
                  )}
                </p>
                <p className="text-sm font-bold text-slate-900">{r.customerName}</p>
                <p className="text-xs text-slate-600">
                  PO {r.poNumber}{r.poDate ? ` (${displayDate(r.poDate)})` : ""}{r.soNumber ? ` · SO ${r.soNumber}` : ""}
                </p>
                {r.itemSummary && <p className="text-[11px] text-slate-500">{r.itemSummary}</p>}
                <p className="mt-1 text-[11px] text-slate-500">Requested by <span className="font-semibold text-slate-700">{r.requestedByName}</span></p>
              </div>
              <StatusBadge status={r.status} isLate={r.isLate} />
            </div>
            {r.urgencyNote && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">“{r.urgencyNote}”</p>}
            <div className="mt-3 grid gap-2 md:grid-cols-3">
              {EXPEDITE_DECISIONS.map((d) => {
                const active = r.status === d.id
                return (
                  <button
                    key={d.id}
                    type="button"
                    disabled={!!busy || active}
                    onClick={() => decide(r.id, d.id)}
                    className={`flex items-center justify-center gap-1.5 rounded-lg border px-2 py-2 text-center text-[11px] font-bold transition ${active ? DECISION_ACTIVE[d.id] : DECISION_BUTTON[d.id]} disabled:cursor-default`}
                  >
                    {busy === `${r.id}:${d.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : active ? <CheckCircle2 className="h-3.5 w-3.5" /> : null}
                    {d.label}
                  </button>
                )
              })}
            </div>
            {r.decidedByName && <p className="mt-2 text-[11px] text-slate-500">Last updated by {r.decidedByName}{r.decidedAt ? ` on ${dateTime(r.decidedAt)}` : ""}</p>}
          </li>
        ))}
        {shown.length === 0 && <li className="py-8 text-center text-xs text-slate-400">Nothing in this queue.</li>}
      </ul>
    </section>
  )
}

function ActivityFeed({ entries }: { entries: ActivityFeedEntry[] }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><History className="h-4 w-4" /> Activity Log</h2>
        <a href={`/api/business-development/activity-export?module=EXPEDITE&month=${new Date().toISOString().slice(0, 7)}`} className="text-[11px] font-bold text-teal-700 hover:underline">
          Export this month
        </a>
      </div>
      <ol className="mt-3 space-y-3">
        {entries.map((e) => (
          <li key={e.id} className="border-l-2 border-slate-200 pl-3">
            <p className="text-[10px] font-semibold text-slate-400">{dateTime(e.createdAt)}</p>
            <p className="text-xs text-slate-800">
              <span className="font-bold">{e.actorName}</span> <span className="text-slate-400">({e.actorRole})</span>
            </p>
            <p className="text-xs text-slate-600">{e.details ?? e.action.replace(/_/g, " ")}</p>
            {(e.previousValue || e.newValue) && e.action === "SOD_STATUS_UPDATED" && (
              <p className="text-[10px] text-slate-400">{expediteStatusLabel(e.previousValue ?? "")} → {expediteStatusLabel(e.newValue ?? "")}</p>
            )}
          </li>
        ))}
        {entries.length === 0 && <li className="py-6 text-center text-xs text-slate-400">No activity yet.</li>}
      </ol>
    </section>
  )
}
