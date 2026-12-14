"use client"

import { useEffect, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  CheckCircle2,
  FileText,
  Loader2,
  ShieldCheck,
  Sparkles,
  UploadCloud,
  UserPlus,
} from "lucide-react"

type Stage = "IDLE" | "UPLOADING" | "EXTRACTING" | "VERIFYING" | "FINALIZING"

type StaffOption = {
  id: string
  name: string
  unitName: string
}

const STEPS: { stage: Exclude<Stage, "IDLE">; label: string }[] = [
  { stage: "UPLOADING", label: "Uploading PDF to Cloudflare R2" },
  { stage: "EXTRACTING", label: "AI reading customer PDF & SSM details" },
  { stage: "VERIFYING", label: "AI verifying codes, contacts & bank info" },
  { stage: "FINALIZING", label: "Checking duplicates & opening review" },
]

function uploadOnboardingPdf(
  formData: FormData,
  onProgress: (fraction: number) => void,
  onUploaded: () => void,
) {
  return new Promise<{ registrationId: string; registrationNo: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/business-development/customers/onboarding/upload")

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(event.loaded / event.total)
      }
    }
    xhr.upload.onload = () => {
      onUploaded()
    }
    xhr.onerror = () => reject(new Error("Network connection lost while uploading PDF."))
    xhr.onload = () => {
      try {
        const json = JSON.parse(xhr.responseText || "{}")
        if (xhr.status >= 200 && xhr.status < 300 && json.success && json.registrationId) {
          resolve({ registrationId: json.registrationId, registrationNo: json.registrationNo })
        } else {
          reject(new Error(json.error || `Upload failed (${xhr.status}).`))
        }
      } catch {
        reject(new Error(`Upload failed (${xhr.status}).`))
      }
    }
    xhr.send(formData)
  })
}

