import type {
  ExecutiveSeniorityValue,
  ExtractedExecutiveCandidate,
  NormalizedExecutiveCandidate,
} from "./types"
import { SENIORITY_ORDER } from "./types"

// Ordered longest-first so compound titles like "Dato' Sri" match before "Dato'".
const HONORIFIC_PATTERNS = [
  "y\\.a\\.b\\.?",
  "yab\\.?",
  "y\\.b\\.?",
  "yb\\.?",
  "y\\.bhg\\.?",
  "ybhg\\.?",
  "y\\.m\\.?",
  "ym\\.?",
  "y\\.d\\.h\\.?",
  "ydh\\.?",
  "yang berhormat",
  "yang berbahagia",
  "prof\\.?\\s+emeritus",
  "profesor\\s+emeritus",
  "prof\\.?\\s+madya",
  "profesor\\s+madya",
  "profesor",
  "prof\\.?",
  "tan\\s+sri\\s+dato['’]?\\s+seri",
  "tan\\s+sri\\s+datuk\\s+seri",
  "tan\\s+sri\\s+datuk",
  "tan\\s+sri\\s+dato['’]?",
  "tan\\s+sri",
  "puan\\s+sri",
  "tun",
  "toh\\s+puan",
  "dato['’]?\\s+seri\\s+utama",
  "dato['’]?\\s+sri\\s+utama",
  "datuk\\s+seri\\s+panglima",
  "datuk\\s+seri\\s+utama",
  "dato['’]?\\s+seri",
  "dato['’]?\\s+sri",
  "datuk\\s+seri",
  "datuk\\s+sri",
  "datuk\\s+wira",
  "datuk\\s+patinggi",
  "datuk\\s+amar",
  "datuk\\s+paduka",
  "dato['’]?\\s+paduka",
  "dato['’]?\\s+indera",
  "dato['’]?\\s+wira",
  "datin\\s+seri",
  "datin\\s+sri",
  "datin\\s+paduka",
  "datin",
  "datuk",
  "dato['’]?",
  "brig\\.?\\s*jen\\.?",
  "mej\\.?\\s*jen\\.?",
  "lt\\.?\\s*kol\\.?",
  "kol\\.?",
  "mejar",
  "kapt\\.?",
  "capt\\.?",
  "dr\\.?",
  "ts\\.?",
  "ir\\.?",
  "ar\\.?",
  "sr\\.?",
  "gs\\.?",
  "chm\\.?",
  "tuan\\s+haji",
  "puan\\s+hajah",
  "haji",
  "hajah",
  "hj\\.?",
  "hjh\\.?",
  "tuan",
  "puan",
  "encik",
  "en\\.?",
  "pn\\.?",
  "cik",
  "mr\\.?",
  "mrs\\.?",
  "ms\\.?",
  "miss",
]

const LEADING_HONORIFIC_REGEX = new RegExp(
  `^(?:${HONORIFIC_PATTERNS.join("|")})(?=\\s|$)`,
  "i"
)

const POST_NOMINAL_SUFFIXES =
  /(?:,\s*|\s+)(?:ph\.?d\.?|m\.?b\.?a\.?|m\.?sc\.?|b\.?sc\.?|f\.?c\.?a\.?|c\.?a\.?\s*\(m\)|p\.?eng\.?|p\.?tech\.?|d\.?s\.?a\.?p\.?|d\.?p\.?m\.?p\.?|d\.?s\.?n\.?s\.?|d\.?m\.?s\.?m\.?|p\.?s\.?m\.?|s\.?p\.?m\.?p\.?|j\.?m\.?n\.?|k\.?m\.?n\.?|a\.?m\.?n\.?|b\.?k\.?t\.?|p\.?j\.?k\.?)\b\.?/gi

export function cleanWhitespace(value: string | null | undefined): string {
  if (!value) return ""
  return value.replace(/\s+/g, " ").trim()
}

export function splitSalutationAndName(
  rawFullName: string,
  explicitSalutation?: string | null
): { salutation: string | null; fullName: string; normalizedName: string } {
  let working = cleanWhitespace(rawFullName)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(POST_NOMINAL_SUFFIXES, "")
    .trim()

  const extractedSalutations: string[] = []
  if (explicitSalutation && cleanWhitespace(explicitSalutation)) {
    extractedSalutations.push(cleanWhitespace(explicitSalutation))
  }

  // Peel leading honorifics repeatedly (e.g., "YBhg. Datuk Dr. Hj. Ahmad Bin Ali")
  for (let i = 0; i < 6; i += 1) {
    const match = working.match(LEADING_HONORIFIC_REGEX)
    if (!match) break
    const token = match[0].trim()
    const rest = working.slice(match[0].length).replace(/^[\s,.-]+/, "").trim()
    if (!rest) break
    // Avoid duplicating if the explicit salutation already contains it
    const alreadyCaptured = extractedSalutations
      .join(" ")
      .toLowerCase()
      .includes(token.toLowerCase())
    if (!alreadyCaptured) {
      extractedSalutations.push(token)
    }
    working = rest
  }

  const salutation = extractedSalutations.length > 0
    ? cleanWhitespace(extractedSalutations.join(" "))
    : null

  const fullName = cleanWhitespace(working) || cleanWhitespace(rawFullName)
  const normalizedName = buildNormalizedNameKey(fullName)

  return { salutation, fullName, normalizedName }
}

