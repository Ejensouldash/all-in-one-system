"use client"

import { useRef, useState } from "react"
import {
  X,
  Upload,
  Sparkles,
  Loader2,
  FileText,
  CheckCircle2,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Search,
  Building2,
  FlaskConical,
  Link2,
} from "lucide-react"
import {
  COA_VERDICT_OPTIONS,
  type ExtractedCoaDocument,
  type ExtractedCoaSample,
} from "@/lib/production/productHoldReleaseTypes"

interface MatchRowCandidate {
  rowKey: string
  productionDate: string
  dateDisplay: string
  sku: string
  bottleSize: string
  batchNo: string
  allocationType: string
  quantity: number
  decisionLabel: string
}

interface EditableSampleState {
  sampleIndex: number
  sample: ExtractedCoaSample
  batchNo: string
  bottleSize: "425" | "800" | "UNKNOWN"
  selectedRowKeys: string[]
  verdictLabel: string
  verdictNotes: string
  expanded: boolean
  manualSearch: string
}

interface AnalyzeResponse {
  tempUpload: {
    r2ObjectKey: string
    fileName: string
    fileSizeBytes: number
    mimeType: string
  }
  aiModel: string
  extracted: ExtractedCoaDocument
  rawAiJson: unknown
  sampleMatches: Array<{
    sampleIndex: number
    sample: ExtractedCoaSample
    matchedRowKeys: string[]
    matchedRows: MatchRowCandidate[]
  }>
  availableRows: MatchRowCandidate[]
}

interface CoaUploadModalProps {
  open: boolean
  onClose: () => void
  onConfirmed: () => void
}

