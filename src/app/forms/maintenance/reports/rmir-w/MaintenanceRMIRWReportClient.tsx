"use client"

import { useState, useEffect, useRef } from "react"
import Link from "next/link"
import {
  Printer,
  Calendar,
  FileSpreadsheet,
  ChevronLeft,
  CheckCircle2,
  Clock,
  Pencil,
  Check,
  X,
  Plus,
} from "lucide-react"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import {
  getRMIRWRecords,
  verifyRMIRWRecord,
  updateRMIRWVerifiedAt,
} from "../../rmir-w/actions"
import {
  getRmirwTotals,
  groupRmirwLines,
  sanitizeRmirwLines,
  type RMIRWRecord,
  type RmirwReceivedLine,
} from "../../rmir-w/types"

function formatDateMYT(d: string | Date | null | undefined): string {
  if (!d) return ""
  const parsed = new Date(d)
  if (Number.isNaN(parsed.getTime())) return ""
  return parsed.toLocaleDateString("en-GB", { timeZone: "Asia/Kuala_Lumpur" })
}

function toDateInputValue(d: string | Date | null | undefined): string {
  if (!d) return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
  const parsed = new Date(d)
  if (Number.isNaN(parsed.getTime())) {
    return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
  }
  return parsed.toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" })
}

function TickBox({ checked, text }: { checked?: boolean; text?: string | null }) {
  return (
    <div className="border border-black h-6 min-w-[78px] px-2 flex items-center justify-center font-bold text-xs text-black bg-white">
      {text ? <span className="font-normal text-[10px] truncate max-w-[200px]">{text}</span> : checked ? "✓" : ""}
    </div>
  )
}

/**
 * Quantity received by batch. Each item / bag size is one block: the ITEM cell spans its
 * batch rows and carries the block subtotal, so the table stays short enough to sit beside
 * the Condition of Packaging tick boxes and the form still prints on one page.
 */
function RmirwBreakdownTable({ lines }: { lines: RmirwReceivedLine[] }) {
  const groups = groupRmirwLines(lines)
  const totals = getRmirwTotals(groups)
  const fmt = (n: number) => n.toLocaleString("en-US")
  const totalRows = (totals.bottlePcs > 0 ? 1 : 0) + (totals.capPcs > 0 ? 1 : 0)
  // Past ~14 rows the table outgrows the tick-box column, so set it tighter.
  const dense = 1 + lines.length + totalRows > 14
  const cell = `border border-black px-1 ${dense ? "py-0 leading-[1.2]" : "py-px leading-tight"}`

  return (
    <table className={`w-full border-collapse border border-black ${dense ? "text-[8px]" : "text-[9px]"}`}>
      <thead>
        <tr className="bg-gray-100 print:bg-gray-100">
          <th className={`${cell} text-left font-bold w-[31%]`}>ITEM</th>
          <th className={`${cell} text-left font-bold w-[25%]`}>BATCH NO.</th>
          <th className={`${cell} text-center font-bold w-[18%]`}>QTY</th>
          <th className={`${cell} text-right font-bold w-[26%]`}>PCS</th>
        </tr>
      </thead>
      <tbody>
        {groups.map((g) =>
          g.lines.map((l, idx) => (
            <tr key={`${g.item}-${g.pcsPerUnit}-${idx}`}>
              {idx === 0 && (
                <td rowSpan={g.lines.length} className={`${cell} align-top`}>
                  <div className="font-bold uppercase">{g.label}</div>
                  <div>(1 {g.unit} = {fmt(g.pcsPerUnit)} PCS)</div>
                  {g.lines.length > 1 && (
                    <div className="font-bold">
                      = {fmt(g.totalQty)} {g.unit} / {fmt(g.totalPcs)}
                    </div>
                  )}
                </td>
              )}
              <td className={`${cell} uppercase whitespace-nowrap`}>{l.batchNo || "-"}</td>
              <td className={`${cell} text-center whitespace-nowrap`}>
                {fmt(l.qty)} {g.unit}
              </td>
              <td className={`${cell} text-right tabular-nums`}>{fmt(l.qty * g.pcsPerUnit)}</td>
            </tr>
          ))
        )}
        {totals.bottlePcs > 0 && (
          <tr className="font-black">
            <td colSpan={2} className={`${cell} text-right`}>TOTAL BOTTLE</td>
            <td className={`${cell} text-center whitespace-nowrap`}>{fmt(totals.bottleUnits)} BAG</td>
            <td className={`${cell} text-right tabular-nums`}>{fmt(totals.bottlePcs)}</td>
          </tr>
        )}
        {totals.capPcs > 0 && (
          <tr className="font-black">
            <td colSpan={2} className={`${cell} text-right`}>TOTAL CAP</td>
            <td className={`${cell} text-center whitespace-nowrap`}>{fmt(totals.capUnits)} BOX</td>
            <td className={`${cell} text-right tabular-nums`}>{fmt(totals.capPcs)}</td>
          </tr>
        )}
      </tbody>
    </table>
  )
}

