/**
 * BD records are kept in capital letters. Inputs only *look* uppercase while typing (see
 * BdUppercaseScope); these helpers are what actually guarantees it, so every BD save goes through them.
 * Never use them on emails, URLs, file names, ids or status codes.
 */
export function toBdUpper(value?: string | null): string {
  return (value || "").trim().toUpperCase()
}

export function toBdUpperOrNull(value?: string | null): string | null {
  return toBdUpper(value) || null
}

const KEEP_CASE_KEYS = /email|url|filename|id$|status$|warnings/i

/**
 * toBdUpper for a whole JSON record (onboarding forms, AI extraction results). Emails, links, file names,
 * ids, status codes and AI warnings keep their own case.
 */
export function upperBdFields<T>(value: T): T {
  if (typeof value === "string") return toBdUpper(value) as T
  if (Array.isArray(value)) return value.map((entry) => upperBdFields(entry)) as T
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, KEEP_CASE_KEYS.test(key) ? entry : upperBdFields(entry)]),
    ) as T
  }
  return value
}

/** "A", "A & B", "A, B & C" */
export function joinNames(names: string[]): string {
  if (names.length < 2) return names[0] || ""
  return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}`
}

/** For user-typed text placed inside notification emails. */
export function escapeHtml(value?: string | null): string {
  return (value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}
