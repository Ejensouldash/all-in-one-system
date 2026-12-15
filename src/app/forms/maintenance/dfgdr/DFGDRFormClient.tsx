"use client"

import React, { useState } from "react"
import Link from "next/link"
import {
  Calendar,
  Pencil,
  Printer,
  RefreshCw,
  CheckCircle2,
  Clock,
  Plus,
  ShieldCheck,
} from "lucide-react"
import {
  DEFAULT_DFGDR_PREPARED_BY,
  DEFAULT_DFGDR_VERIFIED_BY,
  formatIsoToDisplayDate,
  type ResolvedDfgdrDay,
} from "@/lib/gmp/finishedGoodsDistributionTypes"
import { getDfgdrDaysAction, verifyDfgdrDays } from "./actions"
import { DfgdrDocumentSheet } from "@/components/forms/gmp/DfgdrDocumentSheet"
import { DfgdrEditModal } from "@/components/forms/gmp/DfgdrEditModal"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

interface DFGDRFormClientProps {
  initialDays: ResolvedDfgdrDay[]
  initialMonth: number
  initialYear: number
  currentUserName: string
}

export function DFGDRFormClient({
  initialDays,
  initialMonth,
  initialYear,
  currentUserName,
}: DFGDRFormClientProps) {
  const [month, setMonth] = useState(initialMonth)
  const [year, setYear] = useState(initialYear)
  const [days, setDays] = useState<ResolvedDfgdrDay[]>(initialDays)
  const [selectedDate, setSelectedDate] = useState<string>(
    initialDays[0]?.distributionDate || new Date().toISOString().slice(0, 10)
  )
  const [customDate, setCustomDate] = useState<string>(new Date().toISOString().slice(0, 10))
  const [loading, setLoading] = useState(false)
  const [editingDay, setEditingDay] = useState<ResolvedDfgdrDay | null>(null)
  const [verifyingDay, setVerifyingDay] = useState<ResolvedDfgdrDay | null>(null)

  const selectedDay: ResolvedDfgdrDay | null =
    days.find((d) => d.distributionDate === selectedDate) || days[0] || null

  const refresh = async (m = month, y = year, focusDate?: string) => {
    setLoading(true)
    const res = await getDfgdrDaysAction({ month: m, year: y })
    if (res.success && res.data) {
      setDays(res.data)
      if (focusDate) {
        setSelectedDate(focusDate)
      } else if (!res.data.some((d) => d.distributionDate === selectedDate)) {
        setSelectedDate(res.data[0]?.distributionDate || "")
      }
    }
    setLoading(false)
  }

  const handleOpenCustomDate = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(customDate)) return
    const existing = days.find((d) => d.distributionDate === customDate)
    if (existing) {
      setSelectedDate(customDate)
      setEditingDay(existing)
      return
    }
    setLoading(true)
    const res = await getDfgdrDaysAction({ date: customDate })
    setLoading(false)
    if (res.success && res.data && res.data[0]) {
      setEditingDay(res.data[0])
    } else {
      setEditingDay({
        id: `date:${customDate}`,
        recordId: null,
        distributionDate: customDate,
        handoverIds: [],
        handoverNumbers: [],
        hasOverrides: false,
        rows: [],
        allRows: [],
        totalBoxes: 0,
        preparedBy: DEFAULT_DFGDR_PREPARED_BY,
        preparedSignature: null,
        verifiedBy: null,
        verifiedSignature: null,
        verifiedAt: null,
        remarks: "",
      })
    }
  }

  const handleVerifyConfirm = async (signature: string, chosenVerifier?: string) => {
    if (!verifyingDay) return
    const res = await verifyDfgdrDays({
      dates: [verifyingDay.distributionDate],
      verifiedBy: chosenVerifier || DEFAULT_DFGDR_VERIFIED_BY,
      verifiedSignature: signature,
    })
    if (res.success) {
      setVerifyingDay(null)
      await refresh(month, year, verifyingDay.distributionDate)
    } else {
      alert(res.error || "Gagal mengesahkan rekod.")
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-indigo-950 via-slate-900 to-blue-950 text-white rounded-2xl p-6 sm:p-8 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 text-indigo-200 text-xs font-black uppercase tracking-widest mb-3">
              SGMP/22/DFGDR &middot; Auto-Sync dari Production Handover
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Daily Finished Goods Distribution Records
            </h1>
            <p className="text-sm text-indigo-100/80 mt-1 max-w-2xl">
              Menghimpunkan semua item Handover &amp; potongan (TAHFIZ, STAFF, SAMPLE dll.) mengikut tarikh dengan Destination lalai <strong>BOMSB</strong>, Prepared By <strong>Ariffin Halim</strong>, dan Verified By <strong>Firdaus</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 bg-white/10 p-2 rounded-xl border border-white/15">
            <input
              type="date"
              value={customDate}
              onChange={(e) => setCustomDate(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg bg-white text-slate-900 text-xs font-bold"
            />
            <button
              type="button"
              onClick={handleOpenCustomDate}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs uppercase rounded-lg"
            >
              <Plus className="w-3.5 h-3.5" /> Buka / Edit Tarikh
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <select
            value={month}
            onChange={(e) => {
              const m = Number(e.target.value)
              setMonth(m)
              refresh(m, year)
            }}
            className="px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-bold [&>option]:text-slate-900"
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
            className="px-3 py-2 rounded-xl bg-white/10 border border-white/20 text-white text-sm font-bold [&>option]:text-slate-900"
          >
            {[year - 1, year, year + 1].map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => refresh()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-bold uppercase"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Muat Semula ({days.length} hari)
          </button>
        </div>
      </div>

      {/* Main Split View */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-3 space-y-2.5">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-600">
            Tarikh Rekod ({MONTHS[month - 1]} {year})
          </h2>

          {days.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
              Tiada rekod Handover / DFGDR bagi bulan ini.
            </div>
          ) : (
            <div className="space-y-2 max-h-[760px] overflow-y-auto pr-1">
              {days.map((day) => {
                const isSelected = selectedDay?.distributionDate === day.distributionDate
                const isVerified = Boolean(day.verifiedSignature)
                return (
                  <button
                    key={day.distributionDate}
                    type="button"
                    onClick={() => setSelectedDate(day.distributionDate)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all ${
                      isSelected
                        ? "bg-slate-900 text-white border-slate-900 shadow-lg"
                        : "bg-white text-slate-900 border-slate-200 hover:border-slate-400"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-black text-sm">
                        <Calendar className="w-3.5 h-3.5 opacity-70" />
                        {formatIsoToDisplayDate(day.distributionDate)}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          isVerified
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {isVerified ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {isVerified ? "Verified" : "Pending"}
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 flex items-center justify-between text-xs ${
                        isSelected ? "text-slate-300" : "text-slate-600"
                      }`}
                    >
                      <span>{day.rows.length} baris</span>
                      <span className="font-bold">{day.totalBoxes.toLocaleString()} BOX</span>
                    </div>
                    <div
                      className={`mt-1 text-[11px] truncate ${
                        isSelected ? "text-indigo-300" : "text-slate-500"
                      }`}
                    >
                      Prepared: {day.preparedBy}
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="xl:col-span-9 space-y-4">
          {selectedDay ? (
            <>
              <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm font-bold text-slate-800">
                  Rekod Tarikh {formatIsoToDisplayDate(selectedDay.distributionDate)} &middot;{" "}
                  <span className="text-indigo-700">
                    {selectedDay.totalBoxes.toLocaleString()} BOX
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingDay(selectedDay)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-black uppercase bg-amber-50 text-amber-900 border border-amber-300 rounded-xl hover:bg-amber-100"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit Report / Baris
                  </button>
                  {!selectedDay.verifiedSignature && (
                    <button
                      type="button"
                      onClick={() => setVerifyingDay(selectedDay)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-black uppercase bg-emerald-600 text-white rounded-xl hover:bg-emerald-700"
                    >
                      <ShieldCheck className="w-3.5 h-3.5" /> Verify (Firdaus)
                    </button>
                  )}
                  <Link
                    href={`/forms/maintenance/reports/dfgdr?month=${month}&year=${year}&date=${selectedDay.distributionDate}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-black uppercase bg-slate-900 text-white rounded-xl hover:bg-slate-800"
                  >
                    <Printer className="w-3.5 h-3.5" /> Buka &amp; Cetak A4
                  </Link>
                </div>
              </div>

              <div className="overflow-x-auto">
                <div className="min-w-[920px]">
                  <DfgdrDocumentSheet day={selectedDay} minRows={14} />
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
              Pilih tarikh di sebelah kiri atau klik &ldquo;Buka / Edit Tarikh&rdquo; untuk mula.
            </div>
          )}
        </div>
      </div>

      {editingDay && (
        <DfgdrEditModal
          day={editingDay}
          currentUserName={currentUserName}
          onClose={() => setEditingDay(null)}
          onSaved={() => {
            const targetDate = editingDay.distributionDate
            const [yStr, mStr] = targetDate.split("-")
            const targetY = Number(yStr) || year
            const targetM = Number(mStr) || month
            setEditingDay(null)
            setYear(targetY)
            setMonth(targetM)
            refresh(targetM, targetY, targetDate)
          }}
        />
      )}

      {verifyingDay && (
        <GenericSignatureModal
          isOpen={true}
          onClose={() => setVerifyingDay(null)}
          onConfirm={handleVerifyConfirm}
          userName={currentUserName}
          role="Production Manager / Verifier"
          title={`Verify SGMP/22/DFGDR (${formatIsoToDisplayDate(verifyingDay.distributionDate)})`}
          description="Sahkan rekod Daily Finished Goods Distribution Records bagi tarikh ini."
          verifierOptions={[DEFAULT_DFGDR_VERIFIED_BY]}
          defaultVerifier={DEFAULT_DFGDR_VERIFIED_BY}
        />
      )}
    </div>
  )
}
