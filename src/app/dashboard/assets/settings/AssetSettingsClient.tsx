"use client"

import { useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  ArrowLeft,
  ArrowRightLeft,
  Building2,
  Check,
  CheckCircle2,
  Edit2,
  ListPlus,
  Loader2,
  MapPin,
  Plus,
  Search,
  Settings,
  Star,
  Tag,
  Trash2,
  AlertTriangle,
  X,
} from "lucide-react"
import {
  bulkCreateAssetLocations,
  createAssetCondition,
  createAssetDepartment,
  createAssetLocation,
  deleteAssetCondition,
  deleteAssetDepartment,
  deleteAssetLocation,
  mergeAndDeleteAssetCondition,
  mergeAndDeleteAssetDepartment,
  mergeAndDeleteAssetLocation,
  updateAssetCondition,
  updateAssetDepartment,
  updateAssetLocation,
} from "@/app/actions/asset-settings"
import {
  ASSET_STATUS_OPTIONS,
  CONDITION_COLOR_OPTIONS,
  CONDITION_COLOR_STYLES,
  type AssetConditionItem,
  type AssetConditionStatus,
  type ConditionColorKey,
} from "@/lib/asset-conditions-shared"

interface LocationRow {
  id: string
  name: string
  assetCount: number
}

interface DepartmentRow {
  id: string
  name: string
  code: string | null
  assetCount: number
}

interface ConditionRow extends AssetConditionItem {
  assetCount: number
}

type TabKey = "locations" | "departments" | "conditions"

interface MergeModalState {
  entity: TabKey
  sourceId: string
  sourceName: string
  assetCount: number
}

interface FeedbackState {
  type: "success" | "error"
  message: string
}

