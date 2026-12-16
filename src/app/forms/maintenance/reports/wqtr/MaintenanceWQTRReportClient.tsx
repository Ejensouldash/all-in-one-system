"use client"

import { GmpRowEditButton, useGmpEditVersion } from "@/components/forms/gmp-report-edit/GmpReportEdit"

import { useState, useEffect, useRef } from "react"
import { Printer, Calendar, FileSpreadsheet, ChevronLeft } from "lucide-react"
import Link from "next/link"
import { MaintenanceHeader } from "@/components/forms/MaintenanceHeader"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"
import { getWQTRRecords, type WQTRRow } from "../../wqtr/actions"
import { formatWQTRDate, hasWQTRTDS, WQTR_DOC_META } from "../../wqtr/constants"

interface WQTRRecord {
  id: string
  date: string | Date
  rows: unknown
  checkedBy: string
  performedSignature?: string | null
  verifiedBy?: string | null
  verifiedSignature?: string | null
}

export function MaintenanceWQTRReportClient() {
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [year, setYear] = useState(new Date().getFullYear())
  const [records, setRecords] = useState<WQTRRecord[]>([])
  const editVersion = useGmpEditVersion()
  const [loading, setLoading] = useState(false)
  const printRef = useRef<HTMLDivElement>(null)

  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ]

  useEffect(() => {
    async function fetchRecords() {
      setLoading(true)
      const res = await getWQTRRecords(month, year)
      if (res.success) setRecords(res.data || [])
      setLoading(false)
    }
    fetchRecords()
  }, [month, year, editVersion])

  function handlePrint() {
    const title = `WATER QUALITY TESTING RECORD ${monthNames[month - 1].toUpperCase()} ${year}`
    document.title = title
    window.print()
    document.title = "All in One System"
  }

  return (
    <div className="max-w-7xl mx-auto">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-8 print:hidden flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/forms/maintenance/reports" className="p-2 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors">
            <ChevronLeft className="w-5 h-5 text-gray-700" />
          </Link>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-sky-100 rounded-xl flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-sky-700" />
            </div>
            <div>
              <h1 className="font-black uppercase tracking-tight text-xl">Water Quality Testing Record</h1>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest">
                {WQTR_DOC_META.recNo} &middot; Rev {WQTR_DOC_META.revNo} &middot; Effective {WQTR_DOC_META.effectiveDate}
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-4 w-full sm:w-auto">
          <div className="flex items-center bg-gray-50 p-2 rounded-xl border border-gray-200">
            <Calendar className="w-4 h-4 text-gray-500 ml-2 mr-3" />
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer"
            >
              {monthNames.map((m, i) => <option key={i} value={i + 1}>{m}</option>)}
            </select>
            <span className="text-gray-300 mx-2">|</span>
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer pr-2"
            >
              {[year - 1, year, year + 1].map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>

          <GmpExcelExportButton formType="wqtr" month={month} year={year} />

          <button
            onClick={handlePrint}
            disabled={records.length === 0}
            className="flex items-center px-5 py-3 bg-sky-700 hover:bg-sky-800 text-white rounded-xl font-black uppercase tracking-wider text-sm transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Printer className="w-4 h-4 mr-2" /> Print PDF
          </button>
        </div>
      </div>

      {loading ? (
        <div className="text-center py-20 text-gray-500 font-bold animate-pulse uppercase tracking-widest print:hidden">
          Loading Records...
        </div>
      ) : records.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-gray-100 shadow-sm print:hidden">
          <div className="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <FileSpreadsheet className="w-8 h-8 text-gray-300" />
          </div>
          <h3 className="text-xl font-black text-gray-900 uppercase tracking-tight mb-2">No Records Found</h3>
          <p className="text-gray-500 font-medium">There are no water quality records submitted for {monthNames[month - 1]} {year}.</p>
        </div>
      ) : (
        <div ref={printRef} className="print-layout">
          <style>{`
            @media print {
              @page {
                size: A4 portrait;
                margin: 10mm 12mm;
              }
              * {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              html, body {
                background: #ffffff !important;
                color: #000000 !important;
              }
              .wqtr-print-page {
                page-break-after: always !important;
                break-after: page !important;
                margin: 0 !important;
                padding: 0 !important;
                border: none !important;
                box-shadow: none !important;
              }
              .wqtr-print-page:last-child {
                page-break-after: auto !important;
                break-after: auto !important;
              }
              table.wqtr-table {
                width: 100% !important;
                table-layout: fixed !important;
                border-collapse: collapse !important;
                border: 1px solid #000000 !important;
                font-size: 10.5px !important;
                line-height: 1.35 !important;
              }
              table.wqtr-table thead {
                display: table-header-group !important;
              }
              table.wqtr-table tr {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
              }
              table.wqtr-table th,
              table.wqtr-table td {
                border: 1px solid #000000 !important;
                padding: 6px 5px !important;
                color: #000000 !important;
                word-wrap: break-word !important;
              }
              table.wqtr-table thead tr {
                background-color: #e5e7eb !important;
              }
              .wqtr-sig-section {
                break-inside: avoid !important;
                page-break-inside: avoid !important;
              }
            }
          `}</style>
          {records.map((record) => {
            const rows: WQTRRow[] = Array.isArray(record.rows) ? record.rows : []
            const showTDS = hasWQTRTDS(record.date)
            return (
              <div
                key={record.id}
                className="wqtr-print-page bg-white p-8 sm:p-12 shadow-sm border border-gray-100 mb-8 rounded-2xl print:shadow-none print:border-none print:p-0 print:m-0 print:rounded-none overflow-x-auto print:overflow-visible"
              >

                <MaintenanceHeader
                  title={WQTR_DOC_META.title}
                  recNo={WQTR_DOC_META.recNo}
                  issueNo={WQTR_DOC_META.issueNo}
                  revNo={WQTR_DOC_META.revNo}
                  effectiveDate={WQTR_DOC_META.effectiveDate}
                />

                <div className="flex justify-start items-center mb-4 text-xs font-bold text-black font-sans uppercase">
                  <div>DATE: <span className="underline ml-1 px-4">{formatWQTRDate(record.date)}</span><GmpRowEditButton formType="wqtr" id={record.id} className="ml-2" /></div>
                </div>

                <table className="wqtr-table w-full text-xs border-collapse border border-black text-left table-fixed">
                  {showTDS ? (
                    <colgroup>
                      <col style={{ width: "13%" }} />
                      <col style={{ width: "13%" }} />
                      <col style={{ width: "13%" }} />
                      <col style={{ width: "13%" }} />
                      <col style={{ width: "13%" }} />
                      <col style={{ width: "18%" }} />
                      <col style={{ width: "17%" }} />
                    </colgroup>
                  ) : (
                    <colgroup>
                      <col style={{ width: "16%" }} />
                      <col style={{ width: "20%" }} />
                      <col style={{ width: "20%" }} />
                      <col style={{ width: "22%" }} />
                      <col style={{ width: "22%" }} />
                    </colgroup>
                  )}
                  <thead>
                    <tr className="bg-gray-200 print:bg-gray-200 text-center">
                      <th className="border border-black p-1.5" rowSpan={2}>TIME</th>
                      <th className="border border-black p-1.5" colSpan={2}>pH</th>
                      {showTDS && (
                        <th className="border border-black p-1.5" colSpan={2}>TDS</th>
                      )}
                      <th className="border border-black p-1.5" rowSpan={2}>TURBIDITY</th>
                      <th className="border border-black p-1.5" rowSpan={2}>COLOUR</th>
                    </tr>
                    <tr className="bg-gray-200 print:bg-gray-200 text-center">
                      <th className="border border-black p-1.5">UNFILTERED</th>
                      <th className="border border-black p-1.5">FILTERED</th>
                      {showTDS && (
                        <>
                          <th className="border border-black p-1.5">UNFILTERED</th>
                          <th className="border border-black p-1.5">FILTERED</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {rows.length > 0 ? rows.map((row, idx) => (
                      <tr key={idx} className="text-center">
                        <td className="border border-black p-2">{row.time || ""}</td>
                        <td className="border border-black p-2">{row.phUnfiltered || ""}</td>
                        <td className="border border-black p-2">{row.phFiltered || ""}</td>
                        {showTDS && (
                          <>
                            <td className="border border-black p-2">{row.tdsUnfiltered || ""}</td>
                            <td className="border border-black p-2">{row.tdsFiltered || ""}</td>
                          </>
                        )}
                        <td className="border border-black p-2">{row.turbidity || ""}</td>
                        <td className="border border-black p-2">{row.colour || ""}</td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={showTDS ? 7 : 5} className="border border-black p-4 text-center">No readings recorded</td>
                      </tr>
                    )}
                  </tbody>
                </table>

                <div className="wqtr-sig-section mt-10 grid grid-cols-2 gap-10 text-black font-sans">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider mb-1">Checked By (Signature &amp; Name)</p>
                    <div className="h-16 border-b-2 border-black flex items-end pb-1">
                      {record.performedSignature && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={record.performedSignature} alt="Checked by signature" className="h-14 object-contain" />
                      )}
                    </div>
                    <p className="text-[10px] font-bold uppercase mt-1">{record.checkedBy || "-"}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-wider mb-1">Verified By (Signature &amp; Name)</p>
                    <div className="h-16 border-b-2 border-black flex items-end pb-1">
                      {record.verifiedSignature && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={record.verifiedSignature} alt="Verified by signature" className="h-14 object-contain" />
                      )}
                    </div>
                    <p className="text-[10px] font-bold uppercase mt-1">{record.verifiedBy || "-"}</p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
