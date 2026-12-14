export const PMIR_MR_VERIFIERS = ["Firdaus", "Hasmi"] as const
export type PmirMrVerifier = (typeof PMIR_MR_VERIFIERS)[number]
export const DEFAULT_LEGACY_PMIR_MR_VERIFIER: PmirMrVerifier = "Firdaus"

export function isPmirOrMrForm(formType: string): boolean {
  return formType === "pmir" || formType === "maintenance-record"
}

export function isValidPmirMrVerifier(value?: string | null): value is PmirMrVerifier {
  if (!value) return false
  const clean = value.trim().toLowerCase()
  return PMIR_MR_VERIFIERS.some(v => v.toLowerCase() === clean)
}

/**
 * Normalizes a verifiedBy value for SGMP/03/PMIR & SGMP/04/MR.
 * - Blank/null remains "" (unverified)
 * - Case-insensitive match to "Firdaus" or "Hasmi" returns the canonical casing
 * - Any legacy non-empty verifier name autofills to "Firdaus"
 */
export function normalizePmirMrVerifier(value?: string | null): PmirMrVerifier | "" {
  if (!value || !value.trim()) return ""
  const clean = value.trim().toLowerCase()
  const matched = PMIR_MR_VERIFIERS.find(v => v.toLowerCase() === clean)
  return matched ?? DEFAULT_LEGACY_PMIR_MR_VERIFIER
}
