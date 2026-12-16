"use client"

import { useState, useMemo, useRef } from "react"
import Link from "next/link"
import {
  FileSpreadsheet,
  Sparkles,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Truck,
  ArrowDownToLine,
  ArrowUpFromLine,
  Layers,
  ChevronDown,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
  ShieldCheck,
  History,
  ExternalLink,
  CopyCheck,
  RotateCcw,
  Wand2,
} from "lucide-react"
import { formatStockQty } from "@/lib/warehouse/stockUnits"
import {
  DISTRIBUTION_METHODS,
  WAREHOUSE_SKU_LIST,
  buildGroupedDOsFromOutRows,
  getSkuLabel,
  type CommitWarehouseMovementResult,
  type DistributionMethod,
  type ParsedInRow,
  type ParsedOutRow,
  type WarehouseMovementParseResult,
  type WarehouseSkuId,
} from "@/lib/warehouse/movement-excel-types"

export interface ImportHistoryItem {
  id: string
  fileName: string
  sheetName: string
  periodMonth: number
  periodYear: number
  inRowsCount: number
  outRowsCount: number
  doCreatedCount: number
  gatePassCount: number
  openingTopupCount: number
  skippedDuplicates: number
  status: string
  createdAt: string
  importedByName: string
}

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

export function WarehouseExcelImportClient({
  initialHistory,
}: {
  initialHistory: ImportHistoryItem[]
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [dragActive, setDragActive] = useState(false)
  const [parsing, setParsing] = useState(false)
  const [parseStage, setParseStage] = useState("")
  const [parseError, setParseError] = useState<string | null>(null)

  const [parsedData, setParsedData] = useState<WarehouseMovementParseResult | null>(null)
  const [inRows, setInRows] = useState<ParsedInRow[]>([])
  const [outRows, setOutRows] = useState<ParsedOutRow[]>([])
  const [forceReimport, setForceReimport] = useState(false)

  const [activeTab, setActiveTab] = useState<"dos" | "in" | "warnings" | "topups">("dos")
  const [selectedSheet, setSelectedSheet] = useState<string>("ALL")
  const [searchQuery, setSearchQuery] = useState("")
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>({})

  const [committing, setCommitting] = useState(false)
  const [commitError, setCommitError] = useState<string | null>(null)
  const [commitResult, setCommitResult] = useState<CommitWarehouseMovementResult | null>(null)
  const [history, setHistory] = useState<ImportHistoryItem[]>(initialHistory)
  const [rollingBackId, setRollingBackId] = useState<string | null>(null)

  async function handleFileSelected(file: File | null) {
    if (!file) return
    setParseError(null)
    setCommitError(null)
    setCommitResult(null)
    setParsing(true)
    setParseStage("Reading Excel workbook and sanitizing dates, batches & SKUs...")

    try {
      const formData = new FormData()
      formData.append("file", file)

      const stageTimer = setTimeout(() => {
        setParseStage("Running Gemini AI semantic analysis & live inventory balance check...")
      }, 900)

      const res = await fetch("/api/warehouse/movement-import/parse", {
        method: "POST",
        body: formData,
      })

      clearTimeout(stageTimer)

      const json = await res.json()
      if (!res.ok || !json.success) {
        setParseError(json.error || "Failed to parse Excel file.")
        setParsing(false)
        return
      }

      const data = json.data as WarehouseMovementParseResult
      setParsedData(data)
      setInRows(data.inRows)
      setOutRows(data.outRows)
      setForceReimport(false)
      setSelectedSheet("ALL")
      setActiveTab("dos")
      setExpandedGroups({})
      setSearchQuery("")
    } catch (err: unknown) {
      setParseError(err instanceof Error ? err.message : "Unexpected error while uploading file.")
    } finally {
      setParsing(false)
      setParseStage("")
    }
  }

  // Live recomputed grouped DOs whenever user toggles or edits outRows
  const liveGroupedDOs = useMemo(() => buildGroupedDOsFromOutRows(outRows), [outRows])
  const outRowById = useMemo(() => new Map(outRows.map((r) => [r.id, r])), [outRows])

  // Live totals
  const liveStats = useMemo(() => {
    const skuIn: Record<WarehouseSkuId, number> = { p425_24: 0, p800_20: 0, p800_12: 0, p425_6: 0 }
    const skuOut: Record<WarehouseSkuId, number> = { p425_24: 0, p800_20: 0, p800_12: 0, p425_6: 0 }
    let includedIn = 0
    let totalInCartons = 0
    for (const r of inRows) {
      if (r.included) {
        includedIn++
        totalInCartons += r.qty
        skuIn[r.sku] += r.qty
      }
    }
    let includedOut = 0
    let totalOutCartons = 0
    for (const r of outRows) {
      if (r.included) {
        includedOut++
        totalOutCartons += r.qty
        skuOut[r.sku] += r.qty
      }
    }
    const duplicatesExcluded =
      inRows.filter((r) => r.isDuplicate && !r.included).length +
      outRows.filter((r) => r.isDuplicate && !r.included).length
    const dragFillPlatesPending = outRows.filter(
      (r) => r.included && r.dragFillPlateSuggested && r.vehicleNo !== r.dragFillPlateSuggested
    ).length
    const looseBottleRows =
      inRows.filter((r) => r.included && r.qtyLooseBottles > 0).length +
      outRows.filter((r) => r.included && r.qtyLooseBottles > 0).length
    return {
      includedIn,
      totalInCartons,
      includedOut,
      totalOutCartons,
      doCount: liveGroupedDOs.length,
      duplicatesExcluded,
      dragFillPlatesPending,
      looseBottleRows,
      skuIn,
      skuOut,
    }
  }, [inRows, outRows, liveGroupedDOs])

  const filteredDOs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return liveGroupedDOs.filter((g) => {
      if (selectedSheet !== "ALL" && g.sheetName !== selectedSheet) return false
      if (!q) return true
      return (
        g.destination.toLowerCase().includes(q) ||
        g.vehicleNo.toLowerCase().includes(q) ||
        g.dateISO.includes(q) ||
        g.distributionMethod.toLowerCase().includes(q) ||
        g.items.some((i) => i.batchNumber.toLowerCase().includes(q))
      )
    })
  }, [liveGroupedDOs, searchQuery, selectedSheet])

  const filteredInRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return inRows.filter((r) => {
      if (selectedSheet !== "ALL" && r.sheetName !== selectedSheet) return false
      if (!q) return true
      return (
        r.batchNumber.toLowerCase().includes(q) ||
        r.remarks.toLowerCase().includes(q) ||
        r.dateISO.includes(q) ||
        getSkuLabel(r.sku).toLowerCase().includes(q)
      )
    })
  }, [inRows, searchQuery, selectedSheet])

  const duplicateOutRows = useMemo(
    () =>
      outRows.filter(
        (r) =>
          (selectedSheet === "ALL" || r.sheetName === selectedSheet) &&
          (r.isDuplicate || r.warnings.length > 0)
      ),
    [outRows, selectedSheet]
  )

  function toggleInRow(id: string) {
    setInRows((prev) => prev.map((r) => (r.id === id ? { ...r, included: !r.included } : r)))
  }

  function toggleOutRow(id: string) {
    setOutRows((prev) => prev.map((r) => (r.id === id ? { ...r, included: !r.included } : r)))
  }

  function fixAllDragFillPlates() {
    setOutRows((prev) =>
      prev.map((r) =>
        r.dragFillPlateSuggested
          ? {
              ...r,
              vehicleNo: r.dragFillPlateSuggested,
              warnings: r.warnings.filter((w) => !w.includes("drag-fill plate")),
            }
          : r
      )
    )
  }

  function updateGroupMethod(groupKey: string, method: DistributionMethod) {
    const targetGroup = liveGroupedDOs.find((g) => g.groupKey === groupKey)
    if (!targetGroup) return
    const itemIds = new Set(targetGroup.rowIds)
    setOutRows((prev) =>
      prev.map((r) => (itemIds.has(r.id) ? { ...r, distributionMethod: method } : r))
    )
  }

  function excludeGroup(groupKey: string) {
    const targetGroup = liveGroupedDOs.find((g) => g.groupKey === groupKey)
    if (!targetGroup) return
    const itemIds = new Set(targetGroup.rowIds)
    setOutRows((prev) => prev.map((r) => (itemIds.has(r.id) ? { ...r, included: false } : r)))
  }

  async function handleRollbackBatch(item: ImportHistoryItem) {
    const ok = window.confirm(
      `Roll back import batch "${item.fileName}" (${item.sheetName})?\n\nThis will cleanly remove all Stock Ledger entries, DOs, GatePasses, Transfers, and Opening Stock records from this import and recompute live InventoryBatch balances.`
    )
    if (!ok) return
    setRollingBackId(item.id)
    try {
      const res = await fetch("/api/warehouse/movement-import/rollback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batchId: item.id }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        alert(json.error || "Rollback failed.")
      } else {
        setHistory((prev) =>
          prev.map((h) => (h.id === item.id ? { ...h, status: "ROLLED_BACK" } : h))
        )
        alert(
          `Batch rolled back cleanly (${json.removedLedgerEntries ?? 0} ledger entries removed, ${
            json.affectedBatches ?? 0
          } inventory batches recomputed).`
        )
      }
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : "Network error while rolling back batch.")
    } finally {
      setRollingBackId(null)
    }
  }

  async function handleConfirmImport() {
    if (!parsedData) return
    if (parsedData.existingImport && !forceReimport) {
      setCommitError(
        "This workbook was already imported previously. Tick 'Allow Re-import' below if you intentionally want to import it again."
      )
      return
    }

    setCommitting(true)
    setCommitError(null)

    try {
      const res = await fetch("/api/warehouse/movement-import/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: parsedData.fileName,
          fileHash: parsedData.fileHash,
          sheetName: parsedData.sheetName,
          sheetNames: parsedData.sheetNames,
          periodMonth: parsedData.periodMonth,
          periodYear: parsedData.periodYear,
          inRows,
          outRows,
          forceReimport,
        }),
      })

      const json = (await res.json()) as CommitWarehouseMovementResult
      if (!res.ok || !json.success) {
        setCommitError(json.error || "Import failed. Please check the error and try again.")
        setCommitting(false)
        return
      }

      setCommitResult(json)
      if (json.summary && json.batchId) {
        setHistory((prev) => [
          {
            id: json.batchId!,
            fileName: parsedData.fileName,
            sheetName: parsedData.sheetName,
            periodMonth: parsedData.periodMonth,
            periodYear: parsedData.periodYear,
            inRowsCount: json.summary!.inTransfersCreated + json.summary!.inReturnsCreated,
            outRowsCount: json.summary!.doLineItemsCreated,
            doCreatedCount: json.summary!.dosCreated,
            gatePassCount: json.summary!.gatePassesCreated,
            openingTopupCount: json.summary!.openingTopupsCreated,
            skippedDuplicates: json.summary!.skippedDuplicates,
            status: "COMPLETED",
            createdAt: new Date().toISOString(),
            importedByName: "You",
          },
          ...prev,
        ])
      }
    } catch (err: unknown) {
      setCommitError(err instanceof Error ? err.message : "Network error while committing import.")
    } finally {
      setCommitting(false)
    }
  }

  function handleReset() {
    setParsedData(null)
    setInRows([])
    setOutRows([])
    setParseError(null)
    setCommitError(null)
    setCommitResult(null)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  return (
    <div className="space-y-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-sm relative overflow-hidden">
        <div className="absolute right-0 top-0 w-72 h-72 bg-emerald-400/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/4" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-black uppercase tracking-widest mb-3">
              <Sparkles className="w-3.5 h-3.5" /> AI-Powered Zero-Error Import
            </div>
            <h2 className="text-2xl sm:text-3xl font-black uppercase tracking-tight">
              Warehouse Movement Excel AI Importer
            </h2>
            <p className="text-slate-300 text-sm font-medium mt-1.5 max-w-2xl">
              Upload your monthly Warehouse Movement Excel file. Our hybrid deterministic parser + Gemini AI engine automatically cleans dates, normalizes batch numbers, detects duplicates, groups Distribution Orders (DO), generates GatePasses &amp; Tracking, and balances Opening Stock.
            </p>
          </div>
          {parsedData && (
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-black uppercase tracking-wider transition-colors self-start md:self-center"
            >
              <RefreshCw className="w-4 h-4 mr-2" /> Upload Another File
            </button>
          )}
        </div>
      </div>

      {/* Completion Receipt */}
      {commitResult?.success && commitResult.summary && parsedData && (
        <div className="bg-white rounded-3xl border-2 border-emerald-200 p-8 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <div>
                <h3 className="text-2xl font-black uppercase tracking-tight text-gray-900">
                  Warehouse Import Completed Successfully
                </h3>
                <p className="text-sm font-semibold text-gray-500">
                  {parsedData.fileName} · {MONTH_NAMES[parsedData.periodMonth - 1]} {parsedData.periodYear}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wider"
            >
              Import Next Workbook
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-emerald-50 border border-emerald-200 p-4">
              <p className="text-[11px] font-black uppercase text-emerald-700">Transfers IN Created</p>
              <p className="text-2xl font-black text-emerald-950 mt-1">
                {commitResult.summary.inTransfersCreated.toLocaleString()}
              </p>
              <p className="text-xs font-semibold text-emerald-700 mt-0.5">
                {commitResult.summary.totalInCartons.toLocaleString()} cartons
              </p>
            </div>
            <div className="rounded-2xl bg-blue-50 border border-blue-200 p-4">
              <p className="text-[11px] font-black uppercase text-blue-700">DOs &amp; GatePasses</p>
              <p className="text-2xl font-black text-blue-950 mt-1">
                {commitResult.summary.dosCreated.toLocaleString()}
              </p>
              <p className="text-xs font-semibold text-blue-700 mt-0.5">
                {commitResult.summary.doLineItemsCreated.toLocaleString()} lines · {commitResult.summary.totalOutCartons.toLocaleString()} ctn
              </p>
            </div>
            <div className="rounded-2xl bg-purple-50 border border-purple-200 p-4">
              <p className="text-[11px] font-black uppercase text-purple-700">Stock Ledger Entries</p>
              <p className="text-2xl font-black text-purple-950 mt-1">
                {commitResult.summary.ledgerEntriesPosted.toLocaleString()}
              </p>
              <p className="text-xs font-semibold text-purple-700 mt-0.5">
                {commitResult.summary.inReturnsCreated} returns · Immutable Ledger
              </p>
            </div>
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4">
              <p className="text-[11px] font-black uppercase text-amber-700">Opening Stock Top-Ups</p>
              <p className="text-2xl font-black text-amber-950 mt-1">
                {commitResult.summary.openingTopupsCreated.toLocaleString()}
              </p>
              <p className="text-xs font-semibold text-amber-700 mt-0.5">
                +{commitResult.summary.openingTopupCartons.toLocaleString()} ctn · {commitResult.summary.skippedDuplicates} duplicates skipped
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/forms/warehouse/distribution"
              className="inline-flex items-center px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider"
            >
              View Distribution Orders (DO) <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
            </Link>
            <Link
              href="/forms/warehouse/gatepass"
              className="inline-flex items-center px-4 py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-black uppercase tracking-wider"
            >
              View GatePass Records <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
            </Link>
            <Link
              href="/forms/warehouse/dashboard"
              className="inline-flex items-center px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider"
            >
              View Live Inventory <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
            </Link>
            <Link
              href="/forms/warehouse/reports/balancing"
              className="inline-flex items-center px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wider"
            >
              Open Stock Balancing Ledger <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
            </Link>
            <Link
              href="/forms/warehouse/reports/monthly"
              className="inline-flex items-center px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-black uppercase tracking-wider"
            >
              View Monthly Report <ExternalLink className="w-3.5 h-3.5 ml-1.5" />
            </Link>
          </div>
        </div>
      )}

      {/* Step 1: Upload Zone (shown when no file parsed yet) */}
      {!parsedData && !commitResult && (
        <div className="bg-white rounded-3xl border border-gray-200 p-8 shadow-sm">
          <div
            onDragOver={(e) => {
              e.preventDefault()
              setDragActive(true)
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDragActive(false)
              const f = e.dataTransfer.files?.[0] || null
              handleFileSelected(f)
            }}
            onClick={() => !parsing && fileInputRef.current?.click()}
            className={`border-2 border-dashed rounded-2xl p-12 text-center cursor-pointer transition-all ${
              dragActive
                ? "border-emerald-500 bg-emerald-50/70"
                : "border-gray-300 hover:border-emerald-400 hover:bg-gray-50/80"
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="hidden"
              onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
            />

            {parsing ? (
              <div className="space-y-4 py-4">
                <Loader2 className="w-12 h-12 text-emerald-600 animate-spin mx-auto" />
                <p className="text-lg font-black text-gray-900 uppercase tracking-tight">
                  Analyzing Excel Workbook with AI...
                </p>
                <p className="text-sm font-semibold text-emerald-700">{parseStage}</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                  <Upload className="w-8 h-8" />
                </div>
                <div>
                  <p className="text-lg font-black text-gray-900 uppercase tracking-tight">
                    Drop Warehouse Movement Excel Here, or Click to Browse
                  </p>
                  <p className="text-sm font-medium text-gray-500 mt-1">
                    Supports dual-table (IN + OUT side-by-side) and single-table .xlsx / .xls workbooks (e.g. SUM MOVEMENT SEPT 26.xlsx)
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-2 text-xs font-bold text-gray-500">
                  <span className="px-3 py-1 rounded-full bg-gray-100">Auto Date Swap Fix</span>
                  <span className="px-3 py-1 rounded-full bg-gray-100">Batch Format Cleanup</span>
                  <span className="px-3 py-1 rounded-full bg-gray-100">Duplicate Detection</span>
                  <span className="px-3 py-1 rounded-full bg-gray-100">Gemini AI Method Classification</span>
                  <span className="px-3 py-1 rounded-full bg-gray-100">Auto DO + GatePass + Tracking</span>
                </div>
              </div>
            )}
          </div>

          {parseError && (
            <div className="mt-4 p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{parseError}</span>
            </div>
          )}
        </div>
      )}

      {/* Step 2: Interactive Preview & Review Workspace */}
      {parsedData && !commitResult && (
        <div className="space-y-6">
          {/* AI Audit Summary Banner */}
          <div className="bg-white rounded-2xl border border-emerald-200 p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-black uppercase tracking-tight text-gray-900">
                    {parsedData.fileName}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-black uppercase">
                    Sheet: {parsedData.sheetName}
                  </span>
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-black uppercase">
                    {MONTH_NAMES[parsedData.periodMonth - 1]} {parsedData.periodYear}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase ${
                      parsedData.aiUsed
                        ? "bg-purple-100 text-purple-800"
                        : "bg-gray-100 text-gray-700"
                    }`}
                  >
                    {parsedData.aiUsed ? "Gemini AI Verified" : "Deterministic Rules"}
                  </span>
                </div>
                <p className="text-sm text-gray-600 font-medium mt-1">{parsedData.aiSummary}</p>
              </div>
            </div>
          </div>

          {/* Idempotency Warning if already imported */}
          {parsedData.existingImport && (
            <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3 text-amber-950">
                <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div className="text-sm">
                  <p className="font-black uppercase tracking-tight">
                    Duplicate File Detected (Already Imported)
                  </p>
                  <p className="font-medium text-amber-900 mt-0.5">
                    This exact workbook ({parsedData.existingImport.fileName}) was already imported on{" "}
                    {new Date(parsedData.existingImport.createdAt).toLocaleDateString("en-GB")} (
                    {parsedData.existingImport.doCreatedCount} DOs, {parsedData.existingImport.inRowsCount} IN transfers).
                  </p>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-black uppercase text-amber-900 cursor-pointer shrink-0 bg-white px-3 py-2 rounded-xl border border-amber-300">
                <input
                  type="checkbox"
                  checked={forceReimport}
                  onChange={(e) => setForceReimport(e.target.checked)}
                  className="w-4 h-4 accent-amber-600"
                />
                Allow Re-import
              </label>
            </div>
          )}

          {/* KPI Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-emerald-700">
                <span className="text-[11px] font-black uppercase tracking-wider">Transfers IN</span>
                <ArrowDownToLine className="w-4 h-4" />
              </div>
              <p className="text-2xl font-black text-gray-900 mt-1">
                {liveStats.totalInCartons.toLocaleString()} <span className="text-xs font-bold text-gray-400">ctn</span>
              </p>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">
                {liveStats.includedIn} of {inRows.length} rows selected
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-blue-700">
                <span className="text-[11px] font-black uppercase tracking-wider">Dispatches OUT</span>
                <ArrowUpFromLine className="w-4 h-4" />
              </div>
              <p className="text-2xl font-black text-gray-900 mt-1">
                {liveStats.totalOutCartons.toLocaleString()} <span className="text-xs font-bold text-gray-400">ctn</span>
              </p>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">
                {liveStats.includedOut} of {outRows.length} rows selected
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-indigo-700">
                <span className="text-[11px] font-black uppercase tracking-wider">Grouped DOs</span>
                <Truck className="w-4 h-4" />
              </div>
              <p className="text-2xl font-black text-gray-900 mt-1">{liveStats.doCount.toLocaleString()}</p>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">
                1-to-1 GatePass + 3x Tracking
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-amber-600">
                <span className="text-[11px] font-black uppercase tracking-wider">Opening Top-Ups</span>
                <Layers className="w-4 h-4" />
              </div>
              <p className="text-2xl font-black text-gray-900 mt-1">
                {parsedData.openingTopups.length.toLocaleString()}
              </p>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">
                +{parsedData.stats.openingTopupTotalCartons.toLocaleString()} ctn auto-balanced
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-center justify-between text-rose-600">
                <span className="text-[11px] font-black uppercase tracking-wider">Duplicates Skipped</span>
                <CopyCheck className="w-4 h-4" />
              </div>
              <p className="text-2xl font-black text-gray-900 mt-1">{liveStats.duplicatesExcluded}</p>
              <p className="text-xs font-semibold text-gray-500 mt-0.5">
                {parsedData.warnings.length} total audit notes
              </p>
            </div>
          </div>

          {/* Multi-Sheet Selector + Drag-Fill Plate One-Click Fix */}
          {parsedData.sheets && parsedData.sheets.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedSheet("ALL")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-black uppercase transition ${
                    selectedSheet === "ALL"
                      ? "bg-slate-900 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  All Sheets ({parsedData.sheets.length})
                </button>
                {parsedData.sheets.map((s) => (
                  <button
                    key={s.sheetName}
                    type="button"
                    onClick={() => setSelectedSheet(s.sheetName)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                      selectedSheet === s.sheetName
                        ? "bg-emerald-600 text-white"
                        : "bg-slate-50 border border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    <span>{s.sheetName}</span>
                    <span className="text-[10px] opacity-80">
                      ({MONTH_NAMES[s.periodMonth - 1]?.slice(0, 3)} {String(s.periodYear).slice(-2)})
                    </span>
                    {s.duplicatesCount > 0 && (
                      <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[9px] font-black">
                        {s.duplicatesCount} dup
                      </span>
                    )}
                  </button>
                ))}
              </div>

              {liveStats.dragFillPlatesPending > 0 && (
                <button
                  type="button"
                  onClick={fixAllDragFillPlates}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-black uppercase tracking-wider shrink-0 shadow-xs"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Fix {liveStats.dragFillPlatesPending} Drag-Fill Plates
                </button>
              )}
            </div>
          )}

          {/* SKU Totals Breakdown */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {WAREHOUSE_SKU_LIST.map((sku) => (
              <div
                key={sku.id}
                className="bg-slate-50 rounded-xl border border-slate-200 px-4 py-3 flex items-center justify-between"
              >
                <div>
                  <p className="text-[11px] font-black uppercase text-slate-500">{sku.shortLabel}</p>
                  <p className="text-xs font-bold text-slate-700 truncate">{sku.label}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs font-black text-emerald-700">
                    IN: {liveStats.skuIn[sku.id].toLocaleString()}
                  </p>
                  <p className="text-xs font-black text-blue-700">
                    OUT: {liveStats.skuOut[sku.id].toLocaleString()}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Interactive Tabs & Search */}
          <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
            <div className="border-b border-gray-200 px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab("dos")}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
                    activeTab === "dos"
                      ? "bg-blue-600 text-white shadow-sm"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  Grouped DOs ({liveStats.doCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("in")}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
                    activeTab === "in"
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  Transfer IN ({liveStats.includedIn}/{inRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("warnings")}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
                    activeTab === "warnings"
                      ? "bg-rose-600 text-white shadow-sm"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  Duplicates &amp; Auto-Fixes ({duplicateOutRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("topups")}
                  className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-colors ${
                    activeTab === "topups"
                      ? "bg-amber-600 text-white shadow-sm"
                      : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                  }`}
                >
                  Opening Stock Top-Ups ({parsedData.openingTopups.length})
                </button>
              </div>

              {(activeTab === "dos" || activeTab === "in") && (
                <div className="relative w-full lg:w-72">
                  <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter date, plate, batch, destination..."
                    className="w-full pl-10 pr-4 py-2 rounded-xl border border-gray-300 text-xs font-semibold outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              )}
            </div>

            {/* Tab 1: Grouped DOs */}
            {activeTab === "dos" && (
              <div className="divide-y divide-gray-100 max-h-[540px] overflow-y-auto">
                {filteredDOs.length === 0 ? (
                  <div className="p-10 text-center text-gray-400 font-bold text-sm">
                    No grouped Distribution Orders match your filter.
                  </div>
                ) : (
                  filteredDOs.map((group) => {
                    const expanded = !!expandedGroups[group.groupKey]
                    return (
                      <div key={group.groupKey} className="p-4 hover:bg-slate-50/70 transition-colors">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedGroups((prev) => ({
                                  ...prev,
                                  [group.groupKey]: !prev[group.groupKey],
                                }))
                              }
                              className="p-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-700"
                            >
                              {expanded ? (
                                <ChevronDown className="w-4 h-4" />
                              ) : (
                                <ChevronRight className="w-4 h-4" />
                              )}
                            </button>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs font-black text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                                  {group.dateISO}
                                </span>
                                <span className="text-sm font-black text-gray-900 uppercase">
                                  {group.destination}
                                </span>
                                {group.vehicleNo ? (
                                  <span className="text-xs font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.5 rounded-md">
                                    {group.vehicleNo}
                                  </span>
                                ) : (
                                  <span className="text-xs font-semibold text-gray-400 italic">
                                    No Plate
                                  </span>
                                )}
                              </div>
                              <p className="text-xs font-semibold text-gray-500 mt-0.5">
                                {group.items.length} line item{group.items.length > 1 ? "s" : ""} ·{" "}
                                <span className="text-gray-900 font-black">
                                  {group.totalCartons.toLocaleString()} ctn
                                  {group.totalLooseBottles > 0 ? ` + ${group.totalLooseBottles} btl` : ""}
                                </span>
                                {group.sheetName ? ` · ${group.sheetName}` : ""}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <select
                              value={group.distributionMethod}
                              onChange={(e) =>
                                updateGroupMethod(group.groupKey, e.target.value as DistributionMethod)
                              }
                              className="px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-bold text-gray-800 outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              {DISTRIBUTION_METHODS.map((m) => (
                                <option key={m} value={m}>
                                  {m}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => excludeGroup(group.groupKey)}
                              className="px-2.5 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold"
                            >
                              Exclude
                            </button>
                          </div>
                        </div>

                        {expanded && (
                          <div className="mt-3 ml-9 overflow-x-auto">
                            <table className="w-full text-xs border border-gray-200 rounded-xl overflow-hidden">
                              <thead className="bg-gray-100 text-gray-600 font-black uppercase">
                                <tr>
                                  <th className="px-3 py-2 text-left">Include</th>
                                  <th className="px-3 py-2 text-left">Excel Row</th>
                                  <th className="px-3 py-2 text-left">Batch No</th>
                                  <th className="px-3 py-2 text-left">SKU</th>
                                  <th className="px-3 py-2 text-right">Qty (Ctn)</th>
                                  <th className="px-3 py-2 text-left">Notes</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-gray-100 bg-white">
                                {group.rowIds.map((rowId) => {
                                  const item = outRowById.get(rowId)
                                  if (!item) return null
                                  return (
                                    <tr key={item.id}>
                                      <td className="px-3 py-2">
                                        <input
                                          type="checkbox"
                                          checked={item.included}
                                          onChange={() => toggleOutRow(item.id)}
                                          className="w-4 h-4 accent-blue-600"
                                        />
                                      </td>
                                      <td className="px-3 py-2 font-mono text-gray-500">#{item.rowNumber}</td>
                                      <td className="px-3 py-2 font-black text-gray-900">{item.batchNumber}</td>
                                      <td className="px-3 py-2 font-semibold text-gray-700">
                                        {getSkuLabel(item.sku)}
                                      </td>
                                      <td className="px-3 py-2 text-right font-black text-blue-700">
                                        {formatStockQty(item.sku, item.totalBottles)}
                                      </td>
                                      <td className="px-3 py-2 text-amber-700 font-medium">
                                        {item.warnings.join(" · ") || "Clean"}
                                      </td>
                                    </tr>
                                  )
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )
                  })
                )}
              </div>
            )}

            {/* Tab 2: Transfer IN Rows */}
            {activeTab === "in" && (
              <div className="max-h-[540px] overflow-auto">
                <table className="w-full text-xs">
                  <thead className="bg-gray-50 text-gray-500 font-black uppercase sticky top-0 border-b border-gray-200">
                    <tr>
                      <th className="px-4 py-3 text-left">Include</th>
                      <th className="px-4 py-3 text-left">Row</th>
                      <th className="px-4 py-3 text-left">Date</th>
                      <th className="px-4 py-3 text-left">Batch No</th>
                      <th className="px-4 py-3 text-left">SKU</th>
                      <th className="px-4 py-3 text-right">Qty (Ctn)</th>
                      <th className="px-4 py-3 text-left">Remarks</th>
                      <th className="px-4 py-3 text-left">Cleaning Notes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredInRows.map((row) => (
                      <tr key={row.id} className={row.included ? "bg-white" : "bg-gray-50 opacity-50"}>
                        <td className="px-4 py-2.5">
                          <input
                            type="checkbox"
                            checked={row.included}
                            onChange={() => toggleInRow(row.id)}
                            className="w-4 h-4 accent-emerald-600"
                          />
                        </td>
                        <td className="px-4 py-2.5 font-mono text-gray-400">#{row.rowNumber}</td>
                        <td className="px-4 py-2.5 font-bold text-gray-800">{row.dateISO}</td>
                        <td className="px-4 py-2.5 font-black text-gray-900">{row.batchNumber}</td>
                        <td className="px-4 py-2.5 font-semibold text-gray-700">{getSkuLabel(row.sku)}</td>
                        <td className="px-4 py-2.5 text-right font-black text-emerald-700">
                          {formatStockQty(row.sku, row.totalBottles)}
                        </td>
                        <td className="px-4 py-2.5 font-semibold text-gray-600">
                          {row.isReturn && (
                            <span className="mr-1.5 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-black uppercase">
                              RETURN
                            </span>
                          )}
                          {row.remarks}
                        </td>
                        <td className="px-4 py-2.5 text-amber-700 font-medium">
                          {row.warnings.join(" · ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Tab 3: Duplicates & Auto-Fixes */}
            {activeTab === "warnings" && (
              <div className="max-h-[540px] overflow-auto p-4 space-y-4">
                {parsedData.warnings.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider">
                      Workbook Audit Notes ({parsedData.warnings.length})
                    </h4>
                    <div className="space-y-1.5">
                      {parsedData.warnings.slice(0, 80).map((w, idx) => (
                        <div
                          key={idx}
                          className={`px-3.5 py-2.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                            w.severity === "duplicate"
                              ? "bg-rose-50 border-rose-200 text-rose-800"
                              : "bg-amber-50 border-amber-200 text-amber-900"
                          }`}
                        >
                          <span className="font-mono font-black">Row #{w.rowNumber}</span>
                          <span className="px-1.5 py-0.5 rounded bg-white/70 text-[10px] font-black uppercase">
                            {w.side}
                          </span>
                          <span>{w.message}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {duplicateOutRows.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-black uppercase text-gray-500 tracking-wider">
                      Flagged OUT Rows (Toggle to Override)
                    </h4>
                    <table className="w-full text-xs border border-gray-200 rounded-xl overflow-hidden">
                      <thead className="bg-gray-50 font-black uppercase text-gray-500">
                        <tr>
                          <th className="px-3 py-2 text-left">Include</th>
                          <th className="px-3 py-2 text-left">Row</th>
                          <th className="px-3 py-2 text-left">Date</th>
                          <th className="px-3 py-2 text-left">Batch</th>
                          <th className="px-3 py-2 text-left">Destination / Plate</th>
                          <th className="px-3 py-2 text-right">Qty</th>
                          <th className="px-3 py-2 text-left">Status</th>
                          <th className="px-3 py-2 text-left">Reason / Auto-Fix</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {duplicateOutRows.map((row) => (
                          <tr
                            key={row.id}
                            className={row.isDuplicate ? "bg-rose-50/50" : "bg-white"}
                          >
                            <td className="px-3 py-2">
                              <input
                                type="checkbox"
                                checked={row.included}
                                onChange={() => toggleOutRow(row.id)}
                                className="w-4 h-4 accent-rose-600"
                              />
                            </td>
                            <td className="px-3 py-2 font-mono text-gray-500">#{row.rowNumber}</td>
                            <td className="px-3 py-2 font-bold">{row.dateISO}</td>
                            <td className="px-3 py-2 font-black">{row.batchNumber}</td>
                            <td className="px-3 py-2 font-semibold">
                              {row.destination} {row.vehicleNo ? `(${row.vehicleNo})` : ""}
                            </td>
                            <td className="px-3 py-2 text-right font-black">
                              {formatStockQty(row.sku, row.totalBottles)}
                            </td>
                            <td className="px-3 py-2 font-mono text-[11px]">{row.statusRaw}</td>
                            <td className="px-3 py-2 text-gray-700 font-medium">
                              {row.warnings.join(" · ")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Opening Stock Auto-Topups */}
            {activeTab === "topups" && (
              <div className="max-h-[540px] overflow-auto">
                {parsedData.openingTopups.length === 0 ? (
                  <div className="p-10 text-center text-emerald-700 font-bold text-sm">
                    All batches have sufficient live inventory balance — no Opening Stock top-ups needed!
                  </div>
                ) : (
                  <table className="w-full text-xs">
                    <thead className="bg-amber-50 text-amber-900 font-black uppercase sticky top-0 border-b border-amber-200">
                      <tr>
                        <th className="px-4 py-3 text-left">SKU</th>
                        <th className="px-4 py-3 text-left">Batch No</th>
                        <th className="px-4 py-3 text-right">Current DB Bal</th>
                        <th className="px-4 py-3 text-right">Excel IN</th>
                        <th className="px-4 py-3 text-right">Excel OUT</th>
                        <th className="px-4 py-3 text-right">Auto Opening Stock Top-Up</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {parsedData.openingTopups.map((t) => (
                        <tr key={`${t.sku}-${t.batchNumber}`}>
                          <td className="px-4 py-2.5 font-semibold text-gray-700">
                            {getSkuLabel(t.sku)}
                          </td>
                          <td className="px-4 py-2.5 font-black text-gray-900">{t.batchNumber}</td>
                          <td className="px-4 py-2.5 text-right font-semibold text-gray-600">
                            {t.currentBalance.toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold text-emerald-700">
                            +{t.plannedIn.toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right font-bold text-blue-700">
                            -{t.plannedOut.toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5 text-right font-black text-amber-700">
                            +{t.shortfall.toLocaleString()} ctn
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* Commit Action Footer */}
            <div className="bg-slate-50 border-t border-gray-200 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="text-xs font-semibold text-gray-600">
                Ready to commit{" "}
                <span className="font-black text-emerald-700">
                  {liveStats.includedIn} IN transfers ({liveStats.totalInCartons.toLocaleString()} ctn)
                </span>{" "}
                and{" "}
                <span className="font-black text-blue-700">
                  {liveStats.doCount} DOs + GatePasses ({liveStats.totalOutCartons.toLocaleString()} ctn)
                </span>{" "}
                into Warehouse.
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={committing}
                  className="px-4 py-3 rounded-xl bg-white border border-gray-300 text-gray-700 hover:bg-gray-100 text-xs font-black uppercase tracking-wider"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  disabled={committing || (liveStats.includedIn === 0 && liveStats.includedOut === 0)}
                  className="inline-flex items-center px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {committing ? (
                    <>
                      <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Importing to Warehouse...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-4 h-4 mr-2" /> Confirm &amp; Import to Warehouse
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {commitError && (
            <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm font-bold flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <span>{commitError}</span>
            </div>
          )}
        </div>
      )}

      {/* Import History */}
      <div className="bg-white rounded-3xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex items-center gap-2.5">
          <History className="w-5 h-5 text-slate-600" />
          <h3 className="text-sm font-black uppercase tracking-wider text-gray-900">
            Recent Warehouse Excel AI Imports
          </h3>
        </div>
        {history.length === 0 ? (
          <div className="p-8 text-center text-gray-400 text-sm font-semibold">
            No Excel AI imports recorded yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-gray-500 font-black uppercase">
                <tr>
                  <th className="px-5 py-3 text-left">File Name</th>
                  <th className="px-5 py-3 text-left">Period</th>
                  <th className="px-5 py-3 text-right">IN Rows</th>
                  <th className="px-5 py-3 text-right">DOs &amp; GatePasses</th>
                  <th className="px-5 py-3 text-right">Opening Top-Ups</th>
                  <th className="px-5 py-3 text-right">Duplicates Skipped</th>
                  <th className="px-5 py-3 text-left">Imported By</th>
                  <th className="px-5 py-3 text-left">Timestamp</th>
                  <th className="px-5 py-3 text-center">Status / Rollback</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {history.map((item) => (
                  <tr key={item.id} className={`hover:bg-gray-50 ${item.status === "ROLLED_BACK" ? "opacity-55" : ""}`}>
                    <td className="px-5 py-3 font-bold text-gray-900">
                      <div className="flex items-center gap-2">
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{item.fileName}</span>
                      </div>
                      <span className="text-[10px] text-gray-400 font-semibold">{item.sheetName}</span>
                    </td>
                    <td className="px-5 py-3 font-bold text-slate-700">
                      {MONTH_NAMES[item.periodMonth - 1]} {item.periodYear}
                    </td>
                    <td className="px-5 py-3 text-right font-black text-emerald-700">
                      {item.inRowsCount.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-right font-black text-blue-700">
                      {item.doCreatedCount.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-right font-bold text-amber-700">
                      {item.openingTopupCount.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-gray-500">
                      {item.skippedDuplicates.toLocaleString()}
                    </td>
                    <td className="px-5 py-3 font-semibold text-gray-700">{item.importedByName}</td>
                    <td className="px-5 py-3 text-gray-500">
                      {new Date(item.createdAt).toLocaleString("en-GB")}
                    </td>
                    <td className="px-5 py-3 text-center">
                      {item.status === "ROLLED_BACK" ? (
                        <span className="px-2 py-0.5 rounded-full bg-gray-200 text-gray-600 text-[10px] font-black uppercase">
                          Rolled Back
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={rollingBackId === item.id}
                          onClick={() => handleRollbackBatch(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-black uppercase disabled:opacity-40"
                        >
                          <RotateCcw className="w-3 h-3" />
                          {rollingBackId === item.id ? "Rolling Back..." : "Rollback"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
