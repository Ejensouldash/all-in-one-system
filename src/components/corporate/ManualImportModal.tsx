"use client"

import { useState } from "react"
import {
  X,
  Upload,
  FileText,
  Sparkles,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react"
import type { OrgOption } from "./ExecutiveModal"

interface ManualImportModalProps {
  isOpen: boolean
  onClose: () => void
  onImported: () => void
  organizations: OrgOption[]
  defaultOrganizationId?: string
}

export function ManualImportModal(props: ManualImportModalProps) {
  if (!props.isOpen) return null
  return (
    <ManualImportModalForm
      key={props.defaultOrganizationId ?? "default"}
      {...props}
    />
  )
}

function ManualImportModalForm({
  onClose,
  onImported,
  organizations,
  defaultOrganizationId,
}: ManualImportModalProps) {
  const initialOrgId =
    defaultOrganizationId && defaultOrganizationId !== "ALL"
      ? defaultOrganizationId
      : organizations[0]?.id || ""
  const [organizationId, setOrganizationId] = useState(initialOrgId)
  const [mode, setMode] = useState<"file" | "text">("file")
  const [file, setFile] = useState<File | null>(null)
  const [rawText, setRawText] = useState("")
  const [sourceLabel, setSourceLabel] = useState("")
  const [includeOnlyExecutives, setIncludeOnlyExecutives] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState("")
  const [resultMessage, setResultMessage] = useState("")

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError("")
    setResultMessage("")

    if (!organizationId) {
      setError("Please select a customer organization.")
      return
    }
    if (mode === "file" && !file) {
      setError("Please select a PDF, PNG, JPG, or WebP file.")
      return
    }
    if (mode === "text" && rawText.trim().length < 15) {
      setError("Please paste the webpage text or directory snippet.")
      return
    }

    setSubmitting(true)
    try {
      let res: Response
      if (mode === "file" && file) {
        const fd = new FormData()
        fd.append("file", file)
        fd.append("includeOnlyExecutives", String(includeOnlyExecutives))
        if (sourceLabel.trim()) fd.append("sourceLabel", sourceLabel.trim())
        res = await fetch(
          `/api/corporate/organizations/${organizationId}/import-manual`,
          { method: "POST", body: fd }
        )
      } else {
        res = await fetch(
          `/api/corporate/organizations/${organizationId}/import-manual`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              rawText,
              sourceLabel: sourceLabel.trim() || undefined,
              includeOnlyExecutives,
            }),
          }
        )
      }

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || "Import failed.")
      }
      if (data.result?.status === "FAILED") {
        throw new Error(
          data.result?.errorMessage || "No executives could be extracted."
        )
      }

      const r = data.result
      setResultMessage(
        `Extracted ${r.extractedCount} executives (+${r.addedCount} new, ${r.updatedCount} updated, ${r.unchangedCount} unchanged).`
      )
      onImported()
    } catch (err) {
      setError(err instanceof Error ? err.message : "Manual import failed.")
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center border border-violet-100">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                AI Import from PDF / Screenshot / Text
              </h2>
              <p className="text-xs text-slate-500">
                Fallback for org-chart images, PDFs, or websites blocking direct scraping.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 overflow-y-auto space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {resultMessage && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
              <span>{resultMessage}</span>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Target Customer Organization *
            </label>
            <select
              value={organizationId}
              onChange={(e) => setOrganizationId(e.target.value)}
              required
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            >
              {organizations.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.shortName} — {o.name}
                </option>
              ))}
            </select>
          </div>

          {/* Mode Toggle */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
            <button
              type="button"
              onClick={() => setMode("file")}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all ${
                mode === "file"
                  ? "bg-white text-indigo-600 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Upload className="w-4 h-4" />
              Upload PDF / Org Chart
            </button>
            <button
              type="button"
              onClick={() => setMode("text")}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-bold transition-all ${
                mode === "text"
                  ? "bg-white text-indigo-600 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <FileText className="w-4 h-4" />
              Paste Webpage Text
            </button>
          </div>

          {mode === "file" ? (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                PDF or Image File (Max 10 MB)
              </label>
              <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed border-slate-300 rounded-2xl cursor-pointer bg-slate-50/70 hover:bg-indigo-50/40 hover:border-indigo-300 transition-colors p-4 text-center">
                <Upload className="w-6 h-6 text-slate-400 mb-2" />
                {file ? (
                  <p className="text-sm font-semibold text-indigo-700">
                    {file.name} ({(file.size / 1024).toFixed(0)} KB)
                  </p>
                ) : (
                  <>
                    <p className="text-xs font-semibold text-slate-700">
                      Click to upload Org Chart Screenshot or Directory PDF
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Supports PDF, PNG, JPG, WebP
                    </p>
                  </>
                )}
                <input
                  type="file"
                  accept="application/pdf,image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] || null)}
                />
              </label>
            </div>
          ) : (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Copied Directory / Management Team Text
              </label>
              <textarea
                rows={7}
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
                placeholder="Select All (Ctrl+A) and Copy (Ctrl+C) from the customer's directory webpage, then paste here..."
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Source URL or Label (Optional)
            </label>
            <input
              type="text"
              value={sourceLabel}
              onChange={(e) => setSourceLabel(e.target.value)}
              placeholder="e.g. https://www.nsc.gov.my/carta-organisai/"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includeOnlyExecutives}
              onChange={(e) => setIncludeOnlyExecutives(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <span>Filter strictly to Executive / Director / Management roles only</span>
          </label>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-sm disabled:opacity-60 flex items-center gap-2"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Extracting with AI...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Extract &amp; Save
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
