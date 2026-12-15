"use client"

import React, { useState } from "react"
import Link from "next/link"
import { ArrowLeft, Pencil, Printer, RefreshCw, ShieldCheck, CheckCircle2 } from "lucide-react"
import {
  DEFAULT_DFGDR_VERIFIED_BY,
  formatIsoToDisplayDate,
  type ResolvedDfgdrDay,
} from "@/lib/gmp/finishedGoodsDistributionTypes"
import { getDfgdrDaysAction, verifyDfgdrDays } from "@/app/forms/maintenance/dfgdr/actions"
import { DfgdrDocumentSheet } from "@/components/forms/gmp/DfgdrDocumentSheet"
import { DfgdrEditModal } from "@/components/forms/gmp/DfgdrEditModal"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

interface Props {
  initialDays: ResolvedDfgdrDay[]
  initialMonth: number
  initialYear: number
  initialDate?: string
  currentUserName: string
}

export function MaintenanceDFGDRReportClient({
  initialDays,
  initialMonth,
  initialYear,
  initialDate,
  currentUserName,
}: Props) {
  const [month, setMonth] = useState(initialMonth)
  const [year, setYear] = useState(initialYear)
  const [days, setDays] = useState<ResolvedDfgdrDay[]>(initialDays)
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    if (initialDate && initialDays.some((d) => d.distributionDate === initialDate)) {
      return initialDate
    }
    return initialDays[0]?.distributionDate || "ALL"
  })
  const [loading, setLoading] = useState(false)
  const [editingDay, setEditingDay] = useState<ResolvedDfgdrDay | null>(null)
  const [verifyTargetDates, setVerifyTargetDates] = useState<string[] | null>(null)
  const [verifyMsg, setVerifyMsg] = useState("")

  const refresh = async (m = month, y = year) => {
    setLoading(true)
    const res = await getDfgdrDaysAction({ month: m, year: y })
    if (res.success && res.data) {
      setDays(res.data)
      if (selectedDate !== "ALL" && !res.data.some((d) => d.distributionDate === selectedDate)) {
        setSelectedDate(res.data[0]?.distributionDate || "ALL")
      }
    }
    setLoading(false)
  }

  const visibleDays =
    selectedDate === "ALL"
      ? days
      : days.filter((d) => d.distributionDate === selectedDate)

  const unverifiedVisible = visibleDays.filter((d) => !d.verifiedSignature)
  const currentSingle = visibleDays.length === 1 ? visibleDays[0] : null

  const handleVerifyConfirm = async (signature: string, selectedVerifier?: string) => {
    if (!verifyTargetDates || verifyTargetDates.length === 0) return
    const res = await verifyDfgdrDays({
      dates: verifyTargetDates,
      verifiedBy: selectedVerifier || DEFAULT_DFGDR_VERIFIED_BY,
      verifiedSignature: signature,
    })
    if (res.success) {
      setVerifyTargetDates(null)
      setVerifyMsg(`Berjaya mengesahkan ${verifyTargetDates.length} tarikh SGMP/22/DFGDR.`)
      setTimeout(() => setVerifyMsg(""), 5000)
      await refresh(month, year)
    } else {
      alert(res.error || "Gagal mengesahkan rekod.")
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white py-6 px-4 sm:px-6 print:p-0">
      <style>{`
        @media print {
          @page {
            size: A4 landscape;
            margin: 6mm;
          }
          body {
            background: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* Screen Toolbar */}
      <div className="max-w-7xl mx-auto mb-6 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/forms/maintenance/reports"
            className="inline-flex items-center text-sm font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Kembali ke GMP Reports
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/forms/maintenance/reports/stf"
              className="px-3.5 py-2 text-xs font-black uppercase bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl hover:bg-emerald-100"
            >
              ← SGMP/22/STF Report
            </Link>
            <Link
              href="/forms/maintenance/summary?formType=dfgdr"
              className="px-3.5 py-2 text-xs font-black uppercase bg-amber-50 text-amber-900 border border-amber-200 rounded-xl hover:bg-amber-100"
            >
              Buka di GMP Summary
            </Link>
          </div>
        </div>

        {verifyMsg && (
          <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl font-bold text-sm flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
            {verifyMsg}
          </div>
        )}

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-black uppercase tracking-tight text-slate-900">
                SGMP/22/DFGDR — Daily Finished Goods Distribution Records
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-jana daripada Production Handover &middot; Destination: BOMSB &middot; Prepared By: Ariffin Halim &middot; Verified By: Firdaus
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {currentSingle && (
                <button
                  type="button"
                  onClick={() => setEditingDay(currentSingle)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-black uppercase bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow"
                >
                  <Pencil className="w-4 h-4" /> Edit Report
                </button>
              )}
              {unverifiedVisible.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setVerifyTargetDates(unverifiedVisible.map((d) => d.distributionDate))
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-black uppercase bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow"
                >
                  <ShieldCheck className="w-4 h-4" /> Verify ({unverifiedVisible.length}) — Firdaus
                </button>
              )}
              <GmpExcelExportButton formType="dfgdr" month={month} year={year} />
              <button
                type="button"
                onClick={() => window.print()}
                disabled={visibleDays.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-black uppercase bg-slate-900 hover:bg-slate-800 text-white rounded-xl shadow disabled:opacity-50"
              >
                <Printer className="w-4 h-4" /> Print A4 Landscape
              </button>
            </div>
          </div>

          {/* Filter Row */}
          <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100">
            <select
              value={month}
              onChange={(e) => {
                const m = Number(e.target.value)
                setMonth(m)
                refresh(m, year)
              }}
              className="px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold bg-white"
            >
              {MONTHS.map((label, idx) => (
                <option key={label} value={idx + 1}>
                  {label}
                </option>
              ))}
            </select>

            <select
              value={year}
              onChange={(e) => {
                const y = Number(e.target.value)
                setYear(y)
                refresh(month, y)
              }}
              className="px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold bg-white"
            >
              {[year - 1, year, year + 1].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            <select
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="flex-1 min-w-[240px] px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold bg-white"
            >
              <option value="ALL">
                Papar Semua Tarikh ({days.length} hari dalam {MONTHS[month - 1]} {year})
              </option>
              {days.map((d) => (
                <option key={d.distributionDate} value={d.distributionDate}>
                  {formatIsoToDisplayDate(d.distributionDate)} — {d.rows.length} baris ({d.totalBoxes.toLocaleString()} BOX) {d.verifiedSignature ? "✓ Verified" : "• Pending"}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => refresh()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-black uppercase bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-xl border border-blue-200"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
          </div>
        </div>
      </div>

      {/* Printable A4 Landscape Sheets */}
      <div className="max-w-7xl mx-auto space-y-8 print:space-y-0 print:max-w-none">
        {visibleDays.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 print:hidden">
            Tiada rekod Daily Finished Goods Distribution untuk {MONTHS[month - 1]} {year}.
          </div>
        ) : (
          visibleDays.map((day, index) => (
            <div
              key={day.distributionDate}
              className={
                index < visibleDays.length - 1
                  ? "print:break-after-page"
                  : ""
              }
            >
              {selectedDate === "ALL" && (
                <div className="mb-2 flex items-center justify-between text-xs text-slate-600 print:hidden">
                  <span className="font-bold">
                    #{index + 1} &middot; Tarikh {formatIsoToDisplayDate(day.distributionDate)} ({day.rows.length} baris &middot; {day.totalBoxes.toLocaleString()} BOX)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingDay(day)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-300 rounded-lg font-bold hover:bg-amber-100"
                    >
                      <Pencil className="w-3 h-3" /> Edit
                    </button>
                    {!day.verifiedSignature && (
                      <button
                        type="button"
                        onClick={() => setVerifyTargetDates([day.distributionDate])}
                        className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 text-white rounded-lg font-bold hover:bg-emerald-700"
                      >
                        <ShieldCheck className="w-3 h-3" /> Verify
                      </button>
                    )}
                  </div>
                </div>
              )}
              <div className="overflow-x-auto print:overflow-visible">
                <div className="min-w-[960px] print:min-w-0">
                  <DfgdrDocumentSheet day={day} minRows={16} />
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {editingDay && (
        <DfgdrEditModal
          day={editingDay}
          currentUserName={currentUserName}
          onClose={() => setEditingDay(null)}
          onSaved={() => {
            setEditingDay(null)
            refresh()
          }}
        />
      )}

      {verifyTargetDates && (
        <GenericSignatureModal
          isOpen={true}
          onClose={() => setVerifyTargetDates(null)}
          onConfirm={handleVerifyConfirm}
          userName={currentUserName}
          role="Verifier"
          title={`Verify SGMP/22/DFGDR (${verifyTargetDates.length} Tarikh)`}
          description={`Tandatangan digital oleh Firdaus untuk mengesahkan ${verifyTargetDates.length} rekod Daily Finished Goods Distribution Records.`}
          verifierOptions={[DEFAULT_DFGDR_VERIFIED_BY]}
          defaultVerifier={DEFAULT_DFGDR_VERIFIED_BY}
        />
      )}
    </div>
  )
}
