"use client"

import { useState, useEffect, useCallback, useRef } from "react"
import {
  Building2,
  RefreshCw,
  Download,
  Plus,
  Search,
  Upload,
  Mail,
  Phone,
  ExternalLink,
  Edit2,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Lock,
  History,
  Sparkles,
  Users,
  ShieldAlert,
  Square,
} from "lucide-react"
import { CorporateNavTabs } from "./CorporateNavTabs"
import {
  ExecutiveModal,
  type EditableExecutive,
} from "./ExecutiveModal"
import { ManualImportModal } from "./ManualImportModal"
import {
  SENIORITY_LABELS,
  type ExecutiveSeniorityValue,
  type CorporateSyncStatusValue,
} from "@/lib/corporate/types"

interface OrganizationSummary {
  id: string
  code: string
  name: string
  shortName: string
  category: string
  officialDomain: string | null
  extractionMode: string
  isActive: boolean
  lastSyncedAt: string | null
  lastSyncStatus: CorporateSyncStatusValue | null
  lastSyncMessage: string | null
  activeExecutiveCount: number
  needsVerificationCount: number
  sourceUrls: Array<{ id: string; url: string; role: string }>
}

interface ExecutiveRow {
  id: string
  organizationId: string
  salutation: string | null
  fullName: string
  designation: string
  division: string | null
  seniority: ExecutiveSeniorityValue
  email: string | null
  phone: string | null
  officeLocation: string | null
  sourceUrl: string | null
  confidence: string
  status: "ACTIVE" | "NEEDS_VERIFICATION" | "INACTIVE"
  manuallyEdited: boolean
  notes: string | null
  firstSeenAt: string
  lastSeenAt: string
  organization: {
    id: string
    code: string
    name: string
    shortName: string
    category: string
  }
}

interface ChangeEvent {
  id: string
  executiveName: string
  changeType: string
  fieldName: string | null
  oldValue: string | null
  newValue: string | null
  createdAt: string
  organization: { shortName: string }
}

interface BatchProgressItem {
  orgId: string
  shortName: string
  state: "QUEUED" | "SYNCING" | "SUCCESS" | "PARTIAL" | "BLOCKED" | "FAILED"
  message: string
}

const SENIORITY_BADGE_STYLES: Record<ExecutiveSeniorityValue, string> = {
  BOARD: "bg-purple-50 text-purple-700 border-purple-200",
  C_SUITE: "bg-indigo-50 text-indigo-700 border-indigo-200",
  SENIOR_MANAGEMENT: "bg-blue-50 text-blue-700 border-blue-200",
  DIRECTOR_HEAD: "bg-teal-50 text-teal-700 border-teal-200",
  OFFICER: "bg-slate-100 text-slate-600 border-slate-200",
}

function isRecentlyAdded(iso: string): boolean {
  const diffDays = (Date.now() - new Date(iso).getTime()) / (1000 * 60 * 60 * 24)
  return diffDays <= 14
}

