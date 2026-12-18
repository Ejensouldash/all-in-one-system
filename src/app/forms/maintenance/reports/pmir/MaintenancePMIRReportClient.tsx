"use client"

import { GmpRowEditButton, useGmpEditVersion } from "@/components/forms/gmp-report-edit/GmpReportEdit"

import { useState, useEffect, useRef } from "react"
import { Printer, Calendar, FileSpreadsheet, ChevronLeft, PenTool, CheckCircle2 } from "lucide-react"
import Link from "next/link"
import { MaintenanceHeader } from "@/components/forms/MaintenanceHeader"
import { GmpExcelExportButton } from "@/components/forms/GmpExcelExportButton"
import { PmcLinkedSchedulePanel } from "@/components/forms/PmcLinkedSchedulePanel"
import type { LinkedPmcScheduleItem } from "@/lib/reminders/pm-pmr-sync"
import { getPreventiveMaintenanceInspections } from "../../pmir/actions"
import { batchVerifyMaintenanceRecords } from "@/app/actions/maintenance-summary"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import { PMIR_MR_VERIFIERS, normalizePmirMrVerifier } from "@/lib/maintenanceVerifiers"

function formatSignatureDate(d: string | Date | null) {
  if (!d) return ""
  const date = new Date(d)
  return date.toLocaleDateString("en-GB")
}

const MACHINE_KEYS = [
  { key: "autoScrambler", label: "AUTO SCRAMBLER" },
  { key: "threeInOne", label: "3 IN 1 MACHINE" },
  { key: "blower", label: "BLOWER MACHINE" },
  { key: "label", label: "LABEL MACHINE" },
  { key: "laser", label: "LASER MACHINE" },
  { key: "weighing", label: "WEIGHING MACHINE" },
  { key: "sealer", label: "SEALER MACHINE" },
  { key: "roboticArm", label: "ROBOTIC ARM MACHINE" },
  { key: "wrapping", label: "WRAPPING MACHINE" },
  { key: "sandFilter", label: "SAND FILTER" },
  { key: "carbonFilter", label: "ACTIVATED CARBON FILTER" },
  { key: "hollowMembrane", label: "HOLLOW MEMBRANE FILTER" },
  { key: "uvMachine", label: "UV MACHINE" },
  { key: "airCompressor", label: "AIR COMPRESSOR" },
  { key: "rawWaterPump", label: "RAW WATER TANK PUMP" },
  { key: "rawTank", label: "RAW TANK" },
  { key: "filteredTank", label: "FILTERED TANK" },
  { key: "well", label: "WELL" },
  { key: "rinsing", label: "UV MACHINE RINSING" },
  { key: "filling", label: "UV MACHINE FILLING" },
]

