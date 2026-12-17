"use client"

import { GmpRowEditButton, useGmpEditVersion } from "@/components/forms/gmp-report-edit/GmpReportEdit"

import { useState, useEffect, useMemo, useRef } from "react"
import { Printer, Calendar, FileSpreadsheet, ChevronLeft } from "lucide-react"
import Link from "next/link"
import { MaintenanceHeader } from "@/components/forms/MaintenanceHeader"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"
import { PmcLinkedSchedulePanel } from "@/components/forms/PmcLinkedSchedulePanel"
import { getPmrMachinesForPeriod } from "@/lib/gmp/pmrMachines"
import type { LinkedPmcScheduleItem } from "@/lib/reminders/pm-pmr-sync"
import { getPreventiveMaintenanceRecords } from "../../pmr/actions"

function formatSignatureDate(d: string | Date | null) {
  if (!d) return ""
  const date = new Date(d)
  return date.toLocaleDateString("en-GB")
}

export function MaintenancePMRReportClient() {
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [year, setYear] = useState(new Date().getFullYear())
  const [records, setRecords] = useState<any[]>([])
  const [pmcSchedule, setPmcSchedule] = useState<LinkedPmcScheduleItem[]>([])
  const editVersion = useGmpEditVersion()
  const [loading, setLoading] = useState(false)
  const printRef = useRef<HTMLDivElement>(null)

  const machineColumns = useMemo(() => getPmrMachinesForPeriod(year, month), [year, month])
  const isExtendedLayout = machineColumns.length > 17

  const monthNames = [
    "January", "February", "March", "April", "May", "June", 
    "July", "August", "September", "October", "November", "December"
  ]

  useEffect(() => {
    async function fetchRecords() {
      setLoading(true)
      const res = await getPreventiveMaintenanceRecords(month, year)
      if (res.success) {
        setRecords(res.data || [])
        setPmcSchedule((res as { pmcSchedule?: LinkedPmcScheduleItem[] }).pmcSchedule || [])
      }
      setLoading(false)
    }
    fetchRecords()
  }, [month, year, editVersion])

  function handlePrint() {
    const title = `PREVENTIVE MAINTENANCE RECORDS ${monthNames[month-1].toUpperCase()} ${year}`
    document.title = title
    window.print()
    document.title = "All in One System"
  }

  return (
    <div className="max-w-[1400px] mx-auto">
      {/* Controls */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-8 print:hidden flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/forms/maintenance/reports" className="p-2 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors">
            <ChevronLeft className="w-5 h-5 text-gray-700" />
          </Link>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-violet-100 rounded-xl flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-violet-700" />
            </div>
            <div>
              <h1 className="font-black uppercase tracking-tight text-xl">Preventive Maintenance</h1>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest">SGMP/03/PMR</p>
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
              {monthNames.map((m, i) => (
                <option key={i} value={i + 1}>{m}</option>
              ))}
            </select>
            <span className="text-gray-300 mx-2">|</span>
            <select 
              value={year} 
              onChange={(e) => setYear(Number(e.target.value))}
              className="bg-transparent font-bold text-sm outline-none cursor-pointer pr-2"
            >
              {Array.from(new Set([2026, 2027, year - 1, year, year + 1])).sort().map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </div>

          <GmpExcelExportButton formType="pmr" month={month} year={year} />

          <button 
            onClick={handlePrint}
            disabled={records.length === 0}
            className="flex items-center px-5 py-3 bg-violet-700 hover:bg-violet-800 text-white rounded-xl font-black uppercase tracking-wider text-sm transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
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
          <p className="text-gray-500 font-medium">There are no preventive maintenance records for {monthNames[month-1]} {year}.</p>
        </div>
      ) : (
        <div ref={printRef} className="print-layout">
          <style>{`
            @media print {
              @page { 
                size: A4 portrait; 
                margin: 5mm 6mm; 
              }
              * {
                -webkit-print-color-adjust: exact !important;
                print-color-adjust: exact !important;
              }
              body {
                background: white !important;
                color: black !important;
              }
              .print-page {
                page-break-after: always;
                break-after: page;
              }
              table.print-compact-table {
                border-collapse: collapse !important;
                border: 1px solid #000 !important;
                width: 100% !important;
              }
              table.print-compact-table th,
              table.print-compact-table td {
                border: 1px solid #000 !important;
                border-top: 1px solid #000 !important;
                border-bottom: 1px solid #000 !important;
                border-left: 1px solid #000 !important;
                border-right: 1px solid #000 !important;
                padding: 1px 1px !important;
              }
            }
          `}</style>
          <div className="print-page bg-white p-8 shadow-sm border border-gray-100 mb-8 rounded-2xl print:shadow-none print:border-none print:p-0 print:m-0 print:rounded-none overflow-x-auto print:overflow-visible">
            
            {/* Header */}
            <MaintenanceHeader
              title="PREVENTIVE MAINTENANCE RECORDS"
              recNo="SGMP/03/PMR"
              issueNo="1/10/2022"
              revNo="3"
              effectiveDate="1/7/2026"
            />

            <div className="flex justify-between items-center mb-4 text-sm font-bold text-black font-sans uppercase">
              <div>MONTH: <span className="underline ml-1 px-4">{monthNames[month - 1]}</span></div>
              <div>YEAR: <span className="underline ml-1 px-4">{year}</span></div>
            </div>

            {/* Data Table */}
            <table className="w-full text-[9px] border-collapse border border-black text-center print-compact-table">
              <thead>
                <tr className="bg-gray-200 print:bg-gray-200">
                  <th rowSpan={2} className="border border-black p-0.5 w-11 align-middle text-[9px] font-bold">DATE</th>
                  <th rowSpan={2} className="border border-black p-0.5 w-9 align-middle text-[9px] font-bold">LINE</th>
                  <th colSpan={machineColumns.length} className="border border-black p-1 text-[10px] font-bold tracking-wider">MAINTENANCE ACTIVITY</th>
                  <th colSpan={2} className="border border-black p-1 text-[10px] font-bold tracking-wider">VERIFICATION</th>
                </tr>
                <tr className="bg-gray-200 print:bg-gray-200 h-36">
                  {machineColumns.map((m) => (
                    <th key={m.key} className="border border-black p-0.5 font-bold align-bottom">
                      <div
                        className={`mx-auto whitespace-nowrap font-bold tracking-tight leading-none ${
                          isExtendedLayout ? "text-[8.5px]" : "text-[9px]"
                        }`}
                        style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
                      >
                        {m.reportLabel}
                      </div>
                    </th>
                  ))}
                  <th className="border border-black p-0.5 font-bold align-bottom min-w-[36px]">
                      <div className="mx-auto whitespace-nowrap text-[9px] font-bold tracking-tight leading-none" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
                        CHECKED BY
                      </div>
                  </th>
                  <th className="border border-black p-0.5 font-bold align-bottom min-w-[36px]">
                      <div className="mx-auto whitespace-nowrap text-[9px] font-bold tracking-tight leading-none" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
                        VERIFIED BY
                      </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {records.map((record, index) => (
                  <tr key={record.id} className="h-8">
                    <td className="border border-black p-0.5 font-bold text-[8.5px] whitespace-nowrap"><GmpRowEditButton formType="pmr" id={record.id} className="mr-0.5" />{formatSignatureDate(record.date)}</td>
                    <td className="border border-black p-0.5 font-bold text-[8.5px]">{record.line}</td>
                    
                    {machineColumns.map((m) => (
                      <td key={m.key} className="border border-black p-0.5 font-black text-black text-[12px] leading-none">
                        {record[m.key] ? "✓" : "\u00A0"}
                      </td>
                    ))}

                    <td className="border border-black p-0 relative min-w-[36px]">
                      {record.performedSignature && (
                        <div className="absolute top-0.5 left-0.5 right-0.5 h-4 flex items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={record.performedSignature} alt="Sig" className="max-w-full max-h-full object-contain" />
                        </div>
                      )}
                      <span className="absolute bottom-0.5 left-0.5 right-0.5 text-[7.5px] text-black font-bold truncate block text-center">{record.checkedBy}</span>
                    </td>
                    <td className="border border-black p-0 relative min-w-[36px]">
                      {record.verifiedSignature && (
                        <div className="absolute top-0.5 left-0.5 right-0.5 h-4 flex items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={record.verifiedSignature} alt="Sig" className="max-w-full max-h-full object-contain" />
                        </div>
                      )}
                      <span className="absolute bottom-0.5 left-0.5 right-0.5 text-[7.5px] text-black font-bold truncate block text-center">{record.verifiedBy || "\u00A0"}</span>
                    </td>
                  </tr>
                ))}
                
                {/* Fill empty rows to make it look like a full page if there are few records */}
                {Array.from({ length: Math.max(0, 15 - records.length) }).map((_, idx) => (
                  <tr key={`empty-${idx}`} className="h-8">
                    <td className="border border-black p-0.5">&nbsp;</td>
                    <td className="border border-black p-0.5">&nbsp;</td>
                    {machineColumns.map((m) => <td key={m.key} className="border border-black p-0.5">&nbsp;</td>)}
                    <td className="border border-black p-0.5">&nbsp;</td>
                    <td className="border border-black p-0.5">&nbsp;</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {!loading && (
        <PmcLinkedSchedulePanel
          items={pmcSchedule}
          monthLabel={monthNames[month - 1]}
          year={year}
          mode="pmr"
        />
      )}
    </div>
  )
}