export function CoaUploadModal({ open, onClose, onConfirmed }: CoaUploadModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<"UPLOAD" | "REVIEW">("UPLOAD")
  const [analyzing, setAnalyzing] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragActive, setDragActive] = useState(false)

  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null)
  const [samplesState, setSamplesState] = useState<EditableSampleState[]>([])

  if (!open) return null

  const cleanupTempUpload = async (r2ObjectKey?: string) => {
    if (!r2ObjectKey) return
    await fetch(
      `/api/production/product-hold-release/coa/confirm?key=${encodeURIComponent(r2ObjectKey)}`,
      { method: "DELETE" },
    ).catch(() => {})
  }

  const handleClose = async () => {
    if (analyzing || confirming) return
    if (analysis?.tempUpload?.r2ObjectKey) {
      await cleanupTempUpload(analysis.tempUpload.r2ObjectKey)
    }
    resetState()
    onClose()
  }

  const resetState = () => {
    setStep("UPLOAD")
    setAnalyzing(false)
    setConfirming(false)
    setError(null)
    setAnalysis(null)
    setSamplesState([])
  }

  const handleFileSelected = async (file: File) => {
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setError("Please upload a valid PDF document.")
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("PDF file exceeds the 25 MB size limit.")
      return
    }

    setError(null)
    setAnalyzing(true)
    try {
      const formData = new FormData()
      formData.append("file", file)

      const res = await fetch("/api/production/product-hold-release/coa/analyze", {
        method: "POST",
        body: formData,
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error || "AI failed to analyze the COA PDF.")
      }

      const data = json as AnalyzeResponse
      const isPrelim = data.extracted.reportStage === "PRELIMINARY"
      setAnalysis(data)
      setSamplesState(
        data.sampleMatches.map((m, idx) => ({
          sampleIndex: m.sampleIndex,
          sample: m.sample,
          batchNo: m.sample.batchNo,
          bottleSize: m.sample.bottleSize,
          selectedRowKeys: m.matchedRowKeys,
          // Preliminary reports default to PENDING so QC can finalize to PASSED/FAILED once settled
          verdictLabel: isPrelim ? "PENDING" : "",
          verdictNotes: "",
          expanded: idx === 0,
          manualSearch: "",
        })),
      )
      setStep("REVIEW")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to upload and analyze PDF.")
    } finally {
      setAnalyzing(false)
    }
  }

  const rematchRows = (batchNo: string, bottleSize: "425" | "800" | "UNKNOWN") => {
    if (!analysis) return []
    const norm = batchNo.trim().toUpperCase()
    if (!norm) return []
    return analysis.availableRows
      .filter((r) => {
        if (r.batchNo.trim().toUpperCase() !== norm) return false
        if (bottleSize === "UNKNOWN") return true
        return r.bottleSize === bottleSize
      })
      .map((r) => r.rowKey)
  }

  const updateSample = (idx: number, updater: (prev: EditableSampleState) => EditableSampleState) => {
    setSamplesState((prev) => prev.map((s, i) => (i === idx ? updater(s) : s)))
  }

  const applyVerdictToAll = (verdict: string) => {
    setSamplesState((prev) => prev.map((s) => ({ ...s, verdictLabel: verdict })))
  }

  const toggleRowKey = (sampleIdx: number, rowKey: string) => {
    updateSample(sampleIdx, (prev) => {
      const exists = prev.selectedRowKeys.includes(rowKey)
      return {
        ...prev,
        selectedRowKeys: exists
          ? prev.selectedRowKeys.filter((k) => k !== rowKey)
          : [...prev.selectedRowKeys, rowKey],
      }
    })
  }

  const handleConfirmAll = async () => {
    if (!analysis) return

    const missingVerdict = samplesState.find((s) => !s.verdictLabel.trim())
    if (missingVerdict) {
      setError(
        `Please select a QC Verdict (e.g. COA PASSED / COA FAILED) for sample "${
          missingVerdict.batchNo || missingVerdict.sample.sampleMarkingRaw
        }" before confirming.`,
      )
      return
    }

    setError(null)
    setConfirming(true)

    try {
      const rowMap = new Map(analysis.availableRows.map((r) => [r.rowKey, r]))

      const payload = {
        tempUpload: analysis.tempUpload,
        aiModel: analysis.aiModel,
        rawAiJson: analysis.rawAiJson,
        documentMeta: {
          labVendorName: analysis.extracted.labVendorName,
          labAddress: analysis.extracted.labAddress,
          labContact: analysis.extracted.labContact,
          labJobNo: analysis.extracted.labJobNo,
          reportStage: analysis.extracted.reportStage,
          reportedDate: analysis.extracted.reportedDate,
          sampleReceivedDate: analysis.extracted.sampleReceivedDate,
          testingPeriod: analysis.extracted.testingPeriod,
          sampleCondition: analysis.extracted.sampleCondition,
          confidence: analysis.extracted.confidence,
          warnings: analysis.extracted.warnings,
        },
        samples: samplesState.map((s) => ({
          reportNo: s.sample.reportNo,
          sampleId: s.sample.sampleId,
          sampleMarkingRaw: s.sample.sampleMarkingRaw,
          batchNo: s.batchNo.trim().toUpperCase(),
          bottleSize: s.bottleSize,
          sampleDescription: s.sample.sampleDescription,
          pageRange: s.sample.pageRange,
          testResults: s.sample.testResults,
          verdictLabel: s.verdictLabel.trim().toUpperCase(),
          verdictNotes: s.verdictNotes.trim(),
          targetRows: s.selectedRowKeys
            .map((key) => rowMap.get(key))
            .filter(Boolean)
            .map((r) => ({
              productionDate: r!.productionDate,
              sku: r!.sku,
              batchNo: r!.batchNo,
              allocationType: r!.allocationType,
            })),
        })),
      }

      const res = await fetch("/api/production/product-hold-release/coa/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json?.error || "Failed to save confirmed COA report.")
      }

      resetState()
      onConfirmed()
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save COA report.")
    } finally {
      setConfirming(false)
    }
  }

  const totalLinkedRows = samplesState.reduce((acc, s) => acc + s.selectedRowKeys.length, 0)
  const allHaveVerdict = samplesState.length > 0 && samplesState.every((s) => s.verdictLabel.trim().length > 0)

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="bg-white w-full max-w-5xl max-h-[92vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-500/20 border border-indigo-400/30 rounded-xl">
              <Sparkles className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <h2 className="text-lg font-black uppercase tracking-tight">
                {step === "UPLOAD"
                  ? "Upload Lab COA PDF (AI Auto-Match)"
                  : "Review & Confirm AI Extracted COA"}
              </h2>
              <p className="text-xs text-slate-300 font-medium">
                {step === "UPLOAD"
                  ? "Supports single-sample or multi-sample lab PDFs (e.g. SGS 10-page reports). AI extracts batch numbers, bottle sizes (425ml/800ml), and all test parameters."
                  : "Verify each extracted sample, confirm matching production rows, and select your official QC Lab Verdict."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            disabled={analyzing || confirming}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors disabled:opacity-40"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Error Alert */}
        {error && (
          <div className="mx-6 mt-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-bold flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {step === "UPLOAD" && (
            <div className="py-6">
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) handleFileSelected(file)
                  e.target.value = ""
                }}
              />

              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragActive(true)
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragActive(false)
                  const file = e.dataTransfer.files?.[0]
                  if (file) handleFileSelected(file)
                }}
                onClick={() => !analyzing && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-12 text-center transition-all cursor-pointer ${
                  analyzing
                    ? "border-indigo-300 bg-indigo-50/60 cursor-wait"
                    : dragActive
                    ? "border-indigo-600 bg-indigo-50"
                    : "border-slate-300 hover:border-indigo-500 hover:bg-slate-50"
                }`}
              >
                {analyzing ? (
                  <div className="flex flex-col items-center">
                    <Loader2 className="w-12 h-12 text-indigo-600 animate-spin mb-4" />
                    <h3 className="text-base font-black text-slate-900 uppercase">
                      Uploading &amp; Analyzing PDF with AI...
                    </h3>
                    <p className="text-xs text-slate-600 font-medium mt-1.5 max-w-md">
                      Reading all pages, identifying laboratory details, extracting batch numbers &amp; bottle sizes
                      (425ml / 800ml), and matching against Daily KAR production batches.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col items-center">
                    <div className="p-4 rounded-2xl bg-indigo-100 text-indigo-700 mb-4">
                      <Upload className="w-8 h-8" />
                    </div>
                    <h3 className="text-base font-black text-slate-900 uppercase">
                      Drop COA PDF Here or Click to Browse
                    </h3>
                    <p className="text-xs text-slate-500 font-medium mt-1.5 max-w-md">
                      PDF only, up to 25 MB. Multi-sample lab reports (such as SGS Preliminary or Final Test Reports)
                      are automatically split and matched per batch and bottle size.
                    </p>
                    <span className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-sm hover:bg-indigo-700">
                      <FileText className="w-4 h-4" />
                      Select Lab COA PDF
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {step === "REVIEW" && analysis && (
            <div className="space-y-5">
              {/* Extracted Lab Document Header */}
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center flex-wrap gap-2">
                    <Building2 className="w-4 h-4 text-indigo-600" />
                    <span className="text-sm font-black text-slate-900">
                      {analysis.extracted.labVendorName || "Unknown Laboratory"}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase border ${
                        analysis.extracted.reportStage === "PRELIMINARY"
                          ? "bg-amber-100 text-amber-900 border-amber-300"
                          : analysis.extracted.reportStage === "FINAL"
                          ? "bg-emerald-100 text-emerald-900 border-emerald-300"
                          : "bg-slate-200 text-slate-700 border-slate-300"
                      }`}
                    >
                      {analysis.extracted.reportStage === "PRELIMINARY"
                        ? "Preliminary Report"
                        : analysis.extracted.reportStage === "FINAL"
                        ? "Final Report"
                        : "Report Stage Unknown"}
                    </span>
                  </div>
                  <div className="text-xs text-slate-600 font-medium flex flex-wrap gap-x-4 gap-y-1">
                    <span>
                      <strong>File:</strong> {analysis.tempUpload.fileName}
                    </span>
                    {analysis.extracted.labJobNo && (
                      <span>
                        <strong>Job No:</strong> {analysis.extracted.labJobNo}
                      </span>
                    )}
                    {analysis.extracted.testingPeriod && (
                      <span>
                        <strong>Testing Period:</strong> {analysis.extracted.testingPeriod}
                      </span>
                    )}
                    {analysis.extracted.reportedDate && (
                      <span>
                        <strong>Reported:</strong> {analysis.extracted.reportedDate}
                      </span>
                    )}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-black uppercase text-indigo-700">
                    {samplesState.length} Sample{samplesState.length === 1 ? "" : "s"} Extracted
                  </div>
                  <div className="text-[11px] font-semibold text-slate-500">
                    {totalLinkedRows} Production Row{totalLinkedRows === 1 ? "" : "s"} Matched
                  </div>
                </div>
              </div>

              {/* Warnings */}
              {analysis.extracted.warnings.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs space-y-1">
                  <div className="font-black uppercase flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Document Notes &amp; Warnings
                  </div>
                  <ul className="list-disc pl-5 font-medium space-y-0.5">
                    {analysis.extracted.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Quick Apply Verdict to All */}
              <div className="p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="text-xs font-bold text-indigo-950">
                  QC Official Verdict (Human Verification Required):
                  <span className="font-medium text-indigo-800 ml-1">
                    {analysis.extracted.reportStage === "PRELIMINARY"
                      ? "Preliminary Report detected — pre-set to PENDING. QC can finalize to COA PASSED / FAILED once settled."
                      : "Select per sample below, or quick-apply to all samples:"}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {COA_VERDICT_OPTIONS.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => applyVerdictToAll(opt)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black uppercase border transition-colors ${
                        opt === "COA PASSED" || opt === "ND"
                          ? "bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-100"
                          : opt === "PENDING"
                          ? "bg-white border-amber-300 text-amber-800 hover:bg-amber-100"
                          : "bg-white border-red-300 text-red-800 hover:bg-red-100"
                      }`}
                    >
                      All: {opt}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sample Cards */}
              <div className="space-y-4">
                {samplesState.map((sState, idx) => {
                  const rowMap = new Map(analysis.availableRows.map((r) => [r.rowKey, r]))
                  const autoRows = analysis.availableRows.filter(
                    (r) =>
                      r.batchNo.toUpperCase() === sState.batchNo.trim().toUpperCase() &&
                      (sState.bottleSize === "UNKNOWN" || r.bottleSize === sState.bottleSize),
                  )
                  const selectedExtraRows = sState.selectedRowKeys
                    .filter((k) => !autoRows.some((ar) => ar.rowKey === k))
                    .map((k) => rowMap.get(k))
                    .filter(Boolean) as MatchRowCandidate[]
                  const displayedRows = [...autoRows, ...selectedExtraRows]

                  const manualQuery = sState.manualSearch.trim().toLowerCase()
                  const manualCandidates =
                    manualQuery.length >= 2
                      ? analysis.availableRows
                          .filter(
                            (r) =>
                              !displayedRows.some((d) => d.rowKey === r.rowKey) &&
                              `${r.batchNo} ${r.sku} ${r.dateDisplay} ${r.allocationType}`
                                .toLowerCase()
                                .includes(manualQuery),
                          )
                          .slice(0, 6)
                      : []

                  return (
                    <div
                      key={`${sState.sampleIndex}-${idx}`}
                      className="rounded-xl border-2 border-slate-200 overflow-hidden bg-white shadow-xs"
                    >
                      {/* Sample Header */}
                      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                        <div className="flex items-center flex-wrap gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[11px] font-black">
                            Sample {idx + 1} / {samplesState.length}
                          </span>
                          <span className="text-sm font-black text-slate-900 font-mono">
                            {sState.sample.sampleMarkingRaw}
                          </span>
                          {sState.sample.reportNo && (
                            <span className="text-xs font-mono text-slate-500">({sState.sample.reportNo})</span>
                          )}
                          {sState.sample.pageRange && (
                            <span className="text-[11px] font-bold text-slate-500">
                              Pages {sState.sample.pageRange}
                            </span>
                          )}
                          {sState.sample.hasAttentionFlags ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-red-800 border border-red-300">
                              <AlertTriangle className="w-3 h-3" />
                              {sState.sample.attentionCount} Parameter(s) Flagged
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3" />
                              Readings Look Normal
                            </span>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => updateSample(idx, (p) => ({ ...p, expanded: !p.expanded }))}
                          className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 hover:text-indigo-900"
                        >
                          <FlaskConical className="w-3.5 h-3.5" />
                          {sState.expanded ? "Hide" : "View"} Test Parameters ({sState.sample.testResults.length})
                          {sState.expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </button>
                      </div>

                      {/* Editable Match Controls + Verdict Selection */}
                      <div className="p-4 space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                          <div className="md:col-span-3">
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                              Batch Number
                            </label>
                            <input
                              type="text"
                              value={sState.batchNo}
                              onChange={(e) => {
                                const nextBatch = e.target.value.toUpperCase()
                                updateSample(idx, (p) => ({
                                  ...p,
                                  batchNo: nextBatch,
                                  selectedRowKeys: rematchRows(nextBatch, p.bottleSize),
                                }))
                              }}
                              className="w-full px-3 py-1.5 text-xs font-mono font-bold border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                              placeholder="e.g. 054726-01"
                            />
                          </div>

                          <div className="md:col-span-2">
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                              Bottle Size
                            </label>
                            <select
                              value={sState.bottleSize}
                              onChange={(e) => {
                                const nextBottle = e.target.value as "425" | "800" | "UNKNOWN"
                                updateSample(idx, (p) => ({
                                  ...p,
                                  bottleSize: nextBottle,
                                  selectedRowKeys: rematchRows(p.batchNo, nextBottle),
                                }))
                              }}
                              className="w-full px-2.5 py-1.5 text-xs font-bold border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-indigo-500"
                            >
                              <option value="425">425 ml</option>
                              <option value="800">800 ml</option>
                              <option value="UNKNOWN">Any Size</option>
                            </select>
                          </div>

                          <div className="md:col-span-4">
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                              QC Verdict <span className="text-red-600">*</span>
                            </label>
                            <div className="flex flex-wrap gap-1">
                              {COA_VERDICT_OPTIONS.map((opt) => {
                                const isSelected = sState.verdictLabel === opt
                                return (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => updateSample(idx, (p) => ({ ...p, verdictLabel: opt }))}
                                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-black uppercase border transition-all ${
                                      isSelected
                                        ? opt === "COA PASSED" || opt === "ND"
                                          ? "bg-emerald-600 text-white border-emerald-700 shadow-xs"
                                          : opt === "PENDING"
                                          ? "bg-amber-500 text-white border-amber-600 shadow-xs"
                                          : "bg-red-600 text-white border-red-700 shadow-xs"
                                        : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
                                    }`}
                                  >
                                    {opt}
                                  </button>
                                )
                              })}
                            </div>
                          </div>

                          <div className="md:col-span-3">
                            <label className="block text-[10px] font-black uppercase text-slate-500 mb-1">
                              QC Verdict Note (Optional)
                            </label>
                            <input
                              type="text"
                              value={sState.verdictNotes}
                              onChange={(e) => updateSample(idx, (p) => ({ ...p, verdictNotes: e.target.value }))}
                              className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                              placeholder="Optional remarks..."
                            />
                          </div>
                        </div>

                        {/* Matched Production Rows */}
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-black uppercase text-slate-600 flex items-center gap-1.5">
                              <Link2 className="w-3.5 h-3.5 text-indigo-600" />
                              Matched Daily KAR Production Rows ({sState.selectedRowKeys.length} selected)
                            </span>
                            {displayedRows.length === 0 && (
                              <span className="text-[11px] font-bold text-amber-700">
                                No auto-match found in Daily KAR (since 01/10/2026)
                              </span>
                            )}
                          </div>

                          {displayedRows.length > 0 && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                              {displayedRows.map((row) => {
                                const checked = sState.selectedRowKeys.includes(row.rowKey)
                                return (
                                  <label
                                    key={row.rowKey}
                                    className={`flex items-center gap-2 p-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                                      checked
                                        ? "bg-indigo-50 border-indigo-400 text-indigo-950"
                                        : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleRowKey(idx, row.rowKey)}
                                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                                    />
                                    <div className="min-w-0 flex-1">
                                      <div className="font-black">
                                        {row.sku} • <span className="font-mono">{row.batchNo}</span>
                                        {row.allocationType !== "STANDARD" && (
                                          <span className="ml-1 text-[10px] font-bold text-amber-700">
                                            ({row.allocationType})
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-slate-500 font-medium">
                                        {row.dateDisplay} • Qty: {row.quantity} • Current: {row.decisionLabel}
                                      </div>
                                    </div>
                                  </label>
                                )
                              })}
                            </div>
                          )}

                          {/* Manual Search to Link Another Row */}
                          <div className="pt-1">
                            <div className="relative">
                              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
                              <input
                                type="text"
                                value={sState.manualSearch}
                                onChange={(e) => updateSample(idx, (p) => ({ ...p, manualSearch: e.target.value }))}
                                placeholder="Need to link another row manually? Search by batch number or SKU..."
                                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-indigo-400"
                              />
                            </div>
                            {manualCandidates.length > 0 && (
                              <div className="mt-1.5 border border-slate-200 rounded-lg bg-white divide-y divide-slate-100">
                                {manualCandidates.map((cand) => (
                                  <button
                                    key={cand.rowKey}
                                    type="button"
                                    onClick={() => {
                                      toggleRowKey(idx, cand.rowKey)
                                      updateSample(idx, (p) => ({ ...p, manualSearch: "" }))
                                    }}
                                    className="w-full text-left px-3 py-1.5 text-xs hover:bg-indigo-50 flex items-center justify-between"
                                  >
                                    <span>
                                      <strong>{cand.sku}</strong> •{" "}
                                      <span className="font-mono font-bold">{cand.batchNo}</span> ({cand.allocationType}
                                      ) — {cand.dateDisplay}
                                    </span>
                                    <span className="text-[11px] font-black text-indigo-700">+ Link Row</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Collapsible Extracted Test Results Table */}
                        {sState.expanded && (
                          <div className="border border-slate-200 rounded-xl overflow-hidden">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="bg-slate-100 text-slate-700 font-black uppercase text-[10px] border-b border-slate-200">
                                  <th className="py-2 px-2.5 border-r border-slate-200">Test Parameter</th>
                                  <th className="py-2 px-2.5 border-r border-slate-200 text-center w-20">Unit</th>
                                  <th className="py-2 px-2.5 border-r border-slate-200">Method</th>
                                  <th className="py-2 px-2.5 border-r border-slate-200 text-center w-28">Result</th>
                                  <th className="py-2 px-2.5 text-center w-24">QC Cue</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-100">
                                {sState.sample.testResults.map((tr, tIdx) => (
                                  <tr
                                    key={`${tr.parameter}-${tIdx}`}
                                    className={tr.qcFlag === "ATTENTION" ? "bg-red-50/70" : ""}
                                  >
                                    <td className="py-1.5 px-2.5 border-r border-slate-100 font-bold text-slate-800">
                                      {tr.parameter}
                                    </td>
                                    <td className="py-1.5 px-2.5 border-r border-slate-100 text-center font-mono text-slate-500">
                                      {tr.unit || "-"}
                                    </td>
                                    <td className="py-1.5 px-2.5 border-r border-slate-100 text-slate-500">
                                      {tr.testMethod || "-"}
                                    </td>
                                    <td className="py-1.5 px-2.5 border-r border-slate-100 text-center font-mono font-black text-slate-900">
                                      {tr.result}
                                    </td>
                                    <td className="py-1.5 px-2.5 text-center">
                                      {tr.qcFlag === "ATTENTION" ? (
                                        <span className="text-[10px] font-black text-red-700" title={tr.qcHint}>
                                          Review
                                        </span>
                                      ) : tr.qcFlag === "OK" ? (
                                        <span className="text-[10px] font-bold text-emerald-700" title={tr.qcHint}>
                                          Normal
                                        </span>
                                      ) : (
                                        <span className="text-[10px] text-slate-400">—</span>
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
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={analyzing || confirming}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-xs font-black uppercase tracking-wider disabled:opacity-50"
          >
            Cancel
          </button>

          {step === "REVIEW" && (
            <div className="flex items-center gap-3">
              {!allHaveVerdict && (
                <span className="text-xs font-bold text-amber-700">
                  Select a QC Verdict for every sample to continue
                </span>
              )}
              <button
                type="button"
                onClick={handleConfirmAll}
                disabled={confirming || !allHaveVerdict}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-black uppercase tracking-wider shadow-sm transition-colors"
              >
                {confirming ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving &amp; Linking...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Confirm &amp; Attach All ({samplesState.length} Sample{samplesState.length === 1 ? "" : "s"} →{" "}
                    {totalLinkedRows} Row{totalLinkedRows === 1 ? "" : "s"})
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
