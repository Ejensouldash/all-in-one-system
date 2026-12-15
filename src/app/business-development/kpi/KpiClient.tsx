"use client"

import { useMemo, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  Eye,
  FileText,
  Hourglass,
  Loader2,
  Lock,
  Paperclip,
  Printer,
  Search,
  Send,
  Star,
  X,
} from "lucide-react"
import {
  KPI_ATTACHMENT_ACCEPT,
  KPI_ATTACHMENT_MAX_BYTES,
  KPI_ATTACHMENT_MIME,
  KPI_EVALUATOR_NAME,
  KPI_NOTE_MAX,
  KPI_PURPOSES,
  kpiPurposeLabel,
} from "@/lib/business-development/ops-shared"
import type { KpiReportView } from "@/lib/business-development/kpi-server"
import { createKpiReport, rateKpiReport, saveKpiRemarks, setKpiStatus } from "@/app/actions/bd-kpi"

type Props = {
  activeTab: "submit" | "evaluate"
  canSubmit: boolean
  canEvaluate: boolean
  canAdministrative: boolean
  picName: string
  today: string
  mine: KpiReportView[]
  all: KpiReportView[]
}

const kb = (b: number) => (b >= 1024 * 1024 ? `${(b / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`)
const shortDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" })

export function KpiClient(props: Props) {
  const router = useRouter()
  const [, startNav] = useTransition()
  const [preview, setPreview] = useState<KpiReportView | null>(null)
  const tabs = [
    ...(props.canSubmit ? [{ id: "submit" as const, label: "Submit KPI Report", icon: Send }] : []),
    ...(props.canEvaluate ? [{ id: "evaluate" as const, label: `Evaluator (${KPI_EVALUATOR_NAME})`, icon: ClipboardCheck }] : []),
  ]

  return (
    <div className="space-y-5">
      {tabs.length > 1 && (
        <nav className="inline-flex rounded-xl border border-slate-200 bg-white p-1" aria-label="KPI tabs">
          {tabs.map((t) => {
            const Icon = t.icon
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => startNav(() => router.push(`/business-development/kpi?tab=${t.id}`, { scroll: false }))}
                className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold ${props.activeTab === t.id ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-50"}`}
              >
                <Icon className="h-3.5 w-3.5" /> {t.label}
              </button>
            )
          })}
        </nav>
      )}

      {props.activeTab === "submit" && props.canSubmit && (
        <div className="grid gap-5 xl:grid-cols-[1.2fr_1fr]">
          <SubmitForm {...props} />
          <RecentSubmissions reports={props.mine} onPreview={setPreview} />
        </div>
      )}
      {props.activeTab === "evaluate" && props.canEvaluate && <Evaluator reports={props.all} onPreview={setPreview} />}

      {!props.canSubmit && !props.canEvaluate && (
        <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
          Your account can open this page but has no KPI submit or evaluator access yet. Ask IT to grant BD_KPI_SUBMIT or BD_KPI_EVALUATOR.
        </p>
      )}

      {preview && <LetterPreview report={preview} onClose={() => setPreview(null)} />}
    </div>
  )
}

type Pending = { key: string; file: File }

