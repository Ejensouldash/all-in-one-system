// Formatting shared by the BD forms that reproduce controlled ISO documents.
// Dates are always read in Malaysia time: @db.Date values sit at UTC midnight, so they keep their day.

const MONTHS = [
  "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE",
  "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER",
]

function malaysiaParts(date: Date) {
  const [year, month, day] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kuala_Lumpur",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
    .format(date)
    .split("-")
    .map(Number)
  return { year, month, day }
}

/** 21.11.2026 */
export function isoDotDate(date?: Date | null): string {
  if (!date) return ""
  const { year, month, day } = malaysiaParts(date)
  return `${String(day).padStart(2, "0")}.${String(month).padStart(2, "0")}.${year}`
}

/** 23-27 NOVEMBER 2026 */
export function isoLongDateRange(from?: Date | null, to?: Date | null): string {
  if (!from) return ""
  const a = malaysiaParts(from)
  const b = to ? malaysiaParts(to) : a
  const end = `${b.day} ${MONTHS[b.month - 1]} ${b.year}`
  if (a.year !== b.year) return `${a.day} ${MONTHS[a.month - 1]} ${a.year} - ${end}`
  if (a.month !== b.month) return `${a.day} ${MONTHS[a.month - 1]} - ${end}`
  if (a.day !== b.day) return `${a.day}-${end}`
  return end
}

/** 23.11.2026 - 25.11.2026 */
export function isoDotDateRange(from?: Date | null, to?: Date | null): string {
  const a = isoDotDate(from)
  const b = isoDotDate(to)
  return b && b !== a ? `${a} - ${b}` : a
}

export function upper(value?: string | null): string {
  return (value || "").trim().toUpperCase()
}

export function formatNumber(value: number): string {
  return Number(value || 0).toLocaleString("en-MY", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

/** Keeps names and places from being split with a hyphen when a line wraps. */
export function wholeWords(word: string): string[] {
  return [word]
}
