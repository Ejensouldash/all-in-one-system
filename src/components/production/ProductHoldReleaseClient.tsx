"use client"

import { Fragment, useCallback, useMemo, useState, type ClipboardEvent } from "react"
import Link from "next/link"
import {
  Sparkles,
  FileSpreadsheet,
  Search,
  RefreshCw,
  FlaskConical,
  History,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ArrowUpDown,
  X,
  ExternalLink,
  Check,
  Loader2,
  FileText,
  Layers,
  Upload,
  ClipboardPaste,
} from "lucide-react"
import {
  DECISION_CATEGORY_LABELS,
  LAB_STATUS_LABELS,
  QA_APPROVAL_LABELS,
  QA_APPROVAL_SELECTABLE_VALUES,
  PRODUCT_SHEET_TABS,
  displayLabStatus,
  formatTodayDmy,
  inferDecisionCategory,
  type ProductDecisionCategoryValue,
  type ProductHoldReleaseAuditItem,
  type ProductHoldReleaseKpi,
  type ProductHoldReleaseRow,
  type ProductLabStatusValue,
  type ProductQaApprovalValue,
  type ProductSheetGroup,
} from "@/lib/production/productHoldReleaseTypes"
import { CoaDetailModal } from "./CoaDetailModal"
import { CoaUploadModal } from "./CoaUploadModal"
import { ExcelImportModal } from "./ExcelImportModal"

interface ProductHoldReleaseClientProps {
  initialRows: ProductHoldReleaseRow[]
  initialKpi: ProductHoldReleaseKpi
  availableWeeks: number[]
  availableMonths: string[]
  /** Holder of the Edit Lab Test Status module (or superadmin): may type into LAB TEST STATUS. */
  canEditLabStatus: boolean
}

function decisionCellClasses(category: ProductDecisionCategoryValue) {
  switch (category) {
    case "HOLD":
      return "bg-[#FFFF00] text-black font-bold hover:brightness-95"
    case "RELEASE":
      return "bg-[#92D050] text-black font-bold hover:brightness-95"
    case "DISPOSED":
      return "bg-[#FF0000] text-white font-bold hover:brightness-95"
    case "INTERNAL":
    default:
      return "bg-white text-slate-900 font-semibold hover:bg-slate-50"
  }
}

function labStatusBadgeClasses(status: ProductLabStatusValue) {
  switch (status) {
    case "NOT_SENT":
      return "bg-slate-100 text-slate-600 border-slate-300"
    case "SENT_TO_LAB":
      return "bg-sky-100 text-sky-900 border-sky-300"
    case "PENDING_RESULT":
      return "bg-amber-100 text-amber-900 border-amber-300"
    case "RESULT_RECEIVED":
      return "bg-emerald-100 text-emerald-900 border-emerald-300"
  }
}

const QA_APPROVAL_CLASSES: Record<ProductQaApprovalValue, string> = {
  PENDING: "bg-white text-slate-400 border-slate-300",
  PASS: "bg-emerald-100 text-emerald-900 border-emerald-400",
  FAIL: "bg-red-100 text-red-900 border-red-400",
}

function formatAuditValue(field: string, value: string | null): string {
  if (!value) return "(empty)"
  if (field === "QA_APPROVAL" && value in QA_APPROVAL_LABELS) {
    return value === "PENDING" ? "(not set)" : QA_APPROVAL_LABELS[value as ProductQaApprovalValue].toUpperCase()
  }
  return value
}

function labResultPillClasses(label: string) {
  const upper = (label || "").toUpperCase()
  if (upper.includes("PASS") || upper === "ND") {
    return "bg-emerald-100 text-emerald-900 border-emerald-400 hover:bg-emerald-200"
  }
  if (upper.includes("FAIL") || upper.includes("DETECT")) {
    return "bg-red-100 text-red-900 border-red-400 hover:bg-red-200"
  }
  return "bg-amber-100 text-amber-900 border-amber-400 hover:bg-amber-200"
}

type EditingCell =
  | { rowKey: string; field: "totalPalletText" }
  | { rowKey: string; field: "dateVerifiedText" }
  | { rowKey: string; field: "decision" }
  | { rowKey: string; field: "qcCheckText" }
  | { rowKey: string; field: "labStatusText" }
  | { rowKey: string; field: "labResultLabel" }
  | { rowKey: string; field: "remarks" }
  | null

/** Text columns a block copied from Excel can be pasted into, in the order they appear on screen. */
const PASTE_COLUMNS = [
  { field: "totalPalletText", label: "Total Pallet" },
  { field: "dateVerifiedText", label: "Date Verified" },
  { field: "qcCheckText", label: "QC Check" },
  { field: "labResultLabel", label: "Lab Result" },
  { field: "decisionLabel", label: "Decision" },
  { field: "remarks", label: "Remarks" },
  { field: "labStatusText", label: "Lab Test Status" },
] as const

type PasteField = (typeof PASTE_COLUMNS)[number]["field"]

interface PendingPaste {
  updates: Array<{ row: ProductHoldReleaseRow; patch: Partial<Record<PasteField, string>> }>
  cellCount: number
  skippedLabStatus: number
  skippedCoa: number
  skippedOverflow: number
  releaseCount: number
}

/**
 * Parses what Excel puts on the clipboard: rows split by newlines, cells by tabs. A cell that itself
 * holds a line break (or a tab or quote) arrives wrapped in double quotes, with inner quotes doubled.
 */
function parseClipboardGrid(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ""
  let inQuotes = false
  let atCellStart = true
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') {
        inQuotes = false
      } else {
        cell += ch
      }
      continue
    }
    if (ch === '"' && atCellStart) {
      inQuotes = true
      atCellStart = false
    } else if (ch === "\t") {
      row.push(cell)
      cell = ""
      atCellStart = true
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ""
      atCellStart = true
    } else {
      cell += ch
      atCellStart = false
    }
  }
  if (cell !== "" || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => c.replace(/\r\n/g, " ").replace(/\s+/g, " ").trim()))
}

function applyRecordToRow(item: ProductHoldReleaseRow, rec: Record<string, unknown> & { id: string }): ProductHoldReleaseRow {
  return {
    ...item,
    recordId: rec.id,
    totalPalletText: (rec.totalPalletText as string | null) ?? "",
    dateVerifiedText: (rec.dateVerifiedText as string | null) ?? "",
    decisionCategory: rec.decisionCategory as ProductDecisionCategoryValue,
    decisionLabel: rec.decisionLabel as string,
    qcCheckText: (rec.qcCheckText as string | null) ?? "",
    labStatus: rec.labStatus as ProductLabStatusValue,
    labStatusText: (rec.labStatusText as string | null) ?? "",
    labSentDate: rec.labSentDate ? String(rec.labSentDate).slice(0, 10) : null,
    labVendorName: (rec.labVendorName as string | null) ?? "",
    labResultLabel: (rec.labResultLabel as string | null) ?? "",
    qaApproval: rec.qaApproval as ProductQaApprovalValue,
    qaApprovedByName: (rec.qaApprovedByName as string | null) ?? null,
    qaApprovedAt: rec.qaApprovedAt ? String(rec.qaApprovedAt) : null,
    remarks: (rec.remarks as string | null) ?? "",
    auditCount: item.auditCount + 1,
    updatedByName: (rec.updatedByName as string | null) ?? item.updatedByName,
    updatedAt: rec.updatedAt ? String(rec.updatedAt) : new Date().toISOString(),
  }
}

interface PendingReleaseWarning {
  row: ProductHoldReleaseRow
  nextLabel: string
  nextCategory: ProductDecisionCategoryValue
  missingItems: string[]
}

