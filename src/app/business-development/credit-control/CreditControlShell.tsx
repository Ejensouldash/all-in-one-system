"use client"

import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { useTransition } from "react"
import { BarChart3, CalendarDays, HandCoins, Loader2, ShieldCheck, Table2 } from "lucide-react"
import { formatDay, formatRM } from "@/lib/business-development/debtor-aging-shared"
import type { SnapshotSummary } from "@/lib/business-development/debtor-aging-server"
import { AgingUploadButton } from "./AgingUploadButton"

export type CreditControlTab = "listing" | "analysis" | "collection"

const TAB_META: { id: CreditControlTab; label: string; icon: typeof Table2 }[] = [
  { id: "listing", label: "Debtors Listing", icon: Table2 },
  { id: "analysis", label: "Aging & Area Analysis", icon: BarChart3 },
  { id: "collection", label: "Weekly Collection", icon: HandCoins },
]

export function CreditControlShell(props: {
  tab: CreditControlTab
  snapshots: SnapshotSummary[]
  current: SnapshotSummary | null
  isLatest: boolean
  children: React.ReactNode
}) {
  const router = useRouter()
  const params = useSearchParams()
  const [pending, start] = useTransition()

  const hrefFor = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params?.toString() || "")
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") next.delete(k)
      else next.set(k, v)
    }
    const qs = next.toString()
    return `/business-development/credit-control${qs ? `?${qs}` : ""}`
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
            Business Development • Credit Control
          </p>
          <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">Credit Control &amp; Debtors Aging</h1>
          <p className="mt-1 text-sm text-slate-500">
            {props.current ? (
              <>
                Week of <span className="font-semibold text-slate-700">{formatDay(props.current.statementDate)}</span>
                {" · "}
                {props.current.rowCount.toLocaleString("en-MY")} customers · Total outstanding{" "}
                <span className="font-semibold text-slate-700">{formatRM(props.current.totals?.balance)}</span>
                {" · "}uploaded by {props.current.importedByName}
              </>
            ) : (
              "Upload the weekly Debtors Aging Excel. The green tab is imported; red tabs (older weeks) are skipped."
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {props.snapshots.length > 0 && (
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-xs">
              {pending ? <Loader2 className="h-4 w-4 animate-spin text-teal-600" /> : <CalendarDays className="h-4 w-4 text-slate-400" />}
              <span className="text-xs font-bold text-slate-500">Week</span>
              <select
                value={props.current?.id ?? ""}
                onChange={(e) => {
                  const id = e.target.value
                  start(() => router.push(hrefFor({ week: id === props.snapshots[0]?.id ? null : id, page: null, a: null, b: null })))
                }}
                className="bg-transparent text-sm font-bold text-slate-900 outline-none"
              >
                {props.snapshots.map((s, i) => (
                  <option key={s.id} value={s.id}>
                    {formatDay(s.statementDate)}
                    {i === 0 ? " — latest (green)" : s.source === "BACKFILL" ? " — history" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          <AgingUploadButton latestDate={props.snapshots[0]?.statementDate ?? null} />
        </div>
      </header>

      {props.current && !props.isLatest && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-800">
          <ShieldCheck className="h-4 w-4" />
          You are viewing an older week ({formatDay(props.current.statementDate)}). Figures are as they were that week.
          <Link href={hrefFor({ week: null, page: null })} className="ml-auto underline">
            Back to latest week
          </Link>
        </div>
      )}

      {props.current && (
        <nav className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
          {TAB_META.map((t) => {
            const Icon = t.icon
            const active = props.tab === t.id
            return (
              <Link
                key={t.id}
                href={hrefFor({ tab: t.id === "listing" ? null : t.id, page: null })}
                scroll={false}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-black transition ${
                  active ? "bg-slate-950 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 hover:text-slate-950"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </Link>
            )
          })}
        </nav>
      )}

      {props.current ? (
        props.children
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
          <Table2 className="mx-auto h-10 w-10 text-slate-300" />
          <h2 className="mt-3 text-lg font-bold text-slate-900">No Debtors Aging uploaded yet</h2>
          <p className="mx-auto mt-1 max-w-lg text-sm text-slate-500">
            Click <span className="font-semibold">Upload Weekly Aging</span> and choose the DEBTORS AGING Excel. The system finds the green tab,
            checks the figures, and shows a preview before anything is saved.
          </p>
        </div>
      )}
    </div>
  )
}
