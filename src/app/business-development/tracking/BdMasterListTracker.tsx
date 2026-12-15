"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Download,
  FileSpreadsheet,
  FileText,
  Hourglass,
  Loader2,
  Package,
  Search,
  Truck,
  Upload,
  X,
} from "lucide-react"
import {
  MASTER_LIST_SHEET,
  MASTER_LIST_SKUS,
  MASTER_LIST_YEAR,
  displayDate,
  monthKeyLabel,
  trackerRowStatus,
} from "@/lib/business-development/ops-shared"
import type { TrackerFilters, TrackerRow } from "@/lib/business-development/master-list-server"
import { parseMasterListSheet } from "@/lib/business-development/master-list-parse"
import {
  appendMasterListRows,
  cancelMasterListImport,
  commitMasterListImport,
  startMasterListImport,
} from "@/app/actions/bd-master-list"
import { getMasterListRowLinks, type LinkedFile } from "@/app/actions/bd-tracker"

const fmt = (n: number) => n.toLocaleString("en-MY")
const CHUNK = 1000

type Props = {
  importInfo: { fileName: string; rowCount: number; importedByName: string; committedAt: string | null } | null
  rows: TrackerRow[]
  summary: { total: number; issuedSo: number; delivered: number; pending: number }
  filtered: number
  page: number
  pageCount: number
  filters: TrackerFilters
  options: { customers: string[]; months: string[] }
  canImport: boolean
}

function skuLines(r: TrackerRow) {
  return MASTER_LIST_SKUS.map((s) => ({
    label: s.label,
    qty: r[s.qty] as number,
    price: r[s.price] as number | null,
  })).filter((l) => l.qty > 0)
}

