"use client"

import { useState } from "react"
import Link from "next/link"
import {
  ClipboardList,
  Plus,
  Trash2,
  Copy,
  CheckCircle2,
  ChevronLeft,
  AlertTriangle,
  FileBarChart,
  Save,
  ListChecks,
} from "lucide-react"
import { SignaturePadClient } from "@/components/ui/SignaturePadClient"
import { useMaintenanceDraft } from "../_components/useMaintenanceDraft"
import { DraftBanner, SaveDraftButton } from "../_components/DraftControls"
import {
  IEML_DOC_META,
  QUALIFICATION_STATUS_PRESETS,
  HISTORY_CARD_PRESETS,
  EXTERNAL_CAL_UPDATE_PRESETS,
} from "./constants"
import { createInstrumentMasterListRecords } from "./actions"

function getTodayDateString(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

interface FormRowState {
  key: string
  srNo: string
  instrumentEquipmentName: string
  model: string
  location: string
  qualificationStatus: string
  operationCalibrationSop: string
  historyCard: string
  updateExternalCalibrationSchedule: string
}

interface ExistingInstrumentPreview {
  id: string
  srNo: number | null
  instrumentEquipmentName: string
  model: string | null
  location: string | null
  qualificationStatus: string | null
}

function createEmptyRow(nextSrNo: number): FormRowState {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    srNo: String(nextSrNo),
    instrumentEquipmentName: "",
    model: "",
    location: "",
    qualificationStatus: "",
    operationCalibrationSop: "",
    historyCard: "",
    updateExternalCalibrationSchedule: "",
  }
}

