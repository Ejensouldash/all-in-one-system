"use client"

import { useState, useEffect, useMemo } from "react"
import { getMonthlyDistributionReport } from "@/app/actions/warehouse-reports"
import { GenericSignatureModal } from "@/components/forms/GenericSignatureModal"
import { useUserSignature } from "@/components/providers/UserSignatureContext"
import { MonthlyFinishedGoodsDocument } from "@/components/warehouse/MonthlyFinishedGoodsDocument"
import {
  MFG_MONTH_NAMES,
  groupMfgRows,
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
  // The verifier is whoever is signed in and signs the approval.
  const userSig = useUserSignature()
  const verifierName = userSig?.userName ?? null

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
      await exportMonthlyFinishedGoodsExcel({ groups, month, year, signatureSrc: sig, verifierName })
    } catch (err) {
      console.error("Monthly Finished Good Excel export failed", err)
      alert("Export Excel gagal. Sila cuba lagi.")
    } finally {
      setExporting(false)
    }
  }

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

      {loading ? (
        <div className="text-center p-10 font-bold text-gray-500">Calculating data...</div>
      ) : (
        <MonthlyFinishedGoodsDocument
          groups={groups}
          month={month}
          year={year}
          signature={signature}
          verifierName={verifierName}
        />
      )}

      <GenericSignatureModal
        isOpen={isSignModalOpen}
        onClose={() => {
          setIsSignModalOpen(false)
          setPendingAction(null)
        }}
        onConfirm={handleSignatureConfirm}
        userName={verifierName || "Authorized Personnel"}
        role="Warehouse Approver"
        title="Approve Monthly Report"
      />
    </div>
  )
}

