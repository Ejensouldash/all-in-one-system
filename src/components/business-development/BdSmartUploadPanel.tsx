"use client"

import { useState, useRef } from "react"
import {
  Sparkles,
  Upload,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Download,
} from "lucide-react"
import { BD_DOCUMENT_CATEGORIES } from "@/lib/business-development/constants"

type CustomerOption = {
  id: string
  customerCode: string
  legalName: string
}

type UploadResult = {
  fileName: string
  status: "uploading" | "done" | "error"
  error?: string
  documentId?: string
  category?: string
  matchedCustomerName?: string
  poNumber?: string
  soNumber?: string
  doNumber?: string
  linkedOrderId?: string | null
  warnings?: string[]
}

export function BdSmartUploadPanel({
  customers,
  defaultCustomerId,
  defaultCategory,
  onUploaded,
  compact = false,
}: {
  customers: CustomerOption[]
  defaultCustomerId?: string
  defaultCategory?: string
  onUploaded?: () => void
  compact?: boolean
}) {
  const [customerId, setCustomerId] = useState(defaultCustomerId || "")
  const [category, setCategory] = useState(defaultCategory || "")
  const [poNumber, setPoNumber] = useState("")
  const [soNumber, setSoNumber] = useState("")
  const [doNumber, setDoNumber] = useState("")
  const [remarks, setRemarks] = useState("")
  const [skipAi, setSkipAi] = useState(false)
  const [results, setResults] = useState<UploadResult[]>([])
  const [isBusy, setIsBusy] = useState(false)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return
    const files = Array.from(fileList)
    setIsBusy(true)

    const initial: UploadResult[] = files.map((f) => ({
      fileName: f.name,
      status: "uploading",
    }))
    setResults((prev) => [...initial, ...prev])

    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      try {
        const fd = new FormData()
        fd.append("file", file)
        if (customerId) fd.append("customerId", customerId)
        if (category) fd.append("category", category)
        if (poNumber.trim()) fd.append("poNumber", poNumber.trim())
        if (soNumber.trim()) fd.append("soNumber", soNumber.trim())
        if (doNumber.trim()) fd.append("doNumber", doNumber.trim())
        if (remarks.trim()) fd.append("remarks", remarks.trim())
        if (skipAi) fd.append("skipAi", "true")

        const res = await fetch("/api/business-development/documents/smart-upload", {
          method: "POST",
          body: fd,
        })
        const json = await res.json()
        if (!res.ok || !json.success) {
          throw new Error(json.error || "Upload failed.")
        }

        setResults((prev) =>
          prev.map((r) =>
            r.fileName === file.name && r.status === "uploading"
              ? {
                  ...r,
                  status: "done",
                  documentId: json.document?.id,
                  category: json.document?.category,
                  matchedCustomerName: json.matchedCustomerName,
                  poNumber: json.extracted?.poNumber || poNumber,
                  soNumber: json.extracted?.soNumber || soNumber,
                  doNumber: json.extracted?.doNumber || doNumber,
                  linkedOrderId: json.linkedOrderId,
                  warnings: json.extracted?.warnings || [],
                }
              : r,
          ),
        )
      } catch (err: unknown) {
        setResults((prev) =>
          prev.map((r) =>
            r.fileName === file.name && r.status === "uploading"
              ? {
                  ...r,
                  status: "error",
                  error: err instanceof Error ? err.message : "Upload error.",
                }
              : r,
          ),
        )
      }
    }

    setIsBusy(false)
    if (inputRef.current) inputRef.current.value = ""
    onUploaded?.()
  }

  return (
    <div className="rounded-3xl border border-teal-200 bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 p-5 text-white shadow-md">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/20 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-teal-300">
            <Sparkles className="h-3.5 w-3.5" />
            AI Smart Filing &amp; UBS PO/SO/DO Linker
          </div>
          <h3 className="mt-2 text-lg font-black tracking-tight">
            Upload PDFs from UBS / SharePoint / Customers
          </h3>
          <p className="mt-0.5 text-xs text-slate-300">
            AI automatically reads each document, classifies the category (PO, UBS SO, DO, SSM, Bank, TTA, LED), files it into the Customer Master Folder, and calculates delivery balances.
          </p>
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 self-start rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200">
          <input
            type="checkbox"
            checked={skipAi}
            onChange={(e) => setSkipAi(e.target.checked)}
            className="h-3.5 w-3.5 rounded accent-teal-400"
          />
          Manual Only (Skip AI)
        </label>
      </div>

      {/* Optional Override Fields */}
      <div className={`mt-4 grid gap-3 ${compact ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"}`}>
        {!defaultCustomerId && (
          <div>
            <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-teal-200">
              Customer (Auto-Match if blank)
            </label>
            <select
              value={customerId}
              onChange={(e) => setCustomerId(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-slate-900/90 px-3 py-2 text-xs font-bold text-white outline-none focus:border-teal-400"
            >
              <option value="">✨ Let AI Match Customer Automatically</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.legalName} ({c.customerCode})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-teal-200">
            Document Category (Auto if blank)
          </label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full rounded-xl border border-white/15 bg-slate-900/90 px-3 py-2 text-xs font-bold text-white outline-none focus:border-teal-400"
          >
            <option value="">✨ Let AI Classify (PO / SO / DO / SSM / TTA / LED)</option>
            {BD_DOCUMENT_CATEGORIES.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-teal-200">
            Anchor PO No. (Optional override)
          </label>
          <input
            type="text"
            value={poNumber}
            onChange={(e) => setPoNumber(e.target.value)}
            placeholder="e.g. PO-1042"
            className="w-full rounded-xl border border-white/15 bg-slate-900/90 px-3 py-2 text-xs font-bold text-white placeholder:text-slate-500 outline-none focus:border-teal-400"
          />
        </div>

        <div>
          <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-teal-200">
            UBS SO / DO No. / Remarks
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={soNumber}
              onChange={(e) => setSoNumber(e.target.value)}
              placeholder="SO No."
              className="w-1/2 rounded-xl border border-white/15 bg-slate-900/90 px-2.5 py-2 text-xs font-bold text-white placeholder:text-slate-500 outline-none focus:border-teal-400"
            />
            <input
              type="text"
              value={doNumber}
              onChange={(e) => setDoNumber(e.target.value)}
              placeholder="DO No."
              className="w-1/2 rounded-xl border border-white/15 bg-slate-900/90 px-2.5 py-2 text-xs font-bold text-white placeholder:text-slate-500 outline-none focus:border-teal-400"
            />
          </div>
        </div>
      </div>

      {/* Dropzone */}
      <div
        onClick={() => !isBusy && inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault()
          if (!isBusy) handleFiles(e.dataTransfer.files)
        }}
        className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-teal-400/50 bg-white/5 px-6 py-7 text-center transition hover:border-teal-300 hover:bg-white/10"
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,image/*"
          onChange={(e) => handleFiles(e.target.files)}
          className="hidden"
        />
        {isBusy ? (
          <>
            <Loader2 className="h-8 w-8 animate-spin text-teal-300" />
            <p className="mt-2 text-sm font-black text-teal-200">
              AI is reading, classifying &amp; linking your documents...
            </p>
          </>
        ) : (
          <>
            <Upload className="h-8 w-8 text-teal-300" />
            <p className="mt-2 text-sm font-black text-white">
              Drag &amp; drop PDF or image files here, or click to browse (Multi-Upload Supported)
            </p>
            <p className="mt-1 text-xs text-slate-300">
              Original files are securely archived in cloud storage for instant viewing and downloading anytime.
            </p>
          </>
        )}
      </div>

      {!compact && (
        <div className="mt-3">
          <input
            type="text"
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Optional remarks — e.g. 'First delivery batch', '2026 TTA agreement'..."
            className="w-full rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs text-white placeholder:text-slate-400 outline-none focus:border-teal-400"
          />
        </div>
      )}

      {/* Results List */}
      {results.length > 0 && (
        <div className="mt-4 space-y-2">
          {results.map((r, idx) => (
            <div
              key={`${r.fileName}-${idx}`}
              className="flex flex-col gap-2 rounded-xl border border-white/10 bg-white/10 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-2.5">
                {r.status === "uploading" ? (
                  <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-teal-300" />
                ) : r.status === "done" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
                )}
                <div>
                  <p className="font-black text-white">{r.fileName}</p>
                  {r.status === "done" && (
                    <p className="mt-0.5 text-[11px] text-teal-200">
                      Category: <strong>{r.category}</strong> · Customer: <strong>{r.matchedCustomerName}</strong>
                      {r.poNumber ? ` · PO: ${r.poNumber}` : ""}
                      {r.soNumber ? ` · SO: ${r.soNumber}` : ""}
                      {r.doNumber ? ` · DO: ${r.doNumber}` : ""}
                    </p>
                  )}
                  {r.error && <p className="mt-0.5 text-[11px] text-rose-300">{r.error}</p>}
                  {r.warnings?.length ? (
                    <p className="mt-0.5 text-[11px] text-amber-300">{r.warnings.join(" | ")}</p>
                  ) : null}
                </div>
              </div>

              {r.status === "done" && r.documentId && (
                <div className="flex items-center gap-2">
                  <a
                    href={`/api/business-development/documents/${r.documentId}/file`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1.5 font-bold text-white hover:bg-white/25"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> View
                  </a>
                  <a
                    href={`/api/business-development/documents/${r.documentId}/file?download=1`}
                    className="inline-flex items-center gap-1 rounded-lg bg-teal-500 px-2.5 py-1.5 font-bold text-slate-950 hover:bg-teal-400"
                  >
                    <Download className="h-3.5 w-3.5" /> Download
                  </a>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
