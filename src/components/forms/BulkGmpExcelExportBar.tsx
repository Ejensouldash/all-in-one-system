"use client"

import { useState } from "react"
import { Calendar, Download, FileSpreadsheet, Loader2 } from "lucide-react"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

export function BulkGmpExcelExportBar({ totalForms = 43 }: { totalForms?: number }) {
  const now = new Date()
  const [month, setMonth] = useState(now.getMonth() + 1)
  const [year, setYear] = useState(now.getFullYear())
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState("")

  async function handleExportAll() {
    if (exporting) return
    setExporting(true)
    setError("")
    try {
      const res = await fetch(`/api/forms/maintenance/export-excel/all?month=${month}&year=${year}`)
      if (!res.ok) {
        let msg = "Gagal menjana fail Excel pukal."
        try {
          const j = await res.json()
          if (j?.error) msg = j.error
        } catch {
          // ignore
        }
        throw new Error(msg)
      }
      const blob = await res.blob()
      const disposition = res.headers.get("Content-Disposition") || ""
      const match = disposition.match(/filename="?([^";]+)"?/i)
      const filename = match?.[1] || `GMP_All_${totalForms}_Forms_${year}-${String(month).padStart(2, "0")}.xlsx`

      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Gagal memuat turun Excel.")
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-emerald-200/80 shadow-sm p-4 sm:p-5 mb-8">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-black uppercase tracking-wider text-gray-900">
              Export Semua {totalForms} Borang GMP ke Excel
            </h2>
            <p className="text-xs text-gray-500 font-medium mt-0.5">
              Jana 1 fail Excel multi-sheet lengkap dengan header rasmi (BubblesO2, Rec. No, Issue No, Rev No, Effective Date &amp; jadual) bagi semua {totalForms} borang mengikut bulan/tahun dipilih.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center bg-gray-50 px-3 py-2 rounded-xl border border-gray-200">
            <Calendar className="w-4 h-4 text-gray-500 mr-2" />
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="bg-transparent font-bold text-xs outline-none cursor-pointer"
            >
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </select>
            <span className="text-gray-300 mx-2">|</span>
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
          </div>

          <button
            type="button"
            onClick={handleExportAll}
            disabled={exporting}
            className="inline-flex items-center px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase tracking-wider text-xs shadow-md transition-colors disabled:opacity-50"
          >
            {exporting ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Download className="w-4 h-4 mr-2" />
            )}
            {exporting ? `Menjana ${totalForms} Sheet...` : `Export All ${totalForms} (Excel)`}
          </button>
        </div>
      </div>

      {error && (
        <p className="mt-3 text-xs font-bold text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
          {error}
        </p>
      )}
    </div>
  )
}
