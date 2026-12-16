"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Download,
  FileSpreadsheet,
  Filter,
  Layers,
  Scale,
  Search,
  TableProperties,
} from "lucide-react"
import type { BalancingReportData } from "@/lib/warehouse/balancing-report-service"
import { WAREHOUSE_SKU_ORDER, WAREHOUSE_SKU_SPECS, formatStockQty } from "@/lib/warehouse/stockUnits"

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
]

const CATEGORY_OPTIONS = [
  { value: "ALL", label: "All Categories" },
  { value: "PRODUCTION_HANDOVER", label: "Production Handover (IN)" },
  { value: "PRODUCTION_TRANSFER", label: "Production Transfer (IN)" },
  { value: "CUSTOMER_RETURN_IN", label: "Customer Return (IN)" },
  { value: "SALES_DELIVERY_OUT", label: "Customer Delivery (OUT)" },
  { value: "COURIER_OUT", label: "Courier / E-Commerce (OUT)" },
  { value: "SELF_PICKUP_OUT", label: "Self Pickup (OUT)" },
  { value: "STAFF_PURCHASE_OUT", label: "Staff Purchase (OUT)" },
  { value: "QC_SAMPLE_OUT", label: "QC Sample (OUT)" },
  { value: "SPONSORSHIP_OUT", label: "Sponsorship / Event (OUT)" },
  { value: "REPLACEMENT_OUT", label: "Replacement (OUT)" },
  { value: "DAMAGE_WRITEOFF_OUT", label: "Damage / Write-Off (OUT)" },
  { value: "REVERSAL_IN", label: "Void Reversal (IN)" },
]

