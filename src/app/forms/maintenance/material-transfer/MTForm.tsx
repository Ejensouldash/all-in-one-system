"use client"

import { Fragment, useState } from "react"
import Link from "next/link"
import {
  AlertCircle,
  ArrowRightLeft,
  Box,
  Boxes,
  CheckCircle2,
  ChevronLeft,
  CircleDot,
  ClipboardList,
  Plus,
  RotateCcw,
  ShieldCheck,
  Tag,
  Trash2,
} from "lucide-react"
import { GmpStaffMultiSelect } from "@/components/ui/GmpStaffMultiSelect"
import { useMaintenanceDraft } from "../_components/useMaintenanceDraft"
import { DraftBanner, SaveDraftButton } from "../_components/DraftControls"
import { createMTF } from "./actions"
import {
  BOTTLE_BAG_OPTIONS,
  BOTTLE_SIZES,
  CAP_TYPES,
  CARTON_BOX_SIZES,
  LABEL_SIZES,
  getBottleEntryPcsPerBag,
  parseNonNegativeNumber,
  type BottleBatchEntry,
  type BottleSectionData,
  type BottleSize,
  type CapRowData,
  type CapType,
  type CartonBoxRowData,
  type CartonBoxSize,
  type LabelRowData,
  type LabelSize,
  type StandardLabelOption,
} from "./types"

function getTodayMytDateString(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
}

function getNowMytDateTimeLocalString(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date())

  const lookup = Object.fromEntries(parts.map((p) => [p.type, p.value]))
  const hour = lookup.hour === "24" ? "00" : lookup.hour
  return `${lookup.year}-${lookup.month}-${lookup.day}T${hour}:${lookup.minute}`
}

/** New batch row: a size with one bag option gets it set, 425 ML must be picked. */
function newBottleEntry(size: BottleSize): BottleBatchEntry {
  const options = BOTTLE_BAG_OPTIONS[size]
  return options.length === 1
    ? { batchNumber: "", quantityBag: "", pcsPerBag: options[0] }
    : { batchNumber: "", quantityBag: "" }
}

function createInitialBottleEntries(): Record<BottleSize, BottleBatchEntry[]> {
  return {
    "425 ML": [newBottleEntry("425 ML")],
    "800 ML": [newBottleEntry("800 ML")],
  }
}

/** Draft rows saved before bag sizes existed: keep only a valid per-row size. */
function restoreBottleEntries(size: BottleSize, raw: unknown): BottleBatchEntry[] {
  if (!Array.isArray(raw) || raw.length === 0) return [newBottleEntry(size)]
  const options = BOTTLE_BAG_OPTIONS[size]
  return raw.map((r: Partial<BottleBatchEntry>) => {
    const pcs = options.length === 1
      ? options[0]
      : typeof r?.pcsPerBag === "number" && options.includes(r.pcsPerBag)
        ? r.pcsPerBag
        : undefined
    return {
      batchNumber: typeof r?.batchNumber === "string" ? r.batchNumber : "",
      quantityBag: typeof r?.quantityBag === "string" ? r.quantityBag : "",
      ...(pcs ? { pcsPerBag: pcs } : {}),
    }
  })
}

function getBottleSectionTotals(size: BottleSize, rows: BottleBatchEntry[]) {
  let totalBag = 0
  let totalPieces = 0
  for (const r of rows) {
    const bags = parseNonNegativeNumber(r.quantityBag)
    totalBag += bags
    totalPieces += bags * getBottleEntryPcsPerBag(size, r)
  }
  return { totalBag, totalPieces: Math.round(totalPieces) }
}

function createInitialLabelRows(): LabelRowData[] {
  return LABEL_SIZES.map((size) => ({
    size,
    batchNumber: "",
    quantityRoll: "",
    standardLabel: "",
    customDesign: "",
  }))
}

function createInitialCartonRows(): CartonBoxRowData[] {
  return CARTON_BOX_SIZES.map((size) => ({
    size,
    batchNumber: "",
    quantityPcs: "",
  }))
}

