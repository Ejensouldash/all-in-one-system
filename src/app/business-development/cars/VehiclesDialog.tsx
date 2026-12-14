"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Plus, X } from "lucide-react"
import { saveVehicle } from "@/app/actions/bd-cars"
import { bdInputClass, bdPrimaryButtonClass, bdSecondaryButtonClass } from "@/components/business-development/request-ui"
import type { Vehicle } from "./types"

export function VehiclesDialog({ vehicles, onClose }: { vehicles: Vehicle[]; onClose: () => void }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<{ id?: string; plateNo: string; name: string; isActive: boolean }>({
    plateNo: "",
    name: "",
    isActive: true,
  })

  const save = (vehicle: typeof editing, reset: boolean) => {
    setError(null)
    startTransition(async () => {
      const res = await saveVehicle(vehicle)
      if (!res.success) {
        setError(res.error || "The car could not be saved.")
        return
      }
      if (reset) setEditing({ plateNo: "", name: "", isActive: true })
      router.refresh()
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cars"
        className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Cars</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <ul className="mt-3 divide-y divide-slate-100">
          {vehicles.map((v) => (
            <li key={v.id} className="flex items-center gap-3 py-2.5">
              <div className={`min-w-0 flex-1 ${v.isActive ? "" : "opacity-50"}`}>
                <p className="truncate text-sm font-semibold text-slate-900">{v.name}</p>
                <p className="text-xs text-slate-500">
                  {v.plateNo}
                  {!v.isActive && " · hidden from the form"}
                </p>
              </div>
              <button type="button" disabled={isPending} onClick={() => setEditing(v)} className={bdSecondaryButtonClass}>
                Edit
              </button>
              <button
                type="button"
                disabled={isPending}
                onClick={() => save({ ...v, isActive: !v.isActive }, false)}
                className={bdSecondaryButtonClass}
              >
                {v.isActive ? "Hide" : "Show"}
              </button>
            </li>
          ))}
          {vehicles.length === 0 && <li className="py-4 text-sm text-slate-500">No cars yet. Add the first one below.</li>}
        </ul>

        <form
          className="mt-4 border-t border-slate-100 pt-4"
          onSubmit={(e) => {
            e.preventDefault()
            save(editing, true)
          }}
        >
          <h3 className="text-sm font-semibold text-slate-900">{editing.id ? "Edit car" : "Add a car"}</h3>
          <div className="mt-2 grid gap-2 sm:grid-cols-[9rem_1fr_auto]">
            <input
              required
              maxLength={20}
              placeholder="Plate number"
              aria-label="Plate number"
              value={editing.plateNo}
              onChange={(e) => setEditing((v) => ({ ...v, plateNo: e.target.value }))}
              className={bdInputClass}
            />
            <input
              required
              maxLength={80}
              placeholder="Car name, e.g. Proton X50"
              aria-label="Car name"
              value={editing.name}
              onChange={(e) => setEditing((v) => ({ ...v, name: e.target.value }))}
              className={bdInputClass}
            />
            <button type="submit" disabled={isPending} className={bdPrimaryButtonClass}>
              {editing.id ? (
                "Save"
              ) : (
                <>
                  <Plus className="h-4 w-4" /> Add
                </>
              )}
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </p>
          )}
        </form>
      </div>
    </div>
  )
}
