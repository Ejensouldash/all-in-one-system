"use client"

import type { ChangeEvent } from "react"
import { GMP_STAFF_SELECT_PLACEHOLDER } from "@/lib/gmpStaff"
import { useGmpStaff } from "@/components/ui/GmpStaffProvider"

export interface GmpStaffSelectProps {
  id?: string
  name?: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  required?: boolean
  disabled?: boolean
  className?: string
  legacyValue?: string | null
  options?: readonly string[]
}

const DEFAULT_CLASS_NAME =
  "w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"

/**
 * Shared dynamic GMP operator dropdown supporting controlled React state
 * and uncontrolled FormData forms, with safe legacy fallback on historical edits.
 * Reads the live staff roster from GmpStaffProvider (managed via GMP Staff Settings).
 */
export function GmpStaffSelect({
  id,
  name,
  value,
  defaultValue,
  onChange,
  required = false,
  disabled = false,
  className,
  legacyValue,
  options,
}: GmpStaffSelectProps) {
  const { staffNames } = useGmpStaff()
  const activeList = options && options.length > 0 ? options : staffNames

  const isControlled = value !== undefined
  const trimmedLegacy = legacyValue?.trim() || ""
  const hasCanonicalLegacy = activeList.includes(trimmedLegacy)
  const trimmedValue = isControlled ? value.trim() : ""
  const hasCanonicalValue = activeList.includes(trimmedValue)

  // Preserve either an explicitly supplied legacyValue or an existing historical controlled value
  const fallbackLegacyOption =
    trimmedLegacy && !hasCanonicalLegacy
      ? trimmedLegacy
      : isControlled && trimmedValue && !hasCanonicalValue
        ? trimmedValue
        : ""

  const handleChange = (e: ChangeEvent<HTMLSelectElement>) => {
    onChange?.(e.target.value)
  }

  return (
    <select
      id={id}
      name={name}
      required={required}
      disabled={disabled}
      className={className || DEFAULT_CLASS_NAME}
      onChange={handleChange}
      {...(isControlled ? { value } : { defaultValue: defaultValue ?? "" })}
    >
      <option value="">{GMP_STAFF_SELECT_PLACEHOLDER}</option>
      {activeList.map((staff) => (
        <option key={staff} value={staff}>
          {staff}
        </option>
      ))}
      {fallbackLegacyOption && (
        <option value={fallbackLegacyOption}>{fallbackLegacyOption} (Rekod Lama)</option>
      )}
    </select>
  )
}
