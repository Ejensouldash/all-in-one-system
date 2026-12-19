"use client"

import React, { useState } from "react"
import Link from "next/link"
import { Plus, Pencil, Printer, RefreshCw, CheckCircle2, Clock, FileCheck2 } from "lucide-react"
import {
  formatIsoToDisplayDate,
  type ResolvedStfRecord,
} from "@/lib/gmp/finishedGoodsDistributionTypes"
import { getStfRecordsAction } from "./actions"
import { StfDocumentSheet } from "@/components/forms/gmp/StfDocumentSheet"
import { StfEditModal } from "@/components/forms/gmp/StfEditModal"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

interface STFFormClientProps {
  initialRecords: ResolvedStfRecord[]
  initialMonth: number
  initialYear: number
}

export function STFFormClient({
  initialRecords,
  initialMonth,
  initialYear,
}: STFFormClientProps) {
  const [month, setMonth] = useState(initialMonth)
  const [year, setYear] = useState(initialYear)
  const [records, setRecords] = useState<ResolvedStfRecord[]>(initialRecords)
  const [selectedId, setSelectedId] = useState<string>(initialRecords[0]?.id || "")
  const [loading, setLoading] = useState(false)
  const [editingRecord, setEditingRecord] = useState<ResolvedStfRecord | null | undefined>(
    undefined
  )

  const selectedRecord = records.find((r) => r.id === selectedId) || records[0] || null

  const refresh = async (m = month, y = year) => {
    setLoading(true)
    const res = await getStfRecordsAction(m, y)
    if (res.success && res.data) {
      setRecords(res.data)
      if (!res.data.some((r) => r.id === selectedId)) {
        setSelectedId(res.data[0]?.id || "")
      }
    }
    setLoading(false)
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-emerald-950 via-teal-900 to-slate-900 text-white rounded-2xl p-6 sm:p-8 shadow-xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 text-emerald-200 text-xs font-black uppercase tracking-widest mb-3">
              SGMP/22/STF &middot; Auto-Sync dari Production Handover
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              Stock Transfer Form (STF)
            </h1>
            <p className="text-sm text-emerald-100/80 mt-1 max-w-2xl">
              Semua Handover Form pada tarikh yang sama dijana secara automatik sebagai 1 Stock Transfer Form sehari, lengkap dengan cop digital syarikat serta tandatangan Sender &amp; Warehouse Recipient.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingRecord(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-white text-slate-900 font-black text-xs uppercase rounded-xl shadow hover:bg-emerald-50"
            >
              <Plus className="w-4 h-4" /> Tambah Manual STF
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
            Muat Semula ({records.length})
          </button>
        </div>
      </div>

      {/* Main Split View: List of Handovers + Live STF Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-3">
          <h2 className="text-xs font-black uppercase tracking-wider text-slate-600">
            Senarai STF ({MONTHS[month - 1]} {year})
          </h2>

          {records.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 text-center text-sm text-slate-500">
              Tiada rekod Handover / STF bagi bulan ini.
            </div>
          ) : (
            <div className="space-y-2.5 max-h-[760px] overflow-y-auto pr-1">
              {records.map((rec) => {
                const isSelected = selectedRecord?.id === rec.id
                const isReceived = rec.showRecipientStamp
                const title = rec.dayDate
                  ? `STF ${formatIsoToDisplayDate(rec.transferDate)}`
                  : rec.handoverNumber
                const statusLabel =
                  rec.status === "PARTIAL"
                    ? `PARTIAL ${rec.receivedCount}/${rec.handoverIds.length}`
                    : rec.status
                return (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => setSelectedId(rec.id)}
                    className={`w-full text-left p-4 rounded-xl border transition-all ${
                      isSelected
                        ? "bg-slate-900 text-white border-slate-900 shadow-lg"
                        : "bg-white text-slate-900 border-slate-200 hover:border-slate-400"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-black text-sm">{title}</span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                          rec.isManual
                            ? "bg-indigo-100 text-indigo-800"
                            : isReceived
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {isReceived ? (
                          <CheckCircle2 className="w-3 h-3" />
                        ) : (
                          <Clock className="w-3 h-3" />
                        )}
                        {statusLabel}
                      </span>
                    </div>
                    <div
                      className={`mt-1 text-xs font-semibold ${
                        isSelected ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      {rec.dayDate
                        ? `${rec.handoverIds.length} handover`
                        : formatIsoToDisplayDate(rec.transferDate)}{" "}
                      &middot; {rec.transferTime || "-"} &middot; Ke {rec.transferTo}
                    </div>
                    <div
                      className={`mt-2 flex items-center justify-between text-xs ${
                        isSelected ? "text-emerald-300" : "text-slate-700"
                      }`}
                    >
                      <span className="font-bold">{rec.totalBoxes.toLocaleString()} BOX</span>
                      <span className="truncate max-w-[140px]">Sender: {rec.senderName}</span>
                    </div>
                    {rec.hasOverride && (
                      <div className="mt-1.5 inline-block text-[10px] font-bold px-2 py-0.5 rounded bg-amber-400/20 text-amber-500">
                        Report Diedit
                      </div>
                    )}
                  </button>
                )
              })}
            </div>
          )}
        </div>

        {/* Live Official Preview */}
        <div className="lg:col-span-8 space-y-4">
          {selectedRecord ? (
            <>
              <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <FileCheck2 className="w-4 h-4 text-emerald-600" />
                  Pratonton Rasmi —{" "}
                  {selectedRecord.dayDate
                    ? `STF ${formatIsoToDisplayDate(selectedRecord.transferDate)}`
                    : selectedRecord.handoverNumber}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingRecord(selectedRecord)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-black uppercase bg-amber-50 text-amber-900 border border-amber-300 rounded-xl hover:bg-amber-100"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Edit Report
                  </button>
                  <Link
                    href={
                      selectedRecord.handoverIds[0]
                        ? `/forms/maintenance/reports/stf?handoverId=${selectedRecord.handoverIds[0]}`
                        : `/forms/maintenance/reports/stf?month=${month}&year=${year}`
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-black uppercase bg-slate-900 text-white rounded-xl hover:bg-slate-800"
                  >
                    <Printer className="w-3.5 h-3.5" /> Buka &amp; Cetak A4
                  </Link>
                </div>
              </div>

              <div className="overflow-x-auto">
                <StfDocumentSheet record={selectedRecord} compact />
              </div>
            </>
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-slate-400">
              Pilih mana-mana Stock Transfer Form di sebelah kiri untuk pratonton &amp; suntingan.
            </div>
          )}
        </div>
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