export function MaintenancePMIRReportClient({
  userName = "Firdaus",
  userSignatureUrl = null,
  canVerify = true,
}: {
  userName?: string
  userSignatureUrl?: string | null
  canVerify?: boolean
}) {
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [year, setYear] = useState(new Date().getFullYear())
  const [records, setRecords] = useState<any[]>([])
  const [pmcSchedule, setPmcSchedule] = useState<LinkedPmcScheduleItem[]>([])
  const editVersion = useGmpEditVersion()
  const [loading, setLoading] = useState(false)
  const [isBatchSignModalOpen, setIsBatchSignModalOpen] = useState(false)
  const [isBatchSigning, setIsBatchSigning] = useState(false)
  const [batchSuccessMsg, setBatchSuccessMsg] = useState("")
  const [errorMsg, setErrorMsg] = useState("")
  const printRef = useRef<HTMLDivElement>(null)

  const monthNames = [
    "January", "February", "March", "April", "May", "June", 
    "July", "August", "September", "October", "November", "December"
  ]

  async function fetchRecords() {
    setLoading(true)
    const res = await getPreventiveMaintenanceInspections(month, year)
    if (res.success) {
      setRecords(res.data || [])
      setPmcSchedule((res as { pmcSchedule?: LinkedPmcScheduleItem[] }).pmcSchedule || [])
    }
    setLoading(false)
  }

  useEffect(() => {
    fetchRecords()
  }, [month, year, editVersion])

  const unverifiedRecords = records.filter((r) => !r.verifiedBy && !r.verifiedSignature)

  async function handleBatchVerify(signature: string, selectedVerifier?: string) {
    if (unverifiedRecords.length === 0) return
    const verifier = normalizePmirMrVerifier(selectedVerifier || "Firdaus") || "Firdaus"
    setIsBatchSigning(true)
    setErrorMsg("")
    try {
      const ids = unverifiedRecords.map((r) => r.id)
      const res = await batchVerifyMaintenanceRecords("pmir", ids, verifier, signature)
      if (res.success) {
        setIsBatchSignModalOpen(false)
        setBatchSuccessMsg(`Berjaya mengesahkan ${ids.length} rekod PMIR atas nama ${verifier}!`)
        setTimeout(() => setBatchSuccessMsg(""), 6000)
        await fetchRecords()
      } else {
        setErrorMsg(res.error || "Gagal mengesahkan rekod secara pukal.")
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Ralat semasa mengesahkan rekod.")
    } finally {
      setIsBatchSigning(false)
    }
  }

  function handlePrint() {
    const title = `PREVENTIVE MAINTENANCE INSPECTION RECORDS ${monthNames[month-1].toUpperCase()} ${year}`
    document.title = title
    window.print()
    document.title = "All in One System"
  }

  return (
    <div className="max-w-[1400px] mx-auto">
      {batchSuccessMsg && (
        <div className="mb-6 p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex items-center space-x-3 text-emerald-800 font-bold print:hidden">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <span>{batchSuccessMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="mb-6 p-4 bg-rose-50 border border-rose-200 rounded-2xl flex items-center space-x-3 text-rose-800 font-bold print:hidden">
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Controls */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-6 mb-8 print:hidden flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <Link href="/forms/maintenance/reports" className="p-2 bg-gray-100 rounded-xl hover:bg-gray-200 transition-colors">
            <ChevronLeft className="w-5 h-5 text-gray-700" />
          </Link>
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
              <FileSpreadsheet className="w-5 h-5 text-indigo-700" />
            </div>
            <div>
              <h1 className="font-black uppercase tracking-tight text-xl">Preventive Maintenance</h1>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-widest">SGMP/03/PMIR</p>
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

          {canVerify && unverifiedRecords.length > 0 && (
            <button
              onClick={() => setIsBatchSignModalOpen(true)}
              disabled={isBatchSigning}
              className="flex items-center px-4 py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase tracking-wider text-xs transition-colors shadow-md disabled:opacity-50"
            >
              <PenTool className="w-4 h-4 mr-2" />
              {isBatchSigning ? "Mengesahkan..." : `Sahkan Semua (${unverifiedRecords.length})`}
            </button>
          )}

          <GmpExcelExportButton formType="pmir" month={month} year={year} />

          <button 
            onClick={handlePrint}
            disabled={records.length === 0}
            className="flex items-center px-5 py-3 bg-indigo-700 hover:bg-indigo-800 text-white rounded-xl font-black uppercase tracking-wider text-sm transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed"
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
          <p className="text-gray-500 font-medium">There are no preventive maintenance inspection records for {monthNames[month-1]} {year}.</p>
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
              title="PREVENTIVE MAINTENANCE INSPECTION RECORDS"
              recNo="SGMP/03/PMIR"
              issueNo="1/10/2022"
              revNo="2"
              effectiveDate="1/7/2026"
            />

            <div className="flex justify-between items-center mb-4 text-xs font-bold text-black font-sans uppercase">
              <div>MONTH: <span className="underline ml-1 px-4">{monthNames[month - 1]}</span></div>
              <div>YEAR: <span className="underline ml-1 px-4">{year}</span></div>
            </div>

            {/* Data Table */}
            <table className="w-full text-[8px] border-collapse border border-black text-center print-compact-table">
              <thead>
                <tr className="bg-gray-200 print:bg-gray-200">
                  <th rowSpan={2} className="border border-black p-0.5 w-9 align-middle text-[8px] font-bold">DATE</th>
                  <th rowSpan={2} className="border border-black p-0.5 w-8 align-middle text-[8px] font-bold">TIME</th>
                  <th rowSpan={2} className="border border-black p-0.5 w-8 align-middle text-[8px] font-bold">LINE</th>
                  <th colSpan={MACHINE_KEYS.length} className="border border-black p-0.5 text-[8.5px] font-bold">MAINTENANCE ACTIVITY</th>
                  <th colSpan={2} className="border border-black p-0.5 text-[8.5px] font-bold">VERIFICATION</th>
                </tr>
                <tr className="bg-gray-200 print:bg-gray-200 h-36">
                  {MACHINE_KEYS.map((m, i) => (
                    <th key={i} className="border border-black p-0.5 font-bold align-bottom">
                      <div className="mx-auto whitespace-nowrap text-[7.5px] font-bold tracking-tighter leading-none" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
                        {m.label}
                      </div>
                    </th>
                  ))}
                  <th className="border border-black p-0.5 font-bold align-bottom min-w-[34px]">
                      <div className="mx-auto whitespace-nowrap text-[7.5px] font-bold tracking-tighter leading-none" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
                        CHECKED BY
                      </div>
                  </th>
                  <th className="border border-black p-0.5 font-bold align-bottom min-w-[34px]">
                      <div className="mx-auto whitespace-nowrap text-[7.5px] font-bold tracking-tighter leading-none" style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}>
                        VERIFIED BY
                      </div>
                  </th>
                </tr>
              </thead>
              <tbody>
                {records.map((record) => (
                  <tr key={record.id} className="h-7">
                    <td className="border border-black p-0.5 font-bold text-[7.5px]"><GmpRowEditButton formType="pmir" id={record.id} className="mr-0.5" />{formatSignatureDate(record.date)}</td>
                    <td className="border border-black p-0.5 font-bold text-[7.5px]">{record.time}</td>
                    <td className="border border-black p-0.5 font-bold text-[7.5px]">{record.line || "\u00A0"}</td>
                    
                    {MACHINE_KEYS.map((m, i) => {
                      const isChecked = m.key === "laser" ? Boolean(record.laser || record.printer) : Boolean(record[m.key])
                      return (
                        <td key={i} className="border border-black p-0.5 font-black text-gray-800 text-[9px]">
                          {isChecked ? "✓" : "\u00A0"}
                        </td>
                      )
                    })}

                    <td className="border border-black p-0 relative min-w-[34px]">
                      {record.performedSignature && (
                        <div className="absolute top-0.5 left-0.5 w-8 h-4">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={record.performedSignature} alt="Sig" className="w-full h-full object-contain" />
                        </div>
                      )}
                      <span className="absolute bottom-0 left-0.5 text-[6.5px] text-gray-600 font-bold w-full truncate pr-0.5 text-left">{record.checkedBy}</span>
                    </td>
                    <td className="border border-black p-0 relative min-w-[34px]">
                      {record.verifiedSignature && (
                        <div className="absolute top-0.5 left-0.5 w-8 h-4">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={record.verifiedSignature} alt="Sig" className="w-full h-full object-contain" />
                        </div>
                      )}
                      <span className="absolute bottom-0 left-0.5 text-[6.5px] text-gray-600 font-bold w-full truncate pr-0.5 text-left">
                        {normalizePmirMrVerifier(record.verifiedBy) || (record.verifiedSignature ? "Firdaus" : "\u00A0")}
                      </span>
                    </td>
                  </tr>
                ))}
                
                {/* Fill empty rows to make it look like a full page if there are few records */}
                {Array.from({ length: Math.max(0, 15 - records.length) }).map((_, idx) => (
                  <tr key={`empty-${idx}`} className="h-7">
                    <td className="border border-black p-0.5">&nbsp;</td>
                    <td className="border border-black p-0.5">&nbsp;</td>
                    <td className="border border-black p-0.5">&nbsp;</td>
                    {MACHINE_KEYS.map((_, i) => <td key={i} className="border border-black p-0.5">&nbsp;</td>)}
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
          mode="pmir"
        />
      )}
      <GenericSignatureModal
        isOpen={isBatchSignModalOpen}
        onClose={() => setIsBatchSignModalOpen(false)}
        onConfirm={handleBatchVerify}
        userName={userName}
        role="Verifier"
        title={`Sahkan Semua (${unverifiedRecords.length} Rekod)`}
        description={`Pilih pengesah (Firdaus / Hasmi) dan tandatangan untuk mengesahkan ${unverifiedRecords.length} rekod PMIR bagi bulan ${monthNames[month - 1]} ${year}.`}
        defaultSignatureUrl={userSignatureUrl}
        verifierOptions={PMIR_MR_VERIFIERS}
        defaultVerifier={normalizePmirMrVerifier(userName) || "Firdaus"}
      />
    </div>
  )
}
