/**
 * Canonical 22-person production/QC GMP operator roster, initial codes,
 * session identity matching, and allowlist helpers.
 */

export const GMP_STAFF_NAMES = [
  "Shafiq",
  "Taufik",
  "Azhar",
  "Daniel",
  "Arash",
  "Husaini",
  "Syabil",
  "Syahrizal",
  "Muhaimin",
  "Ilham",
  "Isma",
  "Ikhwan",
  "Ashraf",
  "Nik",
  "Syamimi",
  "Aqilah",
  "Fasihah",
  "Shafika",
  "Shaza",
  "Nabilla",
  "Ain",
  "Iffah",
] as const

export type GmpStaffName = (typeof GMP_STAFF_NAMES)[number]

export const GMP_STAFF_SELECT_PLACEHOLDER = "-- Pilih Nama --"

const GMP_STAFF_SET: ReadonlySet<string> = new Set(GMP_STAFF_NAMES)

const CANONICAL_BY_UPPER: Readonly<Record<string, GmpStaffName>> = Object.fromEntries(
  GMP_STAFF_NAMES.map((name) => [name.toUpperCase(), name])
) as Record<string, GmpStaffName>

/**
 * Unique 2-3 character initial codes for every canonical GMP staff member,
 * preventing single-letter collisions across shared initials (especially S*).
 */
export const GMP_STAFF_INITIALS: Readonly<Record<GmpStaffName, string>> = {
  Shafiq: "SFQ",
  Taufik: "TFK",
  Azhar: "AZR",
  Daniel: "DNL",
  Arash: "ARS",
  Husaini: "HSN",
  Syabil: "SYB",
  Syahrizal: "SYZ",
  Muhaimin: "MHM",
  Ilham: "ILM",
  Isma: "ISM",
  Ikhwan: "IKH",
  Ashraf: "ASR",
  Nik: "NIK",
  Syamimi: "SYM",
  Aqilah: "AQL",
  Fasihah: "FH",
  Shafika: "SFK",
  Shaza: "SHZ",
  Nabilla: "NBL",
  Ain: "AIN",
  Iffah: "IFF",
}

/**
 * Explicit mapping from known full/service user display names to a canonical
 * GMP staff dropdown name. Explicitly omits unrelated names like "Syafiq Maintenance".
 */
export const GMP_STAFF_ALIAS_MAP: Readonly<Record<string, GmpStaffName>> = {
  "NORFAZMI SHAFIQ BIN FADUL ZAMDI": "Shafiq",
  "SHAFIQ PRODUCTION": "Shafiq",
}

/**
 * Resolves a canonical 2-3 letter matrix initial for GMP daily reports,
 * preserving legacy abbreviations while keeping all roster codes unique.
 * Accepts an optional dynamic initial map (keyed by UPPERCASE staff name)
 * populated from GmpStaffMember settings.
 */
export function getGmpStaffInitial(
  name: string,
  customInitialsByUpper?: Readonly<Record<string, string>>
): string {
  if (!name) return "-"
  const clean = name.trim().replace(/\s+/g, " ")
  if (!clean) return "-"

  const upper = clean.toUpperCase()
  const dynamicInitial = customInitialsByUpper?.[upper]
  if (dynamicInitial) return dynamicInitial

  const canonical = CANONICAL_BY_UPPER[upper]
  if (canonical) return GMP_STAFF_INITIALS[canonical]

  if (upper === "SYAFIQ" || upper === "SHAFIQ PRODUCTION" || upper.startsWith("NORFAZMI SHAFIQ")) {
    return GMP_STAFF_INITIALS.Shafiq
  }

  // Preserve historical hardcoded codes from earlier report versions
  if (upper.includes("FASIHA") || upper === "FH" || upper === "FS") return "FH"
  if (upper === "AY" || upper === "AYU") return "AY"
  if (upper.includes("ISKANDAR") || upper === "IZ" || upper === "MIZ") return "IZ"

  const parts = clean
    .split(" ")
    .filter((w) => w && !["BIN", "BINTI", "BT", "B."].includes(w.toUpperCase()))
  if (parts.length === 1) {
    return parts[0].length <= 3 ? parts[0].toUpperCase() : parts[0].slice(0, 3).toUpperCase()
  }
  return parts
    .map((p) => p.charAt(0).toUpperCase())
    .join("")
    .slice(0, 3)
}

const PATRONYMIC_MARKERS = new Set(["BIN", "BINTI", "BT", "B", "AL", "AP"])

function tokenizeUpperWords(value: string): string[] {
  return value.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean)
}

/**
 * Checks whether a selected dropdown staff name matches the currently logged-in
 * user's account display name (for safe profile signature auto-loading).
 */
export function isSelectedStaffCurrentUser(
  selectedName: string,
  sessionUserName?: string | null
): boolean {
  const selected = selectedName.trim()
  const session = (sessionUserName || "").trim().replace(/\s+/g, " ")
  if (!selected || !session) return false

  const selectedUpper = selected.toUpperCase()
  const sessionUpper = session.toUpperCase()

  if (selectedUpper === sessionUpper) return true

  const mappedAlias = GMP_STAFF_ALIAS_MAP[sessionUpper]
  if (mappedAlias) {
    return mappedAlias.toUpperCase() === selectedUpper
  }

  // Prevent "Syafiq Maintenance" or other "Syafiq ..." accounts from matching "Shafiq"
  if (sessionUpper.includes("SYAFIQ") && !sessionUpper.includes("SHAFIQ") && selectedUpper === "SHAFIQ") {
    return false
  }

  const selectedTokens = tokenizeUpperWords(selectedUpper)
  const sessionTokens = tokenizeUpperWords(sessionUpper)
  if (selectedTokens.length === 0 || sessionTokens.length === 0) return false

  // Only inspect the user's own given name before patronymic markers (BIN/BINTI/etc.)
  const patronymicIdx = sessionTokens.findIndex((t) => PATRONYMIC_MARKERS.has(t))
  const givenNameTokens = patronymicIdx === -1 ? sessionTokens : sessionTokens.slice(0, patronymicIdx)
  if (givenNameTokens.length < selectedTokens.length) return false

  for (let i = 0; i <= givenNameTokens.length - selectedTokens.length; i++) {
    let allMatch = true
    for (let j = 0; j < selectedTokens.length; j++) {
      if (givenNameTokens[i + j] !== selectedTokens[j]) {
        allMatch = false
        break
      }
    }
    if (allMatch) return true
  }

  return false
}

/**
 * Server- and client-safe allowlist validation for GMP staff fields.
 * `existingLegacyValue` must come strictly from a server database lookup on edits.
 * `allowedNames` overrides the static 22-name fallback when dynamic DB names are loaded.
 */
export function isAllowedGmpStaffName(
  value: string,
  existingLegacyValue?: string | null,
  allowedNames?: readonly string[]
): boolean {
  const trimmed = value.trim()
  if (!trimmed) return false
  if (allowedNames && allowedNames.length > 0) {
    if (allowedNames.some((n) => n.trim() === trimmed)) return true
  } else if (GMP_STAFF_SET.has(trimmed)) {
    return true
  }
  if (existingLegacyValue && existingLegacyValue.trim() === trimmed) return true
  return false
}
