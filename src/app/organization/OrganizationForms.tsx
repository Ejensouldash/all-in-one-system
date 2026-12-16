"use client"

import { useState } from "react"
import {
  createBranch,
  deleteBranch,
  createUnit,
  deleteUnit,
  createFmsLocation,
  updateFmsLocation,
  deleteFmsLocation,
} from "@/app/actions/organization"
import { addCostItem, deleteCostItem } from "@/app/actions/cost"
import { AlertCircle, Trash2, Plus, Pencil, Check, X, Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import type { FmsLocationRow } from "@/lib/fms-locations-shared"

export function BranchForm() {
  const router = useRouter()
  const [error, setError] = useState("")

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError("")
    const formData = new FormData(e.currentTarget)
    const res = await createBranch(formData)
    if (!res.success) setError(res.error || "Failed to create branch")
    else {
      (e.target as HTMLFormElement).reset()
      router.refresh()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex gap-3 mt-4">
      <input type="text" name="name" required placeholder="Branch Name (e.g. HQ)" className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500" />
      <input type="text" name="location" placeholder="Location" className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500" />
      <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm font-medium flex items-center">
        <Plus className="h-4 w-4 mr-1" /> Add
      </button>
      {error && <div className="absolute mt-12 text-xs text-red-500 flex items-center"><AlertCircle className="h-3 w-3 mr-1" />{error}</div>}
    </form>
  )
}

export function UnitForm({ branches }: { branches: any[] }) {
  const router = useRouter()
  const [error, setError] = useState("")

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError("")
    const formData = new FormData(e.currentTarget)
    const res = await createUnit(formData)
    if (!res.success) setError(res.error || "Failed to create unit")
    else {
      (e.target as HTMLFormElement).reset()
      router.refresh()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex gap-3 mt-4">
      <input type="text" name="name" required placeholder="Unit Name (e.g. Finance)" className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500" />
      <select name="branchId" required className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 bg-white">
        <option value="">Select Branch</option>
        {branches.map(b => (
          <option key={b.id} value={b.id}>{b.name}</option>
        ))}
      </select>
      <button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm font-medium flex items-center">
        <Plus className="h-4 w-4 mr-1" /> Add
      </button>
      {error && <div className="absolute mt-12 text-xs text-red-500 flex items-center"><AlertCircle className="h-3 w-3 mr-1" />{error}</div>}
    </form>
  )
}



export function DeleteButton({ id, type }: { id: string, type: "branch" | "unit" | "costItem" }) {
  const router = useRouter()

  const handleDelete = async () => {
    if (!confirm(`Are you sure you want to delete this ${type}?`)) return
    
    let res;
    if (type === "branch") res = await deleteBranch(id)
    else if (type === "unit") res = await deleteUnit(id)
    else if (type === "costItem") res = await deleteCostItem(id)

    if (!res?.success) alert(`Error deleting item.`)
    else router.refresh()
  }

  return (
    <button onClick={handleDelete} className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
      <Trash2 className="h-4 w-4" />
    </button>
  )
}

export function CostCatalogForm() {
  const router = useRouter()
  const [error, setError] = useState("")

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setError("")
    const formData = new FormData(e.currentTarget)
    const res = await addCostItem(formData)
    if (!res.success) setError(res.error || "Failed to create cost item")
    else {
      (e.target as HTMLFormElement).reset()
      router.refresh()
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex gap-3 mt-4">
      <input type="text" name="itemName" required placeholder="Item/Service (e.g. RAM DDR5)" className="flex-[2] px-3 py-2 border border-gray-300 rounded-md text-sm outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500" />
      <input type="number" step="0.01" name="defaultCost" required placeholder="Cost (RM)" className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm outline-none focus:border-green-500 focus:ring-1 focus:ring-green-500" />
      <button type="submit" className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded-md text-sm font-medium flex items-center">
        <Plus className="h-4 w-4 mr-1" /> Add
      </button>
      {error && <div className="absolute mt-12 text-xs text-red-500 flex items-center"><AlertCircle className="h-3 w-3 mr-1" />{error}</div>}
    </form>
  )
}

export function FmsLocationManager({ locations }: { locations: FmsLocationRow[] }) {
  const router = useRouter()
  const [newName, setNewName] = useState("")
  const [error, setError] = useState("")
  const [isAdding, setIsAdding] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingName, setEditingName] = useState("")

  const handleAdd = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!newName.trim()) return
    setError("")
    setIsAdding(true)

    const formData = new FormData()
    formData.set("name", newName.trim())

    const res = await createFmsLocation(formData)
    setIsAdding(false)

    if (!res.success) {
      setError(res.error || "Failed to add FMS location.")
    } else {
      setNewName("")
      router.refresh()
    }
  }

  const handleStartEdit = (loc: FmsLocationRow) => {
    setError("")
    setEditingId(loc.id)
    setEditingName(loc.name)
  }

  const handleSaveEdit = async (id: string) => {
    if (!editingName.trim()) return
    setError("")
    setBusyId(id)
    const res = await updateFmsLocation(id, { name: editingName.trim() })
    setBusyId(null)
    if (!res.success) {
      setError(res.error || "Failed to rename FMS location.")
    } else {
      setEditingId(null)
      setEditingName("")
      router.refresh()
    }
  }

  const handleToggleActive = async (loc: FmsLocationRow) => {
    setError("")
    setBusyId(loc.id)
    const res = await updateFmsLocation(loc.id, { isActive: !loc.isActive })
    setBusyId(null)
    if (!res.success) {
      setError(res.error || "Failed to update FMS location status.")
    } else {
      router.refresh()
    }
  }

  const handleDelete = async (loc: FmsLocationRow) => {
    const ticketNote =
      loc.ticketCount && loc.ticketCount > 0
        ? ` Note: ${loc.ticketCount} existing FMS ticket(s) use this name — their saved text will be preserved, but this option will no longer appear in new request dropdowns.`
        : ""
    if (!confirm(`Are you sure you want to delete FMS location "${loc.name}"?${ticketNote}`)) return

    setError("")
    setBusyId(loc.id)
    const res = await deleteFmsLocation(loc.id)
    setBusyId(null)
    if (!res.success) {
      setError(res.error || "Failed to delete FMS location.")
    } else {
      router.refresh()
    }
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="p-5 border-b border-gray-100 bg-white space-y-2.5">
        <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-3">
          <input
            type="text"
            name="name"
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Location Name (e.g. Kilang Botol Pedas (KBP) Block E, Kilang Gambang)"
            className="flex-1 px-3 py-2 border border-gray-300 rounded-md text-sm outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500"
          />
          <button
            type="submit"
            disabled={isAdding}
            className="bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white px-4 py-2 rounded-md text-sm font-medium flex items-center justify-center shrink-0 cursor-pointer"
          >
            {isAdding ? <Loader2 className="h-4 w-4 mr-1 animate-spin" /> : <Plus className="h-4 w-4 mr-1" />}
            Add Location
          </button>
        </form>
        <p className="text-xs text-gray-500">
          Active locations automatically populate the FMS Work Request form, Public QR Request portal, and AI PDF extractor.{" "}
          <span className="font-medium text-gray-600">&ldquo;Other / Luar Kawasan&rdquo;</span> is always appended automatically.
        </p>
        {error && (
          <div className="text-xs text-red-600 bg-red-50 border border-red-100 rounded-md px-3 py-2 flex items-center">
            <AlertCircle className="h-3.5 w-3.5 mr-1.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>

      <ul className="divide-y divide-gray-100 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 max-h-[380px]">
        {locations.length === 0 && (
          <li className="p-5 text-center text-sm text-gray-500 col-span-2">
            No FMS locations configured yet.
          </li>
        )}
        {locations.map((loc) => {
          const isEditing = editingId === loc.id
          const isBusy = busyId === loc.id

          return (
            <li
              key={loc.id}
              className={`p-4 flex items-center justify-between gap-3 border-r border-b border-gray-100 transition-colors ${
                loc.isActive ? "hover:bg-gray-50" : "bg-gray-50/70 opacity-75"
              }`}
            >
              <div className="min-w-0 flex-1">
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={editingName}
                      onChange={(e) => setEditingName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          handleSaveEdit(loc.id)
                        } else if (e.key === "Escape") {
                          setEditingId(null)
                        }
                      }}
                      autoFocus
                      className="w-full px-2.5 py-1 text-sm border border-amber-400 rounded-md outline-none focus:ring-1 focus:ring-amber-500 bg-white"
                    />
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleSaveEdit(loc.id)}
                      className="p-1.5 text-emerald-600 hover:bg-emerald-50 rounded cursor-pointer"
                      title="Save name"
                    >
                      {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-gray-100 rounded cursor-pointer"
                      title="Cancel"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`font-medium text-sm ${loc.isActive ? "text-gray-900" : "text-gray-500 line-through"}`}>
                        {loc.name}
                      </span>
                      <span
                        className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                          loc.isActive
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-gray-100 text-gray-500 border-gray-200"
                        }`}
                      >
                        {loc.isActive ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="text-xs text-gray-500 mt-1">
                      {loc.ticketCount ?? 0} FMS {(loc.ticketCount ?? 0) === 1 ? "Ticket" : "Tickets"}
                    </div>
                  </>
                )}
              </div>

              {!isEditing && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleToggleActive(loc)}
                    className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                      loc.isActive
                        ? "border-gray-200 text-gray-600 hover:bg-gray-100"
                        : "border-emerald-200 text-emerald-700 bg-emerald-50 hover:bg-emerald-100"
                    }`}
                    title={loc.isActive ? "Hide from dropdowns" : "Restore to dropdowns"}
                  >
                    {loc.isActive ? "Hide" : "Activate"}
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleStartEdit(loc)}
                    className="p-1.5 text-gray-400 hover:text-amber-600 hover:bg-amber-50 rounded transition-colors cursor-pointer"
                    title="Rename location"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleDelete(loc)}
                    className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors cursor-pointer"
                    title="Delete location"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
