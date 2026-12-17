"use client"

import { useState, useEffect, useMemo } from "react"
import { getMonthlyDistributionReport } from "@/app/actions/warehouse-reports"
import { GMPHeader } from "@/components/GMPHeader"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import {
  MFG_BLANK_ROWS,
  MFG_DOC,
  MFG_MONTH_NAMES,
  groupMfgRows,
  mfgRowQuantities,
  mfgSkuLabel,
  showMfgQty,
  type MfgReportRow,
} from "@/lib/warehouse/monthlyFinishedGoods"

export default function MonthlyReportPage() {
  const [month, setMonth] = useState(new Date().getMonth() + 1)
  const [year, setYear] = useState(new Date().getFullYear())
  const [reportData, setReportData] = useState<MfgReportRow[]>([])
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [isSignModalOpen, setIsSignModalOpen] = useState(false)
  const [signature, setSignature] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<'print' | 'excel' | null>(null)

  useEffect(() => {
    let cancelled = false
    async function fetchData() {
      setLoading(true)
      const res = await getMonthlyDistributionReport(month, year)
      if (cancelled) return
      if (res.success && res.data) {
        setReportData(res.data as MfgReportRow[])
      }
      setLoading(false)
    }
    fetchData()
    return () => {
      cancelled = true
    }
  }, [month, year])

  const groups = useMemo(() => groupMfgRows(reportData), [reportData])

  const handleAction = (action: 'print' | 'excel') => {
    if (signature) {
      executeAction(action, signature)
    } else {
      setPendingAction(action)
      setIsSignModalOpen(true)
    }
  }

  const handleSignatureConfirm = async (sigData: string) => {
    setSignature(sigData)
    setIsSignModalOpen(false)
    if (pendingAction) {
      executeAction(pendingAction, sigData)
      setPendingAction(null)
    }
  }

  const executeAction = (action: 'print' | 'excel', sig: string) => {
    if (action === 'print') {
      setTimeout(() => window.print(), 300)
    } else {
      exportToExcel(sig)
    }
  }

  const exportToExcel = async (sig: string) => {
    setExporting(true)
    try {
      const { exportMonthlyFinishedGoodsExcel } = await import("@/lib/excel/exportMonthlyFinishedGoodsExcel")
      await exportMonthlyFinishedGoodsExcel({ groups, month, year, signatureSrc: sig })
    } catch (err) {
      console.error("Monthly Finished Good Excel export failed", err)
      alert("Export Excel gagal. Sila cuba lagi.")
    } finally {
      setExporting(false)
    }
  }

  const cell = "border border-black px-1.5 py-1.5 text-center align-middle"
  const head = `${cell} font-bold bg-gray-100 leading-tight`

  return (
    <div className="bg-white min-h-screen text-black p-4 sm:p-8 font-sans print:p-0 print:bg-white max-w-7xl mx-auto">
      <div className="print:hidden mb-6 flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-black uppercase">Monthly Finished Goods</h2>
          <p className="text-sm text-gray-500 font-bold">Auto-calculated monthly summary based on DOs and Transfers.</p>
        </div>
        <div className="flex gap-4">
          <select
            value={month}
            onChange={(e) => setMonth(Number(e.target.value))}
            className="border-2 border-gray-300 p-2 font-bold focus:border-purple-500 outline-none"
          >
            {MFG_MONTH_NAMES.map((m, i) => (
              <option key={i+1} value={i+1}>{m}</option>
            ))}
          </select>
          <input
            type="number"
            value={year}
            onChange={(e) => setYear(Number(e.target.value))}
            className="border-2 border-gray-300 p-2 font-bold focus:border-purple-500 outline-none w-24"
          />
          <button
            onClick={() => handleAction('excel')}
            disabled={exporting || loading}
            className="bg-green-600 text-white px-6 py-2 font-bold uppercase hover:bg-green-800 transition-colors disabled:opacity-60"
          >
            {exporting ? "Exporting..." : "Export Excel"}
          </button>
          <button
            onClick={() => handleAction('print')}
            disabled={loading}
            className="bg-black text-white px-6 py-2 font-bold uppercase hover:bg-gray-800 transition-colors disabled:opacity-60"
          >
            Print PDF
          </button>
        </div>
      </div>

      <style>{`
        /* Rows of one date + product group: thick rule above the first row, no rule between
           the following rows in DATE / PRODUCT TYPE so those two columns read as merged. */
        .mfg-table td.mfg-grp { border-top-width: 2px; }
        .mfg-table td.mfg-cont { border-top-style: hidden; }
        @media print {
          @page { size: A4 landscape; margin: 8mm; }
          .print-wrapper { width: 100%; }
          .mfg-scroll { overflow: visible !important; }
          .mfg-table { width: 100%; min-width: 0 !important; font-size: 8.5px; }
          .mfg-table th, .mfg-table td { padding: 3px 2px; }
          .mfg-table th { background-color: #f3f4f6 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .mfg-table thead { display: table-header-group; }
          .mfg-table tbody tr { break-inside: avoid; }
          .mfg-sig { height: 14px; }
        }
      `}</style>

      <div className="print-wrapper">
        <GMPHeader
          documentTitle={MFG_DOC.title}
          documentNumber={MFG_DOC.documentNumber}
          issue={MFG_DOC.issue}
          date={MFG_DOC.date}
        />

        <div className="text-center mb-6">
          <h1 className="font-black text-xl uppercase underline">Monthly Finished Good Report</h1>
          <p className="font-bold text-sm mt-1 uppercase">MONTH: {MFG_MONTH_NAMES[month-1]} {year}</p>
        </div>

        {loading ? (
          <div className="text-center p-10 font-bold text-gray-500">Calculating data...</div>
        ) : (
          <div className="mfg-scroll overflow-x-auto">
            <table className="mfg-table w-full min-w-[1100px] border-collapse border border-black text-[11px]">
              <thead>
                <tr>
                  <th rowSpan={2} className={`${head} w-[7%]`}>DATE</th>
                  <th rowSpan={2} className={`${head} w-[8%]`}>PRODUCT TYPE</th>
                  <th rowSpan={2} className={`${head} w-[8%]`}>BATCH NO</th>
                  <th rowSpan={2} className={`${head} w-[8%]`}>PRODUCTION DATE</th>
                  <th colSpan={2} className={head}>BALANCE IN WAREHOUSE</th>
                  <th colSpan={2} className={head}>TRANSFER IN</th>
                  <th colSpan={2} className={head}>TRANSFER OUT</th>
                  <th colSpan={2} className={head}>BALANCE CARRY FORWARD</th>
                  <th rowSpan={2} className={`${head} w-[9%]`}>PREPARED BY</th>
                  <th rowSpan={2} className={`${head} w-[9%]`}>VERIFIED BY</th>
                </tr>
                <tr>
                  {[0, 1, 2, 3].map((i) => (
                    <QtyRemarkHeads key={i} head={head} />
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((group) =>
                  group.rows.map((row, i) => {
                    const q = mfgRowQuantities(row)
                    const first = i === 0
                    const sep = first ? "mfg-grp" : ""
                    // No rowSpan here: a tall rowSpan block cannot break across printed pages,
                    // so Chrome pushed the whole table to page 2.
                    const merged = first ? "mfg-grp" : "mfg-cont"
                    return (
                      <tr key={`${group.key}|${row.batchNumber}`}>
                        <td className={`${cell} ${merged} font-bold align-top`}>{first ? group.date : ""}</td>
                        <td className={`${cell} ${merged} font-bold uppercase align-top`}>{first ? mfgSkuLabel(group.sku) : ""}</td>
                        <td className={`${cell} ${sep} font-bold uppercase`}>{row.batchNumber}</td>
                        <td className={`${cell} ${sep}`}>{row.productionDate}</td>
                        <td className={`${cell} ${sep}`}>{showMfgQty(q.opening)}</td>
                        <td className={`${cell} ${sep}`}></td>
                        <td className={`${cell} ${sep}`}>{showMfgQty(q.in)}</td>
                        <td className={`${cell} ${sep}`}></td>
                        <td className={`${cell} ${sep}`}>{showMfgQty(q.out)}</td>
                        <td className={`${cell} ${sep}`}></td>
                        <td className={`${cell} ${sep} font-bold`}>{showMfgQty(q.closing)}</td>
                        <td className={`${cell} ${sep}`}></td>
                        <td className={`${cell} ${sep}`}>{row.preparedBy}</td>
                        <td className={`${cell} ${sep} py-0.5`}>
                          {signature && (
                            <img src={signature} alt="Verified signature" className="mfg-sig h-5 max-w-full mx-auto object-contain" />
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
                {groups.length === 0 && (
                  <tr>
                    <td colSpan={14} className={`${cell} p-6 italic text-gray-500`}>
                      No data for this month. Set opening stock if this is the first month.
                    </td>
                  </tr>
                )}
                {Array.from({ length: MFG_BLANK_ROWS }).map((_, i) => (
                  <tr key={`blank-${i}`} className="hidden print:table-row">
                    {Array.from({ length: 14 }).map((__, c) => (
                      <td key={c} className={`${cell} ${i === 0 ? "mfg-grp" : ""}`}>&nbsp;</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <GenericSignatureModal
        isOpen={isSignModalOpen}
        onClose={() => {
          setIsSignModalOpen(false)
          setPendingAction(null)
        }}
        onConfirm={handleSignatureConfirm}
        userName="Authorized Personnel"
        role="Warehouse Approver"
        title="Approve Monthly Report"
      />
    </div>
  )
}

/** The QTY (BOX) / REMARK (PALLET) pair under each quantity heading. */
function QtyRemarkHeads({ head }: { head: string }) {
  return (
    <>
      <th className={`${head} w-[6%]`}>QTY (BOX)</th>
      <th className={`${head} w-[6%]`}>REMARK (PALLET)</th>
    </>
  )
}
