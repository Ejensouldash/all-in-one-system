"use client"

import { GmpRowEditButton, useGmpEditVersion } from "@/components/forms/gmp-report-edit/GmpReportEdit"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import {
  Printer,
  FileSpreadsheet,
  Search,
  ChevronLeft,
  CalendarClock,
  PenTool,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Loader2,
} from "lucide-react"
import { EXCS_DOC_META } from "../../excs/constants"
import { getExternalCalibrationRecords } from "../../excs/actions"

interface ExcsRecordRow {
  id: string
  date: string | Date
  srNo: number | null
  instrumentEquipment: string
  thirdParty: string
  frequency: string
  tolerance: string | null
  calibrationDueSign: string | null
  calibrationDueDate: string | Date | null
  preparedBy: string
  performedSignature: string | null
  verifiedBy: string | null
  verifiedSignature: string | null
  verifiedAt: string | Date | null
}

function formatDateGB(d: string | Date | null | undefined): string {
  if (!d) return ""
  const dt = new Date(d)
  if (Number.isNaN(dt.getTime())) return ""
  const dd = String(dt.getUTCDate()).padStart(2, "0")
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0")
  const yyyy = dt.getUTCFullYear()
  return `${dd}/${mm}/${yyyy}`
}

function getDueUrgency(d: string | Date | null | undefined): "overdue" | "due-soon" | "ok" | "none" {
  if (!d) return "none"
  const due = new Date(d)
  if (Number.isNaN(due.getTime())) return "none"
  const now = new Date()
  const diffDays = Math.ceil((due.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  if (diffDays < 0) return "overdue"
  if (diffDays <= 30) return "due-soon"
  return "ok"
}

export function MaintenanceExCSReportClient() {
  const [year, setYear] = useState<string>("ALL")
  const [searchTerm, setSearchTerm] = useState("")
  const [records, setRecords] = useState<ExcsRecordRow[]>([])
  const editVersion = useGmpEditVersion()
  const [loading, setLoading] = useState(true)
  const [exportingExcel, setExportingExcel] = useState(false)

  useEffect(() => {
    let active = true
    async function fetchRecords() {
      setLoading(true)
      const res = await getExternalCalibrationRecords(year)
      if (active && res.success) {
        setRecords((res.data || []) as unknown as ExcsRecordRow[])
      }
      if (active) setLoading(false)
    }
    fetchRecords()
    return () => {
      active = false
    }
  }, [year, editVersion])

  const availableYears = useMemo(() => {
    const current = new Date().getFullYear()
    const set = new Set<number>([current - 1, current, current + 1])
    records.forEach((r) => {
      const target = r.calibrationDueDate || r.date
      const y = new Date(target).getFullYear()
      if (!Number.isNaN(y)) set.add(y)
    })
    return Array.from(set).sort((a, b) => b - a)
  }, [records])

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    if (!q) return records
    return records.filter((r) =>
      [
        r.instrumentEquipment,
        r.thirdParty,
        r.frequency,
        r.tolerance,
        r.calibrationDueSign,
        r.preparedBy,
        r.verifiedBy,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    )
  }, [records, searchTerm])

  const totalCount = filteredRecords.length
  const dueAlertCount = filteredRecords.filter((r) => {
    const status = getDueUrgency(r.calibrationDueDate)
    return status === "overdue" || status === "due-soon"
  }).length
  const approvedCount = filteredRecords.filter((r) => Boolean(r.verifiedBy || r.verifiedSignature)).length

  const latestPrepared = useMemo(() => {
    const withSig = [...filteredRecords].reverse().find((r) => r.performedSignature || r.preparedBy)
    return withSig || null
  }, [filteredRecords])

  const latestApproved = useMemo(() => {
    const withSig = [...filteredRecords].reverse().find((r) => r.verifiedSignature || r.verifiedBy)
    return withSig || null
  }, [filteredRecords])

  function handlePrint() {
    const prevTitle = document.title
    document.title = `${EXCS_DOC_META.recNo} - ${EXCS_DOC_META.title}${year !== "ALL" ? ` (${year})` : ""}`
    window.print()
    document.title = prevTitle
  }

  async function handleExportExcel() {
    try {
      setExportingExcel(true)
      const params = new URLSearchParams()
      if (year !== "ALL") params.set("year", year)
      if (searchTerm.trim()) params.set("search", searchTerm.trim())

      const res = await fetch(`/api/forms/maintenance/excs/export?${params.toString()}`)
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}))
        throw new Error(errBody.error || "Failed to export Excel file.")
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      const suffix = year !== "ALL" ? `_${year}` : "_ALL"
      a.download = `SGMP_10_ExCS_External_Calibration_Schedule${suffix}.xlsx`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to export Excel."
      alert(msg)
    } finally {
      setExportingExcel(false)
    }
  }

  const minTemplateRows = Math.max(filteredRecords.length, 14)

  return (
    <div className="max-w-[1440px] mx-auto">
      {/* Control Bar */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-6 print:hidden flex flex-col xl:flex-row items-start xl:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link
            href="/forms/maintenance/reports"
            className="p-2 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors"
          >
            <ChevronLeft className="w-5 h-5 text-gray-700" />
          </Link>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-sky-100 rounded-xl flex items-center justify-center">
              <CalendarClock className="w-5 h-5 text-sky-700" />
            </div>
            <div>
              <h1 className="font-black uppercase tracking-tight text-xl text-gray-900">
                {EXCS_DOC_META.title}
              </h1>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest">
                {EXCS_DOC_META.recNo} · Issue {EXCS_DOC_META.issueNo} · Rev {EXCS_DOC_META.revNo} · Effective {EXCS_DOC_META.effectiveDate}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full xl:w-auto">
          {/* Search */}
          <div className="relative flex-1 sm:flex-none sm:w-60">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search instrument, third party..."
              className="w-full pl-9 pr-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500"
            />
          </div>

          {/* Year Filter */}
          <select
            value={year}
            onChange={(e) => setYear(e.target.value)}
            className="bg-gray-50 px-3 py-2.5 rounded-xl border border-gray-200 font-bold text-sm outline-none cursor-pointer"
          >
            <option value="ALL">All Years</option>
            {availableYears.map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
          </select>

          <Link
            href="/forms/maintenance/excs"
            className="inline-flex items-center px-3.5 py-2.5 bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 rounded-xl font-black uppercase tracking-wider text-xs transition-colors"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Add Schedule
          </Link>

          <Link
            href="/forms/maintenance/summary?formType=excs"
            className="inline-flex items-center px-3.5 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 rounded-xl font-black uppercase tracking-wider text-xs transition-colors"
          >
            <PenTool className="w-4 h-4 mr-1.5" /> Supervisor Sign-Off
          </Link>

          {/* Export Excel */}
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={exportingExcel}
            className="inline-flex items-center px-4 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white rounded-xl font-black uppercase tracking-wider text-xs transition-colors shadow-sm disabled:opacity-60"
          >
            {exportingExcel ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-4 h-4 mr-2" />
            )}
            {exportingExcel ? "Exporting..." : "Export Excel"}
          </button>

          {/* Print PDF */}
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-black uppercase tracking-wider text-xs transition-colors shadow-sm"
          >
            <Printer className="w-4 h-4 mr-2" /> Print PDF
          </button>
        </div>
      </div>

      {/* KPI Strip (screen only) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6 print:hidden">
        <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Scheduled Calibrations
            </p>
            <p className="text-2xl font-black text-gray-900 mt-1">{totalCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 flex items-center justify-center text-sky-700">
            <CalendarClock className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Due Within 30 Days / Overdue
            </p>
            <p className="text-2xl font-black text-rose-600 mt-1">{dueAlertCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center text-rose-600">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Approved by Supervisor
            </p>
            <p className="text-2xl font-black text-emerald-700 mt-1">{approvedCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-emerald-700">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-20 text-gray-500 font-bold animate-pulse uppercase tracking-widest print:hidden">
          Loading External Calibration Schedule...
        </div>
      ) : (
        <div className="bg-white p-6 sm:p-8 shadow-sm border border-gray-100 rounded-2xl print:shadow-none print:border-none print:p-0 print:rounded-none overflow-x-auto print:overflow-visible">
          <style>{`
            @media print {
              @page {
                size: A4 landscape;
                margin: 8mm 8mm;
              }
              * {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              body {
                background: white !important;
                color: black !important;
              }
              table.excs-table {
                border-collapse: collapse !important;
                width: 100% !important;
              }
              table.excs-table th,
              table.excs-table td {
                border: 1px solid #000 !important;
              }
            }
          `}</style>

          {/* Exact Official BubblesO2 Document Control Header Box */}
          <div className="mb-5 font-sans text-black">
            <table className="w-full max-w-[540px] border-collapse border border-black text-[11px]">
              <tbody>
                <tr>
                  <td
                    rowSpan={5}
                    className="border border-black p-2.5 text-center align-middle w-[34%]"
                  >
                    <img
                      src="/assets/BubblesO2_Logo.png"
                      alt="BubblesO2 Logo"
                      className="h-10 mx-auto object-contain"
                    />
                  </td>
                  <td
                    colSpan={3}
                    className="border border-black px-2 py-1 font-bold text-[12px] uppercase"
                  >
                    {EXCS_DOC_META.companyName}
                  </td>
                </tr>
                <tr>
                  <td
                    rowSpan={4}
                    className="border border-black px-2 py-1 align-top text-[10px] leading-snug w-[31%]"
                  >
                    {EXCS_DOC_META.addressLines.map((line) => (
                      <div key={line}>{line}</div>
                    ))}
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] w-[15%] whitespace-nowrap">
                    Rec. No
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] w-[20%] whitespace-nowrap">
                    : {EXCS_DOC_META.recNo}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    Issue No
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    : {EXCS_DOC_META.issueNo}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    Rev No
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    : {EXCS_DOC_META.revNo}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    Effective date
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    : {EXCS_DOC_META.effectiveDate}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="mt-4 mb-2">
              <h2 className="text-[12px] font-bold uppercase underline underline-offset-2 text-black tracking-wide">
                {EXCS_DOC_META.title}
              </h2>
            </div>
          </div>

          {/* Exact 2-Row Grouped Official Table */}
          <table className="excs-table w-full min-w-[900px] border-collapse border border-black text-[11px] text-black font-sans">
            <thead>
              <tr className="bg-[#D9D9D9] font-bold text-center">
                <th rowSpan={2} className="border border-black px-2 py-2 align-middle w-[10%]">
                  Sr No
                </th>
                <th rowSpan={2} className="border border-black px-2 py-2 align-middle w-[22%]">
                  Instrument/Equipment
                </th>
                <th rowSpan={2} className="border border-black px-2 py-2 align-middle w-[16%]">
                  Third party
                </th>
                <th rowSpan={2} className="border border-black px-2 py-2 align-middle w-[14%]">
                  Frequency
                </th>
                <th rowSpan={2} className="border border-black px-2 py-2 align-middle w-[16%]">
                  Tolerance
                </th>
                <th colSpan={2} className="border border-black px-2 py-1 align-middle w-[22%]">
                  Calibration Due
                </th>
              </tr>
              <tr className="bg-[#D9D9D9] font-bold text-center">
                <th className="border border-black px-2 py-1 align-middle w-[11%]">Sign</th>
                <th className="border border-black px-2 py-1 align-middle w-[11%]">Date</th>
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: minTemplateRows }, (_, idx) => {
                const rec = filteredRecords[idx]
                const urgency = rec ? getDueUrgency(rec.calibrationDueDate) : "none"
                return (
                  <tr key={rec ? rec.id : `empty-${idx}`} className="h-[26px]">
                    <td className="border border-black px-2 py-1 text-center font-semibold">
                      {rec ? rec.srNo ?? idx + 1 : ""}<GmpRowEditButton formType="excs" id={rec?.id} className="ml-1" />
                    </td>
                    <td className="border border-black px-2 py-1 text-left font-semibold">
                      {rec ? rec.instrumentEquipment : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-left">
                      {rec ? rec.thirdParty : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-center">
                      {rec ? rec.frequency : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-center">
                      {rec ? rec.tolerance || "" : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-center">
                      {rec ? rec.calibrationDueSign || "" : ""}
                    </td>
                    <td
                      className={`border border-black px-2 py-1 text-center font-semibold ${
                        urgency === "overdue"
                          ? "bg-red-50 text-red-700 print:bg-white print:text-black"
                          : urgency === "due-soon"
                          ? "bg-amber-50 text-amber-800 print:bg-white print:text-black"
                          : ""
                      }`}
                    >
                      {rec ? formatDateGB(rec.calibrationDueDate) : ""}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {/* Exact Footer: Prepared by / Approved by */}
          <div className="mt-10 grid grid-cols-2 gap-12 text-[11px] text-black font-sans">
            <div className="max-w-[260px]">
              <p className="mb-3">Prepared by:</p>
              <div className="h-12 flex items-end justify-center border-b border-black pb-1">
                {latestPrepared?.performedSignature && (
                  <img
                    src={latestPrepared.performedSignature}
                    alt="Prepared by signature"
                    className="max-h-11 max-w-[180px] object-contain"
                  />
                )}
              </div>
              <div className="flex justify-between items-center mt-1 text-[10px]">
                <span>(</span>
                <span className="font-semibold uppercase text-center px-2">
                  {latestPrepared?.preparedBy || ""}
                </span>
                <span>)</span>
              </div>
            </div>

            <div className="max-w-[260px]">
              <p className="mb-3">Approved by:</p>
              <div className="h-12 flex items-end justify-center border-b border-black pb-1">
                {latestApproved?.verifiedSignature && (
                  <img
                    src={latestApproved.verifiedSignature}
                    alt="Approved by signature"
                    className="max-h-11 max-w-[180px] object-contain"
                  />
                )}
              </div>
              <div className="flex justify-between items-center mt-1 text-[10px]">
                <span>(</span>
                <span className="font-semibold uppercase text-center px-2">
                  {latestApproved?.verifiedBy || ""}
                </span>
                <span>)</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
