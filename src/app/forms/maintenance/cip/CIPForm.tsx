"use client"

import { useState } from "react"
import Link from "next/link"
import {
  CheckCircle2,
  ChevronLeft,
  Save,
  Sparkles,
  Check,
  AlertTriangle,
  ShieldCheck,
} from "lucide-react"
import { SignaturePadClient } from "@/components/ui/SignaturePadClient"
import { GmpStaffSelect } from "@/components/ui/GmpStaffSelect"
import { isSelectedStaffCurrentUser } from "@/lib/gmpStaff"
import { useMaintenanceDraft } from "../_components/useMaintenanceDraft"
import { DraftBanner, SaveDraftButton } from "../_components/DraftControls"
import { createCIP } from "./actions"
import {
  CIP_CHECKLIST_TEMPLATE,
  CIP_CHEMICAL_NAMES,
  CIP_DOCUMENT_META,
  CIP_PARAMETER_INPUT_FIELDS,
  CIP_PRODUCTION_LINE_PRESETS,
  createInitialCIPChecklist,
  createInitialCIPParameters,
  createInitialCIPQcVerification,
  type CIPChecklistItem,
  type CIPCleaningParameters,
  type CIPOverallQcResult,
  type CIPQcStatus,
  type CIPQcVerificationItem,
} from "./types"

