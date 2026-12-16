"use client"

import React, { useMemo, useState } from "react"
import { GmpRowEditButton } from "@/components/forms/gmp-report-edit/GmpReportEdit"
import Link from "next/link"
import { Calendar, ChevronLeft, FileText, Printer, Search } from "lucide-react"
import { MaintenanceHeader } from "@/components/forms/MaintenanceHeader"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"

export type StandardReportColumn = {
  key: string
  label: string
  align?: "left" | "center" | "right"
  render?: (record: any) => React.ReactNode
}

const MONTHS = [
  "All Months",
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

interface StandardGmpTableReportClientProps {
  formType: string
  badge: string
  title: string
  subtitle?: string
  recNo: string
  issueNo: string
  revNo: string
  effectiveDate: string
  records: any[]
  columns: StandardReportColumn[]
  searchPlaceholder?: string
  searchKeys: string[]
  dateField?: string
  extraHeaderAction?: React.ReactNode
}

export function StandardGmpTableReportClient({
  formType,
  badge,
  title,
  subtitle,
  recNo,
  issueNo,
  revNo,
  effectiveDate,
  records,
  columns,
  searchPlaceholder = "Search records...",
  searchKeys,
  dateField = "date",
  extraHeaderAction,
}: StandardGmpTableReportClientProps) {
  const [searchTerm, setSearchTerm] = useState("")
  const [month, setMonth] = useState<number>(0) // 0 = All Months
  const [year, setYear] = useState<number>(new Date().getFullYear())

  const filteredRecords = useMemo(() => {
    const q = searchTerm.trim().toLowerCase()
    return records.filter((rec) => {
      if (month > 0) {
        const rawDate = rec[dateField] || rec.createdAt
        if (rawDate) {
          const d = new Date(rawDate)
          if (d.getMonth() + 1 !== month || d.getFullYear() !== year) return false
        }
      }
      if (!q) return true
      return searchKeys.some((k) => String(rec[k] ?? "").toLowerCase().includes(q))
    })
  }, [records, searchTerm, month, year, dateField, searchKeys])

  function handlePrint() {
    const prevTitle = document.title
    document.title = `${recNo} ${title}`.toUpperCase()
    window.print()
    document.title = prevTitle
  }

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4 sm:px-6 lg:px-8 print:bg-white print:p-0">
      <div className="max-w-7xl mx-auto space-y-6">
        {/* Controls Toolbar */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 print:hidden flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/forms/maintenance/reports"
              className="p-2 bg-gray-100 hover:bg-gray-200 rounded-xl transition-colors"
            >
              <ChevronLeft className="w-5 h-5 text-gray-700" />
            </Link>
            <div>
              <span className="inline-block text-[10px] font-black uppercase tracking-widest text-blue-700 bg-blue-50 px-2.5 py-0.5 rounded-full mb-1">
                {badge}
              </span>
              <h1 className="text-lg sm:text-xl font-black text-gray-900 uppercase tracking-tight">
                {title}
              </h1>
              {subtitle && <p className="text-xs text-gray-500 font-medium">{subtitle}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative w-full sm:w-56">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
              <input
                type="text"
                placeholder={searchPlaceholder}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-gray-50 border border-gray-200 rounded-xl text-xs font-medium outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
              />
            </div>

            <div className="flex items-center bg-gray-50 px-2.5 py-2 rounded-xl border border-gray-200">
              <Calendar className="w-4 h-4 text-gray-500 mr-2" />
              <select
                value={month}
                onChange={(e) => setMonth(Number(e.target.value))}
                className="bg-transparent font-bold text-xs outline-none cursor-pointer"
              >
                {MONTHS.map((m, idx) => (
                  <option key={m} value={idx}>
                    {m}
                  </option>
                ))}
              </select>
              {month > 0 && (
                <>
                  <span className="text-gray-300 mx-1.5">|</span>
                  <select
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="bg-transparent font-bold text-xs outline-none cursor-pointer"
                  >
                    {[year - 2, year - 1, year, year + 1].map((y) => (
                      <option key={y} value={y}>
                        {y}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </div>

            {extraHeaderAction}

            <GmpExcelExportButton
              formType={formType}
              month={month > 0 ? month : undefined}
              year={month > 0 ? year : undefined}
              search={searchTerm}
            />

            <button
              type="button"
              onClick={handlePrint}
              disabled={filteredRecords.length === 0}
              className="inline-flex items-center px-4 py-2.5 bg-slate-900 hover:bg-slate-800 text-white rounded-xl font-black uppercase tracking-wider text-xs shadow-md transition-colors disabled:opacity-50"
            >
              <Printer className="w-4 h-4 mr-2" /> Print PDF
            </button>
          </div>
        </div>

        {/* Printable Official Document */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 sm:p-8 print:shadow-none print:border-none print:p-0">
          <style>{`
            @media print {
              @page { size: A4 landscape; margin: 8mm; }
              * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
            }
          `}</style>

          <MaintenanceHeader
            title={title.toUpperCase()}
            recNo={recNo}
            issueNo={issueNo}
            revNo={revNo}
            effectiveDate={effectiveDate}
          />

          <div className="flex justify-between items-center mb-3 text-xs font-bold uppercase text-gray-800">
            <div>
              PERIOD:{" "}
              <span className="underline ml-1">
                {month > 0 ? `${MONTHS[month]} ${year}` : "ALL RECORDS"}
              </span>
            </div>
            <div>
              TOTAL RECORDS: <span className="underline ml-1">{filteredRecords.length}</span>
            </div>
          </div>

          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-xs border-collapse border border-black">
              <thead>
                <tr className="bg-gray-200 print:bg-gray-200">
                  <th className="border border-black px-2 py-2 text-center font-black uppercase w-10">No</th>
                  {columns.map((col) => (
                    <th
                      key={col.key}
                      className={`border border-black px-2.5 py-2 font-black uppercase ${
                        col.align === "right"
                          ? "text-right"
                          : col.align === "center"
                            ? "text-center"
                            : "text-left"
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredRecords.length === 0 ? (
                  <tr>
                    <td colSpan={columns.length + 1} className="border border-black p-8 text-center text-gray-500">
                      <div className="flex flex-col items-center justify-center">
                        <FileText className="w-10 h-10 text-gray-300 mb-2 print:hidden" />
                        <p className="font-bold">No records found</p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredRecords.map((record, idx) => (
                    <tr key={record.id || idx} className="hover:bg-gray-50/60">
                      <td className="border border-black px-2 py-2 text-center font-bold">
                        <GmpRowEditButton formType={formType} id={record.id} className="mr-1" />
                        {idx + 1}
                      </td>
                      {columns.map((col) => (
                        <td
                          key={col.key}
                          className={`border border-black px-2.5 py-2 ${
                            col.align === "right"
                              ? "text-right"
                              : col.align === "center"
                                ? "text-center"
                                : "text-left"
                          }`}
                        >
                          {col.render ? col.render(record) : record[col.key] || "-"}
                        </td>
                      ))}
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  )
}
