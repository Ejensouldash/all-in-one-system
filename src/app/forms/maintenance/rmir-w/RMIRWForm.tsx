"use client"

import { useState } from "react"
import Link from "next/link"
import {
  ShieldCheck,
  CheckCircle2,
  ChevronLeft,
  AlertCircle,
  PackageCheck,
  Truck,
  ClipboardCheck,
  Plus,
  Trash2,
  RotateCcw,
  Boxes,
} from "lucide-react"
import { SignaturePadClient } from "@/components/ui/SignaturePadClient"
import { GmpStaffSelect } from "@/components/ui/GmpStaffSelect"
import { isSelectedStaffCurrentUser } from "@/lib/gmpStaff"
import { useMaintenanceDraft } from "../_components/useMaintenanceDraft"
import { DraftBanner, SaveDraftButton } from "../_components/DraftControls"
import { createRMIRW } from "./actions"
import {
  PACKAGING_INTEGRITY_OPTIONS,
  RMIRW_LINE_ITEMS,
  buildRmirwSummary,
  getRmirwLineItem,
  getRmirwTotals,
  groupRmirwLines,
  sanitizeRmirwLines,
  type LabelsStatus,
  type PackagingCleanliness,
  type PackagingIntegrityOption,
  type RmirwLineItem,
} from "./types"

function getTodayMytString(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
}

/** A breakdown row as typed (qty kept as text so the field can be empty). */
type LineDraft = { item: RmirwLineItem; pcsPerUnit: number; batchNo: string; qty: string }

function newLine(item: RmirwLineItem): LineDraft {
  const meta = getRmirwLineItem(item)
  // 425 ML comes in two bag sizes, so it has to be picked; the others have one.
  const pcsPerUnit = meta && meta.pcsOptions.length === 1 ? meta.pcsOptions[0] : 0
  return { item, pcsPerUnit, batchNo: "", qty: "" }
}

function toLines(drafts: LineDraft[]) {
  return sanitizeRmirwLines(drafts.map((d) => ({ ...d, qty: Number(d.qty) || 0 })))
}

