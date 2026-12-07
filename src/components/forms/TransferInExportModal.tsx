"use client"

import { useState, useEffect, useMemo } from "react"
import {
  FileSpreadsheet,
  Truck,
  Calendar,
  CalendarDays,
  Clock,
  X,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Search,
  Layers,
  Filter,
} from "lucide-react"
import { getISOWeeksForYear, getCurrentISOWeek } from "@/lib/analytics/isoWeek"
import type {
  TransferInCategoryFilter,
  TransferInDateMode,
  TransferInShiftFilter,
  TransferInSourceFilter,
} from "@/lib/analytics/transferInLog"

interface TransferInExportModalProps {
  isOpen: boolean
  onClose: () => void
  defaultFrom?: string
  defaultTo?: string
}

const CATEGORY_OPTIONS: Array<{ id: TransferInCategoryFilter; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "BOTTLE", label: "Bottle" },
  { id: "BOX", label: "Box" },
  { id: "CAP", label: "Cap" },
  { id: "LABEL", label: "Label" },
  { id: "OTHERS", label: "Others" },
]

const SOURCE_OPTIONS: Array<{ id: TransferInSourceFilter; label: string }> = [
  { id: "ALL", label: "All Sources (Manual + System)" },
  { id: "MANUAL", label: "Manual Entry Only" },
  { id: "DRM", label: "Warehouse DRM (DO - WH...)" },
  { id: "WITHDRAWAL", label: "Ambil Bahan (DO - WD...)" },
]

const SHIFT_OPTIONS: Array<{ id: TransferInShiftFilter; label: string }> = [
  { id: "ALL", label: "All" },
  { id: "AM", label: "AM" },
  { id: "PM", label: "PM" },
]

