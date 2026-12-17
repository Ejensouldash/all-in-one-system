"use client"

import { useState } from "react"
import Link from "next/link"
import {
  FlaskConical,
  Plus,
  Trash2,
  CheckCircle2,
  ChevronLeft,
  AlertCircle,
  ShieldCheck,
} from "lucide-react"
import { SignaturePadClient } from "@/components/ui/SignaturePadClient"
import { GmpStaffSelect } from "@/components/ui/GmpStaffSelect"
import { isSelectedStaffCurrentUser } from "@/lib/gmpStaff"
import { useMaintenanceDraft } from "../_components/useMaintenanceDraft"
import { DraftBanner, SaveDraftButton } from "../_components/DraftControls"
import { createCCLRSubmission } from "./actions"
import { CCLR_DOC_META } from "./types"

function getTodayMytString(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
}

interface FormRowState {
  key: string
  date: string
  chemicalName: string
  hazardClassification: string
  useInstruction: string
  storageLocation: string
  responsiblePerson: string
}

function createEmptyRow(defaultDate: string): FormRowState {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: defaultDate,
    chemicalName: "",
    hazardClassification: "",
    useInstruction: "",
    storageLocation: "",
    responsiblePerson: "",
  }
}

export function CCLRForm({ userName }: { userName: string }) {
  const today = getTodayMytString()

  const [rows, setRows] = useState<FormRowState[]>(() => [createEmptyRow(today)])
  const [preparedBy, setPreparedBy] = useState("")
  const [signature, setSignature] = useState<string | null>(null)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [successInfo, setSuccessInfo] = useState<{ count: number } | null>(null)
  const [error, setError] = useState("")

  const draft = useMaintenanceDraft("cclr", {
    values: () => ({ rows, preparedBy }),
    apply: (v) => {
      if (Array.isArray(v.rows) && v.rows.length > 0) {
        setRows(
          v.rows.map((r: Partial<FormRowState>, idx: number) => ({
            key: r.key || `${Date.now()}-${idx}`,
            date: r.date || today,
            chemicalName: r.chemicalName || "",
            hazardClassification: r.hazardClassification || "",
            useInstruction: r.useInstruction || "",
            storageLocation: r.storageLocation || "",
            responsiblePerson: r.responsiblePerson || "",
          }))
        )
      }
      if (v.preparedBy !== undefined) setPreparedBy(v.preparedBy || "")
    },
  })

  function updateRow(key: string, field: keyof Omit<FormRowState, "key">, value: string) {
    setRows((prev) =>
      prev.map((row) => (row.key === key ? { ...row, [field]: value } : row))
    )
  }

  function addRow() {
    const lastDate = rows[rows.length - 1]?.date || today
    setRows((prev) => [...prev, createEmptyRow(lastDate)])
  }

  function removeRow(key: string) {
    if (rows.length <= 1) return
    setRows((prev) => prev.filter((r) => r.key !== key))
  }

  function resetToNewForm() {
    setRows([createEmptyRow(getTodayMytString())])
    setPreparedBy("")
    setSignature(null)
    setError("")
    setIsSubmitting(false)
    setSuccessInfo(null)
  }

  async function handleSubmit() {
    setError("")

    const filledRows = rows.filter((r) => r.chemicalName.trim().length > 0)
    if (filledRows.length === 0) {
      setError("Please enter at least one Chemical Name before submitting.")
      return
    }

    const missingDate = filledRows.some((r) => !r.date || !r.date.trim())
    if (missingDate) {
      setError("Please select a Date for every chemical row.")
      return
    }

    if (!preparedBy.trim()) {
      setError("Please select Prepared By staff name before submitting.")
      return
    }
    if (!signature) {
      setError("Digital signature is required before submitting the form.")
      return
    }

    setIsSubmitting(true)

    const res = await createCCLRSubmission({
      preparedBy,
      performedSignature: signature,
      rows: filledRows.map((r, idx) => ({
        no: idx + 1,
        date: r.date,
        chemicalName: r.chemicalName,
        hazardClassification: r.hazardClassification,
        useInstruction: r.useInstruction,
        storageLocation: r.storageLocation,
        responsiblePerson: r.responsiblePerson,
      })),
    })

    if (res.success) {
      await draft.clearDraft()
      setSuccessInfo({ count: res.count || filledRows.length })
    } else {
      setError(res.error || "Failed to submit Chemical Control List Record.")
      setIsSubmitting(false)
    }
  }

  if (successInfo) {
    return (
      <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-sm border border-gray-100 text-center max-w-2xl mx-auto mt-12">
        <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 className="w-10 h-10 text-emerald-600" />
        </div>
        <h2 className="text-3xl font-black text-gray-900 tracking-tight mb-3 uppercase">
          Submission Successful
        </h2>
        <p className="text-gray-500 mb-8 font-medium">
          Your Chemical Control List Record ({CCLR_DOC_META.recNo}) with {successInfo.count}{" "}
          {successInfo.count === 1 ? "entry" : "entries"} has been recorded and queued for Supervisor verification.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <Link
            href="/forms/maintenance"
            className="inline-flex items-center justify-center bg-gray-900 text-white px-6 py-3.5 rounded-xl font-bold uppercase tracking-wider hover:bg-gray-800 transition-colors shadow-md w-full sm:w-auto text-xs"
          >
            <ChevronLeft className="w-4 h-4 mr-1.5" /> Return to Dashboard
          </Link>
          <button
            type="button"
            onClick={resetToNewForm}
            className="inline-flex items-center justify-center bg-slate-100 text-slate-800 hover:bg-slate-200 px-6 py-3.5 rounded-xl font-bold uppercase tracking-wider transition-colors w-full sm:w-auto text-xs"
          >
            <Plus className="w-4 h-4 mr-1.5" /> New Form
          </button>
          <Link
            href="/forms/maintenance/reports/cclr"
            className="inline-flex items-center justify-center bg-purple-50 text-purple-800 hover:bg-purple-100 px-6 py-3.5 rounded-xl font-bold uppercase tracking-wider transition-colors w-full sm:w-auto text-xs"
          >
            View Official Report / PDF
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-7xl mx-auto pb-12">
      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Banner Header */}
        <div className="bg-gradient-to-r from-slate-900 via-purple-950 to-slate-900 p-6 sm:p-10 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-80 h-80 bg-purple-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <Link
                  href="/forms/maintenance"
                  className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg backdrop-blur-sm border border-white/10 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4 text-white" />
                </Link>
                <div className="inline-flex items-center px-3 py-1 rounded-full bg-purple-500/20 text-purple-200 text-xs font-bold uppercase tracking-widest backdrop-blur-sm border border-purple-400/20">
                  <FlaskConical className="w-3.5 h-3.5 mr-2" /> {CCLR_DOC_META.recNo}
                </div>
                <span className="text-xs text-purple-200/80 font-medium">
                  Issue No: {CCLR_DOC_META.issueNo} • Rev No: {CCLR_DOC_META.revNo} • Effective Date: {CCLR_DOC_META.effectiveDate}
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-2 uppercase">
                Chemical Control List Record
              </h1>
              <p className="text-slate-300 text-sm max-w-2xl font-medium">
                Master inventory of approved production chemicals, hazard classifications, usage instructions, storage locations, and responsible personnel.
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-10 space-y-8">
          <DraftBanner draft={draft} />

          {error && (
            <div className="bg-red-50 text-red-800 p-4 rounded-xl border border-red-200 font-bold text-sm flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
              <div>{error}</div>
            </div>
          )}

          {/* Chemical List Table */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-2 border-b-2 border-slate-100 gap-3">
              <div>
                <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                  Chemical Control List Entries
                </h2>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm">
              <table className="w-full text-sm text-left min-w-[1080px]">
                <thead className="bg-slate-100 border-b border-slate-200">
                  <tr>
                    <th className="px-3 py-3 w-14 text-center font-black uppercase text-xs text-slate-700">No.</th>
                    <th className="px-3 py-3 font-black uppercase tracking-wider text-xs text-slate-700 w-[14%]">
                      Date <span className="text-rose-500">*</span>
                    </th>
                    <th className="px-3 py-3 font-black uppercase tracking-wider text-xs text-slate-700 w-[18%]">
                      Chemical Name <span className="text-rose-500">*</span>
                    </th>
                    <th className="px-3 py-3 font-black uppercase tracking-wider text-xs text-slate-700 w-[16%]">
                      Hazard Classification
                    </th>
                    <th className="px-3 py-3 font-black uppercase tracking-wider text-xs text-slate-700 w-[23%]">
                      Use Instruction
                    </th>
                    <th className="px-3 py-3 font-black uppercase tracking-wider text-xs text-slate-700 w-[15%]">
                      Storage Location
                    </th>
                    <th className="px-3 py-3 font-black uppercase tracking-wider text-xs text-slate-700 w-[14%]">
                      Responsible Person
                    </th>
                    <th className="px-2 py-3 w-14 text-center font-black uppercase text-xs text-slate-600">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {rows.map((row, idx) => (
                    <tr key={row.key} className="hover:bg-purple-50/20 transition-colors align-top">
                      <td className="px-3 py-3.5 text-center font-black text-slate-700 text-xs bg-slate-50/60 border-r border-slate-100">
                        {idx + 1}
                      </td>
                      <td className="p-2 border-r border-slate-100">
                        <input
                          type="date"
                          required
                          value={row.date}
                          onChange={(e) => updateRow(row.key, "date", e.target.value)}
                          className="w-full px-2.5 py-2 text-xs font-bold rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-purple-500 outline-none"
                        />
                      </td>
                      <td className="p-2 border-r border-slate-100">
                        <input
                          type="text"
                          required
                          value={row.chemicalName}
                          onChange={(e) => updateRow(row.key, "chemicalName", e.target.value)}
                          placeholder="e.g. Sodium Hypochlorite 10%"
                          className="w-full px-3 py-2 text-xs font-bold rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-purple-500 outline-none"
                        />
                      </td>
                      <td className="p-2 border-r border-slate-100">
                        <input
                          type="text"
                          value={row.hazardClassification}
                          onChange={(e) => updateRow(row.key, "hazardClassification", e.target.value)}
                          placeholder="e.g. Corrosive / Irritant"
                          className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-purple-500 outline-none"
                        />
                      </td>
                      <td className="p-2 border-r border-slate-100">
                        <textarea
                          rows={2}
                          value={row.useInstruction}
                          onChange={(e) => updateRow(row.key, "useInstruction", e.target.value)}
                          placeholder="Dilution ratio, PPE required, handling steps..."
                          className="w-full px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-purple-500 outline-none resize-y"
                        />
                      </td>
                      <td className="p-2 border-r border-slate-100">
                        <input
                          type="text"
                          value={row.storageLocation}
                          onChange={(e) => updateRow(row.key, "storageLocation", e.target.value)}
                          placeholder="e.g. Kilang Air Rantau"
                          className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-purple-500 outline-none"
                        />
                      </td>
                      <td className="p-2 border-r border-slate-100">
                        <input
                          type="text"
                          value={row.responsiblePerson}
                          onChange={(e) => updateRow(row.key, "responsiblePerson", e.target.value)}
                          placeholder="e.g. Production PIC"
                          className="w-full px-3 py-2 text-xs font-semibold rounded-lg border border-slate-200 bg-white focus:ring-2 focus:ring-purple-500 outline-none"
                        />
                      </td>
                      <td className="px-2 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(row.key)}
                          disabled={rows.length <= 1}
                          title="Remove Row"
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={addRow}
                className="inline-flex items-center px-3.5 py-2 text-xs font-black uppercase tracking-wider text-purple-700 hover:bg-purple-50 rounded-xl transition-colors"
              >
                <Plus className="w-4 h-4 mr-1" /> Add Another Row
              </button>
            </div>
          </div>

          {/* Signatures & Approvals Section (2-stage verification) */}
          <div className="p-6 bg-slate-50 rounded-3xl border border-slate-200 space-y-6">
            <h3 className="text-sm font-black uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-2">
              Signatures &amp; Approvals
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Prepared By (Staff) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-purple-800">
                    Prepared By (Staff)
                  </span>
                  <span className="text-xs text-slate-500 font-semibold">{today}</span>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
                  <div className="space-y-1">
                    <label className="text-xs text-slate-500 font-bold block">
                      Staff Name <span className="text-rose-500">*</span>
                    </label>
                    <GmpStaffSelect
                      required
                      value={preparedBy}
                      onChange={setPreparedBy}
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold focus:ring-2 focus:ring-purple-500 outline-none text-sm"
                    />
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 font-bold mb-1">Staff Digital Signature Pad:</div>
                    <SignaturePadClient
                      onSave={setSignature}
                      autoLoadSaved={isSelectedStaffCurrentUser(preparedBy, userName)}
                    />
                  </div>
                </div>
              </div>

              {/* Verified By (Supervisor — Stage 2) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Verified By (Supervisor)
                  </span>
                  <span className="text-xs text-slate-400 font-semibold">Stage 2</span>
                </div>
                <div className="bg-slate-100/70 p-6 rounded-2xl border border-dashed border-slate-300 text-center flex flex-col items-center justify-center min-h-[240px]">
                  <ShieldCheck className="w-8 h-8 text-slate-400 mb-2" />
                  <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Supervisor Verification
                  </p>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs">
                    Pending staff submission. The supervisor will verify and sign this record under the GMP Reports or Summary section.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Form Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-200">
            <SaveDraftButton draft={draft} />

            <div className="flex items-center gap-3 w-full sm:w-auto">
              <Link
                href="/forms/maintenance"
                className="px-6 py-3 rounded-xl border border-slate-300 font-bold text-slate-700 hover:bg-slate-100 transition-colors uppercase text-xs text-center w-full sm:w-auto"
              >
                Cancel
              </Link>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={isSubmitting}
                className="px-8 py-3.5 bg-purple-800 hover:bg-purple-900 text-white rounded-xl font-black uppercase tracking-wider shadow-md hover:shadow-lg transition-all text-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 w-full sm:w-auto"
              >
                {isSubmitting ? (
                  "Submitting..."
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" /> Submit for Verification
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