export function RMIRWForm({ userName }: { userName: string }) {
  const today = getTodayMytString()

  // Core Inspection Details
  const [date, setDate] = useState(today)
  const [itemName, setItemName] = useState("")
  const [batchNo, setBatchNo] = useState("")
  const [purchaseOrderNo, setPurchaseOrderNo] = useState("")
  const [invoiceNo, setInvoiceNo] = useState("")
  const [dateReceived, setDateReceived] = useState(today)
  const [quantityReceived, setQuantityReceived] = useState("")
  const [quantityBalance, setQuantityBalance] = useState("")

  // Quantity breakdown (bottle / cap). Batch No. and Quantity Received follow it until typed over.
  const [lineDrafts, setLineDrafts] = useState<LineDraft[]>([])
  const [batchEdited, setBatchEdited] = useState(false)
  const [qtyEdited, setQtyEdited] = useState(false)
  const breakdownLines = toLines(lineDrafts)
  const breakdownGroups = groupRmirwLines(breakdownLines)
  const breakdownSummary = buildRmirwSummary(breakdownLines)
  const breakdownTotals = getRmirwTotals(breakdownGroups)

  function applyLineDrafts(next: LineDraft[]) {
    setLineDrafts(next)
    const summary = buildRmirwSummary(toLines(next))
    if (!batchEdited) setBatchNo(summary.batchNo)
    if (!qtyEdited) setQuantityReceived(summary.quantityReceived)
  }

  function updateLineDraft(index: number, patch: Partial<LineDraft>) {
    applyLineDrafts(
      lineDrafts.map((d, i) => {
        if (i !== index) return d
        const merged = { ...d, ...patch }
        // Switching item resets the bag size to that item's default.
        return patch.item && patch.item !== d.item
          ? { ...newLine(patch.item), batchNo: merged.batchNo, qty: merged.qty }
          : merged
      })
    )
  }

  // Packaging & Labels
  const [labelsOnPackaging, setLabelsOnPackaging] = useState<LabelsStatus>("PRESENT")
  const [packagingCleanliness, setPackagingCleanliness] = useState<PackagingCleanliness>("CLEAN")
  const [packagingIntegrity, setPackagingIntegrity] = useState<PackagingIntegrityOption[]>(["PROPERLY_SEALED"])
  const [hasOthers, setHasOthers] = useState(false)
  const [packagingOthers, setPackagingOthers] = useState("")

  // Logistics, Documentation & Storage
  const [transporterName, setTransporterName] = useState("")
  const [coaReceived, setCoaReceived] = useState<boolean>(true)
  const [msdsReceived, setMsdsReceived] = useState<boolean>(true)
  const [supplierName, setSupplierName] = useState("")
  const [supplierAddress, setSupplierAddress] = useState("")
  const [toBeStoredAt, setToBeStoredAt] = useState("")
  const [typeOfPacking, setTypeOfPacking] = useState("")

  // Sign-off
  const [preparedBy, setPreparedBy] = useState("")
  const [signature, setSignature] = useState<string | null>(null)

  // Form states
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState("")

  // Draft integration
  const draft = useMaintenanceDraft("rmir-w", {
    values: () => ({
      date,
      itemName,
      batchNo,
      purchaseOrderNo,
      invoiceNo,
      dateReceived,
      quantityReceived,
      quantityBalance,
      lineDrafts,
      batchEdited,
      qtyEdited,
      labelsOnPackaging,
      packagingCleanliness,
      packagingIntegrity,
      hasOthers,
      packagingOthers,
      transporterName,
      coaReceived,
      msdsReceived,
      supplierName,
      supplierAddress,
      toBeStoredAt,
      typeOfPacking,
      preparedBy,
    }),
    apply: (v) => {
      if (v.date) setDate(v.date)
      if (v.itemName !== undefined) setItemName(v.itemName || "")
      if (v.batchNo !== undefined) setBatchNo(v.batchNo || "")
      if (v.purchaseOrderNo !== undefined) setPurchaseOrderNo(v.purchaseOrderNo || "")
      if (v.invoiceNo !== undefined) setInvoiceNo(v.invoiceNo || "")
      if (v.dateReceived) setDateReceived(v.dateReceived)
      if (v.quantityReceived !== undefined) setQuantityReceived(v.quantityReceived || "")
      if (v.quantityBalance !== undefined) setQuantityBalance(v.quantityBalance || "")
      if (Array.isArray(v.lineDrafts)) setLineDrafts(v.lineDrafts)
      if (typeof v.batchEdited === "boolean") setBatchEdited(v.batchEdited)
      if (typeof v.qtyEdited === "boolean") setQtyEdited(v.qtyEdited)
      if (v.labelsOnPackaging) setLabelsOnPackaging(v.labelsOnPackaging)
      if (v.packagingCleanliness) setPackagingCleanliness(v.packagingCleanliness)
      if (Array.isArray(v.packagingIntegrity)) setPackagingIntegrity(v.packagingIntegrity)
      if (typeof v.hasOthers === "boolean") setHasOthers(v.hasOthers)
      if (v.packagingOthers !== undefined) setPackagingOthers(v.packagingOthers || "")
      if (v.transporterName !== undefined) setTransporterName(v.transporterName || "")
      if (typeof v.coaReceived === "boolean") setCoaReceived(v.coaReceived)
      if (typeof v.msdsReceived === "boolean") setMsdsReceived(v.msdsReceived)
      if (v.supplierName !== undefined) setSupplierName(v.supplierName || "")
      if (v.supplierAddress !== undefined) setSupplierAddress(v.supplierAddress || "")
      if (v.toBeStoredAt !== undefined) setToBeStoredAt(v.toBeStoredAt || "")
      if (v.typeOfPacking !== undefined) setTypeOfPacking(v.typeOfPacking || "")
      if (v.preparedBy !== undefined) setPreparedBy(v.preparedBy || "")
    },
  })

  function toggleIntegrityOption(option: PackagingIntegrityOption) {
    setPackagingIntegrity((prev) => {
      if (option === "PROPERLY_SEALED") {
        return prev.includes("PROPERLY_SEALED") ? [] : ["PROPERLY_SEALED"]
      }
      const withoutGood = prev.filter((item) => item !== "PROPERLY_SEALED")
      if (withoutGood.includes(option)) {
        return withoutGood.filter((item) => item !== option)
      }
      return [...withoutGood, option]
    })
  }

  async function handleSubmit() {
    if (!date) {
      setError("Please select the inspection date.")
      return
    }
    if (!itemName.trim()) {
      setError("Please enter Name of Item.")
      return
    }
    if (!batchNo.trim()) {
      setError("Please enter Batch No.")
      return
    }
    if (!dateReceived) {
      setError("Please select Date of Received.")
      return
    }
    if (!quantityReceived.trim()) {
      setError("Please enter Quantity Received.")
      return
    }
    if (breakdownLines.some((l) => l.pcsPerUnit === 0)) {
      setError("Please choose the bag size (162 or 181 pcs) for every Bottle 425 ML row in the breakdown.")
      return
    }
    if (breakdownLines.some((l) => !l.batchNo || l.qty <= 0)) {
      setError("Every breakdown row needs a Batch No. and a quantity.")
      return
    }
    if (packagingIntegrity.length === 0 && (!hasOthers || !packagingOthers.trim())) {
      setError("Please select at least one Condition of Packaging seal/integrity status or specify Others.")
      return
    }
    if (hasOthers && !packagingOthers.trim()) {
      setError("Please specify details for Others under Condition of Packaging.")
      return
    }
    if (!supplierName.trim()) {
      setError("Please enter Supplier's Name.")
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
    setError("")

    const res = await createRMIRW({
      date,
      itemName: itemName.trim(),
      batchNo: batchNo.trim(),
      purchaseOrderNo: purchaseOrderNo.trim() || undefined,
      invoiceNo: invoiceNo.trim() || undefined,
      dateReceived,
      quantityReceived: quantityReceived.trim(),
      receivedLines: breakdownLines,
      labelsOnPackaging,
      quantityBalance: quantityBalance.trim() || undefined,
      packagingCleanliness,
      packagingIntegrity,
      packagingOthers: hasOthers ? packagingOthers.trim() : undefined,
      transporterName: transporterName.trim() || undefined,
      coaReceived,
      msdsReceived,
      supplierName: supplierName.trim(),
      supplierAddress: supplierAddress.trim() || undefined,
      toBeStoredAt: toBeStoredAt.trim() || undefined,
      typeOfPacking: typeOfPacking.trim() || undefined,
      preparedBy,
      preparedSignature: signature,
    })

    if (res.success) {
      await draft.clearDraft()
      setSuccess(true)
    } else {
      setError(res.error || "Failed to submit Raw Material Inspection Report (Warehouse).")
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
          The Raw Material Inspection Report (Warehouse) (SGMP/15/RMIR(W)) has been recorded and queued for Supervisor verification.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            href="/forms/maintenance"
            className="inline-flex items-center justify-center bg-gray-900 text-white px-8 py-3.5 rounded-xl font-bold uppercase tracking-wider hover:bg-gray-800 transition-colors shadow-md w-full sm:w-auto"
          >
            <ChevronLeft className="w-5 h-5 mr-2" /> Return to Dashboard
          </Link>
          <Link
            href="/forms/maintenance/reports/rmir-w"
            className="inline-flex items-center justify-center bg-amber-50 text-amber-800 hover:bg-amber-100 px-8 py-3.5 rounded-xl font-bold uppercase tracking-wider transition-colors w-full sm:w-auto"
          >
            View Official Report
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto pb-12">
      <div className="bg-white rounded-3xl shadow-sm border border-gray-100 overflow-hidden">
        {/* Banner Header */}
        <div className="bg-gradient-to-r from-slate-900 via-amber-950 to-slate-900 p-6 sm:p-10 text-white relative overflow-hidden">
          <div className="absolute top-0 right-0 w-80 h-80 bg-amber-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div>
              <div className="flex flex-wrap items-center gap-3 mb-4">
                <Link
                  href="/forms/maintenance"
                  className="p-1.5 bg-white/10 hover:bg-white/20 rounded-lg backdrop-blur-sm border border-white/10 transition-colors"
                >
                  <ChevronLeft className="w-4 h-4 text-white" />
                </Link>
                <div className="inline-flex items-center px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-bold uppercase tracking-widest backdrop-blur-sm border border-amber-400/20">
                  <ShieldCheck className="w-3.5 h-3.5 mr-2" /> SGMP/15/RMIR(W)
                </div>
                <span className="text-xs text-amber-200/80 font-medium">
                  Issue No: 1/10/2022 • Rev No: 2 • Effective Date: 1/12/2026
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-2 uppercase">
                Raw Material Inspection Report (Warehouse)
              </h1>
              <p className="text-slate-300 text-sm max-w-2xl font-medium">
                Incoming raw material receipt, packaging condition check, COA &amp; MSDS verification, supplier details, and storage assignment.
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 sm:p-10 space-y-10">
          <DraftBanner draft={draft} />

          {error && (
            <div className="bg-red-50 text-red-800 p-4 rounded-xl border border-red-200 font-bold text-sm flex items-start gap-3">
              <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
              <div>{error}</div>
            </div>
          )}

          {/* Section 1: Material & Receipt Details */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b-2 border-slate-100">
              <ClipboardCheck className="w-5 h-5 text-amber-600" />
              <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                1. Material &amp; Receipt Details
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 p-5 bg-slate-50 rounded-2xl border border-slate-200/70">
              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Date of Received <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={dateReceived}
                  onChange={(e) => setDateReceived(e.target.value)}
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Name of Item <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g. Bottle 800ml PET / Cap 1881"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                    Batch No. <span className="text-rose-500">*</span>
                  </label>
                  {breakdownLines.length > 0 &&
                    (batchEdited ? (
                      <button
                        type="button"
                        onClick={() => {
                          setBatchEdited(false)
                          setBatchNo(breakdownSummary.batchNo)
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-900"
                      >
                        <RotateCcw className="w-3 h-3" /> Isi semula dari table
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        Auto dari table
                      </span>
                    ))}
                </div>
                <textarea
                  required
                  rows={2}
                  value={batchNo}
                  onChange={(e) => {
                    setBatchNo(e.target.value.toUpperCase())
                    if (breakdownLines.length > 0) setBatchEdited(true)
                  }}
                  placeholder="e.g. B261216-01 (or fill the breakdown table below)"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold uppercase focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm resize-y"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Purchase Order No.
                </label>
                <input
                  type="text"
                  value={purchaseOrderNo}
                  onChange={(e) => setPurchaseOrderNo(e.target.value.toUpperCase())}
                  placeholder="e.g. PO-2026-0123"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold uppercase focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  DO No.
                </label>
                <input
                  type="text"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value.toUpperCase())}
                  placeholder="e.g. 261586, 261587"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold uppercase focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                    Quantity Received <span className="text-rose-500">*</span>
                  </label>
                  {breakdownLines.length > 0 &&
                    (qtyEdited ? (
                      <button
                        type="button"
                        onClick={() => {
                          setQtyEdited(false)
                          setQuantityReceived(breakdownSummary.quantityReceived)
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-700 hover:text-amber-900"
                      >
                        <RotateCcw className="w-3 h-3" /> Isi semula dari table
                      </button>
                    ) : (
                      <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                        Auto dari table
                      </span>
                    ))}
                </div>
                <textarea
                  required
                  rows={2}
                  value={quantityReceived}
                  onChange={(e) => {
                    setQuantityReceived(e.target.value)
                    if (breakdownLines.length > 0) setQtyEdited(true)
                  }}
                  placeholder="e.g. 500 Bags / 10 Pallets (or fill the breakdown table below)"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm resize-y"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Quantity Balance
                </label>
                <input
                  type="text"
                  value={quantityBalance}
                  onChange={(e) => setQuantityBalance(e.target.value)}
                  placeholder="e.g. 0 / 100 Bags"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm"
                />
              </div>
            </div>

            {/* Quantity breakdown: bottle / cap by batch and bag size */}
            <div className="rounded-2xl border border-slate-200/70 bg-white p-5 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <Boxes className="w-4 h-4 text-amber-600" />
                    <span className="text-xs font-black uppercase tracking-wider text-slate-800">
                      Quantity Breakdown (Bottle / Cap)
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                    425 ML: 1 bag = 162 or 181 pcs &bull; 800 ML: 1 bag = 225 pcs &bull; Cap 1881: 1 box = 4,000 pcs.
                    Batch No. &amp; Quantity Received fill in from this table.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {RMIRW_LINE_ITEMS.map((meta) => (
                    <button
                      key={meta.key}
                      type="button"
                      onClick={() => applyLineDrafts([...lineDrafts, newLine(meta.key)])}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 text-[11px] font-black uppercase hover:bg-amber-100 transition-colors"
                    >
                      <Plus className="w-3.5 h-3.5" /> {meta.label}
                    </button>
                  ))}
                </div>
              </div>

              {lineDrafts.length === 0 ? (
                <p className="text-xs text-slate-400 italic">
                  No rows yet. Add a bottle or cap row, or leave empty for other materials and type Batch No. / Quantity Received above.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead>
                      <tr className="text-[10px] font-black uppercase tracking-wider text-slate-500 border-b border-slate-200">
                        <th className="text-left py-2 pr-2">Item</th>
                        <th className="text-left py-2 px-2">Size (pcs / unit)</th>
                        <th className="text-left py-2 px-2">Batch No.</th>
                        <th className="text-right py-2 px-2">Qty</th>
                        <th className="text-right py-2 px-2">Pieces</th>
                        <th className="w-8" />
                      </tr>
                    </thead>
                    <tbody>
                      {lineDrafts.map((draft, idx) => {
                        const meta = getRmirwLineItem(draft.item)
                        const qty = Number(draft.qty) || 0
                        const pcs = draft.pcsPerUnit > 0 ? qty * draft.pcsPerUnit : 0
                        return (
                          <tr key={idx} className="border-b border-slate-100 last:border-b-0">
                            <td className="py-2 pr-2">
                              <select
                                value={draft.item}
                                onChange={(e) => updateLineDraft(idx, { item: e.target.value as RmirwLineItem })}
                                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-900 outline-none focus:ring-2 focus:ring-amber-500"
                              >
                                {RMIRW_LINE_ITEMS.map((it) => (
                                  <option key={it.key} value={it.key}>
                                    {it.label}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-2 px-2">
                              {meta && meta.pcsOptions.length > 1 ? (
                                <select
                                  value={draft.pcsPerUnit || ""}
                                  onChange={(e) => updateLineDraft(idx, { pcsPerUnit: Number(e.target.value) || 0 })}
                                  className={`w-full px-2.5 py-2 rounded-lg border bg-white text-xs font-bold outline-none focus:ring-2 focus:ring-amber-500 ${
                                    draft.pcsPerUnit ? "border-slate-300 text-slate-900" : "border-rose-300 text-rose-600"
                                  }`}
                                >
                                  <option value="">Pilih saiz bag</option>
                                  {meta.pcsOptions.map((n) => (
                                    <option key={n} value={n}>
                                      1 {meta.unit} = {n} pcs
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="text-xs font-bold text-slate-600">
                                  1 {meta?.unit} = {meta?.pcsOptions[0]?.toLocaleString("en-US")} pcs
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="text"
                                value={draft.batchNo}
                                onChange={(e) => updateLineDraft(idx, { batchNo: e.target.value.toUpperCase() })}
                                placeholder="e.g. 045126-01"
                                className="w-full px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold uppercase text-slate-900 outline-none focus:ring-2 focus:ring-amber-500"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <div className="flex items-center justify-end gap-1.5">
                                <input
                                  type="number"
                                  min={0}
                                  inputMode="numeric"
                                  value={draft.qty}
                                  onChange={(e) => updateLineDraft(idx, { qty: e.target.value })}
                                  placeholder="0"
                                  className="w-20 px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs font-bold text-right text-slate-900 outline-none focus:ring-2 focus:ring-amber-500"
                                />
                                <span className="text-[10px] font-bold uppercase text-slate-500 w-7">{meta?.unit}</span>
                              </div>
                            </td>
                            <td className="py-2 px-2 text-right text-xs font-black tabular-nums text-slate-900">
                              {pcs > 0 ? pcs.toLocaleString("en-US") : "-"}
                            </td>
                            <td className="py-2 pl-1 text-right">
                              <button
                                type="button"
                                onClick={() => applyLineDrafts(lineDrafts.filter((_, i) => i !== idx))}
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50"
                                aria-label="Remove row"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {breakdownGroups.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  {breakdownGroups.map((g) => (
                    <span
                      key={`${g.item}-${g.pcsPerUnit}`}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-700"
                    >
                      {g.label} ({g.pcsPerUnit.toLocaleString("en-US")}/{g.unit.toLowerCase()}):
                      <span className="text-slate-900">
                        {g.totalQty} {g.unit.toLowerCase()} = {g.totalPcs.toLocaleString("en-US")} pcs
                      </span>
                    </span>
                  ))}
                  <span className="ml-auto flex flex-wrap gap-2">
                    {breakdownTotals.bottlePcs > 0 && (
                      <span className="inline-flex items-center rounded-lg bg-amber-100 px-2.5 py-1 text-[11px] font-black uppercase text-amber-900">
                        Total bottle {breakdownTotals.bottlePcs.toLocaleString("en-US")} pcs
                      </span>
                    )}
                    {breakdownTotals.capPcs > 0 && (
                      <span className="inline-flex items-center rounded-lg bg-amber-100 px-2.5 py-1 text-[11px] font-black uppercase text-amber-900">
                        Total cap {breakdownTotals.capPcs.toLocaleString("en-US")} pcs
                      </span>
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Section 2: Packaging & Labels Condition */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b-2 border-slate-100">
              <PackageCheck className="w-5 h-5 text-amber-600" />
              <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                2. Labels &amp; Condition of Packaging
              </h2>
            </div>

            <div className="space-y-5 p-5 bg-slate-50 rounded-2xl border border-slate-200/70">
              {/* Labels on All Packaging */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-slate-800 block">
                    Labels on All Packaging
                  </span>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Confirm whether proper identification labels are present on all received packaging.
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setLabelsOnPackaging("PRESENT")}
                    className={`px-4 py-2 rounded-lg text-xs font-black uppercase transition-all ${
                      labelsOnPackaging === "PRESENT"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Present
                  </button>
                  <button
                    type="button"
                    onClick={() => setLabelsOnPackaging("NOT_PRESENT")}
                    className={`px-4 py-2 rounded-lg text-xs font-black uppercase transition-all ${
                      labelsOnPackaging === "NOT_PRESENT"
                        ? "bg-rose-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Not Present
                  </button>
                </div>
              </div>

              {/* Condition of Packaging - Cleanliness */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-slate-800 block">
                    Condition of Packaging — Cleanliness
                  </span>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Inspect outer packaging surfaces for dust, dirt, or contamination.
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setPackagingCleanliness("CLEAN")}
                    className={`px-4 py-2 rounded-lg text-xs font-black uppercase transition-all ${
                      packagingCleanliness === "CLEAN"
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Clean
                  </button>
                  <button
                    type="button"
                    onClick={() => setPackagingCleanliness("NOT_CLEAN")}
                    className={`px-4 py-2 rounded-lg text-xs font-black uppercase transition-all ${
                      packagingCleanliness === "NOT_CLEAN"
                        ? "bg-rose-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Not Clean
                  </button>
                </div>
              </div>

              {/* Condition of Packaging - Seal & Integrity */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                <div>
                  <span className="text-xs font-black uppercase tracking-wider text-slate-800 block">
                    Condition of Packaging — Seal &amp; Physical Integrity
                  </span>
                  <span className="text-[11px] text-slate-500 font-medium">
                    Select Properly Sealed, or select any defects found (multiple defects allowed).
                  </span>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {PACKAGING_INTEGRITY_OPTIONS.map((opt) => {
                    const active = packagingIntegrity.includes(opt.value)
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleIntegrityOption(opt.value)}
                        className={`px-3 py-2.5 rounded-xl border-2 text-xs font-black uppercase transition-all ${
                          active
                            ? opt.isGood
                              ? "border-emerald-500 bg-emerald-600 text-white shadow-sm"
                              : "border-rose-500 bg-rose-600 text-white shadow-sm"
                            : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300"
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Condition of Packaging - Others */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="text-xs font-black uppercase tracking-wider text-slate-800 block">
                      Condition of Packaging — Others (Please Mention)
                    </span>
                    <span className="text-[11px] text-slate-500 font-medium">
                      Enable if there are any other packaging observations to record.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setHasOthers((prev) => {
                        if (prev) setPackagingOthers("")
                        return !prev
                      })
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-black uppercase border transition-all ${
                      hasOthers
                        ? "bg-amber-600 text-white border-amber-600 shadow-sm"
                        : "bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200"
                    }`}
                  >
                    {hasOthers ? "Others: Selected" : "Add Others"}
                  </button>
                </div>

                {hasOthers && (
                  <input
                    type="text"
                    value={packagingOthers}
                    onChange={(e) => setPackagingOthers(e.target.value)}
                    placeholder="Please mention other packaging condition details..."
                    className="w-full px-4 py-2.5 rounded-xl border border-amber-300 bg-amber-50/30 text-slate-900 font-medium focus:ring-2 focus:ring-amber-500 outline-none text-sm"
                  />
                )}
              </div>
            </div>
          </div>

          {/* Section 3: Transporter, Certificates, Supplier & Storage */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b-2 border-slate-100">
              <Truck className="w-5 h-5 text-amber-600" />
              <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                3. Transporter, Documentation &amp; Supplier Details
              </h2>
            </div>

            <div className="space-y-5 p-5 bg-slate-50 rounded-2xl border border-slate-200/70">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
                <div className="sm:col-span-1 space-y-1.5">
                  <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                    Transporter Name
                  </label>
                  <input
                    type="text"
                    value={transporterName}
                    onChange={(e) => setTransporterName(e.target.value)}
                    placeholder="e.g. Syarikat Logistik Sdn Bhd"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-amber-500 outline-none text-sm"
                  />
                </div>

                <div className="bg-white px-4 py-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                    COA Received
                  </span>
                  <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setCoaReceived(true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase transition-all ${
                        coaReceived ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setCoaReceived(false)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase transition-all ${
                        !coaReceived ? "bg-rose-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      No
                    </button>
                  </div>
                </div>

                <div className="bg-white px-4 py-3 rounded-xl border border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-700">
                    MSDS Received
                  </span>
                  <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setMsdsReceived(true)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase transition-all ${
                        msdsReceived ? "bg-emerald-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      Yes
                    </button>
                    <button
                      type="button"
                      onClick={() => setMsdsReceived(false)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase transition-all ${
                        !msdsReceived ? "bg-rose-600 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      No
                    </button>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Supplier&apos;s Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                  placeholder="Enter supplier company name"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-amber-500 outline-none text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Supplier&apos;s Address
                </label>
                <textarea
                  rows={3}
                  value={supplierAddress}
                  onChange={(e) => setSupplierAddress(e.target.value)}
                  placeholder="Enter full supplier address..."
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-medium focus:ring-2 focus:ring-amber-500 outline-none text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                    To Be Stored At
                  </label>
                  <input
                    type="text"
                    value={toBeStoredAt}
                    onChange={(e) => setToBeStoredAt(e.target.value)}
                    placeholder="e.g. Raw Material Store — Rack A2"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-amber-500 outline-none text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                    Type of Packing
                  </label>
                  <input
                    type="text"
                    value={typeOfPacking}
                    onChange={(e) => setTypeOfPacking(e.target.value)}
                    placeholder="e.g. Carton Box / Plastic Bag / Drum"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-amber-500 outline-none text-sm"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 4: Signatures & Approvals */}
          <div className="p-6 bg-slate-50 rounded-3xl border border-slate-200 space-y-6">
            <h3 className="text-sm font-black uppercase tracking-wider text-slate-900 border-b border-slate-200 pb-2">
              Signatures &amp; Approvals
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
              {/* Prepared By (Warehouse Staff) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-amber-800">
                    Prepared By
                  </span>
                  <span className="text-xs text-slate-500 font-semibold">{date}</span>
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
                      className="w-full px-3 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold focus:ring-2 focus:ring-amber-500 outline-none text-sm"
                    />
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 font-bold mb-1">Digital Signature Pad:</div>
                    <SignaturePadClient
                      onSave={setSignature}
                      autoLoadSaved={isSelectedStaffCurrentUser(preparedBy, userName)}
                    />
                  </div>
                </div>
              </div>

              {/* Checked By (Supervisor — Stage 2) */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Checked By (Supervisor)
                  </span>
                  <span className="text-xs text-slate-400 font-semibold">Stage 2</span>
                </div>
                <div className="bg-slate-100/70 p-6 rounded-2xl border border-dashed border-slate-300 text-center flex flex-col items-center justify-center min-h-[240px]">
                  <ShieldCheck className="w-8 h-8 text-slate-400 mb-2" />
                  <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Supervisor Verification
                  </p>
                  <p className="text-xs text-slate-400 mt-1 max-w-xs">
                    Pending staff submission. The supervisor will verify, sign, and check this report under the GMP Reports or Summary section.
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
                className="px-8 py-3.5 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-black uppercase tracking-wider shadow-md hover:shadow-lg transition-all text-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 w-full sm:w-auto"
              >
                {isSubmitting ? (
                  "Submitting..."
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" /> Submit Inspection Report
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
