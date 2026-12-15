"use client"

import React, { useState } from "react"
import Link from "next/link"
import { ArrowLeft, Pencil, Plus, Printer, RefreshCw } from "lucide-react"
import {
  formatIsoToDisplayDate,
  type ResolvedStfRecord,
} from "@/lib/gmp/finishedGoodsDistributionTypes"
import { getStfRecordsAction } from "@/app/forms/maintenance/stf/actions"
import { StfDocumentSheet } from "@/components/forms/gmp/StfDocumentSheet"
import { StfEditModal } from "@/components/forms/gmp/StfEditModal"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

interface Props {
  initialRecords: ResolvedStfRecord[]
  initialMonth: number
  initialYear: number
  initialHandoverId?: string
}

export function MaintenanceSTFReportClient({
  initialRecords,
  initialMonth,
  initialYear,
  initialHandoverId,
}: Props) {
  const [month, setMonth] = useState(initialMonth)
  const [year, setYear] = useState(initialYear)
  const [records, setRecords] = useState<ResolvedStfRecord[]>(initialRecords)
  const [selectedId, setSelectedId] = useState<string>(() => {
    if (initialHandoverId) {
      const matched = initialRecords.find((r) => r.handoverId === initialHandoverId)
      if (matched) return matched.id
    }
    return initialRecords[0]?.id || "ALL"
  })
  const [loading, setLoading] = useState(false)
  const [editingRecord, setEditingRecord] = useState<ResolvedStfRecord | null | undefined>(
    undefined
  )

  const refresh = async (m = month, y = year) => {
    setLoading(true)
    const res = await getStfRecordsAction(m, y)
    if (res.success && res.data) {
      setRecords(res.data)
      if (selectedId !== "ALL" && !res.data.some((r) => r.id === selectedId)) {
        setSelectedId(res.data[0]?.id || "ALL")
      }
    }
    setLoading(false)
  }

  const visibleRecords =
    selectedId === "ALL"
      ? records
      : records.filter((r) => r.id === selectedId)

  const currentSingle = visibleRecords.length === 1 ? visibleRecords[0] : null

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white py-6 px-4 sm:px-6 print:p-0">
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 8mm;
          }
          body {
            background: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
        }
      `}</style>

      {/* Screen Toolbar */}
      <div className="max-w-5xl mx-auto mb-6 space-y-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/forms/maintenance/reports"
            className="inline-flex items-center text-sm font-bold text-slate-600 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Kembali ke GMP Reports
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/forms/maintenance/reports/dfgdr"
              className="px-3.5 py-2 text-xs font-black uppercase bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-xl hover:bg-indigo-100"
            >
              Seterusnya: SGMP/22/DFGDR Report →
            </Link>
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-xl font-black uppercase tracking-tight text-slate-900">
                SGMP/22/STF — Stock Transfer Form Report
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                Auto-jana daripada Production Handover &middot; Lengkap dengan Cop Digital Syarikat &amp; Tandatangan Sender/Recipient
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingRecord(null)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-black uppercase bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl"
              >
                <Plus className="w-4 h-4" /> Manual STF
              </button>
              {currentSingle && (
                <button
                  type="button"
                  onClick={() => setEditingRecord(currentSingle)}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-black uppercase bg-amber-500 hover:bg-amber-600 text-white rounded-xl shadow"
                >
                  <Pencil className="w-4 h-4" /> Edit Report
                </button>
              )}
              <GmpExcelExportButton formType="stf" month={month} year={year} />
              <button
                type="button"
                onClick={() => window.print()}
                disabled={visibleRecords.length === 0}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-black uppercase bg-slate-900 hover:bg-slate-800 text-white rounded-xl shadow disabled:opacity-50"
              >
                <Printer className="w-4 h-4" /> Print A4 Portrait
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
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="flex-1 min-w-[220px] px-3 py-2 border border-slate-300 rounded-xl text-sm font-bold bg-white"
            >
              <option value="ALL">
                Papar Semua ({records.length} Stock Transfer Forms)
              </option>
              {records.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatIsoToDisplayDate(r.transferDate)} — {r.handoverNumber} ({r.totalBoxes} BOX &middot; {r.status})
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

      {/* Printable A4 Portrait Sheets */}
      <div className="max-w-5xl mx-auto space-y-8 print:space-y-0 print:max-w-none">
        {visibleRecords.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-500 print:hidden">
            Tiada rekod Stock Transfer Form untuk {MONTHS[month - 1]} {year}.
          </div>
        ) : (
          visibleRecords.map((rec, index) => (
            <div
              key={rec.id}
              className={
                index < visibleRecords.length - 1
                  ? "print:break-after-page"
                  : ""
              }
            >
              {selectedId === "ALL" && (
                <div className="max-w-[794px] mx-auto mb-2 flex items-center justify-between text-xs text-slate-600 print:hidden">
                  <span className="font-bold">
                    #{index + 1} &middot; {rec.handoverNumber} ({formatIsoToDisplayDate(rec.transferDate)})
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingRecord(rec)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-50 text-amber-800 border border-amber-300 rounded-lg font-bold hover:bg-amber-100"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                </div>
              )}
              <StfDocumentSheet record={rec} />
            </div>
          ))
        )}
      </div>

      {editingRecord !== undefined && (
        <StfEditModal
          record={editingRecord}
          onClose={() => setEditingRecord(undefined)}
          onSaved={() => {
            setEditingRecord(undefined)
            refresh()
          }}
        />
      )}
    </div>
  )
}
