"use client"

import { GmpRowEditButton, useGmpEditVersion } from "@/components/forms/gmp-report-edit/GmpReportEdit"

import { useState, useEffect, useMemo } from "react"
import Link from "next/link"
import {
  Printer,
  FileSpreadsheet,
  Search,
  ChevronLeft,
  ClipboardList,
  PenTool,
  CheckCircle2,
  Clock,
  Plus,
  Loader2,
} from "lucide-react"
import { IEML_DOC_META, IEML_TABLE_HEADERS } from "../../ieml/constants"
import { getInstrumentMasterListRecords } from "../../ieml/actions"

interface IemlRecordRow {
  id: string
  date: string | Date
  srNo: number | null
  instrumentEquipmentName: string
  model: string | null
  location: string | null
  qualificationStatus: string | null
  operationCalibrationSop: string | null
  historyCard: string | null
  updateExternalCalibrationSchedule: string | null
  preparedBy: string
  performedSignature: string | null
  verifiedBy: string | null
  verifiedSignature: string | null
  verifiedAt: string | Date | null
}

export function MaintenanceIEMLReportClient() {
  const [year, setYear] = useState<string>("ALL")
  const [searchTerm, setSearchTerm] = useState("")
  const [records, setRecords] = useState<IemlRecordRow[]>([])
  const editVersion = useGmpEditVersion()
  const [loading, setLoading] = useState(true)
  const [exportingExcel, setExportingExcel] = useState(false)

  useEffect(() => {
    let active = true
    async function fetchRecords() {
      setLoading(true)
      const res = await getInstrumentMasterListRecords(year)
      if (active && res.success) {
        setRecords((res.data || []) as unknown as IemlRecordRow[])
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
      const y = new Date(r.date).getFullYear()
      if (!Number.isNaN(y)) set.add(y)
    })
    return Array.from(set).sort((a, b) => b - a)
  }, [records])

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    if (!q) return records
    return records.filter((r) =>
      [
        r.instrumentEquipmentName,
        r.model,
        r.location,
        r.qualificationStatus,
        r.operationCalibrationSop,
        r.historyCard,
        r.updateExternalCalibrationSchedule,
        r.preparedBy,
        r.verifiedBy,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    )
  }, [records, searchTerm])

  const totalCount = filteredRecords.length
  const approvedCount = filteredRecords.filter((r) => Boolean(r.verifiedBy || r.verifiedSignature)).length
  const pendingCount = totalCount - approvedCount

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
    document.title = `${IEML_DOC_META.recNo} - ${IEML_DOC_META.title}${year !== "ALL" ? ` (${year})` : ""}`
    window.print()
    document.title = prevTitle
  }

  async function handleExportExcel() {
    try {
      setExportingExcel(true)
      const params = new URLSearchParams()
      if (year !== "ALL") params.set("year", year)
      if (searchTerm.trim()) params.set("search", searchTerm.trim())

      const res = await fetch(`/api/forms/maintenance/ieml/export?${params.toString()}`)
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}))
        throw new Error(errBody.error || "Failed to export Excel file.")
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      const suffix = year !== "ALL" ? `_${year}` : "_ALL"
      a.download = `SGMP_10_IEML_Instrument_Master_List${suffix}.xlsx`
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

  const minTemplateRows = Math.max(filteredRecords.length, 15)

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
            <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
              <ClipboardList className="w-5 h-5 text-indigo-700" />
            </div>
            <div>
              <h1 className="font-black uppercase tracking-tight text-xl text-gray-900">
                {IEML_DOC_META.title}
              </h1>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest">
                {IEML_DOC_META.recNo} · Issue {IEML_DOC_META.issueNo} · Rev {IEML_DOC_META.revNo} · Effective {IEML_DOC_META.effectiveDate}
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
              placeholder="Search instrument, model, location..."
              className="w-full pl-9 pr-3 py-2.5 bg-gray-50 border border-gray-200 rounded-xl text-sm font-medium outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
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
            href="/forms/maintenance/ieml"
            className="inline-flex items-center px-3.5 py-2.5 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 rounded-xl font-black uppercase tracking-wider text-xs transition-colors"
          >
            <Plus className="w-4 h-4 mr-1.5" /> Add Entry
          </Link>

          <Link
            href="/forms/maintenance/summary?formType=ieml"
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
              Total Registered Instruments
            </p>
            <p className="text-2xl font-black text-gray-900 mt-1">{totalCount}</p>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-indigo-700">
            <ClipboardList className="w-5 h-5" />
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

        <div className="bg-white rounded-2xl border border-gray-100 p-4 flex items-center justify-between shadow-sm">
          <div>
            <p className="text-[11px] font-black uppercase tracking-wider text-gray-400">
              Pending Approval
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
          Loading Instrument Master List...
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
              table.ieml-table {
                border-collapse: collapse !important;
                width: 100% !important;
              }
              table.ieml-table th,
              table.ieml-table td {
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
                    {IEML_DOC_META.companyName}
                  </td>
                </tr>
                <tr>
                  <td
                    rowSpan={4}
                    className="border border-black px-2 py-1 align-top text-[10px] leading-snug w-[31%]"
                  >
                    {IEML_DOC_META.addressLines.map((line) => (
                      <div key={line}>{line}</div>
                    ))}
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] w-[15%] whitespace-nowrap">
                    Rec. No
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] w-[20%] whitespace-nowrap">
                    : {IEML_DOC_META.recNo}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    Issue No
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    : {IEML_DOC_META.issueNo}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    Rev No
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    : {IEML_DOC_META.revNo}
                  </td>
                </tr>
                <tr>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    Effective date
                  </td>
                  <td className="border border-black px-2 py-0.5 text-[10px] whitespace-nowrap">
                    : {IEML_DOC_META.effectiveDate}
                  </td>
                </tr>
              </tbody>
            </table>

            <div className="mt-4 mb-2">
              <h2 className="text-[12px] font-bold uppercase underline underline-offset-2 text-black tracking-wide">
                {IEML_DOC_META.title}
              </h2>
            </div>
          </div>

          {/* Exact 8-Column Official Table */}
          <table className="ieml-table w-full min-w-[960px] border-collapse border border-black text-[11px] text-black font-sans">
            <thead>
              <tr className="bg-[#D9D9D9] font-bold text-center">
                {IEML_TABLE_HEADERS.map((header) => (
                  <th
                    key={header}
                    className="border border-black px-2 py-2 align-middle leading-tight"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: minTemplateRows }, (_, idx) => {
                const rec = filteredRecords[idx]
                return (
                  <tr key={rec ? rec.id : `empty-${idx}`} className="h-[26px]">
                    <td className="border border-black px-2 py-1 text-center font-semibold w-[6%]">
                      {rec ? rec.srNo ?? idx + 1 : ""}<GmpRowEditButton formType="ieml" id={rec?.id} className="ml-1" />
                    </td>
                    <td className="border border-black px-2 py-1 text-left font-semibold w-[19%]">
                      {rec ? rec.instrumentEquipmentName : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-left w-[11%]">
                      {rec ? rec.model || "" : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-left w-[11%]">
                      {rec ? rec.location || "" : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-center w-[12%]">
                      {rec ? rec.qualificationStatus || "" : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-left w-[16%]">
                      {rec ? rec.operationCalibrationSop || "" : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-center w-[10%]">
                      {rec ? rec.historyCard || "" : ""}
                    </td>
                    <td className="border border-black px-2 py-1 text-center w-[15%]">
                      {rec ? rec.updateExternalCalibrationSchedule || "" : ""}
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
