"use client"

import { useState } from "react"
import { Check, ChevronDown, FileText, Loader2, RotateCcw, Search, X, XCircle } from "lucide-react"
import { describeBdStatus, type BdStage } from "@/lib/business-development/constants"

export const bdInputClass =
  "w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-500 focus:ring-2 focus:ring-teal-100 disabled:bg-slate-50 disabled:text-slate-500"
export const bdPrimaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-700 disabled:opacity-60"
export const bdSecondaryButtonClass =
  "inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"

export function formatRm(value: number): string {
  const amount = Math.abs(value).toLocaleString("en-MY", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `${value < 0 ? "-" : ""}RM ${amount}`
}

export type BdNotice = { tone: "ok" | "error"; text: string }

export function NoticeBar({ notice, onClose }: { notice: BdNotice | null; onClose: () => void }) {
  if (!notice) return null
  return (
    <div
      role="status"
      className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm font-medium ${
        notice.tone === "ok"
          ? "border-emerald-200 bg-emerald-50 text-emerald-900"
          : "border-rose-200 bg-rose-50 text-rose-900"
      }`}
    >
      <span className="whitespace-pre-line">{notice.text}</span>
      <button type="button" onClick={onClose} aria-label="Dismiss" className="shrink-0 opacity-60 hover:opacity-100">
        <X className="h-4 w-4" />
      </button>
    </div>
  )
}

export function Field({
  label,
  required,
  className = "",
  children,
}: {
  label: string
  required?: boolean
  className?: string
  children: React.ReactNode
}) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-xs font-semibold text-slate-600">
        {label}
        {required && <span className="text-rose-500"> *</span>}
      </span>
      {children}
    </label>
  )
}

export type RequestTab = "ACTION" | "MINE" | "ALL"

export function RequestToolbar({
  tab,
  onTab,
  counts,
  search,
  onSearch,
  searchPlaceholder = "Search reference, name or event",
  children,
}: {
  tab: RequestTab
  onTab: (tab: RequestTab) => void
  /** A tab without a count is not shown. */
  counts: Record<RequestTab, number | undefined>
  search: string
  onSearch: (value: string) => void
  searchPlaceholder?: string
  children?: React.ReactNode
}) {
  const tabs: Array<{ id: RequestTab; label: string }> = [
    { id: "ACTION", label: "Needs my action" },
    { id: "MINE", label: "My requests" },
    { id: "ALL", label: "All" },
  ]
  return (
    <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
      <div className="inline-flex self-start rounded-xl bg-slate-100 p-1">
        {tabs.filter((t) => counts[t.id] !== undefined).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTab(t.id)}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
              tab === t.id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            {t.label}
            <span
              className={`ml-1.5 rounded-full px-1.5 py-0.5 text-xs ${
                t.id === "ACTION" && counts.ACTION ? "bg-amber-100 text-amber-800" : "text-slate-400"
              }`}
            >
              {counts[t.id]}
            </span>
          </button>
        ))}
      </div>
      <div className="relative flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={searchPlaceholder}
          aria-label="Search requests"
          className={`${bdInputClass} pl-9`}
        />
      </div>
      {children}
    </div>
  )
}

export type RequestLog = { id: string; action: string; actorName: string; remarks: string | null; at: string }

const ACTION_LABELS: Record<string, string> = {
  SUBMIT: "Submitted",
  RESUBMIT: "Edited and resubmitted",
  APPROVE: "Approved",
  REJECT: "Rejected",
  RETURN_FOR_AMENDMENT: "Returned to edit",
  PAY: "Paid",
}

export type ApprovalAction = "APPROVE" | "REJECT" | "RETURN_FOR_AMENDMENT"

/** One request: a single line until opened, then details, receipts and history. */
export function RequestRow({
  referenceNo,
  title,
  meta,
  amount,
  amountHint,
  status,
  stages,
  reason,
  pdfHref,
  logs,
  busy,
  onAct,
  approveLabel = "Approve",
  actions,
  children,
}: {
  referenceNo: string
  title: string
  meta: string
  amount: number
  amountHint?: string
  status: string
  stages: BdStage[]
  reason?: string | null
  /** Left out for requests that have no printed form. */
  pdfHref?: string
  logs: RequestLog[]
  busy: boolean
  /** Given only when the current user is the one this request is waiting for. */
  onAct?: (action: ApprovalAction, remarks: string) => void
  approveLabel?: string
  actions?: React.ReactNode
  children: React.ReactNode
}) {
  const [open, setOpen] = useState(false)
  const [asking, setAsking] = useState<"REJECT" | "RETURN_FOR_AMENDMENT" | null>(null)
  const [remarks, setRemarks] = useState("")
  const badge = describeBdStatus(status, stages)

  return (
    <li className="px-4 py-3">
      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${open ? "" : "-rotate-90"}`} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="truncate text-sm font-semibold uppercase text-slate-900">{title}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${badge.badgeClass}`}>{badge.label}</span>
            </span>
            <span className="mt-0.5 block truncate text-xs uppercase text-slate-500">
              {referenceNo} · {meta}
            </span>
          </span>
          <span className="shrink-0 text-right">
            <span className="block text-sm font-semibold tabular-nums text-slate-900">{formatRm(amount)}</span>
            {amountHint && <span className="block text-xs text-slate-400">{amountHint}</span>}
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-2 pl-7 md:pl-0">
          {actions}
          {onAct && !asking && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => onAct("APPROVE", "")}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />} {approveLabel}
              </button>
              <button type="button" disabled={busy} onClick={() => setAsking("RETURN_FOR_AMENDMENT")} className={bdSecondaryButtonClass}>
                <RotateCcw className="h-4 w-4" /> Return
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setAsking("REJECT")}
                className={`${bdSecondaryButtonClass} text-rose-600 hover:bg-rose-50`}
              >
                <XCircle className="h-4 w-4" /> Reject
              </button>
            </>
          )}
          {pdfHref && (
            <a href={pdfHref} target="_blank" rel="noreferrer" className={bdSecondaryButtonClass}>
              <FileText className="h-4 w-4" /> PDF
            </a>
          )}
        </div>
      </div>

      {onAct && asking && (
        <form
          className="ml-7 mt-3 flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault()
            if (remarks.trim()) onAct(asking, remarks)
          }}
        >
          <input
            autoFocus
            required
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder={asking === "REJECT" ? "Why is this rejected?" : "What needs to be changed?"}
            className={bdInputClass}
          />
          <button
            type="submit"
            disabled={busy}
            className={`shrink-0 rounded-xl px-4 py-2 text-sm font-semibold text-white disabled:opacity-60 ${
              asking === "REJECT" ? "bg-rose-600 hover:bg-rose-700" : "bg-blue-600 hover:bg-blue-700"
            }`}
          >
            {asking === "REJECT" ? "Reject request" : "Return to edit"}
          </button>
          <button type="button" onClick={() => setAsking(null)} className={bdSecondaryButtonClass}>
            Cancel
          </button>
        </form>
      )}

      {reason && (
        <p
          className={`ml-7 mt-2 rounded-lg px-3 py-2 text-sm uppercase ${
            status === "REJECTED" ? "bg-rose-50 text-rose-800" : "bg-blue-50 text-blue-800"
          }`}
        >
          {reason}
        </p>
      )}

      {open && (
        <div className="ml-7 mt-3 grid gap-5 border-t border-slate-100 pt-4 lg:grid-cols-[1fr_280px]">
          <div className="min-w-0 space-y-4">{children}</div>
          <div>
            <h4 className="text-xs font-semibold text-slate-500">History</h4>
            <ol className="mt-2 space-y-2.5 border-l border-slate-200 pl-3">
              {logs.map((log) => (
                <li key={log.id} className="text-xs text-slate-500">
                  <span className="font-semibold text-slate-800">{ACTION_LABELS[log.action] || log.action}</span> by{" "}
                  <span className="uppercase">{log.actorName}</span>
                  <span className="block">{log.at}</span>
                  {log.remarks && log.action !== "SUBMIT" && log.action !== "RESUBMIT" && (
                    <span className="block uppercase text-slate-600">{log.remarks}</span>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
    </li>
  )
}

export function FormDialog({
  title,
  onClose,
  onSubmit,
  footer,
  children,
}: {
  title: string
  onClose: () => void
  onSubmit: () => void
  footer: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onSubmit={(e) => {
          e.preventDefault()
          onSubmit()
        }}
        className="flex max-h-[94vh] w-full max-w-3xl flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">{children}</div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-5 py-4">{footer}</div>
      </form>
    </div>
  )
}
