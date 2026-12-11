"use client"

import type { ChangeEvent } from "react"
import { GMP_STAFF_NAMES, GMP_STAFF_SELECT_PLACEHOLDER } from "@/lib/gmpStaff"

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
}

const DEFAULT_CLASS_NAME =
  "w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900"

/**
 * Shared 22-person GMP operator dropdown supporting controlled React state
 * and uncontrolled FormData forms, with safe legacy fallback on historical edits.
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
}: GmpStaffSelectProps) {
  const isControlled = value !== undefined
  const trimmedLegacy = legacyValue?.trim() || ""
  const hasCanonicalLegacy = (GMP_STAFF_NAMES as readonly string[]).includes(trimmedLegacy)
  const trimmedValue = isControlled ? value.trim() : ""
  const hasCanonicalValue = (GMP_STAFF_NAMES as readonly string[]).includes(trimmedValue)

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
      {GMP_STAFF_NAMES.map((staff) => (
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