/** Long Batch No. / Quantity Received text prints smaller so it does not push the form to a 2nd page. */
function longTextClass(text: string | null | undefined): string {
  const len = (text || "").length
  if (len > 160) return "print:text-[8px] print:leading-tight"
  return len > 70 ? "print:text-[9px] print:leading-tight" : ""
}

export function MaintenanceRMIRWReportClient({ currentUserName }: { currentUserName: string }) {
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [year, setYear] = useState(new Date().getFullYear())
  const [records, setRecords] = useState<RMIRWRecord[]>([])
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
      const res = await getRMIRWRecords(month, year)
      if (!active) return
      if (res.success) setRecords((res.data as RMIRWRecord[]) || [])
      setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [month, year, reloadTick])

  function handlePrint(singleRecord?: { id: string; date?: string | Date; batchNo?: string }) {
    const prevTitle = document.title
    const title = singleRecord
      ? `SGMP-15-RMIR(W) - ${singleRecord.batchNo || ""} - ${formatDateMYT(singleRecord.date)}`
      : `RAW MATERIAL INSPECTION REPORT (WAREHOUSE) ${monthNames[month - 1].toUpperCase()} ${year}`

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
    const res = await verifyRMIRWRecord(verifyingRecordId, currentUserName, signature, selectedDate)
    if (res.success) {
      setVerifyingRecordId(null)
      setLoading(true)
      setReloadTick((t) => t + 1)
    } else {
      alert(res.error || "Failed to verify record.")
    }
  }

  function startEditCheckedDate(record: RMIRWRecord) {
    setEditingDateRecordId(record.id)
    setEditingDateValue(toDateInputValue(record.verifiedAt))
  }

  async function saveCheckedDate(recordId: string) {
    if (!editingDateValue) return
    setSavingDate(true)
    const res = await updateRMIRWVerifiedAt(recordId, editingDateValue)
    setSavingDate(false)
    if (res.success) {
      setRecords((prev) =>
        prev.map((r) => (r.id === recordId ? { ...r, verifiedAt: res.data?.verifiedAt ?? editingDateValue } : r))
      )
      setEditingDateRecordId(null)
    } else {
      alert(res.error || "Failed to update checked date.")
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
                Raw Material Inspection Report (Warehouse)
              </h1>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                SGMP/15/RMIR (W) • Logistics &amp; Warehouse
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-end">
          <div className="flex items-center bg-slate-50 p-2 rounded-xl border border-slate-200">
            <Calendar className="w-4 h-4 text-slate-500 ml-2 mr-3" />
            <select
              value={month}
              onChange={(e) => {
                setLoading(true)
                setMonth(Number(e.target.value))
              }}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer text-slate-800"
            >
              {monthNames.map((m, i) => (
                <option key={i} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <span className="text-slate-300 mx-2">|</span>
            <select
              value={year}
              onChange={(e) => {
                setLoading(true)
                setYear(Number(e.target.value))
              }}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer pr-2 text-slate-800"
            >
              {[year - 1, year, year + 1].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <Link
            href="/forms/maintenance/rmir-w"
            className="inline-flex items-center px-4 py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl font-black uppercase tracking-wider text-xs transition-colors"
          >
            <Plus className="w-4 h-4 mr-1.5" /> New Form
          </Link>

          <GmpExcelExportButton formType="rmir-w" month={month} year={year} />

          <button
            onClick={() => handlePrint()}
            disabled={records.length === 0}
            className="flex items-center px-5 py-3 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-black uppercase tracking-wider text-sm transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer className="w-4 h-4 mr-2" /> Print All PDF
          </button>
        </div>
      </div>

      {/* Loading / Empty States */}
      {loading ? (
        <div className="text-center py-20 text-slate-500 font-bold animate-pulse uppercase tracking-widest print:hidden">
          Loading Raw Material Inspection Records...
        </div>
      ) : records.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 shadow-sm print:hidden">
          <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <FileSpreadsheet className="w-8 h-8 text-slate-300" />
          </div>
          <h3 className="text-xl font-black text-slate-900 uppercase tracking-tight mb-2">
            No Records Found
          </h3>
          <p className="text-slate-500 font-medium mb-6">
            There are no Raw Material Inspection Reports (Warehouse) submitted for {monthNames[month - 1]} {year}.
          </p>
          <Link
            href="/forms/maintenance/rmir-w"
            className="inline-flex items-center px-5 py-2.5 bg-amber-700 hover:bg-amber-800 text-white rounded-xl font-black uppercase tracking-wider text-xs transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Create RMIR(W) Record
          </Link>
        </div>
      ) : (
        <div ref={printRef} className="print-layout space-y-10 print:space-y-0">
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
              .rmirw-print-page {
                break-after: page !important;
                page-break-after: always !important;
                break-inside: avoid !important;
                page-break-inside: avoid !important;
                width: 100% !important;
                max-width: none !important;
                margin: 0 !important;
                padding: 10mm 12mm !important;
                box-shadow: none !important;
                border: none !important;
                border-radius: 0 !important;
                height: 296mm !important;
                display: flex !important;
                flex-direction: column !important;
              }
              .rmirw-print-page:last-of-type {
                break-after: auto !important;
                page-break-after: auto !important;
              }
              .rmirw-single-print-page {
                break-after: auto !important;
                page-break-after: auto !important;
                break-inside: avoid !important;
                page-break-inside: avoid !important;
                width: 100% !important;
                max-width: none !important;
                margin: 0 !important;
                padding: 10mm 12mm !important;
                box-shadow: none !important;
                border: none !important;
                border-radius: 0 !important;
                height: 296mm !important;
                display: flex !important;
                flex-direction: column !important;
              }
            }
          `}</style>

          {records.map((record) => {
            const isVerified = Boolean(record.verifiedBy || record.verifiedSignature)
            const hideInPrint = printingRecordId !== null && printingRecordId !== record.id
            const isSingleTarget = printingRecordId === record.id
            const integrity = Array.isArray(record.packagingIntegrity) ? record.packagingIntegrity : []
            const receivedLines = sanitizeRmirwLines(record.receivedLines)
            const hasOthers = Boolean(record.packagingOthers && record.packagingOthers.trim())

            return (
              <div
                key={record.id}
                className={`${
                  hideInPrint
                    ? "print:hidden"
                    : isSingleTarget
                    ? "rmirw-single-print-page"
                    : "rmirw-print-page"
                } bg-white p-8 sm:p-10 shadow-sm border border-slate-200 rounded-2xl print:rounded-none max-w-[210mm] mx-auto text-black font-sans`}
              >
                {/* Screen-only Status & Action Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-200 print:hidden">
                  <div className="flex items-center gap-2">
                    {isVerified ? (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black">
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Supervisor Checked ({record.verifiedBy})
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-black">
                        <Clock className="w-3.5 h-3.5 mr-1.5" /> Pending Supervisor Verification
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    {!isVerified && (
                      <button
                        type="button"
                        onClick={() => setVerifyingRecordId(record.id)}
                        className="inline-flex items-center px-3 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs"
                      >
                        Sign &amp; Check
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePrint(record)}
                      className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs"
                    >
                      <Printer className="w-3.5 h-3.5 mr-1.5" /> Print PDF
                    </button>
                  </div>
                </div>

                {/* Official SGMP/15/RMIR (W) Header matching template */}
                <table className="w-full border-collapse border border-black text-[10px] mb-5">
                  <tbody>
                    <tr>
                      <td className="border border-black p-2.5 text-center w-[28%] align-middle" rowSpan={4}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src="/assets/BubblesO2_Logo.png"
                          alt="Bubbles O2 Logo"
                          className="h-10 mx-auto object-contain"
                        />
                      </td>
                      <td className="border border-black px-2.5 py-1.5 font-bold w-[36%] align-top leading-snug" rowSpan={4}>
                        <div className="text-[11px] font-black uppercase">BUBBLES O2 SDN BHD</div>
                        <div className="font-normal text-[9.5px] mt-0.5 leading-tight">
                          KOMPLEKS AL AMMAR<br />
                          KG KANCHONG<br />
                          71200, RANTAU<br />
                          NEGERI SEMBILAN
                        </div>
                      </td>
                      <td className="border border-black px-2 py-0.5 font-semibold w-[16%]">Rec. No</td>
                      <td className="border border-black px-2 py-0.5 w-[20%]">: SGMP/15/RMIR (W)</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-0.5 font-semibold">Issue No</td>
                      <td className="border border-black px-2 py-0.5">: 1/10/2022</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-0.5 font-semibold">Rev No</td>
                      <td className="border border-black px-2 py-0.5">: 2</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-0.5 font-semibold">Effective date</td>
                      <td className="border border-black px-2 py-0.5">: 1/12/2026</td>
                    </tr>
                  </tbody>
                </table>

                {/* Document Title */}
                <h2 className="text-center font-black text-sm tracking-wide uppercase mb-6">
                  RAW MATERIAL INSPECTION REPORT (WAREHOUSE)
                </h2>

                {/* Body Fields — Structured to match official PDF template */}
                <div className="space-y-3.5 print:space-y-0 print:flex-1 print:min-h-0 print:flex print:flex-col print:justify-between print:gap-1 text-[10.5px] leading-snug">
                  {/* DATE */}
                  <div className="grid grid-cols-2 gap-8">
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[155px]">DATE :</span>
                      <span className="flex-1 border-b border-black pb-0.5 font-medium">
                        {formatDateMYT(record.date)}
                      </span>
                    </div>
                    <div />
                  </div>

                  {/* NAME OF ITEM | BATCH NO. */}
                  <div className="grid grid-cols-2 gap-8">
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[155px]">NAME OF ITEM</span>
                      <span>:</span>
                      <span className="flex-1 border-b border-black pb-0.5 font-medium uppercase">
                        {record.itemName}
                      </span>
                    </div>
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[130px]">BATCH NO.</span>
                      <span>:</span>
                      <span className={`flex-1 border-b border-black pb-0.5 font-medium uppercase ${longTextClass(record.batchNo)}`}>
                        {record.batchNo}
                      </span>
                    </div>
                  </div>

                  {/* PURCHASE ORDER NO. | DO NO. (stored as invoiceNo) */}
                  <div className="grid grid-cols-2 gap-8">
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[155px]">PURCHASE ORDER NO.</span>
                      <span>:</span>
                      <span className="flex-1 border-b border-black pb-0.5 font-medium uppercase">
                        {record.purchaseOrderNo || ""}
                      </span>
                    </div>
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[130px]">DO NO.</span>
                      <span>:</span>
                      <span className="flex-1 border-b border-black pb-0.5 font-medium uppercase">
                        {record.invoiceNo || ""}
                      </span>
                    </div>
                  </div>

                  {/* DATE OF RECEIVED | QUANTITY RECEIVED */}
                  <div className="grid grid-cols-2 gap-8">
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[155px]">DATE OF RECEIVED</span>
                      <span>:</span>
                      <span className="flex-1 border-b border-black pb-0.5 font-medium">
                        {formatDateMYT(record.dateReceived)}
                      </span>
                    </div>
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[130px]">QUANTITY RECEIVED</span>
                      <span>:</span>
                      <span className={`flex-1 border-b border-black pb-0.5 font-medium ${longTextClass(record.quantityReceived)}`}>
                        {record.quantityReceived}
                      </span>
                    </div>
                  </div>

                  {/* LABELS ON ALL PACKAGING | QUANTITY BALANCE */}
                  <div className="grid grid-cols-2 gap-8 pt-1">
                    <div className="flex items-start gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[155px] pt-1">
                        LABELS ON ALL PACKAGING
                      </span>
                      <span className="pt-1">:</span>
                      <div className="flex-1">
                        <div className="grid grid-cols-[95px_85px] items-center">
                          <span className="uppercase py-1">PRESENT</span>
                          <TickBox checked={record.labelsOnPackaging === "PRESENT"} />
                        </div>
                        <div className="grid grid-cols-[95px_85px] items-center -mt-px">
                          <span className="uppercase py-1">NOT PRESENT</span>
                          <TickBox checked={record.labelsOnPackaging === "NOT_PRESENT"} />
                        </div>
                      </div>
                    </div>
                    <div className="flex items-start gap-2 pt-1">
                      <span className="font-semibold uppercase whitespace-nowrap w-[130px]">QUANTITY BALANCE</span>
                      <span>:</span>
                      <span className="flex-1 border-b border-black pb-0.5 font-medium min-h-[18px]">
                        {record.quantityBalance || ""}
                      </span>
                    </div>
                  </div>

                  {/* CONDITION OF PACKAGING */}
                  <div className="flex items-start gap-2 pt-1">
                    <span className="font-semibold uppercase whitespace-nowrap w-[155px] pt-1">
                      CONDITION OF PACKAGING
                    </span>
                    <span className="pt-1">:</span>
                    <div className="flex-1 space-y-2.5">
                      <div className="flex items-start gap-5">
                        <div className="shrink-0 space-y-2.5">
                          {/* Clean / Not Clean */}
                          <div>
                            <div className="grid grid-cols-[115px_85px] items-center">
                              <span className="uppercase py-1">CLEAN</span>
                              <TickBox checked={record.packagingCleanliness === "CLEAN"} />
                            </div>
                            <div className="grid grid-cols-[115px_85px] items-center -mt-px">
                              <span className="uppercase py-1">NOT CLEAN</span>
                              <TickBox checked={record.packagingCleanliness === "NOT_CLEAN"} />
                            </div>
                          </div>

                          {/* Seal & Physical Integrity */}
                          <div>
                            <div className="grid grid-cols-[115px_85px] items-center">
                              <span className="uppercase py-1">PROPERLY SEALED</span>
                              <TickBox checked={integrity.includes("PROPERLY_SEALED")} />
                            </div>
                            <div className="grid grid-cols-[115px_85px] items-center -mt-px">
                              <span className="uppercase py-1">SEAL BROKEN</span>
                              <TickBox checked={integrity.includes("SEAL_BROKEN")} />
                            </div>
                            <div className="grid grid-cols-[115px_85px] items-center -mt-px">
                              <span className="uppercase py-1">SPILLAGE</span>
                              <TickBox checked={integrity.includes("SPILLAGE")} />
                            </div>
                            <div className="grid grid-cols-[115px_85px] items-center -mt-px">
                              <span className="uppercase py-1">DAMAGED</span>
                              <TickBox checked={integrity.includes("DAMAGED")} />
                            </div>
                          </div>
                        </div>

                        {/* Quantity breakdown (bottle / cap) beside the tick boxes */}
                        {receivedLines.length > 0 && (
                          <div className="flex-1 min-w-0">
                            <RmirwBreakdownTable lines={receivedLines} />
                          </div>
                        )}
                      </div>

                      {/* Others (Please Mention) */}
                      <div>
                        <div className="grid grid-cols-[115px_1fr] max-w-[360px] items-center">
                          <span className="uppercase py-1">OTHERS :</span>
                          <div className="border border-black h-6 w-[85px] flex items-center justify-center font-bold text-xs">
                            {hasOthers ? "✓" : ""}
                          </div>
                        </div>
                        <div className="grid grid-cols-[115px_1fr] max-w-[420px] items-center -mt-px">
                          <span className="uppercase py-1">(PLEASE MENTION)</span>
                          <div className="border border-black min-h-[24px] px-2 py-0.5 text-[10px] font-medium flex items-center">
                            {record.packagingOthers || ""}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* TRANSPORTER NAME */}
                  <div className="grid grid-cols-2 gap-8 pt-2">
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[155px]">TRANSPORTER NAME</span>
                      <span>:</span>
                      <span className="flex-1 border-b border-black pb-0.5 font-medium uppercase">
                        {record.transporterName || ""}
                      </span>
                    </div>
                    <div />
                  </div>

                  {/* COA RECEIVED */}
                  <div className="flex items-start gap-2">
                    <span className="font-semibold uppercase whitespace-nowrap w-[155px] pt-1">COA RECEIVED</span>
                    <span className="pt-1">:</span>
                    <div>
                      <div className="grid grid-cols-[95px_85px] items-center">
                        <span className="uppercase py-1">YES</span>
                        <TickBox checked={record.coaReceived === true} />
                      </div>
                      <div className="grid grid-cols-[95px_85px] items-center -mt-px">
                        <span className="uppercase py-1">NO</span>
                        <TickBox checked={record.coaReceived === false} />
                      </div>
                    </div>
                  </div>

                  {/* MSDS RECEIVED */}
                  <div className="flex items-start gap-2">
                    <span className="font-semibold uppercase whitespace-nowrap w-[155px] pt-1">MSDS RECEIVED</span>
                    <span className="pt-1">:</span>
                    <div>
                      <div className="grid grid-cols-[95px_85px] items-center">
                        <span className="uppercase py-1">YES</span>
                        <TickBox checked={record.msdsReceived === true} />
                      </div>
                      <div className="grid grid-cols-[95px_85px] items-center -mt-px">
                        <span className="uppercase py-1">NO</span>
                        <TickBox checked={record.msdsReceived === false} />
                      </div>
                    </div>
                  </div>

                  {/* SUPPLIER'S NAME */}
                  <div className="flex items-center gap-2 pt-2">
                    <span className="font-semibold uppercase whitespace-nowrap w-[155px]">SUPPLIER&apos;S NAME</span>
                    <span>:</span>
                    <div className="flex-1 border border-black min-h-[26px] px-2.5 py-1 font-semibold uppercase max-w-[440px]">
                      {record.supplierName}
                    </div>
                  </div>

                  {/* SUPPLIER'S ADDRESS */}
                  <div className="flex items-start gap-2">
                    <span className="font-semibold uppercase whitespace-nowrap w-[155px] pt-1">
                      SUPPLIER&apos;S ADDRESS
                    </span>
                    <span className="pt-1">:</span>
                    <div className="flex-1 border border-black min-h-[64px] print:min-h-[48px] px-2.5 py-1.5 whitespace-pre-wrap max-w-[440px]">
                      {record.supplierAddress || ""}
                    </div>
                  </div>

                  {/* TO BE STORED AT */}
                  <div className="grid grid-cols-2 gap-8 pt-2">
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[155px]">TO BE STORED AT</span>
                      <span>:</span>
                      <span className="flex-1 border-b border-black pb-0.5 font-medium uppercase">
                        {record.toBeStoredAt || ""}
                      </span>
                    </div>
                    <div />
                  </div>

                  {/* TYPE OF PACKING */}
                  <div className="grid grid-cols-2 gap-8">
                    <div className="flex items-end gap-2">
                      <span className="font-semibold uppercase whitespace-nowrap w-[155px]">TYPE OF PACKING</span>
                      <span>:</span>
                      <span className="flex-1 border-b border-black pb-0.5 font-medium uppercase">
                        {record.typeOfPacking || ""}
                      </span>
                    </div>
                    <div />
                  </div>

                  {/* PREPARED BY | CHECKED BY */}
                  <div className="grid grid-cols-2 gap-10 pt-6 print:pt-4">
                    {/* Prepared By */}
                    <div className="space-y-1">
                      <div className="flex items-end gap-2">
                        <span className="font-semibold uppercase whitespace-nowrap">PREPARED BY :</span>
                        <div className="flex-1 border-b border-black min-h-[38px] flex flex-col items-center justify-end pb-0.5">
                          {record.preparedSignature && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={record.preparedSignature}
                              alt="Prepared By Signature"
                              className="h-9 object-contain"
                            />
                          )}
                        </div>
                      </div>
                      <div className="pl-[95px] text-[9.5px] text-gray-800 flex items-center justify-between">
                        <span className="font-bold uppercase">{record.preparedBy}</span>
                        <span>{formatDateMYT(record.date)}</span>
                      </div>
                    </div>

                    {/* Checked By */}
                    <div className="space-y-1">
                      <div className="flex items-end gap-2">
                        <span className="font-semibold uppercase whitespace-nowrap">CHECKED BY :</span>
                        <div className="flex-1 border-b border-black min-h-[38px] flex flex-col items-center justify-end pb-0.5">
                          {record.verifiedSignature ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={record.verifiedSignature}
                              alt="Checked By Signature"
                              className="h-9 object-contain"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setVerifyingRecordId(record.id)}
                              className="print:hidden mb-1 px-2.5 py-1 bg-amber-700 hover:bg-amber-800 text-white rounded-md text-[10px] font-bold uppercase tracking-wider transition-colors"
                            >
                              Sign &amp; Check
                            </button>
                          )}
                        </div>
                      </div>

                      {isVerified ? (
                        <div className="pl-[88px] text-[9.5px] text-gray-800 flex flex-wrap items-center justify-between gap-1">
                          <span className="font-bold uppercase">{record.verifiedBy || ""}</span>
                          {editingDateRecordId === record.id ? (
                            <>
                              <span className="hidden print:inline">
                                {formatDateMYT(editingDateValue || record.verifiedAt)}
                              </span>
                              <div className="inline-flex items-center gap-1 print:hidden">
                                <input
                                  type="date"
                                  value={editingDateValue}
                                  onChange={(e) => setEditingDateValue(e.target.value)}
                                  disabled={savingDate}
                                  className="px-1.5 py-0.5 border border-amber-600 rounded text-[10px] font-bold bg-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => saveCheckedDate(record.id)}
                                  disabled={savingDate || !editingDateValue}
                                  className="inline-flex items-center px-1.5 py-0.5 bg-amber-700 text-white rounded text-[10px] font-bold"
                                >
                                  <Check className="w-3 h-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingDateRecordId(null)}
                                  disabled={savingDate}
                                  className="inline-flex items-center p-0.5 bg-slate-100 text-slate-700 rounded"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            </>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <span>{formatDateMYT(record.verifiedAt)}</span>
                              <button
                                type="button"
                                onClick={() => startEditCheckedDate(record)}
                                title="Edit Checked Date"
                                className="print:hidden inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[9px] font-bold"
                              >
                                <Pencil className="w-2.5 h-2.5" /> Edit Date
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="pl-[88px] text-[9.5px] text-gray-400 italic print:hidden">
                          Awaiting supervisor check
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Supervisor Signature Modal */}
      <GenericSignatureModal
        isOpen={Boolean(verifyingRecordId)}
        onClose={() => setVerifyingRecordId(null)}
        onConfirm={handleVerify}
        userName={currentUserName}
        role="Warehouse / GMP Supervisor"
        title="Verify Raw Material Inspection Report (Warehouse)"
        description="By signing, you confirm that you have checked the raw material receipt details, packaging condition, COA/MSDS status, and storage assignment for SGMP/15/RMIR(W)."
        allowDateEdit
        dateLabel="Checked Date"
      />
    </div>
  )
}
