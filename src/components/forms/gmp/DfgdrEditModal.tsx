"use client"

import React, { useState } from "react"
import { X, Plus, Trash2, Eye, EyeOff, Save, RotateCcw, Loader2, PenTool } from "lucide-react"
import {
  DEFAULT_DESTINATION,
  DEFAULT_DFGDR_PREPARED_BY,
  DFGDR_SKU_COLUMNS,
  formatIsoToDisplayDate,
  type FinishedGoodsSkuKey,
  type ResolvedDfgdrDay,
  type ResolvedDfgdrRow,
} from "@/lib/gmp/finishedGoodsDistributionTypes"
import {
  saveDfgdrDayEdits,
  resetDfgdrDayOverrides,
} from "@/app/forms/maintenance/dfgdr/actions"
import { SignaturePadClient } from "@/components/ui/SignaturePadClient"

interface DfgdrEditModalProps {
  day: ResolvedDfgdrDay
  currentUserName: string
  onClose: () => void
  onSaved: () => void
}

interface EditableRow {
  rowKey: string
  overrideId: string | null
  sourceKey: string | null
  isManual: boolean
  isHidden: boolean
  sku: FinishedGoodsSkuKey
  qtyBox: number
  remarks: string
  batchNumber: string
  destination: string
  internalVehicleNo: string
  externalVehicleNo: string
}

