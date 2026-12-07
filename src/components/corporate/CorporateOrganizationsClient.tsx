"use client"

import { useState, useEffect, useCallback } from "react"
import {
  Globe,
  Plus,
  RefreshCw,
  Edit2,
  Trash2,
  Upload,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Loader2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Clock,
} from "lucide-react"
import { CorporateNavTabs } from "./CorporateNavTabs"
import {
  OrganizationModal,
  type EditableOrganization,
} from "./OrganizationModal"
import { ManualImportModal } from "./ManualImportModal"
import {
  CATEGORY_LABELS,
  EXTRACTION_MODE_LABELS,
  SOURCE_ROLE_LABELS,
  type CorporateExtractionModeValue,
  type CorporateSourceRoleValue,
  type CorporateSyncStatusValue,
} from "@/lib/corporate/types"

interface SyncRunItem {
  id: string
  status: CorporateSyncStatusValue
  methodUsed: string | null
  addedCount: number
  updatedCount: number
  unchangedCount: number
  flaggedCount: number
  durationMs: number | null
  errorMessage: string | null
  warnings: string[]
  startedAt: string
  triggeredBy: { name: string } | null
}

interface OrganizationRecord {
  id: string
  code: string
  name: string
  shortName: string
  category: string
  officialDomain: string | null
  extractionMode: CorporateExtractionModeValue
  includeOnlyExecutives: boolean
  customInstructions: string | null
  isActive: boolean
  lastSyncedAt: string | null
  lastSyncStatus: CorporateSyncStatusValue | null
  lastSyncMessage: string | null
  activeExecutiveCount: number
  needsVerificationCount: number
  sourceUrls: Array<{
    id: string
    url: string
    role: CorporateSourceRoleValue
    adapterKey: string | null
    isActive: boolean
    lastHttpStatus: number | null
    lastFetchedAt: string | null
  }>
  syncRuns: SyncRunItem[]
}