export function BdMasterListTracker(props: Props) {
  const router = useRouter()
  const [isNavigating, startNavigation] = useTransition()
  const [search, setSearch] = useState(props.filters.q ?? "")
  const [selected, setSelected] = useState<TrackerRow | null>(null)

  const go = (patch: Partial<TrackerFilters>) => {
    const next: Record<string, string> = {}
    const merged = { ...props.filters, page: undefined, ...patch }
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "" && v !== "ALL") next[k] = String(v)
    startNavigation(() => router.push(`/business-development/tracking?${new URLSearchParams(next).toString()}`, { scroll: false }))
  }

  // Search as you type, a moment after the last key.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    const t = setTimeout(() => go({ q: search.trim() || undefined }), 400)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search])

  const exportQuery = new URLSearchParams(
    Object.entries(props.filters).filter(([k, v]) => k !== "page" && v) as [string, string][],
  ).toString()

  const cards = [
    { label: "Total PO / SO Rows", value: props.summary.total, hint: "Tracked across month, date & customer", icon: ClipboardList, tone: "text-slate-700 bg-slate-100" },
    { label: "Issued SOs (SOD)", value: props.summary.issuedSo, hint: "Rows with an SO number", icon: FileText, tone: "text-indigo-700 bg-indigo-50" },
    { label: "Delivered with DO", value: props.summary.delivered, hint: "DO number & DO date assigned by LNW", icon: CheckCircle2, tone: "text-emerald-700 bg-emerald-50" },
    { label: "Pending Delivery (DO = N/A)", value: props.summary.pending, hint: "Awaiting DO number / DO date", icon: Hourglass, tone: "text-amber-700 bg-amber-50" },
  ]

  return (
    <section className="mb-8 space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900">BD × SOD × LNW — PO / SO / DO Tracker</h2>
          <p className="text-xs text-slate-500">
            {props.importInfo
              ? `SharePoint Master List "${props.importInfo.fileName}" · ${fmt(props.importInfo.rowCount)} rows · imported by ${props.importInfo.importedByName}${props.importInfo.committedAt ? ` on ${new Date(props.importInfo.committedAt).toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })}` : ""}`
              : "No Master List imported yet. Import the SharePoint Excel Master List to fill this tracker."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <a
            href={`/api/business-development/tracker-export?${exportQuery}`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV
          </a>
          {props.canImport && <MasterListImportButton />}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((c) => {
          const Icon = c.icon
          return (
            <div key={c.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{c.label}</p>
                <span className={`rounded-lg p-1.5 ${c.tone}`}>
                  <Icon className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-slate-900">{fmt(c.value)}</p>
              <p className="text-[11px] text-slate-500">{c.hint}</p>
            </div>
          )
        })}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-7">
          <label className="relative lg:col-span-2">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search customer, SO number, PO ref, SKU code, state…"
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm"
            />
          </label>
          <input
            list="tracker-customers"
            defaultValue={props.filters.customer ?? ""}
            placeholder="All Customers"
            aria-label="Customer"
            onChange={(e) => {
              const v = e.target.value
              if (v === "" || props.options.customers.includes(v.toUpperCase())) go({ customer: v.toUpperCase() || undefined })
            }}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <datalist id="tracker-customers">
            {props.options.customers.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
          <select
            aria-label="Month"
            value={props.filters.month ?? ""}
            onChange={(e) => go({ month: e.target.value || undefined })}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="">All Months</option>
            {props.options.months.map((m) => (
              <option key={m} value={m}>
                {monthKeyLabel(m)}
              </option>
            ))}
          </select>
          <input
            type="date"
            aria-label="PO or DO date"
            title="PO / DO Date"
            value={props.filters.date ?? ""}
            onChange={(e) => go({ date: e.target.value || undefined })}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
          <select
            aria-label="SKU"
            value={props.filters.sku ?? ""}
            onChange={(e) => go({ sku: e.target.value || undefined })}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm"
          >
            <option value="">All SKUs</option>
            {MASTER_LIST_SKUS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Delivery status"
              value={props.filters.status ?? "ALL"}
              onChange={(e) => go({ status: e.target.value })}
              className="rounded-lg border border-slate-200 px-2 py-2 text-sm"
            >
              <option value="ALL">All Status</option>
              <option value="DELIVERED">Delivered with DO</option>
              <option value="PENDING">Pending Delivery / N/A</option>
            </select>
            <select
              aria-label="Method"
              value={props.filters.method ?? "ALL"}
              onChange={(e) => go({ method: e.target.value })}
              className="rounded-lg border border-slate-200 px-2 py-2 text-sm"
            >
              <option value="ALL">All Methods</option>
              <option value="PICKUP">Pickup</option>
              <option value="DELIVERY">Delivery</option>
            </select>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[1200px] text-left text-xs">
            <thead className="bg-slate-50 text-[10px] font-bold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2.5">Month</th>
                <th className="px-3 py-2.5">PO Ref</th>
                <th className="px-3 py-2.5">Customer Name</th>
                <th className="px-3 py-2.5">State</th>
                <th className="px-3 py-2.5">Code / SKU</th>
                <th className="px-3 py-2.5 text-right">Qty</th>
                <th className="px-3 py-2.5 text-right">Unit Price (RM)</th>
                <th className="px-3 py-2.5">SO Number</th>
                <th className="px-3 py-2.5">DO Number</th>
                <th className="px-3 py-2.5">DO Date</th>
                <th className="px-3 py-2.5">Method</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className={`divide-y divide-slate-100 ${isNavigating ? "opacity-50" : ""}`}>
              {props.rows.map((r) => {
                const lines = skuLines(r)
                const status = trackerRowStatus(r)
                return (
                  <tr key={r.id} onClick={() => setSelected(r)} className="cursor-pointer align-top hover:bg-teal-50/40">
                    <td className="px-3 py-2.5">
                      <span className="rounded-md bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">{monthKeyLabel(r.monthKey)}</span>
                    </td>
                    <td className="px-3 py-2.5 font-mono text-slate-800">{r.poNumber ?? "—"}</td>
                    <td className="max-w-[260px] px-3 py-2.5">
                      <p className="truncate font-semibold text-slate-900">{r.customerName}</p>
                      {r.stationName && <p className="truncate text-[11px] text-slate-500">{r.stationName}</p>}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{r.state ?? "—"}</td>
                    <td className="px-3 py-2.5">
                      <p className="font-mono font-semibold text-teal-700">{r.customerCode ?? "—"}</p>
                      {lines.map((l) => (
                        <p key={l.label} className="text-[11px] text-slate-500">{l.label}</p>
                      ))}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <p className="font-semibold text-slate-900">{fmt(r.totalQty)}</p>
                      {lines.length > 1 && lines.map((l) => (
                        <p key={l.label} className="text-[11px] text-slate-500">{fmt(l.qty)}</p>
                      ))}
                    </td>
                    <td className="px-3 py-2.5 text-right text-slate-700">
                      {lines.length === 0 && "—"}
                      {lines.map((l) => (
                        <p key={l.label} className={lines.length > 1 ? "text-[11px]" : ""}>
                          {l.price != null ? `RM${l.price.toFixed(2)}` : "—"}
                        </p>
                      ))}
                    </td>
                    <td className="px-3 py-2.5 font-mono font-semibold text-indigo-700">{r.soNumber ?? "N/A"}</td>
                    <td className="px-3 py-2.5 font-mono">
                      {r.doNumber ? <span className="font-semibold text-emerald-700">{r.doNumber}</span> : <span className="rounded bg-amber-50 px-1.5 py-0.5 font-bold text-amber-700">N/A</span>}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">{r.doNumber ? displayDate(r.doDate) : "N/A"}</td>
                    <td className="px-3 py-2.5">
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${r.method === "PICKUP" ? "bg-violet-50 text-violet-700" : "bg-sky-50 text-sky-700"}`}>
                        {r.method === "PICKUP" ? "Pickup" : "Delivery"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5">
                      <span className={`whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold ${status.className}`}>{status.label}</span>
                    </td>
                  </tr>
                )
              })}
              {props.rows.length === 0 && (
                <tr>
                  <td colSpan={12} className="px-3 py-10 text-center text-sm text-slate-400">
                    {props.importInfo ? "No rows match these filters." : "Import the Master List to see PO / SO / DO rows here."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
          <span>
            {fmt(props.filtered)} rows{props.filtered !== props.summary.total ? ` (filtered from ${fmt(props.summary.total)})` : ""}
            {isNavigating && <Loader2 className="ml-2 inline h-3.5 w-3.5 animate-spin" />}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={props.page <= 1}
              onClick={() => go({ page: props.page - 1 })}
              className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span>
              Page {props.page} of {props.pageCount}
            </span>
            <button
              type="button"
              disabled={props.page >= props.pageCount}
              onClick={() => go({ page: props.page + 1 })}
              className="rounded-lg border border-slate-200 p-1.5 disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {selected && <RowDrawer row={selected} onClose={() => setSelected(null)} />}
    </section>
  )
}

function RowDrawer({ row, onClose }: { row: TrackerRow; onClose: () => void }) {
  const [links, setLinks] = useState<{ files: LinkedFile[]; expedites: { referenceNo: string; status: string; createdAt: string }[] } | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    getMasterListRowLinks(row.id).then((res) => {
      if (!alive) return
      if (res.success) setLinks({ files: res.files, expedites: res.expedites })
      else setError(res.error)
    })
    return () => {
      alive = false
    }
  }, [row.id])

  const lines = skuLines(row)
  const status = trackerRowStatus(row)
  const steps = [
    { icon: FileText, title: "Purchase Order (BD)", done: true, lines: [`PO Ref: ${row.poNumber ?? "—"}`, `PO Date: ${displayDate(row.poDate)}`, `Month: ${monthKeyLabel(row.monthKey)}`] },
    { icon: ClipboardList, title: "Sales Order (SOD)", done: !!row.soNumber, lines: [`SO Number: ${row.soNumber ?? "N/A"}`, `SO Date: ${displayDate(row.soDate)}`] },
    {
      icon: Truck,
      title: "Delivery Order (LNW)",
      done: !!row.doNumber,
      lines: [
        `DO Number: ${row.doNumber ?? "N/A"}`,
        `DO Date: ${displayDate(row.doDate)}`,
        `Delivery Date: ${displayDate(row.deliveryDate)}`,
        `Delivered Qty: ${fmt(row.deliveredQty)} ctn · ${row.method === "PICKUP" ? "Pickup" : "Delivery"}`,
      ],
    },
    { icon: Package, title: "Invoice", done: !!row.invoiceNo, lines: [`Invoice No: ${row.invoiceNo ?? "N/A"}`] },
  ]

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/30" onClick={onClose} role="dialog" aria-modal="true" aria-label="PO timeline">
      <aside className="h-full w-full max-w-md overflow-y-auto bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700">PO → SO → DO Timeline</p>
            <h3 className="mt-1 text-lg font-bold text-slate-900">{row.customerName}</h3>
            {row.stationName && <p className="text-xs text-slate-500">{row.stationName}</p>}
            <p className="mt-1 text-xs text-slate-500">
              {row.customerCode ?? "—"} · {row.state ?? "—"} · {row.area ?? "—"} · {row.agent ?? "—"}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X className="h-4 w-4" />
          </button>
        </div>
        <span className={`mt-3 inline-block rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${status.className}`}>{status.label}</span>

        <ol className="mt-5 space-y-4">
          {steps.map((s) => {
            const Icon = s.icon
            return (
              <li key={s.title} className="flex gap-3">
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${s.done ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-400"}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <div>
                  <p className={`text-sm font-bold ${s.done ? "text-slate-900" : "text-slate-400"}`}>{s.title}</p>
                  {s.lines.map((l) => (
                    <p key={l} className="text-xs text-slate-600">{l}</p>
                  ))}
                </div>
              </li>
            )
          })}
        </ol>

        <div className="mt-6 rounded-xl border border-slate-200 p-3">
          <p className="text-[11px] font-bold uppercase text-slate-500">Items Ordered</p>
          {lines.length === 0 && <p className="mt-1 text-xs text-slate-400">No SKU quantities on this row.</p>}
          {lines.map((l) => (
            <p key={l.label} className="mt-1 flex justify-between text-xs">
              <span>{l.label}</span>
              <span className="font-semibold">
                {fmt(l.qty)} ctn{l.price != null ? ` × RM${l.price.toFixed(2)}` : ""}
              </span>
            </p>
          ))}
          <p className="mt-2 flex justify-between border-t border-slate-100 pt-2 text-xs font-bold">
            <span>Total</span>
            <span>
              {fmt(row.totalQty)} ctn{row.totalPrice ? ` · RM${fmt(row.totalPrice)}` : ""}
            </span>
          </p>
        </div>

        {(row.deliveryTo || row.reqDelivery || row.remarks) && (
          <div className="mt-4 space-y-1 text-xs text-slate-600">
            {row.deliveryTo && <p><span className="font-semibold text-slate-800">Deliver to:</span> {row.deliveryTo}</p>}
            {row.reqDelivery && <p><span className="font-semibold text-slate-800">Requested delivery:</span> {row.reqDelivery}</p>}
            {row.remarks && <p><span className="font-semibold text-slate-800">Remarks:</span> {row.remarks}</p>}
          </div>
        )}

        <div className="mt-6">
          <p className="text-[11px] font-bold uppercase text-slate-500">Linked Files</p>
          {!links && !error && <p className="mt-2 flex items-center gap-2 text-xs text-slate-400"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Looking for files…</p>}
          {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
          {links && links.files.length === 0 && <p className="mt-2 text-xs text-slate-400">No PO / SO / DO files submitted for this row yet.</p>}
          <ul className="mt-2 space-y-2">
            {links?.files.map((f) => (
              <li key={`${f.kind}-${f.id}`}>
                <a href={f.href} target="_blank" rel="noreferrer" className="flex items-start gap-2 rounded-lg border border-slate-200 p-2 text-xs hover:bg-slate-50">
                  <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">{f.docType}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-semibold text-slate-900">{f.fileName}</span>
                    <span className="block truncate text-[10px] text-slate-500">{f.detail}</span>
                  </span>
                  <Download className="ml-auto h-3.5 w-3.5 shrink-0 text-slate-400" />
                </a>
              </li>
            ))}
          </ul>
          {links && links.expedites.length > 0 && (
            <>
              <p className="mt-4 text-[11px] font-bold uppercase text-slate-500">Expedite Requests</p>
              <ul className="mt-1 space-y-1 text-xs text-slate-600">
                {links.expedites.map((e) => (
                  <li key={e.referenceNo}>
                    {e.referenceNo} · {e.status.replace(/_/g, " ")} · {new Date(e.createdAt).toLocaleDateString("en-GB")}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <p className="mt-6 text-[10px] text-slate-400">Master List sheet row {row.sheetRow}</p>
      </aside>
    </div>
  )
}

function MasterListImportButton() {
  const router = useRouter()
  const input = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const run = async (file: File) => {
    setError(null)
    setProgress("Reading the Excel file…")
    let importId: string | null = null
    try {
      const XLSX = await import("xlsx")
      const buffer = await file.arrayBuffer()
      const isCsv = /\.csv$/i.test(file.name)
      const wb = XLSX.read(buffer, { type: "array", cellDates: true, cellStyles: !isCsv, sheets: isCsv ? undefined : [MASTER_LIST_SHEET] })
      const sheetName = isCsv ? wb.SheetNames[0] : MASTER_LIST_SHEET
      const ws = wb.Sheets[sheetName]
      if (!ws) throw new Error(`Tab "${MASTER_LIST_SHEET}" was not found in this workbook.`)
      const parsed = parseMasterListSheet(XLSX, ws, MASTER_LIST_YEAR)
      if (parsed.rows.length === 0) throw new Error(parsed.warnings[0] || "No PO rows were found in the 2026 tab.")
      if (!window.confirm(`Import ${parsed.rows.length.toLocaleString("en-MY")} rows from tab ${sheetName}? This replaces the current ${MASTER_LIST_YEAR} Master List.${parsed.warnings.length ? `\n\nWarnings:\n${parsed.warnings.join("\n")}` : ""}`)) {
        setProgress(null)
        return
      }

      const started = await startMasterListImport({ fileName: file.name, year: MASTER_LIST_YEAR, sheetName })
      if (!started.success) throw new Error(started.error)
      importId = started.importId
      for (let i = 0; i < parsed.rows.length; i += CHUNK) {
        setProgress(`Uploading rows ${(i + 1).toLocaleString("en-MY")}–${Math.min(i + CHUNK, parsed.rows.length).toLocaleString("en-MY")} of ${parsed.rows.length.toLocaleString("en-MY")}…`)
        const res = await appendMasterListRows({ importId, rows: parsed.rows.slice(i, i + CHUNK) })
        if (!res.success) throw new Error(res.error)
      }
      setProgress("Finalising…")
      const done = await commitMasterListImport({ importId, expectedRows: parsed.rows.length })
      if (!done.success) {
        importId = null
        throw new Error(done.error)
      }
      setProgress(null)
      router.refresh()
    } catch (e) {
      if (importId) await cancelMasterListImport(importId).catch(() => undefined)
      setProgress(null)
      setError(e instanceof Error ? e.message : "Import failed.")
    } finally {
      if (input.current) input.current.value = ""
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <input
        ref={input}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void run(f)
        }}
      />
      <button
        type="button"
        disabled={!!progress}
        onClick={() => input.current?.click()}
        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
      >
        {progress ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSpreadsheet className="h-3.5 w-3.5" />}
        Import / Extract Excel Master List
      </button>
      {progress && <p className="text-[11px] text-slate-500">{progress}</p>}
      {error && (
        <p className="flex items-center gap-1 text-[11px] font-semibold text-rose-600">
          <Upload className="h-3 w-3" /> {error}
        </p>
      )}
    </div>
  )
}