/**
 * Produces a stable deduplication key so "Rizal bin Dato' Nainy" and
 * "YBhg. Rizal Dato' Nainy" resolve to the same person.
 */
export function buildNormalizedNameKey(name: string): string {
  let s = cleanWhitespace(name)
    .toLowerCase()
    .replace(/[\u2018\u2019'`.,()\-/]/g, " ")

  // Remove honorifics that appear mid-name (e.g., patronymics like "bin Dato' Nainy")
  s = s.replace(
    /\b(?:yab|yb|ybhg|ym|ydh|tan sri|puan sri|dato seri|dato sri|datuk seri|datuk sri|datin seri|datin paduka|datin|datuk|dato|prof|dr|ts|ir|ar|sr|haji|hajah|hj|hjh|tuan|puan|encik|en|pn|cik|mr|mrs|ms)\b/g,
    " "
  )
  // Remove Malaysian patronymic connectors so "Ahmad bin Ali" matches "Ahmad Ali"
  s = s.replace(/\b(?:bin|binti|bte|bt|b|a\/l|a\/p|s\/o|d\/o)\b/g, " ")
  s = s.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim()
  return s
}

export function classifySeniority(
  designation: string,
  hint?: ExecutiveSeniorityValue | null
): ExecutiveSeniorityValue {
  const d = cleanWhitespace(designation).toLowerCase()

  if (
    /\b(chairman|chairperson|pengerusi|board of directors|board member|ahli lembaga|lembaga pengarah|president|presiden|minister|menteri|timbalan menteri|deputy minister)\b/.test(
      d
    ) &&
    !/vice president|naib presiden|assistant|penolong|secretary to|setiausaha kepada|pa to/.test(d)
  ) {
    // Note: "President / CEO" or "Group President" is C-Suite; pure Chairman/Board/Minister is BOARD
    if (/\b(chief executive|ceo|ketua pegawai eksekutif|group president)\b/.test(d)) {
      return "C_SUITE"
    }
    return "BOARD"
  }

  if (
    /\b(chief executive|ceo|group ceo|acting ceo|relief ceo|ketua pegawai eksekutif|ketua pengarah(?!\s+kanan)|director[\s-]?general|ketua setiausaha(?!\s+sulit)|secretary[\s-]?general|managing director|pengarah urusan|chief operating officer|coo|chief financial officer|cfo|chief technology officer|cto|chief information officer|cio|chief commercial officer|cco|chief risk officer|cro|chief strategy officer|chief corporate|chief human|ketua pegawai)\b/.test(
      d
    ) &&
    !/deputy|timbalan|assistant|penolong|secretary to|setiausaha kepada/.test(d)
  ) {
    return "C_SUITE"
  }

  if (
    /\b(deputy chief executive|deputy ceo|deputy director[\s-]?general|timbalan ketua pengarah|timbalan ketua pegawai eksekutif|timbalan ketua setiausaha|deputy secretary[\s-]?general|timbalan setiausaha kerajaan|senior director|pengarah kanan|executive vice president|senior vice president|vice president|naib presiden|group head|head of group|general manager|pengurus besar|ketua pengarah kanan|timbalan presiden|deputy president)\b/.test(
      d
    )
  ) {
    return "SENIOR_MANAGEMENT"
  }

  if (
    /\b(director|pengarah|timbalan pengarah|deputy director|head of|ketua bahagian|ketua jabatan|ketua unit|ketua cawangan|ketua sektor|head,|ketua pusat|senior manager|pengurus kanan|setiausaha bahagian|undersecretary|ketua akauntan|chief accountant|legal advisor|penasihat undang|company secretary|setiausaha syarikat)\b/.test(
      d
    ) &&
    !/assistant director|penolong pengarah|pa to|secretary to/.test(d)
  ) {
    return "DIRECTOR_HEAD"
  }

  if (
    hint &&
    ["BOARD", "C_SUITE", "SENIOR_MANAGEMENT", "DIRECTOR_HEAD", "OFFICER"].includes(hint)
  ) {
    return hint
  }

  return "OFFICER"
}

export function isExecutiveSeniority(seniority: ExecutiveSeniorityValue): boolean {
  return seniority !== "OFFICER"
}

export function cleanEmail(raw?: string | null): string | null {
  if (!raw) return null
  const match = raw.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)
  return match ? match[0].toLowerCase() : null
}

export function cleanPhone(raw?: string | null): string | null {
  if (!raw) return null
  const cleaned = cleanWhitespace(raw)
    .replace(/^(?:tel|phone|telefon|no\.?\s*tel|ext)[:.\s-]*/i, "")
    .trim()
  if (!cleaned || cleaned.length < 4) return null
  // Require at least 4 digits
  const digits = cleaned.replace(/\D/g, "")
  if (digits.length < 4) return null
  return cleaned.slice(0, 64)
}

const CONFIDENCE_RANK = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const

function pickBetterString(
  current: string | null,
  incoming: string | null,
  preferLonger = false
): string | null {
  if (!current) return incoming
  if (!incoming) return current
  if (preferLonger && incoming.length > current.length) return incoming
  return current
}

/**
 * Normalizes, optionally filters to executive-level seniority, and deduplicates
 * candidates across multiple sources (e.g. Management Team + Staff Directory),
 * enriching missing email/phone/division fields on matching people.
 */
export function normalizeAndMergeCandidates(
  rawCandidates: ExtractedExecutiveCandidate[],
  options: { includeOnlyExecutives?: boolean } = {}
): NormalizedExecutiveCandidate[] {
  const { includeOnlyExecutives = true } = options
  const byKey = new Map<string, NormalizedExecutiveCandidate>()

  // Process MANAGEMENT_TEAM and ORG_CHART sources before STAFF_DIRECTORY so
  // official management titles take priority while directory rows enrich phone/email.
  const rolePriority: Record<string, number> = {
    MANAGEMENT_TEAM: 1,
    ORG_CHART: 2,
    GENERAL: 3,
    STAFF_DIRECTORY: 4,
  }

  const ordered = [...rawCandidates].sort((a, b) => {
    const pa = rolePriority[a.sourceRole ?? "GENERAL"] ?? 3
    const pb = rolePriority[b.sourceRole ?? "GENERAL"] ?? 3
    return pa - pb
  })

  for (const item of ordered) {
    const rawName = cleanWhitespace(item.fullName)
    const rawDesignation = cleanWhitespace(item.designation)
    if (!rawName || rawName.length < 3 || !rawDesignation) continue
    // Skip obvious placeholder rows
    if (/^(vacant|kosong|tiada|tba|tbd|n\/a|-+)$/i.test(rawName)) continue

    const { salutation, fullName, normalizedName } = splitSalutationAndName(
      rawName,
      item.salutation
    )
    if (!normalizedName || normalizedName.length < 3) continue

    const seniority = classifySeniority(rawDesignation, item.seniority ?? null)
    const email = cleanEmail(item.email)
    const phone = cleanPhone(item.phone)
    const division = cleanWhitespace(item.division) || null
    const officeLocation = cleanWhitespace(item.officeLocation) || null
    const sourceUrl = cleanWhitespace(item.sourceUrl) || null
    const confidence = item.confidence ?? "HIGH"

    const existing = byKey.get(normalizedName)
    if (!existing) {
      // If includeOnlyExecutives is enabled and this row comes from a Staff Directory
      // with OFFICER seniority, don't add it as a standalone executive.
      if (includeOnlyExecutives && !isExecutiveSeniority(seniority)) {
        continue
      }

      byKey.set(normalizedName, {
        salutation,
        fullName,
        normalizedName,
        designation: rawDesignation,
        division,
        seniority,
        email,
        phone,
        officeLocation,
        sourceUrl,
        confidence,
      })
    } else {
      // Enrich existing executive with contact info / better metadata from secondary source
      existing.salutation = pickBetterString(existing.salutation, salutation, true)
      existing.email = existing.email || email
      existing.phone = existing.phone || phone
      existing.division = pickBetterString(existing.division, division, true)
      existing.officeLocation = pickBetterString(
        existing.officeLocation,
        officeLocation,
        true
      )
      existing.sourceUrl = existing.sourceUrl || sourceUrl

      if (SENIORITY_ORDER[seniority] < SENIORITY_ORDER[existing.seniority]) {
        existing.seniority = seniority
        existing.designation = rawDesignation
      }
      if (CONFIDENCE_RANK[confidence] > CONFIDENCE_RANK[existing.confidence]) {
        existing.confidence = confidence
      }
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    const sDiff = SENIORITY_ORDER[a.seniority] - SENIORITY_ORDER[b.seniority]
    if (sDiff !== 0) return sDiff
    return a.fullName.localeCompare(b.fullName)
  })
}
