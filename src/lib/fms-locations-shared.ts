export const DEFAULT_FMS_LOCATIONS = [
  "Kilang Air Rantau (KAR)",
  "Kilang Botol Pedas (KBP) Block A",
  "Kilang Botol Pedas (KBP) Block B",
  "Kilang Botol Pedas (KBP) Block C",
  "Kilang Botol Pedas (KBP) Block D",
] as const

export const FMS_OTHER_LOCATION = "Other / Luar Kawasan"

export const FMS_COMPLAINT_EDITOR_EMAIL = "iskandar@gmail.com"

export interface FmsLocationRow {
  id: string
  name: string
  isActive: boolean
  sortOrder: number
  ticketCount?: number
  createdAt: string
  updatedAt: string
}

export function isFmsComplaintEditorEmail(email?: string | null): boolean {
  if (!email) return false
  return email.trim().toLowerCase() === FMS_COMPLAINT_EDITOR_EMAIL
}

export function buildFmsLocationDropdownOptions(locations?: string[]): string[] {
  const base = (locations && locations.length > 0 ? locations : [...DEFAULT_FMS_LOCATIONS])
    .map((loc) => loc.trim())
    .filter((loc) => loc.length > 0 && loc.toLowerCase() !== FMS_OTHER_LOCATION.toLowerCase())

  const seen = new Set<string>()
  const unique: string[] = []
  for (const loc of base) {
    const key = loc.toLowerCase()
    if (!seen.has(key)) {
      seen.add(key)
      unique.push(loc)
    }
  }

  return [...unique, FMS_OTHER_LOCATION]
}

export function findMatchingFmsLocation(
  value: string | null | undefined,
  options: string[]
): string | null {
  const trimmed = (value || "").trim()
  if (!trimmed) return null
  const lower = trimmed.toLowerCase()
  const matched = options.find(
    (opt) => opt.toLowerCase() === lower && opt !== FMS_OTHER_LOCATION
  )
  return matched || null
}