export function DfgdrEditModal({
  day,
  currentUserName,
  onClose,
  onSaved,
}: DfgdrEditModalProps) {
  const [preparedBy, setPreparedBy] = useState(day.preparedBy || DEFAULT_DFGDR_PREPARED_BY)
  const [preparedSignature, setPreparedSignature] = useState<string | null>(day.preparedSignature)
  const [showSignPad, setShowSignPad] = useState(false)
  const [remarks, setRemarks] = useState(day.remarks || "")
  const [rows, setRows] = useState<EditableRow[]>(() =>
    day.allRows.map((r: ResolvedDfgdrRow) => ({
      rowKey: r.rowKey,
      overrideId: r.overrideId,
      sourceKey: r.sourceKey,
      isManual: r.isManual,
      isHidden: r.isHidden,
      sku: r.sku,
      qtyBox: r.qtyBox,
      remarks: r.remarks,
      batchNumber: r.batchNumber,
      destination: r.destination || DEFAULT_DESTINATION,
      internalVehicleNo: r.internalVehicleNo,
      externalVehicleNo: r.externalVehicleNo,
    }))
  )

  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState("")

  const addManualRow = () => {
    setRows((prev) => [
      ...prev,
      {
        rowKey: `manual-new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        overrideId: null,
        sourceKey: null,
        isManual: true,
        isHidden: false,
        sku: "p425_24",
        qtyBox: 0,
        remarks: "",
        batchNumber: "",
        destination: DEFAULT_DESTINATION,
        internalVehicleNo: "",
        externalVehicleNo: "",
      },
    ])
  }

  const updateRow = <K extends keyof EditableRow>(idx: number, field: K, value: EditableRow[K]) => {
    setRows((prev) => prev.map((r, i) => (i === idx ? { ...r, [field]: value } : r)))
  }

  const removeOrToggleRow = (idx: number) => {
    setRows((prev) => {
      const target = prev[idx]
      if (!target) return prev
      if (target.isManual) {
        return prev.filter((_, i) => i !== idx)
      }
      return prev.map((r, i) => (i === idx ? { ...r, isHidden: !r.isHidden } : r))
    })
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError("")

    const res = await saveDfgdrDayEdits({
      distributionDate: day.distributionDate,
      preparedBy,
      preparedSignature,
      remarks,
      rows: rows.map((r, idx) => ({
        overrideId: r.overrideId,
        sourceKey: r.sourceKey,
        isManual: r.isManual,
        isHidden: r.isHidden,
        sortOrder: idx,
        sku: r.sku,
        qtyBox: Math.max(0, Number(r.qtyBox) || 0),
        remarks: r.remarks,
        batchNumber: r.batchNumber,
        destination: r.destination || DEFAULT_DESTINATION,
        internalVehicleNo: r.internalVehicleNo,
        externalVehicleNo: r.externalVehicleNo,
      })),
    })

    setSaving(false)
    if (res.success) {
      onSaved()
    } else {
      setError(res.error || "Gagal menyimpan perubahan DFGDR.")
    }
  }

  const handleReset = async () => {
    if (
      !confirm(
        "Reset semua suntingan baris untuk tarikh ini kembali kepada data asal Handover Form? (Status pengesahan Firdaus dikekalkan.)"
      )
    ) {
      return
    }
    setResetting(true)
    const res = await resetDfgdrDayOverrides(day.distributionDate)
    setResetting(false)
    if (res.success) {
      onSaved()
    } else {
      setError(res.error || "Gagal reset rekod.")
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4 print:hidden">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-6xl max-h-[92vh] flex flex-col overflow-hidden border border-gray-200">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h2 className="text-lg font-black uppercase tracking-wide">
              Edit Report — SGMP/22/DFGDR ({formatIsoToDisplayDate(day.distributionDate)})
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Semua perubahan disimpan pada jadual override GMP sahaja (tidak menjejaskan Handover, Inventori, atau Daily Production Report).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl font-medium">
              {error}
            </div>
          )}

          {/* Header metadata */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-slate-50 p-4 rounded-xl border border-slate-200">
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                Prepared By
              </label>
              <input
                type="text"
                value={preparedBy}
                onChange={(e) => setPreparedBy(e.target.value)}
                placeholder="Ariffin Halim"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-semibold bg-white"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                Catatan Hari (Pilihan)
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Catatan tambahan laporan..."
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
              />
            </div>
            <div className="flex flex-col justify-between">
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                Tandatangan Prepared By
              </label>
              <div className="flex items-center gap-3">
                {preparedSignature ? (
                  <img
                    src={preparedSignature}
                    alt="Prepared signature"
                    className="h-10 max-w-[110px] object-contain border border-gray-200 rounded bg-white px-2"
                  />
                ) : (
                  <span className="text-xs text-gray-400 italic">Tiada tandatangan</span>
                )}
                <button
                  type="button"
                  onClick={() => setShowSignPad((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg border border-indigo-200"
                >
                  <PenTool className="w-3.5 h-3.5" />
                  {showSignPad ? "Tutup Pad" : "Tukar / Sign"}
                </button>
              </div>
            </div>
          </div>

          {showSignPad && (
            <div className="border border-indigo-200 bg-indigo-50/40 rounded-xl p-4">
              <SignaturePadClient
                onSave={(sig) => {
                  setPreparedSignature(sig)
                  if (sig) setShowSignPad(false)
                }}
                label={`Tandatangan Prepared By (${preparedBy})`}
                currentUserName={currentUserName}
              />
            </div>
          )}

          {/* Rows Editor */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-wider text-gray-700">
                Baris Pengedaran ({rows.filter((r) => !r.isHidden).length} aktif / {rows.length} jumlah)
              </h3>
              <button
                type="button"
                onClick={addManualRow}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-black uppercase bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg shadow-sm"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Baris Manual
              </button>
            </div>

            <div className="overflow-x-auto border border-gray-200 rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-gray-100 text-gray-700 uppercase">
                  <tr>
                    <th className="p-2 text-left">Jenis Produk (SKU)</th>
                    <th className="p-2 text-center w-20">Box</th>
                    <th className="p-2 text-left">Remarks</th>
                    <th className="p-2 text-left">Batch Number</th>
                    <th className="p-2 text-left w-28">Destination</th>
                    <th className="p-2 text-left w-28">Internal Veh.</th>
                    <th className="p-2 text-left w-28">External Veh.</th>
                    <th className="p-2 text-center w-20">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {rows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="p-6 text-center text-gray-400 italic">
                        Tiada baris lagi. Klik &ldquo;Tambah Baris Manual&rdquo; untuk menambah rekod.
                      </td>
                    </tr>
                  ) : (
                    rows.map((row, idx) => (
                      <tr
                        key={row.rowKey}
                        className={row.isHidden ? "bg-gray-100/80 opacity-55" : "bg-white"}
                      >
                        <td className="p-1.5">
                          <select
                            value={row.sku}
                            disabled={row.isHidden}
                            onChange={(e) =>
                              updateRow(idx, "sku", e.target.value as FinishedGoodsSkuKey)
                            }
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs font-semibold bg-white"
                          >
                            {DFGDR_SKU_COLUMNS.map((c) => (
                              <option key={c.key} value={c.key}>
                                {c.label}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="p-1.5">
                          <input
                            type="number"
                            min={0}
                            disabled={row.isHidden}
                            value={row.qtyBox}
                            onChange={(e) => updateRow(idx, "qtyBox", Number(e.target.value) || 0)}
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs font-bold text-center"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            disabled={row.isHidden}
                            value={row.remarks}
                            onChange={(e) => updateRow(idx, "remarks", e.target.value)}
                            placeholder="TAHFIZ / STAFF / SAMPLE"
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs uppercase"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            disabled={row.isHidden}
                            value={row.batchNumber}
                            onChange={(e) => updateRow(idx, "batchNumber", e.target.value)}
                            placeholder="052626-01"
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs font-semibold"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            disabled={row.isHidden}
                            value={row.destination}
                            onChange={(e) => updateRow(idx, "destination", e.target.value)}
                            placeholder="BOMSB"
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs font-bold uppercase"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            disabled={row.isHidden}
                            value={row.internalVehicleNo}
                            onChange={(e) => updateRow(idx, "internalVehicleNo", e.target.value)}
                            placeholder="No. Lori"
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs uppercase"
                          />
                        </td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            disabled={row.isHidden}
                            value={row.externalVehicleNo}
                            onChange={(e) => updateRow(idx, "externalVehicleNo", e.target.value)}
                            placeholder="No. Lori"
                            className="w-full px-2 py-1.5 border border-gray-300 rounded text-xs uppercase"
                          />
                        </td>
                        <td className="p-1.5 text-center">
                          <button
                            type="button"
                            onClick={() => removeOrToggleRow(idx)}
                            title={
                              row.isManual
                                ? "Padam baris manual"
                                : row.isHidden
                                  ? "Papar semula baris Handover"
                                  : "Sembunyi baris Handover daripada report"
                            }
                            className={`p-1.5 rounded-lg ${
                              row.isManual
                                ? "text-red-600 hover:bg-red-50"
                                : row.isHidden
                                  ? "text-emerald-700 hover:bg-emerald-50"
                                  : "text-amber-700 hover:bg-amber-50"
                            }`}
                          >
                            {row.isManual ? (
                              <Trash2 className="w-4 h-4" />
                            ) : row.isHidden ? (
                              <Eye className="w-4 h-4" />
                            ) : (
                              <EyeOff className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-gray-200">
            <div>
              {day.hasOverrides && (
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={resetting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl"
                >
                  {resetting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <RotateCcw className="w-4 h-4" />
                  )}
                  Reset ke Data Handover
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 rounded-xl"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-6 py-2 text-sm font-black uppercase bg-slate-900 hover:bg-slate-800 text-white rounded-xl shadow disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                Simpan Report
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
