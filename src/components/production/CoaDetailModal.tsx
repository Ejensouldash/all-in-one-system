"use client"

import { useState } from "react"
import {
  X,
  FileText,
  ExternalLink,
  Download,
  Building2,
  Calendar,
  FlaskConical,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  UserCheck,
  MapPin,
  Phone,
  Hash,
  Clock,
  Loader2,
  PencilLine,
} from "lucide-react"
import {
  COA_VERDICT_OPTIONS,
  type CoaSampleAttachment,
} from "@/lib/production/productHoldReleaseTypes"

interface CoaDetailModalProps {
  open: boolean
  onClose: () => void
  batchNo: string
  sku: string
  attachments: CoaSampleAttachment[]
  onUploadNew?: () => void
  onVerdictUpdated?: (newVerdict: string) => void
}

function verdictStyle(verdict: string) {
  const upper = (verdict || "").toUpperCase()
  if (upper.includes("PASS") || upper === "ND") {
    return "bg-emerald-100 text-emerald-900 border-emerald-300"
  }
  if (upper.includes("FAIL") || upper.includes("DETECT")) {
    return "bg-red-100 text-red-900 border-red-300"
  }
  return "bg-amber-100 text-amber-900 border-amber-300"
}

export function CoaDetailModal({
  open,
  onClose,
  batchNo,
  sku,
  attachments,
  onUploadNew,
  onVerdictUpdated,
}: CoaDetailModalProps) {
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [editingVerdict, setEditingVerdict] = useState(false)
  const [draftVerdict, setDraftVerdict] = useState("")
  const [draftNotes, setDraftNotes] = useState("")
  const [savingVerdict, setSavingVerdict] = useState(false)
  const [verdictError, setVerdictError] = useState<string | null>(null)

  if (!open || attachments.length === 0) return null

  const active = attachments[Math.min(selectedIdx, attachments.length - 1)]
  const pdfInlineUrl = `/api/production/product-hold-release/coa/pdf?documentId=${encodeURIComponent(active.documentId)}`
  const pdfDownloadUrl = `/api/production/product-hold-release/coa/pdf?documentId=${encodeURIComponent(active.documentId)}&download=true`
  const isPreliminary = active.reportStage === "PRELIMINARY"
  const isPendingVerdict = active.verdictLabel.toUpperCase().startsWith("PENDING")

  const showVerdictEditor = isPendingVerdict || editingVerdict
  const effectiveVerdict = draftVerdict || active.verdictLabel

  const handleSaveVerdict = async () => {
    const nextVerdict = (draftVerdict || active.verdictLabel).trim().toUpperCase()
    if (!nextVerdict) return
    setSavingVerdict(true)
    setVerdictError(null)
    try {
      const res = await fetch("/api/production/product-hold-release/coa/verdict", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sampleId: active.sampleId,
          verdictLabel: nextVerdict,
          verdictNotes: draftNotes.trim() || active.verdictNotes || "",
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || "Failed to update QC verdict.")
      setEditingVerdict(false)
      setDraftVerdict("")
      setDraftNotes("")
      onVerdictUpdated?.(nextVerdict)
      onClose()
    } catch (err) {
      setVerdictError(err instanceof Error ? err.message : "Failed to save QC verdict.")
    } finally {
      setSavingVerdict(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
      <div className="bg-white w-full max-w-4xl max-h-[90vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2 bg-sky-500/20 border border-sky-400/30 rounded-xl shrink-0">
              <FlaskConical className="w-5 h-5 text-sky-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-black tracking-tight uppercase truncate">
                Lab COA Report Details — {batchNo}
              </h2>
              <p className="text-xs text-slate-300 font-semibold">
                SKU: {sku} • Sample Marking: {active.sampleMarkingRaw}
                {active.pageRange ? ` • PDF Pages ${active.pageRange}` : ""}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Multiple attachments switcher (e.g., Preliminary + Final report) */}
        {attachments.length > 1 && (
          <div className="px-6 py-2.5 bg-slate-100 border-b border-slate-200 flex items-center gap-2 overflow-x-auto">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-500 mr-1 shrink-0">
              Attached Reports ({attachments.length}):
            </span>
            {attachments.map((att, idx) => (
              <button
                key={att.linkId}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={`px-3 py-1 rounded-lg text-xs font-bold border transition-colors shrink-0 ${
                  idx === selectedIdx
                    ? "bg-white border-sky-500 text-sky-800 shadow-xs"
                    : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-white"
                }`}
              >
                {att.reportStage === "PRELIMINARY" ? "[PRELIM] " : att.reportStage === "FINAL" ? "[FINAL] " : ""}
                {att.reportNo || att.fileName}
              </button>
            ))}
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Verdict Banner */}
          <div className={`p-4 rounded-xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${verdictStyle(active.verdictLabel)}`}>
            <div className="flex items-start gap-3">
              {active.verdictLabel.toUpperCase().includes("FAIL") ||
              active.verdictLabel.toUpperCase().includes("DETECT") ? (
                <ShieldAlert className="w-6 h-6 shrink-0 mt-0.5" />
              ) : isPendingVerdict ? (
                <Clock className="w-6 h-6 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-6 h-6 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="flex items-center flex-wrap gap-2">
                  <span className="text-base font-black uppercase tracking-wide">{active.verdictLabel}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                      isPreliminary
                        ? "bg-amber-200/80 text-amber-950 border-amber-400"
                        : active.reportStage === "FINAL"
                        ? "bg-emerald-200/80 text-emerald-950 border-emerald-400"
                        : "bg-slate-200 text-slate-800 border-slate-300"
                    }`}
                  >
                    {active.reportStage === "PRELIMINARY"
                      ? "Preliminary Report"
                      : active.reportStage === "FINAL"
                      ? "Final Report"
                      : "Stage Unspecified"}
                  </span>
                </div>
                <div className="text-xs font-semibold opacity-90 mt-1 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5" />
                  Confirmed by {active.confirmedByName || "QC Staff"} on{" "}
                  {new Date(active.confirmedAt).toLocaleString("en-GB")}
                </div>
                {active.verdictNotes && (
                  <p className="text-xs font-semibold mt-1.5 bg-white/60 rounded-lg px-2.5 py-1.5">
                    QC Note: {active.verdictNotes}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href={pdfInlineUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 text-white hover:bg-slate-800 rounded-xl text-xs font-black uppercase tracking-wider transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                View Original PDF
              </a>
              <a
                href={pdfDownloadUrl}
                className="inline-flex items-center gap-1.5 px-3 py-2 bg-white text-slate-800 border border-slate-300 hover:bg-slate-50 rounded-xl text-xs font-black uppercase tracking-wider transition-colors"
                title="Download PDF"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </a>
            </div>
          </div>

          {/* Preliminary Report Disclaimer */}
          {isPreliminary && (
            <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 flex items-start gap-2.5 text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <span className="font-black uppercase">Preliminary Lab Report Notice:</span> Results shown are from a
                preliminary laboratory report and are subject to confirmation in the Final Report. Upload the signed
                Final Report once issued by the lab, or finalize the QC Verdict below once settled.
              </div>
            </div>
          )}

          {/* Finalize / Update QC Verdict Panel */}
          <div className="p-4 rounded-xl bg-indigo-50/70 border border-indigo-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-indigo-950 flex items-center gap-1.5">
                  <PencilLine className="w-3.5 h-3.5 text-indigo-600" />
                  {isPendingVerdict ? "Finalize QC Verdict (Pending Preliminary Review)" : "QC Verdict Control"}
                </h3>
                <p className="text-[11px] font-medium text-indigo-800 mt-0.5">
                  {isPendingVerdict
                    ? "Once the preliminary results are verified/settled, choose the official QC verdict below to update this batch and all rows linked to this sample."
                    : "Need to revise this sample's official QC verdict?"}
                </p>
              </div>
              {!isPendingVerdict && !editingVerdict && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingVerdict(true)
                    setDraftVerdict(active.verdictLabel)
                    setDraftNotes(active.verdictNotes || "")
                  }}
                  className="px-3 py-1.5 rounded-lg bg-white border border-indigo-300 text-indigo-800 hover:bg-indigo-100 text-[11px] font-black uppercase shrink-0"
                >
                  Update Verdict
                </button>
              )}
            </div>

            {showVerdictEditor && (
              <div className="space-y-3 pt-1">
                {verdictError && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                    {verdictError}
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {COA_VERDICT_OPTIONS.map((opt) => {
                    const isSelected = effectiveVerdict === opt
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setDraftVerdict(opt)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase border transition-all cursor-pointer ${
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

                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                    placeholder="Optional QC verification notes..."
                    className="flex-1 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-indigo-500"
                  />
                  <div className="flex items-center gap-2 shrink-0">
                    {!isPendingVerdict && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingVerdict(false)
                          setDraftVerdict("")
                          setDraftNotes("")
                        }}
                        className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold"
                      >
                        Cancel
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSaveVerdict}
                      disabled={savingVerdict || !effectiveVerdict || effectiveVerdict === active.verdictLabel}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 disabled:text-slate-500 text-white text-xs font-black uppercase tracking-wider transition-colors"
                    >
                      {savingVerdict ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Save QC Verdict
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Lab Vendor & Sample Metadata Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-sky-600" />
                Laboratory / Vendor Information
              </h3>
              <div className="text-sm font-black text-slate-900">
                {active.labVendorName || "Not specified"}
              </div>
              {active.labAddress && (
                <div className="text-xs text-slate-600 flex items-start gap-1.5">
                  <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                  <span>{active.labAddress}</span>
                </div>
              )}
              {active.labContact && (
                <div className="text-xs text-slate-600 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                  <span>{active.labContact}</span>
                </div>
              )}
              <div className="pt-1 border-t border-slate-200 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Lab Job No.</span>
                  <span className="font-mono font-bold text-slate-800">{active.labJobNo || "-"}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Report No.</span>
                  <span className="font-mono font-bold text-slate-800">{active.reportNo || "-"}</span>
                </div>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-sky-600" />
                Sample &amp; Testing Timeline
              </h3>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Sample ID</span>
                  <span className="font-mono font-bold text-slate-800 flex items-center gap-1">
                    <Hash className="w-3 h-3 text-slate-400" />
                    {active.labSampleId || "-"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Bottle Size</span>
                  <span className="font-bold text-slate-800">
                    {active.bottleSize !== "UNKNOWN" ? `${active.bottleSize} ml` : "Unspecified"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Sample Received</span>
                  <span className="font-bold text-slate-800">{active.sampleReceivedDate || "-"}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Reported Date</span>
                  <span className="font-bold text-slate-800">{active.reportedDate || "-"}</span>
                </div>
                <div className="col-span-2">
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Testing Period</span>
                  <span className="font-bold text-slate-800">{active.testingPeriod || "-"}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Sample Condition</span>
                  <span className="font-bold text-slate-800">{active.sampleCondition || "-"}</span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-slate-400 block">Source PDF</span>
                  <span className="font-semibold text-slate-700 truncate block" title={active.fileName}>
                    {active.fileName}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Test Results Table */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <FileText className="w-4 h-4 text-sky-600" />
                Laboratory Test Results ({active.testResults.length} Parameters)
              </h3>
              <span className="text-[11px] font-semibold text-slate-500">
                Reference cues are advisory only (KKM Mineral Water Std.)
              </span>
            </div>

            <div className="border border-slate-300 rounded-xl overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-black uppercase text-[11px] border-b border-slate-300">
                    <th className="py-2.5 px-3 border-r border-slate-200">Test Parameter</th>
                    <th className="py-2.5 px-3 border-r border-slate-200 text-center w-24">Unit</th>
                    <th className="py-2.5 px-3 border-r border-slate-200">Test Method</th>
                    <th className="py-2.5 px-3 border-r border-slate-200 text-center w-32">Result</th>
                    <th className="py-2.5 px-3 text-center w-36">QC Cue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {active.testResults.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-6 text-center text-slate-400 font-semibold">
                        No structured test parameters extracted. Click &quot;View Original PDF&quot; to inspect the full report.
                      </td>
                    </tr>
                  ) : (
                    active.testResults.map((param, i) => (
                      <tr
                        key={`${param.parameter}-${i}`}
                        className={param.qcFlag === "ATTENTION" ? "bg-red-50/70" : "hover:bg-slate-50"}
                      >
                        <td className="py-2 px-3 border-r border-slate-200 font-bold text-slate-900">
                          {param.parameter}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-center font-mono text-slate-600">
                          {param.unit || "-"}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-slate-600">
                          {param.testMethod || "-"}
                        </td>
                        <td className="py-2 px-3 border-r border-slate-200 text-center font-mono font-black text-slate-900">
                          {param.result}
                        </td>
                        <td className="py-2 px-3 text-center">
                          {param.qcFlag === "ATTENTION" ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black bg-red-100 text-red-800 border border-red-300"
                              title={param.qcHint}
                            >
                              <AlertTriangle className="w-3 h-3" />
                              Review
                            </span>
                          ) : param.qcFlag === "OK" ? (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200"
                              title={param.qcHint}
                            >
                              <CheckCircle2 className="w-3 h-3" />
                              Normal
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <div>
            {onUploadNew && (
              <button
                type="button"
                onClick={() => {
                  onClose()
                  onUploadNew()
                }}
                className="text-xs font-black uppercase tracking-wider text-sky-700 hover:text-sky-900 underline underline-offset-2"
              >
                + Upload Final / Updated COA PDF
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 text-white hover:bg-slate-800 text-xs font-black uppercase tracking-wider transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
