"use client"

import type { ChangeEvent } from "react"
import { UserPlus, X } from "lucide-react"
import { useGmpStaff } from "@/components/ui/GmpStaffProvider"

export interface GmpStaffMultiSelectProps {
  id?: string
  value: string[]
  onChange: (value: string[]) => void
  disabled?: boolean
  placeholder?: string
  options?: readonly string[]
  accentClass?: string
}

/**
 * Multi-select GMP staff name picker powered by GmpStaffProvider
 * (managed via GMP Staff Settings), allowing one or more staff names per field.
 */
export function GmpStaffMultiSelect({
  id,
  value,
  onChange,
  disabled = false,
  placeholder = "-- Pilih / Tambah Nama Staf --",
  options,
  accentClass = "focus:ring-amber-500 focus:border-amber-500",
}: GmpStaffMultiSelectProps) {
  const { staffNames } = useGmpStaff()
  const activeList = options && options.length > 0 ? options : staffNames

  const selectedSet = new Set(value)
  const availableOptions = activeList.filter((name) => !selectedSet.has(name))

  const handleAdd = (e: ChangeEvent<HTMLSelectElement>) => {
    const picked = e.target.value.trim()
    if (!picked) return
    if (!selectedSet.has(picked)) {
      onChange([...value, picked])
    }
    e.target.value = ""
  }

  const handleRemove = (nameToRemove: string) => {
    if (disabled) return
    onChange(value.filter((name) => name !== nameToRemove))
  }

  return (
    <div className="space-y-2">
      <div className="relative">
        <UserPlus className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <select
          id={id}
          defaultValue=""
          disabled={disabled || availableOptions.length === 0}
          onChange={handleAdd}
          className={`w-full pl-10 pr-3 py-2.5 bg-white border border-slate-300 rounded-xl text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 transition-all disabled:opacity-60 disabled:cursor-not-allowed ${accentClass}`}
        >
          <option value="">
            {availableOptions.length === 0 ? "All staff selected" : placeholder}
          </option>
          {availableOptions.map((staff) => (
            <option key={staff} value={staff}>
              {staff}
            </option>
          ))}
        </select>
      </div>

      {value.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {value.map((name) => (
            <span
              key={name}
              className="inline-flex items-center gap-1.5 pl-3 pr-2 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-950 text-xs font-bold"
            >
              <span>{name}</span>
              {!disabled && (
                <button
                  type="button"
                  onClick={() => handleRemove(name)}
                  aria-label={`Remove ${name}`}
                  className="p-0.5 rounded-full text-amber-700 hover:bg-amber-200/70 hover:text-amber-950 transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-slate-400 font-medium">
          Select one or more staff names from the list above.
        </p>
      )}
    </div>
  )
}