function SubmitForm({ canAdministrative, picName, today }: Props) {
  const router = useRouter()
  const [activityDate, setActivityDate] = useState(today)
  const [purpose, setPurpose] = useState<string>("")
  const [place, setPlace] = useState("")
  const [note, setNote] = useState("")
  const [files, setFiles] = useState<Pending[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null)
  const input = useRef<HTMLInputElement>(null)

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const next: Pending[] = []
    for (const f of Array.from(list)) {
      if (!KPI_ATTACHMENT_MIME.has(f.type)) {
        setMessage({ tone: "error", text: `${f.name}: only PDF, JPG, PNG, XLSX and PPTX files are accepted.` })
        continue
      }
      if (f.size > KPI_ATTACHMENT_MAX_BYTES) {
        setMessage({ tone: "error", text: `${f.name} is larger than 25 MB.` })
        continue
      }
      next.push({ key: `${f.name}-${f.size}-${f.lastModified}`, file: f })
    }
    setFiles((prev) => [...prev, ...next.filter((n) => !prev.some((p) => p.key === n.key))].slice(0, 10))
    if (input.current) input.current.value = ""
  }

  const submit = async () => {
    setMessage(null)
    if (!purpose) return setMessage({ tone: "error", text: "Choose a purpose." })
    if (!place.trim()) return setMessage({ tone: "error", text: "Place is required." })
    if (!note.trim()) return setMessage({ tone: "error", text: "Note is required." })
    try {
      const uploaded: { objectKey: string; fileName: string; mimeType: string }[] = []
      for (const [i, p] of files.entries()) {
        setBusy(`Uploading attachment ${i + 1} of ${files.length}…`)
        const res = await fetch("/api/business-development/kpi/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ fileName: p.file.name, mimeType: p.file.type, fileSize: p.file.size }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || `Could not upload ${p.file.name}.`)
        const put = await fetch(data.uploadUrl, { method: "PUT", headers: { "Content-Type": p.file.type }, body: p.file })
        if (!put.ok) throw new Error(`Could not upload ${p.file.name}.`)
        uploaded.push({ objectKey: data.objectKey, fileName: p.file.name, mimeType: p.file.type })
      }
      setBusy("Submitting report…")
      const res = await createKpiReport({ activityDate, purpose, place, note, attachments: uploaded })
      if (!res.success) throw new Error(res.error)
      setMessage({ tone: "ok", text: `${res.referenceNo} submitted to ${KPI_EVALUATOR_NAME} for evaluation.` })
      setPurpose("")
      setPlace("")
      setNote("")
      setFiles([])
      router.refresh()
    } catch (e) {
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "Submission failed." })
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">Submit KPI Report</h2>
      <p className="text-xs text-slate-500">Record one engagement per report. It goes to {KPI_EVALUATOR_NAME} for rating.</p>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="rounded-xl bg-slate-50 p-3">
          <p className="flex items-center gap-1 text-[10px] font-bold uppercase text-slate-400"><Lock className="h-3 w-3" /> Person in Charge (PIC)</p>
          <p className="text-sm font-bold text-slate-900">{picName}</p>
        </div>
        <label className="block text-xs font-semibold text-slate-600">
          Date
          <input type="date" max={today} value={activityDate} onChange={(e) => setActivityDate(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
        </label>
      </div>

      <fieldset className="mt-4">
        <legend className="text-xs font-semibold text-slate-600">Purpose</legend>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          {KPI_PURPOSES.map((p) => {
            const locked = p.id === "ADMINISTRATIVE" && !canAdministrative
            return (
              <label
                key={p.id}
                title={locked ? "Administrative is reserved for the BD admin team." : undefined}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm ${locked ? "cursor-not-allowed border-slate-100 bg-slate-50 text-slate-400" : purpose === p.id ? "border-teal-400 bg-teal-50 font-semibold text-slate-900" : "cursor-pointer border-slate-200 hover:border-teal-300"}`}
              >
                <input type="radio" name="kpi-purpose" value={p.id} disabled={locked} checked={purpose === p.id} onChange={() => setPurpose(p.id)} />
                {p.label}
                {locked && <Lock className="ml-auto h-3.5 w-3.5" />}
              </label>
            )
          })}
        </div>
      </fieldset>

      <label className="mt-4 block text-xs font-semibold text-slate-600">
        Place
        <input value={place} maxLength={200} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Petronas Seksyen 7, Shah Alam" className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
      </label>

      <label className="mt-4 block text-xs font-semibold text-slate-600" data-keep-case>
        Note
        <textarea
          value={note}
          maxLength={KPI_NOTE_MAX}
          onChange={(e) => setNote(e.target.value)}
          rows={5}
          placeholder="What was done, who you met and the outcome."
          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
          data-keep-case
        />
        <span className={`block text-right text-[10px] ${note.length >= KPI_NOTE_MAX ? "font-bold text-rose-600" : "text-slate-400"}`}>{note.length}/{KPI_NOTE_MAX}</span>
      </label>

      <div className="mt-2">
        <p className="text-xs font-semibold text-slate-600">Attachments</p>
        <input ref={input} type="file" multiple accept={KPI_ATTACHMENT_ACCEPT} className="hidden" onChange={(e) => addFiles(e.target.files)} />
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault()
            addFiles(e.dataTransfer.files)
          }}
          className="mt-1 flex w-full flex-col items-center rounded-xl border-2 border-dashed border-slate-200 px-3 py-4 text-xs text-slate-500 hover:border-teal-300"
        >
          <Paperclip className="h-4 w-4" />
          Click or drop files: PDF, JPG, PNG, XLSX, PPTX (up to 25 MB each, 10 files)
        </button>
        {files.length > 0 && (
          <ul className="mt-2 space-y-1">
            {files.map((p) => (
              <li key={p.key} className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5 text-xs">
                <FileText className="h-3.5 w-3.5 text-slate-400" />
                <span className="truncate font-semibold text-slate-800">{p.file.name}</span>
                <span className="text-slate-400">{kb(p.file.size)}</span>
                <button type="button" aria-label={`Remove ${p.file.name}`} onClick={() => setFiles((prev) => prev.filter((x) => x.key !== p.key))} className="ml-auto text-slate-400 hover:text-slate-700">
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {message && <p className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${message.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{message.text}</p>}

      <div className="mt-4 flex items-center justify-end gap-3">
        {busy && <span className="text-xs text-slate-500">{busy}</span>}
        <button type="button" disabled={!!busy} onClick={submit} className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Submit Report
        </button>
      </div>
    </section>
  )
}

function StatusPill({ status }: { status: string }) {
  return status === "DONE" ? (
    <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">DONE</span>
  ) : (
    <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">PENDING</span>
  )
}

function StarsReadOnly({ rating }: { rating: number | null }) {
  if (!rating) return <span className="text-[10px] text-slate-400">Not rated</span>
  return (
    <span className="inline-flex" aria-label={`${rating} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} className={`h-3.5 w-3.5 ${n <= rating ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} />
      ))}
    </span>
  )
}

function RecentSubmissions({ reports, onPreview }: { reports: KpiReportView[]; onPreview: (r: KpiReportView) => void }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h2 className="text-base font-bold text-slate-900">My Recent Submissions</h2>
      <p className="text-xs text-slate-500">Open a report to see its formal evaluation record.</p>
      <ul className="mt-3 space-y-2">
        {reports.map((r) => (
          <li key={r.id} className="rounded-xl border border-slate-200 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-400">{r.referenceNo} · {shortDate(r.activityDate)}</p>
                <p className="text-sm font-bold text-slate-900">{kpiPurposeLabel(r.purpose)}</p>
                <p className="truncate text-xs text-slate-600">{r.place}</p>
              </div>
              <StatusPill status={r.status} />
            </div>
            <div className="mt-2 flex items-center justify-between">
              <StarsReadOnly rating={r.rating} />
              <button type="button" onClick={() => onPreview(r)} className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline">
                <Eye className="h-3.5 w-3.5" /> View PDF
              </button>
            </div>
          </li>
        ))}
        {reports.length === 0 && <li className="py-8 text-center text-xs text-slate-400">No reports submitted yet.</li>}
      </ul>
    </section>
  )
}

function Evaluator({ reports, onPreview }: { reports: KpiReportView[]; onPreview: (r: KpiReportView) => void }) {
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState("ALL")
  const [purpose, setPurpose] = useState("ALL")

  const rated = reports.filter((r) => r.rating)
  const avg = rated.length ? rated.reduce((s, r) => s + (r.rating ?? 0), 0) / rated.length : 0
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return reports.filter(
      (r) =>
        (status === "ALL" || r.status === status) &&
        (purpose === "ALL" || r.purpose === purpose) &&
        (!q || `${r.referenceNo} ${r.picName} ${r.place} ${r.note}`.toLowerCase().includes(q)),
    )
  }, [reports, query, status, purpose])

  const cards = [
    { label: "Total Reports", value: String(reports.length), icon: FileText, tone: "bg-slate-100 text-slate-700" },
    { label: "DONE", value: String(reports.filter((r) => r.status === "DONE").length), icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700" },
    { label: "PENDING", value: String(reports.filter((r) => r.status !== "DONE").length), icon: Hourglass, tone: "bg-amber-50 text-amber-700" },
    { label: "Average Rating", value: rated.length ? `${avg.toFixed(1)} / 5` : "—", icon: Star, tone: "bg-amber-50 text-amber-600" },
  ]

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon
          return (
            <div key={c.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{c.label}</p>
                <span className={`rounded-lg p-1.5 ${c.tone}`}><Icon className="h-4 w-4" /></span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{c.value}</p>
            </div>
          )
        })}
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr]">
          <label className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search PIC, place, note, reference…" className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm" />
          </label>
          <select aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
            <option value="ALL">All Status</option>
            <option value="PENDING">PENDING</option>
            <option value="DONE">DONE</option>
          </select>
          <select aria-label="Purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
            <option value="ALL">All Purposes</option>
            {KPI_PURPOSES.map((p) => (
              <option key={p.id} value={p.id}>{p.label}</option>
            ))}
          </select>
        </div>
        <ul className="mt-4 space-y-3">
          {shown.map((r) => (
            <EvaluationCard key={r.id} report={r} onPreview={onPreview} />
          ))}
          {shown.length === 0 && <li className="py-8 text-center text-xs text-slate-400">No reports match.</li>}
        </ul>
      </section>
    </div>
  )
}

function EvaluationCard({ report, onPreview }: { report: KpiReportView; onPreview: (r: KpiReportView) => void }) {
  const router = useRouter()
  const [rating, setRating] = useState(report.rating ?? 0)
  const [hover, setHover] = useState(0)
  const [remarks, setRemarks] = useState(report.evaluatorRemarks ?? "")
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const remarksDirty = remarks.trim() !== (report.evaluatorRemarks ?? "").trim()

  const run = async (label: string, fn: () => Promise<{ success: boolean; error?: string }>) => {
    setSaving(label)
    setError(null)
    const res = await fn()
    setSaving(null)
    if (!res.success) setError(res.error ?? "Could not save.")
    else router.refresh()
    return res.success
  }

  return (
    <li className="rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-bold text-slate-400">{report.referenceNo} · submitted {shortDate(report.createdAt)}</p>
          <p className="text-sm font-bold text-slate-900">
            {report.picName} <span className="font-normal text-slate-500">· {kpiPurposeLabel(report.purpose)}</span>
          </p>
          <p className="text-xs text-slate-600">{report.place} · {shortDate(report.activityDate)}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusPill status={report.status} />
          <button
            type="button"
            disabled={!!saving}
            onClick={() => run("status", () => setKpiStatus({ id: report.id, status: report.status === "DONE" ? "PENDING" : "DONE" }))}
            className={`rounded-lg border px-2.5 py-1 text-[11px] font-bold ${report.status === "DONE" ? "border-slate-200 text-slate-600 hover:bg-slate-50" : "border-emerald-300 bg-emerald-600 text-white hover:bg-emerald-700"} disabled:opacity-50`}
          >
            {saving === "status" ? <Loader2 className="h-3 w-3 animate-spin" /> : report.status === "DONE" ? "Reopen (PENDING)" : "Mark DONE"}
          </button>
        </div>
      </div>

      <p className="mt-2 whitespace-pre-line rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">{report.note}</p>

      {report.attachments.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {report.attachments.map((a) => (
            <a key={a.id} href={`/api/business-development/kpi/attachments/${a.id}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
              <Paperclip className="h-3 w-3" /> {a.fileName}
            </a>
          ))}
        </div>
      )}

      <div className="mt-3 grid gap-3 md:grid-cols-[auto_1fr]">
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Rating (saves on click)</p>
          <div className="mt-1 flex items-center gap-1" onMouseLeave={() => setHover(0)}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                aria-label={`Rate ${n} star${n === 1 ? "" : "s"}`}
                disabled={!!saving}
                onMouseEnter={() => setHover(n)}
                onClick={async () => {
                  const prev = rating
                  setRating(n)
                  const ok = await run("rating", () => rateKpiReport({ id: report.id, rating: n }))
                  if (!ok) setRating(prev)
                }}
                className="p-0.5"
              >
                <Star className={`h-6 w-6 transition ${n <= (hover || rating) ? "fill-amber-400 text-amber-400" : "text-slate-200"}`} />
              </button>
            ))}
            {saving === "rating" && <Loader2 className="ml-1 h-4 w-4 animate-spin text-slate-400" />}
          </div>
        </div>
        <div>
          <p className="text-[10px] font-bold uppercase text-slate-400">Evaluator Remarks</p>
          <textarea
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            maxLength={2000}
            rows={2}
            data-keep-case
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-xs"
            placeholder="Feedback for the PIC"
            aria-label="Evaluator remarks"
          />
          <div className="mt-1 flex items-center justify-between">
            <button type="button" onClick={() => onPreview(report)} className="inline-flex items-center gap-1 text-xs font-bold text-teal-700 hover:underline">
              <FileText className="h-3.5 w-3.5" /> View Evaluation Letter
            </button>
            <button
              type="button"
              disabled={!remarksDirty || !!saving}
              onClick={() => run("remarks", () => saveKpiRemarks({ id: report.id, remarks }))}
              className="rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-white disabled:opacity-40"
            >
              {saving === "remarks" ? "Saving…" : "Save Remarks"}
            </button>
          </div>
        </div>
      </div>
      {report.evaluatedByName && <p className="mt-2 text-[10px] text-slate-400">Last evaluated by {report.evaluatedByName}</p>}
      {error && <p className="mt-2 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700">{error}</p>}
    </li>
  )
}

function LetterPreview({ report, onClose }: { report: KpiReportView; onClose: () => void }) {
  const src = `/api/business-development/kpi/${report.id}/pdf`
  const frame = useRef<HTMLIFrameElement>(null)
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true" aria-label="Evaluation letter" onClick={onClose}>
      <div className="flex h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
          <div>
            <p className="text-sm font-bold text-slate-900">{report.referenceNo} · Formal Evaluation Record</p>
            <p className="text-[11px] text-slate-500">{report.picName} · {kpiPurposeLabel(report.purpose)} · <StatusPill status={report.status} /></p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => frame.current?.contentWindow?.print()} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
            <a href={`${src}?download=1`} className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white">
              <Download className="h-3.5 w-3.5" /> Save as PDF
            </a>
            <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <iframe ref={frame} src={src} title="Evaluation letter" className="flex-1" />
      </div>
    </div>
  )
}
