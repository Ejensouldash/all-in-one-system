import { isKbpBatchNo } from "@/lib/kbp/batchNumber"

/**
 * Batch number formatting for both:
 * 1. Daily Raw Material (Warehouse) — `needsBatchMask`, `normaliseBatchNo`, `validateBatchNo`, `batchInputMaxLength`
 * 2. Finished-Goods Stock Balancing — `normalizeBatchNumber`, `normalizeBatchNumberDetailed`, `decodeBatchProductionDate`
 */

const STRICT_PATTERN = /^\d{6}-\d{2}$/

/** Bottles and caps use a strict 6-digit + dash + 2-digit shape. Labels and boxes do not. */
export function needsBatchMask(category: string): boolean {
  const c = category || ""
  return c.includes("BOTTLE") || c === "CAP"
}

function maskBatchNo(raw: string): string {
  const digits = (raw || "").replace(/[^0-9]/g, "")
  return digits.length > 6 ? `${digits.slice(0, 6)}-${digits.slice(6, 8)}` : digits
}

/**
 * Uppercase, then apply the 6-2 mask only for bottle and cap categories.
 * Any letter present switches masking off, so KBP batches (BM1-425-032126-01) pass through.
 */
export function normaliseBatchNo(raw: string, category: string): string {
  const upper = (raw || "").toUpperCase()
  if (/[A-Z]/.test(upper)) return upper
  return needsBatchMask(category) ? maskBatchNo(upper) : upper
}

/** Mirrors the production rule: only CAP has its format enforced. */
export function validateBatchNo(raw: string, category: string): string | null {
  const value = (raw || "").trim()
  if (!value) return "Batch number wajib diisi"

  if (category === "CAP" && !STRICT_PATTERN.test(value) && !isKbpBatchNo(value)) {
    return "Format batch CAP mesti 6 digit, sengkang, 2 digit (contoh 013126-01)"
  }
  return null
}

export const batchInputMaxLength = (category: string) => (needsBatchMask(category) ? 17 : 50)