export function IEMLForm({
  userName,
  existingInstruments = [],
}: {
  userName: string
  existingInstruments?: ExistingInstrumentPreview[]
}) {
  const [date, setDate] = useState(getTodayDateString())
  const [preparedBy, setPreparedBy] = useState(userName)
  const [rows, setRows] = useState<FormRowState[]>(() => [
    createEmptyRow(existingInstruments.length + 1),
  ])
  const [signature, setSignature] = useState<string | null>(null)
  const [showExisting, setShowExisting] = useState(false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [successInfo, setSuccessInfo] = useState<{ count: number; date: string } | null>(null)
  const [error, setError] = useState("")

  const draft = useMaintenanceDraft("ieml", {
    values: () => ({ date, preparedBy, rows }),
    apply: (v) => {
      if (v.date) setDate(v.date)
      if (v.preparedBy) setPreparedBy(v.preparedBy)
      if (Array.isArray(v.rows) && v.rows.length > 0) setRows(v.rows)
    },
  })

  function updateRow(key: string, field: keyof Omit<FormRowState, "key">, value: string) {
    setRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, [field]: value } : row))
    )
  }

  function addRow() {
    const maxCurrent = rows.reduce((max, r) => {
      const n = parseInt(r.srNo, 10)
      return Number.isFinite(n) && n > max ? n : max
    }, existingInstruments.length)
    setRows((prev) => [...prev, createEmptyRow(maxCurrent + 1)])
  }

  function duplicateRow(row: FormRowState) {
    const maxCurrent = rows.reduce((max, r) => {
      const n = parseInt(r.srNo, 10)
      return Number.isFinite(n) && n > max ? n : max
    }, existingInstruments.length)
    setRows((prev) => [
      ...prev,
      {
        ...row,
        key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        srNo: String(maxCurrent + 1),
      },
    ])
  }

  function removeRow(key: string) {
    if (rows.length <= 1) return
    setRows((prev) => prev.filter((r) => r.key !== key))
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError("")

    const filledRows = rows.filter((r) => r.instrumentEquipmentName.trim().length > 0)
    if (!date) {
      setError("Please select a record date.")
      return
    }
    if (filledRows.length === 0) {
      setError("Please fill in at least one Instrument/Equipment Name.")
      return
    }
    if (!preparedBy.trim()) {
      setError("Please enter the name under Prepared By.")
      return
    }
    if (!signature) {
      setError("Digital signature (Prepared by) is required before submission.")
      return
    }

    setIsSubmitting(true)
    const res = await createInstrumentMasterListRecords({
      date,
      preparedBy,
      performedSignature: signature,
      rows: filledRows.map((r) => ({
        srNo: r.srNo.trim() ? parseInt(r.srNo, 10) : null,
        instrumentEquipmentName: r.instrumentEquipmentName,
        model: r.model,
        location: r.location,
        qualificationStatus: r.qualificationStatus,
        operationCalibrationSop: r.operationCalibrationSop,
        historyCard: r.historyCard,
        updateExternalCalibrationSchedule: r.updateExternalCalibrationSchedule,
      })),
    })
    setIsSubmitting(false)

    if (res.success) {
      await draft.clearDraft()
      setSuccessInfo({ count: res.count || filledRows.length, date })
      setRows([createEmptyRow(existingInstruments.length + (res.count || filledRows.length) + 1)])
      setSignature(null)
    } else {
      setError(res.error || "Failed to save Instrument Master List records.")
    }
  }

  if (successInfo) {
    return (
      <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-sm border border-gray-100 text-center max-w-2xl mx-auto mt-12">
        <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 className="w-10 h-10 text-emerald-600" />
        </div>
        <h2 className="text-3xl font-black text-gray-900 tracking-tight mb-3 uppercase">
          Instrument Master List Saved
        </h2>
        <p className="text-gray-600 mb-2 font-semibold">
          {IEML_DOC_META.recNo} — {successInfo.count}{" "}
          {successInfo.count === 1 ? "instrument entry" : "instrument entries"} logged.
        </p>
        <p className="text-gray-500 mb-8 text-sm">
          Date: <span className="font-bold text-gray-800">{successInfo.date}</span>. Pending supervisor approval in GMP Summary.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setSuccessInfo(null)}
            className="inline-flex items-center justify-center bg-indigo-600 text-white px-6 py-3 rounded-xl font-bold uppercase tracking-wider text-sm hover:bg-indigo-700 transition-colors shadow-sm"
          >
            Add More Instruments
          </button>
          <Link
            href="/forms/maintenance/summary?formType=ieml"
            className="inline-flex items-center justify-center bg-amber-600 text-white px-6 py-3 rounded-xl font-bold uppercase tracking-wider text-sm hover:bg-amber-700 transition-colors shadow-sm"
          >
            Open Summary
          </Link>
          <Link
            href="/forms/maintenance/reports/ieml"
            className="inline-flex items-center justify-center bg-slate-900 text-white px-6 py-3 rounded-xl font-bold uppercase tracking-wider text-sm hover:bg-slate-800 transition-colors shadow-sm"
          >
            <FileBarChart className="w-4 h-4 mr-2" /> View Report &amp; Excel
          </Link>
          <Link
            href="/forms/maintenance"
            className="inline-flex items-center justify-center bg-gray-100 text-gray-800 px-6 py-3 rounded-xl font-bold uppercase tracking-wider text-sm hover:bg-gray-200 transition-colors"
          >
            <ChevronLeft className="w-4 h-4 mr-1" /> GMP Dashboard
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 p-6 sm:p-10 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-indigo-400/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
          <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-2.5 mb-4">
                <Link
                  href="/forms/maintenance"
                  className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg backdrop-blur-sm border border-white/10 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4 text-white" />
                </Link>
                <div className="inline-flex items-center px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-200 text-xs font-bold uppercase tracking-widest border border-indigo-400/30">
                  <ClipboardList className="w-3.5 h-3.5 mr-2" /> {IEML_DOC_META.recNo}
                </div>
                <span className="text-xs font-semibold text-slate-300 bg-white/10 px-2.5 py-1 rounded-full">
                  Issue {IEML_DOC_META.issueNo} · Rev {IEML_DOC_META.revNo} · Effective {IEML_DOC_META.effectiveDate}
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-2 uppercase">
                {IEML_DOC_META.title}
              </h1>
              <p className="text-slate-300 font-medium text-sm">
                Production Instrument &amp; Equipment Master Registry (Qualification, SOP, History Card &amp; Calibration Tracking)
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/forms/maintenance/reports/ieml"
                className="inline-flex items-center px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold uppercase tracking-wider border border-white/15 transition-colors"
              >
                <FileBarChart className="w-4 h-4 mr-2" /> Report &amp; Excel
              </Link>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 sm:p-10 space-y-8">
          <DraftBanner draft={draft} />

          {error && (
            <div className="bg-red-50 text-red-800 p-4 rounded-xl border border-red-200 font-bold text-sm flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Top Record Controls */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Record Date *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Prepared By *
              </label>
              <input
                type="text"
                required
                value={preparedBy}
                onChange={(e) => setPreparedBy(e.target.value)}
                placeholder="Enter preparer name"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold uppercase focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 outline-none"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Registered Instruments
              </label>
              <button
                type="button"
                onClick={() => setShowExisting((v) => !v)}
                className="w-full px-4 py-3 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold text-sm flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2">
                  <ListChecks className="w-4 h-4" />
                  {existingInstruments.length} Existing Entries
                </span>
                <span className="text-xs uppercase font-black">
                  {showExisting ? "Hide" : "Preview"}
                </span>
              </button>
            </div>
          </div>

          {showExisting && existingInstruments.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 overflow-x-auto">
              <p className="text-xs font-black uppercase tracking-wider text-slate-600 mb-3">
                Currently Registered Instruments in Master List ({existingInstruments.length})
              </p>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-1.5 pr-3">Sr No</th>
                    <th className="py-1.5 pr-3">Instrument/Equipment Name</th>
                    <th className="py-1.5 pr-3">Model</th>
                    <th className="py-1.5 pr-3">Location</th>
                    <th className="py-1.5">Qualification Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {existingInstruments.slice(0, 15).map((item, idx) => (
                    <tr key={item.id}>
                      <td className="py-1.5 pr-3 font-bold text-slate-700">{item.srNo ?? idx + 1}</td>
                      <td className="py-1.5 pr-3 font-bold text-slate-900">{item.instrumentEquipmentName}</td>
                      <td className="py-1.5 pr-3 text-slate-600">{item.model || "-"}</td>
                      <td className="py-1.5 pr-3 text-slate-600">{item.location || "-"}</td>
                      <td className="py-1.5 text-slate-600">{item.qualificationStatus || "-"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {existingInstruments.length > 15 && (
                <p className="text-[11px] text-slate-500 mt-2 font-medium">
                  Showing first 15 instruments. Open the Report page to view the full Master List.
                </p>
              )}
            </div>
          )}

          {/* Instrument Rows */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-gray-900 uppercase tracking-tight">
                  Instrument / Equipment Entries ({rows.length})
                </h2>
                <p className="text-xs font-semibold text-gray-500 mt-0.5">
                  Fill in each instrument row according to official SGMP/10/IEML columns. You may add multiple rows in one submission.
                </p>
              </div>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-wider transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add Instrument Row
              </button>
            </div>

            <datalist id="ieml-qualification-presets">
              {QUALIFICATION_STATUS_PRESETS.map((opt) => (
                <option key={opt} value={opt} />
              ))}
            </datalist>
            <datalist id="ieml-history-presets">
              {HISTORY_CARD_PRESETS.map((opt) => (
                <option key={opt} value={opt} />
              ))}
            </datalist>
            <datalist id="ieml-extcal-presets">
              {EXTERNAL_CAL_UPDATE_PRESETS.map((opt) => (
                <option key={opt} value={opt} />
              ))}
            </datalist>

            <div className="space-y-4">
              {rows.map((row, idx) => (
                <div
                  key={row.key}
                  className="bg-gray-50/80 border border-gray-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center px-3 py-1 rounded-full bg-slate-900 text-white text-xs font-black uppercase tracking-wider">
                      Entry #{idx + 1}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => duplicateRow(row)}
                        className="inline-flex items-center px-3 py-1.5 rounded-lg bg-white border border-gray-200 hover:bg-gray-100 text-gray-700 text-xs font-bold transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5 mr-1" /> Duplicate
                      </button>
                      {rows.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeRow(row.key)}
                          className="inline-flex items-center px-3 py-1.5 rounded-lg bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 text-xs font-bold transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5 mr-1" /> Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Sr No
                      </label>
                      <input
                        type="number"
                        min={1}
                        value={row.srNo}
                        onChange={(e) => updateRow(row.key, "srNo", e.target.value)}
                        placeholder={String(idx + 1)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-bold text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Instrument/Equipment Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={row.instrumentEquipmentName}
                        onChange={(e) => updateRow(row.key, "instrumentEquipmentName", e.target.value)}
                        placeholder="e.g. Digital pH Meter / Pressure Gauge / Turbidity Meter"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-bold text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Model
                      </label>
                      <input
                        type="text"
                        value={row.model}
                        onChange={(e) => updateRow(row.key, "model", e.target.value)}
                        placeholder="e.g. HI-2211 / M-500"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Location
                      </label>
                      <input
                        type="text"
                        value={row.location}
                        onChange={(e) => updateRow(row.key, "location", e.target.value)}
                        placeholder="e.g. Production Line 1 / RO Room"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Qualification Status
                      </label>
                      <input
                        type="text"
                        list="ieml-qualification-presets"
                        value={row.qualificationStatus}
                        onChange={(e) => updateRow(row.key, "qualificationStatus", e.target.value)}
                        placeholder="e.g. Qualified / N/A"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Operation and calibration SOP
                      </label>
                      <input
                        type="text"
                        value={row.operationCalibrationSop}
                        onChange={(e) => updateRow(row.key, "operationCalibrationSop", e.target.value)}
                        placeholder="e.g. SOP/PRD/01"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        History Card
                      </label>
                      <input
                        type="text"
                        list="ieml-history-presets"
                        value={row.historyCard}
                        onChange={(e) => updateRow(row.key, "historyCard", e.target.value)}
                        placeholder="e.g. Available / HC-01"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5 md:col-span-2 lg:col-span-4">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Update in External Calibration Schedule
                      </label>
                      <input
                        type="text"
                        list="ieml-extcal-presets"
                        value={row.updateExternalCalibrationSchedule}
                        onChange={(e) =>
                          updateRow(row.key, "updateExternalCalibrationSchedule", e.target.value)
                        }
                        placeholder="e.g. Yes / Updated / N/A"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-indigo-500 outline-none"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Prepared By Digital Signature */}
          <div className="pt-4 border-t border-gray-100">
            <div className="max-w-xl">
              <SignaturePadClient
                onSave={setSignature}
                label="Prepared by — Digital Signature *"
              />
              <p className="text-xs text-gray-500 mt-2">
                Approved by signature will be completed by supervisor/QA in the GMP Summary tab.
              </p>
            </div>
          </div>

          {/* Submit Controls */}
          <div className="pt-4 border-t border-gray-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-3">
            <SaveDraftButton draft={draft} disabled={isSubmitting} />
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center justify-center px-8 py-4 bg-indigo-700 hover:bg-indigo-800 text-white font-black uppercase tracking-wider rounded-xl transition-all shadow-lg hover:shadow-xl disabled:opacity-60"
            >
              <Save className="w-5 h-5 mr-2" />
              {isSubmitting ? "Submitting..." : `Submit ${rows.length} ${rows.length === 1 ? "Entry" : "Entries"}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
