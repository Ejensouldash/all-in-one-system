"use client"

import { useState } from "react"
import Link from "next/link"
import {
  CalendarClock,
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
import { EXCS_DOC_META, EXCS_FREQUENCY_PRESETS } from "./constants"
import { createExternalCalibrationRecords } from "./actions"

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
  instrumentEquipment: string
  thirdParty: string
  frequency: string
  tolerance: string
  calibrationDueSign: string
  calibrationDueDate: string
}

interface ExistingSchedulePreview {
  id: string
  srNo: number | null
  instrumentEquipment: string
  thirdParty: string
  frequency: string
  calibrationDueDate: string | null
}

function createEmptyRow(nextSrNo: number): FormRowState {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    srNo: String(nextSrNo),
    instrumentEquipment: "",
    thirdParty: "",
    frequency: "",
    tolerance: "",
    calibrationDueSign: "",
    calibrationDueDate: "",
  }
}

export function ExCSForm({
  userName,
  masterListNames = [],
  existingSchedules = [],
}: {
  userName: string
  masterListNames?: string[]
  existingSchedules?: ExistingSchedulePreview[]
}) {
  const [date, setDate] = useState(getTodayDateString())
  const [preparedBy, setPreparedBy] = useState(userName)
  const [rows, setRows] = useState<FormRowState[]>(() => [
    createEmptyRow(existingSchedules.length + 1),
  ])
  const [signature, setSignature] = useState<string | null>(null)
  const [showExisting, setShowExisting] = useState(false)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [successInfo, setSuccessInfo] = useState<{ count: number; date: string } | null>(null)
  const [error, setError] = useState("")

  const draft = useMaintenanceDraft("excs", {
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
    }, existingSchedules.length)
    setRows((prev) => [...prev, createEmptyRow(maxCurrent + 1)])
  }

  function duplicateRow(row: FormRowState) {
    const maxCurrent = rows.reduce((max, r) => {
      const n = parseInt(r.srNo, 10)
      return Number.isFinite(n) && n > max ? n : max
    }, existingSchedules.length)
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

    const filledRows = rows.filter(
      (r) =>
        r.instrumentEquipment.trim().length > 0 &&
        r.thirdParty.trim().length > 0 &&
        r.frequency.trim().length > 0
    )

    if (!date) {
      setError("Please select a record date.")
      return
    }
    if (filledRows.length === 0) {
      setError("Please complete Instrument/Equipment, Third party, and Frequency for at least one row.")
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
    const res = await createExternalCalibrationRecords({
      date,
      preparedBy,
      performedSignature: signature,
      rows: filledRows.map((r) => ({
        srNo: r.srNo.trim() ? parseInt(r.srNo, 10) : null,
        instrumentEquipment: r.instrumentEquipment,
        thirdParty: r.thirdParty,
        frequency: r.frequency,
        tolerance: r.tolerance,
        calibrationDueSign: r.calibrationDueSign,
        calibrationDueDate: r.calibrationDueDate,
      })),
    })
    setIsSubmitting(false)

    if (res.success) {
      await draft.clearDraft()
      setSuccessInfo({ count: res.count || filledRows.length, date })
      setRows([createEmptyRow(existingSchedules.length + (res.count || filledRows.length) + 1)])
      setSignature(null)
    } else {
      setError(res.error || "Failed to save External Calibration Schedule records.")
    }
  }

  if (successInfo) {
    return (
      <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-sm border border-gray-100 text-center max-w-2xl mx-auto mt-12">
        <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 className="w-10 h-10 text-emerald-600" />
        </div>
        <h2 className="text-3xl font-black text-gray-900 tracking-tight mb-3 uppercase">
          Calibration Schedule Saved
        </h2>
        <p className="text-gray-600 mb-2 font-semibold">
          {EXCS_DOC_META.recNo} — {successInfo.count}{" "}
          {successInfo.count === 1 ? "schedule entry" : "schedule entries"} logged.
        </p>
        <p className="text-gray-500 mb-8 text-sm">
          Date: <span className="font-bold text-gray-800">{successInfo.date}</span>. Pending supervisor approval in GMP Summary.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setSuccessInfo(null)}
            className="inline-flex items-center justify-center bg-sky-600 text-white px-6 py-3 rounded-xl font-bold uppercase tracking-wider text-sm hover:bg-sky-700 transition-colors shadow-sm"
          >
            Add More Schedules
          </button>
          <Link
            href="/forms/maintenance/summary?formType=excs"
            className="inline-flex items-center justify-center bg-amber-600 text-white px-6 py-3 rounded-xl font-bold uppercase tracking-wider text-sm hover:bg-amber-700 transition-colors shadow-sm"
          >
            Open Summary
          </Link>
          <Link
            href="/forms/maintenance/reports/excs"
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
        <div className="bg-gradient-to-r from-slate-900 via-sky-950 to-slate-900 p-6 sm:p-10 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-sky-400/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
          <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-2.5 mb-4">
                <Link
                  href="/forms/maintenance"
                  className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg backdrop-blur-sm border border-white/10 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4 text-white" />
                </Link>
                <div className="inline-flex items-center px-3 py-1 rounded-full bg-sky-500/20 text-sky-200 text-xs font-bold uppercase tracking-widest border border-sky-400/30">
                  <CalendarClock className="w-3.5 h-3.5 mr-2" /> {EXCS_DOC_META.recNo}
                </div>
                <span className="text-xs font-semibold text-slate-300 bg-white/10 px-2.5 py-1 rounded-full">
                  Issue {EXCS_DOC_META.issueNo} · Rev {EXCS_DOC_META.revNo} · Effective {EXCS_DOC_META.effectiveDate}
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-2 uppercase">
                {EXCS_DOC_META.title}
              </h1>
              <p className="text-slate-300 font-medium text-sm">
                Third-Party Calibration Planning, Tolerance Limits &amp; Calibration Due Date Schedule
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/forms/maintenance/reports/excs"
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
                className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-sky-500 focus:border-sky-500 outline-none"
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
                className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold uppercase focus:ring-2 focus:ring-sky-500 focus:border-sky-500 outline-none"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Scheduled Calibrations
              </label>
              <button
                type="button"
                onClick={() => setShowExisting((v) => !v)}
                className="w-full px-4 py-3 rounded-xl border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-800 font-bold text-sm flex items-center justify-between transition-colors"
              >
                <span className="flex items-center gap-2">
                  <ListChecks className="w-4 h-4" />
                  {existingSchedules.length} Existing Schedules
                </span>
                <span className="text-xs uppercase font-black">
                  {showExisting ? "Hide" : "Preview"}
                </span>
              </button>
            </div>
          </div>

          {showExisting && existingSchedules.length > 0 && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 overflow-x-auto">
              <p className="text-xs font-black uppercase tracking-wider text-slate-600 mb-3">
                Current External Calibration Schedules ({existingSchedules.length})
              </p>
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500 uppercase">
                    <th className="py-1.5 pr-3">Sr No</th>
                    <th className="py-1.5 pr-3">Instrument/Equipment</th>
                    <th className="py-1.5 pr-3">Third party</th>
                    <th className="py-1.5 pr-3">Frequency</th>
                    <th className="py-1.5">Calibration Due Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/70">
                  {existingSchedules.slice(0, 15).map((item, idx) => (
                    <tr key={item.id}>
                      <td className="py-1.5 pr-3 font-bold text-slate-700">{item.srNo ?? idx + 1}</td>
                      <td className="py-1.5 pr-3 font-bold text-slate-900">{item.instrumentEquipment}</td>
                      <td className="py-1.5 pr-3 text-slate-600">{item.thirdParty}</td>
                      <td className="py-1.5 pr-3 text-slate-600">{item.frequency}</td>
                      <td className="py-1.5 text-slate-700 font-semibold">
                        {item.calibrationDueDate
                          ? new Date(item.calibrationDueDate).toLocaleDateString("en-GB")
                          : "-"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Calibration Schedule Rows */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-gray-900 uppercase tracking-tight">
                  Calibration Schedule Entries ({rows.length})
                </h2>
                <p className="text-xs font-semibold text-gray-500 mt-0.5">
                  Fill in each item according to official SGMP/10/ExCS columns. Instrument names from SGMP/10/IEML are available as autocomplete suggestions.
                </p>
              </div>
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black uppercase tracking-wider transition-colors shadow-sm"
              >
                <Plus className="w-4 h-4 mr-1.5" /> Add Schedule Row
              </button>
            </div>

            <datalist id="excs-instrument-suggestions">
              {masterListNames.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
            <datalist id="excs-frequency-presets">
              {EXCS_FREQUENCY_PRESETS.map((freq) => (
                <option key={freq} value={freq} />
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
                      Item #{idx + 1}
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
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-bold text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Instrument/Equipment *
                      </label>
                      <input
                        type="text"
                        required
                        list="excs-instrument-suggestions"
                        value={row.instrumentEquipment}
                        onChange={(e) => updateRow(row.key, "instrumentEquipment", e.target.value)}
                        placeholder="e.g. Digital pH Meter / Weighing Scale / Pressure Gauge"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-bold text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Third party *
                      </label>
                      <input
                        type="text"
                        required
                        value={row.thirdParty}
                        onChange={(e) => updateRow(row.key, "thirdParty", e.target.value)}
                        placeholder="e.g. SIRIM / Accredited Calibration Lab"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Frequency *
                      </label>
                      <input
                        type="text"
                        required
                        list="excs-frequency-presets"
                        value={row.frequency}
                        onChange={(e) => updateRow(row.key, "frequency", e.target.value)}
                        placeholder="e.g. Yearly (12 Months)"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-gray-500">
                        Tolerance
                      </label>
                      <input
                        type="text"
                        value={row.tolerance}
                        onChange={(e) => updateRow(row.key, "tolerance", e.target.value)}
                        placeholder="e.g. ± 0.1 pH / ± 0.5 °C"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                      />
                    </div>

                    {/* Grouped Calibration Due Sub-fields */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-sky-700">
                        Calibration Due — Sign
                      </label>
                      <input
                        type="text"
                        value={row.calibrationDueSign}
                        onChange={(e) => updateRow(row.key, "calibrationDueSign", e.target.value)}
                        placeholder="PIC Initials / Name"
                        className="w-full px-3.5 py-2.5 rounded-xl border border-sky-200 bg-white text-gray-900 font-medium text-sm focus:ring-2 focus:ring-sky-500 outline-none"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-sky-700">
                        Calibration Due — Date
                      </label>
                      <input
                        type="date"
                        value={row.calibrationDueDate}
                        onChange={(e) => updateRow(row.key, "calibrationDueDate", e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-sky-200 bg-white text-gray-900 font-bold text-sm focus:ring-2 focus:ring-sky-500 outline-none"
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
              className="inline-flex items-center justify-center px-8 py-4 bg-sky-700 hover:bg-sky-800 text-white font-black uppercase tracking-wider rounded-xl transition-all shadow-lg hover:shadow-xl disabled:opacity-60"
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