export function CorporateExecutivesClient({ canManage }: { canManage: boolean }) {
  const [organizations, setOrganizations] = useState<OrganizationSummary[]>([])
  const [executives, setExecutives] = useState<ExecutiveRow[]>([])
  const [recentChanges, setRecentChanges] = useState<ChangeEvent[]>([])
  const [loading, setLoading] = useState(true)

  // Filters
  const [selectedOrgId, setSelectedOrgId] = useState("ALL")
  const [selectedSeniority, setSelectedSeniority] = useState("ALL")
  const [selectedStatus, setSelectedStatus] = useState("ALL")
  const [search, setSearch] = useState("")
  const [showChangesPanel, setShowChangesPanel] = useState(false)

  // Modals
  const [execModalOpen, setExecModalOpen] = useState(false)
  const [editingExec, setEditingExec] = useState<EditableExecutive | null>(null)
  const [manualModalOpen, setManualModalOpen] = useState(false)
  const [manualDefaultOrgId, setManualDefaultOrgId] = useState<string | undefined>(undefined)

  // Sync state
  const [syncingOrgIds, setSyncingOrgIds] = useState<Set<string>>(new Set())
  const [batchSyncing, setBatchSyncing] = useState(false)
  const [batchProgress, setBatchProgress] = useState<BatchProgressItem[]>([])
  const cancelBatchRef = useRef(false)

  // Feedback banner
  const [banner, setBanner] = useState<{ type: "success" | "error" | "info"; text: string } | null>(
    null
  )

  const loadOrganizations = useCallback(async () => {
    const res = await fetch("/api/corporate/organizations", { cache: "no-store" })
    if (!res.ok) throw new Error("Failed to load customer organizations.")
    const data = await res.json()
    setOrganizations(data.organizations || [])
  }, [])

  const loadExecutives = useCallback(async () => {
    const params = new URLSearchParams()
    if (selectedOrgId !== "ALL") params.set("organizationId", selectedOrgId)
    if (selectedSeniority !== "ALL") params.set("seniority", selectedSeniority)
    if (selectedStatus !== "ALL") params.set("status", selectedStatus)
    if (search.trim()) params.set("search", search.trim())

    const res = await fetch(`/api/corporate/executives?${params.toString()}`, {
      cache: "no-store",
    })
    if (!res.ok) throw new Error("Failed to load executives.")
    const data = await res.json()
    setExecutives(data.executives || [])
    setRecentChanges(data.recentChanges || [])
  }, [selectedOrgId, selectedSeniority, selectedStatus, search])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        await Promise.all([loadOrganizations(), loadExecutives()])
      } catch (err) {
        if (active) {
          setBanner({
            type: "error",
            text: err instanceof Error ? err.message : "Failed to load corporate data.",
          })
        }
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [loadOrganizations, loadExecutives])

  const syncSingleOrganization = async (org: OrganizationSummary) => {
    setBanner(null)
    setSyncingOrgIds((prev) => new Set(prev).add(org.id))
    try {
      const res = await fetch(`/api/corporate/organizations/${org.id}/sync`, {
        method: "POST",
      })
      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || `Failed to sync ${org.shortName}`)
      }
      const r = data.result
      if (r.status === "SUCCESS" || r.status === "PARTIAL") {
        setBanner({
          type: "success",
          text: `${org.shortName}: Extracted ${r.extractedCount} executives (+${r.addedCount} new, ${r.updatedCount} updated${r.flaggedCount > 0 ? `, ${r.flaggedCount} to verify` : ""}).`,
        })
      } else {
        setBanner({
          type: "error",
          text: `${org.shortName}: ${r.errorMessage || "Sync failed."}`,
        })
      }
      await Promise.all([loadOrganizations(), loadExecutives()])
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : `Failed to sync ${org.shortName}`,
      })
    } finally {
      setSyncingOrgIds((prev) => {
        const next = new Set(prev)
        next.delete(org.id)
        return next
      })
    }
  }

  const handleSyncAll = async () => {
    const targets = organizations.filter(
      (o) => o.isActive && o.extractionMode !== "MANUAL_ONLY"
    )
    if (targets.length === 0) {
      setBanner({ type: "info", text: "No active organizations enabled for auto-sync." })
      return
    }

    cancelBatchRef.current = false
    setBatchSyncing(true)
    setBanner(null)
    setBatchProgress(
      targets.map((o) => ({
        orgId: o.id,
        shortName: o.shortName,
        state: "QUEUED",
        message: "Waiting...",
      }))
    )

    const updateProgress = (
      orgId: string,
      state: BatchProgressItem["state"],
      message: string
    ) => {
      setBatchProgress((prev) =>
        prev.map((item) =>
          item.orgId === orgId ? { ...item, state, message } : item
        )
      )
    }

    // Run 2 organizations concurrently to finish quickly while respecting server limits
    const queue = [...targets]
    const workers = [0, 1].map(async () => {
      while (queue.length > 0 && !cancelBatchRef.current) {
        const org = queue.shift()
        if (!org) break
        updateProgress(org.id, "SYNCING", "Fetching & extracting with AI...")
        try {
          const res = await fetch(`/api/corporate/organizations/${org.id}/sync`, {
            method: "POST",
          })
          const data = await res.json()
          if (!res.ok) {
            updateProgress(org.id, "FAILED", data.error || "Request failed")
            continue
          }
          const r = data.result
          if (r.status === "SUCCESS" || r.status === "PARTIAL") {
            updateProgress(
              org.id,
              r.status,
              `${r.extractedCount} found (+${r.addedCount} new, ${r.updatedCount} upd)`
            )
          } else if (r.status === "BLOCKED") {
            updateProgress(org.id, "BLOCKED", "Blocked by site — use PDF/Text Import")
          } else {
            updateProgress(org.id, "FAILED", r.errorMessage || "No records extracted")
          }
        } catch (err) {
          updateProgress(
            org.id,
            "FAILED",
            err instanceof Error ? err.message : "Network error"
          )
        }
      }
    })

    await Promise.all(workers)
    setBatchSyncing(false)
    await Promise.all([loadOrganizations(), loadExecutives()])
  }

  const handleQuickVerify = async (exec: ExecutiveRow) => {
    try {
      const res = await fetch(`/api/corporate/executives/${exec.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACTIVE", manuallyEdited: false }),
      })
      if (!res.ok) throw new Error("Failed to verify executive.")
      await Promise.all([loadOrganizations(), loadExecutives()])
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to verify.",
      })
    }
  }

  const handleDeleteExec = async (exec: ExecutiveRow) => {
    if (!confirm(`Delete "${exec.fullName}" from ${exec.organization.shortName}?`)) {
      return
    }
    try {
      const res = await fetch(`/api/corporate/executives/${exec.id}`, {
        method: "DELETE",
      })
      if (!res.ok) throw new Error("Failed to delete executive.")
      await Promise.all([loadOrganizations(), loadExecutives()])
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to delete.",
      })
    }
  }

  const buildExportUrl = () => {
    const params = new URLSearchParams()
    if (selectedOrgId !== "ALL") params.set("organizationId", selectedOrgId)
    if (selectedSeniority !== "ALL") params.set("seniority", selectedSeniority)
    if (selectedStatus !== "ALL") params.set("status", selectedStatus)
    if (search.trim()) params.set("search", search.trim())
    return `/api/corporate/executives/export?${params.toString()}`
  }

  // Metrics
  const totalActiveOrgs = organizations.filter((o) => o.isActive).length
  const totalExecs = executives.length
  const activeCount = executives.filter((e) => e.status === "ACTIVE").length
  const verifyCount = executives.filter((e) => e.status === "NEEDS_VERIFICATION").length
  const withContactCount = executives.filter((e) => e.email || e.phone).length
  const selectedOrgObj = organizations.find((o) => o.id === selectedOrgId) || null

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <CorporateNavTabs />

      {/* Page Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs shrink-0">
            <Building2 className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Customer Executive Directory
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              One-click AI extraction of senior executives &amp; leadership across key government agencies, ministries, and corporate partners.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canManage && (
            <button
              type="button"
              onClick={handleSyncAll}
              disabled={batchSyncing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-all disabled:opacity-60 cursor-pointer"
            >
              {batchSyncing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {batchSyncing ? "Syncing Customers..." : "Sync All Customers"}
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => {
                setManualDefaultOrgId(
                  selectedOrgId !== "ALL" ? selectedOrgId : undefined
                )
                setManualModalOpen(true)
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-xs font-bold transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              PDF / Text Import
            </button>
          )}

          {canManage && (
            <button
              type="button"
              onClick={() => {
                setEditingExec(null)
                setExecModalOpen(true)
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Manual
            </button>
          )}

          <a
            href={buildExportUrl()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-xs font-bold transition-colors"
          >
            <Download className="w-4 h-4" />
            Export Excel
          </a>
        </div>
      </div>

      {/* Feedback Banner */}
      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : banner.type === "error"
                ? "bg-red-50 border-red-200 text-red-700"
                : "bg-blue-50 border-blue-200 text-blue-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : banner.type === "error" ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 shrink-0" />
            )}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs underline opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Live Batch Sync Progress Panel */}
      {batchProgress.length > 0 && (
        <div className="bg-white rounded-2xl border border-indigo-200 shadow-sm p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {batchSyncing ? (
                <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              )}
              <h3 className="text-sm font-bold text-slate-900">
                {batchSyncing
                  ? "Live Extraction Progress"
                  : "Batch Extraction Complete"}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              {batchSyncing ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelBatchRef.current = true
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-semibold hover:bg-red-100"
                >
                  <Square className="w-3 h-3" /> Stop Remaining
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setBatchProgress([])}
                  className="text-xs font-semibold text-slate-500 hover:text-slate-800"
                >
                  Close
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {batchProgress.map((item) => (
              <div
                key={item.orgId}
                className={`p-3 rounded-xl border text-xs flex items-start justify-between gap-2 ${
                  item.state === "SYNCING"
                    ? "bg-indigo-50/70 border-indigo-200"
                    : item.state === "SUCCESS" || item.state === "PARTIAL"
                      ? "bg-emerald-50/60 border-emerald-200"
                      : item.state === "BLOCKED"
                        ? "bg-amber-50/70 border-amber-200"
                        : item.state === "FAILED"
                          ? "bg-red-50/70 border-red-200"
                          : "bg-slate-50 border-slate-200"
                }`}
              >
                <div className="min-w-0">
                  <div className="font-bold text-slate-900 truncate">
                    {item.shortName}
                  </div>
                  <div className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
                    {item.message}
                  </div>
                </div>
                <div className="shrink-0 mt-0.5">
                  {item.state === "SYNCING" && (
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                  )}
                  {(item.state === "SUCCESS" || item.state === "PARTIAL") && (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  )}
                  {item.state === "BLOCKED" && (
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                  )}
                  {item.state === "FAILED" && (
                    <XCircle className="w-4 h-4 text-red-500" />
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Tracked Customers</div>
          <div className="text-2xl font-bold text-slate-900 mt-1">{totalActiveOrgs}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Active agencies &amp; partners</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Extracted Executives</div>
          <div className="text-2xl font-bold text-indigo-600 mt-1">{activeCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">{totalExecs} shown in current filter</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">With Direct Contact</div>
          <div className="text-2xl font-bold text-emerald-600 mt-1">{withContactCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Email or phone captured</div>
        </div>
        <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="text-xs font-semibold text-slate-500">Needs Verification</div>
          <div className="text-2xl font-bold text-amber-600 mt-1">{verifyCount}</div>
          <div className="text-[11px] text-slate-400 mt-0.5">Missing from latest source</div>
        </div>
      </div>

      {/* Customer Quick-Filter Pills */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedOrgId("ALL")}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              selectedOrgId === "ALL"
                ? "bg-indigo-600 text-white shadow-xs"
                : "bg-slate-100 text-slate-700 hover:bg-slate-200"
            }`}
          >
            All Customers ({organizations.reduce((acc, o) => acc + o.activeExecutiveCount, 0)})
          </button>

          {organizations.map((org) => {
            const isSelected = selectedOrgId === org.id
            const isSyncing = syncingOrgIds.has(org.id)
            return (
              <div
                key={org.id}
                className={`inline-flex items-center rounded-xl border transition-all ${
                  isSelected
                    ? "bg-indigo-50 border-indigo-300 text-indigo-800"
                    : "bg-white border-slate-200 text-slate-700 hover:border-slate-300"
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedOrgId(org.id)}
                  className="px-3 py-1.5 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <span>{org.shortName}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                      isSelected
                        ? "bg-indigo-200/70 text-indigo-900"
                        : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {org.activeExecutiveCount}
                  </span>
                </button>
                {canManage && org.extractionMode !== "MANUAL_ONLY" && (
                  <button
                    type="button"
                    onClick={() => syncSingleOrganization(org)}
                    disabled={isSyncing || batchSyncing}
                    title={`Sync ${org.shortName} now`}
                    className="pr-2.5 pl-1 py-1.5 text-slate-400 hover:text-indigo-600 disabled:opacity-40 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin text-indigo-600" : ""}`}
                    />
                  </button>
                )}
              </div>
            )
          })}
        </div>

        {/* Selected Org Sync Info Bar */}
        {selectedOrgObj && (
          <div className="pt-2.5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="text-slate-600">
              <span className="font-bold text-slate-900">{selectedOrgObj.name}</span>
              {selectedOrgObj.lastSyncedAt ? (
                <span className="ml-2 text-slate-500">
                  Last synced:{" "}
                  {new Date(selectedOrgObj.lastSyncedAt).toLocaleString("en-MY")}
                  {selectedOrgObj.lastSyncMessage
                    ? ` — ${selectedOrgObj.lastSyncMessage}`
                    : ""}
                </span>
              ) : (
                <span className="ml-2 text-amber-600 font-medium">
                  Not synced yet
                </span>
              )}
            </div>
            {canManage && (
              <button
                type="button"
                onClick={() => syncSingleOrganization(selectedOrgObj)}
                disabled={syncingOrgIds.has(selectedOrgObj.id) || batchSyncing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs disabled:opacity-50 self-start sm:self-auto cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${
                    syncingOrgIds.has(selectedOrgObj.id) ? "animate-spin" : ""
                  }`}
                />
                Sync {selectedOrgObj.shortName}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Search & Filter Row */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, title, division, email, or phone..."
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedSeniority}
            onChange={(e) => setSelectedSeniority(e.target.value)}
            className="px-3 py-2.5 text-xs font-semibold bg-white border border-slate-200 rounded-xl text-slate-700"
          >
            <option value="ALL">All Seniority Tiers</option>
            {Object.entries(SENIORITY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2.5 text-xs font-semibold bg-white border border-slate-200 rounded-xl text-slate-700"
          >
            <option value="ALL">All Statuses</option>
            <option value="ACTIVE">Active Only</option>
            <option value="NEEDS_VERIFICATION">Needs Verification</option>
            <option value="INACTIVE">Inactive</option>
          </select>

          <button
            type="button"
            onClick={() => setShowChangesPanel((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              showChangesPanel
                ? "bg-slate-900 text-white border-slate-900"
                : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
            }`}
          >
            <History className="w-4 h-4" />
            Recent Changes ({recentChanges.length})
          </button>
        </div>
      </div>

      {/* Collapsible Recent Changes Feed */}
      {showChangesPanel && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-indigo-600" />
            Recent Directory Changes Detected Across Syncs
          </h3>
          {recentChanges.length === 0 ? (
            <p className="text-xs text-slate-500">No changes recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {recentChanges.map((ch) => (
                <div
                  key={ch.id}
                  className="py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-bold text-[11px]">
                      {ch.organization.shortName}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md font-bold text-[10px] ${
                        ch.changeType === "ADDED"
                          ? "bg-emerald-50 text-emerald-700"
                          : ch.changeType === "MISSING_FROM_SOURCE"
                            ? "bg-amber-50 text-amber-700"
                            : "bg-blue-50 text-blue-700"
                      }`}
                    >
                      {ch.changeType.replace(/_/g, " ")}
                    </span>
                    <span className="font-semibold text-slate-900">
                      {ch.executiveName}
                    </span>
                    {ch.newValue && (
                      <span className="text-slate-500">
                        {ch.oldValue ? `${ch.oldValue} → ` : ""}
                        <strong className="text-slate-700">{ch.newValue}</strong>
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {new Date(ch.createdAt).toLocaleDateString("en-MY")}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Main Executive Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
        {loading ? (
          <div className="p-16 text-center text-slate-400 flex flex-col items-center gap-3">
            <Loader2 className="w-7 h-7 animate-spin text-indigo-500" />
            <p className="text-sm font-medium">Loading executive directory...</p>
          </div>
        ) : executives.length === 0 ? (
          <div className="p-12 text-center max-w-lg mx-auto space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center mx-auto">
              <Users className="w-7 h-7" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                {search || selectedOrgId !== "ALL" || selectedSeniority !== "ALL"
                  ? "No executives match your current filters"
                  : "Ready to extract your customer executives"}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                {search || selectedOrgId !== "ALL" || selectedSeniority !== "ALL"
                  ? "Try clearing filters or click Sync to fetch the latest list for this organization."
                  : `All ${organizations.length} customer organizations (SME Corp, SME Bank, MATRADE, MARA, MSN, MFL, KKM, KUSKOP, UPEN) are pre-configured. Click one button to extract their executives automatically.`}
              </p>
            </div>
            {canManage && !search && selectedOrgId === "ALL" && (
              <button
                type="button"
                onClick={handleSyncAll}
                disabled={batchSyncing}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold shadow-sm transition-colors cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                Extract All {totalActiveOrgs} Customers Now
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-50/80">
                <tr>
                  <th className="px-5 py-3.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Executive
                  </th>
                  <th className="px-4 py-3.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Organization
                  </th>
                  <th className="px-4 py-3.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Designation &amp; Division
                  </th>
                  <th className="px-4 py-3.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Contact
                  </th>
                  <th className="px-4 py-3.5 text-left text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                    Status
                  </th>
                  {canManage && (
                    <th className="px-5 py-3.5 text-right text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {executives.map((exec) => (
                  <tr
                    key={exec.id}
                    className="hover:bg-slate-50/70 transition-colors align-top"
                  >
                    <td className="px-5 py-4">
                      <div className="flex items-start gap-2">
                        <div>
                          <div className="text-sm font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                            {exec.salutation && (
                              <span className="text-slate-500 font-semibold">
                                {exec.salutation}
                              </span>
                            )}
                            <span>{exec.fullName}</span>
                            {exec.manuallyEdited && (
                              <span
                                title="Manually edited — locked from auto-sync overwrites"
                                className="inline-flex items-center text-amber-600"
                              >
                                <Lock className="w-3.5 h-3.5" />
                              </span>
                            )}
                            {isRecentlyAdded(exec.firstSeenAt) && (
                              <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold">
                                NEW
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                                SENIORITY_BADGE_STYLES[exec.seniority]
                              }`}
                            >
                              {SENIORITY_LABELS[exec.seniority]}
                            </span>
                            {exec.sourceUrl && (
                              <a
                                href={exec.sourceUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 text-[11px] text-slate-400 hover:text-indigo-600"
                                title={exec.sourceUrl}
                              >
                                Source <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                          {exec.notes && (
                            <p className="text-[11px] text-slate-500 mt-1 italic">
                              {exec.notes}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold">
                        {exec.organization.shortName}
                      </span>
                    </td>

                    <td className="px-4 py-4 max-w-xs">
                      <div className="text-xs font-semibold text-slate-900">
                        {exec.designation}
                      </div>
                      {exec.division && (
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {exec.division}
                        </div>
                      )}
                      {exec.officeLocation && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {exec.officeLocation}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-4 text-xs space-y-1">
                      {exec.email ? (
                        <a
                          href={`mailto:${exec.email}`}
                          className="flex items-center gap-1.5 text-indigo-600 hover:underline break-all"
                        >
                          <Mail className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                          <span>{exec.email}</span>
                        </a>
                      ) : null}
                      {exec.phone ? (
                        <a
                          href={`tel:${exec.phone.replace(/[^0-9+]/g, "")}`}
                          className="flex items-center gap-1.5 text-slate-700 hover:text-indigo-600"
                        >
                          <Phone className="w-3.5 h-3.5 shrink-0 text-slate-400" />
                          <span>{exec.phone}</span>
                        </a>
                      ) : null}
                      {!exec.email && !exec.phone && (
                        <span className="text-[11px] text-slate-400 italic">
                          Not published
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-4 whitespace-nowrap">
                      {exec.status === "ACTIVE" ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" /> Active
                        </span>
                      ) : exec.status === "NEEDS_VERIFICATION" ? (
                        <div className="flex flex-col items-start gap-1">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <ShieldAlert className="w-3 h-3" /> Verify
                          </span>
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => handleQuickVerify(exec)}
                              className="text-[10px] font-bold text-indigo-600 hover:underline cursor-pointer"
                            >
                              Mark Active
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-slate-100 text-slate-500 border border-slate-200">
                          Inactive
                        </span>
                      )}
                      <div className="text-[10px] text-slate-400 mt-1">
                        Seen {new Date(exec.lastSeenAt).toLocaleDateString("en-MY")}
                      </div>
                    </td>

                    {canManage && (
                      <td className="px-5 py-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExec(exec)
                              setExecModalOpen(true)
                            }}
                            title="Edit Executive"
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExec(exec)}
                            title="Delete Executive"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modals */}
      <ExecutiveModal
        isOpen={execModalOpen}
        onClose={() => setExecModalOpen(false)}
        onSaved={() => {
          loadOrganizations()
          loadExecutives()
        }}
        organizations={organizations}
        executive={editingExec}
        defaultOrganizationId={selectedOrgId}
      />

      <ManualImportModal
        isOpen={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        onImported={() => {
          loadOrganizations()
          loadExecutives()
        }}
        organizations={organizations}
        defaultOrganizationId={manualDefaultOrgId}
      />
    </div>
  )
}
