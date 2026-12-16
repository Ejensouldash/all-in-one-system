"use client"

import { GmpRowEditButton, useGmpEditVersion } from "@/components/forms/gmp-report-edit/GmpReportEdit"

import { useState, useEffect, useRef } from "react"
import Link from "next/link"
import {
  Printer,
  Calendar,
  Activity,
  ChevronLeft,
  PenTool,
  CheckCircle2,
  Clock,
} from "lucide-react"
import { MaintenanceHeader } from "@/components/forms/MaintenanceHeader"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"
import {
  MER_DOC_META,
  MER_EQUIPMENTS,
  MER_LINES,
  type MerLine,
} from "../../mer/constants"
import { getMonitoringEquipmentReport } from "../../mer/actions"

type MerRecordRow = {
  id: string
  date: string | Date
  line: string
  shift: string
  inspectionTime: string
  remarks: string | null
  checkedBy: string
  performedSignature: string | null
  verifiedBy: string | null
  verifiedSignature: string | null
  verifiedAt: string | Date | null
  [key: string]: unknown
}

const MONTH_NAMES = [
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

function getDayOfMonthUtc(d: string | Date): number {
  const dt = new Date(d)
  return dt.getUTCDate()
}

export function MaintenanceMERReportClient() {
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [line, setLine] = useState<MerLine>("LINE 1 (800ML)")
  const [shiftFilter, setShiftFilter] = useState<"ALL" | "AM" | "PM">("ALL")
  const [records, setRecords] = useState<MerRecordRow[]>([])
  const editVersion = useGmpEditVersion()
  const [loading, setLoading] = useState(false)
  const printRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let active = true
    async function fetchRecords() {
      setLoading(true)
      const res = await getMonitoringEquipmentReport(month, year, line, shiftFilter)
      if (active && res.success) {
        setRecords((res.data || []) as unknown as MerRecordRow[])
      }
      if (active) setLoading(false)
    }
    fetchRecords()
    return () => {
      active = false
    }
  }, [month, year, line, shiftFilter, editVersion])

  function handlePrint() {
    const prevTitle = document.title
    document.title = `${MER_DOC_META.title} - ${line} - ${MONTH_NAMES[month - 1].toUpperCase()} ${year}`
    window.print()
    document.title = prevTitle
  }

  const shiftsToRender: ("AM" | "PM")[] =
    shiftFilter === "ALL" ? ["AM", "PM"] : [shiftFilter]

  const totalRecords = records.length
  const verifiedCount = records.filter((r) => Boolean(r.verifiedSignature || r.verifiedBy)).length
  const pendingCount = totalRecords - verifiedCount

  return (
    <div className="max-w-[1440px] mx-auto">
      {/* Control Bar */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-6 print:hidden flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            href="/forms/maintenance/reports"
            className="p-2 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors"
          >
            <ChevronLeft className="w-5 h-5 text-gray-700" />
          </Link>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-emerald-100 rounded-xl flex items-center justify-center">
              <Activity className="w-5 h-5 text-emerald-700" />
            </div>
            <div>
              <h1 className="font-black uppercase tracking-tight text-xl text-gray-900">
                Monitoring of Equipment Records
              </h1>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest">
                {MER_DOC_META.recNo} · Rev {MER_DOC_META.revNo} · Effective {MER_DOC_META.effectiveDate}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto">
          {/* Month / Year */}
          <div className="flex items-center bg-gray-50 p-2 rounded-xl border border-gray-200">
            <Calendar className="w-4 h-4 text-gray-500 ml-2 mr-2" />
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer"
            >
              {MONTH_NAMES.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <span className="text-gray-300 mx-2">|</span>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer pr-2"
            >
              {[year - 1, year, year + 1].map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          {/* Line Selector */}
          <select
            value={line}
            onChange={(e) => setLine(e.target.value as MerLine)}
            className="bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 font-bold text-sm outline-none cursor-pointer"
          >
            {MER_LINES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </select>

          {/* Shift Filter */}
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value as "ALL" | "AM" | "PM")}
            className="bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 font-bold text-sm outline-none cursor-pointer"
          >
            <option value="ALL">Both Shifts (AM &amp; PM)</option>
            <option value="AM">AM Shift Only</option>
            <option value="PM">PM Shift Only</option>
          </select>

          {/* Supervisor Sign Shortcut */}
          <Link
            href="/forms/maintenance/summary"
            className="inline-flex items-center px-4 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl font-black uppercase tracking-wider text-xs transition-colors"
          >
            <PenTool className="w-4 h-4 mr-1.5" /> Supervisor Sign-Off
          </Link>

          <GmpExcelExportButton formType="mer" month={month} year={year} />

          {/* Print PDF */}
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-black uppercase tracking-wider text-xs transition-colors shadow-sm"
          >
            <Printer className="w-4 h-4 mr-2" /> Print PDF
          </button>
        </div>
      </div>

      {/* KPI Summary Strip (screen only) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 print:hidden">
        <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Records Logged ({MONTH_NAMES[month - 1]} {year})
            </p>
            <p className="text-2xl font-black text-gray-900 mt-1">{totalRecords}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-700">
            <Activity className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Supervisor Verified
            </p>
            <p className="text-2xl font-black text-emerald-700 mt-1">{verifiedCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Pending Verification
            </p>
            <p className="text-2xl font-black text-amber-600 mt-1">{pendingCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-amber-600">
            <Clock className="w-5 h-5" />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-20 text-gray-500 font-bold animate-pulse uppercase tracking-widest print:hidden">
          Loading Monitoring Records...
        </div>
      ) : (
        <div ref={printRef} className="print-layout space-y-8">
          <style>{`
            @media print {
              @page {
                size: A4 landscape;
                margin: 6mm 6mm;
              }
              * {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              body {
                background: white !important;
                color: black !important;
              }
              .mer-print-page {
                page-break-after: always;
                break-after: page;
              }
              .mer-print-page:last-child {
                page-break-after: auto;
                break-after: auto;
              }
              table.mer-table {
                border-collapse: collapse !important;
                width: 100% !important;
                border: 1px solid #000 !important;
              }
              table.mer-table th,
              table.mer-table td {
                border: 1px solid #000 !important;
                padding: 1px 2px !important;
              }
            }
          `}</style>

          {shiftsToRender.map((shiftKey) => {
            const shiftRecords = records.filter((r) => r.shift === shiftKey)
            const byDay = new Map<number, MerRecordRow>()
            for (const rec of shiftRecords) {
              byDay.set(getDayOfMonthUtc(rec.date), rec)
            }
            const remarksList = shiftRecords.filter((r) => r.remarks && r.remarks.trim().length > 0)

            return (
              <div
                key={shiftKey}
                className="mer-print-page bg-white p-6 sm:p-8 shadow-sm border border-gray-100 rounded-2xl print:shadow-none print:border-none print:p-0 print:rounded-none overflow-x-auto print:overflow-visible"
              >
                <MaintenanceHeader
                  title={MER_DOC_META.title}
                  recNo={MER_DOC_META.recNo}
                  issueNo={MER_DOC_META.issueNo}
                  revNo={MER_DOC_META.revNo}
                  effectiveDate={MER_DOC_META.effectiveDate}
                />

                {/* Line / Shift / Month Sub-header */}
                <div className="flex flex-wrap justify-between items-center mb-3 text-xs sm:text-sm font-black text-black uppercase tracking-wide">
                  <div className="flex items-center gap-4">
                    <span>{line}</span>
                    <span className="px-2.5 py-0.5 border border-black bg-gray-100">
                      SHIFT: {shiftKey}
                    </span>
                  </div>
                  <div className="flex items-center gap-6">
                    <span>
                      MONTH: <span className="underline ml-1">{MONTH_NAMES[month - 1].toUpperCase()}</span>
                    </span>
                    <span>
                      YEAR: <span className="underline ml-1">{year}</span>
                    </span>
                  </div>
                </div>

                {/* Official 1-31 Equipment Monitoring Table */}
                <table className="mer-table w-full border-collapse border border-black text-[9px] sm:text-[10px] text-black font-sans">
                  <thead>
                    <tr className="bg-gray-200 font-black text-center">
                      <th rowSpan={3} className="border border-black px-1 py-1 w-[34px]">
                        MONTH
                      </th>
                      <th colSpan={16} className="border border-black py-1 uppercase tracking-wider">
                        {MER_DOC_META.title}
                      </th>
                    </tr>
                    <tr className="bg-gray-100 font-black text-center">
                      <th rowSpan={2} className="border border-black px-1 py-1 w-[62px] leading-tight">
                        INSPECTION TIME
                      </th>
                      <th colSpan={13} className="border border-black py-0.5 uppercase tracking-wider">
                        EQUIPMENTS
                      </th>
                      <th colSpan={2} className="border border-black py-0.5 uppercase tracking-wider">
                        VERIFICATION
                      </th>
                    </tr>
                    <tr className="bg-gray-200 font-black text-center text-[8px] leading-tight">
                      {MER_EQUIPMENTS.map((eq) => (
                        <th key={eq.key} className="border border-black px-1 py-1 align-middle">
                          {eq.reportHeader}
                        </th>
                      ))}
                      <th className="border border-black px-1 py-1 w-[78px] align-middle">
                        CHECKED BY
                      </th>
                      <th className="border border-black px-1 py-1 w-[78px] align-middle">
                        VERIFIED BY
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {Array.from({ length: 31 }, (_, i) => i + 1).map((dayNum) => {
                      const rec = byDay.get(dayNum)
                      return (
                        <tr key={dayNum} className="text-center h-[20px]">
                          <td className="border border-black font-bold bg-gray-50/70">
                            {dayNum}
                            <GmpRowEditButton formType="mer" id={rec?.id} className="ml-0.5" />
                          </td>
                          <td className="border border-black font-semibold whitespace-nowrap px-1">
                            {rec ? rec.inspectionTime : ""}
                          </td>
                          {MER_EQUIPMENTS.map((eq) => {
                            if (!rec) {
                              return <td key={eq.key} className="border border-black" />
                            }
                            const isGood = rec[eq.key] !== "NOT_GOOD"
                            return (
                              <td
                                key={eq.key}
                                className={`border border-black font-black text-[11px] ${
                                  isGood ? "text-black" : "text-red-600 bg-red-50"
                                }`}
                              >
                                {isGood ? "√" : "X"}
                              </td>
                            )
                          })}
                          <td className="border border-black px-1 py-0.5">
                            {rec ? (
                              <div className="flex flex-col items-center justify-center leading-none">
                                {rec.performedSignature && (
                                  <img
                                    src={rec.performedSignature}
                                    alt="Checked Signature"
                                    className="h-4 max-w-[64px] object-contain"
                                  />
                                )}
                                <span className="text-[7px] font-bold uppercase truncate max-w-[74px]">
                                  {rec.checkedBy}
                                </span>
                              </div>
                            ) : null}
                          </td>
                          <td className="border border-black px-1 py-0.5">
                            {rec && (rec.verifiedSignature || rec.verifiedBy) ? (
                              <div className="flex flex-col items-center justify-center leading-none">
                                {rec.verifiedSignature && (
                                  <img
                                    src={rec.verifiedSignature}
                                    alt="Verified Signature"
                                    className="h-4 max-w-[64px] object-contain"
                                  />
                                )}
                                <span className="text-[7px] font-bold uppercase truncate max-w-[74px]">
                                  {rec.verifiedBy}
                                </span>
                              </div>
                            ) : null}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>

                {/* Legend */}
                <div className="mt-2 flex flex-wrap items-center justify-between text-[10px] font-bold text-black">
                  <div className="border border-black px-3 py-1">
                    MARK √ - Good/Satisfied &nbsp;&nbsp;&nbsp;&nbsp; X - Not Good/Not Satisfied
                  </div>
                  <div className="text-[9px] text-gray-600">
                    {MER_DOC_META.recNo} · {line} · {shiftKey} Shift · {MONTH_NAMES[month - 1]} {year}
                  </div>
                </div>

                {/* Remarks Log (only shown if any day had notes/issues) */}
                {remarksList.length > 0 && (
                  <div className="mt-3 border border-black p-2 text-[9px] text-black">
                    <p className="font-black uppercase mb-1">Inspection Remarks / Issues Logged:</p>
                    <ul className="space-y-0.5">
                      {remarksList.map((r) => (
                        <li key={r.id}>
                          <span className="font-bold">Day {getDayOfMonthUtc(r.date)} ({r.inspectionTime}):</span>{" "}
                          {r.remarks}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