export function CIPForm({ userName }: { userName: string }) {
  const today = new Date().toISOString().split("T")[0]

  // Section A: General Information
  const [date, setDate] = useState(today)
  const [equipment, setEquipment] = useState("")
  const [productionLine, setProductionLine] = useState("")
  const [cleaningStartTime, setCleaningStartTime] = useState("")
  const [cleaningEndTime, setCleaningEndTime] = useState("")

  // Section B: CIP Cleaning Checklist (10 items)
  const [checklist, setChecklist] = useState<CIPChecklistItem[]>(createInitialCIPChecklist)

  // Section C: Cleaning Parameter (4 fixed chemical columns)
  const [parameters, setParameters] = useState<CIPCleaningParameters>(createInitialCIPParameters)

  // Section D: Final QC Verification
  const [qcVerification, setQcVerification] = useState<CIPQcVerificationItem[]>(
    createInitialCIPQcVerification
  )

  // Section E: Final Approval & Operator Sign-Off
  const [overallQcResult, setOverallQcResult] = useState<CIPOverallQcResult>("")
  const [cleanedBy, setCleanedBy] = useState("")
  const [cleanedDate, setCleanedDate] = useState(today)
  const [signature, setSignature] = useState<string | null>(null)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState("")

  const draft = useMaintenanceDraft("cip", {
    values: () => ({
      date,
      equipment,
      productionLine,
      cleaningStartTime,
      cleaningEndTime,
      checklist,
      parameters,
      qcVerification,
      overallQcResult,
      cleanedBy,
      cleanedDate,
    }),
    apply: (v) => {
      if (v.date) setDate(v.date)
      if (v.equipment !== undefined) setEquipment(v.equipment)
      if (v.productionLine !== undefined) setProductionLine(v.productionLine)
      if (v.cleaningStartTime !== undefined) setCleaningStartTime(v.cleaningStartTime)
      if (v.cleaningEndTime !== undefined) setCleaningEndTime(v.cleaningEndTime)
      if (Array.isArray(v.checklist) && v.checklist.length === CIP_CHECKLIST_TEMPLATE.length) {
        setChecklist(v.checklist)
      }
      if (v.parameters) {
        setParameters({
          chemicalNames: [...CIP_CHEMICAL_NAMES] as [string, string, string, string],
          chemicalConcentrations: v.parameters.chemicalConcentrations || ["", "", "", ""],
          waterTemperatures: v.parameters.waterTemperatures || ["", "", "", ""],
          circulationTimes: v.parameters.circulationTimes || ["", "", "", ""],
        })
      }
      if (Array.isArray(v.qcVerification) && v.qcVerification.length > 0) {
        setQcVerification(v.qcVerification)
      }
      if (v.overallQcResult !== undefined) setOverallQcResult(v.overallQcResult)
      if (v.cleanedBy !== undefined) setCleanedBy(v.cleanedBy || "")
      if (v.cleanedDate) setCleanedDate(v.cleanedDate)
    },
  })

  function updateChecklistItem(index: number, patch: Partial<CIPChecklistItem>) {
    setChecklist((prev) => prev.map((item, i) => (i === index ? { ...item, ...patch } : item)))
  }

  function toggleAllChecklist(done: boolean) {
    setChecklist((prev) => prev.map((item) => ({ ...item, done })))
  }

  function updateParameterCell(
    field: Exclude<keyof CIPCleaningParameters, "chemicalNames">,
    colIndex: number,
    value: string
  ) {
    setParameters((prev) => {
      const nextTuple = [...prev[field]] as [string, string, string, string]
      nextTuple[colIndex] = value
      return { ...prev, [field]: nextTuple }
    })
  }

  function updateQcItem(index: number, patch: Partial<CIPQcVerificationItem>) {
    setQcVerification((prev) => {
      const updated = prev.map((item, i) => (i === index ? { ...item, ...patch } : item))
      if (patch.status === "FAIL" && overallQcResult === "PASS") {
        setOverallQcResult("FAIL")
      }
      return updated
    })
  }

  const allQcPassed = qcVerification.every((q) => q.status === "PASS")
  const anyQcFailed = qcVerification.some((q) => q.status === "FAIL")
  const doneChecklistCount = checklist.filter((c) => c.done).length

  async function handleSubmit() {
    if (!equipment.trim()) {
      setError("Please enter Equipment name in Section A.")
      return
    }
    if (!productionLine.trim()) {
      setError("Please enter or select Production Line in Section A.")
      return
    }
    if (!cleaningStartTime.trim() || !cleaningEndTime.trim()) {
      setError("Please enter both Cleaning Start Time and Cleaning End Time.")
      return
    }
    if (overallQcResult === "PASS" && !allQcPassed) {
      setError(
        "All 4 Final QC Verification checks must be marked PASS before selecting PASS – APPROVED FOR PRODUCTION."
      )
      return
    }
    if (!cleanedBy.trim()) {
      setError("Please select Cleaned By (Operator) from the staff dropdown.")
      return
    }
    if (!signature) {
      setError("Operator digital signature is required before submitting.")
      return
    }

    setIsSubmitting(true)
    setError("")

    const res = await createCIP({
      date: new Date(date),
      equipment,
      productionLine,
      cleaningStartTime,
      cleaningEndTime,
      checklist,
      parameters: {
        ...parameters,
        chemicalNames: [...CIP_CHEMICAL_NAMES] as [string, string, string, string],
      },
      qcVerification,
      overallQcResult,
      cleanedBy,
      cleanedSignature: signature,
      cleanedDate: cleanedDate ? new Date(cleanedDate) : new Date(date),
    })

    if (res.success) {
      await draft.clearDraft()
      setSuccess(true)
    } else {
      setError(res.error || "Failed to submit CIP Cleaning Record.")
      setIsSubmitting(false)
    }
  }

  if (success) {
    return (
      <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-sm border border-gray-100 text-center max-w-2xl mx-auto mt-12">
        <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 className="w-10 h-10 text-emerald-600" />
        </div>
        <h2 className="text-3xl font-black text-gray-900 tracking-tight mb-4 uppercase">
          Submission Successful
        </h2>
        <p className="text-gray-500 mb-8 font-medium">
          The CIP Cleaning Record ({CIP_DOCUMENT_META.recNo}) has been securely recorded. Production Supervisor and QA/QC approvals can be signed from the CIP Report or GMP Summary page.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            href="/forms/maintenance"
            className="inline-flex items-center justify-center bg-gray-900 text-white px-8 py-3.5 rounded-xl font-bold uppercase tracking-wider hover:bg-gray-800 transition-colors shadow-md w-full sm:w-auto"
          >
            <ChevronLeft className="w-5 h-5 mr-2" /> Return to Dashboard
          </Link>
          <Link
            href="/forms/maintenance/reports/cip"
            className="inline-flex items-center justify-center bg-cyan-50 text-cyan-800 hover:bg-cyan-100 px-8 py-3.5 rounded-xl font-bold uppercase tracking-wider transition-colors w-full sm:w-auto"
          >
            View CIP Report
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto">
      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Header Banner */}
        <div className="bg-slate-900 p-6 sm:p-10 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-cyan-400/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
          <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <Link
                  href="/forms/maintenance"
                  className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg backdrop-blur-sm border border-white/10 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4 text-white" />
                </Link>
                <div className="inline-flex items-center px-3 py-1 rounded-full bg-cyan-500/20 text-cyan-200 text-xs font-bold uppercase tracking-widest backdrop-blur-sm border border-cyan-400/20">
                  <Sparkles className="w-3.5 h-3.5 mr-2" /> {CIP_DOCUMENT_META.recNo}
                </div>
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 text-slate-300 text-[11px] font-bold uppercase tracking-wider">
                  Production &middot; Rev {CIP_DOCUMENT_META.revNo}
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-2 uppercase">
                CIP Cleaning Record
              </h1>
              <p className="text-slate-400 font-medium">
                Cleaning-in-Place (CIP) 10-step checklist, chemical parameters (Regime 2, Process, Sanitizer OX, SF Sanitizer), final QC verification &amp; approval.
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-10 space-y-10">
          <DraftBanner draft={draft} />

          {error && (
            <div className="bg-red-50 text-red-800 p-4 rounded-xl border border-red-200 font-bold text-sm flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* SECTION A: GENERAL INFORMATION */}
          <section className="space-y-4">
            <div className="pb-2 border-b-2 border-gray-100">
              <h2 className="text-lg font-black uppercase tracking-widest text-gray-800">
                A. General Information
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Date *
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value)
                    setCleanedDate(e.target.value)
                  }}
                  className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Equipment *
                </label>
                <input
                  type="text"
                  required
                  value={equipment}
                  onChange={(e) => setEquipment(e.target.value)}
                  placeholder="e.g. 3-in-1 Filling Machine / Tank"
                  className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Production Line *
                </label>
                <input
                  type="text"
                  required
                  list="cip-production-lines"
                  value={productionLine}
                  onChange={(e) => setProductionLine(e.target.value)}
                  placeholder="e.g. LINE 1 (800ML)"
                  className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition-all"
                />
                <datalist id="cip-production-lines">
                  {CIP_PRODUCTION_LINE_PRESETS.map((preset) => (
                    <option key={preset} value={preset} />
                  ))}
                </datalist>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Cleaning Start Time *
                </label>
                <input
                  type="time"
                  required
                  value={cleaningStartTime}
                  onChange={(e) => setCleaningStartTime(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Cleaning End Time *
                </label>
                <input
                  type="time"
                  required
                  value={cleaningEndTime}
                  onChange={(e) => setCleaningEndTime(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition-all"
                />
              </div>
            </div>
          </section>

          {/* SECTION B: CIP CLEANING CHECKLIST */}
          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b-2 border-gray-100">
              <div>
                <h2 className="text-lg font-black uppercase tracking-widest text-gray-800">
                  B. CIP Cleaning Checklist
                </h2>
                <p className="text-xs text-gray-500 font-medium">
                  {doneChecklistCount} of {checklist.length} steps completed
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleAllChecklist(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-black uppercase tracking-wider transition-colors"
                >
                  Mark All Done
                </button>
                <button
                  type="button"
                  onClick={() => toggleAllChecklist(false)}
                  className="px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs font-black uppercase tracking-wider transition-colors"
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-gray-200 shadow-sm">
              <table className="w-full text-sm text-left min-w-[650px]">
                <thead className="bg-slate-50 border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600 w-14 text-center">
                      No.
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600">
                      Cleaning Activity
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600 w-28 text-center">
                      Done (✓)
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600 w-72">
                      Remarks
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {checklist.map((item, idx) => (
                    <tr
                      key={item.no}
                      className={`transition-colors ${item.done ? "bg-emerald-50/30" : "hover:bg-slate-50/50"}`}
                    >
                      <td className="px-4 py-3 text-center font-mono font-bold text-slate-500">
                        {item.no}
                      </td>
                      <td className="px-4 py-3 font-semibold text-slate-800">{item.activity}</td>
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => updateChecklistItem(idx, { done: !item.done })}
                          className={`inline-flex items-center justify-center w-9 h-9 rounded-xl border-2 transition-all ${
                            item.done
                              ? "bg-emerald-600 border-emerald-600 text-white shadow-sm"
                              : "bg-white border-gray-300 text-transparent hover:border-emerald-400"
                          }`}
                          aria-label={`Mark "${item.activity}" as done`}
                        >
                          <Check className="w-5 h-5 stroke-[3]" />
                        </button>
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={item.remarks}
                          onChange={(e) => updateChecklistItem(idx, { remarks: e.target.value })}
                          placeholder="Optional remarks..."
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 outline-none text-sm font-medium text-slate-700"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION C: CLEANING PARAMETER */}
          <section className="space-y-4">
            <div className="pb-2 border-b-2 border-gray-100">
              <h2 className="text-lg font-black uppercase tracking-widest text-gray-800">
                C. Cleaning Parameter
              </h2>
              <p className="text-xs text-gray-500 font-medium">
                Enter concentration, water temperature, and circulation time for each chemical stage.
              </p>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-gray-200 shadow-sm">
              <table className="w-full text-sm text-left min-w-[760px]">
                <thead className="bg-slate-50 border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600 w-56 border-r border-gray-200">
                      Parameter
                    </th>
                    <th
                      colSpan={4}
                      className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600 text-center"
                    >
                      Details
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {/* Fixed Chemical Names Row */}
                  <tr className="bg-cyan-50/40">
                    <td className="px-4 py-3 font-bold text-slate-800 bg-slate-50/70 border-r border-gray-200">
                      Cleaning Chemical Name
                    </td>
                    {CIP_CHEMICAL_NAMES.map((chemName, colIdx) => (
                      <td
                        key={chemName}
                        className={`px-4 py-3 text-center font-black text-slate-900 ${
                          colIdx < 3 ? "border-r border-gray-200" : ""
                        }`}
                      >
                        {chemName}
                      </td>
                    ))}
                  </tr>

                  {/* Editable Parameter Rows */}
                  {CIP_PARAMETER_INPUT_FIELDS.map((field) => (
                    <tr key={field.key} className="hover:bg-slate-50/40">
                      <td className="px-4 py-3 font-bold text-slate-800 bg-slate-50/50 border-r border-gray-200">
                        {field.label}
                      </td>
                      {[0, 1, 2, 3].map((colIdx) => (
                        <td
                          key={colIdx}
                          className={`p-1.5 ${colIdx < 3 ? "border-r border-gray-100" : ""}`}
                        >
                          <input
                            type="text"
                            value={parameters[field.key][colIdx]}
                            onChange={(e) => updateParameterCell(field.key, colIdx, e.target.value)}
                            placeholder={field.placeholder}
                            className="w-full px-3 py-2 rounded-lg border border-transparent hover:border-gray-200 focus:border-cyan-500 focus:bg-cyan-50/30 outline-none text-sm font-medium text-slate-800 text-center transition-colors"
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION D: FINAL QC VERIFICATION */}
          <section className="space-y-4">
            <div className="pb-2 border-b-2 border-gray-100">
              <h2 className="text-lg font-black uppercase tracking-widest text-gray-800">
                D. Final QC Verification
              </h2>
              <p className="text-xs text-gray-500 font-medium">
                Fill now if QC verification is completed, or leave blank for QA/QC to complete during approval on the CIP Report page.
              </p>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-gray-200 shadow-sm">
              <table className="w-full text-sm text-left min-w-[760px]">
                <thead className="bg-slate-50 border-b border-gray-200">
                  <tr>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600 w-14 text-center">
                      No.
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600 w-48">
                      Inspection Parameter
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600 w-64">
                      Acceptance Criteria
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600">
                      Actual Result
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-600 w-44 text-center">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {qcVerification.map((item, idx) => (
                    <tr key={item.no} className="hover:bg-slate-50/50">
                      <td className="px-4 py-3 text-center font-mono font-bold text-slate-500">
                        {item.no}
                      </td>
                      <td className="px-4 py-3 font-bold text-slate-800">{item.inspection}</td>
                      <td className="px-4 py-3 text-slate-600 font-medium">{item.criteria}</td>
                      <td className="p-2">
                        <input
                          type="text"
                          value={item.actualResult}
                          onChange={(e) => updateQcItem(idx, { actualResult: e.target.value })}
                          placeholder="Record reading / observation..."
                          className="w-full px-3 py-2 rounded-lg border border-gray-200 bg-white focus:border-cyan-500 focus:ring-2 focus:ring-cyan-500/20 outline-none text-sm font-medium text-slate-800"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center gap-2">
                          {(["PASS", "FAIL"] as const).map((statusVal) => {
                            const selected = item.status === statusVal
                            const nextStatus: CIPQcStatus = selected ? "" : statusVal
                            return (
                              <button
                                key={statusVal}
                                type="button"
                                onClick={() => updateQcItem(idx, { status: nextStatus })}
                                className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider border transition-all ${
                                  selected
                                    ? statusVal === "PASS"
                                      ? "bg-emerald-600 border-emerald-600 text-white shadow-sm"
                                      : "bg-red-600 border-red-600 text-white shadow-sm"
                                    : "bg-white border-gray-300 text-gray-500 hover:bg-gray-50"
                                }`}
                              >
                                {statusVal === "PASS" ? "Pass" : "Fail"}
                              </button>
                            )
                          })}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* SECTION E: FINAL APPROVAL */}
          <section className="space-y-6">
            <div className="pb-2 border-b-2 border-gray-100">
              <h2 className="text-lg font-black uppercase tracking-widest text-gray-800">
                E. Final Approval &amp; Operator Sign-Off
              </h2>
            </div>

            {/* Overall QC Result */}
            <div className="space-y-2.5">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500 block">
                Overall QC Result (Optional if pending QC)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  disabled={!allQcPassed}
                  onClick={() =>
                    setOverallQcResult(overallQcResult === "PASS" ? "" : "PASS")
                  }
                  className={`p-4 rounded-2xl border-2 text-left transition-all flex items-center gap-3 ${
                    overallQcResult === "PASS"
                      ? "bg-emerald-50 border-emerald-600 text-emerald-900 shadow-sm"
                      : !allQcPassed
                        ? "bg-gray-50 border-gray-200 text-gray-400 cursor-not-allowed opacity-70"
                        : "bg-white border-gray-200 text-gray-700 hover:border-emerald-400"
                  }`}
                >
                  <ShieldCheck
                    className={`w-6 h-6 shrink-0 ${
                      overallQcResult === "PASS" ? "text-emerald-600" : "text-gray-400"
                    }`}
                  />
                  <div>
                    <p className="font-black text-sm uppercase tracking-tight">
                      PASS – APPROVED FOR PRODUCTION
                    </p>
                    <p className="text-xs font-medium opacity-75">
                      {allQcPassed
                        ? "All 4 QC checks passed — ready for production release."
                        : "Requires all 4 Final QC Verification items marked PASS."}
                    </p>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setOverallQcResult(overallQcResult === "FAIL" ? "" : "FAIL")
                  }
                  className={`p-4 rounded-2xl border-2 text-left transition-all flex items-center gap-3 ${
                    overallQcResult === "FAIL"
                      ? "bg-red-50 border-red-600 text-red-900 shadow-sm"
                      : "bg-white border-gray-200 text-gray-700 hover:border-red-400"
                  }`}
                >
                  <AlertTriangle
                    className={`w-6 h-6 shrink-0 ${
                      overallQcResult === "FAIL" ? "text-red-600" : "text-gray-400"
                    }`}
                  />
                  <div>
                    <p className="font-black text-sm uppercase tracking-tight">
                      FAIL – HOLD / RE-CLEANING REQUIRED
                    </p>
                    <p className="text-xs font-medium opacity-75">
                      {anyQcFailed
                        ? "One or more QC checks failed — hold equipment."
                        : "Place equipment on hold and schedule re-cleaning."}
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* Cleaned By (Operator) Sign-off */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-2">
              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Cleaned By (Operator) *
                </label>
                <GmpStaffSelect
                  required
                  value={cleanedBy}
                  onChange={setCleanedBy}
                  className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition-all"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Cleaned Date *
                </label>
                <input
                  type="date"
                  required
                  value={cleanedDate}
                  onChange={(e) => setCleanedDate(e.target.value)}
                  className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-cyan-500 focus:border-cyan-500 outline-none transition-all"
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-gray-100 pt-6">
              <SignaturePadClient
                onSave={setSignature}
                label="Cleaned By (Operator) Signature *"
                autoLoadSaved={isSelectedStaffCurrentUser(cleanedBy, userName)}
              />
            </div>

            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-xl p-3.5 font-medium">
              Note: <span className="font-bold text-slate-700">Checked By (Production Supervisor)</span> and{" "}
              <span className="font-bold text-slate-700">Approved By (QA/QC)</span> sign-offs can be completed on the{" "}
              <span className="font-bold text-slate-700">CIP Report</span> or{" "}
              <span className="font-bold text-slate-700">GMP Summary</span> page after submission.
            </p>
          </section>

          {/* Footer Submit Bar */}
          <div className="pt-6 border-t border-gray-100 flex flex-col sm:flex-row items-stretch sm:items-start gap-3 sm:justify-end">
            <SaveDraftButton draft={draft} disabled={isSubmitting} />
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="flex items-center justify-center px-8 py-4 bg-cyan-800 hover:bg-cyan-900 text-white font-black uppercase tracking-wider rounded-xl transition-all shadow-lg hover:shadow-xl disabled:opacity-70"
            >
              <Save className="w-5 h-5 mr-2" />
              {isSubmitting ? "Submitting..." : "Submit CIP Record"}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