function formatLocalYmd(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, "0")
  const d = String(date.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

export function TransferInExportModal({
  isOpen,
  onClose,
  defaultFrom,
  defaultTo,
}: TransferInExportModalProps) {
  const current = useMemo(() => getCurrentISOWeek(), [])
  const todayStr = useMemo(() => formatLocalYmd(new Date()), [])

  const yearOptions = useMemo(() => {
    const base = [2024, 2025, 2026, 2027, 2028]
    if (!base.includes(current.year)) base.push(current.year)
    return base.sort((a, b) => a - b)
  }, [current.year])

  const [dateMode, setDateMode] = useState<TransferInDateMode>("ISO_WEEK")
  const [selectedYear, setSelectedYear] = useState<number>(current.year)
  const [selectedWeek, setSelectedWeek] = useState<number>(current.week)

  const fallbackFrom = useMemo(() => {
    const d = new Date()
    d.setDate(d.getDate() - 6)
    return formatLocalYmd(d)
  }, [])
  const [customFromOverride, setCustomFromOverride] = useState<string | null>(null)
  const [customToOverride, setCustomToOverride] = useState<string | null>(null)
  const customFrom = customFromOverride ?? defaultFrom ?? fallbackFrom
  const customTo = customToOverride ?? defaultTo ?? todayStr

  const [selectedCategory, setSelectedCategory] = useState<TransferInCategoryFilter>("ALL")
  const [selectedSource, setSelectedSource] = useState<TransferInSourceFilter>("ALL")
  const [selectedShift, setSelectedShift] = useState<TransferInShiftFilter>("ALL")
  const [searchText, setSearchText] = useState<string>("")

  const [isExporting, setIsExporting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const availableWeeks = useMemo(
    () => getISOWeeksForYear(selectedYear),
    [selectedYear]
  )
  const effectiveWeek = Math.min(selectedWeek, availableWeeks.length || 1)

  const handleClose = () => {
    setError(null)
    setSuccess(null)
    onClose()
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen && !isExporting) {
        setError(null)
        setSuccess(null)
        onClose()
      }
    }
    if (isOpen) {
      document.addEventListener("keydown", handleKeyDown)
    }
    return () => document.removeEventListener("keydown", handleKeyDown)
  }, [isOpen, isExporting, onClose])

  if (!isOpen) return null

  const selectedWeekObj = availableWeeks.find(w => w.week === effectiveWeek)

  const handleYearChange = (nextYear: number) => {
    setSelectedYear(nextYear)
    const maxWeeks = getISOWeeksForYear(nextYear).length || 52
    if (selectedWeek > maxWeeks) {
      setSelectedWeek(maxWeeks)
    }
  }

  const handleSelectThisWeek = () => {
    setSelectedYear(current.year)
    setSelectedWeek(current.week)
  }

  const handleSelectLastWeek = () => {
    if (current.week > 1) {
      setSelectedYear(current.year)
      setSelectedWeek(current.week - 1)
    } else {
      const prevYear = current.year - 1
      setSelectedYear(prevYear)
      const prevYearWeeks = getISOWeeksForYear(prevYear)
      setSelectedWeek(prevYearWeeks.length || 52)
    }
  }

  const handleApplyPreset = (preset: "TODAY" | "LAST_7" | "THIS_MONTH" | "LAST_30") => {
    const now = new Date()
    const today = formatLocalYmd(now)
    let fromDate = today

    if (preset === "LAST_7") {
      const d = new Date(now)
      d.setDate(d.getDate() - 6)
      fromDate = formatLocalYmd(d)
    } else if (preset === "THIS_MONTH") {
      const first = new Date(now.getFullYear(), now.getMonth(), 1)
      fromDate = formatLocalYmd(first)
    } else if (preset === "LAST_30") {
      const d = new Date(now)
      d.setDate(d.getDate() - 29)
      fromDate = formatLocalYmd(d)
    }

    setCustomFromOverride(fromDate)
    setCustomToOverride(today)
  }

  const handleExportExcel = async () => {
    if (isExporting) return
    setIsExporting(true)
    setError(null)
    setSuccess(null)

    try {
      const payload: Record<string, unknown> = {
        dateMode,
        category: selectedCategory,
        source: selectedSource,
        shift: selectedShift,
        search: searchText.trim(),
      }

      if (dateMode === "CUSTOM") {
        if (!customFrom || !customTo) {
          throw new Error("Please specify both From and To dates.")
        }
        payload.from = customFrom
        payload.to = customTo
      } else {
        payload.year = selectedYear
        payload.week = effectiveWeek
      }

      const res = await fetch("/api/analytics/transfer-in-export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || `Failed to export Transfer In Log (${res.status})`)
      }

      const blob = await res.blob()
      const disposition = res.headers.get("Content-Disposition") || ""
      const match = /filename="([^"]+)"/.exec(disposition)
      const fallbackName =
        dateMode === "CUSTOM"
          ? `BubblesO2_Transfer_In_Log_${customFrom}_to_${customTo}.xlsx`
          : `BubblesO2_Transfer_In_Log_${selectedYear}_W${String(effectiveWeek).padStart(2, "0")}.xlsx`
      const fileName = match?.[1] || fallbackName

      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)

      setSuccess(`Downloaded ${fileName}`)
      setTimeout(() => {
        setSuccess(null)
        onClose()
      }, 1400)
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to download Transfer In Log Excel."
      setError(message)
    } finally {
      setIsExporting(false)
    }
  }

  const includedTabsHint =
    selectedCategory === "ALL"
      ? "Summary Dashboard, DO Summary, All Transfer In Log + Bottle, Box, Cap, Label & Others tabs"
      : `Summary Dashboard, DO Summary, All Transfer In Log + ${
          CATEGORY_OPTIONS.find(c => c.id === selectedCategory)?.label || selectedCategory
        } tab`

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transfer-in-export-title"
      >
        {/* Header */}
        <div className="px-6 py-4 bg-emerald-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-emerald-800 rounded-xl">
              <Truck className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <h2
                id="transfer-in-export-title"
                className="text-base font-black uppercase tracking-tight"
              >
                Transfer In Log Export
              </h2>
              <p className="text-[11px] text-emerald-200 font-medium">
                Multi-sheet Delivery Order Excel by ISO week or custom date range
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={isExporting}
            className="text-emerald-300 hover:text-white transition-colors p-1 rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Date Mode Tab Switcher */}
        <div className="bg-slate-100 p-1.5 border-b border-slate-200 flex gap-1">
          <button
            type="button"
            onClick={() => setDateMode("ISO_WEEK")}
            disabled={isExporting}
            className={`flex-1 text-xs font-bold uppercase tracking-wider py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              dateMode === "ISO_WEEK"
                ? "bg-white text-emerald-800 shadow-xs border border-slate-200"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Clock className="w-3.5 h-3.5 text-emerald-600" />
            <span>By ISO Week</span>
          </button>

          <button
            type="button"
            onClick={() => setDateMode("CUSTOM")}
            disabled={isExporting}
            className={`flex-1 text-xs font-bold uppercase tracking-wider py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              dateMode === "CUSTOM"
                ? "bg-white text-emerald-800 shadow-xs border border-slate-200"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5 text-emerald-600" />
            <span>By Custom Date Range</span>
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 text-slate-800 max-h-[75vh] overflow-y-auto">
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-xs font-semibold">
              <AlertCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-semibold">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* 1. Period Selection */}
          {dateMode === "ISO_WEEK" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Year
                  </label>
                  <select
                    value={selectedYear}
                    onChange={e => handleYearChange(Number(e.target.value))}
                    disabled={isExporting}
                    className="w-full text-xs font-bold bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {yearOptions.map(y => (
                      <option key={y} value={y}>
                        {y} {y === current.year ? "(Current Year)" : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSelectThisWeek}
                    disabled={isExporting}
                    className="flex-1 text-[11px] font-bold uppercase py-2 px-2.5 rounded-lg border border-slate-300 hover:bg-emerald-50 hover:border-emerald-500 hover:text-emerald-800 transition-colors text-center text-slate-700 cursor-pointer"
                  >
                    This Week
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectLastWeek}
                    disabled={isExporting}
                    className="flex-1 text-[11px] font-bold uppercase py-2 px-2.5 rounded-lg border border-slate-300 hover:bg-emerald-50 hover:border-emerald-500 hover:text-emerald-800 transition-colors text-center text-slate-700 cursor-pointer"
                  >
                    Last Week
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                    <span>ISO 8601 Week</span>
                  </label>
                  {selectedWeekObj && (
                    <span className="text-[11px] font-semibold text-emerald-700">
                      {selectedWeekObj.rangeLabel}
                    </span>
                  )}
                </div>
                <select
                  value={effectiveWeek}
                  onChange={e => setSelectedWeek(Number(e.target.value))}
                  disabled={isExporting}
                  className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {availableWeeks.map(w => (
                    <option key={w.week} value={w.week}>
                      {w.label} ({w.rangeLabel}) {w.isCurrent ? "★ This Week" : ""}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    From Date
                  </label>
                  <input
                    type="date"
                    value={customFrom}
                    max={customTo || undefined}
                    onChange={e => setCustomFromOverride(e.target.value)}
                    disabled={isExporting}
                    className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    To Date
                  </label>
                  <input
                    type="date"
                    value={customTo}
                    min={customFrom || undefined}
                    onChange={e => setCustomToOverride(e.target.value)}
                    disabled={isExporting}
                    className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[
                  { id: "TODAY" as const, label: "Today" },
                  { id: "LAST_7" as const, label: "Last 7 Days" },
                  { id: "THIS_MONTH" as const, label: "This Month" },
                  { id: "LAST_30" as const, label: "Last 30 Days" },
                ].map(p => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleApplyPreset(p.id)}
                    disabled={isExporting}
                    className="text-[11px] font-bold uppercase py-1.5 px-2.5 rounded-lg border border-slate-300 hover:bg-emerald-50 hover:border-emerald-500 hover:text-emerald-800 transition-colors text-slate-600 cursor-pointer"
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 2. Material Category Filter */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5 mb-2">
                <Layers className="w-3.5 h-3.5 text-emerald-600" />
                <span>Material Category</span>
              </label>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
                {CATEGORY_OPTIONS.map(opt => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setSelectedCategory(opt.id)}
                    disabled={isExporting}
                    className={`text-[11px] font-bold py-1.5 px-2 rounded-lg border transition-all cursor-pointer ${
                      selectedCategory === opt.id
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:border-emerald-400 hover:text-emerald-800"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* 3. Source & Shift Filters */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5 mb-1.5">
                  <Filter className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Record Source</span>
                </label>
                <select
                  value={selectedSource}
                  onChange={e => setSelectedSource(e.target.value as TransferInSourceFilter)}
                  disabled={isExporting}
                  className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                >
                  {SOURCE_OPTIONS.map(opt => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                  Shift
                </label>
                <div className="grid grid-cols-3 gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  {SHIFT_OPTIONS.map(opt => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedShift(opt.id)}
                      disabled={isExporting}
                      className={`text-[11px] font-bold py-1 rounded-md transition-all cursor-pointer ${
                        selectedShift === opt.id
                          ? "bg-white text-emerald-800 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* 4. Optional Search Filter */}
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5 mb-1.5">
                <Search className="w-3.5 h-3.5 text-emerald-600" />
                <span>Optional Filter (DO No / Batch No / Receiver)</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={searchText}
                  onChange={e => setSearchText(e.target.value)}
                  disabled={isExporting}
                  placeholder="e.g. DO - 80012, 041226-01, or IFFA PRODUCTION"
                  className="w-full text-xs font-medium bg-slate-50 border border-slate-300 rounded-lg pl-3 pr-8 py-2 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
                {searchText && (
                  <button
                    type="button"
                    onClick={() => setSearchText("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Workbook Preview Info */}
          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-xl px-3.5 py-2.5 text-[11px] text-emerald-900 flex items-start gap-2">
            <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold">Workbook Sheets: </span>
              <span className="text-emerald-800">{includedTabsHint}</span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={handleClose}
            disabled={isExporting}
            className="px-4 py-2 text-xs font-bold uppercase tracking-wider text-slate-600 hover:text-slate-900 hover:bg-slate-200/60 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={isExporting}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-400 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-sm transition-all cursor-pointer"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Generating Excel…</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="w-4 h-4" />
                <span>Export Transfer In Excel</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