export function StockBalancingClient({
  report,
  filters,
}: {
  report: BalancingReportData
  filters: {
    month: number
    year: number
    sku: string
    batchSearch: string
    category: string
    search: string
  }
}) {
  const router = useRouter()
  const [month, setMonth] = useState(filters.month)
  const [year, setYear] = useState(filters.year)
  const [sku, setSku] = useState(filters.sku)
  const [batchSearch, setBatchSearch] = useState(filters.batchSearch)
  const [category, setCategory] = useState(filters.category)
  const [search, setSearch] = useState(filters.search)
  const [viewMode, setViewMode] = useState<"side-by-side" | "batch-summary">("side-by-side")

  const applyFilters = (overrides?: Partial<typeof filters>) => {
    const next = {
      month: overrides?.month ?? month,
      year: overrides?.year ?? year,
      sku: overrides?.sku ?? sku,
      batchSearch: overrides?.batchSearch ?? batchSearch,
      category: overrides?.category ?? category,
      search: overrides?.search ?? search,
    }
    const qs = new URLSearchParams()
    qs.set("month", String(next.month))
    qs.set("year", String(next.year))
    if (next.sku && next.sku !== "ALL") qs.set("sku", next.sku)
    if (next.batchSearch.trim()) qs.set("batch", next.batchSearch.trim())
    if (next.category && next.category !== "ALL") qs.set("category", next.category)
    if (next.search.trim()) qs.set("q", next.search.trim())
    router.push(`/forms/warehouse/reports/balancing?${qs.toString()}`)
  }

  const exportUrl = (() => {
    const qs = new URLSearchParams()
    qs.set("month", String(report.month))
    qs.set("year", String(report.year))
    if (sku && sku !== "ALL") qs.set("sku", sku)
    if (batchSearch.trim()) qs.set("batch", batchSearch.trim())
    return `/api/warehouse/reports/balancing/export?${qs.toString()}`
  })()

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 rounded-3xl p-6 text-white shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-[11px] font-black uppercase tracking-widest mb-2">
            <Scale className="w-3.5 h-3.5" /> Live Single Source of Truth
          </div>
          <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight">
            Stock Balancing &amp; Movement Ledger
          </h2>
          <p className="text-slate-300 text-xs sm:text-sm font-medium mt-1">
            Automated IN (Production Handover &amp; Returns) vs OUT (DO, GatePass, Courier, Pickup &amp; Non-SO) — exact Cartons + Loose Bottles.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <a
            href={exportUrl}
            className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-black uppercase tracking-wider shadow-sm transition"
          >
            <Download className="w-4 h-4" />
            Export Excel (REPORT BALANCING STOCK)
          </a>
          <Link
            href="/forms/warehouse/import"
            className="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-black uppercase tracking-wider transition"
          >
            <FileSpreadsheet className="w-4 h-4" />
            Excel Import
          </Link>
        </div>
      </div>

      {/* Filter Toolbar */}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          applyFilters()
        }}
        className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm grid grid-cols-2 md:grid-cols-6 gap-3 items-end"
      >
        <div>
          <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
            Month
          </label>
          <select
            value={month}
            onChange={(e) => {
              const m = Number(e.target.value)
              setMonth(m)
              applyFilters({ month: m })
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
          >
            {MONTH_NAMES.map((name, i) => (
              <option key={i + 1} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
            Year
          </label>
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
          />
        </div>

        <div>
          <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
            SKU
          </label>
          <select
            value={sku}
            onChange={(e) => {
              setSku(e.target.value)
              applyFilters({ sku: e.target.value })
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
          >
            <option value="ALL">All 4 SKUs</option>
            {WAREHOUSE_SKU_ORDER.map((id) => (
              <option key={id} value={id}>
                {WAREHOUSE_SKU_SPECS[id].shortLabel} ({WAREHOUSE_SKU_SPECS[id].displayLabel})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
            Category
          </label>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value)
              applyFilters({ category: e.target.value })
            }}
            className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-900"
          >
            {CATEGORY_OPTIONS.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-[10px] font-black uppercase tracking-wider text-slate-500 mb-1">
            Batch No / Search
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Batch, plate, remarks..."
              className="w-full rounded-xl border border-slate-300 bg-white pl-8 pr-3 py-2 text-xs font-semibold text-slate-900"
            />
          </div>
        </div>

        <button
          type="submit"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white px-4 py-2 text-xs font-black uppercase tracking-wider"
        >
          <Filter className="w-3.5 h-3.5" /> Apply
        </button>
      </form>

      {/* 4 SKU Balancing Cards (Opening + IN - OUT = Closing) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {report.skuSummaries.map((s) => (
          <div
            key={s.sku}
            className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <div>
                <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  {s.shortLabel}
                </span>
                <h3 className="text-sm font-black text-slate-900">{s.label}</h3>
              </div>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                {s.packSize} btl/ctn
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="bg-slate-50 rounded-xl p-2">
                <p className="text-[10px] font-bold uppercase text-slate-500">Opening</p>
                <p className="font-black text-slate-900 mt-0.5">{s.openingFormatted}</p>
              </div>
              <div className="bg-emerald-50 rounded-xl p-2">
                <p className="text-[10px] font-bold uppercase text-emerald-700">Total IN</p>
                <p className="font-black text-emerald-800 mt-0.5">+{s.inFormatted}</p>
              </div>
              <div className="bg-blue-50 rounded-xl p-2">
                <p className="text-[10px] font-bold uppercase text-blue-700">Total OUT</p>
                <p className="font-black text-blue-800 mt-0.5">-{s.outFormatted}</p>
              </div>
              <div className="bg-slate-900 rounded-xl p-2 text-white">
                <p className="text-[10px] font-bold uppercase text-emerald-300">Closing</p>
                <p className="font-black mt-0.5">{s.closingFormatted}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* View Toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setViewMode("side-by-side")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition ${
              viewMode === "side-by-side"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <TableProperties className="w-4 h-4" />
            Side-by-Side IN / OUT ({report.inMovements.length} IN · {report.outMovements.length} OUT)
          </button>
          <button
            type="button"
            onClick={() => setViewMode("batch-summary")}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition ${
              viewMode === "batch-summary"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Layers className="w-4 h-4" />
            Batch Balance Summary ({report.batchBalances.length} batches)
          </button>
        </div>

        <p className="text-xs font-bold text-slate-500">
          Period: {MONTH_NAMES[report.month - 1]} {report.year}
        </p>
      </div>

      {/* VIEW 1: Side-by-Side IN & OUT Ledger */}
      {viewMode === "side-by-side" && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {/* STOCK IN Table */}
          <div className="bg-white rounded-2xl border-2 border-emerald-200 shadow-sm overflow-hidden">
            <div className="bg-emerald-700 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowDownToLine className="w-4 h-4" />
                <h3 className="text-sm font-black uppercase tracking-wider">
                  Stock IN — Production &amp; Returns ({report.inMovements.length})
                </h3>
              </div>
              <span className="text-[11px] font-bold bg-emerald-800 px-2.5 py-0.5 rounded-full">
                STATUS: IN
              </span>
            </div>

            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-emerald-50 text-emerald-950 font-black uppercase sticky top-0 border-b border-emerald-200">
                  <tr>
                    <th className="px-3 py-2.5 text-left">Date</th>
                    <th className="px-3 py-2.5 text-left">Batch No</th>
                    <th className="px-3 py-2.5 text-left">SKU</th>
                    <th className="px-3 py-2.5 text-right">Qty</th>
                    <th className="px-3 py-2.5 text-left">Remarks / Ref</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.inMovements.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400 font-semibold">
                        No Stock IN entries recorded for {MONTH_NAMES[report.month - 1]} {report.year}.
                      </td>
                    </tr>
                  ) : (
                    report.inMovements.map((row) => (
                      <tr key={row.id} className="hover:bg-emerald-50/40">
                        <td className="px-3 py-2 font-mono font-bold text-slate-700 whitespace-nowrap">
                          {row.dateISO}
                        </td>
                        <td className="px-3 py-2 font-black text-slate-900 whitespace-nowrap">
                          <Link
                            href={`/forms/warehouse/inventory/batch/${encodeURIComponent(row.batchNumber)}?sku=${row.sku}`}
                            className="hover:text-emerald-700 hover:underline"
                          >
                            {row.batchNumber}
                          </Link>
                        </td>
                        <td className="px-3 py-2 font-bold text-slate-600 whitespace-nowrap">
                          {WAREHOUSE_SKU_SPECS[row.sku as keyof typeof WAREHOUSE_SKU_SPECS]?.shortLabel || row.sku}
                        </td>
                        <td className="px-3 py-2 text-right font-black text-emerald-700 whitespace-nowrap">
                          +{row.formattedQty}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          <div className="font-semibold">{row.remarks}</div>
                          <div className="text-[10px] text-slate-400">
                            {row.categoryLabel}
                            {row.sourceReferenceNo ? ` · ${row.sourceReferenceNo}` : ""}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* STOCK OUT Table */}
          <div className="bg-white rounded-2xl border-2 border-blue-200 shadow-sm overflow-hidden">
            <div className="bg-blue-800 text-white px-5 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowUpFromLine className="w-4 h-4" />
                <h3 className="text-sm font-black uppercase tracking-wider">
                  Stock OUT — Dispatches &amp; Releases ({report.outMovements.length})
                </h3>
              </div>
              <span className="text-[11px] font-bold bg-blue-900 px-2.5 py-0.5 rounded-full">
                STATUS: OUT
              </span>
            </div>

            <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-blue-50 text-blue-950 font-black uppercase sticky top-0 border-b border-blue-200">
                  <tr>
                    <th className="px-3 py-2.5 text-left">Date</th>
                    <th className="px-3 py-2.5 text-left">Batch / SKU</th>
                    <th className="px-3 py-2.5 text-right">Qty</th>
                    <th className="px-3 py-2.5 text-left">Plate / Type</th>
                    <th className="px-3 py-2.5 text-left">Customer / Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.outMovements.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-10 text-center text-slate-400 font-semibold">
                        No Stock OUT entries recorded for {MONTH_NAMES[report.month - 1]} {report.year}.
                      </td>
                    </tr>
                  ) : (
                    report.outMovements.map((row) => (
                      <tr key={row.id} className="hover:bg-blue-50/40">
                        <td className="px-3 py-2 font-mono font-bold text-slate-700 whitespace-nowrap">
                          {row.dateISO}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <Link
                            href={`/forms/warehouse/inventory/batch/${encodeURIComponent(row.batchNumber)}?sku=${row.sku}`}
                            className="font-black text-slate-900 hover:text-blue-700 hover:underline block"
                          >
                            {row.batchNumber}
                          </Link>
                          <span className="text-[10px] font-bold text-slate-500">
                            {WAREHOUSE_SKU_SPECS[row.sku as keyof typeof WAREHOUSE_SKU_SPECS]?.shortLabel || row.sku}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-black text-blue-700 whitespace-nowrap">
                          -{row.formattedQty}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="font-mono font-bold text-slate-800">{row.vehicleNo || "—"}</div>
                          <span className="text-[10px] font-black uppercase text-indigo-600">
                            {row.deliveryType || "DELIVERY"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          <div className="font-semibold">{row.remarks}</div>
                          <div className="text-[10px] text-slate-400">
                            {row.categoryLabel}
                            {row.sourceReferenceNo ? ` · ${row.sourceReferenceNo}` : ""}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: Detailed Batch Balance Summary */}
      {viewMode === "batch-summary" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-900 text-white font-black uppercase">
              <tr>
                <th className="px-4 py-3 text-left">SKU</th>
                <th className="px-4 py-3 text-left">Batch No</th>
                <th className="px-4 py-3 text-center">Prod Date</th>
                <th className="px-4 py-3 text-right">Opening</th>
                <th className="px-4 py-3 text-right">Prod IN</th>
                <th className="px-4 py-3 text-right">Return IN</th>
                <th className="px-4 py-3 text-right">Sales/Courier OUT</th>
                <th className="px-4 py-3 text-right">Non-SO OUT</th>
                <th className="px-4 py-3 text-right">Closing Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {report.batchBalances.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-12 text-center text-slate-400 font-semibold">
                    No batch balances found for {MONTH_NAMES[report.month - 1]} {report.year}.
                  </td>
                </tr>
              ) : (
                report.batchBalances.map((b) => (
                  <tr key={`${b.sku}|${b.batchNumber}`} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-bold text-slate-700 whitespace-nowrap">{b.skuLabel}</td>
                    <td className="px-4 py-2.5 font-black text-slate-900 whitespace-nowrap">
                      <Link
                        href={`/forms/warehouse/inventory/batch/${encodeURIComponent(b.batchNumber)}?sku=${b.sku}`}
                        className="hover:text-blue-700 hover:underline"
                      >
                        {b.batchNumber}
                      </Link>
                    </td>
                    <td className="px-4 py-2.5 text-center font-mono text-slate-500">
                      {b.productionDate}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-slate-700 whitespace-nowrap">
                      {b.openingFormatted}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-emerald-700 whitespace-nowrap">
                      {b.productionInBottles > 0 ? `+${formatStockQty(b.sku, b.productionInBottles)}` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-amber-700 whitespace-nowrap">
                      {b.returnInBottles > 0 ? `+${formatStockQty(b.sku, b.returnInBottles)}` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-blue-700 whitespace-nowrap">
                      {b.salesOutBottles > 0 ? `-${formatStockQty(b.sku, b.salesOutBottles)}` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-bold text-rose-700 whitespace-nowrap">
                      {b.nonSoOutBottles > 0 ? `-${formatStockQty(b.sku, b.nonSoOutBottles)}` : "—"}
                    </td>
                    <td className="px-4 py-2.5 text-right font-black text-slate-950 whitespace-nowrap">
                      {b.closingFormatted}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
