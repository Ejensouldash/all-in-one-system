export const WQTR_DOC_META = {
  title: "WATER QUALITY TESTING RECORD",
  recNo: "SGMP/18/WQTR",
  issueNo: "20/05/2025",
  revNo: "2",
  effectiveDate: "26/10/2026",
} as const

/** Inclusive YYYY-MM-DD cutoff date when TDS readings take effect. */
export const WQTR_TDS_EFFECTIVE_DATE = "2026-10-26"

const MYT_TIME_ZONE = "Asia/Kuala_Lumpur"
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/**
 * Resolves a Date or date string to a Malaysian calendar date key (YYYY-MM-DD)
 * so cutoff checks agree with the printed DATE across UTC and UTC+8 runtimes.
 */
export function getWQTRDateKey(date: Date | string): string {
  if (typeof date === "string" && ISO_DATE_RE.test(date.trim())) {
    return date.trim()
  }
  const parsed = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(parsed.getTime())) return ""
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: MYT_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(parsed)
}

/**
 * Returns true if the record date is on or after 26/10/2026 (TDS columns active).
 * Records before 26/10/2026 (e.g. 1/7/2026 – 25/10/2026) do not include TDS.
 */
export function hasWQTRTDS(date: Date | string): boolean {
  const key = getWQTRDateKey(date)
  if (!key) return true
  return key >= WQTR_TDS_EFFECTIVE_DATE
}

/** Formats a record date as DD/MM/YYYY in Asia/Kuala_Lumpur timezone. */
export function formatWQTRDate(date: Date | string | null | undefined): string {
  if (!date) return ""
  const parsed = date instanceof Date ? date : new Date(date)
  if (Number.isNaN(parsed.getTime())) return ""
  return parsed.toLocaleDateString("en-GB", { timeZone: MYT_TIME_ZONE })
}
