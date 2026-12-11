"use client"

import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import {
  Printer,
  Calendar,
  FileSpreadsheet,
  ChevronLeft,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ShieldCheck,
  X,
} from "lucide-react"
import { MaintenanceHeader } from "@/components/forms/MaintenanceHeader"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import { SignaturePadClient } from "@/components/ui/SignaturePadClient"
import { getCIPRecords, signCIPStage } from "../../cip/actions"
import {
  CIP_DOCUMENT_META,
  CIP_IMPORTANT_QC_NOTES,
  CIP_PARAMETER_FIELDS,
  createInitialCIPChecklist,
  createInitialCIPParameters,
  createInitialCIPQcVerification,
  type CIPChecklistItem,
  type CIPCleaningParameters,
  type CIPOverallQcResult,
  type CIPQcStatus,
  type CIPQcVerificationItem,
} from "../../cip/types"

function formatDate(d: string | Date | null | undefined) {
  if (!d) return ""
  return new Date(d).toLocaleDateString("en-GB")
}

type CIPRecordRow = {
  id: string
  date: string | Date
  equipment: string
  productionLine: string
  cleaningStartTime: string
  cleaningEndTime: string
  checklist: unknown
  parameters: unknown
  qcVerification: unknown
  overallQcResult?: string | null
  cleanedBy: string
  cleanedSignature?: string | null
  cleanedDate?: string | Date | null
  checkedBy?: string | null
  checkedSignature?: string | null
  checkedDate?: string | Date | null
  qcVerifiedBy?: string | null
  qcVerifiedSignature?: string | null
  qcVerifiedDate?: string | Date | null
  verifiedBy?: string | null
  verifiedSignature?: string | null
  verifiedAt?: string | Date | null
}

type SignModalState = {
  recordId: string
  stage: "CHECKED" | "APPROVED"
} | null

type QcModalState = {
  recordId: string
  qcVerification: CIPQcVerificationItem[]
  overallQcResult: CIPOverallQcResult
} | null