function createInitialCapRows(): CapRowData[] {
  return CAP_TYPES.map((type) => ({
    type,
    batchNumber: "",
    quantityBox: "",
  }))
}

export function MTForm() {
  const [transferDate, setTransferDate] = useState(getNowMytDateTimeLocalString)
  const [requestDate, setRequestDate] = useState(getTodayMytDateString)
  const [transferInLocation, setTransferInLocation] = useState("PRODUCTION")
  const [preparedBy, setPreparedBy] = useState<string[]>([])
  const [receivedBy, setReceivedBy] = useState<string[]>([])

  const [bottleEntries, setBottleEntries] = useState<Record<BottleSize, BottleBatchEntry[]>>(
    createInitialBottleEntries
  )
  const [labelRows, setLabelRows] = useState<LabelRowData[]>(createInitialLabelRows)
  const [cartonRows, setCartonRows] = useState<CartonBoxRowData[]>(createInitialCartonRows)
  const [capRows, setCapRows] = useState<CapRowData[]>(createInitialCapRows)
  const [remarks, setRemarks] = useState("")

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState("")

  // Draft integration
  const draft = useMaintenanceDraft("material-transfer", {
    values: () => ({
      transferDate,
      requestDate,
      transferInLocation,
      preparedBy,
      receivedBy,
      bottleEntries,
      labelRows,
      cartonRows,
      capRows,
      remarks,
    }),
    apply: (v) => {
      if (v.transferDate) setTransferDate(v.transferDate)
      if (v.requestDate) setRequestDate(v.requestDate)
      if (v.transferInLocation !== undefined) setTransferInLocation(v.transferInLocation || "")
      if (Array.isArray(v.preparedBy)) setPreparedBy(v.preparedBy)
      if (Array.isArray(v.receivedBy)) setReceivedBy(v.receivedBy)
      if (v.bottleEntries && typeof v.bottleEntries === "object") {
        setBottleEntries({
          "425 ML": restoreBottleEntries("425 ML", v.bottleEntries["425 ML"]),
          "800 ML": restoreBottleEntries("800 ML", v.bottleEntries["800 ML"]),
        })
      }
      if (Array.isArray(v.labelRows) && v.labelRows.length > 0) setLabelRows(v.labelRows)
      if (Array.isArray(v.cartonRows) && v.cartonRows.length > 0) setCartonRows(v.cartonRows)
      if (Array.isArray(v.capRows) && v.capRows.length > 0) setCapRows(v.capRows)
      if (v.remarks !== undefined) setRemarks(v.remarks || "")
    },
  })

  // Bottle row helpers
  function addBottleBatchRow(size: BottleSize) {
    setBottleEntries((prev) => ({
      ...prev,
      [size]: [...prev[size], newBottleEntry(size)],
    }))
  }

  function removeBottleBatchRow(size: BottleSize, index: number) {
    setBottleEntries((prev) => {
      if (prev[size].length <= 1) return prev
      return {
        ...prev,
        [size]: prev[size].filter((_, idx) => idx !== index),
      }
    })
  }

  function updateBottleBatchRow<K extends keyof BottleBatchEntry>(
    size: BottleSize,
    index: number,
    field: K,
    value: BottleBatchEntry[K]
  ) {
    setBottleEntries((prev) => ({
      ...prev,
      [size]: prev[size].map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    }))
  }

  // Label row helpers
  function addLabelRow(size: LabelSize) {
    setLabelRows((prev) => {
      const lastIdx = prev.map((r) => r.size).lastIndexOf(size)
      const nextRow: LabelRowData = {
        size,
        batchNumber: "",
        quantityRoll: "",
        standardLabel: "",
        customDesign: "",
      }
      if (lastIdx === -1) return [...prev, nextRow]
      return [...prev.slice(0, lastIdx + 1), nextRow, ...prev.slice(lastIdx + 1)]
    })
  }

  function removeLabelRow(index: number) {
    setLabelRows((prev) => {
      const targetSize = prev[index]?.size
      const countOfSize = prev.filter((r) => r.size === targetSize).length
      if (countOfSize <= 1) return prev
      return prev.filter((_, idx) => idx !== index)
    })
  }

  function updateLabelRow<K extends keyof LabelRowData>(
    index: number,
    field: K,
    value: LabelRowData[K]
  ) {
    setLabelRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    )
  }

  // Carton box row helpers
  function addCartonRow(size: CartonBoxSize) {
    setCartonRows((prev) => {
      const lastIdx = prev.map((r) => r.size).lastIndexOf(size)
      const nextRow: CartonBoxRowData = { size, batchNumber: "", quantityPcs: "" }
      if (lastIdx === -1) return [...prev, nextRow]
      return [...prev.slice(0, lastIdx + 1), nextRow, ...prev.slice(lastIdx + 1)]
    })
  }

  function removeCartonRow(index: number) {
    setCartonRows((prev) => {
      const targetSize = prev[index]?.size
      const countOfSize = prev.filter((r) => r.size === targetSize).length
      if (countOfSize <= 1) return prev
      return prev.filter((_, idx) => idx !== index)
    })
  }

  function updateCartonRow<K extends keyof CartonBoxRowData>(
    index: number,
    field: K,
    value: CartonBoxRowData[K]
  ) {
    setCartonRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    )
  }

  // Cap row helpers
  function addCapRow(type: CapType) {
    setCapRows((prev) => [...prev, { type, batchNumber: "", quantityBox: "" }])
  }

  function removeCapRow(index: number) {
    setCapRows((prev) => {
      if (prev.length <= 1) return prev
      return prev.filter((_, idx) => idx !== index)
    })
  }

  function updateCapRow<K extends keyof CapRowData>(
    index: number,
    field: K,
    value: CapRowData[K]
  ) {
    setCapRows((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row))
    )
  }

  function resetForm() {
    setTransferDate(getNowMytDateTimeLocalString())
    setRequestDate(getTodayMytDateString())
    setTransferInLocation("PRODUCTION")
    setPreparedBy([])
    setReceivedBy([])
    setBottleEntries(createInitialBottleEntries())
    setLabelRows(createInitialLabelRows())
    setCartonRows(createInitialCartonRows())
    setCapRows(createInitialCapRows())
    setRemarks("")
    setError("")
    setSuccess(false)
    setIsSubmitting(false)
  }

  async function handleSubmit() {
    if (!transferDate) {
      setError("Please select Transfer Date & Time.")
      return
    }
    if (!requestDate) {
      setError("Please select Request Date.")
      return
    }
    if (!transferInLocation.trim()) {
      setError("Please enter Transfer In Location.")
      return
    }
    if (preparedBy.length === 0) {
      setError("Please select at least one staff name for Prepared By.")
      return
    }
    if (receivedBy.length === 0) {
      setError("Please select at least one staff name for Received By.")
      return
    }

    for (const size of BOTTLE_SIZES) {
      const missing = bottleEntries[size].find(
        (e) => parseNonNegativeNumber(e.quantityBag) > 0 && getBottleEntryPcsPerBag(size, e) === 0
      )
      if (missing) {
        setError(
          `Bottle ${size}: please choose the bag size (${BOTTLE_BAG_OPTIONS[size].join(" / ")} pcs) for batch "${missing.batchNumber.trim() || "-"}".`
        )
        return
      }
    }

    const bottlesPayload: BottleSectionData[] = BOTTLE_SIZES.map((size) => {
      const entries = bottleEntries[size]
      const { totalBag, totalPieces } = getBottleSectionTotals(size, entries)
      const used = new Set(entries.map((e) => getBottleEntryPcsPerBag(size, e)).filter((n) => n > 0))
      return {
        size,
        pcsPerBag: used.size === 1 ? [...used][0] : 0,
        entries,
        totalBag,
        totalPieces,
      }
    })

    const hasAnyBottle = bottlesPayload.some((b) =>
      b.entries.some((e) => e.batchNumber.trim() !== "" || e.quantityBag.trim() !== "")
    )
    const hasAnyLabel = labelRows.some(
      (r) =>
        r.batchNumber.trim() !== "" ||
        r.quantityRoll.trim() !== "" ||
        r.standardLabel !== "" ||
        r.customDesign.trim() !== ""
    )
    const hasAnyCarton = cartonRows.some(
      (r) => r.batchNumber.trim() !== "" || r.quantityPcs.trim() !== ""
    )
    const hasAnyCap = capRows.some(
      (r) => r.batchNumber.trim() !== "" || r.quantityBox.trim() !== ""
    )

    if (!hasAnyBottle && !hasAnyLabel && !hasAnyCarton && !hasAnyCap) {
      setError("Please fill in at least one material item (Bottle, Label, Carton Box, or Cap) before submitting.")
      return
    }

    setIsSubmitting(true)
    setError("")

    const res = await createMTF({
      transferDate,
      requestDate,
      transferInLocation: transferInLocation.trim(),
      preparedBy,
      receivedBy,
      bottles: bottlesPayload,
      labels: labelRows,
      cartonBoxes: cartonRows,
      caps: capRows,
      remarks: remarks.trim() || undefined,
    })

    if (res.success) {
      await draft.clearDraft()
      setSuccess(true)
      setIsSubmitting(false)
    } else {
      setError(res.error || "Failed to submit Material Transfer Form.")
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
          The Material Transfer Form (SGMP/15/MTF) has been securely recorded.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link
            href="/forms/maintenance"
            className="inline-flex items-center justify-center bg-gray-900 text-white px-8 py-3.5 rounded-xl font-bold uppercase tracking-wider hover:bg-gray-800 transition-colors shadow-md w-full sm:w-auto"
          >
            <ChevronLeft className="w-5 h-5 mr-2" /> Return to Dashboard
          </Link>
          <Link
            href="/forms/maintenance/reports/material-transfer"
            className="inline-flex items-center justify-center bg-amber-50 text-amber-800 hover:bg-amber-100 px-8 py-3.5 rounded-xl font-bold uppercase tracking-wider transition-colors w-full sm:w-auto"
          >
            View Official Report
          </Link>
          <button
            type="button"
            onClick={resetForm}
            className="inline-flex items-center justify-center bg-slate-100 text-slate-700 hover:bg-slate-200 px-6 py-3.5 rounded-xl font-bold uppercase tracking-wider transition-colors w-full sm:w-auto cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 mr-2" /> Submit Another
          </button>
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
                  <ShieldCheck className="w-3.5 h-3.5 mr-2" /> SGMP/15/MTF
                </div>
                <span className="text-xs text-amber-200/80 font-medium">
                  Issue No: 1/10/22 &bull; Rev. No: 1 &bull; Effective Date: 01/04/2023
                </span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight mb-2 uppercase">
                Material Transfer Form
              </h1>
              <p className="text-slate-300 text-sm max-w-2xl font-medium">
                Warehouse material transfer record for bottles, labels, carton boxes, and caps transferred to production or target locations.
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

          {/* Section 1: Transfer Details */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b-2 border-slate-100">
              <ClipboardList className="w-5 h-5 text-amber-600" />
              <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                1. Transfer Details
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5 p-5 bg-slate-50 rounded-2xl border border-slate-200/70">
              <div className="space-y-1.5">
                <label
                  htmlFor="mtf-transfer-date"
                  className="text-xs font-black uppercase tracking-wider text-slate-700 block"
                >
                  Transfer Date &amp; Time <span className="text-rose-500">*</span>
                </label>
                <input
                  id="mtf-transfer-date"
                  type="datetime-local"
                  required
                  value={transferDate}
                  onChange={(e) => setTransferDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="mtf-request-date"
                  className="text-xs font-black uppercase tracking-wider text-slate-700 block"
                >
                  Request Date <span className="text-rose-500">*</span>
                </label>
                <input
                  id="mtf-request-date"
                  type="date"
                  required
                  value={requestDate}
                  onChange={(e) => setRequestDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none transition-all"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                <label
                  htmlFor="mtf-location"
                  className="text-xs font-black uppercase tracking-wider text-slate-700 block"
                >
                  Transfer In Location <span className="text-rose-500">*</span>
                </label>
                <input
                  id="mtf-location"
                  type="text"
                  required
                  value={transferInLocation}
                  onChange={(e) => setTransferInLocation(e.target.value)}
                  placeholder="e.g. PRODUCTION"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-bold text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none transition-all placeholder:font-normal placeholder:text-slate-400"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-slate-200/70">
                <div className="space-y-1.5">
                  <label
                    htmlFor="mtf-prepared-by"
                    className="text-xs font-black uppercase tracking-wider text-slate-700 block"
                  >
                    Prepared By <span className="text-rose-500">*</span>
                  </label>
                  <GmpStaffMultiSelect
                    id="mtf-prepared-by"
                    value={preparedBy}
                    onChange={setPreparedBy}
                    placeholder="-- Select / Add Prepared By --"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="mtf-received-by"
                    className="text-xs font-black uppercase tracking-wider text-slate-700 block"
                  >
                    Received By <span className="text-rose-500">*</span>
                  </label>
                  <GmpStaffMultiSelect
                    id="mtf-received-by"
                    value={receivedBy}
                    onChange={setReceivedBy}
                    placeholder="-- Select / Add Received By --"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Section 2: BOTTLE */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b-2 border-slate-100">
              <div className="flex items-center gap-2">
                <Boxes className="w-5 h-5 text-amber-600" />
                <div>
                  <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                    2. Bottle
                  </h2>
                  <p className="text-xs text-slate-500 font-medium">
                    425 ML (1 Bag = 162 / 181 Pcs) &bull; 800 ML (1 Bag = 225 Pcs). Pilih saiz bag untuk setiap batch 425 ML. Total bags and pieces calculate automatically.
                  </p>
                </div>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm">
              <table className="w-full text-sm text-left min-w-[700px] border-collapse">
                <thead className="bg-slate-100 border-b border-slate-200">
                  <tr>
                    <th
                      rowSpan={2}
                      className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200 w-36 text-center"
                    >
                      Bottle
                    </th>
                    <th
                      rowSpan={2}
                      className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200"
                    >
                      Batch Number
                    </th>
                    <th
                      rowSpan={2}
                      className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200 w-64 text-center"
                    >
                      <div>Quantity (Bag)</div>
                      <div className="text-[10px] font-semibold normal-case text-slate-500 mt-0.5 leading-tight">
                        425 ML (1 BAG = 162 / 181 PCS)
                        <br />
                        800 ML (1 BAG = 225 PCS)
                      </div>
                    </th>
                    <th
                      colSpan={2}
                      className="px-4 py-2 font-black uppercase tracking-wider text-xs text-slate-700 text-center border-b border-slate-200"
                    >
                      Total
                    </th>
                  </tr>
                  <tr className="bg-slate-50">
                    <th className="px-3 py-2 font-black uppercase tracking-wider text-[11px] text-slate-600 text-center border-r border-slate-200 w-28">
                      Bag
                    </th>
                    <th className="px-3 py-2 font-black uppercase tracking-wider text-[11px] text-slate-600 text-center w-32">
                      Pieces
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {BOTTLE_SIZES.map((size) => {
                    const rows = bottleEntries[size]
                    const bagOptions = BOTTLE_BAG_OPTIONS[size]
                    const { totalBag, totalPieces } = getBottleSectionTotals(size, rows)

                    return (
                      <Fragment key={size}>
                        {rows.map((entry, idx) => (
                          <tr
                            key={`${size}-${idx}`}
                            className="hover:bg-amber-50/20 transition-colors"
                          >
                            {idx === 0 && (
                              <td
                                rowSpan={rows.length}
                                className="px-4 py-3 border-r border-slate-200 bg-slate-50/70 align-middle text-center"
                              >
                                <div className="font-black text-slate-900 text-sm">{size}</div>
                                <div className="text-[10px] font-semibold text-slate-500 mt-0.5">
                                  1 Bag = {bagOptions.join(" / ")} Pcs
                                </div>
                                <button
                                  type="button"
                                  onClick={() => addBottleBatchRow(size)}
                                  className="mt-2 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-black uppercase tracking-wider transition-colors cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" /> Add Batch
                                </button>
                              </td>
                            )}

                            <td className="p-2.5 border-r border-slate-200">
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={entry.batchNumber}
                                  onChange={(e) =>
                                    updateBottleBatchRow(size, idx, "batchNumber", e.target.value)
                                  }
                                  placeholder="e.g. 181"
                                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
                                />
                                {rows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeBottleBatchRow(size, idx)}
                                    title="Remove batch row"
                                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                )}
                              </div>
                            </td>

                            <td className="p-2.5 border-r border-slate-200">
                              <div className="flex items-center gap-2">
                                <input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={entry.quantityBag}
                                  onChange={(e) =>
                                    updateBottleBatchRow(size, idx, "quantityBag", e.target.value)
                                  }
                                  placeholder="0"
                                  className="w-full min-w-0 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-bold text-sm text-center focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
                                />
                                {bagOptions.length > 1 ? (
                                  <select
                                    value={entry.pcsPerBag ?? ""}
                                    onChange={(e) =>
                                      updateBottleBatchRow(
                                        size,
                                        idx,
                                        "pcsPerBag",
                                        e.target.value ? Number(e.target.value) : undefined
                                      )
                                    }
                                    title="Pcs per bag"
                                    className={`shrink-0 px-2 py-2 rounded-lg border bg-white text-xs font-bold focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none cursor-pointer ${
                                      !entry.pcsPerBag && parseNonNegativeNumber(entry.quantityBag) > 0
                                        ? "border-rose-400 text-rose-700"
                                        : "border-slate-300 text-slate-700"
                                    }`}
                                  >
                                    <option value="">Saiz bag</option>
                                    {bagOptions.map((n) => (
                                      <option key={n} value={n}>
                                        {n} pcs
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <span className="shrink-0 text-[11px] font-semibold text-slate-500 whitespace-nowrap">
                                    × {bagOptions[0]}
                                  </span>
                                )}
                              </div>
                            </td>

                            {idx === 0 && (
                              <>
                                <td
                                  rowSpan={rows.length}
                                  className="px-3 py-3 border-r border-slate-200 bg-amber-50/40 text-center align-middle"
                                >
                                  <span className="text-base font-black text-slate-900">
                                    {totalBag > 0 ? totalBag.toLocaleString() : "-"}
                                  </span>
                                </td>
                                <td
                                  rowSpan={rows.length}
                                  className="px-3 py-3 bg-amber-50/40 text-center align-middle"
                                >
                                  <span className="text-base font-black text-amber-800">
                                    {totalPieces > 0 ? totalPieces.toLocaleString() : "-"}
                                  </span>
                                </td>
                              </>
                            )}
                          </tr>
                        ))}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 3: LABEL */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 pb-2 border-b-2 border-slate-100">
              <Tag className="w-5 h-5 text-amber-600" />
              <div>
                <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                  3. Label
                </h2>
                <p className="text-xs text-slate-500 font-medium">
                  Specify roll batch numbers, standard Bubbles O2 label status (Y/N), and any custom label design.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm">
              <table className="w-full text-sm text-left min-w-[760px] border-collapse">
                <thead className="bg-slate-100 border-b border-slate-200">
                  <tr>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200 w-36 text-center">
                      Label
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200">
                      Batch Number
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200 w-40 text-center">
                      Quantity (Roll)
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200 w-48 text-center">
                      Standard Label Bubbles O2 (Y/N)
                    </th>
                    <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700">
                      Label Customed Design
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {labelRows.map((row, idx) => {
                    const sameSizeCount = labelRows.filter((r) => r.size === row.size).length
                    const isFirstOfSize =
                      labelRows.findIndex((r) => r.size === row.size) === idx

                    return (
                      <tr key={`${row.size}-${idx}`} className="hover:bg-amber-50/20 transition-colors">
                        <td className="px-3 py-2.5 border-r border-slate-200 bg-slate-50/70 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <span className="font-black text-slate-900 text-sm">{row.size}</span>
                            {isFirstOfSize && (
                              <button
                                type="button"
                                onClick={() => addLabelRow(row.size)}
                                title={`Add another ${row.size} label batch`}
                                className="p-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            )}
                            {sameSizeCount > 1 && !isFirstOfSize && (
                              <button
                                type="button"
                                onClick={() => removeLabelRow(idx)}
                                title="Remove label row"
                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-2.5 border-r border-slate-200">
                          <input
                            type="text"
                            value={row.batchNumber}
                            onChange={(e) => updateLabelRow(idx, "batchNumber", e.target.value)}
                            placeholder="Batch no."
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
                          />
                        </td>
                        <td className="p-2.5 border-r border-slate-200">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.quantityRoll}
                            onChange={(e) => updateLabelRow(idx, "quantityRoll", e.target.value)}
                            placeholder="0"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-bold text-sm text-center focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
                          />
                        </td>
                        <td className="p-2.5 border-r border-slate-200">
                          <div className="flex items-center justify-center gap-2">
                            {(["Y", "N"] as const).map((opt) => {
                              const isActive = row.standardLabel === opt
                              const nextVal: StandardLabelOption = isActive ? "" : opt
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() => updateLabelRow(idx, "standardLabel", nextVal)}
                                  className={`px-4 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider border transition-all cursor-pointer ${
                                    isActive
                                      ? opt === "Y"
                                        ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                                        : "bg-amber-600 text-white border-amber-600 shadow-xs"
                                      : "bg-white text-slate-600 border-slate-300 hover:bg-slate-50"
                                  }`}
                                >
                                  {opt}
                                </button>
                              )
                            })}
                          </div>
                        </td>
                        <td className="p-2.5">
                          <input
                            type="text"
                            value={row.customDesign}
                            onChange={(e) => updateLabelRow(idx, "customDesign", e.target.value)}
                            placeholder={
                              row.standardLabel === "N"
                                ? "Enter custom label design..."
                                : "Optional / if custom design"
                            }
                            className={`w-full px-3 py-2 rounded-lg border bg-white text-slate-900 font-medium text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none ${
                              row.standardLabel === "N"
                                ? "border-amber-400 bg-amber-50/30"
                                : "border-slate-300"
                            }`}
                          />
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Section 4 & 5: CARTON BOX & CAP */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* Section 4: CARTON BOX */}
            <div className="lg:col-span-7 space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b-2 border-slate-100">
                <Box className="w-5 h-5 text-amber-600" />
                <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                  4. Carton Box
                </h2>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200 w-36 text-center">
                        Carton Box
                      </th>
                      <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200">
                        Batch Number
                      </th>
                      <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 w-36 text-center">
                        Quantity (Pcs)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {cartonRows.map((row, idx) => {
                      const sameSizeCount = cartonRows.filter((r) => r.size === row.size).length
                      const isFirstOfSize =
                        cartonRows.findIndex((r) => r.size === row.size) === idx

                      return (
                        <tr key={`${row.size}-${idx}`} className="hover:bg-amber-50/20 transition-colors">
                          <td className="px-3 py-2.5 border-r border-slate-200 bg-slate-50/70 text-center">
                            <div className="flex items-center justify-center gap-1.5">
                              <span className="font-black text-slate-900 text-sm">{row.size}</span>
                              {isFirstOfSize && (
                                <button
                                  type="button"
                                  onClick={() => addCartonRow(row.size)}
                                  title={`Add another ${row.size} carton batch`}
                                  className="p-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              )}
                              {sameSizeCount > 1 && !isFirstOfSize && (
                                <button
                                  type="button"
                                  onClick={() => removeCartonRow(idx)}
                                  title="Remove carton row"
                                  className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="p-2.5 border-r border-slate-200">
                            <input
                              type="text"
                              value={row.batchNumber}
                              onChange={(e) => updateCartonRow(idx, "batchNumber", e.target.value)}
                              placeholder="Batch no."
                              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
                            />
                          </td>
                          <td className="p-2.5">
                            <input
                              type="number"
                              min="0"
                              step="any"
                              value={row.quantityPcs}
                              onChange={(e) => updateCartonRow(idx, "quantityPcs", e.target.value)}
                              placeholder="0"
                              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-bold text-sm text-center focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
                            />
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Section 5: CAP */}
            <div className="lg:col-span-5 space-y-4">
              <div className="flex items-center gap-2 pb-2 border-b-2 border-slate-100">
                <CircleDot className="w-5 h-5 text-amber-600" />
                <h2 className="text-lg font-black uppercase tracking-wider text-slate-900">
                  5. Cap
                </h2>
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200 shadow-sm">
                <table className="w-full text-sm text-left border-collapse">
                  <thead className="bg-slate-100 border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200 w-32 text-center">
                        Cap
                      </th>
                      <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 border-r border-slate-200">
                        Batch Number
                      </th>
                      <th className="px-4 py-3 font-black uppercase tracking-wider text-xs text-slate-700 w-32 text-center">
                        Quantity (Box)
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {capRows.map((row, idx) => (
                      <tr key={`${row.type}-${idx}`} className="hover:bg-amber-50/20 transition-colors">
                        <td className="px-3 py-2.5 border-r border-slate-200 bg-slate-50/70 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <span className="font-black text-slate-900 text-sm">{row.type}</span>
                            {idx === 0 ? (
                              <button
                                type="button"
                                onClick={() => addCapRow(row.type)}
                                title="Add another CAP 1881 batch"
                                className="p-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => removeCapRow(idx)}
                                title="Remove cap row"
                                className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="p-2.5 border-r border-slate-200">
                          <input
                            type="text"
                            value={row.batchNumber}
                            onChange={(e) => updateCapRow(idx, "batchNumber", e.target.value)}
                            placeholder="Batch no."
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-semibold text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
                          />
                        </td>
                        <td className="p-2.5">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={row.quantityBox}
                            onChange={(e) => updateCapRow(idx, "quantityBox", e.target.value)}
                            placeholder="0"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-900 font-bold text-sm text-center focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Optional Remarks */}
              <div className="space-y-1.5 pt-2">
                <label
                  htmlFor="mtf-remarks"
                  className="text-xs font-black uppercase tracking-wider text-slate-700 block"
                >
                  Remarks (Optional)
                </label>
                <textarea
                  id="mtf-remarks"
                  rows={3}
                  value={remarks}
                  onChange={(e) => setRemarks(e.target.value)}
                  placeholder="Optional transfer notes..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-900 font-medium text-sm focus:ring-2 focus:ring-amber-500 focus:border-amber-500 outline-none transition-all placeholder:text-slate-400"
                />
              </div>
            </div>
          </div>

          {/* Form Actions */}
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-6 border-t border-slate-200">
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
                className="px-8 py-3.5 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-black uppercase tracking-wider shadow-md hover:shadow-lg transition-all text-xs disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 w-full sm:w-auto cursor-pointer"
              >
                {isSubmitting ? (
                  "Submitting..."
                ) : (
                  <>
                    <ArrowRightLeft className="w-4 h-4" /> Submit Material Transfer Form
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
