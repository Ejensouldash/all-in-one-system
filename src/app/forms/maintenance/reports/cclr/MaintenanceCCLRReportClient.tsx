"use client"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import {
  Printer,
  Calendar,
  Search,
  ChevronLeft,
  FlaskConical,
  Plus,
  Trash2,
  Loader2,
  CheckCircle2,
  Clock,
  Pencil,
  Check,
  X,
} from "lucide-react"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import { CCLR_DOC_META, type CCLRSubmissionDoc } from "../../cclr/types"
import {
  deleteCCLRSubmission,
  getCCLRSubmissions,
  updateCCLRVerifiedAt,
  verifyCCLRSubmission,
} from "../../cclr/actions"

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

export function MaintenanceCCLRReportClient({
  currentUserName,
}: {
  currentUserName: string
}) {
  const currentYear = new Date().getFullYear()
  const [month, setMonth] = useState<string>("ALL")
  const [year, setYear] = useState<string>(String(currentYear))
  const [searchTerm, setSearchTerm] = useState("")
  const [submissions, setSubmissions] = useState<CCLRSubmissionDoc[]>([])
  const [loading, setLoading] = useState(true)
  const [reloadTick, setReloadTick] = useState(0)

  const [verifyingDocId, setVerifyingDocId] = useState<string | null>(null)
  const [printingDocId, setPrintingDocId] = useState<string | null>(null)
  const [editingDateDocId, setEditingDateDocId] = useState<string | null>(null)
  const [editingDateValue, setEditingDateValue] = useState<string>("")
  const [savingDate, setSavingDate] = useState(false)
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null)

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ]

  useEffect(() => {
    let active = true
    ;(async () => {
      const m = month !== "ALL" ? Number(month) : undefined
      const y = year !== "ALL" ? Number(year) : undefined
      const res = await getCCLRSubmissions(m, y)
      if (!active) return
      if (res.success) {
        setSubmissions(res.data || [])
      }
      setLoading(false)
    })()
    return () => {
      active = false
    }
  }, [month, year, reloadTick])

  const filteredSubmissions = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    if (!q) return submissions
    return submissions.filter((doc) => {
      const matchMeta = [doc.title, doc.preparedBy, doc.verifiedBy]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
      if (matchMeta) return true
      return doc.items.some((item) =>
        [
          item.chemicalName,
          item.hazardClassification,
          item.useInstruction,
          item.storageLocation,
          item.responsiblePerson,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q))
      )
    })
  }, [submissions, searchTerm])

  function handlePrint(singleDoc?: CCLRSubmissionDoc) {
    const prevTitle = document.title
    const periodLabel =
      month !== "ALL" && year !== "ALL"
        ? `${monthNames[Number(month) - 1].toUpperCase()} ${year}`
        : year !== "ALL"
          ? year
          : "ALL"
    const title = singleDoc
      ? `${CCLR_DOC_META.recNo} - ${formatDateMYT(singleDoc.date)}`
      : `${CCLR_DOC_META.recNo} - ${CCLR_DOC_META.title} (${periodLabel})`

    setPrintingDocId(singleDoc ? singleDoc.id : null)

    const cleanup = () => {
      document.title = prevTitle
      setPrintingDocId(null)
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
    if (!verifyingDocId) return
    const res = await verifyCCLRSubmission(verifyingDocId, currentUserName, signature, selectedDate)
    if (res.success) {
      setVerifyingDocId(null)
      setLoading(true)
      setReloadTick((t) => t + 1)
    } else {
      alert(res.error || "Failed to verify record.")
    }
  }

  function startEditVerifiedDate(doc: CCLRSubmissionDoc) {
    setEditingDateDocId(doc.id)
    setEditingDateValue(toDateInputValue(doc.verifiedAt))
  }

  async function saveVerifiedDate(docId: string) {
    if (!editingDateValue) return
    setSavingDate(true)
    const res = await updateCCLRVerifiedAt(docId, editingDateValue)
    setSavingDate(false)
    if (res.success) {
      setSubmissions((prev) =>
        prev.map((d) => (d.id === docId ? { ...d, verifiedAt: res.verifiedAt ?? editingDateValue } : d))
      )
      setEditingDateDocId(null)
    } else {
      alert(res.error || "Failed to update verification date.")
    }
  }

  async function handleDelete(doc: CCLRSubmissionDoc) {
    if (
      !confirm(
        `Delete this Chemical Control List submission (${doc.items.length} row(s))? This cannot be undone.`
      )
    ) {
      return
    }
    setDeletingDocId(doc.id)
    const res = await deleteCCLRSubmission(doc.id)
    setDeletingDocId(null)
    if (res.success) {
      setSubmissions((prev) => prev.filter((d) => d.id !== doc.id))
    } else {
      alert(res.error || "Failed to delete submission.")
    }
  }

  const exportMonth = month !== "ALL" ? Number(month) : undefined
  const exportYear = year !== "ALL" ? Number(year) : undefined

  return (
    <div className="max-w-7xl mx-auto">
      {/* Control Bar (Screen Only) */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6 mb-8 print:hidden flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            href="/forms/maintenance/reports"
            className="p-2 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors"
          >
            <ChevronLeft className="w-5 h-5 text-slate-700" />
          </Link>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-purple-100 rounded-xl flex items-center justify-center">
              <FlaskConical className="w-5 h-5 text-purple-700" />
            </div>
            <div>
              <h1 className="font-black uppercase tracking-tight text-xl text-slate-900">
                {CCLR_DOC_META.title}
              </h1>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                {CCLR_DOC_META.recNo} • Issue {CCLR_DOC_META.issueNo} • Rev {CCLR_DOC_META.revNo} • Effective {CCLR_DOC_META.effectiveDate}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full xl:w-auto justify-end">
          {/* Search */}
          <div className="relative flex-1 sm:flex-none sm:w-52">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search chemical, PIC..."
              className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500"
            />
          </div>

          {/* Month & Year Filter */}
          <div className="flex items-center bg-slate-50 p-2 rounded-xl border border-slate-200">
            <Calendar className="w-4 h-4 text-slate-500 ml-1.5 mr-2" />
            <select
              value={month}
              onChange={(e) => {
                setLoading(true)
                setMonth(e.target.value)
              }}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer text-slate-800"
            >
              <option value="ALL">All Months</option>
              {monthNames.map((m, i) => (
                <option key={i} value={String(i + 1)}>
                  {m}
                </option>
              ))}
            </select>
            <span className="text-slate-300 mx-2">|</span>
            <select
              value={year}
              onChange={(e) => {
                setLoading(true)
                setYear(e.target.value)
              }}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer pr-1.5 text-slate-800"
            >
              <option value="ALL">All Years</option>
              {[currentYear - 1, currentYear, currentYear + 1].map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <Link
            href="/forms/maintenance/cclr"
            className="inline-flex items-center px-3.5 py-2.5 bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 rounded-xl font-black uppercase tracking-wider text-xs transition-colors"
          >
            <Plus className="w-4 h-4 mr-1.5" /> New Form
          </Link>

          <GmpExcelExportButton
            formType="cclr"
            month={exportMonth}
            year={exportYear}
            search={searchTerm.trim() || undefined}
          />

          <button
            type="button"
            onClick={() => handlePrint()}
            disabled={filteredSubmissions.length === 0}
            className="flex items-center px-5 py-2.5 bg-purple-800 hover:bg-purple-900 text-white rounded-xl font-black uppercase tracking-wider text-xs transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer className="w-4 h-4 mr-2" /> Print All PDF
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
          .cclr-print-page {
            break-after: page !important;
            page-break-after: always !important;
            width: 100% !important;
            max-width: none !important;
            padding: 10mm !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
          }
          .cclr-print-page:last-of-type {
            break-after: auto !important;
            page-break-after: auto !important;
          }
          .cclr-single-print-page {
            break-after: auto !important;
            page-break-after: auto !important;
            width: 100% !important;
            max-width: none !important;
            padding: 10mm !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
            border-radius: 0 !important;
          }
          table.cclr-table {
            width: 100% !important;
            border-collapse: collapse !important;
          }
          table.cclr-table th,
          table.cclr-table td {
            font-size: 9px !important;
            padding: 4px 5px !important;
            line-height: 1.3 !important;
          }
          table.cclr-table thead {
            display: table-header-group;
          }
          table.cclr-table tr {
            break-inside: avoid;
            page-break-inside: avoid;
          }
        }
      `}</style>

      {loading ? (
        <div className="text-center py-20 text-slate-500 font-bold animate-pulse uppercase tracking-widest print:hidden">
          Loading Chemical Control List Records...
        </div>
      ) : filteredSubmissions.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 shadow-sm print:hidden">
          <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <FlaskConical className="w-8 h-8 text-slate-300" />
          </div>
          <h3 className="text-xl font-black text-slate-900 uppercase tracking-tight mb-2">
            No Records Found
          </h3>
          <p className="text-slate-500 font-medium mb-6">
            No Chemical Control List Record submissions match the selected filters.
          </p>
          <Link
            href="/forms/maintenance/cclr"
            className="inline-flex items-center px-5 py-2.5 bg-purple-800 hover:bg-purple-900 text-white rounded-xl font-black uppercase tracking-wider text-xs transition-colors shadow-sm"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Create New CCLR Form
          </Link>
        </div>
      ) : (
        <div className="space-y-10 print:space-y-0">
          {filteredSubmissions.map((doc) => {
            const isVerified = Boolean(doc.verifiedBy || doc.verifiedSignature)
            const hideInPrint = printingDocId !== null && printingDocId !== doc.id
            const isSingleTarget = printingDocId === doc.id
            const minRows = Math.max(doc.items.length, 6)
            const emptyFillerCount = Math.max(0, minRows - doc.items.length)

            return (
              <div
                key={doc.id}
                className={`${
                  hideInPrint
                    ? "print:hidden"
                    : isSingleTarget
                      ? "cclr-single-print-page"
                      : "cclr-print-page"
                } bg-white p-8 sm:p-10 rounded-2xl shadow-sm border border-slate-200 max-w-[210mm] mx-auto text-black font-sans overflow-x-auto print:overflow-visible`}
              >
                {/* Screen-only Status & Action Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-200 print:hidden">
                  <div className="flex items-center gap-2">
                    {isVerified ? (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black">
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> Supervisor Verified ({doc.verifiedBy})
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-black">
                        <Clock className="w-3.5 h-3.5 mr-1.5" /> Pending Supervisor Verification
                      </span>
                    )}
                    <span className="text-xs text-slate-500 font-semibold">
                      {doc.items.length} {doc.items.length === 1 ? "chemical" : "chemicals"}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isVerified && (
                      <button
                        type="button"
                        onClick={() => setVerifyingDocId(doc.id)}
                        className="inline-flex items-center px-3 py-1.5 rounded-lg bg-purple-800 hover:bg-purple-900 text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs"
                      >
                        Sign &amp; Verify
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handlePrint(doc)}
                      className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wider transition-colors shadow-xs"
                    >
                      <Printer className="w-3.5 h-3.5 mr-1.5" /> Print PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(doc)}
                      disabled={deletingDocId === doc.id}
                      title="Delete submission"
                      className="inline-flex items-center p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 transition-colors disabled:opacity-50"
                    >
                      {deletingDocId === doc.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Official Header Box matching initial SGMP/17/CCLR template */}
                <table className="w-full border-collapse border border-black text-[11px] mb-4 table-fixed">
                  <tbody>
                    <tr>
                      <td className="border border-black p-2.5 text-center w-[24%] align-middle" rowSpan={4}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src="/assets/BubblesO2_Logo.png"
                          alt="Bubbles O2 Logo"
                          className="h-11 mx-auto object-contain"
                        />
                      </td>
                      <td className="border border-black px-2.5 py-1 font-black text-xs uppercase w-[39%] align-middle">
                        BUBBLES O2 SDN BHD
                      </td>
                      <td className="border border-black px-2 py-0.5 font-semibold w-[20%]">Rec. No</td>
                      <td className="border border-black px-2 py-0.5 w-[17%]">: {CCLR_DOC_META.recNo}</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2.5 py-1 align-top text-[10px] leading-snug" rowSpan={3}>
                        KOMPLEKS AL AMMAR<br />
                        KG KANCHONG<br />
                        71200, RANTAU<br />
                        NEGERI SEMBILAN
                      </td>
                      <td className="border border-black px-2 py-0.5 font-semibold">Issue No</td>
                      <td className="border border-black px-2 py-0.5">: {CCLR_DOC_META.issueNo}</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-0.5 font-semibold">Rev No</td>
                      <td className="border border-black px-2 py-0.5">: {CCLR_DOC_META.revNo}</td>
                    </tr>
                    <tr>
                      <td className="border border-black px-2 py-0.5 font-semibold">Effective date</td>
                      <td className="border border-black px-2 py-0.5">: {CCLR_DOC_META.effectiveDate}</td>
                    </tr>
                  </tbody>
                </table>

                {/* Document Title (Left-aligned bold uppercase matching initial template) */}
                <h2 className="font-black text-sm tracking-wide uppercase mb-4">
                  {CCLR_DOC_META.title}
                </h2>

                {/* 7-Column Chemical Control List Table (DATE added between NO. and CHEMICAL NAME) */}
                <table className="cclr-table w-full border-collapse border border-black text-xs table-fixed mb-6">
                  <thead>
                    <tr className="text-left font-bold uppercase text-[10.5px] bg-white">
                      <th className="border border-black px-2 py-2 w-[5%] text-center align-top">NO.</th>
                      <th className="border border-black px-2 py-2 w-[11%] text-center align-top">DATE</th>
                      <th className="border border-black px-2.5 py-2 w-[17%] align-top">CHEMICAL NAME</th>
                      <th className="border border-black px-2.5 py-2 w-[16%] align-top">HAZARD CLASSIFICATION</th>
                      <th className="border border-black px-2.5 py-2 w-[23%] align-top">USE INSTRUCTION</th>
                      <th className="border border-black px-2.5 py-2 w-[15%] align-top">STORAGE LOCATION</th>
                      <th className="border border-black px-2.5 py-2 w-[13%] align-top">RESPONSIBLE PERSON</th>
                    </tr>
                  </thead>
                  <tbody>
                    {doc.items.map((item, idx) => (
                      <tr key={item.id} className="align-top">
                        <td className="border border-black px-2 py-2.5 text-center font-semibold">
                          {item.no ?? idx + 1}
                        </td>
                        <td className="border border-black px-2 py-2.5 text-center whitespace-nowrap">
                          {formatDateMYT(item.date)}
                        </td>
                        <td className="border border-black px-2.5 py-2.5 font-semibold break-words whitespace-pre-wrap">
                          {item.chemicalName}
                        </td>
                        <td className="border border-black px-2.5 py-2.5 break-words whitespace-pre-wrap">
                          {item.hazardClassification || ""}
                        </td>
                        <td className="border border-black px-2.5 py-2.5 break-words whitespace-pre-wrap leading-relaxed">
                          {item.useInstruction || ""}
                        </td>
                        <td className="border border-black px-2.5 py-2.5 break-words whitespace-pre-wrap">
                          {item.storageLocation || ""}
                        </td>
                        <td className="border border-black px-2.5 py-2.5 break-words whitespace-pre-wrap">
                          {item.responsiblePerson || ""}
                        </td>
                      </tr>
                    ))}

                    {Array.from({ length: emptyFillerCount }).map((_, idx) => (
                      <tr key={`empty-${idx}`} className="h-11">
                        <td className="border border-black px-2 py-2">&nbsp;</td>
                        <td className="border border-black px-2 py-2">&nbsp;</td>
                        <td className="border border-black px-2.5 py-2">&nbsp;</td>
                        <td className="border border-black px-2.5 py-2">&nbsp;</td>
                        <td className="border border-black px-2.5 py-2">&nbsp;</td>
                        <td className="border border-black px-2.5 py-2">&nbsp;</td>
                        <td className="border border-black px-2.5 py-2">&nbsp;</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                {/* Sign-off Table (Prepared By Staff & Verified By Supervisor) */}
                <table className="w-full border-collapse border border-black text-xs text-left">
                  <thead>
                    <tr className="bg-gray-100 print:bg-gray-100">
                      <th className="border border-black p-2 font-bold w-1/2 uppercase">Prepared By (Staff)</th>
                      <th className="border border-black p-2 font-bold w-1/2 uppercase">Verified By (Supervisor)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {/* Staff Sign-off */}
                      <td className="border border-black p-3 align-top space-y-1.5">
                        <p>
                          <span className="font-bold">Name:</span> {doc.preparedBy || "__________________________"}
                        </p>
                        <div className="flex items-center gap-2">
                          <span className="font-bold">Signature:</span>
                          {doc.performedSignature ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={doc.performedSignature}
                              alt="Staff Signature"
                              className="h-10 object-contain inline-block"
                            />
                          ) : (
                            <span>______________________</span>
                          )}
                        </div>
                        <p>
                          <span className="font-bold">Date:</span> {formatDateMYT(doc.createdAt || doc.date)}
                        </p>
                      </td>

                      {/* Supervisor Sign-off */}
                      <td className="border border-black p-3 align-top space-y-1.5">
                        {isVerified ? (
                          <>
                            <p>
                              <span className="font-bold">Name:</span> {doc.verifiedBy || "__________________________"}
                            </p>
                            <div className="flex items-center gap-2">
                              <span className="font-bold">Signature:</span>
                              {doc.verifiedSignature ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={doc.verifiedSignature}
                                  alt="Supervisor Signature"
                                  className="h-10 object-contain inline-block"
                                />
                              ) : (
                                <span>______________________</span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold">Date:</span>
                              {editingDateDocId === doc.id ? (
                                <>
                                  <span className="hidden print:inline">
                                    {formatDateMYT(editingDateValue || doc.verifiedAt)}
                                  </span>
                                  <div className="inline-flex items-center gap-1.5 print:hidden">
                                    <input
                                      type="date"
                                      value={editingDateValue}
                                      onChange={(e) => setEditingDateValue(e.target.value)}
                                      disabled={savingDate}
                                      className="px-2 py-0.5 border border-purple-600 rounded-md text-xs font-bold text-slate-900 bg-white outline-none"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => saveVerifiedDate(doc.id)}
                                      disabled={savingDate || !editingDateValue}
                                      className="inline-flex items-center px-2 py-1 bg-purple-700 hover:bg-purple-800 text-white rounded-md text-[11px] font-bold disabled:opacity-50"
                                    >
                                      <Check className="w-3.5 h-3.5 mr-0.5" />
                                      {savingDate ? "..." : "Save"}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setEditingDateDocId(null)}
                                      disabled={savingDate}
                                      className="inline-flex items-center p-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-md"
                                    >
                                      <X className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <span>{formatDateMYT(doc.verifiedAt)}</span>
                                  <button
                                    type="button"
                                    onClick={() => startEditVerifiedDate(doc)}
                                    title="Edit verification date"
                                    className="print:hidden inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 hover:bg-purple-100 text-purple-800 border border-purple-200 text-[10px] font-bold transition-colors"
                                  >
                                    <Pencil className="w-3 h-3" /> Edit Date
                                  </button>
                                </>
                              )}
                            </div>
                          </>
                        ) : (
                          <>
                            <p>
                              <span className="font-bold">Name:</span> __________________________
                            </p>
                            <div className="flex items-center justify-between">
                              <p>
                                <span className="font-bold">Signature:</span> ______________________
                              </p>
                              <button
                                type="button"
                                onClick={() => setVerifyingDocId(doc.id)}
                                className="print:hidden px-3 py-1 bg-purple-800 hover:bg-purple-900 text-white rounded-lg text-xs font-bold uppercase tracking-wider transition-colors shadow-sm"
                              >
                                Sign &amp; Verify
                              </button>
                            </div>
                            <p>
                              <span className="font-bold">Date:</span> _____________________
                            </p>
                          </>
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            )
          })}
        </div>
      )}

      {/* Supervisor Signature Modal */}
      <GenericSignatureModal
        isOpen={Boolean(verifyingDocId)}
        onClose={() => setVerifyingDocId(null)}
        onConfirm={handleVerify}
        userName={currentUserName}
        role="Production / GMP Supervisor"
        title="Verify Chemical Control List Record"
        description="By signing, you confirm that you have reviewed the chemical control list entries, hazard classifications, use instructions, storage locations, and responsible personnel for SGMP/17/CCLR."
        allowDateEdit
        dateLabel="Verification Date"
      />
    </div>
  )
}
