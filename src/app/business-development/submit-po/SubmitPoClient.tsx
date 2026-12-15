"use client"

import { useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCopy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  Loader2,
  Lock,
  RotateCcw,
  Search,
  UploadCloud,
  X,
} from "lucide-react"
import {
  FORMAT_PO_MANUAL_FILES,
  PO_CATEGORIES,
  PO_DESTINATIONS,
  PO_UPLOAD_ACCEPT,
  PO_UPLOAD_MAX_BYTES,
  PO_UPLOAD_MIME,
  SHAREPOINT_FORMAT_FOLDER,
  SHAREPOINT_LIBRARY_NAME,
  SHAREPOINT_ROOT_FOLDER,
  SHAREPOINT_SITE_NAME,
  buildMirroredPath,
  formatMirroredPath,
  sharepointDateFolder,
  sharepointFolderUrl,
  sharepointMonthFolder,
  type PoDocType,
} from "@/lib/business-development/ops-shared"

type SubmittedFile = {
  id: string
  docType: string
  category: string
  destination: string
  mirroredPath: string
  fileName: string
  fileSize: number
  poNumber: string | null
  customerName: string | null
  submittedByName: string
  syncStatus: string
  createdAt: string
}

type Props = {
  today: string
  submitterName: string
  canSubmitPo: boolean
  canUploadSo: boolean
  files: SubmittedFile[]
}

const STEPS = [
  { title: "Purchase Order", hint: "Root folder" },
  { title: "Year", hint: "Select year" },
  { title: "Month", hint: "Select month" },
  { title: "Date", hint: "PO received date" },
  { title: "Customer Category", hint: "Normal / Petromart" },
  { title: "Submit", hint: "Folder & upload" },
]

const MONTH_TONES = [
  "text-teal-600", "text-pink-500", "text-purple-600", "text-sky-600", "text-green-600", "text-slate-500",
  "text-orange-500", "text-fuchsia-600", "text-cyan-700", "text-rose-600", "text-emerald-700", "text-red-600",
]

