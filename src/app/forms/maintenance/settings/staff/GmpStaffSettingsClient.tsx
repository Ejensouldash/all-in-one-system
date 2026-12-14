"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit2,
  ListPlus,
  Loader2,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserCog,
  UserX,
  AlertTriangle,
  X,
  Info,
} from "lucide-react"
import {
  bulkCreateGmpStaffMembers,
  createGmpStaffMember,
  deleteGmpStaffMember,
  toggleGmpStaffMemberActive,
  updateGmpStaffMember,
} from "@/app/actions/gmp-staff-settings"
import type { GmpStaffMemberRow } from "@/lib/gmpStaffServer"

interface FeedbackState {
  type: "success" | "error"
  message: string
}

export function GmpStaffSettingsClient({
  initialStaff,
}: {
  initialStaff: GmpStaffMemberRow[]
}) {
  const router = useRouter()

  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE">("ALL")
  const [currentPage, setCurrentPage] = useState(1)
  const [pageSize, setPageSize] = useState<number>(10)
  const [feedback, setFeedback] = useState<FeedbackState | null>(null)

  // Add single staff
  const [newName, setNewName] = useState("")
  const [newInitial, setNewInitial] = useState("")
  const [isAdding, setIsAdding] = useState(false)

  // Bulk add modal
  const [isBulkOpen, setIsBulkOpen] = useState(false)
  const [bulkText, setBulkText] = useState("")
  const [isBulkSaving, setIsBulkSaving] = useState(false)

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editName, setEditName] = useState("")
  const [editInitial, setEditInitial] = useState("")
  const [isSavingEdit, setIsSavingEdit] = useState(false)

  // Row action busy state
  const [busyId, setBusyId] = useState<string | null>(null)

  const activeCount = useMemo(
    () => initialStaff.filter((s) => s.isActive).length,
    [initialStaff]
  )
  const inactiveCount = initialStaff.length - activeCount

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase()
    return initialStaff.filter((member) => {
      if (statusFilter === "ACTIVE" && !member.isActive) return false
      if (statusFilter === "INACTIVE" && member.isActive) return false
      if (!q) return true
      return (
        member.name.toLowerCase().includes(q) ||
        (member.initial || "").toLowerCase().includes(q)
      )
    })
  }, [initialStaff, search, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filteredStaff.length / pageSize))
  const safePage = Math.min(currentPage, totalPages)
  const startIdx = (safePage - 1) * pageSize
  const paginatedStaff = useMemo(
    () => filteredStaff.slice(startIdx, startIdx + pageSize),
    [filteredStaff, startIdx, pageSize]
  )

  async function handleAddSingle(e: React.FormEvent) {
    e.preventDefault()
    if (!newName.trim() || isAdding) return

    setIsAdding(true)
    setFeedback(null)
    const res = await createGmpStaffMember({
      name: newName,
      initial: newInitial || null,
    })
    setIsAdding(false)

    if (res.success) {
      setNewName("")
      setNewInitial("")
      setFeedback({
        type: "success",
        message: `Added "${res.data.name}" to the GMP staff dropdown list.`,
      })
      router.refresh()
    } else {
      setFeedback({ type: "error", message: res.error })
    }
  }

  async function handleBulkAdd(e: React.FormEvent) {
    e.preventDefault()
    if (!bulkText.trim() || isBulkSaving) return

    setIsBulkSaving(true)
    setFeedback(null)
    const res = await bulkCreateGmpStaffMembers(bulkText)
    setIsBulkSaving(false)

    if (res.success) {
      setIsBulkOpen(false)
      setBulkText("")
      const summary =
        res.created.length > 0
          ? `Added ${res.created.length} staff name(s)${res.skipped.length > 0 ? ` (${res.skipped.length} duplicate/invalid skipped)` : ""}.`
          : `No new names added (${res.skipped.length} already existed or invalid).`
      setFeedback({ type: "success", message: summary })
      router.refresh()
    } else {
      setFeedback({ type: "error", message: res.error })
    }
  }

  function startEdit(member: GmpStaffMemberRow) {
    setEditingId(member.id)
    setEditName(member.name)
    setEditInitial(member.initial || "")
    setFeedback(null)
  }

  function cancelEdit() {
    setEditingId(null)
    setEditName("")
    setEditInitial("")
  }

  async function handleSaveEdit(member: GmpStaffMemberRow) {
    if (!editName.trim() || isSavingEdit) return

    setIsSavingEdit(true)
    setFeedback(null)
    const res = await updateGmpStaffMember(member.id, {
      name: editName,
      initial: editInitial || null,
      isActive: member.isActive,
    })
    setIsSavingEdit(false)

    if (res.success) {
      cancelEdit()
      setFeedback({
        type: "success",
        message: `Updated staff entry to "${res.data.name}".`,
      })
      router.refresh()
    } else {
      setFeedback({ type: "error", message: res.error })
    }
  }

  async function handleToggleActive(member: GmpStaffMemberRow) {
    setBusyId(member.id)
    setFeedback(null)
    const res = await toggleGmpStaffMemberActive(member.id, !member.isActive)
    setBusyId(null)

    if (res.success) {
      setFeedback({
        type: "success",
        message: `"${member.name}" is now ${!member.isActive ? "Active (shown in GMP dropdowns)" : "Inactive (hidden from new GMP forms)"}.`,
      })
      router.refresh()
    } else {
      setFeedback({ type: "error", message: res.error })
    }
  }

  async function handleDelete(member: GmpStaffMemberRow) {
    const ok = window.confirm(
      `Remove "${member.name}" from the GMP staff dropdown list?\n\nExisting submitted forms with this name will remain intact as historical records.`
    )
    if (!ok) return

    setBusyId(member.id)
    setFeedback(null)
    const res = await deleteGmpStaffMember(member.id)
    setBusyId(null)

    if (res.success) {
      setFeedback({
        type: "success",
        message: `Removed "${member.name}" from the GMP staff dropdown list.`,
      })
      router.refresh()
    } else {
      setFeedback({ type: "error", message: res.error })
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200/80 p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-4">
          <div className="h-12 w-12 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center shrink-0">
            <UserCog className="h-6 w-6 text-blue-700" />
          </div>
          <div>
            <h2 className="text-xl font-black uppercase tracking-tight text-gray-900">
              GMP Staff Name Dropdown Settings
            </h2>
            <p className="text-sm text-gray-500 mt-0.5">
              Manage the staff names available in <span className="font-semibold text-gray-700">-- Pilih Nama --</span> across all GMP checklists (QC, Production, Maintenance &amp; Security).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-black uppercase tracking-wider">
            <UserCheck className="w-4 h-4" />
            {activeCount} Active
          </div>
          {inactiveCount > 0 && (
            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-100 border border-slate-200 text-slate-600 text-xs font-black uppercase tracking-wider">
              <UserX className="w-4 h-4" />
              {inactiveCount} Inactive
            </div>
          )}
          <button
            type="button"
            onClick={() => setIsBulkOpen(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-black uppercase tracking-wider transition-colors shadow-sm"
          >
            <ListPlus className="w-4 h-4" />
            Bulk Add Names
          </button>
        </div>
      </div>

      {/* Feedback alert */}
      {feedback && (
        <div
          className={`rounded-xl p-4 border flex items-center justify-between gap-3 text-sm font-semibold ${
            feedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === "success" ? (
              <CheckCircle2 className="w-5 h-5 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 shrink-0" />
            )}
            <span>{feedback.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-lg hover:bg-black/5 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Quick Add Card */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200/80 p-6">
        <h3 className="text-xs font-black uppercase tracking-widest text-gray-500 mb-4">
          Add New Staff Name
        </h3>
        <form onSubmit={handleAddSingle} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-6 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600">
              Staff Name *
            </label>
            <input
              type="text"
              required
              maxLength={80}
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. Aiman, Nurul, Hafiz"
              className="w-full px-4 py-2.5 rounded-xl border border-gray-300 bg-gray-50 focus:bg-white text-sm font-semibold text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
            />
          </div>
          <div className="sm:col-span-3 space-y-1.5">
            <label className="text-xs font-bold uppercase tracking-wider text-gray-600">
              Report Initial (Optional)
            </label>
            <input
              type="text"
              maxLength={4}
              value={newInitial}
              onChange={(e) => setNewInitial(e.target.value.toUpperCase())}
              placeholder="Auto (e.g. AMN)"
              className="w-full px-4 py-2.5 rounded-xl border border-gray-300 bg-gray-50 focus:bg-white text-sm font-mono font-bold uppercase text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none transition-all"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={isAdding || !newName.trim()}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-black uppercase tracking-wider transition-colors shadow-sm disabled:opacity-50"
            >
              {isAdding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Add Name
            </button>
          </div>
        </form>
        <p className="mt-3 text-xs text-gray-500 flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-blue-600 shrink-0" />
          New names appear immediately in every GMP form dropdown. Report Initial is used in monthly daily-grid matrix reports (2–3 letters).
        </p>
      </div>

      {/* Staff List Table */}
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200/80 overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-gray-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setCurrentPage(1)
              }}
              placeholder="Search staff name or initial..."
              className="w-full pl-10 pr-4 py-2 text-sm rounded-xl border border-gray-200 bg-gray-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-400 transition-colors"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
            {(["ALL", "ACTIVE", "INACTIVE"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => {
                  setStatusFilter(tab)
                  setCurrentPage(1)
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-colors ${
                  statusFilter === tab
                    ? "bg-white text-gray-900 shadow-sm"
                    : "text-gray-500 hover:text-gray-800"
                }`}
              >
                {tab === "ALL"
                  ? `All (${initialStaff.length})`
                  : tab === "ACTIVE"
                    ? `Active (${activeCount})`
                    : `Inactive (${inactiveCount})`}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 border-b border-gray-200">
              <tr>
                <th className="px-5 py-3 text-xs font-black uppercase tracking-wider text-slate-500 w-14">#</th>
                <th className="px-5 py-3 text-xs font-black uppercase tracking-wider text-slate-500">Staff Name</th>
                <th className="px-5 py-3 text-xs font-black uppercase tracking-wider text-slate-500 w-36">Report Initial</th>
                <th className="px-5 py-3 text-xs font-black uppercase tracking-wider text-slate-500 w-36">Status</th>
                <th className="px-5 py-3 text-xs font-black uppercase tracking-wider text-slate-500 text-right w-48">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredStaff.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-12 text-center text-gray-400 font-medium">
                    No staff names match your filter.
                  </td>
                </tr>
              ) : (
                paginatedStaff.map((member, index) => {
                  const isEditing = editingId === member.id
                  const isBusy = busyId === member.id
                  const rowNumber = startIdx + index + 1

                  return (
                    <tr
                      key={member.id}
                      className={`hover:bg-slate-50/70 transition-colors ${!member.isActive ? "bg-slate-50/40" : ""}`}
                    >
                      <td className="px-5 py-3.5 font-mono text-xs text-gray-400">{rowNumber}</td>

                      <td className="px-5 py-3.5">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            maxLength={80}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full max-w-xs px-3 py-1.5 rounded-lg border border-blue-400 bg-white font-semibold text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          />
                        ) : (
                          <span className={`font-bold ${member.isActive ? "text-gray-900" : "text-gray-400 line-through"}`}>
                            {member.name}
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3.5">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editInitial}
                            maxLength={4}
                            onChange={(e) => setEditInitial(e.target.value.toUpperCase())}
                            placeholder="Auto"
                            className="w-24 px-2.5 py-1.5 rounded-lg border border-blue-400 bg-white font-mono text-xs font-bold uppercase text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20"
                          />
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 font-mono text-xs font-bold">
                            {member.initial || "-"}
                          </span>
                        )}
                      </td>

                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          disabled={isBusy || isEditing}
                          onClick={() => handleToggleActive(member)}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider border transition-colors disabled:opacity-50 ${
                            member.isActive
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                              : "bg-slate-100 text-slate-500 border-slate-200 hover:bg-slate-200"
                          }`}
                          title={member.isActive ? "Click to deactivate (hide from new forms)" : "Click to reactivate"}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${member.isActive ? "bg-emerald-500" : "bg-slate-400"}`} />
                          {member.isActive ? "Active" : "Inactive"}
                        </button>
                      </td>

                      <td className="px-5 py-3.5 text-right">
                        {isEditing ? (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isSavingEdit || !editName.trim()}
                              onClick={() => handleSaveEdit(member)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors disabled:opacity-50"
                            >
                              {isSavingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                              Save
                            </button>
                            <button
                              type="button"
                              disabled={isSavingEdit}
                              onClick={cancelEdit}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-gray-100 text-xs font-bold transition-colors"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => startEdit(member)}
                              className="p-2 rounded-lg text-gray-500 hover:text-blue-700 hover:bg-blue-50 transition-colors disabled:opacity-40"
                              title="Edit name / initial"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleDelete(member)}
                              className="p-2 rounded-lg text-gray-500 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-40"
                              title="Delete staff name"
                            >
                              {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        {filteredStaff.length > 0 && (
          <div className="px-5 py-3.5 border-t border-gray-100 bg-slate-50/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-xs text-gray-600 font-medium">
              <span>
                Showing <strong className="text-gray-900">{startIdx + 1}</strong>–
                <strong className="text-gray-900">{Math.min(startIdx + pageSize, filteredStaff.length)}</strong> of{" "}
                <strong className="text-gray-900">{filteredStaff.length}</strong> staff
              </span>
              <span className="text-gray-300">|</span>
              <label className="inline-flex items-center gap-1.5">
                <span>Rows:</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value))
                    setCurrentPage(1)
                  }}
                  className="px-2 py-1 rounded-lg border border-gray-200 bg-white text-xs font-bold text-gray-800 outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  {[10, 25, 50].map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>

              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                .reduce<(number | "ellipsis")[]>((acc, p, idx, arr) => {
                  if (idx > 0 && p - arr[idx - 1] > 1) acc.push("ellipsis")
                  acc.push(p)
                  return acc
                }, [])
                .map((item, idx) =>
                  item === "ellipsis" ? (
                    <span key={`e-${idx}`} className="px-1.5 text-xs text-gray-400">
                      ...
                    </span>
                  ) : (
                    <button
                      key={item}
                      type="button"
                      onClick={() => setCurrentPage(item)}
                      className={`min-w-[30px] px-2.5 py-1.5 rounded-lg text-xs font-black transition-colors ${
                        item === safePage
                          ? "bg-blue-700 text-white shadow-xs"
                          : "border border-gray-200 bg-white text-gray-700 hover:bg-gray-100"
                      }`}
                    >
                      {item}
                    </button>
                  )
                )}

              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-bold text-gray-700 hover:bg-gray-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Bulk Add Modal */}
      {isBulkOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-gray-100">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <ListPlus className="w-5 h-5 text-blue-400" />
                <h3 className="font-black uppercase tracking-wider text-sm">Bulk Add GMP Staff Names</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkOpen(false)}
                className="p-1 rounded-lg hover:bg-white/10 text-gray-300 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleBulkAdd} className="p-6 space-y-4">
              <p className="text-sm text-gray-600">
                Enter one staff name per line. Existing names will be skipped automatically and matrix initials will be auto-generated.
              </p>
              <textarea
                rows={7}
                value={bulkText}
                onChange={(e) => setBulkText(e.target.value)}
                placeholder={"Aiman\nHafiz\nNurul\nFarah"}
                className="w-full px-4 py-3 rounded-xl border border-gray-300 bg-gray-50 focus:bg-white text-sm font-medium text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
              />
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsBulkOpen(false)}
                  disabled={isBulkSaving}
                  className="px-4 py-2.5 rounded-xl border border-gray-200 text-gray-600 hover:bg-gray-50 text-xs font-black uppercase tracking-wider"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isBulkSaving || !bulkText.trim()}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-black uppercase tracking-wider shadow-sm disabled:opacity-50"
                >
                  {isBulkSaving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
                  Add All
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