export function CorporateOrganizationsClient({ canManage }: { canManage: boolean }) {
  const [organizations, setOrganizations] = useState<OrganizationRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [syncingIds, setSyncingIds] = useState<Set<string>>(new Set())
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<Set<string>>(new Set())
  const [orgModalOpen, setOrgModalOpen] = useState(false)
  const [editingOrg, setEditingOrg] = useState<EditableOrganization | null>(null)
  const [manualModalOpen, setManualModalOpen] = useState(false)
  const [manualOrgId, setManualOrgId] = useState<string | undefined>(undefined)
  const [seeding, setSeeding] = useState(false)
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  )

  const fetchOrganizations = useCallback(async () => {
    const res = await fetch("/api/corporate/organizations", { cache: "no-store" })
    if (!res.ok) throw new Error("Failed to load organizations.")
    const data = await res.json()
    setOrganizations(data.organizations || [])
  }, [])

  const loadOrganizations = useCallback(async () => {
    try {
      await fetchOrganizations()
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load organizations.",
      })
    } finally {
      setLoading(false)
    }
  }, [fetchOrganizations])

  useEffect(() => {
    let active = true
    ;(async () => {
      try {
        await fetchOrganizations()
      } catch (err) {
        if (active) {
          setBanner({
            type: "error",
            text: err instanceof Error ? err.message : "Failed to load organizations.",
          })
        }
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [fetchOrganizations])

  const handleSyncOne = async (org: OrganizationRecord) => {
    setBanner(null)
    setSyncingIds((prev) => new Set(prev).add(org.id))
    try {
      const res = await fetch(`/api/corporate/organizations/${org.id}/sync`, {
        method: "POST",
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Sync failed.")
      const r = data.result
      if (r.status === "SUCCESS" || r.status === "PARTIAL") {
        setBanner({
          type: "success",
          text: `${org.shortName}: Extracted ${r.extractedCount} executives (+${r.addedCount} new, ${r.updatedCount} updated) via ${r.methodUsed}.`,
        })
      } else {
        setBanner({
          type: "error",
          text: `${org.shortName}: ${r.errorMessage || "Sync failed."}`,
        })
      }
      await loadOrganizations()
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Sync failed.",
      })
    } finally {
      setSyncingIds((prev) => {
        const next = new Set(prev)
        next.delete(org.id)
        return next
      })
    }
  }

  const handleDelete = async (org: OrganizationRecord) => {
    if (
      !confirm(
        `Remove "${org.name}" and all ${org.activeExecutiveCount} of its executive records?`
      )
    ) {
      return
    }
    try {
      const res = await fetch(`/api/corporate/organizations/${org.id}`, {
        method: "DELETE",
      })
      if (!res.ok) throw new Error("Failed to delete organization.")
      await loadOrganizations()
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Delete failed.",
      })
    }
  }

  const handleRestoreDefaults = async () => {
    setSeeding(true)
    setBanner(null)
    try {
      const res = await fetch("/api/corporate/organizations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "seedDefaults" }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || "Failed to load defaults.")
      setBanner({
        type: "success",
        text:
          data.created > 0
            ? `Added ${data.created} missing default customer organizations.`
            : "All 9 default customer organizations are already present.",
      })
      await loadOrganizations()
    } catch (err) {
      setBanner({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to load defaults.",
      })
    } finally {
      setSeeding(false)
    }
  }

  const toggleHistory = (id: string) => {
    setExpandedHistoryIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-6">
      <CorporateNavTabs />

      {/* Header */}
      <div className="bg-white p-6 rounded-2xl border border-slate-200/80 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shadow-xs shrink-0">
            <Globe className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Customer Sources &amp; Extraction Settings
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              Configure target directory URLs, AI search domains, and view extraction health &amp; sync logs.
            </p>
          </div>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRestoreDefaults}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold transition-colors disabled:opacity-60 cursor-pointer"
            >
              <RotateCcw className={`w-4 h-4 ${seeding ? "animate-spin" : ""}`} />
              Load Missing Defaults
            </button>
            <button
              type="button"
              onClick={() => {
                setEditingOrg(null)
                setOrgModalOpen(true)
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Customer
            </button>
          </div>
        )}
      </div>

      {banner && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3 ${
            banner.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-700"
          }`}
        >
          <span>{banner.text}</span>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="underline opacity-75 hover:opacity-100"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-16 text-center text-slate-400 flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-500" />
          <p className="text-sm font-medium">Loading customer organizations...</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {organizations.map((org) => {
            const isSyncing = syncingIds.has(org.id)
            const historyOpen = expandedHistoryIds.has(org.id)
            return (
              <div
                key={org.id}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  {/* Top Row */}
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-bold text-slate-900">
                          {org.shortName}
                        </h3>
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px] font-bold">
                          {CATEGORY_LABELS[org.category] || org.category}
                        </span>
                        {!org.isActive && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-200 text-slate-500 text-[10px] font-bold">
                            PAUSED
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">{org.name}</p>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="text-lg font-bold text-indigo-600 leading-none">
                        {org.activeExecutiveCount}
                      </div>
                      <div className="text-[10px] text-slate-400 font-semibold mt-0.5">
                        executives
                      </div>
                    </div>
                  </div>

                  {/* Mode & Domain */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 font-semibold border border-indigo-100">
                      {EXTRACTION_MODE_LABELS[org.extractionMode]}
                    </span>
                    {org.officialDomain && (
                      <span className="px-2.5 py-1 rounded-lg bg-slate-50 text-slate-600 border border-slate-200 font-mono">
                        {org.officialDomain}
                      </span>
                    )}
                    {org.needsVerificationCount > 0 && (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-bold">
                        {org.needsVerificationCount} to verify
                      </span>
                    )}
                  </div>

                  {/* Configured Source URLs */}
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
                      Configured Sources ({org.sourceUrls.length})
                    </div>
                    {org.sourceUrls.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">
                        No fixed URL — uses AI Web Search Grounding on official domain.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {org.sourceUrls.map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between gap-2 text-xs bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-600 shrink-0">
                                {SOURCE_ROLE_LABELS[s.role]}
                              </span>
                              <a
                                href={s.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-indigo-600 hover:underline truncate flex items-center gap-1"
                              >
                                <span className="truncate">{s.url}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            </div>
                            {s.lastHttpStatus && (
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                                  s.lastHttpStatus >= 200 && s.lastHttpStatus < 300
                                    ? "bg-emerald-50 text-emerald-700"
                                    : "bg-red-50 text-red-700"
                                }`}
                              >
                                HTTP {s.lastHttpStatus}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Last Sync Status */}
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-xs flex items-start gap-2">
                    {org.lastSyncStatus === "SUCCESS" ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    ) : org.lastSyncStatus === "PARTIAL" ||
                      org.lastSyncStatus === "BLOCKED" ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                    ) : org.lastSyncStatus === "FAILED" ? (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
                    ) : (
                      <Clock className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-slate-700 font-medium">
                        {org.lastSyncMessage || "Never synced yet."}
                      </div>
                      {org.lastSyncedAt && (
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          Last run: {new Date(org.lastSyncedAt).toLocaleString("en-MY")}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Action Footer */}
                <div className="pt-3 border-t border-slate-100 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canManage && org.extractionMode !== "MANUAL_ONLY" && (
                        <button
                          type="button"
                          onClick={() => handleSyncOne(org)}
                          disabled={isSyncing}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold disabled:opacity-60 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin" : ""}`}
                          />
                          {isSyncing ? "Syncing..." : "Sync Now"}
                        </button>
                      )}
                      {canManage && (
                        <button
                          type="button"
                          onClick={() => {
                            setManualOrgId(org.id)
                            setManualModalOpen(true)
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-700 border border-violet-200 text-xs font-bold cursor-pointer"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          PDF / Text
                        </button>
                      )}
                    </div>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleHistory(org.id)}
                        className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-500 hover:bg-slate-100 cursor-pointer"
                      >
                        History ({org.syncRuns.length})
                        {historyOpen ? (
                          <ChevronUp className="w-3.5 h-3.5" />
                        ) : (
                          <ChevronDown className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {canManage && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingOrg(org)
                              setOrgModalOpen(true)
                            }}
                            title="Edit Sources"
                            className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg cursor-pointer"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(org)}
                            title="Delete Organization"
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Expandable Sync History */}
                  {historyOpen && (
                    <div className="bg-slate-50 rounded-xl p-3 space-y-2 border border-slate-200/70">
                      {org.syncRuns.length === 0 ? (
                        <p className="text-xs text-slate-400">No sync runs yet.</p>
                      ) : (
                        org.syncRuns.map((run) => (
                          <div
                            key={run.id}
                            className="text-[11px] bg-white p-2.5 rounded-lg border border-slate-100 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-slate-800">
                                {run.status} • {run.methodUsed || "N/A"}
                              </span>
                              <span className="text-slate-400">
                                {new Date(run.startedAt).toLocaleString("en-MY")}
                              </span>
                            </div>
                            <div className="text-slate-600">
                              +{run.addedCount} added, {run.updatedCount} updated,{" "}
                              {run.unchangedCount} unchanged
                              {run.flaggedCount > 0
                                ? `, ${run.flaggedCount} flagged`
                                : ""}
                              {run.durationMs
                                ? ` (${(run.durationMs / 1000).toFixed(1)}s)`
                                : ""}
                            </div>
                            {run.errorMessage && (
                              <div className="text-red-600 font-medium">
                                {run.errorMessage}
                              </div>
                            )}
                            {Array.isArray(run.warnings) && run.warnings.length > 0 && (
                              <ul className="list-disc pl-4 text-amber-700">
                                {run.warnings.slice(0, 3).map((w, i) => (
                                  <li key={i}>{w}</li>
                                ))}
                              </ul>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <OrganizationModal
        isOpen={orgModalOpen}
        onClose={() => setOrgModalOpen(false)}
        onSaved={loadOrganizations}
        organization={editingOrg}
      />

      <ManualImportModal
        isOpen={manualModalOpen}
        onClose={() => setManualModalOpen(false)}
        onImported={loadOrganizations}
        organizations={organizations}
        defaultOrganizationId={manualOrgId}
      />
    </div>
  )
}
