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
} from "lucide-react"
import { SignaturePadClient } from "@/components/ui/SignaturePadClient"
import { GmpStaffSelect } from "@/components/ui/GmpStaffSelect"
import { isSelectedStaffCurrentUser } from "@/lib/gmpStaff"
import { useMaintenanceDraft } from "../_components/useMaintenanceDraft"
import { DraftBanner, SaveDraftButton } from "../_components/DraftControls"
import { createRMIRW } from "./actions"
import {
  PACKAGING_INTEGRITY_OPTIONS,
  type LabelsStatus,
  type PackagingCleanliness,
  type PackagingIntegrityOption,
} from "./types"

function getTodayMytString(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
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
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Batch No. <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={batchNo}
                  onChange={(e) => setBatchNo(e.target.value.toUpperCase())}
                  placeholder="e.g. B261216-01"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold uppercase focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm"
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
                  Invoice No.
                </label>
                <input
                  type="text"
                  value={invoiceNo}
                  onChange={(e) => setInvoiceNo(e.target.value.toUpperCase())}
                  placeholder="e.g. INV-2026-0456"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold uppercase focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-black uppercase tracking-wider text-slate-700">
                  Quantity Received <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={quantityReceived}
                  onChange={(e) => setQuantityReceived(e.target.value)}
                  placeholder="e.g. 500 Bags / 10 Pallets"
                  className="w-full px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-semibold focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none text-sm"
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
