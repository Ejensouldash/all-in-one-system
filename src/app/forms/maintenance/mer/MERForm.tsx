"use client"

import { useState, useEffect, useCallback } from "react"
import Link from "next/link"
import {
  Activity,
  Check,
  X,
  CheckCircle2,
  ChevronLeft,
  Clock,
  AlertTriangle,
  FileBarChart,
  Loader2,
  ShieldCheck,
} from "lucide-react"
import { SignaturePadClient } from "@/components/ui/SignaturePadClient"
import { GmpStaffSelect } from "@/components/ui/GmpStaffSelect"
import { isSelectedStaffCurrentUser } from "@/lib/gmpStaff"
import { useMaintenanceDraft } from "../_components/useMaintenanceDraft"
import { DraftBanner, SaveDraftButton } from "../_components/DraftControls"
import {
  MER_DOC_META,
  MER_EQUIPMENTS,
  MER_LINES,
  MER_SHIFTS,
  buildDefaultEquipmentStatuses,
  type MerEquipmentKey,
  type MerEquipmentStatus,
  type MerLine,
  type MerShift,
} from "./constants"
import { getMonitoringEquipmentDayStatus, saveMonitoringEquipmentRecord } from "./actions"

function getTodayDateString(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, "0")
  const d = String(now.getDate()).padStart(2, "0")
  return `${y}-${m}-${d}`
}

function getCurrentTimeString(): string {
  return new Date().toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
}

type ExistingMerRecord = {
  id: string
  line: string
  shift: string
  inspectionTime: string
  remarks: string | null
  checkedBy: string
  performedSignature: string | null
  verifiedBy: string | null
  [key: string]: unknown
}