const kb = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`)

export function SubmitPoClient({ today, submitterName, canSubmitPo, canUploadSo, files }: Props) {
  const router = useRouter()
  const [ty, tm, td] = today.split("-").map(Number)
  const [step, setStep] = useState(1)
  const [year, setYear] = useState(ty)
  const [month, setMonth] = useState(tm)
  const [day, setDay] = useState(td)
  const [category, setCategory] = useState<string>("NORMAL ORDER")
  const [destination, setDestination] = useState<string>("MAIN")
  const [docType, setDocType] = useState<PoDocType>(canSubmitPo || !canUploadSo ? "PO" : "SO")
  const [queue, setQueue] = useState<QueuedFile[]>([])
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [filter, setFilter] = useState("ALL")
  const [search, setSearch] = useState("")
  const fileInput = useRef<HTMLInputElement>(null)

  const monthFolder = sharepointMonthFolder(year, month)
  const dateFolder = sharepointDateFolder(month, day)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const segments = useMemo(() => {
    const all = buildMirroredPath({ year, monthFolder, dateFolder, category, destination })
    // Breadcrumb grows with the steps already taken.
    const upto = [1, 2, 3, 4, 5, 6][step - 1]
    return all.slice(0, Math.min(all.length, upto === 6 ? all.length : upto))
  }, [year, monthFolder, dateFolder, category, destination, step])
  const breadcrumb = [SHAREPOINT_SITE_NAME, SHAREPOINT_LIBRARY_NAME, ...segments]
  const canUploadHere = docType === "PO" ? canSubmitPo : canUploadSo
  const destinations = PO_DESTINATIONS.filter(
    (d) => (d.categories as readonly string[]).includes(category) && (d.docTypes as readonly string[]).includes(docType),
  )

  const pick = (next: () => void, toStep: number) => {
    next()
    setStep(toStep)
    setMessage(null)
  }

  const copyPath = async () => {
    await navigator.clipboard.writeText(formatMirroredPath(buildMirroredPath({ year, monthFolder, dateFolder, category, destination })))
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const fullSegments = buildMirroredPath({ year, monthFolder, dateFolder, category, destination })
  const fullPath = formatMirroredPath(fullSegments)
  const filesHere = files.filter((f) => f.mirroredPath === fullPath && f.docType === docType)
  const pendingCount = queue.filter((q) => q.status === "ready" || q.status === "error").length

  const patch = (key: string, next: Partial<QueuedFile>) =>
    setQueue((prev) => prev.map((q) => (q.key === key ? { ...q, ...next } : q)))

  const addFiles = (list: FileList | null | undefined) => {
    if (!list || list.length === 0) return
    const rejected: string[] = []
    const added: QueuedFile[] = []
    for (const f of Array.from(list)) {
      if (!PO_UPLOAD_MIME.has(f.type)) rejected.push(`${f.name} (type not accepted)`)
      else if (f.size > PO_UPLOAD_MAX_BYTES) rejected.push(`${f.name} (over 25 MB)`)
      else added.push({ key: `${f.name}-${f.size}-${f.lastModified}`, file: f, poNumber: "", customerName: "", status: "ready", progress: 0 })
    }
    setQueue((prev) => [...prev, ...added.filter((n) => !prev.some((p) => p.key === n.key))].slice(0, MAX_BATCH))
    setMessage(rejected.length ? { tone: "error", text: `Not added: ${rejected.join(", ")}. Only PDF, PNG, JPG and Excel up to 25 MB.` } : null)
    if (fileInput.current) fileInput.current.value = ""
  }

  const uploadOne = async (item: QueuedFile) => {
    const folder = { docType, year, month, day, category, destination }
    patch(item.key, { status: "uploading", progress: 0, error: undefined })
    try {
      const urlRes = await fetch("/api/business-development/po-submissions/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...folder, fileName: item.file.name, mimeType: item.file.type, fileSize: item.file.size }),
      })
      const urlData = await urlRes.json()
      if (!urlRes.ok) throw new Error(urlData.error || "Could not start the upload.")
      await putWithProgress(urlData.uploadUrl, item.file, (pct) => patch(item.key, { progress: pct }))
      patch(item.key, { status: "saving", progress: 100 })
      const saveRes = await fetch("/api/business-development/po-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...folder,
          objectKey: urlData.objectKey,
          fileName: item.file.name,
          mimeType: item.file.type,
          poNumber: item.poNumber,
          customerName: item.customerName,
        }),
      })
      const saved = await saveRes.json()
      if (!saveRes.ok) throw new Error(saved.error || "The file could not be recorded.")
      patch(item.key, { status: "done", savedId: saved.id, savedPath: saved.mirroredPath, syncStatus: saved.syncStatus })
      return true
    } catch (e) {
      patch(item.key, { status: "error", error: e instanceof Error ? e.message : "Upload failed." })
      return false
    }
  }

  const submitAll = async () => {
    const todo = queue.filter((q) => q.status === "ready" || q.status === "error")
    if (todo.length === 0) return
    setBusy(true)
    setMessage(null)
    let ok = 0
    for (const item of todo) if (await uploadOne(item)) ok++
    setBusy(false)
    setMessage(
      ok === todo.length
        ? { tone: "ok", text: `${ok} file${ok === 1 ? "" : "s"} filed to ${fullPath}.` }
        : { tone: "error", text: `${ok} of ${todo.length} files filed. Fix the failed ones below and press Submit again.` },
    )
    router.refresh()
  }

  const reset = () => {
    setStep(1)
    setYear(ty)
    setMonth(tm)
    setDay(td)
    setCategory("NORMAL ORDER")
    setDestination("MAIN")
    setQueue([])
    setMessage(null)
  }

  const fileBadge = (f: SubmittedFile) => {
    if (f.docType === "SO") return { label: "SO", className: "border-blue-200 bg-blue-50 text-blue-700" }
    if (f.destination === "PO ILA") return { label: "PO ILA", className: "border-rose-200 bg-rose-50 text-rose-700" }
    if (f.category === "PETROMART") return { label: "PETROMART", className: "border-sky-200 bg-sky-50 text-sky-700" }
    return { label: "NORMAL ORDER", className: "border-emerald-200 bg-emerald-50 text-emerald-700" }
  }
  const q = search.trim().toLowerCase()
  const shownFiles = files.filter((f) => {
    const typeOk =
      filter === "ALL" ||
      (filter === "SO" && f.docType === "SO") ||
      (filter === "PO ILA" && f.docType === "PO" && f.destination === "PO ILA") ||
      (f.docType === "PO" && f.destination === "MAIN" && f.category === filter)
    if (!typeOk) return false
    if (!q) return true
    return [f.fileName, f.poNumber, f.customerName, f.submittedByName, f.mirroredPath].some((v) => v?.toLowerCase().includes(q))
  })

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-2xl border border-teal-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              A Place to Submit PO (BD Team Only)
              <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-700">6-Step Guided Flow</span>
            </h2>
            <p className="text-xs text-slate-500">Follow Step 1 to Step 6 to file your Purchase Order into the correct SharePoint folder.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={sharepointFolderUrl([SHAREPOINT_ROOT_FOLDER, SHAREPOINT_FORMAT_FOLDER])}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <FileText className="h-3.5 w-3.5 text-rose-600" /> Format PO Manual
            </a>
            <a href="#recent-files" className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <Eye className="h-3.5 w-3.5" /> View Submitted Files ({files.length})
            </a>
            <button type="button" onClick={reset} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-900 px-5 py-2.5">
          <nav aria-label="SharePoint path" className="flex flex-wrap items-center gap-1 font-mono text-[11px] text-slate-300">
            {breadcrumb.map((seg, i) => (
              <span key={`${seg}-${i}`} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="h-3 w-3 text-slate-500" />}
                <span className={i === breadcrumb.length - 1 ? "rounded bg-teal-500/20 px-1.5 py-0.5 font-bold text-teal-300" : ""}>{seg}</span>
              </span>
            ))}
          </nav>
          <button type="button" onClick={copyPath} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-bold text-teal-200 hover:bg-white/20">
            <ClipboardCopy className="h-3.5 w-3.5" /> {copied ? "Copied" : "Copy Path"}
          </button>
        </div>

        <ol className="grid grid-cols-2 gap-2 border-b border-slate-100 p-4 sm:grid-cols-3 lg:grid-cols-6">
          {STEPS.map((s, i) => {
            const n = i + 1
            const active = n === step
            const done = n < step
            return (
              <li key={s.title}>
                <button
                  type="button"
                  disabled={n > step}
                  onClick={() => setStep(n)}
                  className={`flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left transition ${
                    active ? "border-teal-400 bg-teal-50" : done ? "border-slate-200 bg-white hover:bg-slate-50" : "border-slate-100 bg-slate-50 opacity-60"
                  }`}
                >
                  <span className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${active ? "bg-teal-600 text-white" : done ? "bg-emerald-100 text-emerald-700" : "bg-slate-200 text-slate-500"}`}>
                    {done ? <CheckCircle2 className="h-3.5 w-3.5" /> : n}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-[11px] font-bold text-slate-800">Step {n}: {s.title}</span>
                    <span className="block truncate text-[10px] text-slate-500">{s.hint}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>

        <div className="p-5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700">Step {step} of 6</p>

          {step === 1 && (
            <StepBody title={`Open the "${SHAREPOINT_ROOT_FOLDER}" folder`} hint={`Main PO folder inside ${SHAREPOINT_SITE_NAME} > ${SHAREPOINT_LIBRARY_NAME}.`}>
              <div className="grid gap-3 md:grid-cols-3">
                <FolderCard title="Attachments" subtitle="Reference folder" disabled />
                <FolderCard title={SHAREPOINT_ROOT_FOLDER} subtitle="Open PO folder" badge="Click Here" highlight onClick={() => pick(() => undefined, 2)} />
                <a href={sharepointFolderUrl([SHAREPOINT_ROOT_FOLDER, SHAREPOINT_FORMAT_FOLDER])} target="_blank" rel="noreferrer" className="block">
                  <FolderCard title={SHAREPOINT_FORMAT_FOLDER} subtitle={`BD Team guide & templates: ${FORMAT_PO_MANUAL_FILES.length} files`} tone="text-rose-600" />
                </a>
              </div>
            </StepBody>
          )}

          {step === 2 && (
            <StepBody title="Select the Year folder" hint={`Choose ${ty} for current POs.`}>
              <div className="grid gap-3 md:grid-cols-3">
                {[ty - 1, ty].map((y) => (
                  <FolderCard
                    key={y}
                    title={String(y)}
                    subtitle={y === ty ? "Click to select" : "Previous year archive"}
                    badge={y === ty ? "Current Year" : undefined}
                    highlight={y === year}
                    tone={y === ty ? "text-pink-600" : "text-indigo-800"}
                    onClick={() => pick(() => setYear(y), 3)}
                  />
                ))}
              </div>
            </StepBody>
          )}

          {step === 3 && (
            <StepBody title="Select the Month folder" hint={`The current month (${sharepointMonthFolder(ty, tm)}) is highlighted.`}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
                  <FolderCard
                    key={m}
                    compact
                    title={sharepointMonthFolder(year, m)}
                    badge={year === ty && m === tm ? "Today" : undefined}
                    highlight={m === month}
                    tone={MONTH_TONES[m - 1]}
                    onClick={() =>
                      pick(() => {
                        setMonth(m)
                        setDay(Math.min(day, new Date(Date.UTC(year, m, 0)).getUTCDate()))
                      }, 4)
                    }
                  />
                ))}
              </div>
            </StepBody>
          )}

          {step === 4 && (
            <StepBody title="Select the PO received date" hint={`Pick the date the PO was received in ${monthFolder}.`}>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-8">
                {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => (
                  <FolderCard
                    key={d}
                    compact
                    title={sharepointDateFolder(month, d)}
                    subtitle="PO received"
                    badge={year === ty && month === tm && d === td ? "Today" : undefined}
                    highlight={d === day}
                    tone="text-amber-500"
                    onClick={() => pick(() => setDay(d), 5)}
                  />
                ))}
              </div>
            </StepBody>
          )}

          {step === 5 && (
            <StepBody title="Select the customer category" hint={`Make sure you pick the right category folder inside ${dateFolder}.`}>
              <div className="grid gap-3 md:grid-cols-2">
                {PO_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() =>
                      pick(() => {
                        setCategory(c.id)
                        setDestination("MAIN")
                      }, 6)
                    }
                    className={`rounded-2xl border p-5 text-left transition hover:border-teal-300 ${category === c.id ? "border-teal-400 bg-teal-50/50 ring-1 ring-teal-200" : "border-slate-200"}`}
                  >
                    <div className="flex items-start justify-between">
                      <span className="flex items-center gap-3">
                        <span className="rounded-xl bg-amber-50 p-2.5 text-amber-500"><Folder className="h-6 w-6" /></span>
                        <span>
                          <span className="block text-base font-bold text-slate-900">{c.label}</span>
                          <span className="block text-xs text-slate-500">{c.description}</span>
                        </span>
                      </span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${category === c.id ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-500"}`}>
                        {category === c.id ? "Selected" : "Select"}
                      </span>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {c.examples.map((e) => (
                        <span key={e} className="rounded-lg border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600">{e}</span>
                      ))}
                      {c.id === "NORMAL ORDER" && <span className="rounded-lg border border-rose-200 px-2 py-0.5 text-[11px] text-rose-600">+ Sub-folder PO ILA</span>}
                    </div>
                  </button>
                ))}
              </div>
            </StepBody>
          )}

          {step === 6 && (
            <div className="mt-1 grid gap-5 lg:grid-cols-[320px_1fr]">
              {/* Where the files will go, with a shortcut back to every step. */}
              <aside className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Filing to</p>
                  <ol className="mt-3 space-y-2">
                    {[
                      { label: "Year", value: String(year), step: 2 },
                      { label: "Month", value: monthFolder, step: 3 },
                      { label: "Date", value: dateFolder, step: 4 },
                      { label: "Category", value: category, step: 5 },
                    ].map((r) => (
                      <li key={r.label} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 ring-1 ring-slate-200">
                        <span className="min-w-0">
                          <span className="block text-[10px] font-semibold uppercase text-slate-400">{r.label}</span>
                          <span className="block truncate text-sm font-bold text-slate-900">{r.value}</span>
                        </span>
                        <button type="button" disabled={busy} onClick={() => setStep(r.step)} className="shrink-0 text-[11px] font-bold text-teal-700 hover:underline disabled:opacity-40">
                          Edit
                        </button>
                      </li>
                    ))}
                  </ol>

                  <p className="mt-4 text-[10px] font-semibold uppercase text-slate-400">Folder</p>
                  <div className="mt-1 grid gap-2">
                    {PO_DESTINATIONS.filter((d) => (d.categories as readonly string[]).includes(category)).map((d) => {
                      const available = destinations.some((x) => x.id === d.id)
                      const active = destination === d.id
                      return (
                        <button
                          key={d.id}
                          type="button"
                          disabled={!available || busy}
                          onClick={() => setDestination(d.id)}
                          className={`flex items-start gap-2 rounded-lg px-3 py-2 text-left ring-1 transition ${active ? "bg-teal-50 ring-teal-400" : "bg-white ring-slate-200 hover:ring-teal-300"} disabled:cursor-not-allowed disabled:opacity-40`}
                        >
                          <Folder className={`mt-0.5 h-4 w-4 shrink-0 ${d.id === "PO ILA" ? "text-rose-500" : "text-amber-500"}`} />
                          <span className="min-w-0">
                            <span className="block text-sm font-bold text-slate-900">{d.id === "MAIN" ? `${category} (main)` : d.label}</span>
                            <span className="block text-[11px] text-slate-500">{d.description}</span>
                          </span>
                          {active && <CheckCircle2 className="ml-auto h-4 w-4 shrink-0 text-teal-600" />}
                        </button>
                      )
                    })}
                  </div>

                  <div className="mt-4 rounded-lg bg-slate-900 px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase text-slate-400">Full path</p>
                    <p className="mt-0.5 break-words font-mono text-[11px] leading-relaxed text-teal-200">{fullPath}</p>
                    <div className="mt-2 flex gap-3">
                      <button type="button" onClick={copyPath} className="inline-flex items-center gap-1 text-[11px] font-bold text-white hover:underline">
                        <ClipboardCopy className="h-3 w-3" /> {copied ? "Copied" : "Copy"}
                      </button>
                      <a href={sharepointFolderUrl(fullSegments)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[11px] font-bold text-white hover:underline">
                        <ExternalLink className="h-3 w-3" /> Open in SharePoint
                      </a>
                    </div>
                  </div>
                </div>

                <div className="rounded-2xl border border-slate-200 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                    Already in this folder <span className="text-slate-400">({filesHere.length})</span>
                  </p>
                  {filesHere.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">No {docType === "PO" ? "PO" : "SO"} filed here yet.</p>
                  ) : (
                    <ul className="mt-2 space-y-1.5">
                      {filesHere.slice(0, 8).map((f) => (
                        <li key={f.id}>
                          <a href={`/api/business-development/po-submissions/${f.id}/file`} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-slate-50">
                            <FileText className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                            <span className="min-w-0 flex-1">
                              <span className="block truncate font-semibold text-slate-800">{f.fileName}</span>
                              <span className="block truncate text-[10px] text-slate-400">
                                {[f.poNumber, f.customerName, f.submittedByName].filter(Boolean).join(" · ")}
                              </span>
                            </span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </aside>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">Upload {docType === "PO" ? "Purchase Orders" : "Sales Orders"}</h3>
                    <p className="text-xs text-slate-500">
                      Add one or more files. PO number and customer are optional but make files easier to find later.
                    </p>
                  </div>
                  {(canSubmitPo || canUploadSo) && (
                    <div className="inline-flex rounded-xl border border-slate-200 p-1">
                      {(["PO", "SO"] as const).map((t) => {
                        const allowed = t === "PO" ? canSubmitPo : canUploadSo
                        return (
                          <button
                            key={t}
                            type="button"
                            disabled={!allowed || busy}
                            title={allowed ? undefined : t === "SO" ? "Only SOD uploads Sales Orders. BD can view and download them." : "You cannot submit POs."}
                            onClick={() => {
                              setDocType(t)
                              setDestination("MAIN")
                            }}
                            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${docType === t ? "bg-slate-900 text-white" : "text-slate-600"} disabled:cursor-not-allowed disabled:opacity-40`}
                          >
                            {!allowed && <Lock className="h-3 w-3" />}
                            {t === "PO" ? "Purchase Order (BD)" : "Sales Order (SOD)"}
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>

                {canUploadHere ? (
                  <div
                    onDragOver={(e) => {
                      e.preventDefault()
                      setDragging(true)
                    }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={(e) => {
                      e.preventDefault()
                      setDragging(false)
                      addFiles(e.dataTransfer.files)
                    }}
                    onClick={() => !busy && fileInput.current?.click()}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileInput.current?.click()}
                    className={`mt-4 flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed px-5 py-5 transition ${dragging ? "border-teal-500 bg-teal-50" : "border-slate-200 hover:border-teal-300 hover:bg-teal-50/30"}`}
                  >
                    <span className="rounded-xl bg-teal-100 p-3 text-teal-700"><UploadCloud className="h-6 w-6" /></span>
                    <span>
                      <span className="block text-sm font-bold text-slate-900">Drop files here or click to browse</span>
                      <span className="block text-xs text-slate-500">PDF, PNG, JPG or Excel · up to 25 MB each · up to {MAX_BATCH} files at once</span>
                    </span>
                    <input ref={fileInput} type="file" multiple accept={PO_UPLOAD_ACCEPT} className="hidden" onChange={(e) => addFiles(e.target.files)} />
                  </div>
                ) : (
                  <div className="mt-4 flex items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-5 text-sm text-slate-500">
                    <Lock className="h-5 w-5 shrink-0" />
                    <span>
                      <span className="block font-semibold text-slate-700">View only</span>
                      <span className="block text-xs">
                        {docType === "SO" ? "Sales Orders are uploaded by SOD. You can view and download them below." : "Your account can view and download files but cannot upload here."}
                      </span>
                    </span>
                  </div>
                )}

                {queue.length > 0 && (
                  <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200">
                    <div className="hidden grid-cols-[1fr_180px_200px_32px] gap-3 bg-slate-50 px-4 py-2 text-[10px] font-bold uppercase tracking-wide text-slate-500 md:grid">
                      <span>File</span>
                      <span>{docType === "PO" ? "PO Number" : "SO Number"}</span>
                      <span>Customer / Outlet</span>
                      <span />
                    </div>
                    <ul className="divide-y divide-slate-100">
                      {queue.map((item) => {
                        const locked = item.status === "uploading" || item.status === "saving" || item.status === "done"
                        return (
                          <li key={item.key} className={`px-4 py-3 ${item.status === "done" ? "bg-emerald-50/40" : item.status === "error" ? "bg-rose-50/40" : ""}`}>
                            <div className="grid items-center gap-3 md:grid-cols-[1fr_180px_200px_32px]">
                              <div className="flex min-w-0 items-center gap-2">
                                <QueueIcon status={item.status} />
                                <span className="min-w-0">
                                  <span className="block truncate text-sm font-semibold text-slate-900">{item.file.name}</span>
                                  <span className="block text-[11px] text-slate-500">
                                    {kb(item.file.size)} · <QueueStatus item={item} />
                                  </span>
                                </span>
                              </div>
                              <input
                                value={item.poNumber}
                                disabled={locked}
                                onChange={(e) => patch(item.key, { poNumber: e.target.value })}
                                placeholder="Optional"
                                aria-label={`PO number for ${item.file.name}`}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm disabled:bg-transparent disabled:text-slate-600"
                              />
                              <input
                                value={item.customerName}
                                disabled={locked}
                                onChange={(e) => patch(item.key, { customerName: e.target.value })}
                                placeholder="Optional"
                                aria-label={`Customer for ${item.file.name}`}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm disabled:bg-transparent disabled:text-slate-600"
                              />
                              {item.status === "done" && item.savedId ? (
                                <a href={`/api/business-development/po-submissions/${item.savedId}/file`} target="_blank" rel="noreferrer" aria-label={`View ${item.file.name}`} className="text-teal-700 hover:text-teal-900">
                                  <Eye className="h-4 w-4" />
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  disabled={locked}
                                  onClick={() => setQueue((prev) => prev.filter((x) => x.key !== item.key))}
                                  aria-label={`Remove ${item.file.name}`}
                                  className="text-slate-400 hover:text-slate-700 disabled:opacity-30"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                            {(item.status === "uploading" || item.status === "saving") && (
                              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                                <div className="h-full rounded-full bg-teal-500 transition-all" style={{ width: `${item.progress}%` }} />
                              </div>
                            )}
                            {item.status === "error" && item.error && <p className="mt-1 text-[11px] font-semibold text-rose-700">{item.error}</p>}
                            {item.status === "done" && item.savedPath && (
                              <p className="mt-1 truncate font-mono text-[10px] text-emerald-700">Filed: {item.savedPath}</p>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}

                {message && (
                  <p className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${message.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>{message.text}</p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
                  <p className="text-xs text-slate-600">
                    Submitting as <span className="font-bold text-slate-900">{submitterName}</span>
                    {queue.length > 0 && (
                      <>
                        {" "}· {pendingCount} to upload{queue.some((x) => x.status === "done") ? `, ${queue.filter((x) => x.status === "done").length} filed` : ""}
                      </>
                    )}
                  </p>
                  <div className="flex gap-2">
                    {queue.some((x) => x.status === "done") && !busy && (
                      <button type="button" onClick={() => setQueue((prev) => prev.filter((x) => x.status !== "done"))} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50">
                        Clear filed
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={pendingCount === 0 || busy || !canUploadHere}
                      onClick={submitAll}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                    >
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
                      {busy ? "Uploading…" : `Submit ${pendingCount || ""} ${docType}${pendingCount === 1 ? "" : "s"}`.replace("  ", " ")}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4">
            <button
              type="button"
              disabled={step === 1}
              onClick={() => setStep(step - 1)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ChevronLeft className="h-3.5 w-3.5" /> Previous Step
            </button>
            <p className="hidden text-xs text-slate-500 sm:block">Step {step} of 6: click a folder or press Continue.</p>
            {step < 6 && (
              <button type="button" onClick={() => setStep(step + 1)} className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-2 text-xs font-bold text-white hover:bg-teal-700">
                Continue to Step {step + 1} <ChevronRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </section>

      <section id="recent-files" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              Recent Tracked &amp; Submitted PO / SO Files
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{files.length} files</span>
            </h2>
            <p className="text-xs text-slate-500">PO files from the BD Team and Sales Orders from SOD, with their SharePoint folder.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <label className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search file, PO no, customer, folder…"
                className="w-72 rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm"
              />
            </label>
            <select aria-label="Folder and type" value={filter} onChange={(e) => setFilter(e.target.value)} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
              <option value="ALL">All Folders &amp; Types</option>
              <option value="NORMAL ORDER">PO · NORMAL ORDER</option>
              <option value="PO ILA">PO · PO ILA</option>
              <option value="PETROMART">PO · PETROMART</option>
              <option value="SO">SO (Sales Orders)</option>
            </select>
          </div>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-xs">
            <thead className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              <tr>
                <th className="py-2 pr-3">File Name / Reference</th>
                <th className="py-2 pr-3">SharePoint Folder</th>
                <th className="py-2 pr-3">Folder / Type</th>
                <th className="py-2 pr-3">Submitted</th>
                <th className="py-2 pr-3">Submitted By</th>
                <th className="py-2 text-right">File</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shownFiles.map((f) => {
                const badge = fileBadge(f)
                return (
                  <tr key={f.id}>
                    <td className="py-2.5 pr-3">
                      <p className="flex items-center gap-1.5 font-semibold text-slate-900">
                        <span className={`rounded px-1 text-[9px] font-bold text-white ${f.docType === "SO" ? "bg-blue-600" : "bg-teal-600"}`}>{f.docType}</span>
                        {f.fileName}
                      </p>
                      <p className="text-[11px] text-slate-500">{[f.poNumber, f.customerName, kb(f.fileSize)].filter(Boolean).join(" · ")}</p>
                    </td>
                    <td className="py-2.5 pr-3">
                      <a
                        href={sharepointFolderUrl(f.mirroredPath.split(" > ").slice(2))}
                        target="_blank"
                        rel="noreferrer"
                        title="Open this folder in SharePoint"
                        className="inline-flex items-center gap-1 rounded-md bg-slate-50 px-2 py-1 font-mono text-[10px] text-slate-600 ring-1 ring-slate-200 hover:text-teal-700 hover:ring-teal-300"
                      >
                        {f.mirroredPath.split(" > ").slice(3).join(" › ")}
                        <ExternalLink className="h-3 w-3 shrink-0" />
                      </a>
                    </td>
                    <td className="py-2.5 pr-3">
                      <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}>{badge.label}</span>
                      {f.syncStatus === "SYNCED" && <span className="ml-1 text-[10px] font-semibold text-emerald-600">In SharePoint</span>}
                    </td>
                    <td className="py-2.5 pr-3 text-slate-600">
                      {new Date(f.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                    </td>
                    <td className="py-2.5 pr-3 font-semibold text-slate-700">{f.submittedByName}</td>
                    <td className="py-2.5 text-right">
                      <a href={`/api/business-development/po-submissions/${f.id}/file`} target="_blank" rel="noreferrer" className="mr-2 inline-flex items-center gap-1 font-bold text-teal-700 hover:underline">
                        <FolderOpen className="h-3.5 w-3.5" /> View
                      </a>
                      <a href={`/api/business-development/po-submissions/${f.id}/file?download=1`} className="inline-flex items-center gap-1 font-bold text-slate-600 hover:underline">
                        <Download className="h-3.5 w-3.5" /> Download
                      </a>
                    </td>
                  </tr>
                )
              })}
              {shownFiles.length === 0 && (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">{files.length === 0 ? "No files submitted yet." : "No files match your search."}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

    </div>
  )
}

const MAX_BATCH = 10

type QueuedFile = {
  key: string
  file: File
  poNumber: string
  customerName: string
  status: "ready" | "uploading" | "saving" | "done" | "error"
  progress: number
  error?: string
  savedId?: string
  savedPath?: string
  syncStatus?: string
}

/** PUT straight to R2 with upload progress, which fetch() cannot report. */
function putWithProgress(url: string, file: File, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("PUT", url)
    xhr.setRequestHeader("Content-Type", file.type)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 95))
    }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("The file could not be uploaded to storage.")))
    xhr.onerror = () => reject(new Error("Network error while uploading. Please try again."))
    xhr.send(file)
  })
}

function QueueIcon({ status }: { status: QueuedFile["status"] }) {
  if (status === "done") return <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
  if (status === "error") return <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
  if (status === "uploading" || status === "saving") return <Loader2 className="h-5 w-5 shrink-0 animate-spin text-teal-600" />
  return <FileText className="h-5 w-5 shrink-0 text-slate-400" />
}

function QueueStatus({ item }: { item: QueuedFile }) {
  switch (item.status) {
    case "uploading":
      return <span className="font-semibold text-teal-700">Uploading {item.progress}%</span>
    case "saving":
      return <span className="font-semibold text-teal-700">Filing…</span>
    case "done":
      return (
        <span className="font-semibold text-emerald-700">
          Filed{item.syncStatus === "SYNCED" ? " · copied to SharePoint" : item.syncStatus === "FAILED" ? " · SharePoint copy failed" : ""}
        </span>
      )
    case "error":
      return <span className="font-semibold text-rose-700">Failed</span>
    default:
      return <span>Ready</span>
  }
}


function StepBody({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="mt-1">
      <h3 className="text-lg font-bold text-slate-900">{title}</h3>
      <p className="mb-4 text-xs text-slate-500">{hint}</p>
      {children}
    </div>
  )
}

function FolderCard({
  title,
  subtitle,
  badge,
  highlight,
  disabled,
  compact,
  tone = "text-amber-500",
  onClick,
}: {
  title: string
  subtitle?: string
  badge?: string
  highlight?: boolean
  disabled?: boolean
  compact?: boolean
  tone?: string
  onClick?: () => void
}) {
  const content = (
    <>
      {badge && (
        <span className={`absolute right-2 top-2 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase ${badge === "Today" ? "bg-rose-600 text-white" : "bg-teal-600 text-white"}`}>
          {badge}
        </span>
      )}
      <Folder className={`${compact ? "h-5 w-5" : "h-7 w-7"} ${tone}`} />
      <span className={`mt-2 block font-bold text-slate-900 ${compact ? "text-xs" : "text-sm"}`}>{title}</span>
      {subtitle && <span className="block text-[10px] text-slate-500">{subtitle}</span>}
    </>
  )
  const className = `relative block w-full rounded-xl border text-left transition ${compact ? "p-3" : "p-4"} ${
    highlight ? "border-teal-400 bg-teal-50/50 ring-1 ring-teal-200" : "border-slate-200 hover:border-teal-300"
  } ${disabled ? "cursor-default opacity-60" : ""}`
  if (!onClick) return <div className={className}>{content}</div>
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={className}>
      {content}
    </button>
  )
}
