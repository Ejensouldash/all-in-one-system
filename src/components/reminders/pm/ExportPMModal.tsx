"use client"

import { useState } from "react"
import {
  FileText,
  FileSpreadsheet,
  ShieldCheck,
  Building2,
  Lock,
  Calendar,
  X,
  Loader2,
  CheckCircle2,
  SlidersHorizontal,
} from "lucide-react"
import { ModalShell } from "../ModalShell"
import { buttonClass } from "./PMFields"

interface ExportPMModalProps {
  open: boolean
  onClose: () => void
  initialFormat?: "pdf" | "excel"
  scope?: "PM" | "DAILY"
  defaultFrom: string
  defaultTo: string
  currentYear: number
  currentMonth: number
  onSuccess?: (msg: string) => void
  onError?: (msg: string) => void
}

export function ExportPMModal({
  open,
  onClose,
  initialFormat = "pdf",
  scope = "PM",
  defaultFrom,
  defaultTo,
  currentYear,
  currentMonth,
  onSuccess,
  onError,
}: ExportPMModalProps) {
  const [format, setFormat] = useState<"pdf" | "excel">(initialFormat)
  const [mode, setMode] = useState<"INTERNAL" | "AUDITOR">("AUDITOR")

  // Date Range state
  const [rangePreset, setRangePreset] = useState<"full" | "month" | "year" | "custom">(
    initialFormat === "excel" && scope === "PM" ? "full" : "month"
  )
  const [fromDate, setFromDate] = useState(
    initialFormat === "excel" && scope === "PM" ? "2026-01-01" : defaultFrom
  )
  const [toDate, setToDate] = useState(
    initialFormat === "excel" && scope === "PM" ? "2027-03-31" : defaultTo
  )

  // Auditor Mode Toggles
  const [hideInternalNotes, setHideInternalNotes] = useState(true)
  const [hideOverduePending, setHideOverduePending] = useState(false)
  const [hidePersonalContact, setHidePersonalContact] = useState(false)
  const [hideSignatures, setHideSignatures] = useState(false)

  const [downloading, setDownloading] = useState(false)

  // Handle Range Preset changes
  const applyPreset = (preset: "full" | "month" | "year" | "custom") => {
    setRangePreset(preset)
    if (preset === "full") {
      setFromDate("2026-01-01")
      setToDate("2027-03-31")
    } else if (preset === "month") {
      const m = String(currentMonth + 1).padStart(2, "0")
      const start = `${currentYear}-${m}-01`
      const lastDay = new Date(Date.UTC(currentYear, currentMonth + 1, 0)).getUTCDate()
      const end = `${currentYear}-${m}-${String(lastDay).padStart(2, "0")}`
      setFromDate(start)
      setToDate(end)
    } else if (preset === "year") {
      setFromDate(`${currentYear}-01-01`)
      setToDate(`${currentYear}-12-31`)
    }
  }

  // Handle Export Download Action
  const handleDownload = async () => {
    setDownloading(true)
    try {
      const endpoint = format === "pdf" ? "/api/reminders/pm/export/pdf" : "/api/reminders/pm/export/excel"
      const params = new URLSearchParams()
      params.set("from", fromDate)
      params.set("to", toDate)
      params.set("mode", mode)
      params.set("scope", scope)

      if (mode === "AUDITOR") {
        if (hideInternalNotes) params.set("hideInternalNotes", "true")
        if (hideOverduePending) params.set("hideOverduePending", "true")
        if (hidePersonalContact) params.set("hidePersonalContact", "true")
        if (hideSignatures) params.set("hideSignatures", "true")
      }

      const url = `${endpoint}?${params.toString()}`

      // Fetch file as blob to guarantee error handling and clean download
      const res = await fetch(url)
      if (!res.ok) {
        const json = await res.json().catch(() => null)
        throw new Error(json?.error || `Failed to generate ${format.toUpperCase()} file.`)
      }

      const blob = await res.blob()
      const disposition = res.headers.get("Content-Disposition")
      let filename = `SGMP03_${mode}_${fromDate}_to_${toDate}.${format === "pdf" ? "pdf" : "xlsx"}`
      if (disposition && disposition.includes("filename=")) {
        const match = disposition.match(/filename="?([^"]+)"?/)
        if (match && match[1]) filename = match[1]
      }

      const blobUrl = window.URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = blobUrl
      a.download = filename
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(blobUrl)
      document.body.removeChild(a)

      onSuccess?.(`${format.toUpperCase()} file (${mode === "AUDITOR" ? "External Audit" : "Internal"}) successfully downloaded.`)
      onClose()
    } catch (err: unknown) {
      console.error("Export download error:", err)
      onError?.(err instanceof Error ? err.message : "An unexpected error occurred while downloading file.")
    } finally {
      setDownloading(false)
    }
  }

  return (
    <ModalShell open={open} onClose={onClose} maxWidth="max-w-lg">
      <div className="p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between border-b pb-3">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                format === "pdf" ? "bg-rose-100 text-rose-600" : "bg-emerald-100 text-emerald-700"
              }`}
            >
              {format === "pdf" ? <FileText className="h-5 w-5" /> : <FileSpreadsheet className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="text-lg font-black text-gray-900">
                Export SGMP-03 {scope === "DAILY" ? "Daily Routines" : "PM Schedule"} ({format.toUpperCase()})
              </h3>
              <p className="text-xs text-gray-500">
                Select report target, date range, and auditor privacy filters.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Format Switcher */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
            File Format
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setFormat("pdf")}
              className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-bold transition ${
                format === "pdf"
                  ? "border-rose-500 bg-rose-50 text-rose-700 ring-2 ring-rose-500/20"
                  : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              <FileText className="h-4 w-4" /> PDF (Official Report & Certification)
            </button>
            <button
              type="button"
              onClick={() => setFormat("excel")}
              className={`flex items-center justify-center gap-2 rounded-xl border p-2.5 text-xs font-bold transition ${
                format === "excel"
                  ? "border-emerald-500 bg-emerald-50 text-emerald-700 ring-2 ring-emerald-500/20"
                  : "border-gray-200 bg-white text-gray-600 hover:bg-gray-50"
              }`}
            >
              <FileSpreadsheet className="h-4 w-4" /> Excel (4-Tab Schedule & Logs)
            </button>
          </div>
        </div>

        {/* Mode Selector: Internal vs Auditor */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
            Report Target Audience *
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setMode("AUDITOR")}
              className={`flex flex-col items-start p-3 rounded-2xl border transition text-left ${
                mode === "AUDITOR"
                  ? "border-emerald-600 bg-emerald-50/50 ring-2 ring-emerald-600/20"
                  : "border-gray-200 bg-white hover:bg-gray-50"
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold text-xs text-emerald-800 mb-0.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                External Auditor Report
              </div>
              <p className="text-[11px] text-gray-500 leading-tight">
                Structured for GMP quality audits with sensitive internal remarks filtered.
              </p>
            </button>

            <button
              type="button"
              onClick={() => setMode("INTERNAL")}
              className={`flex flex-col items-start p-3 rounded-2xl border transition text-left ${
                mode === "INTERNAL"
                  ? "border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-600/20"
                  : "border-gray-200 bg-white hover:bg-gray-50"
              }`}
            >
              <div className="flex items-center gap-1.5 font-bold text-xs text-indigo-800 mb-0.5">
                <Building2 className="h-4 w-4 text-indigo-600 shrink-0" />
                Internal Management Report (Full)
              </div>
              <p className="text-[11px] text-gray-500 leading-tight">
                All internal breakdown notes, overdue logs, and technical records displayed without restriction.
              </p>
            </button>
          </div>
        </div>

        {/* Auditor Custom Filters (Visible only in Auditor Mode) */}
        {mode === "AUDITOR" && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-xs font-bold text-emerald-800">
              <span className="flex items-center gap-1.5">
                <SlidersHorizontal className="h-3.5 w-3.5" /> Auditor Filter Options
              </span>
              <span className="text-[10px] font-normal text-emerald-600">Customizable</span>
            </div>

            <div className="space-y-2 text-xs text-gray-700">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideInternalNotes}
                  onChange={(e) => setHideInternalNotes(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Hide internal failure notes / sensitive technical remarks</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideOverduePending}
                  onChange={(e) => setHideOverduePending(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Hide overdue tasks (Only show compliant / completed records)</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hidePersonalContact}
                  onChange={(e) => setHidePersonalContact(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Hide personal staff names (Use official designations)</span>
              </label>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={hideSignatures}
                  onChange={(e) => setHideSignatures(e.target.checked)}
                  className="rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                />
                <span>Hide signature images (Use typed status only)</span>
              </label>
            </div>
          </div>
        )}

        {/* Date Range Presets */}
        <div>
          <label className="block text-xs font-bold uppercase tracking-wider text-gray-500 mb-1.5">
            Report Date Range
          </label>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {scope === "PM" && (
              <button
                type="button"
                onClick={() => applyPreset("full")}
                className={`px-3 py-1 text-xs font-bold rounded-lg transition ${
                  rangePreset === "full"
                    ? "bg-emerald-600 text-white shadow-xs"
                    : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                }`}
              >
                Full Schedule (Jan 2026 – Mar 2027)
              </button>
            )}
            <button
              type="button"
              onClick={() => applyPreset("month")}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition ${
                rangePreset === "month"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              This Month
            </button>
            <button
              type="button"
              onClick={() => applyPreset("year")}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition ${
                rangePreset === "year"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              This Year ({currentYear})
            </button>
            <button
              type="button"
              onClick={() => applyPreset("custom")}
              className={`px-3 py-1 text-xs font-bold rounded-lg transition ${
                rangePreset === "custom"
                  ? "bg-indigo-600 text-white shadow-xs"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              Custom Range
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <span className="text-gray-400 font-medium block mb-1">From:</span>
              <input
                type="date"
                value={fromDate}
                onChange={(e) => {
                  setRangePreset("custom")
                  setFromDate(e.target.value)
                }}
                className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold text-gray-800 outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <span className="text-gray-400 font-medium block mb-1">To:</span>
              <input
                type="date"
                value={toDate}
                onChange={(e) => {
                  setRangePreset("custom")
                  setToDate(e.target.value)
                }}
                className="w-full rounded-xl border border-gray-200 bg-white p-2 text-xs font-bold text-gray-800 outline-none focus:border-indigo-500"
              />
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-2 pt-3 border-t border-gray-100">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-gray-200 bg-white px-4 py-2 text-xs font-bold text-gray-700 hover:bg-gray-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownload}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold text-white shadow-sm transition ${
              format === "pdf"
                ? "bg-rose-600 hover:bg-rose-700"
                : "bg-emerald-600 hover:bg-emerald-700"
            } disabled:opacity-50`}
          >
            {downloading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Generating & Downloading…
              </>
            ) : (
              <>
                {format === "pdf" ? <FileText className="h-4 w-4" /> : <FileSpreadsheet className="h-4 w-4" />}
                Generate {format.toUpperCase()} ({mode === "AUDITOR" ? "Auditor" : "Internal"})
              </>
            )}
          </button>
        </div>
      </div>
    </ModalShell>
  )
}
