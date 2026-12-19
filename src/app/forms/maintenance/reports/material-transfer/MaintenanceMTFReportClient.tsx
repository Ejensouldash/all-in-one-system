"use client"

import { Fragment, useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  FileSpreadsheet,
  Pencil,
  Plus,
  Printer,
  X,
} from "lucide-react"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import {
  getMTFRecords,
  updateMTFVerifiedAt,
  verifyMTFRecord,
} from "../../material-transfer/actions"
import {
  BOTTLE_BAG_OPTIONS,
  BOTTLE_SIZES,
  CAP_TYPES,
  CARTON_BOX_SIZES,
  LABEL_SIZES,
  describeBottleBagSizes,
  getBottleEntryPcsPerBag,
  parseNonNegativeNumber,
  type BottleSectionData,
  type CapRowData,
  type CartonBoxRowData,
  type LabelRowData,
  type MtfRecord,
} from "../../material-transfer/types"

function formatDateMYT(d: string | Date | null | undefined): string {
  if (!d) return ""
  const parsed = new Date(d)
  if (Number.isNaN(parsed.getTime())) return ""
  return parsed.toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })
}

function formatDateTimeMYT(d: string | Date | null | undefined): string {
  if (!d) return ""
  const parsed = new Date(d)
  if (Number.isNaN(parsed.getTime())) return ""
  const datePart = parsed.toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })
  const timePart = parsed.toLocaleTimeString("en-US", {
    timeZone: "Asia/Kuala_Lumpur",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  })
  return `${datePart} ${timePart}`
}

function toDateInputValue(d: string | Date | null | undefined): string {
  if (!d) return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
  const parsed = new Date(d)
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
  }
  return parsed.toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
}