export function BdNewCustomerUploadPanel({
  staffOptions,
  onCompleted,
}: {
  staffOptions: StaffOption[]
  onCompleted?: () => void
}) {
  const router = useRouter()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [assignedPicId, setAssignedPicId] = useState("")
  const [remarks, setRemarks] = useState("")
  const [stage, setStage] = useState<Stage>("IDLE")
  const [progress, setProgress] = useState(0)
  const [error, setError] = useState("")

  const busy = stage !== "IDLE"
  const activeStepIndex = STEPS.findIndex((s) => s.stage === stage)

  useEffect(() => {
    if (stage !== "EXTRACTING" && stage !== "VERIFYING" && stage !== "FINALIZING") return
    const timer = window.setInterval(() => {
      setProgress((curr) => {
        const ceiling = stage === "EXTRACTING" ? 72 : stage === "VERIFYING" ? 90 : 97
        return curr < ceiling ? Math.min(ceiling, curr + 1) : curr
      })
    }, 650)
    return () => window.clearInterval(timer)
  }, [stage])

  const handleSelectFile = (selected: File | null) => {
    setError("")
    if (!selected) {
      setFile(null)
      return
    }
    const isPdf = selected.type === "application/pdf" || selected.name.toLowerCase().endsWith(".pdf")
    if (!isPdf) {
      setError("Only PDF files are allowed.")
      setFile(null)
      return
    }
    if (selected.size > 20 * 1024 * 1024) {
      setError("PDF exceeds the 20 MB maximum limit.")
      setFile(null)
      return
    }
    setFile(selected)
  }

  const startUpload = async () => {
    if (!file || busy) return
    setError("")
    setProgress(5)
    setStage("UPLOADING")

    const fd = new FormData()
    fd.append("file", file)
    fd.append("skipExtract", "true")
    if (assignedPicId) fd.append("assignedPicId", assignedPicId)
    if (remarks.trim()) fd.append("remarks", remarks.trim())

    let verifyTimer: number | undefined
    let finalizeTimer: number | undefined

    try {
      const result = await uploadOnboardingPdf(
        fd,
        (fraction) => setProgress(5 + Math.round(fraction * 35)),
        () => {
          setProgress(42)
        },
      )

      setStage("EXTRACTING")
      setProgress(48)
      verifyTimer = window.setTimeout(() => {
        setStage((curr) => (curr === "EXTRACTING" ? "VERIFYING" : curr))
      }, 4000)
      finalizeTimer = window.setTimeout(() => {
        setStage((curr) => (curr === "VERIFYING" ? "FINALIZING" : curr))
      }, 12000)

      try {
        const aiRes = await fetch(
          `/api/business-development/customers/onboarding/${result.registrationId}/reprocess`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ applyToRegistration: true }),
          },
        )
        if (!aiRes.ok) {
          console.warn("AI extraction returned non-OK; opening review screen for manual/retry:", aiRes.status)
        }
      } catch (aiErr) {
        console.warn("AI extraction request failed; opening review screen for manual/retry:", aiErr)
      }

      if (verifyTimer) window.clearTimeout(verifyTimer)
      if (finalizeTimer) window.clearTimeout(finalizeTimer)

      setStage("FINALIZING")
      setProgress(100)
      onCompleted?.()
      router.push(`/business-development/customers/onboarding/${result.registrationId}`)
      router.refresh()
    } catch (err) {
      if (verifyTimer) window.clearTimeout(verifyTimer)
      if (finalizeTimer) window.clearTimeout(finalizeTimer)
      setError(err instanceof Error ? err.message : "Failed to upload new customer PDF.")
      setStage("IDLE")
      setProgress(0)
    }
  }

  return (
    <div className="rounded-3xl border border-cyan-200 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-cyan-50 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-cyan-800">
            <UserPlus className="h-3.5 w-3.5" />
            New Customer PDF Onboarding • AI Extractor
          </div>
          <h3 className="mt-2 text-lg font-black tracking-tight text-slate-950">
            Upload New Customer Registration / SSM / Company Profile PDF
          </h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Just like Sales Ordering PO Intake: PDF is archived to private R2, AI extracts all company/contact/banking details, checks for duplicates, and opens an editable review screen.
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-6 lg:flex-row lg:items-stretch">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          className="group flex min-h-44 flex-1 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-cyan-200 bg-cyan-50/50 px-6 py-6 text-center transition hover:border-cyan-500 hover:bg-cyan-50 disabled:cursor-not-allowed disabled:opacity-60"
        >
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => handleSelectFile(e.target.files?.[0] || null)}
          />
          {file ? (
            <FileText className="mb-2.5 h-10 w-10 text-cyan-700" />
          ) : (
            <UploadCloud className="mb-2.5 h-10 w-10 text-cyan-700 transition group-hover:-translate-y-1" />
          )}
          <p className="text-sm font-black text-slate-950">
            {file ? file.name : "Select New Customer PDF (Registration Form / SSM / Profile)"}
          </p>
          <p className="mt-1 text-xs font-semibold text-slate-500">PDF only, maximum 20 MB</p>
          {file && (
            <span className="mt-2 rounded-full bg-white px-3 py-1 text-xs font-bold text-cyan-700 shadow-xs">
              {(file.size / 1024 / 1024).toFixed(2)} MB
            </span>
          )}
        </button>

        <div className="flex flex-1 flex-col justify-between gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-[11px] font-black uppercase tracking-wider text-slate-500">
                Assign BD PIC (Optional)
              </label>
              <select
                value={assignedPicId}
                onChange={(e) => setAssignedPicId(e.target.value)}
                disabled={busy}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 focus:bg-white"
              >
                <option value="">Default: Current User</option>
                {staffOptions.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} {u.unitName ? `(${u.unitName})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-black uppercase tracking-wider text-slate-500">
                Initial BD Remarks (Optional)
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                disabled={busy}
                placeholder="e.g. Walk-in distributor, urgent..."
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-900 outline-none focus:border-cyan-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="space-y-1.5 text-xs text-slate-600">
            <p className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-cyan-600" />
              Dual-pass Gemini AI extracts company, TIN/SST, addresses, contacts &amp; banking info.
            </p>
            <p className="flex items-center gap-2">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
              Review &amp; edit before saving as Pending Onboarding or approving straight into Customer Master.
            </p>
          </div>

          <button
            type="button"
            onClick={startUpload}
            disabled={!file || busy}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-3 text-sm font-black text-white transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {busy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Processing New Customer PDF... {progress}%
              </>
            ) : (
              <>
                <Sparkles className="h-4 w-4" />
                Upload &amp; Extract Customer with AI
              </>
            )}
          </button>
        </div>
      </div>

      {busy && (
        <div className="mt-4 rounded-2xl border border-cyan-100 bg-cyan-50/70 p-4" aria-live="polite">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-black text-slate-900">
              {STEPS[Math.max(0, activeStepIndex)]?.label}
            </p>
            <span className="text-xs font-black text-cyan-700">{progress}%</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-cyan-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-teal-600 via-cyan-500 to-emerald-500 transition-all duration-500"
              style={{ width: `${progress}%` }}
            />
          </div>
          <div className="mt-3 grid gap-2 text-xs font-semibold sm:grid-cols-2">
            {STEPS.map((step, index) => (
              <div
                key={step.stage}
                className={`flex items-center gap-2 ${
                  index <= activeStepIndex ? "text-emerald-700" : "text-slate-400"
                }`}
              >
                {index < activeStepIndex ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                ) : (
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      index === activeStepIndex ? "animate-pulse bg-cyan-500" : "bg-slate-300"
                    }`}
                  />
                )}
                {step.label}
              </div>
            ))}
          </div>
        </div>
      )}

      {error && (
        <p className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-bold text-rose-700">
          {error}
        </p>
      )}
    </div>
  )
}
