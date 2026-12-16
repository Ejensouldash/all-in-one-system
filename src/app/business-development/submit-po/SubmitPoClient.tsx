"use client"

import { useMemo, useRef, useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertCircle,
  AlertTriangle,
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
  Pencil,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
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
  buildStandardPoFileName,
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
  poDate: string | null
  totalAmount: number | null
  runningNumber: number | null
  aiModel: string | null
  duplicateOverride: boolean
  submittedByName: string
  syncStatus: string
  createdAt: string
}

type DuplicateAlert = {
  id: string
  reason: "EXACT_FILE" | "EXACT_PO_NUMBER" | "AI_SIMILAR" | "BATCH_DUPLICATE"
  severity: "high" | "medium"
  message: string
  fileName: string
  poNumber: string | null
  customerName: string | null
  poDate: string | null
  totalAmount: number | null
  mirroredPath: string
  submittedByName: string
  createdAt: string
}

type Props = {
  today: string
  submitterName: string
  canSubmitPo: boolean
  canUploadSo: boolean
  canManagePo: boolean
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

const MAX_BATCH = 10

type QueuedFile = {
  key: string
  file: File
  poNumber: string
  customerName: string
  poDate: string // YYYY-MM-DD
  targetCategory: string
  targetDestination: string
  fileName: string
  customFileNameEdited: boolean
  nextRunningNumber: number
  totalAmount: number | null
  fileHash: string | null
  aiModel: string | null
  aiConfidence: number | null
  aiWarnings: string[]
  aiSummaryJson: Record<string, unknown> | null
  duplicates: DuplicateAlert[]
  duplicateOverride: boolean
  status: "scanning" | "ready" | "uploading" | "saving" | "done" | "error"
  progress: number
  error?: string
  savedId?: string
  savedFileName?: string
  savedPath?: string
  syncStatus?: string
}

const kb = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`

const isoFromParts = (y: number, m: number, d: number) =>
  `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`

function partsFromIso(iso: string, fallback: { year: number; month: number; day: number }) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  if (!m) return fallback
  return { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) }
}

function normPoKey(po?: string | null) {
  return (po ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")
}

export function SubmitPoClient({ today, submitterName, canSubmitPo, canUploadSo, canManagePo, files }: Props) {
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
  const [smartDragging, setSmartDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [filter, setFilter] = useState("ALL")
  const [search, setSearch] = useState("")

  // Rename & Delete modal state (gated by BD_PO_MANAGE)
  const [renameTarget, setRenameTarget] = useState<SubmittedFile | null>(null)
  const [renameFileName, setRenameFileName] = useState("")
  const [renamePoNumber, setRenamePoNumber] = useState("")
  const [renameCustomer, setRenameCustomer] = useState("")
  const [deleteTarget, setDeleteTarget] = useState<SubmittedFile | null>(null)
  const [manageBusy, setManageBusy] = useState(false)
  const [manageFeedback, setManageFeedback] = useState<{ tone: "ok" | "error"; text: string } | null>(null)

  const fileInput = useRef<HTMLInputElement>(null)
  const smartFileInput = useRef<HTMLInputElement>(null)

  const monthFolder = sharepointMonthFolder(year, month)
  const dateFolder = sharepointDateFolder(month, day)
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const segments = useMemo(() => {
    const all = buildMirroredPath({ year, monthFolder, dateFolder, category, destination })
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
  const scanningCount = queue.filter((q) => q.status === "scanning").length
  const pendingCount = queue.filter((q) => q.status === "ready" || q.status === "error").length

  const patch = (key: string, next: Partial<QueuedFile> | ((cur: QueuedFile) => Partial<QueuedFile>)) =>
    setQueue((prev) => prev.map((q) => (q.key === key ? { ...q, ...(typeof next === "function" ? next(q) : next) } : q)))

  // Detect duplicates within the active upload queue too (same file hash or same PO number).
  const batchDuplicateMap = useMemo(() => {
    const map = new Map<string, DuplicateAlert[]>()
    for (let i = 0; i < queue.length; i++) {
      const cur = queue[i]
      if (cur.status === "done") continue
      const alerts: DuplicateAlert[] = []
      for (let j = 0; j < queue.length; j++) {
        if (i === j) continue
        const other = queue[j]
        if (cur.fileHash && other.fileHash && cur.fileHash === other.fileHash) {
          alerts.push({
            id: other.key,
            reason: "BATCH_DUPLICATE",
            severity: "high",
            message: `Same file is already in this upload queue ("${other.file.name}").`,
            fileName: other.fileName,
            poNumber: other.poNumber || null,
            customerName: other.customerName || null,
            poDate: other.poDate,
            totalAmount: other.totalAmount,
            mirroredPath: "Current upload batch",
            submittedByName: submitterName,
            createdAt: new Date().toISOString(),
          })
        } else if (normPoKey(cur.poNumber).length >= 3 && normPoKey(cur.poNumber) === normPoKey(other.poNumber)) {
          alerts.push({
            id: other.key,
            reason: "BATCH_DUPLICATE",
            severity: "high",
            message: `Duplicate PO Number "${cur.poNumber}" in this upload queue ("${other.file.name}").`,
            fileName: other.fileName,
            poNumber: other.poNumber || null,
            customerName: other.customerName || null,
            poDate: other.poDate,
            totalAmount: other.totalAmount,
            mirroredPath: "Current upload batch",
            submittedByName: submitterName,
            createdAt: new Date().toISOString(),
          })
        }
      }
      if (alerts.length > 0) map.set(cur.key, alerts)
    }
    return map
  }, [queue, submitterName])

  const analyzeOne = async (
    item: QueuedFile,
    opts: { autoApplyFolder: boolean; batchOffset: number; fallbackDate: string },
  ) => {
    try {
      const fd = new FormData()
      fd.append("file", item.file)
      fd.append("docType", docType)
      fd.append("fallbackDate", opts.fallbackDate)
      const res = await fetch("/api/business-development/po-submissions/analyze", { method: "POST", body: fd })
      const data = await res.json().catch(() => null)
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Smart AI scan could not read this file.")
      }
      const ext = data.extracted
      const effDate: string = data.effectiveDate || opts.fallbackDate
      const seqNum = (Number(data.nextRunningNumber) || 1) + opts.batchOffset
      const suggestedCat: string = data.suggestedFolder?.category || category
      const suggestedDest: string = docType === "SO" ? "MAIN" : (data.suggestedFolder?.destination || destination)
      const standardName = buildStandardPoFileName({
        docType,
        companyName: ext?.companyName || ext?.outletName || "",
        poDateIso: effDate,
        runningNumber: seqNum,
        originalFileName: item.file.name,
      })

      if (opts.autoApplyFolder && data.suggestedFolder) {
        setYear(data.suggestedFolder.year)
        setMonth(data.suggestedFolder.month)
        setDay(data.suggestedFolder.day)
        setCategory(suggestedCat)
        setDestination(suggestedDest)
      }

      patch(item.key, {
        status: "ready",
        customerName: ext?.companyName || ext?.outletName || "",
        poNumber: ext?.poNumber || "",
        poDate: effDate,
        targetCategory: opts.autoApplyFolder ? suggestedCat : category,
        targetDestination: opts.autoApplyFolder ? suggestedDest : destination,
        nextRunningNumber: seqNum,
        fileName: standardName,
        customFileNameEdited: false,
        totalAmount: typeof ext?.totalAmount === "number" && ext.totalAmount > 0 ? ext.totalAmount : null,
        fileHash: data.fileHash || null,
        aiModel: data.model || null,
        aiConfidence: typeof ext?.confidence === "number" ? ext.confidence : null,
        aiWarnings: Array.isArray(ext?.warnings) ? ext.warnings : [],
        aiSummaryJson: {
          outletName: ext?.outletName || "",
          lineItemsCount: Array.isArray(ext?.lineItems) ? ext.lineItems.length : 0,
          lineItems: Array.isArray(ext?.lineItems) ? ext.lineItems.slice(0, 15) : [],
          remarks: ext?.remarks || "",
          confidence: ext?.confidence ?? 0,
        },
        duplicates: Array.isArray(data.duplicates) ? data.duplicates : [],
        duplicateOverride: false,
      })
    } catch (err) {
      const msg = err instanceof Error ? err.message : "AI scan unavailable."
      patch(item.key, {
        status: "ready",
        aiModel: "manual-fallback",
        aiWarnings: [`${msg} You can fill in the fields manually and still submit.`],
      })
    }
  }

  const addFiles = (list: FileList | null | undefined, opts: { fromSmartTop?: boolean } = {}) => {
    if (!list || list.length === 0) return
    const rejected: string[] = []
    const added: QueuedFile[] = []
    const currentDateIso = isoFromParts(year, month, day)
    const existingPending = queue.filter((q) => q.status !== "done").length

    for (const f of Array.from(list)) {
      const mime = f.type || (f.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "")
      if (!PO_UPLOAD_MIME.has(mime)) rejected.push(`${f.name} (type not accepted)`)
      else if (f.size > PO_UPLOAD_MAX_BYTES) rejected.push(`${f.name} (over 25 MB)`)
      else {
        const key = `${f.name}-${f.size}-${f.lastModified}`
        const seqGuess = existingPending + added.length + 1
        added.push({
          key,
          file: f,
          poNumber: "",
          customerName: "",
          poDate: opts.fromSmartTop ? today : currentDateIso,
          targetCategory: category,
          targetDestination: destination,
          fileName: buildStandardPoFileName({
            docType,
            companyName: "",
            poDateIso: opts.fromSmartTop ? today : currentDateIso,
            runningNumber: seqGuess,
            originalFileName: f.name,
          }),
          customFileNameEdited: false,
          nextRunningNumber: seqGuess,
          totalAmount: null,
          fileHash: null,
          aiModel: null,
          aiConfidence: null,
          aiWarnings: [],
          aiSummaryJson: null,
          duplicates: [],
          duplicateOverride: false,
          status: "scanning",
          progress: 0,
        })
      }
    }

    const deduped = added.filter((n) => !queue.some((p) => p.key === n.key))
    const capped = deduped.slice(0, Math.max(0, MAX_BATCH - queue.length))
    if (capped.length > 0) {
      setQueue((prev) => [...prev, ...capped])
      if (opts.fromSmartTop) setStep(6)
      // Run Smart AI analysis on each newly added file
      void (async () => {
        for (let idx = 0; idx < capped.length; idx++) {
          await analyzeOne(capped[idx], {
            autoApplyFolder: Boolean(opts.fromSmartTop) && idx === 0,
            batchOffset: idx,
            fallbackDate: opts.fromSmartTop ? today : currentDateIso,
          })
        }
      })()
    }

    setMessage(
      rejected.length
        ? { tone: "error", text: `Not added: ${rejected.join(", ")}. Only PDF, PNG, JPG and Excel up to 25 MB.` }
        : null,
    )
    if (fileInput.current) fileInput.current.value = ""
    if (smartFileInput.current) smartFileInput.current.value = ""
  }

  const updateFieldAndAutoName = (
    item: QueuedFile,
    changes: Partial<Pick<QueuedFile, "customerName" | "poDate" | "poNumber" | "targetCategory" | "targetDestination">>,
  ) => {
    const nextCustomer = changes.customerName ?? item.customerName
    const nextDate = changes.poDate ?? item.poDate
    const nextPatch: Partial<QueuedFile> = { ...changes }
    if (!item.customFileNameEdited) {
      nextPatch.fileName = buildStandardPoFileName({
        docType,
        companyName: nextCustomer,
        poDateIso: nextDate,
        runningNumber: item.nextRunningNumber,
        originalFileName: item.file.name,
      })
    }
    patch(item.key, nextPatch)
  }

  const uploadOne = async (item: QueuedFile) => {
    const allDups = [...item.duplicates, ...(batchDuplicateMap.get(item.key) ?? [])]
    if (allDups.length > 0 && !item.duplicateOverride) {
      patch(item.key, {
        status: "error",
        error: "Duplicate detected. Tick 'Upload anyway (override)' below or remove this file.",
      })
      return false
    }

    const dp = partsFromIso(item.poDate, { year, month, day })
    const folder = {
      docType,
      year: dp.year,
      month: dp.month,
      day: dp.day,
      category: item.targetCategory || category,
      destination: docType === "SO" ? "MAIN" : (item.targetDestination || destination),
    }
    const mimeType = item.file.type || (item.file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "")
    patch(item.key, { status: "uploading", progress: 0, error: undefined })

    try {
      let objectKey = ""
      let fileHash = item.fileHash

      // Step 1: Try direct R2 presigned PUT; automatically fall back to server-side upload on CORS/network error.
      let directOk = false
      try {
        const urlRes = await fetch("/api/business-development/po-submissions/upload-url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...folder, fileName: item.fileName, mimeType, fileSize: item.file.size }),
        })
        const urlData = await urlRes.json().catch(() => null)
        if (urlRes.ok && urlData?.uploadUrl && urlData?.objectKey) {
          await putWithProgress(urlData.uploadUrl, item.file, mimeType, (pct) => patch(item.key, { progress: pct }))
          objectKey = urlData.objectKey
          directOk = true
        }
      } catch (directErr) {
        console.warn("[Submit PO] Direct R2 PUT failed (likely CORS), switching to server upload fallback:", directErr)
      }

      if (!directOk) {
        patch(item.key, { progress: 10 })
        const serverUp = await uploadViaServerFallback({
          folder,
          file: item.file,
          fileName: item.fileName,
          onProgress: (pct) => patch(item.key, { progress: pct }),
        })
        objectKey = serverUp.objectKey
        fileHash = serverUp.fileHash || fileHash
      }

      // Step 2: Record submission with atomic daily running number & SharePoint sync
      patch(item.key, { status: "saving", progress: 100 })
      const saveRes = await fetch("/api/business-development/po-submissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...folder,
          objectKey,
          fileName: item.fileName,
          customFileNameEdited: item.customFileNameEdited,
          mimeType,
          poNumber: item.poNumber,
          customerName: item.customerName,
          poDate: item.poDate,
          totalAmount: item.totalAmount,
          fileHash,
          aiModel: item.aiModel,
          aiSummaryJson: item.aiSummaryJson,
          duplicateOverride: item.duplicateOverride,
          duplicateOfId: item.duplicates[0]?.id ?? null,
        }),
      })
      const saved = await saveRes.json().catch(() => null)
      if (!saveRes.ok) {
        if (saveRes.status === 409 && Array.isArray(saved?.duplicates)) {
          patch(item.key, {
            status: "error",
            duplicates: saved.duplicates,
            error: saved.error || "Duplicate PO detected. Review below and tick override if intentional.",
          })
          return false
        }
        throw new Error(saved?.error || `The file could not be recorded (${saveRes.status}).`)
      }

      patch(item.key, {
        status: "done",
        savedId: saved.id,
        savedFileName: saved.fileName,
        savedPath: saved.mirroredPath,
        syncStatus: saved.syncStatus,
      })
      return true
    } catch (e) {
      patch(item.key, { status: "error", error: e instanceof Error ? e.message : "Upload failed." })
      return false
    }
  }

  const submitAll = async () => {
    if (scanningCount > 0) return
    const todo = queue.filter((q) => q.status === "ready" || q.status === "error")
    if (todo.length === 0) return
    setBusy(true)
    setMessage(null)
    let ok = 0
    for (const item of todo) if (await uploadOne(item)) ok++
    setBusy(false)
    setMessage(
      ok === todo.length
        ? { tone: "ok", text: `${ok} file${ok === 1 ? "" : "s"} filed successfully with daily running numbers.` }
        : { tone: "error", text: `${ok} of ${todo.length} files filed. Fix or override the flagged items below and press Submit again.` },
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

  const openRename = (f: SubmittedFile) => {
    setRenameTarget(f)
    setRenameFileName(f.fileName)
    setRenamePoNumber(f.poNumber ?? "")
    setRenameCustomer(f.customerName ?? "")
    setManageFeedback(null)
  }

  const confirmRename = async () => {
    if (!renameTarget || !renameFileName.trim()) return
    setManageBusy(true)
    setManageFeedback(null)
    try {
      const res = await fetch(`/api/business-development/po-submissions/${renameTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: renameFileName.trim(),
          poNumber: renamePoNumber.trim(),
          customerName: renameCustomer.trim(),
        }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || "Rename failed.")
      setRenameTarget(null)
      setManageFeedback({
        tone: "ok",
        text: data?.sharepointWarning
          ? `Renamed to ${data.file.fileName} (note: ${data.sharepointWarning})`
          : `Renamed to ${data.file.fileName}.`,
      })
      router.refresh()
    } catch (e) {
      setManageFeedback({ tone: "error", text: e instanceof Error ? e.message : "Rename failed." })
    } finally {
      setManageBusy(false)
    }
  }

  const confirmDelete = async () => {
    if (!deleteTarget) return
    setManageBusy(true)
    setManageFeedback(null)
    try {
      const res = await fetch(`/api/business-development/po-submissions/${deleteTarget.id}`, { method: "DELETE" })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || "Delete failed.")
      const deletedName = deleteTarget.fileName
      setDeleteTarget(null)
      setManageFeedback({
        tone: "ok",
        text: data?.sharepointWarning
          ? `Deleted "${deletedName}" from AIO (note: ${data.sharepointWarning})`
          : `Deleted "${deletedName}".`,
      })
      router.refresh()
    } catch (e) {
      setManageFeedback({ tone: "error", text: e instanceof Error ? e.message : "Delete failed." })
    } finally {
      setManageBusy(false)
    }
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
      {/* Top Smart AI PO Scan Quick Dropzone */}
      {canUploadHere && (
        <section className="overflow-hidden rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50/70 via-white to-teal-50/70 p-5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-white">
                  <Sparkles className="h-3 w-3" /> Smart AI PO Scan
                </span>
                <span className="rounded-full border border-indigo-200 bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-700">
                  Gemini 4 Hydrogen → 3.8 Flash
                </span>
                <span className="rounded-full border border-teal-200 bg-white px-2 py-0.5 text-[10px] font-bold text-teal-700">
                  Auto-Name: PO-COMPANY-DD.MM.YYYY-0001
                </span>
              </div>
              <h2 className="mt-1.5 text-base font-black text-slate-900">
                Drop {docType === "PO" ? "Purchase Orders" : "Sales Orders"} here for instant AI reading &amp; duplicate check
              </h2>
              <p className="text-xs text-slate-600">
                AI automatically detects Company Name, PO Number, PO Date &amp; Category (Normal Order / Petromart), selects the
                SharePoint folder, checks duplicates, and assigns the daily 4-digit running number.
              </p>
            </div>
            {(canSubmitPo || canUploadSo) && (
              <div className="inline-flex rounded-xl border border-slate-200 bg-white p-1">
                {(["PO", "SO"] as const).map((t) => {
                  const allowed = t === "PO" ? canSubmitPo : canUploadSo
                  return (
                    <button
                      key={t}
                      type="button"
                      disabled={!allowed || busy}
                      onClick={() => {
                        setDocType(t)
                        setDestination("MAIN")
                      }}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold ${
                        docType === t ? "bg-slate-900 text-white" : "text-slate-600"
                      } disabled:cursor-not-allowed disabled:opacity-40`}
                    >
                      {!allowed && <Lock className="h-3 w-3" />}
                      {t === "PO" ? "Purchase Order (BD)" : "Sales Order (SOD)"}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault()
              setSmartDragging(true)
            }}
            onDragLeave={() => setSmartDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setSmartDragging(false)
              addFiles(e.dataTransfer.files, { fromSmartTop: true })
            }}
            onClick={() => !busy && smartFileInput.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && smartFileInput.current?.click()}
            className={`mt-3 flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed px-5 py-4 transition ${
              smartDragging
                ? "border-indigo-500 bg-indigo-50"
                : "border-indigo-200 bg-white/80 hover:border-indigo-400 hover:bg-indigo-50/40"
            }`}
          >
            <span className="rounded-xl bg-indigo-100 p-3 text-indigo-700">
              <Sparkles className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold text-slate-900">
                Drop PO files here or click to Smart-Scan (auto-jumps to review &amp; submit)
              </span>
              <span className="block text-xs text-slate-500">
                PDF, PNG, JPG or Excel · up to 25 MB each · up to {MAX_BATCH} files at once · Or use the 6-step guided folders below
              </span>
            </span>
            <input
              ref={smartFileInput}
              type="file"
              multiple
              accept={PO_UPLOAD_ACCEPT}
              className="hidden"
              onChange={(e) => addFiles(e.target.files, { fromSmartTop: true })}
            />
          </div>
        </section>
      )}

      {/* Existing 6-Step Guided Flow */}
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
            <div className="mt-1 grid gap-5 lg:grid-cols-[310px_1fr]">
              <aside className="space-y-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">Default Folder</p>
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
                          onClick={() => {
                            setDestination(d.id)
                            setQueue((prev) =>
                              prev.map((q) => (q.status === "ready" || q.status === "error" ? { ...q, targetDestination: d.id } : q)),
                            )
                          }}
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
                      Every dropped file is scanned by Smart AI for Company Name, PO Number, Date &amp; duplicates, and auto-named with a daily 4-digit running number.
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
                      <span className="block text-xs text-slate-500">PDF, PNG, JPG or Excel · up to 25 MB each · up to {MAX_BATCH} files at once · Auto-scanned by Smart AI</span>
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
                  <div className="mt-4 space-y-3">
                    {queue.map((item) => {
                      const locked = item.status === "scanning" || item.status === "uploading" || item.status === "saving" || item.status === "done"
                      const allDuplicates = [...item.duplicates, ...(batchDuplicateMap.get(item.key) ?? [])]
                      const hasDup = allDuplicates.length > 0 && item.status !== "done"
                      const dp = partsFromIso(item.poDate, { year, month, day })
                      const itemPathPreview = formatMirroredPath(
                        buildMirroredPath({
                          year: dp.year,
                          monthFolder: sharepointMonthFolder(dp.year, dp.month),
                          dateFolder: sharepointDateFolder(dp.month, dp.day),
                          category: item.targetCategory,
                          destination: docType === "SO" ? "MAIN" : item.targetDestination,
                        }),
                      )

                      return (
                        <div
                          key={item.key}
                          className={`rounded-2xl border p-4 transition ${
                            item.status === "done"
                              ? "border-emerald-200 bg-emerald-50/40"
                              : item.status === "error" || (hasDup && !item.duplicateOverride)
                                ? "border-rose-300 bg-rose-50/30"
                                : "border-slate-200 bg-white"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2.5">
                              <QueueIcon status={item.status} />
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="truncate text-sm font-bold text-slate-900">{item.savedFileName || item.fileName}</span>
                                  {item.aiModel && item.aiModel !== "manual-fallback" && (
                                    <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 ring-1 ring-indigo-200">
                                      <Sparkles className="h-2.5 w-2.5" /> {item.aiModel}
                                    </span>
                                  )}
                                  {item.totalAmount !== null && item.totalAmount > 0 && (
                                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-700">
                                      RM {item.totalAmount.toLocaleString("en-MY", { minimumFractionDigits: 2 })}
                                    </span>
                                  )}
                                </div>
                                <p className="text-[11px] text-slate-500">
                                  Original: {item.file.name} ({kb(item.file.size)}) · <QueueStatus item={item} />
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              {item.status === "done" && item.savedId ? (
                                <a href={`/api/business-development/po-submissions/${item.savedId}/file`} target="_blank" rel="noreferrer" className="text-teal-700 hover:text-teal-900">
                                  <Eye className="h-4 w-4" />
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  disabled={locked}
                                  onClick={() => setQueue((prev) => prev.filter((x) => x.key !== item.key))}
                                  aria-label={`Remove ${item.file.name}`}
                                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Editable AI-extracted fields & standardized filename */}
                          <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                            <label className="block">
                              <span className="text-[10px] font-bold uppercase text-slate-500">Company Name (AI)</span>
                              <input
                                value={item.customerName}
                                disabled={locked}
                                onChange={(e) => updateFieldAndAutoName(item, { customerName: e.target.value })}
                                placeholder="Detected company name"
                                className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold uppercase disabled:bg-slate-50"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] font-bold uppercase text-slate-500">{docType === "PO" ? "PO Number" : "SO Number"}</span>
                              <input
                                value={item.poNumber}
                                disabled={locked}
                                onChange={(e) => updateFieldAndAutoName(item, { poNumber: e.target.value })}
                                placeholder="Auto-extracted"
                                className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold uppercase disabled:bg-slate-50"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] font-bold uppercase text-slate-500">PO Date</span>
                              <input
                                type="date"
                                value={item.poDate}
                                disabled={locked}
                                onChange={(e) => updateFieldAndAutoName(item, { poDate: e.target.value })}
                                className="mt-0.5 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold disabled:bg-slate-50"
                              />
                            </label>
                            <label className="block">
                              <span className="text-[10px] font-bold uppercase text-slate-500">Category / Folder</span>
                              <select
                                value={`${item.targetCategory}|${docType === "SO" ? "MAIN" : item.targetDestination}`}
                                disabled={locked}
                                onChange={(e) => {
                                  const [cat, dest] = e.target.value.split("|")
                                  updateFieldAndAutoName(item, { targetCategory: cat, targetDestination: dest })
                                }}
                                className="mt-0.5 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold disabled:bg-slate-50"
                              >
                                <option value="NORMAL ORDER|MAIN">NORMAL ORDER (Main)</option>
                                {docType === "PO" && <option value="NORMAL ORDER|PO ILA">NORMAL ORDER › PO ILA</option>}
                                <option value="PETROMART|MAIN">PETROMART (Main)</option>
                              </select>
                            </label>
                          </div>

                          <div className="mt-2.5 flex flex-wrap items-end gap-2">
                            <label className="min-w-[260px] flex-1">
                              <span className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-500">
                                <span>Final File Name (daily running number assigned at save)</span>
                                {item.customFileNameEdited && !locked && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      patch(item.key, {
                                        customFileNameEdited: false,
                                        fileName: buildStandardPoFileName({
                                          docType,
                                          companyName: item.customerName,
                                          poDateIso: item.poDate,
                                          runningNumber: item.nextRunningNumber,
                                          originalFileName: item.file.name,
                                        }),
                                      })
                                    }
                                    className="font-bold normal-case text-teal-700 hover:underline"
                                  >
                                    Reset to auto-format
                                  </button>
                                )}
                              </span>
                              <input
                                value={item.fileName}
                                disabled={locked}
                                onChange={(e) => patch(item.key, { fileName: e.target.value, customFileNameEdited: true })}
                                className="mt-0.5 w-full rounded-lg border border-slate-200 bg-slate-50/70 px-2.5 py-1.5 font-mono text-xs font-semibold text-slate-800 disabled:opacity-70"
                              />
                            </label>
                            <p className="truncate font-mono text-[10px] text-slate-400" title={itemPathPreview}>
                              → {itemPathPreview.split(" > ").slice(3).join(" › ")}
                            </p>
                          </div>

                          {/* AI Warnings */}
                          {item.aiWarnings.length > 0 && item.status !== "done" && (
                            <ul className="mt-2 space-y-1 text-[11px] text-amber-700">
                              {item.aiWarnings.map((w, idx) => (
                                <li key={idx} className="flex items-start gap-1.5">
                                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                  <span>{w}</span>
                                </li>
                              ))}
                            </ul>
                          )}

                          {/* Multi-Layer Duplicate Warning Banner */}
                          {hasDup && (
                            <div className="mt-3 rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
                              <p className="flex items-center gap-1.5 font-black text-rose-800">
                                <AlertTriangle className="h-4 w-4 shrink-0" />
                                Possible Duplicate {docType} Detected ({allDuplicates.length})
                              </p>
                              <ul className="mt-1.5 space-y-1.5">
                                {allDuplicates.map((d, idx) => (
                                  <li key={`${d.id}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white/80 px-2.5 py-1.5 text-[11px] ring-1 ring-rose-200">
                                    <span className="min-w-0">
                                      <span className="font-bold text-rose-800">{d.message}</span>
                                      <span className="block text-slate-600">
                                        Existing: <span className="font-mono font-semibold">{d.fileName}</span>
                                        {d.submittedByName ? ` · by ${d.submittedByName}` : ""}
                                        {d.reason !== "BATCH_DUPLICATE" && d.createdAt
                                          ? ` · ${new Date(d.createdAt).toLocaleString("en-GB", { timeZone: "Asia/Kuala_Lumpur", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}`
                                          : ""}
                                      </span>
                                    </span>
                                    {d.reason !== "BATCH_DUPLICATE" && (
                                      <a
                                        href={`/api/business-development/po-submissions/${d.id}/file`}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="inline-flex shrink-0 items-center gap-1 rounded-md bg-rose-100 px-2 py-1 text-[10px] font-bold text-rose-800 hover:bg-rose-200"
                                      >
                                        <Eye className="h-3 w-3" /> View Existing
                                      </a>
                                    )}
                                  </li>
                                ))}
                              </ul>
                              <label className="mt-2.5 flex cursor-pointer items-center gap-2 font-bold text-rose-900">
                                <input
                                  type="checkbox"
                                  checked={item.duplicateOverride}
                                  disabled={locked}
                                  onChange={(e) => patch(item.key, { duplicateOverride: e.target.checked, error: undefined })}
                                  className="h-4 w-4 rounded border-rose-400 text-rose-600 focus:ring-rose-500"
                                />
                                Upload anyway (I confirmed this is not an accidental duplicate)
                              </label>
                            </div>
                          )}

                          {(item.status === "uploading" || item.status === "saving") && (
                            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                              <div className="h-full rounded-full bg-teal-500 transition-all" style={{ width: `${item.progress}%` }} />
                            </div>
                          )}
                          {item.status === "error" && item.error && (
                            <p className="mt-2 text-xs font-semibold text-rose-700">{item.error}</p>
                          )}
                          {item.status === "done" && item.savedPath && (
                            <p className="mt-2 truncate font-mono text-[10px] text-emerald-700">
                              Filed: {item.savedPath} &gt; {item.savedFileName || item.fileName}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}

                {message && (
                  <p className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${message.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
                    {message.text}
                  </p>
                )}

                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3">
                  <p className="text-xs text-slate-600">
                    Submitting as <span className="font-bold text-slate-900">{submitterName}</span>
                    {queue.length > 0 && (
                      <>
                        {" "}· {scanningCount > 0 ? `${scanningCount} scanning…` : `${pendingCount} to upload`}
                        {queue.some((x) => x.status === "done") ? `, ${queue.filter((x) => x.status === "done").length} filed` : ""}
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
                      disabled={pendingCount === 0 || scanningCount > 0 || busy || !canUploadHere}
                      onClick={submitAll}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-700 disabled:opacity-50"
                    >
                      {busy || scanningCount > 0 ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
                      {scanningCount > 0
                        ? "AI Scanning…"
                        : busy
                          ? "Uploading…"
                          : `Submit ${pendingCount || ""} ${docType}${pendingCount === 1 ? "" : "s"}`.replace("  ", " ")}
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

      {/* Recent Tracked & Submitted PO / SO Files */}
      <section id="recent-files" className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
              Recent Tracked &amp; Submitted PO / SO Files
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{files.length} files</span>
            </h2>
            <p className="text-xs text-slate-500">
              PO files from the BD Team and Sales Orders from SOD, with their SharePoint folder.
              {canManagePo && " Rename & Delete enabled via BD_PO_MANAGE access."}
            </p>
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

        {manageFeedback && (
          <p className={`mt-3 rounded-lg px-3 py-2 text-xs font-semibold ${manageFeedback.tone === "ok" ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-700"}`}>
            {manageFeedback.text}
          </p>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[1040px] text-left text-xs">
            <thead className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
              <tr>
                <th className="py-2 pr-3">File Name / Reference</th>
                <th className="py-2 pr-3">SharePoint Folder</th>
                <th className="py-2 pr-3">Folder / Type</th>
                <th className="py-2 pr-3">Submitted</th>
                <th className="py-2 pr-3">Submitted By</th>
                <th className="py-2 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shownFiles.map((f) => {
                const badge = fileBadge(f)
                return (
                  <tr key={f.id}>
                    <td className="py-2.5 pr-3">
                      <p className="flex flex-wrap items-center gap-1.5 font-semibold text-slate-900">
                        <span className={`rounded px-1 text-[9px] font-bold text-white ${f.docType === "SO" ? "bg-blue-600" : "bg-teal-600"}`}>{f.docType}</span>
                        <span>{f.fileName}</span>
                        {f.aiModel && f.aiModel !== "manual-fallback" && (
                          <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold text-indigo-700" title={`Scanned with ${f.aiModel}`}>
                            AI
                          </span>
                        )}
                        {f.duplicateOverride && (
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800" title="User confirmed duplicate override">
                            Override
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {[
                          f.poNumber,
                          f.customerName,
                          f.totalAmount ? `RM ${f.totalAmount.toLocaleString("en-MY", { minimumFractionDigits: 2 })}` : null,
                          kb(f.fileSize),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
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
                    <td className="whitespace-nowrap py-2.5 text-right">
                      <a href={`/api/business-development/po-submissions/${f.id}/file`} target="_blank" rel="noreferrer" className="mr-2.5 inline-flex items-center gap-1 font-bold text-teal-700 hover:underline">
                        <FolderOpen className="h-3.5 w-3.5" /> View
                      </a>
                      <a href={`/api/business-development/po-submissions/${f.id}/file?download=1`} className="mr-2.5 inline-flex items-center gap-1 font-bold text-slate-600 hover:underline">
                        <Download className="h-3.5 w-3.5" /> Download
                      </a>
                      {canManagePo && (
                        <>
                          <button
                            type="button"
                            onClick={() => openRename(f)}
                            className="mr-2.5 inline-flex items-center gap-1 font-bold text-indigo-700 hover:underline"
                          >
                            <Pencil className="h-3.5 w-3.5" /> Rename
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDeleteTarget(f)
                              setManageFeedback(null)
                            }}
                            className="inline-flex items-center gap-1 font-bold text-rose-600 hover:underline"
                          >
                            <Trash2 className="h-3.5 w-3.5" /> Delete
                          </button>
                        </>
                      )}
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

      {/* Rename Modal (BD_PO_MANAGE) */}
      {renameTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onClick={() => !manageBusy && setRenameTarget(null)}>
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-slate-950">Rename Submitted {renameTarget.docType}</h3>
              <button type="button" disabled={manageBusy} onClick={() => setRenameTarget(null)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Changes are logged in the BD activity trail{renameTarget.syncStatus === "SYNCED" ? " and synced to SharePoint." : "."}
            </p>
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="text-[11px] font-bold uppercase text-slate-500">File Name</span>
                <input
                  value={renameFileName}
                  onChange={(e) => setRenameFileName(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm font-semibold text-slate-900"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block">
                  <span className="text-[11px] font-bold uppercase text-slate-500">{renameTarget.docType === "SO" ? "SO Number" : "PO Number"}</span>
                  <input
                    value={renamePoNumber}
                    onChange={(e) => setRenamePoNumber(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
                  />
                </label>
                <label className="block">
                  <span className="text-[11px] font-bold uppercase text-slate-500">Customer / Company</span>
                  <input
                    value={renameCustomer}
                    onChange={(e) => setRenameCustomer(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm uppercase"
                  />
                </label>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={manageBusy} onClick={() => setRenameTarget(null)} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">
                Cancel
              </button>
              <button
                type="button"
                disabled={manageBusy || !renameFileName.trim()}
                onClick={confirmRename}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {manageBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pencil className="h-3.5 w-3.5" />}
                Save Rename
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (BD_PO_MANAGE) */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4" onClick={() => !manageBusy && setDeleteTarget(null)}>
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 text-rose-700">
              <Trash2 className="h-5 w-5" />
              <h3 className="text-base font-black">Delete Submitted {deleteTarget.docType}?</h3>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              This permanently removes <span className="font-mono font-bold text-slate-900">{deleteTarget.fileName}</span> from AIO storage
              {deleteTarget.syncStatus === "SYNCED" ? " and SharePoint" : ""}, and records the deletion in the BD activity log.
            </p>
            <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 font-mono text-[10px] text-slate-500">{deleteTarget.mirroredPath}</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={manageBusy} onClick={() => setDeleteTarget(null)} className="rounded-xl px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100">
                Cancel
              </button>
              <button
                type="button"
                disabled={manageBusy}
                onClick={confirmDelete}
                className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {manageBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Delete Permanently
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

/** PUT straight to R2 with upload progress, which fetch() cannot report. */
function putWithProgress(url: string, file: File, mimeType: string, onProgress: (pct: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("PUT", url)
    xhr.setRequestHeader("Content-Type", mimeType)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 95))
    }
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Direct storage upload failed (${xhr.status}).`)))
    xhr.onerror = () => reject(new Error("Direct R2 CORS or network error."))
    xhr.send(file)
  })
}

/** Server-side R2 upload fallback when browser PUT to Cloudflare R2 is blocked by CORS. */
function uploadViaServerFallback(params: {
  folder: { docType: PoDocType; year: number; month: number; day: number; category: string; destination: string }
  file: File
  fileName: string
  onProgress: (pct: number) => void
}): Promise<{ objectKey: string; fileHash?: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open("POST", "/api/business-development/po-submissions/upload")
    const fd = new FormData()
    fd.append("file", params.file)
    fd.append("docType", params.folder.docType)
    fd.append("year", String(params.folder.year))
    fd.append("month", String(params.folder.month))
    fd.append("day", String(params.folder.day))
    fd.append("category", params.folder.category)
    fd.append("destination", params.folder.destination)
    fd.append("fileName", params.fileName)
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) params.onProgress(Math.round((e.loaded / e.total) * 95))
    }
    xhr.onerror = () => reject(new Error("Upload server connection failed. Please check your network."))
    xhr.onload = () => {
      try {
        const body = JSON.parse(xhr.responseText || "{}")
        if (xhr.status >= 200 && xhr.status < 300 && body.objectKey) {
          resolve({ objectKey: body.objectKey, fileHash: body.fileHash })
        } else {
          reject(new Error(body.error || `Server upload failed (${xhr.status}).`))
        }
      } catch {
        reject(new Error(`Server upload failed (${xhr.status}).`))
      }
    }
    xhr.send(fd)
  })
}

function QueueIcon({ status }: { status: QueuedFile["status"] }) {
  if (status === "done") return <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
  if (status === "error") return <AlertCircle className="h-5 w-5 shrink-0 text-rose-600" />
  if (status === "scanning") return <Sparkles className="h-5 w-5 shrink-0 animate-pulse text-indigo-600" />
  if (status === "uploading" || status === "saving") return <Loader2 className="h-5 w-5 shrink-0 animate-spin text-teal-600" />
  return <FileText className="h-5 w-5 shrink-0 text-slate-400" />
}

function QueueStatus({ item }: { item: QueuedFile }) {
  switch (item.status) {
    case "scanning":
      return <span className="font-semibold text-indigo-700">AI scanning PO…</span>
    case "uploading":
      return <span className="font-semibold text-teal-700">Uploading {item.progress}%</span>
    case "saving":
      return <span className="font-semibold text-teal-700">Filing &amp; assigning running no…</span>
    case "done":
      return (
        <span className="font-semibold text-emerald-700">
          Filed{item.syncStatus === "SYNCED" ? " · copied to SharePoint" : item.syncStatus === "FAILED" ? " · SharePoint copy failed" : ""}
        </span>
      )
    case "error":
      return <span className="font-semibold text-rose-700">Needs attention</span>
    default:
      return <span>Ready to submit</span>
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