export function MaintenanceCIPReportClient({
  currentUserName,
}: {
  currentUserName: string
}) {
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [year, setYear] = useState(new Date().getFullYear())
  const [records, setRecords] = useState<CIPRecordRow[]>([])
  const [loading, setLoading] = useState(true)
  const [reloadKey, setReloadKey] = useState(0)
  const [signModal, setSignModal] = useState<SignModalState>(null)
  const [qcModal, setQcModal] = useState<QcModalState>(null)
  const [qcSignature, setQcSignature] = useState<string | null>(null)
  const [qcError, setQcError] = useState("")
  const [qcSubmitting, setQcSubmitting] = useState(false)
  const printRef = useRef<HTMLDivElement>(null)

  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ]

  useEffect(() => {
    let cancelled = false
    getCIPRecords(month, year).then((res) => {
      if (cancelled) return
      if (res.success) setRecords((res.data || []) as CIPRecordRow[])
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [month, year, reloadKey])

  function handleMonthChange(nextMonth: number) {
    setLoading(true)
    setMonth(nextMonth)
  }

  function handleYearChange(nextYear: number) {
    setLoading(true)
    setYear(nextYear)
  }

  function triggerReload() {
    setLoading(true)
    setReloadKey((k) => k + 1)
  }

  function handlePrint() {
    const title = `CIP CLEANING RECORD ${monthNames[month - 1].toUpperCase()} ${year}`
    document.title = title
    window.print()
    document.title = "All in One System"
  }

  async function handleConfirmSign(signature: string) {
    if (!signModal) return
    const res = await signCIPStage({
      id: signModal.recordId,
      stage: signModal.stage,
      signerName: currentUserName,
      signature,
    })
    if (res.success) {
      setSignModal(null)
      triggerReload()
    } else {
      alert(res.error || "Failed to save signature.")
    }
  }

  function openQcModal(record: CIPRecordRow) {
    const existingQc: CIPQcVerificationItem[] =
      Array.isArray(record.qcVerification) && record.qcVerification.length > 0
        ? (record.qcVerification as CIPQcVerificationItem[])
        : createInitialCIPQcVerification()
    setQcModal({
      recordId: record.id,
      qcVerification: existingQc.map((item) => ({ ...item })),
      overallQcResult:
        record.overallQcResult === "PASS" || record.overallQcResult === "FAIL"
          ? record.overallQcResult
          : "",
    })
    setQcSignature(null)
    setQcError("")
  }

  async function handleSubmitQcModal() {
    if (!qcModal) return
    const allPass = qcModal.qcVerification.every((q) => q.status === "PASS")
    if (qcModal.overallQcResult === "PASS" && !allPass) {
      setQcError("All 4 QC checks must be PASS before selecting PASS – APPROVED FOR PRODUCTION.")
      return
    }
    if (!qcSignature) {
      setQcError("Digital signature is required for Final QC Verification.")
      return
    }

    setQcSubmitting(true)
    setQcError("")
    const res = await signCIPStage({
      id: qcModal.recordId,
      stage: "QC_VERIFICATION",
      signerName: currentUserName,
      signature: qcSignature,
      qcVerification: qcModal.qcVerification,
      overallQcResult: qcModal.overallQcResult,
    })
    setQcSubmitting(false)

    if (res.success) {
      setQcModal(null)
      triggerReload()
    } else {
      setQcError(res.error || "Failed to save Final QC Verification.")
    }
  }

  return (
    <div className="max-w-7xl mx-auto">
      {/* Screen-only Header Controls */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6 mb-8 print:hidden flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            href="/forms/maintenance/reports"
            className="p-2 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors"
          >
            <ChevronLeft className="w-5 h-5 text-slate-700" />
          </Link>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-cyan-100 rounded-xl flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-cyan-800" />
            </div>
            <div>
              <h1 className="font-black uppercase tracking-tight text-xl text-slate-900">
                CIP Cleaning Record
              </h1>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-widest">
                {CIP_DOCUMENT_META.recNo} &bull; Production
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 w-full sm:w-auto">
          <div className="flex items-center bg-slate-50 p-2 rounded-xl border border-slate-200">
            <Calendar className="w-4 h-4 text-slate-500 ml-2 mr-3" />
            <select
              value={month}
              onChange={(e) => handleMonthChange(Number(e.target.value))}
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
              onChange={(e) => handleYearChange(Number(e.target.value))}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer pr-2 text-slate-800"
            >
              {[year - 1, year, year + 1].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handlePrint}
            disabled={records.length === 0}
            className="flex items-center px-5 py-3 bg-cyan-800 hover:bg-cyan-900 text-white rounded-xl font-black uppercase tracking-wider text-sm transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer className="w-4 h-4 mr-2" /> Print PDF
          </button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="text-center py-20 text-slate-500 font-bold animate-pulse uppercase tracking-widest print:hidden">
          Loading CIP Cleaning Records...
        </div>
      ) : records.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 shadow-sm print:hidden">
          <div className="w-20 h-20 bg-slate-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <FileSpreadsheet className="w-8 h-8 text-slate-300" />
          </div>
          <h3 className="text-xl font-black text-slate-900 uppercase tracking-tight mb-2">
            No Records Found
          </h3>
          <p className="text-slate-500 font-medium">
            There are no CIP Cleaning Records submitted for {monthNames[month - 1]} {year}.
          </p>
        </div>
      ) : (
        <div ref={printRef} className="print-layout space-y-10">
          {records.map((record) => {
            const checklist: CIPChecklistItem[] =
              Array.isArray(record.checklist) && record.checklist.length > 0
                ? record.checklist
                : createInitialCIPChecklist()
            const rawParams =
              record.parameters && typeof record.parameters === "object"
                ? (record.parameters as Partial<CIPCleaningParameters>)
                : null
            const params: CIPCleaningParameters = rawParams
              ? {
                  chemicalNames: rawParams.chemicalNames || ["", "", "", ""],
                  chemicalConcentrations: rawParams.chemicalConcentrations || ["", "", "", ""],
                  waterTemperatures: rawParams.waterTemperatures || ["", "", "", ""],
                  circulationTimes: rawParams.circulationTimes || ["", "", "", ""],
                }
              : createInitialCIPParameters()
            const qcList: CIPQcVerificationItem[] =
              Array.isArray(record.qcVerification) && record.qcVerification.length > 0
                ? (record.qcVerification as CIPQcVerificationItem[])
                : createInitialCIPQcVerification()

            const isApproved = Boolean(record.verifiedBy || record.verifiedSignature)

            return (
              <div
                key={record.id}
                className="print-page bg-white p-8 sm:p-12 shadow-sm border border-slate-200 rounded-2xl print:shadow-none print:border-none print:p-0 print:m-0 print:rounded-none overflow-x-auto print:overflow-visible"
              >
                {/* Official Header */}
                <MaintenanceHeader
                  title={CIP_DOCUMENT_META.title}
                  recNo={CIP_DOCUMENT_META.recNo}
                  issueNo={CIP_DOCUMENT_META.issueNo}
                  revNo={CIP_DOCUMENT_META.revNo}
                  effectiveDate={CIP_DOCUMENT_META.effectiveDate}
                />

                {/* Screen status pills */}
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4 print:hidden">
                  <div className="text-xs font-bold text-slate-600 uppercase">
                    Record Date: <span className="text-slate-900">{formatDate(record.date)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {record.overallQcResult === "PASS" && (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-black">
                        <ShieldCheck className="w-3.5 h-3.5 mr-1.5" /> PASS – APPROVED FOR PRODUCTION
                      </span>
                    )}
                    {record.overallQcResult === "FAIL" && (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-red-100 text-red-800 text-xs font-black">
                        <AlertTriangle className="w-3.5 h-3.5 mr-1.5" /> FAIL – HOLD / RE-CLEANING
                      </span>
                    )}
                    {isApproved ? (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-blue-100 text-blue-800 text-xs font-black">
                        <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" /> QA/QC Approved
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-3 py-1 rounded-full bg-amber-100 text-amber-800 text-xs font-black">
                        <Clock className="w-3.5 h-3.5 mr-1.5" /> Pending Final Approval
                      </span>
                    )}
                  </div>
                </div>

                {/* A. GENERAL INFORMATION */}
                <div className="mb-5">
                  <h3 className="font-bold text-xs uppercase text-black mb-2 font-sans">
                    A. GENERAL INFORMATION
                  </h3>
                  <table className="w-full max-w-xl text-xs border-collapse border border-black text-left">
                    <tbody>
                      <tr>
                        <td className="border border-black px-2.5 py-1.5 font-bold w-44 bg-gray-50">
                          Date
                        </td>
                        <td className="border border-black px-2.5 py-1.5 font-medium">
                          {formatDate(record.date)}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2.5 py-1.5 font-bold bg-gray-50">
                          Equipment
                        </td>
                        <td className="border border-black px-2.5 py-1.5 font-medium">
                          {record.equipment || "-"}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2.5 py-1.5 font-bold bg-gray-50">
                          Production Line
                        </td>
                        <td className="border border-black px-2.5 py-1.5 font-medium">
                          {record.productionLine || "-"}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2.5 py-1.5 font-bold bg-gray-50">
                          Cleaning Start Time
                        </td>
                        <td className="border border-black px-2.5 py-1.5 font-medium">
                          {record.cleaningStartTime || "-"}
                        </td>
                      </tr>
                      <tr>
                        <td className="border border-black px-2.5 py-1.5 font-bold bg-gray-50">
                          Cleaning End Time
                        </td>
                        <td className="border border-black px-2.5 py-1.5 font-medium">
                          {record.cleaningEndTime || "-"}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* B. CIP CLEANING CHECKLIST */}
                <div className="mb-5">
                  <h3 className="font-bold text-xs uppercase text-black mb-2 font-sans">
                    B. CIP CLEANING CHECKLIST
                  </h3>
                  <table className="w-full text-xs border-collapse border border-black text-left">
                    <thead>
                      <tr className="bg-gray-100 print:bg-gray-100 font-bold">
                        <th className="border border-black px-2 py-1.5 text-center w-12">No.</th>
                        <th className="border border-black px-2.5 py-1.5">Cleaning Activity</th>
                        <th className="border border-black px-2 py-1.5 text-center w-24">Done (✓)</th>
                        <th className="border border-black px-2.5 py-1.5 w-60">Remarks</th>
                      </tr>
                    </thead>
                    <tbody>
                      {checklist.map((item) => (
                        <tr key={item.no}>
                          <td className="border border-black px-2 py-1.5 text-center font-bold">
                            {item.no}
                          </td>
                          <td className="border border-black px-2.5 py-1.5">{item.activity}</td>
                          <td className="border border-black px-2 py-1.5 text-center font-bold text-sm">
                            {item.done ? "✓" : ""}
                          </td>
                          <td className="border border-black px-2.5 py-1.5">{item.remarks || ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* C. CLEANING PARAMETERS */}
                <div className="mb-5">
                  <h3 className="font-bold text-xs uppercase text-black mb-2 font-sans">
                    C. CLEANING PARAMETERS
                  </h3>
                  <table className="w-full text-xs border-collapse border border-black text-left">
                    <thead>
                      <tr className="bg-gray-100 print:bg-gray-100 font-bold">
                        <th className="border border-black px-2.5 py-1.5 w-52">Parameter</th>
                        <th colSpan={4} className="border border-black px-2.5 py-1.5 text-center">
                          Details
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {CIP_PARAMETER_FIELDS.map((field) => (
                        <tr key={field.key}>
                          <td className="border border-black px-2.5 py-1.5 font-bold bg-gray-50">
                            {field.label}
                          </td>
                          {[0, 1, 2, 3].map((colIdx) => (
                            <td
                              key={colIdx}
                              className="border border-black px-2.5 py-1.5 text-center w-1/5"
                            >
                              {params[field.key]?.[colIdx] || ""}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* D. FINAL QC VERIFICATION */}
                <div className="mb-5">
                  <h3 className="font-bold text-xs uppercase text-black mb-2 font-sans">
                    D. FINAL QC VERIFICATION
                  </h3>
                  <table className="w-full text-xs border-collapse border border-black text-left">
                    <thead>
                      <tr className="bg-gray-100 print:bg-gray-100 font-bold text-center">
                        <th className="border border-black px-2 py-1.5 w-12">No.</th>
                        <th className="border border-black px-2.5 py-1.5 text-left w-44">
                          QC Inspection
                        </th>
                        <th className="border border-black px-2.5 py-1.5 text-left w-52">
                          Acceptance Criteria
                        </th>
                        <th className="border border-black px-2.5 py-1.5">Actual Result</th>
                        <th className="border border-black px-2.5 py-1.5 w-36">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {qcList.map((item) => {
                        const statusDisplay =
                          item.status === "PASS"
                            ? "☑ Pass   ☐ Fail"
                            : item.status === "FAIL"
                              ? "☐ Pass   ☑ Fail"
                              : "☐ Pass   ☐ Fail"
                        return (
                          <tr key={item.no}>
                            <td className="border border-black px-2 py-1.5 text-center font-bold">
                              {item.no}
                            </td>
                            <td className="border border-black px-2.5 py-1.5 font-medium">
                              {item.inspection}
                            </td>
                            <td className="border border-black px-2.5 py-1.5">{item.criteria}</td>
                            <td className="border border-black px-2.5 py-1.5 text-center">
                              {item.actualResult || ""}
                            </td>
                            <td className="border border-black px-2.5 py-1.5 text-center font-bold whitespace-nowrap">
                              {statusDisplay}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>

                {/* E. FINAL APPROVAL */}
                <div className="mb-5">
                  <h3 className="font-bold text-xs uppercase text-black mb-2 font-sans">
                    E. FINAL APPROVAL
                  </h3>

                  <div className="mb-3 text-xs text-black font-sans space-y-1">
                    <p className="font-bold">Overall QC Result:</p>
                    <p className="font-medium">
                      {record.overallQcResult === "PASS" ? "☑" : "☐"} PASS – APPROVED FOR PRODUCTION
                    </p>
                    <p className="font-medium">
                      {record.overallQcResult === "FAIL" ? "☑" : "☐"} FAIL – HOLD / RE-CLEANING REQUIRED
                    </p>
                  </div>

                  <table className="w-full text-xs border-collapse border border-black text-left">
                    <thead>
                      <tr className="bg-gray-100 print:bg-gray-100 font-bold">
                        <th className="border border-black px-2.5 py-1.5 w-1/3">Responsibility</th>
                        <th className="border border-black px-2.5 py-1.5 w-5/12">Name / Signature</th>
                        <th className="border border-black px-2.5 py-1.5 w-1/4">Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {/* Row 1: Cleaned By (Operator) */}
                      <tr>
                        <td className="border border-black px-2.5 py-2 font-bold">
                          Cleaned By (Operator)
                        </td>
                        <td className="border border-black px-2.5 py-2">
                          <div className="flex items-center justify-between gap-3">
                            <span className="font-medium">{record.cleanedBy || "-"}</span>
                            {record.cleanedSignature && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={record.cleanedSignature}
                                alt="Operator Signature"
                                className="h-9 object-contain"
                              />
                            )}
                          </div>
                        </td>
                        <td className="border border-black px-2.5 py-2 text-center">
                          {formatDate(record.cleanedDate || record.date)}
                        </td>
                      </tr>

                      {/* Row 2: Checked By (Production Supervisor) */}
                      <tr>
                        <td className="border border-black px-2.5 py-2 font-bold">
                          Checked By (Production Supervisor)
                        </td>
                        <td className="border border-black px-2.5 py-2">
                          {record.checkedSignature ? (
                            <div className="flex items-center justify-between gap-3">
                              <span className="font-medium">{record.checkedBy || "-"}</span>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={record.checkedSignature}
                                alt="Supervisor Signature"
                                className="h-9 object-contain"
                              />
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-gray-400 print:hidden">Pending</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSignModal({ recordId: record.id, stage: "CHECKED" })
                                }
                                className="print:hidden px-3 py-1 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors"
                              >
                                Sign &amp; Check
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="border border-black px-2.5 py-2 text-center">
                          {formatDate(record.checkedDate)}
                        </td>
                      </tr>

                      {/* Row 3: Final QC Verification */}
                      <tr>
                        <td className="border border-black px-2.5 py-2 font-bold">
                          Final QC Verification
                        </td>
                        <td className="border border-black px-2.5 py-2">
                          {record.qcVerifiedSignature ? (
                            <div className="flex items-center justify-between gap-3">
                              <span className="font-medium">{record.qcVerifiedBy || "-"}</span>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={record.qcVerifiedSignature}
                                alt="QC Signature"
                                className="h-9 object-contain"
                              />
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-gray-400 print:hidden">Pending</span>
                              <button
                                type="button"
                                onClick={() => openQcModal(record)}
                                className="print:hidden px-3 py-1 bg-cyan-800 hover:bg-cyan-900 text-white rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors"
                              >
                                Record QC &amp; Sign
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="border border-black px-2.5 py-2 text-center">
                          {formatDate(record.qcVerifiedDate)}
                        </td>
                      </tr>

                      {/* Row 4: Approved By (QA/QC) */}
                      <tr>
                        <td className="border border-black px-2.5 py-2 font-bold">
                          Approved By (QA/QC)
                        </td>
                        <td className="border border-black px-2.5 py-2">
                          {record.verifiedSignature ? (
                            <div className="flex items-center justify-between gap-3">
                              <span className="font-medium">{record.verifiedBy || "-"}</span>
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={record.verifiedSignature}
                                alt="QA/QC Signature"
                                className="h-9 object-contain"
                              />
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-gray-400 print:hidden">Pending</span>
                              <button
                                type="button"
                                onClick={() =>
                                  setSignModal({ recordId: record.id, stage: "APPROVED" })
                                }
                                className="print:hidden px-3 py-1 bg-emerald-700 hover:bg-emerald-800 text-white rounded-lg text-[11px] font-bold uppercase tracking-wider transition-colors"
                              >
                                Sign &amp; Approve
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="border border-black px-2.5 py-2 text-center">
                          {formatDate(record.verifiedAt)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                {/* Important QC requirements */}
                <div className="text-[11px] text-black font-sans leading-snug pt-2 border-t border-gray-300">
                  <p className="font-bold mb-1">Important QC requirements:</p>
                  <ul className="list-disc pl-5 space-y-0.5">
                    {CIP_IMPORTANT_QC_NOTES.map((note) => (
                      <li key={note.label}>
                        <span className="font-bold">{note.label}:</span> {note.text}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Supervisor / QA Signature Modal */}
      <GenericSignatureModal
        isOpen={Boolean(signModal)}
        onClose={() => setSignModal(null)}
        onConfirm={handleConfirmSign}
        userName={currentUserName}
        role={
          signModal?.stage === "CHECKED"
            ? "Production Supervisor"
            : "QA/QC Approver"
        }
        title={
          signModal?.stage === "CHECKED"
            ? "Check CIP Cleaning Record (Supervisor)"
            : "Approve CIP Cleaning Record (QA/QC)"
        }
        description={
          signModal?.stage === "CHECKED"
            ? "Confirm that CIP cleaning steps and chemical parameters were executed properly."
            : "Confirm that all CIP checks and QC verifications are complete and grant final QA/QC approval."
        }
      />

      {/* Final QC Verification Modal */}
      {qcModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 print:hidden overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl overflow-hidden my-8">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="font-black uppercase tracking-wider text-sm">
                  Final QC Verification &amp; Sign-Off
                </h3>
                <p className="text-xs text-slate-400">
                  Record actual QC inspection readings and sign off Section D &amp; E.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQcModal(null)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
              {qcError && (
                <div className="bg-red-50 text-red-800 p-3 rounded-xl border border-red-200 text-xs font-bold">
                  {qcError}
                </div>
              )}

              <div className="overflow-x-auto rounded-xl border border-gray-200">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 border-b border-gray-200">
                    <tr>
                      <th className="px-3 py-2 font-black uppercase text-slate-600">QC Inspection</th>
                      <th className="px-3 py-2 font-black uppercase text-slate-600">Criteria</th>
                      <th className="px-3 py-2 font-black uppercase text-slate-600">Actual Result</th>
                      <th className="px-3 py-2 font-black uppercase text-slate-600 text-center">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {qcModal.qcVerification.map((item, idx) => (
                      <tr key={item.no}>
                        <td className="px-3 py-2 font-bold text-slate-800">{item.inspection}</td>
                        <td className="px-3 py-2 text-slate-500">{item.criteria}</td>
                        <td className="p-1.5">
                          <input
                            type="text"
                            value={item.actualResult}
                            onChange={(e) => {
                              const val = e.target.value
                              setQcModal((prev) =>
                                prev
                                  ? {
                                      ...prev,
                                      qcVerification: prev.qcVerification.map((q, i) =>
                                        i === idx ? { ...q, actualResult: val } : q
                                      ),
                                    }
                                  : null
                              )
                            }}
                            placeholder="Reading..."
                            className="w-full px-2.5 py-1.5 rounded-lg border border-gray-200 text-xs font-medium"
                          />
                        </td>
                        <td className="px-2 py-1.5 text-center">
                          <div className="inline-flex items-center gap-1.5">
                            {(["PASS", "FAIL"] as const).map((statusVal) => {
                              const selected = item.status === statusVal
                              const nextStatus: CIPQcStatus = selected ? "" : statusVal
                              return (
                                <button
                                  key={statusVal}
                                  type="button"
                                  onClick={() => {
                                    setQcModal((prev) => {
                                      if (!prev) return null
                                      const updated = prev.qcVerification.map((q, i) =>
                                        i === idx ? { ...q, status: nextStatus } : q
                                      )
                                      const nextOverall =
                                        nextStatus === "FAIL" && prev.overallQcResult === "PASS"
                                          ? "FAIL"
                                          : prev.overallQcResult
                                      return {
                                        ...prev,
                                        qcVerification: updated,
                                        overallQcResult: nextOverall,
                                      }
                                    })
                                  }}
                                  className={`px-2.5 py-1 rounded-md text-[11px] font-black uppercase border ${
                                    selected
                                      ? statusVal === "PASS"
                                        ? "bg-emerald-600 border-emerald-600 text-white"
                                        : "bg-red-600 border-red-600 text-white"
                                      : "bg-white border-gray-300 text-gray-500"
                                  }`}
                                >
                                  {statusVal}
                                </button>
                              )
                            })}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="space-y-2">
                <label className="text-xs font-black uppercase tracking-wider text-gray-500">
                  Overall QC Result
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={!qcModal.qcVerification.every((q) => q.status === "PASS")}
                    onClick={() =>
                      setQcModal((prev) => (prev ? { ...prev, overallQcResult: "PASS" } : null))
                    }
                    className={`p-3 rounded-xl border-2 text-left text-xs font-black uppercase ${
                      qcModal.overallQcResult === "PASS"
                        ? "bg-emerald-50 border-emerald-600 text-emerald-900"
                        : "bg-white border-gray-200 text-gray-600 disabled:opacity-40"
                    }`}
                  >
                    PASS – APPROVED FOR PRODUCTION
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setQcModal((prev) => (prev ? { ...prev, overallQcResult: "FAIL" } : null))
                    }
                    className={`p-3 rounded-xl border-2 text-left text-xs font-black uppercase ${
                      qcModal.overallQcResult === "FAIL"
                        ? "bg-red-50 border-red-600 text-red-900"
                        : "bg-white border-gray-200 text-gray-600"
                    }`}
                  >
                    FAIL – HOLD / RE-CLEANING REQUIRED
                  </button>
                </div>
              </div>

              <SignaturePadClient
                onSave={setQcSignature}
                label={`Final QC Verification Signature (${currentUserName}) *`}
                autoLoadSaved={true}
              />

              <div className="flex items-center justify-end gap-3 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setQcModal(null)}
                  disabled={qcSubmitting}
                  className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-600 text-xs font-black uppercase tracking-wider"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSubmitQcModal}
                  disabled={qcSubmitting}
                  className="px-5 py-2.5 rounded-xl bg-cyan-800 hover:bg-cyan-900 text-white text-xs font-black uppercase tracking-wider shadow-sm disabled:opacity-50"
                >
                  {qcSubmitting ? "Saving..." : "Save QC & Sign"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