const STATUS_BADGE_LABELS: Record<string, { label: string; className: string }> = {
  AVAILABLE: {
    label: "Available",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  MAINTENANCE: {
    label: "In Maintenance",
    className: "bg-amber-50 text-amber-700 border-amber-200",
  },
  RETIRED: {
    label: "Retired",
    className: "bg-slate-100 text-slate-600 border-slate-200",
  },
}

export function AssetSettingsClient({
  initialLocations: locations,
  initialDepartments: departments,
  initialConditions: conditions,
}: {
  initialLocations: LocationRow[]
  initialDepartments: DepartmentRow[]
  initialConditions: ConditionRow[]
}) {
  const router = useRouter()

  const [activeTab, setActiveTab] = useState<TabKey>("locations")
  const [feedback, setFeedback] = useState<FeedbackState | null>(null)

  // Locations state
  const [locSearch, setLocSearch] = useState("")
  const [newLocName, setNewLocName] = useState("")
  const [isAddingLoc, setIsAddingLoc] = useState(false)
  const [editingLocId, setEditingLocId] = useState<string | null>(null)
  const [editingLocName, setEditingLocName] = useState("")
  const [isSavingLoc, setIsSavingLoc] = useState(false)
  const [isBulkOpen, setIsBulkOpen] = useState(false)
  const [bulkText, setBulkText] = useState("")
  const [isBulkSaving, setIsBulkSaving] = useState(false)

  // Departments state
  const [deptSearch, setDeptSearch] = useState("")
  const [newDeptName, setNewDeptName] = useState("")
  const [newDeptCode, setNewDeptCode] = useState("")
  const [isAddingDept, setIsAddingDept] = useState(false)
  const [editingDeptId, setEditingDeptId] = useState<string | null>(null)
  const [editingDeptName, setEditingDeptName] = useState("")
  const [editingDeptCode, setEditingDeptCode] = useState("")
  const [isSavingDept, setIsSavingDept] = useState(false)

  // Conditions state
  const [newCondName, setNewCondName] = useState("")
  const [newCondDesc, setNewCondDesc] = useState("")
  const [newCondColor, setNewCondColor] = useState<ConditionColorKey>("emerald")
  const [newCondStatus, setNewCondStatus] = useState<AssetConditionStatus>("AVAILABLE")
  const [newCondDefault, setNewCondDefault] = useState(false)
  const [isAddingCond, setIsAddingCond] = useState(false)

  const [editingCondId, setEditingCondId] = useState<string | null>(null)
  const [editingCondName, setEditingCondName] = useState("")
  const [editingCondDesc, setEditingCondDesc] = useState("")
  const [editingCondColor, setEditingCondColor] = useState<ConditionColorKey>("emerald")
  const [editingCondStatus, setEditingCondStatus] = useState<AssetConditionStatus>("AVAILABLE")
  const [editingCondDefault, setEditingCondDefault] = useState(false)
  const [isSavingCond, setIsSavingCond] = useState(false)

  // Shared delete & merge modal state
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [mergeModal, setMergeModal] = useState<MergeModalState | null>(null)
  const [mergeTargetId, setMergeTargetId] = useState("")
  const [isMerging, setIsMerging] = useState(false)

  const filteredLocations = useMemo(() => {
    const q = locSearch.trim().toLowerCase()
    if (!q) return locations
    return locations.filter((l) => l.name.toLowerCase().includes(q))
  }, [locations, locSearch])

  const filteredDepartments = useMemo(() => {
    const q = deptSearch.trim().toLowerCase()
    if (!q) return departments
    return departments.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        (d.code && d.code.toLowerCase().includes(q))
    )
  }, [departments, deptSearch])

  const bulkLineCount = useMemo(() => {
    return bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean).length
  }, [bulkText])

  const mergeTargetOptions = useMemo(() => {
    if (!mergeModal) return []
    if (mergeModal.entity === "locations") {
      return locations
        .filter((l) => l.id !== mergeModal.sourceId)
        .map((l) => ({ id: l.id, label: `${l.name} (${l.assetCount} assets)` }))
    }
    if (mergeModal.entity === "departments") {
      return departments
        .filter((d) => d.id !== mergeModal.sourceId)
        .map((d) => ({
          id: d.id,
          label: `${d.code ? `[${d.code}] ` : ""}${d.name} (${d.assetCount} assets)`,
        }))
    }
    return conditions
      .filter((c) => c.id !== mergeModal.sourceId)
      .map((c) => ({ id: c.id, label: `${c.name} (${c.assetCount} assets)` }))
  }, [mergeModal, locations, departments, conditions])

  const showFeedback = (type: "success" | "error", message: string) => {
    setFeedback({ type, message })
  }

  // --------------------------------------------------------------------------
  // Location handlers
  // --------------------------------------------------------------------------
  const handleAddLocation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newLocName.trim()) return
    setIsAddingLoc(true)
    setFeedback(null)

    const res = await createAssetLocation(newLocName)
    setIsAddingLoc(false)

    if (res.success) {
      setNewLocName("")
      showFeedback("success", `Location "${res.data.name}" has been added.`)
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  const handleBulkAddLocations = async () => {
    if (!bulkText.trim()) return
    setIsBulkSaving(true)
    setFeedback(null)

    const res = await bulkCreateAssetLocations(bulkText)
    setIsBulkSaving(false)

    if (res.success) {
      setIsBulkOpen(false)
      setBulkText("")
      const summaryParts: string[] = []
      if (res.created.length > 0) {
        summaryParts.push(`Added ${res.created.length} new location(s)`)
      }
      if (res.skipped.length > 0) {
        summaryParts.push(`skipped ${res.skipped.length} duplicate(s)`)
      }
      showFeedback(
        "success",
        summaryParts.length > 0 ? `${summaryParts.join(", ")}.` : "No new locations were added."
      )
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  const handleSaveLocationEdit = async (id: string) => {
    if (!editingLocName.trim()) return
    setIsSavingLoc(true)
    setFeedback(null)

    const res = await updateAssetLocation(id, editingLocName)
    setIsSavingLoc(false)

    if (res.success) {
      setEditingLocId(null)
      setEditingLocName("")
      showFeedback("success", `Location renamed to "${res.data.name}".`)
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  const handleDeleteLocation = async (loc: LocationRow) => {
    if (loc.assetCount > 0) {
      setMergeTargetId("")
      setMergeModal({
        entity: "locations",
        sourceId: loc.id,
        sourceName: loc.name,
        assetCount: loc.assetCount,
      })
      return
    }

    if (!confirm(`Delete unused location "${loc.name}"? This action cannot be undone.`)) {
      return
    }

    setDeletingId(loc.id)
    setFeedback(null)
    const res = await deleteAssetLocation(loc.id)
    setDeletingId(null)

    if (res.success) {
      showFeedback("success", `Location "${loc.name}" has been deleted.`)
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  // --------------------------------------------------------------------------
  // Department handlers
  // --------------------------------------------------------------------------
  const handleAddDepartment = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newDeptName.trim()) return
    setIsAddingDept(true)
    setFeedback(null)

    const res = await createAssetDepartment({
      name: newDeptName,
      code: newDeptCode || null,
    })
    setIsAddingDept(false)

    if (res.success) {
      setNewDeptName("")
      setNewDeptCode("")
      showFeedback(
        "success",
        `Department "${res.data.name}"${res.data.code ? ` (${res.data.code})` : ""} has been added.`
      )
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  const handleSaveDepartmentEdit = async (id: string) => {
    if (!editingDeptName.trim()) return
    setIsSavingDept(true)
    setFeedback(null)

    const res = await updateAssetDepartment(id, {
      name: editingDeptName,
      code: editingDeptCode || null,
    })
    setIsSavingDept(false)

    if (res.success) {
      setEditingDeptId(null)
      setEditingDeptName("")
      setEditingDeptCode("")
      showFeedback("success", `Department updated to "${res.data.name}".`)
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  const handleDeleteDepartment = async (dept: DepartmentRow) => {
    if (dept.assetCount > 0) {
      setMergeTargetId("")
      setMergeModal({
        entity: "departments",
        sourceId: dept.id,
        sourceName: dept.code ? `[${dept.code}] ${dept.name}` : dept.name,
        assetCount: dept.assetCount,
      })
      return
    }

    if (!confirm(`Delete unused department "${dept.name}"? This action cannot be undone.`)) {
      return
    }

    setDeletingId(dept.id)
    setFeedback(null)
    const res = await deleteAssetDepartment(dept.id)
    setDeletingId(null)

    if (res.success) {
      showFeedback("success", `Department "${dept.name}" has been deleted.`)
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  // --------------------------------------------------------------------------
  // Condition handlers
  // --------------------------------------------------------------------------
  const handleAddCondition = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newCondName.trim()) return
    setIsAddingCond(true)
    setFeedback(null)

    const res = await createAssetCondition({
      name: newCondName,
      description: newCondDesc || null,
      color: newCondColor,
      mapsToStatus: newCondStatus,
      isDefault: newCondDefault,
    })
    setIsAddingCond(false)

    if (res.success) {
      setNewCondName("")
      setNewCondDesc("")
      setNewCondColor("emerald")
      setNewCondStatus("AVAILABLE")
      setNewCondDefault(false)
      showFeedback("success", `Condition "${res.data.name}" has been added.`)
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  const startEditCondition = (cond: ConditionRow) => {
    setEditingCondId(cond.id)
    setEditingCondName(cond.name)
    setEditingCondDesc(cond.description || "")
    setEditingCondColor(
      (CONDITION_COLOR_OPTIONS.some((o) => o.key === cond.color)
        ? cond.color
        : "slate") as ConditionColorKey
    )
    setEditingCondStatus(
      (cond.mapsToStatus === "MAINTENANCE" || cond.mapsToStatus === "RETIRED"
        ? cond.mapsToStatus
        : "AVAILABLE") as AssetConditionStatus
    )
    setEditingCondDefault(cond.isDefault)
  }

  const handleSaveConditionEdit = async (id: string) => {
    if (!editingCondName.trim()) return
    setIsSavingCond(true)
    setFeedback(null)

    const res = await updateAssetCondition(id, {
      name: editingCondName,
      description: editingCondDesc || null,
      color: editingCondColor,
      mapsToStatus: editingCondStatus,
      isDefault: editingCondDefault,
    })
    setIsSavingCond(false)

    if (res.success) {
      setEditingCondId(null)
      showFeedback("success", `Condition "${res.data.name}" has been updated.`)
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  const handleDeleteCondition = async (cond: ConditionRow) => {
    if (conditions.length <= 1) {
      showFeedback("error", "Cannot delete the last remaining asset condition.")
      return
    }

    if (cond.assetCount > 0) {
      setMergeTargetId("")
      setMergeModal({
        entity: "conditions",
        sourceId: cond.id,
        sourceName: cond.name,
        assetCount: cond.assetCount,
      })
      return
    }

    if (!confirm(`Delete unused condition "${cond.name}"? This action cannot be undone.`)) {
      return
    }

    setDeletingId(cond.id)
    setFeedback(null)
    const res = await deleteAssetCondition(cond.id)
    setDeletingId(null)

    if (res.success) {
      showFeedback("success", `Condition "${cond.name}" has been deleted.`)
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  // --------------------------------------------------------------------------
  // Shared Reassign & Delete (Merge) handler
  // --------------------------------------------------------------------------
  const handleConfirmMerge = async () => {
    if (!mergeModal || !mergeTargetId) return
    setIsMerging(true)
    setFeedback(null)

    const res =
      mergeModal.entity === "locations"
        ? await mergeAndDeleteAssetLocation(mergeModal.sourceId, mergeTargetId)
        : mergeModal.entity === "departments"
        ? await mergeAndDeleteAssetDepartment(mergeModal.sourceId, mergeTargetId)
        : await mergeAndDeleteAssetCondition(mergeModal.sourceId, mergeTargetId)

    setIsMerging(false)

    if (res.success) {
      const entityLabel =
        mergeModal.entity === "locations"
          ? "location"
          : mergeModal.entity === "departments"
          ? "department"
          : "condition"
      showFeedback(
        "success",
        `Reassigned ${res.movedCount} asset(s) and deleted ${entityLabel} "${mergeModal.sourceName}".`
      )
      setMergeModal(null)
      setMergeTargetId("")
      router.refresh()
    } else {
      showFeedback("error", res.error)
    }
  }

  const entitySingular =
    mergeModal?.entity === "locations"
      ? "Location"
      : mergeModal?.entity === "departments"
      ? "Department"
      : "Condition"

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Link
            href="/dashboard/assets"
            className="mt-0.5 p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition shadow-2xs"
            title="Back to Enterprise Assets"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <Settings className="w-5 h-5 text-teal-600" />
              <h1 className="text-2xl font-black tracking-tight text-slate-900">Asset Settings</h1>
            </div>
            <p className="text-sm text-slate-500 mt-1">
              Manage locations, departments, and conditions used across Enterprise Assets.
            </p>
          </div>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 border flex items-center justify-between gap-3 text-sm font-semibold animate-in fade-in duration-200 ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 transition"
            aria-label="Dismiss notification"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="border-b border-slate-200 bg-slate-50/70 px-4 sm:px-6 pt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("locations")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold rounded-t-xl border-b-2 transition ${
              activeTab === "locations"
                ? "border-teal-600 text-teal-700 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <MapPin className="w-4 h-4" />
            Locations
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold">
              {locations.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("departments")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold rounded-t-xl border-b-2 transition ${
              activeTab === "departments"
                ? "border-teal-600 text-teal-700 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Building2 className="w-4 h-4" />
            Departments
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold">
              {departments.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("conditions")}
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-bold rounded-t-xl border-b-2 transition ${
              activeTab === "conditions"
                ? "border-teal-600 text-teal-700 bg-white"
                : "border-transparent text-slate-500 hover:text-slate-800"
            }`}
          >
            <Tag className="w-4 h-4" />
            Conditions
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold">
              {conditions.length}
            </span>
          </button>
        </div>

        {/* ================================================================ */}
        {/* TAB 1: LOCATIONS                                                 */}
        {/* ================================================================ */}
        {activeTab === "locations" && (
          <div className="p-5 sm:p-6 space-y-6">
            {/* Add / Bulk Add Bar */}
            <form
              onSubmit={handleAddLocation}
              className="flex flex-col md:flex-row gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80"
            >
              <div className="flex-1">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Add New Location
                </label>
                <input
                  type="text"
                  value={newLocName}
                  onChange={(e) => setNewLocName(e.target.value)}
                  placeholder="e.g. Pedas, Block A, Level 2, Legal"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-800"
                />
              </div>
              <div className="flex items-end gap-2">
                <button
                  type="submit"
                  disabled={isAddingLoc || !newLocName.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition shadow-xs disabled:opacity-50"
                >
                  {isAddingLoc ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  Add Location
                </button>
                <button
                  type="button"
                  onClick={() => setIsBulkOpen(true)}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold transition shadow-2xs"
                >
                  <ListPlus className="w-4 h-4 text-teal-600" />
                  Bulk Add
                </button>
              </div>
            </form>

            {/* Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={locSearch}
                  onChange={(e) => setLocSearch(e.target.value)}
                  placeholder="Search locations..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
                />
              </div>
              <p className="text-xs font-medium text-slate-500">
                Showing <span className="font-bold text-slate-800">{filteredLocations.length}</span> of{" "}
                <span className="font-bold text-slate-800">{locations.length}</span> location(s)
              </p>
            </div>

            {/* Locations List */}
            <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              {filteredLocations.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  No locations found.
                </div>
              ) : (
                filteredLocations.map((loc) => {
                  const isEditing = editingLocId === loc.id
                  return (
                    <div
                      key={loc.id}
                      className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                    >
                      <div className="flex-1 min-w-0">
                        {isEditing ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editingLocName}
                              onChange={(e) => setEditingLocName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault()
                                  handleSaveLocationEdit(loc.id)
                                } else if (e.key === "Escape") {
                                  setEditingLocId(null)
                                }
                              }}
                              autoFocus
                              className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 font-semibold text-slate-900"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveLocationEdit(loc.id)}
                              disabled={isSavingLoc || !editingLocName.trim()}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                            >
                              {isSavingLoc ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingLocId(null)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2.5 flex-wrap">
                            <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                            <span className="font-semibold text-sm text-slate-900 break-words">
                              {loc.name}
                            </span>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                loc.assetCount > 0
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-slate-100 text-slate-500 border-slate-200"
                              }`}
                            >
                              {loc.assetCount} {loc.assetCount === 1 ? "asset" : "assets"}
                            </span>
                          </div>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingLocId(loc.id)
                              setEditingLocName(loc.name)
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            Rename
                          </button>

                          {locations.length > 1 && loc.assetCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setMergeTargetId("")
                                setMergeModal({
                                  entity: "locations",
                                  sourceId: loc.id,
                                  sourceName: loc.name,
                                  assetCount: loc.assetCount,
                                })
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold transition"
                              title="Reassign all linked assets to another location and delete this one"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              Merge & Delete
                            </button>
                          )}

                          {loc.assetCount === 0 && (
                            <button
                              type="button"
                              disabled={deletingId === loc.id}
                              onClick={() => handleDeleteLocation(loc)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 text-xs font-bold transition disabled:opacity-50"
                            >
                              {deletingId === loc.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 2: DEPARTMENTS                                               */}
        {/* ================================================================ */}
        {activeTab === "departments" && (
          <div className="p-5 sm:p-6 space-y-6">
            {/* Add Department Form */}
            <form
              onSubmit={handleAddDepartment}
              className="grid grid-cols-1 md:grid-cols-12 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200/80"
            >
              <div className="md:col-span-6">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Department Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={newDeptName}
                  onChange={(e) => setNewDeptName(e.target.value)}
                  placeholder="e.g. Legal & Compliance"
                  className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-800"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Short Code (Optional)
                </label>
                <input
                  type="text"
                  value={newDeptCode}
                  onChange={(e) => setNewDeptCode(e.target.value.toUpperCase())}
                  placeholder="e.g. LGL"
                  maxLength={16}
                  className="w-full px-3.5 py-2.5 text-sm font-mono uppercase rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-bold text-slate-800"
                />
              </div>
              <div className="md:col-span-3 flex items-end">
                <button
                  type="submit"
                  disabled={isAddingDept || !newDeptName.trim()}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition shadow-xs disabled:opacity-50"
                >
                  {isAddingDept ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  Add Department
                </button>
              </div>
            </form>

            {/* Search */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="relative w-full sm:w-80">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={deptSearch}
                  onChange={(e) => setDeptSearch(e.target.value)}
                  placeholder="Search by department name or code..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
                />
              </div>
              <p className="text-xs font-medium text-slate-500">
                Showing <span className="font-bold text-slate-800">{filteredDepartments.length}</span> of{" "}
                <span className="font-bold text-slate-800">{departments.length}</span> department(s)
              </p>
            </div>

            {/* Departments List */}
            <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              {filteredDepartments.length === 0 ? (
                <div className="py-12 text-center text-sm text-slate-500">
                  No departments found.
                </div>
              ) : (
                filteredDepartments.map((dept) => {
                  const isEditing = editingDeptId === dept.id
                  return (
                    <div
                      key={dept.id}
                      className="px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition"
                    >
                      <div className="flex-1 min-w-0">
                        {isEditing ? (
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                            <input
                              type="text"
                              value={editingDeptName}
                              onChange={(e) => setEditingDeptName(e.target.value)}
                              placeholder="Department name"
                              autoFocus
                              className="flex-1 px-3 py-1.5 text-sm rounded-lg border border-teal-400 focus:outline-none focus:ring-2 focus:ring-teal-500/20 font-semibold text-slate-900"
                            />
                            <input
                              type="text"
                              value={editingDeptCode}
                              onChange={(e) => setEditingDeptCode(e.target.value.toUpperCase())}
                              placeholder="Code (optional)"
                              maxLength={16}
                              className="w-full sm:w-32 px-3 py-1.5 text-sm font-mono uppercase rounded-lg border border-slate-300 focus:border-teal-400 focus:outline-none font-bold text-slate-800"
                            />
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleSaveDepartmentEdit(dept.id)}
                                disabled={isSavingDept || !editingDeptName.trim()}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                              >
                                {isSavingDept ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Check className="w-3.5 h-3.5" />
                                )}
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDeptId(null)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2.5 flex-wrap">
                            {dept.code ? (
                              <span className="text-[11px] font-mono font-black text-teal-700 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded-md">
                                {dept.code}
                              </span>
                            ) : (
                              <span className="text-[11px] font-mono font-semibold text-slate-400 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md">
                                NO CODE
                              </span>
                            )}
                            <span className="font-semibold text-sm text-slate-900">
                              {dept.name}
                            </span>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                                dept.assetCount > 0
                                  ? "bg-blue-50 text-blue-700 border-blue-200"
                                  : "bg-slate-100 text-slate-500 border-slate-200"
                              }`}
                            >
                              {dept.assetCount} {dept.assetCount === 1 ? "asset" : "assets"}
                            </span>
                          </div>
                        )}
                      </div>

                      {!isEditing && (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingDeptId(dept.id)
                              setEditingDeptName(dept.name)
                              setEditingDeptCode(dept.code || "")
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            Edit
                          </button>

                          {departments.length > 1 && dept.assetCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setMergeTargetId("")
                                setMergeModal({
                                  entity: "departments",
                                  sourceId: dept.id,
                                  sourceName: dept.code ? `[${dept.code}] ${dept.name}` : dept.name,
                                  assetCount: dept.assetCount,
                                })
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold transition"
                              title="Reassign all linked assets to another department and delete this one"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              Merge & Delete
                            </button>
                          )}

                          {dept.assetCount === 0 && (
                            <button
                              type="button"
                              disabled={deletingId === dept.id}
                              onClick={() => handleDeleteDepartment(dept)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 text-xs font-bold transition disabled:opacity-50"
                            >
                              {deletingId === dept.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              Delete
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })
              )}
            </div>
          </div>
        )}

        {/* ================================================================ */}
        {/* TAB 3: CONDITIONS                                                */}
        {/* ================================================================ */}
        {activeTab === "conditions" && (
          <div className="p-5 sm:p-6 space-y-6">
            {/* Add Condition Form */}
            <form
              onSubmit={handleAddCondition}
              className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-4"
            >
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Add New Asset Condition
                </h3>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span>Badge Preview:</span>
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                      CONDITION_COLOR_STYLES[newCondColor]
                    }`}
                  >
                    {newCondName.trim() || "Condition Preview"}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Condition Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newCondName}
                    onChange={(e) => setNewCondName(e.target.value)}
                    placeholder="e.g. Damaged, Under Warranty..."
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Helper Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={newCondDesc}
                    onChange={(e) => setNewCondDesc(e.target.value)}
                    placeholder="e.g. Requires Repair"
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-800"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                    Auto-Mapped Asset Status
                  </label>
                  <select
                    value={newCondStatus}
                    onChange={(e) => setNewCondStatus(e.target.value as AssetConditionStatus)}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-semibold text-slate-800"
                  >
                    {ASSET_STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-1">
                <div className="flex flex-wrap items-center gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Color:
                    </span>
                    <div className="flex items-center gap-1.5">
                      {CONDITION_COLOR_OPTIONS.map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setNewCondColor(opt.key)}
                          title={opt.label}
                          className={`w-6 h-6 rounded-full ${opt.swatchClass} transition-transform ${
                            newCondColor === opt.key
                              ? "ring-2 ring-offset-2 ring-slate-800 scale-110"
                              : "opacity-75 hover:opacity-100"
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newCondDefault}
                      onChange={(e) => setNewCondDefault(e.target.checked)}
                      className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                    Set as default for new assets
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isAddingCond || !newCondName.trim()}
                  className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition shadow-xs disabled:opacity-50"
                >
                  {isAddingCond ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Plus className="w-4 h-4" />
                  )}
                  Add Condition
                </button>
              </div>
            </form>

            {/* Conditions List */}
            <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100">
              {conditions.map((cond) => {
                const isEditing = editingCondId === cond.id
                const statusMeta = STATUS_BADGE_LABELS[cond.mapsToStatus] || STATUS_BADGE_LABELS.AVAILABLE

                return (
                  <div key={cond.id} className="p-4 hover:bg-slate-50/70 transition">
                    {isEditing ? (
                      <div className="space-y-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                              Name
                            </label>
                            <input
                              type="text"
                              value={editingCondName}
                              onChange={(e) => setEditingCondName(e.target.value)}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-teal-400 focus:outline-none font-semibold text-slate-900"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                              Helper Note
                            </label>
                            <input
                              type="text"
                              value={editingCondDesc}
                              onChange={(e) => setEditingCondDesc(e.target.value)}
                              placeholder="Optional description"
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:border-teal-400 focus:outline-none text-slate-800"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                              Auto-Mapped Status
                            </label>
                            <select
                              value={editingCondStatus}
                              onChange={(e) =>
                                setEditingCondStatus(e.target.value as AssetConditionStatus)
                              }
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white focus:border-teal-400 focus:outline-none font-semibold text-slate-800"
                            >
                              {ASSET_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex flex-wrap items-center gap-4">
                            <div className="flex items-center gap-1.5">
                              {CONDITION_COLOR_OPTIONS.map((opt) => (
                                <button
                                  key={opt.key}
                                  type="button"
                                  onClick={() => setEditingCondColor(opt.key)}
                                  title={opt.label}
                                  className={`w-5 h-5 rounded-full ${opt.swatchClass} ${
                                    editingCondColor === opt.key
                                      ? "ring-2 ring-offset-2 ring-slate-800 scale-110"
                                      : "opacity-75 hover:opacity-100"
                                  }`}
                                />
                              ))}
                            </div>
                            <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={editingCondDefault}
                                disabled={cond.isDefault}
                                onChange={(e) => setEditingCondDefault(e.target.checked)}
                                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                              />
                              {cond.isDefault
                                ? "Current default condition"
                                : "Set as default condition"}
                            </label>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingCondId(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-100 text-xs font-bold"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isSavingCond || !editingCondName.trim()}
                              onClick={() => handleSaveConditionEdit(cond.id)}
                              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold disabled:opacity-50"
                            >
                              {isSavingCond ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              Save Changes
                            </button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span
                            className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-bold border ${
                              CONDITION_COLOR_STYLES[cond.color] || CONDITION_COLOR_STYLES.slate
                            }`}
                          >
                            {cond.name}
                          </span>
                          {cond.description && (
                            <span className="text-xs text-slate-500 font-medium">
                              ({cond.description})
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${statusMeta.className}`}
                          >
                            Status: {statusMeta.label}
                          </span>
                          {cond.isDefault && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-md bg-teal-50 text-teal-700 border border-teal-200">
                              <Star className="w-3 h-3 fill-teal-600" />
                              Default
                            </span>
                          )}
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-full border ${
                              cond.assetCount > 0
                                ? "bg-blue-50 text-blue-700 border-blue-200"
                                : "bg-slate-100 text-slate-500 border-slate-200"
                            }`}
                          >
                            {cond.assetCount} {cond.assetCount === 1 ? "asset" : "assets"}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => startEditCondition(cond)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                            Edit
                          </button>

                          {conditions.length > 1 && cond.assetCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setMergeTargetId("")
                                setMergeModal({
                                  entity: "conditions",
                                  sourceId: cond.id,
                                  sourceName: cond.name,
                                  assetCount: cond.assetCount,
                                })
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-bold transition"
                              title="Reassign all linked assets to another condition and delete this one"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" />
                              Merge & Delete
                            </button>
                          )}

                          {conditions.length > 1 && cond.assetCount === 0 && (
                            <button
                              type="button"
                              disabled={deletingId === cond.id}
                              onClick={() => handleDeleteCondition(cond)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white hover:bg-red-50 text-red-600 text-xs font-bold transition disabled:opacity-50"
                            >
                              {deletingId === cond.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="w-3.5 h-3.5" />
                              )}
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* ================================================================== */}
      {/* BULK ADD LOCATIONS MODAL                                           */}
      {/* ================================================================== */}
      {isBulkOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-slate-100 bg-slate-50/80 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ListPlus className="w-5 h-5 text-teal-600" />
                <h2 className="font-bold text-slate-900">Bulk Add Locations</h2>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Enter one location per line. Existing locations (case-insensitive) and duplicates
                will be skipped automatically.
              </p>

              <textarea
                rows={7}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={
                  "Pedas, Block A, Level 2, Legal\nPedas, Block D, Level 1, IT\nPedas, Block D, Level 1, BDD"
                }
                className="w-full p-3.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-medium text-slate-800"
              />

              <div className="text-xs font-semibold text-slate-500">
                {bulkLineCount} {bulkLineCount === 1 ? "line" : "lines"} ready to process
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsBulkOpen(false)}
                disabled={isBulkSaving}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleBulkAddLocations}
                disabled={isBulkSaving || bulkLineCount === 0}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold transition shadow-xs disabled:opacity-50"
              >
                {isBulkSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Plus className="w-4 h-4" />
                )}
                Add {bulkLineCount > 0 ? `${bulkLineCount} Location(s)` : "Locations"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* REASSIGN & DELETE (MERGE) MODAL                                    */}
      {/* ================================================================== */}
      {mergeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="px-6 py-4 border-b border-amber-100 bg-amber-50/80 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowRightLeft className="w-5 h-5 text-amber-600" />
                <h2 className="font-bold text-amber-950">Reassign Assets & Delete {entitySingular}</h2>
              </div>
              <button
                type="button"
                onClick={() => setMergeModal(null)}
                className="p-1.5 rounded-lg text-amber-700/70 hover:text-amber-900 hover:bg-amber-100 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                <strong>&quot;{mergeModal.sourceName}&quot;</strong> is currently assigned to{" "}
                <strong>
                  {mergeModal.assetCount} {mergeModal.assetCount === 1 ? "asset" : "assets"}
                </strong>
                . Select a replacement {entitySingular.toLowerCase()} below to safely reassign all
                linked assets before deleting this record.
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Reassign {mergeModal.assetCount} Asset(s) To
                </label>
                <select
                  value={mergeTargetId}
                  onChange={(e) => setMergeTargetId(e.target.value)}
                  className="w-full p-3 text-sm rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 font-semibold text-slate-800"
                >
                  <option value="">-- Select Target {entitySingular} --</option>
                  {mergeTargetOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="px-6 py-4 bg-slate-50 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setMergeModal(null)}
                disabled={isMerging}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-100 transition"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmMerge}
                disabled={isMerging || !mergeTargetId}
                className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold transition shadow-xs disabled:opacity-50"
              >
                {isMerging ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowRightLeft className="w-4 h-4" />
                )}
                Reassign & Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
