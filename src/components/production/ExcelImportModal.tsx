"use client"

import { useMemo, useRef, useState } from "react"
import {
  X,
  Upload,
  FileSpreadsheet,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Search,
  ChevronDown,
  ChevronUp,
  Check,
  ShieldCheck,
  Sparkles,
  RefreshCw,
} from "lucide-react"
import {
  LAB_STATUS_LABELS,
  type ExcelImportCommitResponse,
  type ExcelImportMode,
  type ExcelImportParseResponse,
  type ExcelImportPreviewRow,
  type ProductDecisionCategoryValue,
} from "@/lib/production/productHoldReleaseTypes"

interface ExcelImportModalProps {
  open: boolean
  onClose: () => void
  onImported: (result: ExcelImportCommitResponse) => void
}

type PreviewFilterTab = "ACTIONABLE" | "ALL" | "MATCHED_KAR" | "NEW_EXCEL" | "UNCHANGED" | "WARNINGS"

function decisionPillClasses(category: ProductDecisionCategoryValue) {
  switch (category) {
    case "HOLD":
      return "bg-[#FFFF00] text-black border-amber-400"
    case "RELEASE":
      return "bg-[#92D050] text-black border-emerald-500"
    case "DISPOSED":
      return "bg-[#FF0000] text-white border-red-700"
    case "INTERNAL":
    default:
      return "bg-slate-100 text-slate-800 border-slate-300"
  }
}

function rowHasEffectiveChange(row: ExcelImportPreviewRow, mode: ExcelImportMode): boolean {
  if (row.matchStatus === "NEW_EXCEL_ONLY") return true
  return row.diffs.some((d) =>
    mode === "OVERWRITE" ? d.willApplyInOverwrite : d.willApplyInSmartMerge,
  )
}

