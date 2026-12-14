"use client"

import { createContext, useContext, useMemo, type ReactNode } from "react"
import { GMP_STAFF_INITIALS, GMP_STAFF_NAMES } from "@/lib/gmpStaff"

interface GmpStaffContextValue {
  staffNames: readonly string[]
  initialsByUpper: Readonly<Record<string, string>>
}

const DEFAULT_INITIALS_BY_UPPER: Readonly<Record<string, string>> = Object.fromEntries(
  GMP_STAFF_NAMES.map((name) => [name.toUpperCase(), GMP_STAFF_INITIALS[name]])
)

const GmpStaffContext = createContext<GmpStaffContextValue>({
  staffNames: GMP_STAFF_NAMES,
  initialsByUpper: DEFAULT_INITIALS_BY_UPPER,
})

export function GmpStaffProvider({
  staffNames,
  initialsByUpper,
  children,
}: {
  staffNames: readonly string[]
  initialsByUpper?: Readonly<Record<string, string>>
  children: ReactNode
}) {
  const value = useMemo<GmpStaffContextValue>(
    () => ({
      staffNames: staffNames.length > 0 ? staffNames : GMP_STAFF_NAMES,
      initialsByUpper: initialsByUpper ?? DEFAULT_INITIALS_BY_UPPER,
    }),
    [staffNames, initialsByUpper]
  )

  return <GmpStaffContext.Provider value={value}>{children}</GmpStaffContext.Provider>
}

export function useGmpStaff() {
  return useContext(GmpStaffContext)
}
