"use client"

import { useState } from "react"
import { FileSpreadsheet, Loader2 } from "lucide-react"

interface GmpExcelExportButtonProps {
  formType: string
  month?: number
  year?: number
  area?: string
  search?: string
  label?: string
  className?: string
  disabled?: boolean
}

export function GmpExcelExportButton({
  formType,
  month,
  year,
  area,
  search,
  label = "Export Excel",
  className,
  disabled = false,
}: GmpExcelExportButtonProps) {
  const [exporting, setExporting] = useState(false)

  async function handleExport() {
    if (exporting || disabled) return
    setExporting(true)
    try {
      const params = new URLSearchParams({ formType })
      if (month !== undefined) params.set("month", String(month))
      if (year !== undefined) params.set("year", String(year))
      if (area) params.set("area", area)
      if (search && search.trim()) params.set("search", search.trim())

      const res = await fetch(`/api/forms/maintenance/export-excel?${params.toString()}`)
      if (!res.ok) {
        let msg = "Gagal menjana fail Excel."
        try {
          const json = await res.json()
          if (json?.error) msg = json.error
        } catch {
          // ignore parse error
        }
        throw new Error(msg)
      }

      const blob = await res.blob()
      const disposition = res.headers.get("Content-Disposition") || ""
      const match = disposition.match(/filename="?([^";]+)"?/i)
      const filename = match?.[1] || `GMP_${formType}.xlsx`

      const url = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = filename
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch (err: any) {
      alert(err?.message || "Gagal memuat turun Excel.")
    } finally {
      setExporting(false)
    }
  }

  return (
    <button
      type="button"
      onClick={handleExport}
      disabled={disabled || exporting}
      className={
        className ||
        "inline-flex items-center px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-black uppercase tracking-wider text-xs transition-colors shadow-md disabled:opacity-50 disabled:cursor-not-allowed print:hidden"
      }
    >
      {exporting ? (
        <Loader2 className="w-4 h-4 mr-2 animate-spin" />
      ) : (
        <FileSpreadsheet className="w-4 h-4 mr-2" />
      )}
      {exporting ? "Generating..." : label}
    </button>
  )
}
