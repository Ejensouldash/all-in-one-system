"use client"

import { useState } from "react"
import {
  Download,
  ExternalLink,
  Eye,
  FileText,
  Loader2,
  Paperclip,
  Trash2,
  Upload,
  X,
} from "lucide-react"

export type ReceiptStripItem = {
  id: string
  fileName: string
  mimeType?: string
  fileSize?: number
  isTngStatement?: boolean
}

function isImageReceipt(r: ReceiptStripItem): boolean {
  const mime = (r.mimeType || "").toLowerCase()
  if (mime.startsWith("image/")) return true
  return /\.(jpe?g|png|webp|gif|bmp)$/i.test(r.fileName)
}

function formatSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return ""
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/**
 * Always-visible Digital Receipts / Supporting Documents gallery strip with inline thumbnails,
 * click-to-preview lightbox/PDF viewer modal, quick upload, and delete controls.
 */
export function BdReceiptStrip({
  label,
  emptyText,
  receipts,
  urlBase,
  accept,
  allowTng = false,
  uploading = false,
  deletingId = null,
  onUpload,
  onDelete,
}: {
  label: string
  emptyText: string
  receipts: ReceiptStripItem[]
  urlBase: string
  accept: string
  allowTng?: boolean
  uploading?: boolean
  deletingId?: string | null
  onUpload?: (files: File[], isTng: boolean) => void
  onDelete?: (receiptId: string, fileName: string) => void
}) {
  const [preview, setPreview] = useState<ReceiptStripItem | null>(null)

  const fileUrl = (id: string, download = false) => `${urlBase}/${id}${download ? "?download=1" : ""}`

  return (
    <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-slate-600">
          <Paperclip className="h-3.5 w-3.5 text-teal-600" />
          {label} ({receipts.length})
        </span>

        {onUpload && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-teal-400 bg-white px-2.5 py-1 text-xs font-bold text-teal-700 transition hover:bg-teal-50">
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              {uploading ? "Uploading…" : allowTng ? "+ Upload Receipt" : "+ Upload Doc / Receipt"}
              <input
                type="file"
                multiple
                accept={accept}
                disabled={uploading}
                className="sr-only"
                onChange={(e) => {
                  const files = Array.from(e.target.files || [])
                  e.target.value = ""
                  if (files.length > 0) onUpload(files, false)
                }}
              />
            </label>
            {allowTng && (
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-amber-400 bg-amber-50/70 px-2.5 py-1 text-xs font-bold text-amber-800 transition hover:bg-amber-100/70">
                {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
                + Upload TNG
                <input
                  type="file"
                  multiple
                  accept={accept}
                  disabled={uploading}
                  className="sr-only"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || [])
                    e.target.value = ""
                    if (files.length > 0) onUpload(files, true)
                  }}
                />
              </label>
            )}
          </div>
        )}
      </div>

      {receipts.length > 0 ? (
        <div className="mt-2.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {receipts.map((r) => {
            const isImg = isImageReceipt(r)
            const isDeleting = deletingId === r.id
            return (
              <div
                key={r.id}
                className={`group flex items-center gap-2.5 rounded-xl border bg-white p-2 shadow-2xs transition hover:border-teal-300 ${
                  r.isTngStatement ? "border-amber-300 bg-amber-50/30" : "border-slate-200"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setPreview(r)}
                  className="relative flex h-14 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-100"
                  title={`Preview ${r.fileName}`}
                >
                  {isImg ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={fileUrl(r.id)}
                      alt={r.fileName}
                      loading="lazy"
                      className="h-full w-full object-cover transition group-hover:scale-105"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center text-rose-600">
                      <FileText className="h-6 w-6" />
                      <span className="mt-0.5 text-[9px] font-black uppercase">PDF</span>
                    </div>
                  )}
                  <span className="absolute inset-0 flex items-center justify-center bg-slate-900/0 text-white opacity-0 transition group-hover:bg-slate-900/35 group-hover:opacity-100">
                    <Eye className="h-4 w-4" />
                  </span>
                </button>

                <div className="min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setPreview(r)}
                    className="block w-full truncate text-left text-xs font-bold text-slate-800 hover:text-teal-700"
                    title={r.fileName}
                  >
                    {r.fileName}
                  </button>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                    {r.isTngStatement && (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-black text-amber-900">TNG</span>
                    )}
                    <span>{isImg ? "Image" : "PDF"}</span>
                    {r.fileSize ? <span>· {formatSize(r.fileSize)}</span> : null}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] font-semibold">
                    <button
                      type="button"
                      onClick={() => setPreview(r)}
                      className="inline-flex items-center gap-0.5 text-teal-700 hover:underline"
                    >
                      <Eye className="h-3 w-3" /> Preview
                    </button>
                    <a
                      href={fileUrl(r.id, true)}
                      className="inline-flex items-center gap-0.5 text-slate-500 hover:text-slate-800 hover:underline"
                    >
                      <Download className="h-3 w-3" /> Save
                    </a>
                    {onDelete && (
                      <button
                        type="button"
                        disabled={isDeleting}
                        onClick={() => {
                          if (window.confirm(`Remove "${r.fileName}"?`)) onDelete(r.id, r.fileName)
                        }}
                        className="ml-auto inline-flex items-center gap-0.5 text-rose-600 hover:underline disabled:opacity-40"
                        title={`Delete ${r.fileName}`}
                      >
                        {isDeleting ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <p className="mt-1.5 text-xs text-slate-500">{emptyText}</p>
      )}

      {/* Inline Lightbox / PDF Viewer Modal */}
      {preview && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          onClick={() => setPreview(null)}
        >
          <div
            className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <p className="flex items-center gap-2 truncate text-sm font-bold text-slate-900">
                  <span className="truncate">{preview.fileName}</span>
                  {preview.isTngStatement && (
                    <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-900">
                      TNG STATEMENT
                    </span>
                  )}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href={fileUrl(preview.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> Open Tab
                </a>
                <a
                  href={fileUrl(preview.id, true)}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-teal-700"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  aria-label="Close preview"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex flex-1 items-center justify-center overflow-auto bg-slate-100 p-4">
              {isImageReceipt(preview) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={fileUrl(preview.id)}
                  alt={preview.fileName}
                  className="max-h-[76vh] max-w-full rounded-lg bg-white object-contain shadow-sm"
                />
              ) : (
                <iframe
                  src={fileUrl(preview.id)}
                  title={preview.fileName}
                  className="h-[76vh] w-full rounded-lg border border-slate-200 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