export function ExcelImportModal({ open, onClose, onImported }: ExcelImportModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<"UPLOAD" | "REVIEW">("UPLOAD")
  const [parsing, setParsing] = useState(false)
  const [committing, setCommitting] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [parsed, setParsed] = useState<ExcelImportParseResponse | null>(null)
  const [mode, setMode] = useState<ExcelImportMode>("SMART_MERGE")
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [activeTab, setActiveTab] = useState<PreviewFilterTab>("ACTIONABLE")
  const [searchQuery, setSearchQuery] = useState("")
  const [warningsExpanded, setWarningsExpanded] = useState(false)

  const resetState = () => {
    setStep("UPLOAD")
    setParsing(false)
    setCommitting(false)
    setDragActive(false)
    setError(null)
    setParsed(null)
    setMode("SMART_MERGE")
    setSelectedIds(new Set())
    setActiveTab("ACTIONABLE")
    setSearchQuery("")
    setWarningsExpanded(false)
  }

  const handleClose = () => {
    if (parsing || committing) return
    resetState()
    onClose()
  }

  const initializeSelection = (rows: ExcelImportPreviewRow[], nextMode: ExcelImportMode) => {
    const ids = new Set<string>()
    for (const row of rows) {
      if (rowHasEffectiveChange(row, nextMode)) {
        ids.add(row.previewId)
      }
    }
    setSelectedIds(ids)
  }

  const handleModeChange = (nextMode: ExcelImportMode) => {
    setMode(nextMode)
    if (parsed) {
      initializeSelection(parsed.rows, nextMode)
    }
  }

  const handleFilesSelected = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList)
    if (files.length === 0) return

    for (const f of files) {
      if (!/\.xlsx$/i.test(f.name)) {
        setError(`Unsupported file "${f.name}". Please upload Excel .xlsx workbooks only.`)
        return
      }
      if (f.size > 20 * 1024 * 1024) {
        setError(`File "${f.name}" exceeds the 20 MB limit.`)
        return
      }
    }

    setError(null)
    setParsing(true)
    try {
      const formData = new FormData()
      for (const f of files) {
        formData.append("files", f)
      }

      const res = await fetch("/api/production/product-hold-release/import/parse", {
        method: "POST",
        body: formData,
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error || "Failed to parse Excel workbook.")
      }

      const data = json as ExcelImportParseResponse
      setParsed(data)
      setMode("SMART_MERGE")
      initializeSelection(data.rows, "SMART_MERGE")

      const actionableCount = data.rows.filter((r) => rowHasEffectiveChange(r, "SMART_MERGE")).length
      setActiveTab(actionableCount > 0 ? "ACTIONABLE" : "ALL")
      setStep("REVIEW")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to parse Excel workbook.")
    } finally {
      setParsing(false)
      if (fileInputRef.current) {
        fileInputRef.current.value = ""
      }
    }
  }

  const tabCounts = useMemo(() => {
    const rows = parsed?.rows || []
    let actionable = 0
    let matchedKar = 0
    let newExcel = 0
    let unchanged = 0
    let warnings = 0

    for (const r of rows) {
      const effective = rowHasEffectiveChange(r, mode)
      if (effective) actionable++
      else unchanged++
      if (r.source === "DAILY_KAR") matchedKar++
      if (r.matchStatus === "NEW_EXCEL_ONLY") newExcel++
      if (r.warnings.length > 0) warnings++
    }

    return {
      ACTIONABLE: actionable,
      ALL: rows.length,
      MATCHED_KAR: matchedKar,
      NEW_EXCEL: newExcel,
      UNCHANGED: unchanged,
      WARNINGS: warnings,
    }
  }, [parsed, mode])

  const filteredRows = useMemo(() => {
    const rows = parsed?.rows || []
    const q = searchQuery.trim().toLowerCase()

    return rows.filter((r) => {
      const effective = rowHasEffectiveChange(r, mode)
      if (activeTab === "ACTIONABLE" && !effective) return false
      if (activeTab === "MATCHED_KAR" && r.source !== "DAILY_KAR") return false
      if (activeTab === "NEW_EXCEL" && r.matchStatus !== "NEW_EXCEL_ONLY") return false
      if (activeTab === "UNCHANGED" && effective) return false
      if (activeTab === "WARNINGS" && r.warnings.length === 0) return false

      if (q) {
        const hay = [
          r.dateDisplay,
          r.sku,
          r.batchNo,
          r.allocationType,
          r.decisionLabel,
          r.qcCheckText,
          r.labResultLabel,
          r.remarks,
          r.sourceSheet,
        ]
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [parsed, mode, activeTab, searchQuery])

  const selectedSummary = useMemo(() => {
    const rows = parsed?.rows || []
    let updates = 0
    let creates = 0
    for (const r of rows) {
      if (!selectedIds.has(r.previewId)) continue
      if (r.matchStatus === "NEW_EXCEL_ONLY") creates++
      else updates++
    }
    return { total: updates + creates, updates, creates }
  }, [parsed, selectedIds])

  const toggleRow = (previewId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(previewId)) next.delete(previewId)
      else next.add(previewId)
      return next
    })
  }

  const toggleAllVisible = () => {
    const allVisibleSelected =
      filteredRows.length > 0 && filteredRows.every((r) => selectedIds.has(r.previewId))
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (allVisibleSelected) {
        for (const r of filteredRows) next.delete(r.previewId)
      } else {
        for (const r of filteredRows) next.add(r.previewId)
      }
      return next
    })
  }

  const handleConfirmImport = async () => {
    if (!parsed || selectedIds.size === 0) return
    setCommitting(true)
    setError(null)
    try {
      const rowsToCommit = parsed.rows
        .filter((r) => selectedIds.has(r.previewId))
        .map((r) => ({
          productionDate: r.productionDate,
          sku: r.sku,
          batchNo: r.batchNo,
          allocationType: r.allocationType,
          quantity: r.quantity,
          totalPalletText: r.totalPalletText,
          dateVerifiedText: r.dateVerifiedText,
          decisionCategory: r.decisionCategory,
          decisionLabel: r.decisionLabel,
          qcCheckText: r.qcCheckText,
          labStatus: r.labStatus,
          labStatusText: r.labStatusText,
          labResultLabel: r.labResultLabel,
          remarks: r.remarks,
          source: r.source,
        }))

      const res = await fetch("/api/production/product-hold-release/import/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          fileNames: parsed.fileNames,
          rows: rowsToCommit,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error || "Failed to save imported Excel records.")
      }

      resetState()
      onClose()
      onImported(json as ExcelImportCommitResponse)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save imported Excel records.")
    } finally {
      setCommitting(false)
    }
  }

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-3 sm:p-5">
      <div className="bg-white w-full max-w-6xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-sky-900 via-sky-800 to-teal-800 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <h2 className="text-base font-black uppercase tracking-tight">
                Import Product Release Excel (.xlsx)
              </h2>
              <p className="text-xs text-sky-100 font-medium">
                {step === "UPLOAD"
                  ? "Upload your QC Product Release workbook (multi-sheet or exported .xlsx) to sync & backfill batches."
                  : `Previewing ${parsed?.summary.totalResolvedRows ?? 0} resolved rows from ${parsed?.fileNames.join(", ")}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            disabled={parsing || committing}
            className="p-1.5 rounded-lg text-sky-100 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Banner */}
        {error && (
          <div className="mx-5 mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {step === "UPLOAD" ? (
            <div className="max-w-2xl mx-auto py-4 space-y-5">
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  if (e.dataTransfer.files?.length) {
                    handleFilesSelected(e.dataTransfer.files)
                  }
                }}
                onClick={() => !parsing && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-10 text-center transition-all cursor-pointer ${
                  dragActive
                    ? "border-sky-500 bg-sky-50/70 scale-[1.01]"
                    : "border-slate-300 bg-slate-50/60 hover:border-sky-400 hover:bg-sky-50/30"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      handleFilesSelected(e.target.files)
                    }
                  }}
                />

                {parsing ? (
                  <div className="flex flex-col items-center gap-3 py-4">
                    <Loader2 className="w-10 h-10 text-sky-600 animate-spin" />
                    <div className="text-sm font-black uppercase text-slate-800">
                      Parsing Sheets &amp; Matching Daily KAR Batches...
                    </div>
                    <p className="text-xs text-slate-500 font-medium">
                      Unpacking merged cells, checking duplicates, normalizing SKUs &amp; computing diffs.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <div className="w-14 h-14 rounded-2xl bg-sky-100 border border-sky-200 flex items-center justify-center text-sky-700">
                      <Upload className="w-7 h-7" />
                    </div>
                    <div>
                      <div className="text-sm font-black uppercase text-slate-900">
                        Drop Product Release Excel File(s) Here or Click to Browse
                      </div>
                      <p className="text-xs text-slate-500 font-semibold mt-1">
                        Supports .xlsx workbooks (1 or multiple files, max 20 MB each)
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-sky-50/70 border border-sky-200 space-y-1">
                  <div className="font-black text-sky-900 uppercase flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-sky-600" />
                    Multi-Sheet Ready
                  </div>
                  <p className="text-[11px] text-sky-800 font-medium">
                    Auto-reads combined sheets (<code>800MLX20, 800MLX12</code>), <code>425MLX24</code>,{" "}
                    <code>425MLX6</code>, and exported files.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1">
                  <div className="font-black text-emerald-900 uppercase flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    Safe Hybrid Merge
                  </div>
                  <p className="text-[11px] text-emerald-800 font-medium">
                    Matches live Daily KAR rows automatically and preserves historical / split Excel rows without erasing COA PDFs.
                  </p>
                </div>

                <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 space-y-1">
                  <div className="font-black text-amber-900 uppercase flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-amber-600" />
                    Full Preview First
                  </div>
                  <p className="text-[11px] text-amber-800 font-medium">
                    Deduplicates exact copies, fixes typos (<code>426MLX6</code>), and lets you review every change before saving.
                  </p>
                </div>
              </div>
            </div>
          ) : parsed ? (
            <div className="space-y-4">
              {/* Top Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="p-3 rounded-xl border border-slate-200 bg-slate-50">
                  <div className="text-[10px] font-black uppercase text-slate-500">Resolved Rows</div>
                  <div className="text-xl font-black text-slate-900">{parsed.summary.totalResolvedRows}</div>
                  <div className="text-[10px] font-semibold text-slate-500">
                    {parsed.summary.totalSheetsParsed} sheet{parsed.summary.totalSheetsParsed === 1 ? "" : "s"} parsed
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-sky-200 bg-sky-50/70">
                  <div className="text-[10px] font-black uppercase text-sky-700">Matched KAR</div>
                  <div className="text-xl font-black text-sky-900">{tabCounts.MATCHED_KAR}</div>
                  <div className="text-[10px] font-semibold text-sky-700">
                    {parsed.summary.matchedKarUpdate} with updates
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-emerald-200 bg-emerald-50/70">
                  <div className="text-[10px] font-black uppercase text-emerald-700">New Excel-Only</div>
                  <div className="text-xl font-black text-emerald-900">{tabCounts.NEW_EXCEL}</div>
                  <div className="text-[10px] font-semibold text-emerald-700">Historical / split lots</div>
                </div>

                <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/70">
                  <div className="text-[10px] font-black uppercase text-indigo-700">Actionable</div>
                  <div className="text-xl font-black text-indigo-900">{tabCounts.ACTIONABLE}</div>
                  <div className="text-[10px] font-semibold text-indigo-700">
                    Under {mode === "SMART_MERGE" ? "Smart Merge" : "Overwrite"}
                  </div>
                </div>

                <div className="p-3 rounded-xl border border-slate-200 bg-white">
                  <div className="text-[10px] font-black uppercase text-slate-500">Unchanged</div>
                  <div className="text-xl font-black text-slate-700">{tabCounts.UNCHANGED}</div>
                  <div className="text-[10px] font-semibold text-slate-400">Already up to date</div>
                </div>

                <div className="p-3 rounded-xl border border-amber-200 bg-amber-50/70">
                  <div className="text-[10px] font-black uppercase text-amber-800">Auto-Cleaned</div>
                  <div className="text-xl font-black text-amber-900">
                    {parsed.summary.deduplicatedCount + parsed.summary.autoMergedKarSplitCount}
                  </div>
                  <div className="text-[10px] font-semibold text-amber-700">
                    {parsed.summary.deduplicatedCount} dup • {parsed.summary.autoMergedKarSplitCount} merged
                  </div>
                </div>
              </div>

              {/* Merge Mode Selector + Global Warnings Toggle */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-black uppercase text-slate-600 mr-1">Import Mode:</span>
                  <button
                    type="button"
                    onClick={() => handleModeChange("SMART_MERGE")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-colors cursor-pointer ${
                      mode === "SMART_MERGE"
                        ? "bg-sky-700 text-white border-sky-800 shadow-xs"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    Smart Merge (Recommended)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleModeChange("OVERWRITE")}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black border transition-colors cursor-pointer ${
                      mode === "OVERWRITE"
                        ? "bg-amber-600 text-white border-amber-700 shadow-xs"
                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-100"
                    }`}
                  >
                    Overwrite Existing Fields
                  </button>
                </div>

                <div className="text-[11px] font-semibold text-slate-600">
                  {mode === "SMART_MERGE"
                    ? "Only updates non-empty Excel cells. Existing edits & COA PDF attachments are preserved."
                    : "Replaces QC text & decision fields with Excel values. Attached COA PDFs remain protected."}
                </div>
              </div>

              {/* Global Warnings Collapsible */}
              {parsed.globalWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50/70 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setWarningsExpanded((v) => !v)}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-black text-amber-900 hover:bg-amber-100/60 cursor-pointer"
                  >
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      {parsed.globalWarnings.length} Parser Notice{parsed.globalWarnings.length === 1 ? "" : "s"} (Duplicates Removed / Skipped Rows)
                    </span>
                    {warningsExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                  </button>
                  {warningsExpanded && (
                    <ul className="px-5 pb-3 pt-1 list-disc space-y-1 text-[11px] font-semibold text-amber-900 max-h-40 overflow-y-auto border-t border-amber-200">
                      {parsed.globalWarnings.map((w, idx) => (
                        <li key={idx}>{w}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {/* Filter Tabs & Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: "ACTIONABLE", label: "To Import", count: tabCounts.ACTIONABLE },
                      { id: "ALL", label: "All Rows", count: tabCounts.ALL },
                      { id: "MATCHED_KAR", label: "Matched KAR", count: tabCounts.MATCHED_KAR },
                      { id: "NEW_EXCEL", label: "New Excel-Only", count: tabCounts.NEW_EXCEL },
                      { id: "UNCHANGED", label: "Unchanged", count: tabCounts.UNCHANGED },
                      { id: "WARNINGS", label: "Notices", count: tabCounts.WARNINGS },
                    ] as Array<{ id: PreviewFilterTab; label: string; count: number }>
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black transition-colors cursor-pointer ${
                        activeTab === t.id
                          ? "bg-slate-900 text-white"
                          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                      }`}
                    >
                      {t.label} <span className="opacity-75">({t.count})</span>
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-64">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter batch, SKU, decision..."
                    className="w-full pl-8 pr-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-sky-500"
                  />
                </div>
              </div>

              {/* Preview Rows Table */}
              <div className="border border-slate-300 rounded-xl overflow-hidden">
                <div className="overflow-x-auto max-h-[42vh] overflow-y-auto">
                  <table className="w-full border-collapse text-[11px]">
                    <thead className="sticky top-0 z-10 bg-slate-100 text-slate-700 font-black uppercase text-[10px]">
                      <tr>
                        <th className="border-b border-slate-300 px-2.5 py-2 text-center w-9">
                          <input
                            type="checkbox"
                            checked={
                              filteredRows.length > 0 &&
                              filteredRows.every((r) => selectedIds.has(r.previewId))
                            }
                            onChange={toggleAllVisible}
                            className="rounded cursor-pointer"
                            title="Select / deselect visible rows"
                          />
                        </th>
                        <th className="border-b border-slate-300 px-2 py-2 text-left">Status</th>
                        <th className="border-b border-slate-300 px-2 py-2 text-center">Date</th>
                        <th className="border-b border-slate-300 px-2 py-2 text-center">SKU</th>
                        <th className="border-b border-slate-300 px-2 py-2 text-left">Batch</th>
                        <th className="border-b border-slate-300 px-2 py-2 text-right">Qty / Pallet</th>
                        <th className="border-b border-slate-300 px-2 py-2 text-center">Decision</th>
                        <th className="border-b border-slate-300 px-2 py-2 text-left">Lab &amp; Remarks</th>
                        <th className="border-b border-slate-300 px-2 py-2 text-left min-w-[200px]">
                          Changes / Notices
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-10 text-center text-slate-400 font-bold">
                            No rows match the current filter.
                          </td>
                        </tr>
                      ) : (
                        filteredRows.map((r) => {
                          const checked = selectedIds.has(r.previewId)
                          const appliedDiffs = r.diffs.filter((d) =>
                            mode === "OVERWRITE" ? d.willApplyInOverwrite : d.willApplyInSmartMerge,
                          )
                          const isEffective = r.matchStatus === "NEW_EXCEL_ONLY" || appliedDiffs.length > 0

                          return (
                            <tr
                              key={r.previewId}
                              className={`border-b border-slate-200 hover:bg-sky-50/40 ${
                                checked ? "bg-white" : "bg-slate-50/70 opacity-65"
                              }`}
                            >
                              <td className="px-2.5 py-2 text-center align-top">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleRow(r.previewId)}
                                  className="rounded cursor-pointer mt-0.5"
                                />
                              </td>

                              <td className="px-2 py-2 align-top whitespace-nowrap">
                                {r.matchStatus === "NEW_EXCEL_ONLY" ? (
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-emerald-100 text-emerald-800 border border-emerald-300">
                                    New Excel
                                  </span>
                                ) : r.source === "DAILY_KAR" && isEffective ? (
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-sky-100 text-sky-800 border border-sky-300">
                                    KAR Update
                                  </span>
                                ) : isEffective ? (
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-indigo-100 text-indigo-800 border border-indigo-300">
                                    Excel Update
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded-full text-[9px] font-black uppercase bg-slate-100 text-slate-500 border border-slate-300">
                                    Unchanged
                                  </span>
                                )}
                                <div className="text-[9px] text-slate-400 font-semibold mt-0.5">
                                  {r.sourceSheet} R{r.sourceRowNumbers.join(",")}
                                </div>
                              </td>

                              <td className="px-2 py-2 text-center align-top whitespace-nowrap font-semibold text-slate-800">
                                <div>{r.dateDisplay}</div>
                                <div className="text-[9px] text-slate-400">W{r.week}</div>
                              </td>

                              <td className="px-2 py-2 text-center align-top whitespace-nowrap font-bold text-slate-900">
                                {r.sku}
                              </td>

                              <td className="px-2 py-2 align-top whitespace-nowrap">
                                <div className="font-mono font-bold text-slate-900">{r.batchNo}</div>
                                {r.allocationType !== "STANDARD" && (
                                  <span className="inline-block px-1.5 py-0.2 rounded bg-slate-100 text-slate-600 text-[9px] font-bold border border-slate-200">
                                    {r.allocationType}
                                  </span>
                                )}
                              </td>

                              <td className="px-2 py-2 text-right align-top whitespace-nowrap">
                                <div className="font-bold text-slate-900">{r.quantity.toLocaleString()}</div>
                                {r.totalPalletText && (
                                  <div className="text-[10px] font-semibold text-slate-500">
                                    {r.totalPalletText} plt
                                  </div>
                                )}
                              </td>

                              <td className="px-2 py-2 text-center align-top">
                                <span
                                  className={`inline-block px-2 py-0.5 rounded border text-[10px] font-black uppercase leading-tight max-w-[170px] ${decisionPillClasses(
                                    r.decisionCategory,
                                  )}`}
                                >
                                  {r.decisionLabel}
                                </span>
                              </td>

                              <td className="px-2 py-2 align-top max-w-[180px]">
                                <div className="font-bold text-slate-800 truncate" title={r.labResultLabel}>
                                  {r.labResultLabel || LAB_STATUS_LABELS[r.labStatus]}
                                </div>
                                {r.remarks && (
                                  <div className="text-[10px] text-sky-700 font-semibold truncate" title={r.remarks}>
                                    {r.remarks}
                                  </div>
                                )}
                                {r.qcCheckText && (
                                  <div className="text-[10px] text-slate-500 truncate" title={r.qcCheckText}>
                                    {r.qcCheckText}
                                  </div>
                                )}
                              </td>

                              <td className="px-2 py-2 align-top space-y-1">
                                {appliedDiffs.length > 0 ? (
                                  <div className="space-y-0.5">
                                    {appliedDiffs.slice(0, 4).map((d) => (
                                      <div key={d.field} className="text-[10px] leading-snug">
                                        <span className="font-black text-slate-600">{d.label}:</span>{" "}
                                        <span className="text-slate-400 line-through">
                                          {d.currentValue || "∅"}
                                        </span>{" "}
                                        <span className="font-bold text-slate-900">
                                          → {d.incomingValue || "∅"}
                                        </span>
                                      </div>
                                    ))}
                                    {appliedDiffs.length > 4 && (
                                      <div className="text-[9px] font-bold text-slate-500">
                                        +{appliedDiffs.length - 4} more field(s)
                                      </div>
                                    )}
                                  </div>
                                ) : r.matchStatus === "NEW_EXCEL_ONLY" ? (
                                  <div className="text-[10px] font-bold text-emerald-700">
                                    Will create standalone Excel record
                                  </div>
                                ) : (
                                  <div className="text-[10px] text-slate-400 italic">No field changes</div>
                                )}

                                {r.warnings.length > 0 && (
                                  <div className="space-y-0.5 pt-0.5">
                                    {r.warnings.map((w, idx) => (
                                      <div
                                        key={idx}
                                        className="text-[10px] font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5"
                                      >
                                        {w}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          {step === "UPLOAD" ? (
            <>
              <span className="text-[11px] font-semibold text-slate-500">
                Tip: You can also re-upload files exported from Product Release System.
              </span>
              <button
                type="button"
                onClick={handleClose}
                disabled={parsing}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-black uppercase cursor-pointer"
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <button
                  type="button"
                  onClick={() => {
                    setStep("UPLOAD")
                    setParsed(null)
                    setError(null)
                  }}
                  disabled={committing}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Choose Another File
                </button>
                <span className="text-slate-500">
                  Selected:{" "}
                  <strong className="text-slate-900">{selectedSummary.total}</strong> row
                  {selectedSummary.total === 1 ? "" : "s"} ({selectedSummary.updates} update
                  {selectedSummary.updates === 1 ? "" : "s"}, {selectedSummary.creates} new)
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  disabled={committing}
                  className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-black uppercase cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={committing || selectedSummary.total === 0}
                  className="inline-flex items-center gap-2 px-5 py-2 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-black uppercase tracking-wider shadow-sm transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {committing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Importing...
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      Confirm Import ({selectedSummary.total})
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