const INVISIBLE_CONTROL_RE = /[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g

export interface BatchNormalizationResult {
  normalized: string
  wasFixed: boolean
  note?: string
}

/** Strip invisible Unicode control/bidi characters and normalize whitespace/hyphens. */
export function sanitizeBatchText(raw: string | null | undefined): string {
  return String(raw ?? "")
    .replace(INVISIBLE_CONTROL_RE, "")
    .replace(/[–—−]/g, "-")
    .trim()
    .toUpperCase()
}

/**
 * Normalizes a batch number into canonical `XXXXXX-XX` (or clean `XXXXXX` / `XXXXXX-AM`) form
 * and returns diagnostic notes when the input had formatting issues.
 */
export function normalizeBatchNumberDetailed(raw: string | null | undefined): BatchNormalizationResult {
  const original = String(raw ?? "")
  const cleaned = sanitizeBatchText(original)
  if (!cleaned) return { normalized: "", wasFixed: false }

  const hadInvisible = INVISIBLE_CONTROL_RE.test(original)

  // Collapse repeated dashes/spaces around hyphens: "013226 - 02", "053826--02" -> "013226-02"
  let candidate = cleaned
    .replace(/\s*-+\s*/g, "-")
    .replace(/\s+/g, " ")
    .trim()

  // Pattern 1: 5-digit leading-zero-dropped Excel numeric batch + numeric suffix (e.g. "35026-02" -> "035026-02")
  const fivePlusTwo = /^(\d{5})[-\s](\d{1,2})$/.exec(candidate)
  if (fivePlusTwo) {
    const fixed = `0${fivePlusTwo[1]}-${fivePlusTwo[2].padStart(2, "0")}`
    return {
      normalized: fixed,
      wasFixed: true,
      note: `Batch leading zero restored ("${cleaned}" -> "${fixed}")`,
    }
  }

  // Pattern 2: 5-digit leading-zero-dropped Excel numeric batch + AM/PM suffix (e.g. "35026-PM" -> "035026-PM")
  const fiveAmPm = /^(\d{5})[-\s]?(AM|PM)$/.exec(candidate)
  if (fiveAmPm) {
    const fixed = `0${fiveAmPm[1]}-${fiveAmPm[2]}`
    return {
      normalized: fixed,
      wasFixed: true,
      note: `Batch leading zero restored ("${cleaned}" -> "${fixed}")`,
    }
  }

  // Pattern 3: 6-digit + AM/PM suffix (e.g. "035026 PM" -> "035026-PM")
  const sixAmPm = /^(\d{6})[-\s]?(AM|PM)$/.exec(candidate)
  if (sixAmPm) {
    const fixed = `${sixAmPm[1]}-${sixAmPm[2]}`
    return {
      normalized: fixed,
      wasFixed: fixed !== original.trim(),
      note: fixed !== cleaned ? `Batch normalized ("${cleaned}" -> "${fixed}")` : undefined,
    }
  }

  // Pattern 4: Standard 6-digit + 1–2 digit suffix separated by dash or space ("024426 04", "013226-2", "013226--02")
  const sixPlusTwo = /^(\d{6})[-\s](\d{1,2})$/.exec(candidate)
  if (sixPlusTwo) {
    const fixed = `${sixPlusTwo[1]}-${sixPlusTwo[2].padStart(2, "0")}`
    const changed = fixed !== original.trim()
    return {
      normalized: fixed,
      wasFixed: changed,
      note:
        changed && (hadInvisible || fixed !== cleaned)
          ? `Batch normalized ("${cleaned}" -> "${fixed}")`
          : undefined,
    }
  }

  // Pattern 5: Pure 8 digits ("01322602" -> "013226-02")
  const pure8 = /^(\d{6})(\d{2})$/.exec(candidate)
  if (pure8) {
    const fixed = `${pure8[1]}-${pure8[2]}`
    return {
      normalized: fixed,
      wasFixed: true,
      note: `Batch hyphen inserted ("${cleaned}" -> "${fixed}")`,
    }
  }

  // Pattern 6: Pure 7 digits with dropped leading zero ("1322602" -> "013226-02")
  const pure7 = /^(\d{5})(\d{2})$/.exec(candidate)
  if (pure7) {
    const fixed = `0${pure7[1]}-${pure7[2]}`
    return {
      normalized: fixed,
      wasFixed: true,
      note: `Batch leading zero & hyphen restored ("${cleaned}" -> "${fixed}")`,
    }
  }

  // Pattern 7: 5-digit Excel integer without suffix ("35026" -> "035026")
  if (/^\d{5}$/.test(candidate)) {
    const fixed = `0${candidate}`
    return {
      normalized: fixed,
      wasFixed: true,
      note: `5-digit batch zero-padded ("${cleaned}" -> "${fixed}") — missing line suffix`,
    }
  }

  // Pattern 8: 6-digit batch without suffix ("034926")
  if (/^\d{6}$/.test(candidate)) {
    return {
      normalized: candidate,
      wasFixed: candidate !== original.trim(),
      note: "Batch has no line suffix (e.g. -01/-02); preserved as 6-digit code",
    }
  }

  // Pattern 9: Digit-swap typo like "05352-046" (5 digits + dash + 3 digits) -> flag clearly
  if (/^\d{5}-\d{3}$/.test(candidate)) {
    const fixed = `${candidate.slice(0, 5)}${candidate.slice(8)}-${candidate.slice(6, 8)}`
    return {
      normalized: fixed,
      wasFixed: true,
      note: `Suspected digit-swap typo ("${cleaned}" -> "${fixed}"); please verify`,
    }
  }

  // Fallback: collapse remaining spaces to hyphen for non-standard alphanumeric batches
  candidate = candidate.replace(/\s+/g, "-")
  return {
    normalized: candidate,
    wasFixed: candidate !== original.trim(),
    note: hadInvisible
      ? "Removed invisible Unicode characters from batch number"
      : candidate !== cleaned
        ? `Batch normalized ("${cleaned}" -> "${candidate}")`
        : "Non-standard batch format; verify before committing",
  }
}

/** Returns the canonical batch string directly (safe drop-in helper for forms/actions). */
export function normalizeBatchNumber(raw: string | null | undefined): string {
  return normalizeBatchNumberDetailed(raw).normalized
}

/**
 * Formats a batch number for compact UI display.
 * Keeps `XXXXXX-XX` clean and adds a leading zero to 5-digit date segments when needed.
 */
export function formatBatchDisplay(raw: string | null | undefined): string {
  const cleaned = sanitizeBatchText(raw)
  if (!cleaned) return "-"
  const match = cleaned.match(/^(\d{5,6})\s*-\s*(\w+)$/)
  if (match) {
    return `${match[1].padStart(6, "0")}-${match[2]}`
  }
  return cleaned
}

/**
 * Decode production date (DD/MM/YYYY) from a canonical DDWWYY batch prefix
 * where DD = day of week (01=Mon..07=Sun), WW = week number (01..53), YY = 2-digit year.
 */
export function decodeBatchProductionDate(batchNumber: string): string {
  const match = /^(\d{2})(\d{2})(\d{2})/.exec(normalizeBatchNumber(batchNumber))
  if (!match) return "-"
  const d = parseInt(match[1], 10)
  const w = parseInt(match[2], 10)
  const y = 2000 + parseInt(match[3], 10)
  if (d < 1 || d > 7 || w < 1 || w > 53) return "-"
  try {
    const jan1 = new Date(Date.UTC(y, 0, 1))
    const jan1Day = jan1.getUTCDay()
    const jan1Offset = jan1Day === 0 ? 7 : jan1Day
    const startOfWeek1 = new Date(Date.UTC(y, 0, 1 - jan1Offset + 1))
    const target = new Date(startOfWeek1.getTime() + ((w - 1) * 7 + (d - 1)) * 86_400_000)
    const dd = String(target.getUTCDate()).padStart(2, "0")
    const mm = String(target.getUTCMonth() + 1).padStart(2, "0")
    const yyyy = target.getUTCFullYear()
    return `${dd}/${mm}/${yyyy}`
  } catch {
    return "-"
  }
}