export function ProductHoldReleaseClient({
  initialRows,
  availableWeeks,
  availableMonths,
  canEditLabStatus,
}: ProductHoldReleaseClientProps) {
  const [allRows, setAllRows] = useState<ProductHoldReleaseRow[]>(initialRows)
  const [weeksList, setWeeksList] = useState<number[]>(availableWeeks)
  const [monthsList, setMonthsList] = useState<string[]>(availableMonths)

  // Sheet & Filter State
  const [activeSheet, setActiveSheet] = useState<ProductSheetGroup>("800MLX20")
  const [searchQuery, setSearchQuery] = useState("")
  const [weekFilter, setWeekFilter] = useState<string>("ALL")
  const [monthFilter, setMonthFilter] = useState<string>("ALL")
  const [decisionFilter, setDecisionFilter] = useState<ProductDecisionCategoryValue | "ALL">("ALL")
  const [labStatusFilter, setLabStatusFilter] = useState<ProductLabStatusValue | "ALL">("ALL")
  const [qaFilter, setQaFilter] = useState<ProductQaApprovalValue | "ALL">("ALL")
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc")

  const [refreshing, setRefreshing] = useState(false)
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null)
  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null)

  // Inline Editing State
  const [editingCell, setEditingCell] = useState<EditingCell>(null)
  const [draftText, setDraftText] = useState("")
  const [draftCategory, setDraftCategory] = useState<ProductDecisionCategoryValue>("HOLD")
  const [pendingPaste, setPendingPaste] = useState<PendingPaste | null>(null)
  const [savingPaste, setSavingPaste] = useState(false)

  // Modals
  const [uploadModalOpen, setUploadModalOpen] = useState(false)
  const [excelImportOpen, setExcelImportOpen] = useState(false)
  const [coaDetailRow, setCoaDetailRow] = useState<ProductHoldReleaseRow | null>(null)
  const [shiftPopoverRow, setShiftPopoverRow] = useState<ProductHoldReleaseRow | null>(null)
  const [releaseWarning, setReleaseWarning] = useState<PendingReleaseWarning | null>(null)
  const [auditModal, setAuditModal] = useState<{
    row: ProductHoldReleaseRow
    loading: boolean
    audits: ProductHoldReleaseAuditItem[]
  } | null>(null)

  const showToast = useCallback((type: "success" | "error", text: string) => {
    setToast({ type, text })
    setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr))
    }, 4000)
  }, [])

  const reloadData = useCallback(async () => {
    setRefreshing(true)
    try {
      const res = await fetch("/api/production/product-hold-release?sheet=ALL&sort=asc", {
        cache: "no-store",
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || "Failed to refresh records.")
      setAllRows(json.allRows || [])
      setWeeksList(json.availableWeeks || [])
      setMonthsList(json.availableMonths || [])
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to refresh data.")
    } finally {
      setRefreshing(false)
    }
  }, [showToast])

  // Sheet counts (before sheet filter, respecting search/week/month/decision/labStatus)
  const baseFilteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return allRows.filter((row) => {
      if (weekFilter !== "ALL" && String(row.week) !== weekFilter) return false
      if (monthFilter !== "ALL" && !row.productionDate.startsWith(monthFilter)) return false
      if (decisionFilter !== "ALL" && row.decisionCategory !== decisionFilter) return false
      if (labStatusFilter !== "ALL" && row.labStatus !== labStatusFilter) return false
      if (qaFilter !== "ALL" && row.qaApproval !== qaFilter) return false
      if (q) {
        const hay = [
          row.batchNo,
          row.sku,
          row.allocationType,
          row.totalPalletText,
          row.decisionLabel,
          row.dateVerifiedText,
          row.qcCheckText,
          row.labResultLabel,
          row.labVendorName,
          row.remarks,
          row.dateDisplay,
        ]
          .join(" ")
          .toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [allRows, searchQuery, weekFilter, monthFilter, decisionFilter, labStatusFilter, qaFilter])

  const sheetCounts = useMemo(() => {
    const counts: Record<ProductSheetGroup, number> = {
      "800MLX20": 0,
      "800MLX12": 0,
      "425MLX24": 0,
      "425MLX6": 0,
      ALL: baseFilteredRows.length,
    }
    for (const r of baseFilteredRows) {
      counts[r.sheetGroup] += 1
    }
    return counts
  }, [baseFilteredRows])

  const visibleRows = useMemo(() => {
    const filtered =
      activeSheet === "ALL"
        ? [...baseFilteredRows]
        : baseFilteredRows.filter((r) => r.sheetGroup === activeSheet)

    const dir = sortOrder === "desc" ? -1 : 1
    filtered.sort((a, b) => {
      if (a.productionDate !== b.productionDate) {
        return a.productionDate.localeCompare(b.productionDate) * dir
      }
      if (a.sku !== b.sku) return a.sku.localeCompare(b.sku)
      if (a.batchNo !== b.batchNo) return a.batchNo.localeCompare(b.batchNo)
      return a.allocationType.localeCompare(b.allocationType)
    })
    return filtered
  }, [baseFilteredRows, activeSheet, sortOrder])

  const kpi = useMemo<ProductHoldReleaseKpi>(() => {
    const next: ProductHoldReleaseKpi = {
      totalRows: visibleRows.length,
      holdRows: 0,
      holdBoxes: 0,
      releasedRows: 0,
      releasedBoxes: 0,
      disposedRows: 0,
      disposedBoxes: 0,
      pendingLabRows: 0,
      coaAttachedRows: 0,
    }
    for (const r of visibleRows) {
      if (r.decisionCategory === "HOLD") {
        next.holdRows += 1
        next.holdBoxes += r.quantity
      } else if (r.decisionCategory === "RELEASE") {
        next.releasedRows += 1
        next.releasedBoxes += r.quantity
      } else if (r.decisionCategory === "DISPOSED") {
        next.disposedRows += 1
        next.disposedBoxes += r.quantity
      }
      if (r.labStatus === "SENT_TO_LAB" || r.labStatus === "PENDING_RESULT") {
        next.pendingLabRows += 1
      }
      if (r.coaAttachments.length > 0) {
        next.coaAttachedRows += 1
      }
    }
    return next
  }, [visibleRows])

  // Compute rowSpan for merged WEEK / DAY / DATE cells + blue week separators
  const tableDisplayMeta = useMemo(() => {
    const meta: Array<{
      row: ProductHoldReleaseRow
      showWeekDivider: boolean
      dateRowSpan: number // > 0 means render WEEK/DAY/DATE cell with this rowSpan; 0 means covered by above cell
    }> = []

    let i = 0
    while (i < visibleRows.length) {
      const current = visibleRows[i]
      const prev = i > 0 ? visibleRows[i - 1] : null
      const showWeekDivider = prev !== null && prev.week !== current.week

      // Count consecutive rows with the exact same productionDate
      let span = 1
      while (
        i + span < visibleRows.length &&
        visibleRows[i + span].productionDate === current.productionDate
      ) {
        span += 1
      }

      for (let j = 0; j < span; j++) {
        meta.push({
          row: visibleRows[i + j],
          showWeekDivider: j === 0 ? showWeekDivider : false,
          dateRowSpan: j === 0 ? span : 0,
        })
      }

      i += span
    }

    return meta
  }, [visibleRows])

  const patchRow = async (
    row: ProductHoldReleaseRow,
    patch: Partial<{
      totalPalletText: string
      dateVerifiedText: string
      decisionCategory: ProductDecisionCategoryValue
      decisionLabel: string
      qcCheckText: string
      labStatus: ProductLabStatusValue
      labStatusText: string
      labSentDate: string | null
      labVendorName: string
      labResultLabel: string
      qaApproval: ProductQaApprovalValue
      remarks: string
    }>,
    note?: string,
  ) => {
    setSavingRowKey(row.rowKey)
    try {
      const res = await fetch("/api/production/product-hold-release", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productionDate: row.productionDate,
          sku: row.sku,
          batchNo: row.batchNo,
          allocationType: row.allocationType,
          ...patch,
          note,
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || "Failed to save cell update.")

      const rec = json.record
      setAllRows((prev) => prev.map((item) => (item.rowKey === row.rowKey ? applyRecordToRow(item, rec) : item)))
      setEditingCell(null)
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to save changes.")
    } finally {
      setSavingRowKey(null)
    }
  }

  const attemptSaveDecision = (
    row: ProductHoldReleaseRow,
    nextLabel: string,
    nextCategory: ProductDecisionCategoryValue,
  ) => {
    const cleanLabel = nextLabel.trim() || "HOLD"
    // Soft QC Safety Warning when switching from HOLD to RELEASE without Taste/Smell or COA Passed
    if (row.decisionCategory === "HOLD" && nextCategory === "RELEASE") {
      const missing: string[] = []
      if (!row.qcCheckText.trim()) {
        missing.push("QC Check (Taste & Smell) has not been recorded")
      }
      const labUpper = (row.labResultLabel || "").toUpperCase()
      const hasLabPass = labUpper.includes("PASS") || labUpper === "ND"
      if (!hasLabPass) {
        missing.push("Lab Result is not marked as COA PASSED / ND")
      }
      if (row.qaApproval !== "PASS") {
        missing.push(
          row.qaApproval === "FAIL"
            ? "QA Approval is Not Passed"
            : "QA Approval has not been marked Passed",
        )
      }
      if (missing.length > 0) {
        setReleaseWarning({
          row,
          nextLabel: cleanLabel,
          nextCategory,
          missingItems: missing,
        })
        return
      }
    }

    patchRow(row, { decisionLabel: cleanLabel, decisionCategory: nextCategory })
  }

  const openAuditHistory = async (row: ProductHoldReleaseRow) => {
    setAuditModal({ row, loading: true, audits: [] })
    if (!row.recordId) {
      setAuditModal({ row, loading: false, audits: [] })
      return
    }
    try {
      const res = await fetch(
        `/api/production/product-hold-release/audit?recordId=${encodeURIComponent(row.recordId)}`,
      )
      const json = await res.json()
      setAuditModal({ row, loading: false, audits: json.audits || [] })
    } catch {
      setAuditModal({ row, loading: false, audits: [] })
    }
  }

  const startEditing = (
    row: ProductHoldReleaseRow,
    field: NonNullable<EditingCell>["field"],
  ) => {
    // Dragging over a cell to copy its text should not open the editor.
    if (typeof window !== "undefined" && window.getSelection()?.toString()) return
    setEditingCell({ rowKey: row.rowKey, field })
    if (field === "totalPalletText") {
      setDraftText(row.totalPalletText)
    } else if (field === "dateVerifiedText") {
      setDraftText(row.dateVerifiedText)
    } else if (field === "decision") {
      setDraftText(row.decisionLabel)
      setDraftCategory(row.decisionCategory)
    } else if (field === "qcCheckText") {
      setDraftText(row.qcCheckText)
    } else if (field === "labStatusText") {
      setDraftText(row.labStatusText || (row.labStatus === "NOT_SENT" ? "" : LAB_STATUS_LABELS[row.labStatus]))
    } else if (field === "labResultLabel") {
      setDraftText(row.labResultLabel)
    } else if (field === "remarks") {
      setDraftText(row.remarks)
    }
  }

  /**
   * Ctrl+V of a block copied from Excel into an open cell: fills that cell and the ones below it (more
   * lines) and to its right (more columns, in screen order). A single value pastes as normal text.
   */
  const handleGridPaste = (
    e: ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>,
    startRow: ProductHoldReleaseRow,
    startField: PasteField,
  ) => {
    const text = e.clipboardData.getData("text/plain")
    const grid = parseClipboardGrid(text.replace(/(\r?\n)+$/, ""))
    if (grid.length <= 1 && (grid[0]?.length ?? 0) <= 1) {
      // One value: let the input take it, except an Excel cell with a line break, which arrives quoted.
      if (text.trimStart().startsWith('"') && grid[0]?.[0] !== undefined) {
        e.preventDefault()
        setDraftText(grid[0][0])
      }
      return
    }
    e.preventDefault()

    const startRowIdx = tableDisplayMeta.findIndex((m) => m.row.rowKey === startRow.rowKey)
    const startColIdx = PASTE_COLUMNS.findIndex((c) => c.field === startField)
    if (startRowIdx < 0 || startColIdx < 0) return

    const updates: PendingPaste["updates"] = []
    let cellCount = 0
    let skippedLabStatus = 0
    let skippedCoa = 0
    let skippedOverflow = 0
    let releaseCount = 0

    grid.forEach((cells, r) => {
      const target = tableDisplayMeta[startRowIdx + r]?.row
      if (!target) {
        skippedOverflow += cells.length
        return
      }
      const patch: Partial<Record<PasteField, string>> = {}
      cells.forEach((value, c) => {
        const col = PASTE_COLUMNS[startColIdx + c]
        if (!col) {
          skippedOverflow++
          return
        }
        if (col.field === "labStatusText" && !canEditLabStatus) {
          skippedLabStatus++
          return
        }
        if (col.field === "labResultLabel" && target.coaAttachments.length > 0) {
          skippedCoa++ // a COA-linked result is set from the COA report
          return
        }
        const clean = col.field === "decisionLabel" || col.field === "labResultLabel" ? value.toUpperCase() : value
        if (col.field === "decisionLabel" && !clean) return // a blank decision cell keeps the current one
        patch[col.field] = clean
        cellCount++
        if (col.field === "decisionLabel" && target.decisionCategory !== "RELEASE" && inferDecisionCategory(clean) === "RELEASE") {
          releaseCount++
        }
      })
      if (Object.keys(patch).length > 0) updates.push({ row: target, patch })
    })

    if (updates.length === 0) {
      showToast(
        "error",
        skippedLabStatus > 0
          ? "Nothing pasted: you do not have access to edit Lab Test Status."
          : "Nothing to paste into these cells.",
      )
      return
    }
    setEditingCell(null)
    setPendingPaste({ updates, cellCount, skippedLabStatus, skippedCoa, skippedOverflow, releaseCount })
  }

  const confirmPaste = async () => {
    if (!pendingPaste) return
    setSavingPaste(true)
    try {
      const res = await fetch("/api/production/product-hold-release", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          note: `Pasted from Excel (${pendingPaste.cellCount} cell${pendingPaste.cellCount === 1 ? "" : "s"})`,
          updates: pendingPaste.updates.map(({ row, patch }) => ({
            productionDate: row.productionDate,
            sku: row.sku,
            batchNo: row.batchNo,
            allocationType: row.allocationType,
            ...patch,
          })),
        }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json?.error || "Failed to save pasted values.")
      const recs: Array<Record<string, unknown> & { id: string }> = json.records || []
      const byKey = new Map<string, Record<string, unknown> & { id: string }>()
      pendingPaste.updates.forEach(({ row }, i) => {
        if (recs[i]) byKey.set(row.rowKey, recs[i])
      })
      setAllRows((prev) => prev.map((item) => (byKey.has(item.rowKey) ? applyRecordToRow(item, byKey.get(item.rowKey)!) : item)))
      showToast("success", `Pasted ${pendingPaste.cellCount} cell${pendingPaste.cellCount === 1 ? "" : "s"} into ${pendingPaste.updates.length} row${pendingPaste.updates.length === 1 ? "" : "s"}.`)
      setPendingPaste(null)
    } catch (err) {
      showToast("error", err instanceof Error ? err.message : "Failed to save pasted values.")
    } finally {
      setSavingPaste(false)
    }
  }

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    weekFilter !== "ALL" ||
    monthFilter !== "ALL" ||
    decisionFilter !== "ALL" ||
    labStatusFilter !== "ALL" ||
    qaFilter !== "ALL"

  return (
    <div className="space-y-5">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-xl shadow-xl border text-xs font-black flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 ${
            toast.type === "success"
              ? "bg-emerald-900 text-white border-emerald-700"
              : "bg-red-900 text-white border-red-700"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-300" />
          ) : (
            <AlertTriangle className="w-4 h-4 text-red-300" />
          )}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Compact KPI Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">On Hold</span>
            <span className="w-3 h-3 rounded-xs bg-[#FFFF00] border border-slate-400" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {kpi.holdBoxes.toLocaleString()}{" "}
            <span className="text-xs font-bold text-slate-400">Box</span>
          </div>
          <div className="text-[11px] font-semibold text-slate-500">{kpi.holdRows} batch rows</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Released</span>
            <span className="w-3 h-3 rounded-xs bg-[#92D050] border border-slate-400" />
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">
            {kpi.releasedBoxes.toLocaleString()}{" "}
            <span className="text-xs font-bold text-slate-400">Box</span>
          </div>
          <div className="text-[11px] font-semibold text-slate-500">{kpi.releasedRows} batch rows</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Disposed</span>
            <span className="w-3 h-3 rounded-xs bg-[#FF0000] border border-slate-400" />
          </div>
          <div className="text-2xl font-black text-red-700 mt-1">
            {kpi.disposedBoxes.toLocaleString()}{" "}
            <span className="text-xs font-bold text-slate-400">Box</span>
          </div>
          <div className="text-[11px] font-semibold text-slate-500">{kpi.disposedRows} batch rows</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">Pending Lab</span>
            <Clock className="w-3.5 h-3.5 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1">{kpi.pendingLabRows}</div>
          <div className="text-[11px] font-semibold text-slate-500">Sent / awaiting result</div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">COA Attached</span>
            <FlaskConical className="w-3.5 h-3.5 text-sky-600" />
          </div>
          <div className="text-2xl font-black text-sky-700 mt-1">{kpi.coaAttachedRows}</div>
          <div className="text-[11px] font-semibold text-slate-500">Of {kpi.totalRows} total rows</div>
        </div>
      </div>

      {/* Main Action & Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setUploadModalOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              Upload COA PDF (AI)
            </button>

            <button
              type="button"
              onClick={() => setExcelImportOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 text-white text-xs font-black uppercase tracking-wider shadow-sm transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              Upload Excel (.xlsx)
            </button>

            <a
              href="/api/production/product-hold-release/export"
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider shadow-sm transition-colors"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export Excel (.xlsx)
            </a>

            <button
              type="button"
              onClick={reloadData}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold transition-colors disabled:opacity-50"
              title="Sync latest Daily KAR production batches"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Sync Daily KAR
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSortOrder((s) => (s === "desc" ? "asc" : "desc"))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-bold"
              title="Toggle chronological order"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              {sortOrder === "desc" ? "Newest Week First" : "Excel Order (Oldest First)"}
            </button>

            <span className="text-[11px] font-semibold text-slate-500 hidden xl:inline">
              Click a cell to edit • Copy cells from Excel, click the first cell here, Ctrl+V to fill down
            </span>
          </div>
        </div>

        {/* Filters Row */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5 pt-2 border-t border-slate-100">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search batch number, decision, remarks, taste/smell..."
              className="w-full pl-9 pr-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl focus:outline-none focus:border-sky-500"
            />
          </div>

          <select
            value={weekFilter}
            onChange={(e) => setWeekFilter(e.target.value)}
            className="px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">All Weeks</option>
            {weeksList.map((w) => (
              <option key={w} value={String(w)}>
                Week {w}
              </option>
            ))}
          </select>

          <select
            value={monthFilter}
            onChange={(e) => setMonthFilter(e.target.value)}
            className="px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">All Months</option>
            {monthsList.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            value={decisionFilter}
            onChange={(e) => setDecisionFilter(e.target.value as ProductDecisionCategoryValue | "ALL")}
            className="px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">All Decisions</option>
            {(Object.keys(DECISION_CATEGORY_LABELS) as ProductDecisionCategoryValue[]).map((k) => (
              <option key={k} value={k}>
                {DECISION_CATEGORY_LABELS[k]}
              </option>
            ))}
          </select>

          <select
            value={labStatusFilter}
            onChange={(e) => setLabStatusFilter(e.target.value as ProductLabStatusValue | "ALL")}
            className="px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">All Lab Statuses</option>
            {(Object.keys(LAB_STATUS_LABELS) as ProductLabStatusValue[]).map((k) => (
              <option key={k} value={k}>
                {LAB_STATUS_LABELS[k]}
              </option>
            ))}
          </select>

          <select
            value={qaFilter}
            onChange={(e) => setQaFilter(e.target.value as ProductQaApprovalValue | "ALL")}
            className="px-3 py-2 text-xs font-bold border border-slate-300 rounded-xl bg-white focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">All QA Approvals</option>
            {QA_APPROVAL_SELECTABLE_VALUES.map((k) => (
              <option key={k} value={k}>
                QA {QA_APPROVAL_LABELS[k]}
              </option>
            ))}
          </select>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between text-xs pt-1">
            <span className="text-slate-500 font-semibold">
              Showing {visibleRows.length} matching row{visibleRows.length === 1 ? "" : "s"}
            </span>
            <button
              type="button"
              onClick={() => {
                setSearchQuery("")
                setWeekFilter("ALL")
                setMonthFilter("ALL")
                setDecisionFilter("ALL")
                setLabStatusFilter("ALL")
                setQaFilter("ALL")
              }}
              className="text-sky-700 hover:text-sky-900 font-black uppercase text-[11px]"
            >
              Reset Filters
            </button>
          </div>
        )}
      </div>

      {/* Excel-Style Sheet Tabs + Spreadsheet Container */}
      <div className="bg-white rounded-2xl border border-slate-300 shadow-md overflow-hidden">
        {/* Sheet Tab Strip (Matches Excel Sheet Tabs) */}
        <div className="bg-slate-200/90 border-b border-slate-300 px-3 pt-2 flex items-end gap-1 overflow-x-auto">
          {PRODUCT_SHEET_TABS.map((tab) => {
            const active = activeSheet === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveSheet(tab.id)}
                className={`px-4 py-2 text-xs font-black uppercase tracking-wide rounded-t-lg border-t border-x transition-colors flex items-center gap-2 shrink-0 cursor-pointer ${
                  active
                    ? "bg-white text-slate-900 border-slate-300 -mb-px pb-2.5 shadow-xs"
                    : "bg-slate-100/80 text-slate-600 border-transparent hover:bg-white/70 hover:text-slate-800"
                }`}
              >
                <Layers className="w-3.5 h-3.5 text-sky-600" />
                <span>{tab.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                    active ? "bg-sky-100 text-sky-800" : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {sheetCounts[tab.id]}
                </span>
              </button>
            )
          })}
        </div>

        {/* Excel-Style Grid */}
        <div className="overflow-x-auto max-h-[72vh] overflow-y-auto">
          <table className="w-full border-collapse text-xs">
            <thead className="sticky top-0 z-20">
              <tr className="bg-[#9BC2E6] text-black font-black uppercase text-[11px] tracking-tight">
                <th className="border border-slate-500 px-2 py-2.5 text-center w-14">WEEK</th>
                <th className="border border-slate-500 px-2 py-2.5 text-center w-24">DAY</th>
                <th className="border border-slate-500 px-2 py-2.5 text-center w-24">DATE</th>
                <th className="border border-slate-500 px-2 py-2.5 text-center w-24">SKU</th>
                <th className="border border-slate-500 px-2.5 py-2.5 text-center w-28">BATCH NUMBER</th>
                <th className="border border-slate-500 px-2 py-2.5 text-center w-20">QUANTITY</th>
                <th className="border border-slate-500 px-2 py-2.5 text-center w-20">TOTAL PALLET</th>
                <th className="border border-slate-500 px-2.5 py-2.5 text-center min-w-[140px]">DATE VERIFIED</th>
                <th className="border border-slate-500 px-2.5 py-2.5 text-center min-w-[200px]">
                  QC CHECK (TASTE,SMELL)
                </th>
                <th className="border border-slate-500 px-2.5 py-2.5 text-center min-w-[160px]">LAB RESULT</th>
                <th className="border border-slate-500 px-2.5 py-2.5 text-center min-w-[180px]">DECISION</th>
                <th className="border border-slate-500 px-2.5 py-2.5 text-center min-w-[150px]">REMARKS</th>
                {/* Columns below are kept by the system only; they are not in the QC Excel workbook. */}
                <th
                  className="border border-slate-500 bg-[#C9DCF0] px-2.5 py-2.5 text-center min-w-[160px]"
                  title="System column (not in the QC Excel). Free text."
                >
                  LAB TEST STATUS
                </th>
                <th
                  className="border border-slate-500 bg-[#C9DCF0] px-2.5 py-2.5 text-center min-w-[125px]"
                  title="System column (not in the QC Excel)."
                >
                  QA APPROVAL
                </th>
                <th className="border border-slate-500 px-1.5 py-2.5 text-center w-10" title="Audit History">
                  LOG
                </th>
              </tr>
            </thead>

            <tbody>
              {tableDisplayMeta.length === 0 ? (
                <tr>
                  <td colSpan={15} className="py-16 px-6 text-center text-slate-500">
                    <FlaskConical className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                    <div className="text-sm font-black text-slate-700 uppercase">
                      No Finished Goods Production Batches Found
                    </div>
                    <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
                      Batches automatically appear here from Daily KAR production reports dated{" "}
                      <strong>01/10/2026</strong> onwards, or upload your QC Excel workbook via{" "}
                      <strong>Upload Excel (.xlsx)</strong>.
                    </p>
                  </td>
                </tr>
              ) : (
                tableDisplayMeta.map(({ row, showWeekDivider, dateRowSpan }) => {
                  const isSaving = savingRowKey === row.rowKey
                  const latestCoa = row.coaAttachments[0]

                  const isEditingTotalPallet =
                    editingCell?.rowKey === row.rowKey && editingCell.field === "totalPalletText"
                  const isEditingDateVerified =
                    editingCell?.rowKey === row.rowKey && editingCell.field === "dateVerifiedText"
                  const isEditingDecision =
                    editingCell?.rowKey === row.rowKey && editingCell.field === "decision"
                  const isEditingQc =
                    editingCell?.rowKey === row.rowKey && editingCell.field === "qcCheckText"
                  const isEditingLabStatus =
                    editingCell?.rowKey === row.rowKey && editingCell.field === "labStatusText"
                  const isEditingLabResult =
                    editingCell?.rowKey === row.rowKey && editingCell.field === "labResultLabel"
                  const isEditingRemarks =
                    editingCell?.rowKey === row.rowKey && editingCell.field === "remarks"

                  return (
                    <Fragment key={row.rowKey}>
                      {/* Blue Horizontal Week Divider (matches Excel #00B0F0 bar) */}
                      {showWeekDivider && (
                        <tr>
                          <td
                            colSpan={15}
                            className="h-3.5 bg-[#00B0F0] border border-slate-500 p-0"
                            title={`Week ${row.week}`}
                          />
                        </tr>
                      )}

                      <tr className={`bg-white hover:bg-sky-50/40 transition-colors ${isSaving ? "opacity-60" : ""}`}>
                        {/* Merged WEEK / DAY / DATE cells */}
                        {dateRowSpan > 0 && (
                          <>
                            <td
                              rowSpan={dateRowSpan}
                              className="border border-slate-400 px-2 py-1.5 text-center font-bold text-slate-900 bg-white align-middle"
                            >
                              {row.week}
                            </td>
                            <td
                              rowSpan={dateRowSpan}
                              className="border border-slate-400 px-2 py-1.5 text-center font-bold text-slate-900 bg-white align-middle"
                            >
                              {row.dayName}
                            </td>
                            <td
                              rowSpan={dateRowSpan}
                              className="border border-slate-400 px-2 py-1.5 text-center font-semibold text-slate-900 bg-white align-middle whitespace-nowrap"
                            >
                              {row.dateDisplay}
                            </td>
                          </>
                        )}

                        {/* SKU */}
                        <td className="border border-slate-400 px-2 py-1.5 text-center font-bold text-slate-900 whitespace-nowrap">
                          {row.sku}
                        </td>

                        {/* BATCH NUMBER */}
                        <td className="border border-slate-400 px-2 py-1.5 text-center font-mono font-bold text-slate-900 whitespace-nowrap">
                          <div>{row.batchNo}</div>
                          {row.allocationType !== "STANDARD" && (
                            <div className="text-[10px] font-sans font-bold text-slate-500">
                              {row.allocationType}
                            </div>
                          )}
                        </td>

                        {/* QUANTITY (Live Daily KAR sum or Excel Imported) */}
                        <td className="border border-slate-400 px-2 py-1.5 text-right font-bold text-slate-900 whitespace-nowrap">
                          {row.rowSource === "DAILY_KAR" ? (
                            <button
                              type="button"
                              onClick={() => setShiftPopoverRow(row)}
                              className="w-full text-right hover:text-sky-700 cursor-pointer"
                              title="Click to view contributing Daily KAR shift report(s)"
                            >
                              <span>{row.quantity.toLocaleString()}</span>
                              {row.hasPendingKar && (
                                <span
                                  className="block text-[9px] font-black uppercase text-amber-600"
                                  title="Includes a Pending Daily KAR report"
                                >
                                  Pending KAR
                                </span>
                              )}
                            </button>
                          ) : (
                            <div className="text-right" title="Standalone record imported from Excel">
                              <span>{row.quantity.toLocaleString()}</span>
                              <span className="block text-[9px] font-black uppercase text-sky-700">
                                Excel
                              </span>
                            </div>
                          )}
                        </td>

                        {/* TOTAL PALLET (Inline editable) */}
                        <td
                          className="border border-slate-400 px-2 py-1.5 text-center align-middle cursor-pointer hover:bg-sky-50 whitespace-nowrap"
                          onClick={() => !isEditingTotalPallet && startEditing(row, "totalPalletText")}
                        >
                          {isEditingTotalPallet ? (
                            <div className="space-y-1 text-left min-w-[85px]" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                autoFocus
                                value={draftText}
                                onChange={(e) => setDraftText(e.target.value)}
                                onPaste={(e) => handleGridPaste(e, row, "totalPalletText")}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") patchRow(row, { totalPalletText: draftText })
                                  if (e.key === "Escape") setEditingCell(null)
                                }}
                                placeholder="e.g. 22 or 6*"
                                className="w-full px-1.5 py-1 text-xs text-center font-bold border border-sky-500 rounded bg-white focus:outline-none"
                              />
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingCell(null)}
                                  className="px-1.5 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 rounded"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => patchRow(row, { totalPalletText: draftText })}
                                  className="px-1.5 py-0.5 text-[10px] font-black bg-sky-600 text-white rounded hover:bg-sky-700"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="min-h-[20px] font-bold text-slate-800">
                              {row.totalPalletText || (
                                <span className="text-slate-300 text-[10px] italic">—</span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* DATE VERIFIED / REMARKS (Inline editable) */}
                        <td
                          className="border border-slate-400 px-2 py-1.5 align-middle cursor-pointer hover:bg-sky-50"
                          onClick={() => !isEditingDateVerified && startEditing(row, "dateVerifiedText")}
                        >
                          {isEditingDateVerified ? (
                            <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                autoFocus
                                value={draftText}
                                onChange={(e) => setDraftText(e.target.value)}
                                onPaste={(e) => handleGridPaste(e, row, "dateVerifiedText")}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") patchRow(row, { dateVerifiedText: draftText })
                                  if (e.key === "Escape") setEditingCell(null)
                                }}
                                placeholder="Date or location note..."
                                className="w-full px-2 py-1 text-xs border border-sky-500 rounded bg-white focus:outline-none"
                              />
                              <div className="flex flex-wrap gap-1">
                                {[formatTodayDmy(), "STOCK WH", "CHECK HUB", "REPLACE OMEGA"].map((chip) => (
                                  <button
                                    key={chip}
                                    type="button"
                                    onClick={() => setDraftText(chip)}
                                    className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 hover:bg-sky-100 rounded border border-slate-300"
                                  >
                                    {chip}
                                  </button>
                                ))}
                              </div>
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingCell(null)}
                                  className="px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 rounded"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => patchRow(row, { dateVerifiedText: draftText })}
                                  className="px-2 py-0.5 text-[10px] font-black bg-sky-600 text-white rounded hover:bg-sky-700"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="min-h-[20px] text-slate-800 font-medium">
                              {row.dateVerifiedText || (
                                <span className="text-slate-300 text-[10px] italic">Click to edit</span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* QC CHECK (TASTE, SMELL) */}
                        <td
                          className="border border-slate-400 px-2 py-1.5 align-middle cursor-pointer hover:bg-sky-50"
                          onClick={() => !isEditingQc && startEditing(row, "qcCheckText")}
                        >
                          {isEditingQc ? (
                            <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                              <textarea
                                autoFocus
                                rows={2}
                                value={draftText}
                                onChange={(e) => setDraftText(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Escape") setEditingCell(null)
                                }}
                                onPaste={(e) => handleGridPaste(e, row, "qcCheckText")}
                                placeholder="Taste & smell verification log..."
                                className="w-full px-2 py-1 text-xs border border-sky-500 rounded bg-white focus:outline-none"
                              />
                              <div className="flex flex-wrap gap-1">
                                {[
                                  `${formatTodayDmy()} TASTE & SMELL OK`,
                                  `${formatTodayDmy()} RANDOM ODOR DETECTED`,
                                  "MONITOR FIRST",
                                ].map((stamp) => (
                                  <button
                                    key={stamp}
                                    type="button"
                                    onClick={() =>
                                      setDraftText((prev) => (prev.trim() ? `${prev.trim()}, ${stamp}` : stamp))
                                    }
                                    className="px-1.5 py-0.5 text-[10px] font-bold bg-emerald-50 text-emerald-800 hover:bg-emerald-100 rounded border border-emerald-300"
                                  >
                                    + {stamp}
                                  </button>
                                ))}
                              </div>
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingCell(null)}
                                  className="px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 rounded"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => patchRow(row, { qcCheckText: draftText })}
                                  className="px-2 py-0.5 text-[10px] font-black bg-sky-600 text-white rounded hover:bg-sky-700"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="min-h-[20px] text-slate-800 font-medium leading-snug">
                              {row.qcCheckText || (
                                <span className="text-slate-300 text-[10px] italic">Click to log check</span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* LAB RESULT (Clickable COA Badge -> Full Detail Modal) */}
                        <td className="border border-slate-400 px-2 py-1.5 text-center align-middle">
                          {row.coaAttachments.length > 0 ? (
                            <div className="flex flex-col items-center gap-1">
                              <button
                                type="button"
                                onClick={() => setCoaDetailRow(row)}
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-black uppercase tracking-tight transition-colors cursor-pointer shadow-2xs ${labResultPillClasses(
                                  row.labResultLabel || latestCoa.verdictLabel,
                                )}`}
                                title="Click to view full lab test details & original PDF"
                              >
                                <FileText className="w-3.5 h-3.5 shrink-0" />
                                <span>{row.labResultLabel || latestCoa.verdictLabel}</span>
                              </button>
                              <div className="flex items-center gap-1 text-[9px] font-bold text-slate-500">
                                {latestCoa.reportStage === "PRELIMINARY" ? (
                                  <span className="px-1.5 py-0.2 rounded bg-amber-100 text-amber-800 border border-amber-300">
                                    PRELIM
                                  </span>
                                ) : latestCoa.reportStage === "FINAL" ? (
                                  <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 border border-emerald-300">
                                    FINAL
                                  </span>
                                ) : null}
                                {latestCoa.labVendorName && (
                                  <span className="truncate max-w-[100px]" title={latestCoa.labVendorName}>
                                    {latestCoa.labVendorName.split(" ")[0]}
                                  </span>
                                )}
                                {row.coaAttachments.length > 1 && (
                                  <span>+{row.coaAttachments.length - 1}</span>
                                )}
                              </div>
                            </div>
                          ) : isEditingLabResult ? (
                            <div className="space-y-1.5 text-left" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                autoFocus
                                value={draftText}
                                onChange={(e) => setDraftText(e.target.value.toUpperCase())}
                                onPaste={(e) => handleGridPaste(e, row, "labResultLabel")}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") patchRow(row, { labResultLabel: draftText })
                                  if (e.key === "Escape") setEditingCell(null)
                                }}
                                placeholder="ND / DETECTED / PENDING..."
                                className="w-full px-2 py-1 text-xs font-bold uppercase border border-sky-500 rounded bg-white"
                              />
                              <div className="flex flex-wrap gap-1">
                                {["PENDING RESULT", "ND", "DETECTED"].map((opt) => (
                                  <button
                                    key={opt}
                                    type="button"
                                    onClick={() => setDraftText(opt)}
                                    className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 hover:bg-sky-100 rounded border border-slate-300"
                                  >
                                    {opt}
                                  </button>
                                ))}
                              </div>
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingCell(null)}
                                  className="px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 rounded"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => patchRow(row, { labResultLabel: draftText })}
                                  className="px-2 py-0.5 text-[10px] font-black bg-sky-600 text-white rounded hover:bg-sky-700"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div
                              onClick={() => startEditing(row, "labResultLabel")}
                              className="min-h-[20px] cursor-pointer hover:bg-sky-50 rounded px-1 py-0.5"
                            >
                              {row.labResultLabel ? (
                                <span className="font-bold text-slate-800">{row.labResultLabel}</span>
                              ) : (
                                <span className="text-slate-300 text-[10px] italic">No COA yet</span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* DECISION (Excel Color-Coded + Inline Popover) */}
                        <td
                          className={`border border-slate-400 px-2 py-1.5 text-center align-middle cursor-pointer transition-all ${
                            isEditingDecision ? "bg-white" : decisionCellClasses(row.decisionCategory)
                          }`}
                          onClick={() => !isEditingDecision && startEditing(row, "decision")}
                        >
                          {isEditingDecision ? (
                            <div className="space-y-1.5 text-left" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                autoFocus
                                value={draftText}
                                onChange={(e) => {
                                  const v = e.target.value.toUpperCase()
                                  setDraftText(v)
                                  setDraftCategory(inferDecisionCategory(v))
                                }}
                                onPaste={(e) => handleGridPaste(e, row, "decisionLabel")}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") attemptSaveDecision(row, draftText, draftCategory)
                                  if (e.key === "Escape") setEditingCell(null)
                                }}
                                className="w-full px-2 py-1 text-xs font-bold uppercase border border-sky-500 rounded bg-white text-slate-900 focus:outline-none"
                              />

                              {/* Category Color Selector */}
                              <div className="grid grid-cols-2 gap-1">
                                {(
                                  [
                                    { cat: "HOLD", label: "HOLD", cls: "bg-[#FFFF00] text-black" },
                                    {
                                      cat: "RELEASE",
                                      label: `RELEASE ${formatTodayDmy()}`,
                                      cls: "bg-[#92D050] text-black",
                                    },
                                    {
                                      cat: "DISPOSED",
                                      label: `DISPOSED ${formatTodayDmy()}`,
                                      cls: "bg-[#FF0000] text-white",
                                    },
                                    {
                                      cat: "INTERNAL",
                                      label: "STAFF PURCHASE / SPONSOR / VISITOR",
                                      cls: "bg-slate-100 text-slate-800",
                                    },
                                  ] as const
                                ).map((preset) => (
                                  <button
                                    key={preset.cat}
                                    type="button"
                                    onClick={() => {
                                      const customLabel =
                                        preset.cat === "HOLD" && row.allocationType !== "STANDARD"
                                          ? `HOLD (${row.allocationType})`
                                          : preset.cat === "RELEASE" && row.allocationType !== "STANDARD"
                                          ? `RELEASE ${row.allocationType} ${formatTodayDmy()}`
                                          : preset.label
                                      setDraftText(customLabel)
                                      setDraftCategory(preset.cat)
                                    }}
                                    className={`px-1.5 py-1 rounded text-[10px] font-black border border-slate-400 truncate ${preset.cls}`}
                                  >
                                    {preset.cat}
                                  </button>
                                ))}
                              </div>

                              <div className="flex justify-end gap-1 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingCell(null)}
                                  className="px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 rounded"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => attemptSaveDecision(row, draftText, draftCategory)}
                                  className="px-2 py-0.5 text-[10px] font-black bg-slate-900 text-white rounded hover:bg-slate-800"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="uppercase tracking-tight text-[11px] leading-snug">
                              {row.decisionLabel}
                            </div>
                          )}
                        </td>

                        {/* REMARKS (Inline editable) */}
                        <td
                          className="border border-slate-400 px-2 py-1.5 align-middle cursor-pointer hover:bg-sky-50"
                          onClick={() => !isEditingRemarks && startEditing(row, "remarks")}
                        >
                          {isEditingRemarks ? (
                            <div className="space-y-1.5" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                autoFocus
                                value={draftText}
                                onChange={(e) => setDraftText(e.target.value)}
                                onPaste={(e) => handleGridPaste(e, row, "remarks")}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") patchRow(row, { remarks: draftText })
                                  if (e.key === "Escape") setEditingCell(null)
                                }}
                                placeholder="CIP, RETEST, COMPLAINT, REPACK..."
                                className="w-full px-2 py-1 text-xs border border-sky-500 rounded bg-white focus:outline-none"
                              />
                              <div className="flex flex-wrap gap-1">
                                {["CIP", "RETEST", "COMPLAINT", "REPACK 800MLX12"].map((chip) => (
                                  <button
                                    key={chip}
                                    type="button"
                                    onClick={() =>
                                      setDraftText((prev) => (prev.trim() ? `${prev.trim()} • ${chip}` : chip))
                                    }
                                    className="px-1.5 py-0.5 text-[10px] font-bold bg-slate-100 hover:bg-sky-100 rounded border border-slate-300"
                                  >
                                    + {chip}
                                  </button>
                                ))}
                              </div>
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingCell(null)}
                                  className="px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 rounded"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => patchRow(row, { remarks: draftText })}
                                  className="px-2 py-0.5 text-[10px] font-black bg-sky-600 text-white rounded hover:bg-sky-700"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="min-h-[20px] text-slate-700 font-medium leading-snug">
                              {row.remarks || (
                                <span className="text-slate-300 text-[10px] italic">Click to add</span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* LAB TEST STATUS (free text; needs the Edit Lab Test Status module) */}
                        <td
                          className={`border border-slate-400 px-2 py-1.5 text-center align-middle ${
                            canEditLabStatus ? "cursor-pointer hover:bg-sky-50" : ""
                          }`}
                          title={canEditLabStatus ? undefined : "View only. Ask an admin for the Edit Lab Test Status module."}
                          onClick={() => canEditLabStatus && !isEditingLabStatus && startEditing(row, "labStatusText")}
                        >
                          {isEditingLabStatus ? (
                            <div className="space-y-1.5 text-left" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="text"
                                autoFocus
                                value={draftText}
                                onChange={(e) => setDraftText(e.target.value)}
                                onPaste={(e) => handleGridPaste(e, row, "labStatusText")}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") patchRow(row, { labStatusText: draftText })
                                  if (e.key === "Escape") setEditingCell(null)
                                }}
                                placeholder="Type status, e.g. HANTAR SGS 12/11"
                                className="w-full px-2 py-1 text-xs font-bold border border-sky-500 rounded bg-white focus:outline-none"
                              />
                              <div className="flex justify-end gap-1">
                                <button
                                  type="button"
                                  onClick={() => setEditingCell(null)}
                                  className="px-2 py-0.5 text-[10px] font-bold text-slate-600 hover:bg-slate-100 rounded"
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => patchRow(row, { labStatusText: draftText })}
                                  className="px-2 py-0.5 text-[10px] font-black bg-sky-600 text-white rounded hover:bg-sky-700"
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col items-center gap-0.5">
                              <span
                                className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-black uppercase border whitespace-normal leading-snug ${labStatusBadgeClasses(
                                  row.labStatus,
                                )}`}
                              >
                                {displayLabStatus(row)}
                              </span>
                              {row.labSentDate && row.labStatus !== "NOT_SENT" && !row.labStatusText && (
                                <span className="text-[10px] text-slate-500 font-medium">
                                  Sent {row.labSentDate}
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        {/* QA APPROVAL (saves as soon as it is picked) */}
                        <td className="border border-slate-400 px-2 py-1.5 text-center align-middle">
                          <select
                            aria-label={`QA approval for batch ${row.batchNo}`}
                            value={row.qaApproval}
                            disabled={isSaving}
                            onChange={(e) => patchRow(row, { qaApproval: e.target.value as ProductQaApprovalValue })}
                            className={`w-full cursor-pointer rounded-lg border px-2 py-1 text-[11px] font-black uppercase focus:outline-none focus:ring-2 focus:ring-sky-400 disabled:cursor-wait disabled:opacity-60 ${
                              QA_APPROVAL_CLASSES[row.qaApproval]
                            }`}
                          >
                            {row.qaApproval === "PENDING" && (
                              <option value="PENDING" disabled hidden>
                                —
                              </option>
                            )}
                            {QA_APPROVAL_SELECTABLE_VALUES.map((k) => (
                              <option key={k} value={k} className="bg-white text-slate-900">
                                {QA_APPROVAL_LABELS[k]}
                              </option>
                            ))}
                          </select>
                          {row.qaApprovedByName && (
                            <div className="mt-0.5 text-[10px] font-medium leading-tight text-slate-500">
                              {row.qaApprovedByName}
                            </div>
                          )}
                        </td>

                        {/* AUDIT HISTORY BUTTON */}
                        <td className="border border-slate-400 px-1 py-1.5 text-center align-middle">
                          <button
                            type="button"
                            onClick={() => openAuditHistory(row)}
                            className={`p-1 rounded hover:bg-slate-100 transition-colors cursor-pointer ${
                              row.auditCount > 0 ? "text-slate-700" : "text-slate-300"
                            }`}
                            title={
                              row.auditCount > 0
                                ? `View audit history (${row.auditCount} change${row.auditCount === 1 ? "" : "s"})`
                                : "No changes logged yet"
                            }
                          >
                            <History className="w-3.5 h-3.5 mx-auto" />
                          </button>
                        </td>
                      </tr>
                    </Fragment>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Paste-from-Excel confirmation */}
      {pendingPaste && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="bg-white w-full max-w-2xl max-h-[85vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3">
              <ClipboardPaste className="w-5 h-5 text-sky-600 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">Paste from Excel</h3>
                <p className="text-xs text-slate-500">
                  {pendingPaste.cellCount} cell{pendingPaste.cellCount === 1 ? "" : "s"} into{" "}
                  {pendingPaste.updates.length} row{pendingPaste.updates.length === 1 ? "" : "s"}, starting at batch{" "}
                  {pendingPaste.updates[0].row.batchNo}. Check before saving.
                </p>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 space-y-3">
              {(pendingPaste.releaseCount > 0 ||
                pendingPaste.skippedLabStatus > 0 ||
                pendingPaste.skippedCoa > 0 ||
                pendingPaste.skippedOverflow > 0) && (
                <ul className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 space-y-1 list-disc pl-8">
                  {pendingPaste.releaseCount > 0 && (
                    <li>
                      {pendingPaste.releaseCount} row{pendingPaste.releaseCount === 1 ? "" : "s"} will change to RELEASE
                      without the QC release check.
                    </li>
                  )}
                  {pendingPaste.skippedLabStatus > 0 && (
                    <li>
                      {pendingPaste.skippedLabStatus} Lab Test Status cell{pendingPaste.skippedLabStatus === 1 ? "" : "s"}{" "}
                      skipped: you do not have the Edit Lab Test Status module.
                    </li>
                  )}
                  {pendingPaste.skippedCoa > 0 && (
                    <li>
                      {pendingPaste.skippedCoa} Lab Result cell{pendingPaste.skippedCoa === 1 ? "" : "s"} skipped: the
                      result comes from an attached COA.
                    </li>
                  )}
                  {pendingPaste.skippedOverflow > 0 && (
                    <li>
                      {pendingPaste.skippedOverflow} cell{pendingPaste.skippedOverflow === 1 ? "" : "s"} skipped: past the
                      last row or last column.
                    </li>
                  )}
                </ul>
              )}
              <table className="w-full text-xs border-collapse">
                <thead>
                  <tr className="text-left text-slate-500">
                    <th className="py-1.5 pr-3 font-semibold">Date</th>
                    <th className="py-1.5 pr-3 font-semibold">Batch</th>
                    <th className="py-1.5 pr-3 font-semibold">Column</th>
                    <th className="py-1.5 pr-3 font-semibold">Now</th>
                    <th className="py-1.5 font-semibold">New</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingPaste.updates.flatMap(({ row, patch }) =>
                    PASTE_COLUMNS.filter((c) => patch[c.field] !== undefined).map((c) => {
                      const current =
                        c.field === "labStatusText" ? displayLabStatus(row) : (row[c.field] as string)
                      return (
                        <tr key={`${row.rowKey}-${c.field}`} className="border-t border-slate-100 align-top">
                          <td className="py-1.5 pr-3 whitespace-nowrap text-slate-600">{row.dateDisplay}</td>
                          <td className="py-1.5 pr-3 whitespace-nowrap font-mono font-semibold text-slate-800">
                            {row.sku} {row.batchNo}
                          </td>
                          <td className="py-1.5 pr-3 whitespace-nowrap text-slate-600">{c.label}</td>
                          <td className="py-1.5 pr-3 text-slate-400">{current || "(empty)"}</td>
                          <td className="py-1.5 font-semibold text-slate-900">{patch[c.field] || "(empty)"}</td>
                        </tr>
                      )
                    }),
                  )}
                </tbody>
              </table>
            </div>
            <div className="px-5 py-3.5 border-t border-slate-100 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingPaste(null)}
                disabled={savingPaste}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-semibold disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={confirmPaste}
                disabled={savingPaste}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold disabled:opacity-60"
              >
                {savingPaste ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                Save {pendingPaste.cellCount} cell{pendingPaste.cellCount === 1 ? "" : "s"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Soft QC Safety Warning Modal (Releasing without Taste/Smell or COA Passed) */}
      {releaseWarning && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border-2 border-amber-400 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 bg-amber-50 border-b border-amber-200 flex items-center gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0" />
              <div>
                <h3 className="text-sm font-black uppercase text-amber-950">QC Release Safety Warning</h3>
                <p className="text-xs font-semibold text-amber-800">
                  Batch {releaseWarning.row.batchNo} ({releaseWarning.row.sku})
                </p>
              </div>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-700">
              <p className="font-semibold">
                You are about to change this batch to{" "}
                <span className="px-1.5 py-0.5 rounded bg-[#92D050] text-black font-black">
                  {releaseWarning.nextLabel}
                </span>
                , however the following QC verification items are still incomplete:
              </p>
              <ul className="list-disc pl-5 space-y-1 font-bold text-amber-900">
                {releaseWarning.missingItems.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
              <p className="text-slate-500">
                Do you still want to proceed with releasing this batch? This override will be recorded in the audit log.
              </p>
            </div>
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReleaseWarning(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white text-slate-700 text-xs font-black uppercase"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = releaseWarning
                  setReleaseWarning(null)
                  patchRow(
                    target.row,
                    {
                      decisionLabel: target.nextLabel,
                      decisionCategory: target.nextCategory,
                    },
                    `Released with QC warning acknowledged: ${target.missingItems.join("; ")}`,
                  )
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase"
              >
                <Check className="w-3.5 h-3.5" />
                Confirm Release Anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Daily KAR Shift Breakdown Popover Modal */}
      {shiftPopoverRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-900 text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-black uppercase">Daily KAR Production Source</h3>
                <p className="text-xs text-slate-300 font-semibold">
                  {shiftPopoverRow.sku} • {shiftPopoverRow.batchNo} ({shiftPopoverRow.dateDisplay})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShiftPopoverRow(null)}
                className="p-1 text-slate-300 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-2.5">
              {shiftPopoverRow.shiftSources.map((src, idx) => (
                <div
                  key={`${src.reportId}-${idx}`}
                  className="p-3 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-black text-slate-900">
                      Shift {src.shift} • {src.line}
                    </div>
                    <div className="text-[11px] font-semibold text-slate-500 mt-0.5">
                      Report Status:{" "}
                      <span
                        className={
                          src.status === "APPROVED" ? "text-emerald-700 font-bold" : "text-amber-700 font-bold"
                        }
                      >
                        {src.status}
                      </span>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-black text-slate-900">{src.qty.toLocaleString()} Box</div>
                    <Link
                      href={`/forms/production/daily-report/${src.reportId}`}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 hover:underline mt-0.5"
                    >
                      Open KAR <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>
              ))}
              <div className="pt-2 border-t border-slate-200 flex justify-between text-xs font-black text-slate-900">
                <span>Total Combined Quantity</span>
                <span>{shiftPopoverRow.quantity.toLocaleString()} Box</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Audit History Modal */}
      {auditModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="bg-white w-full max-w-xl max-h-[82vh] rounded-2xl shadow-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <History className="w-5 h-5 text-sky-300" />
                <div>
                  <h3 className="text-sm font-black uppercase">QC Audit History</h3>
                  <p className="text-xs text-slate-300 font-semibold">
                    {auditModal.row.sku} • {auditModal.row.batchNo} ({auditModal.row.dateDisplay})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAuditModal(null)}
                className="p-1 text-slate-300 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5">
              {auditModal.loading ? (
                <div className="py-10 flex items-center justify-center text-slate-500 text-xs font-bold gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading audit trail...
                </div>
              ) : auditModal.audits.length === 0 ? (
                <div className="py-10 text-center text-xs font-semibold text-slate-400">
                  No QC modifications recorded for this batch yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {auditModal.audits.map((entry) => (
                    <div key={entry.id} className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-800 text-[10px] font-black uppercase">
                          {entry.field.replace(/_/g, " ")}
                        </span>
                        <span className="text-[11px] font-semibold text-slate-500">
                          {new Date(entry.createdAt).toLocaleString("en-GB")}
                        </span>
                      </div>
                      <div className="font-semibold text-slate-800">
                        <span className="text-slate-400 line-through mr-1.5">
                          {formatAuditValue(entry.field, entry.oldValue)}
                        </span>
                        <span className="text-slate-900 font-bold">
                          → {formatAuditValue(entry.field, entry.newValue)}
                        </span>
                      </div>
                      {entry.note && <div className="text-[11px] text-amber-800 font-semibold">Note: {entry.note}</div>}
                      <div className="text-[11px] text-slate-500">Updated by {entry.actorName}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Excel Import Modal (Multi-Sheet & Smart Merge) */}
      <ExcelImportModal
        open={excelImportOpen}
        onClose={() => setExcelImportOpen(false)}
        onImported={(res) => {
          showToast(
            "success",
            `Excel import complete: ${res.updatedCount} updated, ${res.createdCount} new row${
              res.createdCount === 1 ? "" : "s"
            } added.`,
          )
          reloadData()
        }}
      />

      {/* AI Multi-Sample COA PDF Upload Modal */}
      <CoaUploadModal
        open={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
        onConfirmed={() => {
          showToast("success", "Lab COA report saved and linked to matching batches.")
          reloadData()
        }}
      />

      {/* COA Lab Report Detail Viewer Modal */}
      <CoaDetailModal
        open={!!coaDetailRow}
        onClose={() => setCoaDetailRow(null)}
        batchNo={coaDetailRow?.batchNo || ""}
        sku={coaDetailRow?.sku || ""}
        attachments={coaDetailRow?.coaAttachments || []}
        onUploadNew={() => setUploadModalOpen(true)}
        onVerdictUpdated={(newVerdict) => {
          showToast("success", `QC verdict updated to ${newVerdict}.`)
          reloadData()
        }}
      />
    </div>
  )
}
