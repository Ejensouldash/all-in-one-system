"use client"

import React, { useState } from "react"
import { X, Plus, Trash2, Save, RotateCcw, Loader2 } from "lucide-react"
import {
  DEFAULT_DESTINATION,
  STF_SKU_ROWS,
  formatIsoToDisplayDate,
  type FinishedGoodsSkuKey,
  type ResolvedStfRecord,
  type StfBatchLine,
} from "@/lib/gmp/finishedGoodsDistributionTypes"
import {
  saveStfOverride,
  resetStfOverride,
  resetStfDayOverride,
} from "@/app/forms/maintenance/stf/actions"

interface StfEditModalProps {
  record: ResolvedStfRecord | null // null = create manual STF
  onClose: () => void
  onSaved: () => void
}

export function StfEditModal({ record, onClose, onSaved }: StfEditModalProps) {
  const isManualNew = !record
  const [transferDate, setTransferDate] = useState(
    record?.transferDate || new Date().toISOString().slice(0, 10)
  )
  const [transferTo, setTransferTo] = useState(record?.transferTo || DEFAULT_DESTINATION)
  const [transferTime, setTransferTime] = useState(record?.transferTime || "")
  const [transferNo, setTransferNo] = useState(record?.handoverNumber || "")
  const [senderNameOverride, setSenderNameOverride] = useState(record?.senderName || "Ariffin Halim")
  const [recipientNameOverride, setRecipientNameOverride] = useState(record?.recipientName || "")
  const [showSenderStamp, setShowSenderStamp] = useState(record ? record.showSenderStamp : true)
  const [showRecipientStamp, setShowRecipientStamp] = useState<boolean>(
    record ? record.showRecipientStamp : false
  )
  const [remarks, setRemarks] = useState(record?.remarks || "")

  const [skuLines, setSkuLines] = useState<Record<FinishedGoodsSkuKey, StfBatchLine[]>>(() => {
    const init: Record<FinishedGoodsSkuKey, StfBatchLine[]> = {
      p425_24: [],
      p425_6: [],
      p800_12: [],
      p800_20: [],
    }
    if (record) {
      for (const row of record.items) {
        init[row.sku] = row.lines.map((l) => ({ ...l }))
      }
    }
    return init
  })

  // A daily form keeps following its handovers for every field left as it was opened.
  const dayDate = record?.dayDate || null
  const [initial] = useState(() => ({
    transferTo: record?.transferTo || DEFAULT_DESTINATION,
    transferTime: record?.transferTime || "",
    transferNo: record?.handoverNumber || "",
    senderName: record?.senderName || "Ariffin Halim",
    recipientName: record?.recipientName || "",
    showRecipientStamp: record ? record.showRecipientStamp : false,
    remarks: record?.remarks || "",
    items: JSON.stringify(
      STF_SKU_ROWS.map((row) => ({
        sku: row.key,
        lines: record?.items.find((it) => it.sku === row.key)?.lines || [],
      }))
    ),
  }))

  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [error, setError] = useState("")

  const addLine = (sku: FinishedGoodsSkuKey) => {
    setSkuLines((prev) => ({
      ...prev,
      [sku]: [...prev[sku], { batchNumber: "", qty: 0 }],
    }))
  }

  const updateLine = (
    sku: FinishedGoodsSkuKey,
    idx: number,
    field: "batchNumber" | "qty",
    value: string
  ) => {
    setSkuLines((prev) => ({
      ...prev,
      [sku]: prev[sku].map((l, i) =>
        i === idx
          ? {
              ...l,
              [field]: field === "qty" ? Math.max(0, Number(value) || 0) : value,
            }
          : l
      ),
    }))
  }

  const removeLine = (sku: FinishedGoodsSkuKey, idx: number) => {
    setSkuLines((prev) => ({
      ...prev,
      [sku]: prev[sku].filter((_, i) => i !== idx),
    }))
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError("")

    const items = STF_SKU_ROWS.map((row) => ({
      sku: row.key,
      lines: skuLines[row.key] || [],
    }))

    // Daily form: a field left as opened keeps what the saved override had (empty = follow handovers).
    const saved = record?.dayOverride || null
    const res = dayDate
      ? await saveStfOverride({
          dayDate,
          transferDate: dayDate,
          transferNo:
            transferNo.trim() === initial.transferNo ? saved?.transferNo || undefined : transferNo.trim(),
          transferTo: transferTo.trim() === initial.transferTo ? saved?.transferTo || "" : transferTo,
          transferTime:
            transferTime.trim() === initial.transferTime ? saved?.transferTime || "" : transferTime,
          items: JSON.stringify(items) === initial.items && !saved?.hasItems ? undefined : items,
          senderNameOverride:
            senderNameOverride === initial.senderName ? saved?.senderName || "" : senderNameOverride,
          recipientNameOverride:
            recipientNameOverride === initial.recipientName
              ? saved?.recipientName || ""
              : recipientNameOverride,
          showSenderStamp,
          showRecipientStamp:
            showRecipientStamp === initial.showRecipientStamp
              ? saved?.showRecipientStamp ?? null
              : showRecipientStamp,
          remarks: remarks === initial.remarks ? saved?.remarks || "" : remarks,
        })
      : await saveStfOverride({
          handoverId: record?.handoverId || null,
          overrideId: record?.overrideId || null,
          isManual: isManualNew || record?.isManual,
          transferNo: transferNo.trim() || undefined,
          transferDate,
          transferTo,
          transferTime,
          items,
          senderNameOverride,
          recipientNameOverride,
          showSenderStamp,
          showRecipientStamp,
          remarks,
        })

    setSaving(false)
    if (res.success) {
      onSaved()
    } else {
      setError(res.error || "Gagal menyimpan perubahan.")
    }
  }

  const handleReset = async () => {
    if (!dayDate && !record?.handoverId) return
    if (!confirm("Reset semua suntingan STF ini kepada data asal Handover Form?")) return
    setResetting(true)
    const res = dayDate
      ? await resetStfDayOverride(dayDate)
      : await resetStfOverride(record?.handoverId as string)
    setResetting(false)
    if (res.success) {
      onSaved()
    } else {
      setError(res.error || "Gagal reset rekod.")
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 print:hidden">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden border border-gray-200">
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div>
            <h2 className="text-lg font-black uppercase tracking-wide">
              {isManualNew
                ? "Tambah Manual STF (SGMP/22/STF)"
                : dayDate
                ? `Edit Stock Transfer Form — ${formatIsoToDisplayDate(dayDate)}`
                : `Edit Stock Transfer Form — ${record.handoverNumber}`}
            </h2>
            <p className="text-xs text-slate-300 mt-0.5">
              Suntingan disimpan pada lapisan laporan GMP sahaja — data asal Handover &amp; Inventori tidak berubah.
            </p>
            {dayDate && record && record.handoverNumbers.length > 0 && (
              <p className="text-[11px] text-slate-400 mt-1">
                {record.handoverNumbers.length} handover: {record.handoverNumbers.join(", ")}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 overflow-y-auto p-6 space-y-6">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-sm rounded-xl font-medium">
              {error}
            </div>
          )}

          {/* Header fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                Transfer Date *
              </label>
              <input
                type="date"
                required
                value={transferDate}
                onChange={(e) => setTransferDate(e.target.value)}
                disabled={Boolean(dayDate)}
                title={dayDate ? "STF harian ikut tarikh handover" : undefined}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium disabled:bg-gray-100 disabled:text-gray-500"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                Transfer To *
              </label>
              <input
                type="text"
                required
                value={transferTo}
                onChange={(e) => setTransferTo(e.target.value)}
                placeholder="BOMSB"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium uppercase"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                Time
              </label>
              <input
                type="text"
                value={transferTime}
                onChange={(e) => setTransferTime(e.target.value)}
                placeholder="09:30 AM"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium"
              />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
                Ref / Transfer No
              </label>
              <input
                type="text"
                value={transferNo}
                onChange={(e) => setTransferNo(e.target.value)}
                placeholder="HO-..."
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium"
              />
            </div>
          </div>

          {/* 4 SKU Sections */}
          <div className="space-y-3">
            <h3 className="text-xs font-black uppercase tracking-wider text-gray-700">
              Senarai Produk &amp; Batch (4 SKU Rasmi)
            </h3>
            {STF_SKU_ROWS.map((row) => {
              const lines = skuLines[row.key] || []
              return (
                <div
                  key={row.key}
                  className="border border-gray-200 rounded-xl p-4 bg-gray-50/70 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <div className="font-bold text-sm text-gray-900">
                      {row.itemNo}. {row.description}
                    </div>
                    <button
                      type="button"
                      onClick={() => addLine(row.key)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded-lg border border-indigo-200"
                    >
                      <Plus className="w-3.5 h-3.5" /> Tambah Batch
                    </button>
                  </div>

                  {lines.length === 0 ? (
                    <p className="text-xs text-gray-400 italic">Tiada batch untuk SKU ini.</p>
                  ) : (
                    <div className="space-y-2">
                      {lines.map((line, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-2 items-center">
                          <div className="col-span-7">
                            <input
                              type="text"
                              value={line.batchNumber}
                              onChange={(e) =>
                                updateLine(row.key, idx, "batchNumber", e.target.value)
                              }
                              placeholder="Batch Number (cth: 052626-01)"
                              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white"
                            />
                          </div>
                          <div className="col-span-4">
                            <input
                              type="number"
                              min={0}
                              value={line.qty}
                              onChange={(e) => updateLine(row.key, idx, "qty", e.target.value)}
                              placeholder="Qty (BOX)"
                              className="w-full px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white font-semibold"
                            />
                          </div>
                          <div className="col-span-1 flex justify-end">
                            <button
                              type="button"
                              onClick={() => removeLine(row.key, idx)}
                              className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg"
                              title="Padam baris"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          {/* Sender / Recipient & Stamps */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-gray-200">
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase text-gray-600">
                Sender Name (Bubbles O2 Sdn Bhd)
              </label>
              <input
                type="text"
                value={senderNameOverride}
                onChange={(e) => setSenderNameOverride(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showSenderStamp}
                  onChange={(e) => setShowSenderStamp(e.target.checked)}
                  className="rounded border-gray-300"
                />
                Papar Cop Digital BUBBLES O2 SDN. BHD.
              </label>
            </div>
            <div className="space-y-2">
              <label className="block text-xs font-bold uppercase text-gray-600">
                Recipient Name (Bubbles O2 Marketing Sdn Bhd)
              </label>
              <input
                type="text"
                value={recipientNameOverride}
                onChange={(e) => setRecipientNameOverride(e.target.value)}
                placeholder="Nama penerima warehouse"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showRecipientStamp}
                  onChange={(e) => setShowRecipientStamp(e.target.checked)}
                  className="rounded border-gray-300"
                />
                Papar Cop Digital BUBBLES O2 MARKETING SDN. BHD.
              </label>
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase text-gray-600 mb-1">
              Remarks (Pilihan)
            </label>
            <input
              type="text"
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              placeholder="Catatan tambahan..."
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-gray-200">
            <div>
              {(record?.handoverId || dayDate) && record?.hasOverride && (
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
                Simpan Perubahan
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