export function MERForm({ userName }: { userName: string }) {
  const [date, setDate] = useState(getTodayDateString())
  const [line, setLine] = useState<MerLine>("LINE 1 (800ML)")
  const [shift, setShift] = useState<MerShift>(() => (new Date().getHours() < 12 ? "AM" : "PM"))
  const [inspectionTime, setInspectionTime] = useState(getCurrentTimeString())
  const [statuses, setStatuses] = useState<Record<MerEquipmentKey, MerEquipmentStatus>>(buildDefaultEquipmentStatuses)
  const [remarks, setRemarks] = useState("")
  const [checkedBy, setCheckedBy] = useState("")
  const [signature, setSignature] = useState<string | null>(null)

  const [dayRecords, setDayRecords] = useState<ExistingMerRecord[]>([])
  const [loadingExisting, setLoadingExisting] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [successInfo, setSuccessInfo] = useState<{ date: string; line: string; shift: string } | null>(null)
  const [error, setError] = useState("")

  const applyRecordToForm = useCallback(
    (rec: ExistingMerRecord | null) => {
      if (rec) {
        setInspectionTime(rec.inspectionTime || getCurrentTimeString())
        const nextStatuses = buildDefaultEquipmentStatuses()
        for (const eq of MER_EQUIPMENTS) {
          const val = rec[eq.key]
          nextStatuses[eq.key] = val === "NOT_GOOD" ? "NOT_GOOD" : "GOOD"
        }
        setStatuses(nextStatuses)
        setRemarks(rec.remarks || "")
        setCheckedBy(rec.checkedBy || "")
        setSignature(rec.performedSignature || null)
      } else {
        setInspectionTime(getCurrentTimeString())
        setStatuses(buildDefaultEquipmentStatuses())
        setRemarks("")
        setCheckedBy("")
        setSignature(null)
      }
    },
    []
  )

  const fetchDayRecords = useCallback(
    async (targetDate: string, targetLine: MerLine, targetShift: MerShift) => {
      setLoadingExisting(true)
      try {
        const res = await getMonitoringEquipmentDayStatus(targetDate)
        const list = res.success && Array.isArray(res.data)
          ? (res.data as unknown as ExistingMerRecord[])
          : []
        setDayRecords(list)
        const matched = list.find((r) => r.line === targetLine && r.shift === targetShift) || null
        applyRecordToForm(matched)
      } catch {
        setDayRecords([])
        applyRecordToForm(null)
      } finally {
        setLoadingExisting(false)
      }
    },
    [applyRecordToForm]
  )

  useEffect(() => {
    let cancelled = false
    getMonitoringEquipmentDayStatus(date)
      .then((res) => {
        if (cancelled) return
        const list = res.success && Array.isArray(res.data)
          ? (res.data as unknown as ExistingMerRecord[])
          : []
        setDayRecords(list)
        const matched = list.find((r) => r.line === line && r.shift === shift) || null
        applyRecordToForm(matched)
      })
      .catch(() => {
        if (!cancelled) {
          setDayRecords([])
          applyRecordToForm(null)
        }
      })
    return () => {
      cancelled = true
    }
    // Initial mount fetch only; subsequent changes use explicit handlers
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const currentExisting = dayRecords.find((r) => r.line === line && r.shift === shift) || null

  function handleDateChange(newDate: string) {
    setDate(newDate)
    void fetchDayRecords(newDate, line, shift)
  }

  function handleLineChange(newLine: MerLine) {
    setLine(newLine)
    const matched = dayRecords.find((r) => r.line === newLine && r.shift === shift) || null
    applyRecordToForm(matched)
  }

  function handleShiftChange(newShift: MerShift) {
    setShift(newShift)
    const matched = dayRecords.find((r) => r.line === line && r.shift === newShift) || null
    applyRecordToForm(matched)
  }

  const draft = useMaintenanceDraft("mer", {
    values: () => ({ date, line, shift, inspectionTime, statuses, remarks, checkedBy }),
    apply: (v) => {
      if (v.date) setDate(v.date)
      if (v.line) setLine(v.line)
      if (v.shift) setShift(v.shift)
      if (v.inspectionTime) setInspectionTime(v.inspectionTime)
      if (v.statuses) setStatuses(v.statuses)
      if (typeof v.remarks === "string") setRemarks(v.remarks)
      if (v.checkedBy !== undefined) setCheckedBy(v.checkedBy || "")
    },
  })

  const notGoodItems = MER_EQUIPMENTS.filter((eq) => statuses[eq.key] === "NOT_GOOD")
  const goodCount = MER_EQUIPMENTS.length - notGoodItems.length

  function setEquipmentStatus(key: MerEquipmentKey, value: MerEquipmentStatus) {
    setStatuses((prev) => ({ ...prev, [key]: value }))
  }

  function handleMarkAllGood() {
    setStatuses(buildDefaultEquipmentStatuses())
  }

  async function handleSubmit() {
    setError("")
    if (!date) {
      setError("Please select an inspection date.")
      return
    }
    if (!inspectionTime.trim()) {
      setError("Please enter the inspection time.")
      return
    }
    if (!checkedBy.trim()) {
      setError("Please enter the inspector name under Checked By.")
      return
    }
    if (notGoodItems.length > 0 && !remarks.trim()) {
      setError("Please provide remarks describing the issue for equipment marked Not Good (X).")
      return
    }
    if (!signature) {
      setError("Digital signature is required before submission.")
      return
    }

    setIsSubmitting(true)
    const res = await saveMonitoringEquipmentRecord({
      date,
      line,
      shift,
      inspectionTime,
      statuses,
      remarks,
      checkedBy,
      performedSignature: signature,
    })

    setIsSubmitting(false)

    if (res.success) {
      await draft.clearDraft()
      await fetchDayRecords(date, line, shift)
      setSuccessInfo({ date, line, shift })
    } else {
      setError(res.error || "Failed to save Monitoring of Equipment Record.")
    }
  }

  if (successInfo) {
    return (
      <div className="bg-white rounded-3xl p-8 sm:p-12 shadow-sm border border-gray-100 text-center max-w-2xl mx-auto mt-12">
        <div className="w-20 h-20 bg-emerald-100 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle2 className="w-10 h-10 text-emerald-600" />
        </div>
        <h2 className="text-3xl font-black text-gray-900 tracking-tight mb-3 uppercase">
          Record Saved Successfully
        </h2>
        <p className="text-gray-600 mb-2 font-semibold">
          {MER_DOC_META.recNo} — {successInfo.line} ({successInfo.shift} Shift)
        </p>
        <p className="text-gray-500 mb-8 text-sm">
          Inspection date: <span className="font-bold text-gray-800">{successInfo.date}</span>. Pending supervisor verification in GMP Summary.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setSuccessInfo(null)}
            className="inline-flex items-center justify-center bg-emerald-600 text-white px-6 py-3 rounded-xl font-bold uppercase tracking-wider text-sm hover:bg-emerald-700 transition-colors shadow-sm"
          >
            Submit Another Shift / Line
          </button>
          <Link
            href="/forms/maintenance/reports/mer"
            className="inline-flex items-center justify-center bg-slate-900 text-white px-6 py-3 rounded-xl font-bold uppercase tracking-wider text-sm hover:bg-slate-800 transition-colors shadow-sm"
          >
            <FileBarChart className="w-4 h-4 mr-2" /> View Monthly Report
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
    <div className="max-w-5xl mx-auto">
      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 p-6 sm:p-10 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-72 h-72 bg-emerald-400/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
          <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-2.5 mb-4">
                <Link
                  href="/forms/maintenance"
                  className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg backdrop-blur-sm border border-white/10 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4 text-white" />
                </Link>
                <div className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-200 text-xs font-bold uppercase tracking-widest border border-emerald-400/30">
                  <Activity className="w-3.5 h-3.5 mr-2" /> {MER_DOC_META.recNo}
                </div>
                <span className="text-xs font-semibold text-slate-300 bg-white/10 px-2.5 py-1 rounded-full">
                  Rev {MER_DOC_META.revNo} · Effective {MER_DOC_META.effectiveDate}
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-2 uppercase">
                Monitoring of Equipment Records
              </h1>
              <p className="text-slate-300 font-medium text-sm">
                Daily Line 1 (800ML) &amp; Line 2 (425ML) AM/PM Equipment Condition Checklist
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href="/forms/maintenance/reports/mer"
                className="inline-flex items-center px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold uppercase tracking-wider border border-white/15 transition-colors"
              >
                <FileBarChart className="w-4 h-4 mr-2" /> Monthly Report
              </Link>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-10 space-y-8">
          <DraftBanner draft={draft} />

          {error && (
            <div className="bg-red-50 text-red-800 p-4 rounded-xl border border-red-200 font-bold text-sm flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Selection Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Inspection Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => handleDateChange(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Production Line
              </label>
              <div className="grid grid-cols-2 gap-2">
                {MER_LINES.map((item) => {
                  const active = line === item.value
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => handleLineChange(item.value)}
                      className={`px-3 py-3 rounded-xl text-xs font-black uppercase tracking-wider border transition-all ${
                        active
                          ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                          : "bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-100"
                      }`}
                    >
                      {item.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Shift (AM / PM)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {MER_SHIFTS.map((item) => {
                  const active = shift === item.value
                  const hasSubmitted = dayRecords.some((r) => r.line === line && r.shift === item.value)
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => handleShiftChange(item.value)}
                      className={`px-3 py-3 rounded-xl text-xs font-black uppercase tracking-wider border transition-all flex items-center justify-center gap-1.5 ${
                        active
                          ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                          : "bg-gray-50 text-gray-700 border-gray-300 hover:bg-gray-100"
                      }`}
                    >
                      <span>{item.value}</span>
                      {hasSubmitted && (
                        <CheckCircle2 className={`w-3.5 h-3.5 ${active ? "text-emerald-400" : "text-emerald-600"}`} />
                      )}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Inspection Time
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  required
                  value={inspectionTime}
                  onChange={(e) => setInspectionTime(e.target.value)}
                  placeholder="e.g. 08:30 AM"
                  className="w-full pl-10 pr-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
                />
              </div>
            </div>
          </div>

          {/* Existing Record Status Banner */}
          {loadingExisting ? (
            <div className="flex items-center gap-2 text-xs font-bold text-gray-500 uppercase tracking-wider">
              <Loader2 className="w-4 h-4 animate-spin" /> Checking existing shift records for {date}...
            </div>
          ) : currentExisting ? (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-amber-900 text-sm font-bold">
                <ShieldCheck className="w-5 h-5 text-amber-600 shrink-0" />
                <span>
                  Existing record loaded for {line} ({shift} Shift) on {date}. Submitting will update this shift record.
                </span>
              </div>
              {currentExisting.verifiedBy && (
                <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black uppercase">
                  Verified by {currentExisting.verifiedBy}
                </span>
              )}
            </div>
          ) : null}

          {/* Equipment Checklist Section */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-100 pb-4">
              <div>
                <h2 className="text-lg font-black text-gray-900 uppercase tracking-tight">
                  Equipment Condition Checklist ({MER_EQUIPMENTS.length} Items)
                </h2>
                <p className="text-xs font-semibold text-gray-500 mt-0.5">
                  Legend: <span className="text-emerald-700 font-black">√ Good / Satisfied</span> ·{" "}
                  <span className="text-red-600 font-black">X Not Good / Not Satisfied</span>
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs font-black uppercase px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                  {goodCount} Good · {notGoodItems.length} Not Good
                </span>
                <button
                  type="button"
                  onClick={handleMarkAllGood}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider transition-colors shadow-sm"
                >
                  Mark All √ Good
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {MER_EQUIPMENTS.map((eq, index) => {
                const status = statuses[eq.key]
                const isGood = status === "GOOD"
                return (
                  <div
                    key={eq.key}
                    className={`rounded-2xl border p-4 flex items-center justify-between gap-3 transition-all ${
                      isGood
                        ? "border-emerald-200 bg-emerald-50/30"
                        : "border-red-300 bg-red-50/50"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span
                        className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs font-black shrink-0 ${
                          isGood ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-700"
                        }`}
                      >
                        {index + 1}
                      </span>
                      <span className="font-extrabold text-sm text-gray-900 uppercase tracking-tight truncate">
                        {eq.label}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEquipmentStatus(eq.key, "GOOD")}
                        className={`px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1 border transition-all ${
                          isGood
                            ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                            : "bg-white text-gray-500 border-gray-200 hover:bg-emerald-50 hover:text-emerald-700"
                        }`}
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" /> Good
                      </button>
                      <button
                        type="button"
                        onClick={() => setEquipmentStatus(eq.key, "NOT_GOOD")}
                        className={`px-3 py-2 rounded-xl text-xs font-black uppercase tracking-wider flex items-center gap-1 border transition-all ${
                          !isGood
                            ? "bg-red-600 text-white border-red-600 shadow-sm"
                            : "bg-white text-gray-500 border-gray-200 hover:bg-red-50 hover:text-red-700"
                        }`}
                      >
                        <X className="w-3.5 h-3.5 stroke-[3]" /> Not Good
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Remarks & Checked By */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-2">
            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Remarks / Corrective Action{" "}
                {notGoodItems.length > 0 ? (
                  <span className="text-red-600">* Required for Not Good items</span>
                ) : (
                  <span className="text-gray-400 font-semibold">(Optional)</span>
                )}
              </label>
              <textarea
                rows={3}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder={
                  notGoodItems.length > 0
                    ? `Describe issue for: ${notGoodItems.map((i) => i.label).join(", ")}`
                    : "Enter any observations or maintenance notes..."
                }
                className={`w-full px-4 py-3 rounded-xl border bg-gray-50 text-gray-900 font-medium text-sm focus:ring-2 outline-none ${
                  notGoodItems.length > 0
                    ? "border-red-300 focus:ring-red-400 focus:border-red-400"
                    : "border-gray-300 focus:ring-emerald-500 focus:border-emerald-500"
                }`}
              />
            </div>

            <div className="space-y-2">
              <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                Checked By (Technician / Operator)
              </label>
              <GmpStaffSelect
                required
                value={checkedBy}
                onChange={setCheckedBy}
                legacyValue={currentExisting?.checkedBy || null}
                className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 text-gray-900 font-bold focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              />
              <p className="text-xs text-gray-500">
                Supervisor verification and signature will be completed in GMP Summary after submission.
              </p>
            </div>
          </div>

          {/* Signature Pad */}
          <div className="space-y-3 pt-2 border-t border-gray-100">
            <SignaturePadClient
              label="Checked By Digital Signature"
              onSave={(sig) => setSignature(sig)}
              savedSignatureUrl={currentExisting?.performedSignature || undefined}
              autoLoadSaved={isSelectedStaffCurrentUser(checkedBy, userName)}
            />
          </div>

          {/* Submit Row */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-gray-100">
            <SaveDraftButton draft={draft} />
            <button
              type="button"
              onClick={handleSubmit}
              disabled={isSubmitting}
              className="inline-flex items-center justify-center px-8 py-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase tracking-wider text-sm transition-all shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Saving Record...
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 mr-2" />
                  {currentExisting ? "Update Inspection Record" : "Submit Inspection Record"}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