export function MaintenanceMTFReportClient({ currentUserName }: { currentUserName: string }) {
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [year, setYear] = useState(new Date().getFullYear())
  const [records, setRecords] = useState<MtfRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [reloadTick, setReloadTick] = useState(0)
  const [verifyingRecordId, setVerifyingRecordId] = useState<string | null>(null)
  const [printingRecordId, setPrintingRecordId] = useState<string | null>(null)
  const [editingDateRecordId, setEditingDateRecordId] = useState<string | null>(null)
  const [editingDateValue, setEditingDateValue] = useState<string>("")
  const [savingDate, setSavingDate] = useState(false)
  const printRef = useRef<HTMLDivElement>(null)

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ]

  useEffect(() => {
    let active = true
    ;(async () => {
      const res = await getMTFRecords(month, year)
      if (!active) return
      if (res.success) setRecords((res.data as unknown as MtfRecord[]) || [])
      setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [month, year, reloadTick])

  function handlePrint(singleRecord?: MtfRecord) {
    const prevTitle = document.title
    const title = singleRecord
      ? `SGMP-15-MTF - ${singleRecord.transferInLocation} - ${formatDateMYT(singleRecord.transferDate)}`
      : `MATERIAL TRANSFER FORM ${monthNames[month - 1].toUpperCase()} ${year}`

    if (singleRecord) {
      setPrintingRecordId(singleRecord.id)
    } else {
      setPrintingRecordId(null)
    }

    const cleanup = () => {
      document.title = prevTitle
      setPrintingRecordId(null)
      window.removeEventListener("afterprint", cleanup)
    }

    window.addEventListener("afterprint", cleanup)

    setTimeout(() => {
      document.title = title
      window.print()
      setTimeout(cleanup, 300)
    }, 60)
  }

  async function handleVerify(signature: string, selectedDate?: string) {
    if (!verifyingRecordId) return
    const res = await verifyMTFRecord(verifyingRecordId, currentUserName, signature, selectedDate)
    if (res.success) {
      setVerifyingRecordId(null)
      setLoading(true)
      setReloadTick((t) => t + 1)
    } else {
      alert(res.error || "Failed to verify record.")
    }
  }

  function startEditVerifiedDate(record: MtfRecord) {
    setEditingDateRecordId(record.id)
    setEditingDateValue(toDateInputValue(record.verifiedAt))
  }

  async function saveVerifiedDate(recordId: string) {
    if (!editingDateValue) return
    setSavingDate(true)
    const res = await updateMTFVerifiedAt(recordId, editingDateValue)
    setSavingDate(false)
    if (res.success) {
      setRecords((prev) =>
        prev.map((r) =>
          r.id === recordId ? { ...r, verifiedAt: res.data?.verifiedAt ?? editingDateValue } : r
        )
      )
      setEditingDateRecordId(null)
    } else {
      alert(res.error || "Failed to update verified date.")
    }
  }

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header Controls (Screen only) */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6 mb-8 print:hidden flex flex-col lg:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            href="/forms/maintenance/reports"
            className="p-2 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors"
          >
            <ChevronLeft className="w-5 h-5 text-slate-700" />
          </Link>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-amber-100 rounded-xl flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <h1 className="font-black uppercase tracking-tight text-xl text-slate-900">
                Material Transfer Form
              </h1>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                SGMP/15/MTF &bull; Logistics &amp; Warehouse
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center bg-slate-50 p-1.5 rounded-xl border border-slate-200">
            <Calendar className="w-4 h-4 text-slate-400 ml-2 mr-1" />
            <select
              value={month}
              onChange={(e) => {
                setLoading(true)
                setMonth(Number(e.target.value))
              }}
              className="bg-transparent text-sm font-bold text-slate-800 px-2 py-1 outline-none"
            >
              {monthNames.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <select
              value={year}
              onChange={(e) => {
                setLoading(true)
                setYear(Number(e.target.value))
              }}
              className="bg-transparent text-sm font-bold text-slate-800 px-2 py-1 outline-none"
            >
              {[2024, 2025, 2026, 2027].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <Link
            href="/forms/maintenance/material-transfer"
            className="flex items-center gap-1.5 px-4 py-2.5 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-bold text-xs uppercase tracking-wider shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" /> New Form
          </Link>

          <GmpExcelExportButton formType="material-transfer" month={month} year={year} />

          <button
            type="button"
            onClick={() => handlePrint()}
            disabled={records.length === 0}
            className="flex items-center gap-2 px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-bold text-xs uppercase tracking-wider shadow-sm transition-colors disabled:opacity-40 cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print All ({records.length})
          </button>
        </div>
      </div>

      {/* Print Styles — Standard A4 Portrait with margin: 0 to hide browser print headers/footers */}
      <style>{`
        @media print {
          @page {
            size: A4 portrait;
            margin: 0;
          }
          body {
            background: #ffffff !important;
            -webkit-print-color-adjust: exact;
            print-color-adjust: exact;
          }
          .mtf-sheet {
            break-after: page !important;
            page-break-after: always !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            width: 100% !important;
            max-width: none !important;
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
            margin: 0 !important;
            padding: 10mm 12mm !important;
          }
          .mtf-sheet:last-of-type {
            break-after: auto !important;
            page-break-after: auto !important;
          }
          .mtf-single-sheet {
            break-after: auto !important;
            page-break-after: auto !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            width: 100% !important;
            max-width: none !important;
            box-shadow: none !important;
            border: none !important;
            border-radius: 0 !important;
            margin: 0 !important;
            padding: 10mm 12mm !important;
          }
        }
      `}</style>

      {loading ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 text-slate-500 font-semibold">
          Loading Material Transfer Form records...
        </div>
      ) : records.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 space-y-3">
          <p className="font-bold text-slate-700 text-lg">
            No SGMP/15/MTF records found for {monthNames[month - 1]} {year}
          </p>
          <p className="text-sm text-slate-500">
            Submit a new Material Transfer Form or choose a different month above.
          </p>
        </div>
      ) : (
        <div ref={printRef} className="space-y-8 print:space-y-0">
          {records.map((record) => {
            const hideOnPrint = printingRecordId !== null && printingRecordId !== record.id
            const isSingleTarget = printingRecordId === record.id
            const bottles = Array.isArray(record.bottles) ? (record.bottles as BottleSectionData[]) : []
            const labels = Array.isArray(record.labels) ? (record.labels as LabelRowData[]) : []
            const cartonBoxes = Array.isArray(record.cartonBoxes)
              ? (record.cartonBoxes as CartonBoxRowData[])
              : []
            const caps = Array.isArray(record.caps) ? (record.caps as CapRowData[]) : []

            // Ensure every standard template row renders even if empty
            const displayLabelRows: LabelRowData[] = LABEL_SIZES.flatMap((size) => {
              const matching = labels.filter((r) => r.size === size)
              return matching.length > 0
                ? matching
                : [{ size, batchNumber: "", quantityRoll: "", standardLabel: "", customDesign: "" }]
            })

            const displayCartonRows: CartonBoxRowData[] = CARTON_BOX_SIZES.flatMap((size) => {
              const matching = cartonBoxes.filter((r) => r.size === size)
              return matching.length > 0 ? matching : [{ size, batchNumber: "", quantityPcs: "" }]
            })

            const displayCapRows: CapRowData[] = CAP_TYPES.flatMap((type) => {
              const matching = caps.filter((r) => r.type === type)
              return matching.length > 0 ? matching : [{ type, batchNumber: "", quantityBox: "" }]
            })

            return (
              <div
                key={record.id}
                className={`${
                  hideOnPrint
                    ? "print:hidden"
                    : isSingleTarget
                      ? "mtf-single-sheet"
                      : "mtf-sheet"
                } bg-white rounded-2xl shadow-sm border border-slate-200 p-6 sm:p-10 max-w-[210mm] mx-auto`}
              >
                {/* Screen-only Record Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-6 border-b border-slate-200 print:hidden">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    {record.verifiedBy ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verified by {record.verifiedBy}
                        {record.verifiedAt ? ` (${formatDateMYT(record.verifiedAt)})` : ""}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 text-amber-700 border border-amber-200 text-xs font-bold">
                        <Clock className="w-3.5 h-3.5" />
                        Pending Verification
                      </span>
                    )}

                    {record.verifiedBy && editingDateRecordId === record.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="date"
                          value={editingDateValue}
                          onChange={(e) => setEditingDateValue(e.target.value)}
                          className="px-2 py-1 text-xs border border-slate-300 rounded-lg font-semibold"
                        />
                        <button
                          type="button"
                          disabled={savingDate}
                          onClick={() => saveVerifiedDate(record.id)}
                          className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingDateRecordId(null)}
                          className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : record.verifiedBy ? (
                      <button
                        type="button"
                        onClick={() => startEditVerifiedDate(record)}
                        className="inline-flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" /> Edit Date
                      </button>
                    ) : null}
                  </div>

                  <div className="flex items-center gap-2">
                    {!record.verifiedBy && (
                      <button
                        type="button"
                        onClick={() => setVerifyingRecordId(record.id)}
                        className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
                      >
                        Verify Record
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePrint(record)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-black uppercase tracking-wider transition-colors cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" /> Print A4
                    </button>
                  </div>
                </div>

                {/* Official A4 Template */}
                <div className="text-black font-sans text-xs max-w-[780px] mx-auto">
                  {/* Top Document Header Box */}
                  <table className="w-full border-collapse border border-black mb-5">
                    <tbody>
                      <tr>
                        <td
                          rowSpan={4}
                          className="border border-black p-2 w-[26%] text-center align-middle"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src="/assets/BubblesO2_Logo.png"
                            alt="BubblesO2"
                            className="h-10 w-auto mx-auto object-contain"
                          />
                        </td>
                        <td
                          rowSpan={4}
                          className="border border-black px-3 py-1.5 w-[44%] align-middle leading-snug"
                        >
                          <div className="font-bold text-[11px]">BUBBLES O2 SDN BHD</div>
                          <div className="text-[10px]">KOMPLEKS AL AMMAR</div>
                          <div className="text-[10px]">KG KANCHONG</div>
                          <div className="text-[10px]">71200, RANTAU</div>
                          <div className="text-[10px]">NEGERI SEMBILAN</div>
                        </td>
                        <td className="border border-black px-2 py-0.5 text-[10px] font-semibold w-[14%]">
                          Rec. No
                        </td>
                        <td className="border border-black px-2 py-0.5 text-[10px] font-bold w-[16%]">
                          : SGMP/15/MTF
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2 py-0.5 text-[10px] font-semibold">
                          Issue No
                        </td>
                        <td className="border border-black px-2 py-0.5 text-[10px]">: 1/10/22</td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2 py-0.5 text-[10px] font-semibold">
                          Rev. No
                        </td>
                        <td className="border border-black px-2 py-0.5 text-[10px]">: 1</td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2 py-0.5 text-[10px] font-semibold">
                          Effective Date
                        </td>
                        <td className="border border-black px-2 py-0.5 text-[10px]">
                          : 01/04/2023
                        </td>
                      </tr>
                    </tbody>
                  </table>

                  {/* Form Title */}
                  <h2 className="text-center font-black text-sm uppercase tracking-wider mb-4">
                    MATERIAL TRANSFER FORM
                  </h2>

                  {/* Header Metadata */}
                  <div className="space-y-1.5 mb-5 max-w-md mx-auto text-[11px]">
                    <div className="grid grid-cols-12 items-baseline">
                      <span className="col-span-5 font-bold uppercase">TRANSFER DATE</span>
                      <span className="col-span-7 border-b border-black pb-0.5 font-semibold">
                        : {formatDateTimeMYT(record.transferDate)}
                      </span>
                    </div>
                    <div className="grid grid-cols-12 items-baseline">
                      <span className="col-span-5 font-bold uppercase">REQUEST DATE</span>
                      <span className="col-span-7 border-b border-black pb-0.5 font-semibold">
                        : {formatDateMYT(record.requestDate)}
                      </span>
                    </div>
                    <div className="grid grid-cols-12 items-baseline">
                      <span className="col-span-5 font-bold uppercase">TRANSFER IN LOCATION</span>
                      <span className="col-span-7 border-b border-black pb-0.5 font-semibold uppercase">
                        : {record.transferInLocation}
                      </span>
                    </div>
                    <div className="grid grid-cols-12 items-baseline">
                      <span className="col-span-5 font-bold uppercase">PREPARED BY</span>
                      <span className="col-span-7 border-b border-black pb-0.5 font-semibold uppercase">
                        : {(record.preparedBy || []).join(" / ")}
                      </span>
                    </div>
                    <div className="grid grid-cols-12 items-baseline">
                      <span className="col-span-5 font-bold uppercase">RECEIVED BY</span>
                      <span className="col-span-7 border-b border-black pb-0.5 font-semibold uppercase">
                        : {(record.receivedBy || []).join(" / ")}
                      </span>
                    </div>
                  </div>

                  {/* Table 1: BOTTLE */}
                  <table className="w-full border-collapse border border-black mb-5 text-[11px]">
                    <thead>
                      <tr>
                        <th rowSpan={2} className="border border-black px-2 py-1.5 text-center w-[20%]">
                          BOTTLE
                        </th>
                        <th rowSpan={2} className="border border-black px-2 py-1.5 text-center w-[28%]">
                          BATCH NUMBER
                        </th>
                        <th className="border border-black px-2 py-1 text-center w-[24%]">
                          QUANTITY (BAG)
                        </th>
                        <th colSpan={2} className="border border-black px-2 py-1 text-center w-[28%]">
                          TOTAL
                        </th>
                      </tr>
                      <tr>
                        <th className="border border-black px-1.5 py-0.5 text-center text-[9px] font-normal">
                          425 ML (1 BAG = 162 / 181 PCS)
                          <br />
                          800 ML (1 BAG = 225 PCS)
                        </th>
                        <th className="border border-black px-2 py-1 text-center w-[14%]">BAG</th>
                        <th className="border border-black px-2 py-1 text-center w-[14%]">PIECES</th>
                      </tr>
                    </thead>
                    <tbody>
                      {BOTTLE_SIZES.map((size) => {
                        const sec = bottles.find((b) => b.size === size)
                        const entries =
                          sec && Array.isArray(sec.entries) && sec.entries.length > 0
                            ? sec.entries
                            : [{ batchNumber: "", quantityBag: "" }]
                        const totalBag = sec?.totalBag ?? 0
                        const totalPieces =
                          sec?.totalPieces ??
                          Math.round(
                            entries.reduce(
                              (sum, e) =>
                                sum +
                                parseNonNegativeNumber(e.quantityBag) *
                                  getBottleEntryPcsPerBag(size, e, sec?.pcsPerBag),
                              0
                            )
                          )
                        const hasBagChoice = BOTTLE_BAG_OPTIONS[size].length > 1

                        return (
                          <Fragment key={size}>
                            {entries.map((entry, idx) => (
                              <tr key={`${size}-${idx}`}>
                                {idx === 0 && (
                                  <td
                                    rowSpan={entries.length}
                                    className="border border-black px-2 py-3 text-center font-semibold align-middle"
                                  >
                                    {size}
                                    {sec && sec.entries?.length > 0 && (
                                      <div className="text-[9px] font-normal">
                                        (1 BAG = {describeBottleBagSizes(size, sec.entries, sec.pcsPerBag)} PCS)
                                      </div>
                                    )}
                                  </td>
                                )}
                                <td className="border border-black px-2 py-2 text-center">
                                  {entry.batchNumber || ""}
                                </td>
                                <td className="border border-black px-2 py-2 text-center">
                                  {entry.quantityBag || ""}
                                  {hasBagChoice && entry.quantityBag && typeof entry.pcsPerBag === "number" && entry.pcsPerBag > 0
                                    ? ` (${entry.pcsPerBag})`
                                    : ""}
                                </td>
                                {idx === 0 && (
                                  <>
                                    <td
                                      rowSpan={entries.length}
                                      className="border border-black px-2 py-2 text-center font-bold align-middle"
                                    >
                                      {totalBag > 0 ? totalBag.toLocaleString() : ""}
                                    </td>
                                    <td
                                      rowSpan={entries.length}
                                      className="border border-black px-2 py-2 text-center font-bold align-middle"
                                    >
                                      {totalPieces > 0 ? totalPieces.toLocaleString() : ""}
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

                  {/* Table 2: LABEL */}
                  <table className="w-full border-collapse border border-black mb-5 text-[11px]">
                    <thead>
                      <tr>
                        <th className="border border-black px-2 py-1.5 text-center w-[18%]">LABEL</th>
                        <th className="border border-black px-2 py-1.5 text-center w-[22%]">
                          BATCH NUMBER
                        </th>
                        <th className="border border-black px-2 py-1.5 text-center w-[20%]">
                          QUANTITY (ROLL)
                        </th>
                        <th className="border border-black px-2 py-1.5 text-center w-[20%]">
                          STANDARD LABEL BUBBLES O2 (Y/N)
                        </th>
                        <th className="border border-black px-2 py-1.5 text-center w-[20%]">
                          LABEL CUSTOMED DESIGN
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayLabelRows.map((row, idx) => (
                        <tr key={`${row.size}-${idx}`}>
                          <td className="border border-black px-2 py-2 text-center font-semibold">
                            {row.size}
                          </td>
                          <td className="border border-black px-2 py-2 text-center">
                            {row.batchNumber || ""}
                          </td>
                          <td className="border border-black px-2 py-2 text-center">
                            {row.quantityRoll || ""}
                          </td>
                          <td className="border border-black px-2 py-2 text-center font-bold">
                            {row.standardLabel || ""}
                          </td>
                          <td className="border border-black px-2 py-2 text-center">
                            {row.customDesign || ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Table 3: CARTON BOX */}
                  <table className="w-[75%] border-collapse border border-black mb-5 text-[11px]">
                    <thead>
                      <tr>
                        <th className="border border-black px-2 py-1.5 text-center w-[30%]">
                          CARTON BOX
                        </th>
                        <th className="border border-black px-2 py-1.5 text-center w-[40%]">
                          BATCH NUMBER
                        </th>
                        <th className="border border-black px-2 py-1.5 text-center w-[30%]">
                          QUANTITY (PCS)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayCartonRows.map((row, idx) => (
                        <tr key={`${row.size}-${idx}`}>
                          <td className="border border-black px-2 py-2 text-center font-semibold">
                            {row.size}
                          </td>
                          <td className="border border-black px-2 py-2 text-center">
                            {row.batchNumber || ""}
                          </td>
                          <td className="border border-black px-2 py-2 text-center">
                            {row.quantityPcs || ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {/* Table 4: CAP */}
                  <table className="w-[75%] border-collapse border border-black mb-4 text-[11px]">
                    <thead>
                      <tr>
                        <th className="border border-black px-2 py-1.5 text-center w-[30%]">CAP</th>
                        <th className="border border-black px-2 py-1.5 text-center w-[40%]">
                          BATCH NUMBER
                        </th>
                        <th className="border border-black px-2 py-1.5 text-center w-[30%]">
                          QUANTITY (BOX)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayCapRows.map((row, idx) => (
                        <tr key={`${row.type}-${idx}`}>
                          <td className="border border-black px-2 py-2 text-center font-semibold">
                            {row.type}
                          </td>
                          <td className="border border-black px-2 py-2 text-center">
                            {row.batchNumber || ""}
                          </td>
                          <td className="border border-black px-2 py-2 text-center">
                            {row.quantityBox || ""}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {record.remarks && (
                    <div className="mt-3 text-[11px]">
                      <span className="font-bold uppercase">Remarks: </span>
                      <span>{record.remarks}</span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <GenericSignatureModal
        isOpen={Boolean(verifyingRecordId)}
        onClose={() => setVerifyingRecordId(null)}
        onConfirm={handleVerify}
        userName={currentUserName}
        role="Warehouse / GMP Supervisor"
        title="Verify Material Transfer Form (SGMP/15/MTF)"
        description="By signing, you confirm that you have verified the transferred materials, batch numbers, and quantities for SGMP/15/MTF."
        allowDateEdit
        dateLabel="Verified Date"
      />
    </div>
  )
}
