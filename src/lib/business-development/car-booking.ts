/** Car request rules shared by the public form, the BD dashboard and the server. No I/O in here. */

export const CAR_REQUEST_URL = "https://aio.bubbleso2.com/public/car-request"

export type CarBookingStatus =
  | "PENDING"
  | "APPROVED"
  | "KEY_COLLECTED"
  | "RETURN_REPORTED"
  | "RETURNED"
  | "REJECTED"
  | "CANCELLED"

/** What people see. OVERDUE and NOT_COLLECTED are worked out from the clock, never stored. */
export type CarDisplayStatus = CarBookingStatus | "OVERDUE" | "NOT_COLLECTED"

export const CAR_STATUS_META: Record<
  CarDisplayStatus,
  { label: string; publicLabel: string; badgeClass: string; color: string }
> = {
  PENDING: { label: "Waiting for approval", publicLabel: "Menunggu kelulusan", badgeClass: "bg-amber-50 text-amber-800", color: "#d97706" },
  APPROVED: { label: "Approved", publicLabel: "Diluluskan", badgeClass: "bg-blue-50 text-blue-700", color: "#2563eb" },
  KEY_COLLECTED: { label: "In use", publicLabel: "Sedang digunakan", badgeClass: "bg-emerald-50 text-emerald-700", color: "#059669" },
  OVERDUE: { label: "Not returned", publicLabel: "Lewat dipulangkan", badgeClass: "bg-rose-50 text-rose-700", color: "#e11d48" },
  RETURN_REPORTED: { label: "Check return", publicLabel: "Menunggu pengesahan pulangan", badgeClass: "bg-violet-50 text-violet-700", color: "#7c3aed" },
  RETURNED: { label: "Returned", publicLabel: "Telah dipulangkan", badgeClass: "bg-slate-100 text-slate-600", color: "#64748b" },
  NOT_COLLECTED: { label: "Key never collected", publicLabel: "Kunci tidak diambil", badgeClass: "bg-slate-100 text-slate-600", color: "#94a3b8" },
  REJECTED: { label: "Rejected", publicLabel: "Ditolak", badgeClass: "bg-slate-100 text-slate-500", color: "#94a3b8" },
  CANCELLED: { label: "Cancelled", publicLabel: "Dibatalkan", badgeClass: "bg-slate-100 text-slate-500", color: "#94a3b8" },
}

export function carDisplayStatus(booking: { status: CarBookingStatus; endAt: Date | string }, now: Date): CarDisplayStatus {
  const ended = new Date(booking.endAt) < now
  if (booking.status === "KEY_COLLECTED" && ended) return "OVERDUE"
  if (booking.status === "APPROVED" && ended) return "NOT_COLLECTED"
  return booking.status
}

export type CarAction = "APPROVE" | "REJECT" | "CANCEL" | "COLLECT_KEY" | "REPORT_RETURN" | "CONFIRM_RETURN"

/** Every allowed move. `publicToo` moves can also be made by the requester through their own link. */
export const CAR_TRANSITIONS: Record<CarAction, { from: CarBookingStatus[]; to: CarBookingStatus; publicToo: boolean }> = {
  APPROVE: { from: ["PENDING"], to: "APPROVED", publicToo: false },
  REJECT: { from: ["PENDING"], to: "REJECTED", publicToo: false },
  CANCEL: { from: ["PENDING", "APPROVED"], to: "CANCELLED", publicToo: true },
  COLLECT_KEY: { from: ["APPROVED"], to: "KEY_COLLECTED", publicToo: true },
  REPORT_RETURN: { from: ["KEY_COLLECTED"], to: "RETURN_REPORTED", publicToo: true },
  CONFIRM_RETURN: { from: ["KEY_COLLECTED", "RETURN_REPORTED"], to: "RETURNED", publicToo: false },
}

/** Bookings that hold a car. A pending request does not: the first one approved gets it. */
export const CAR_HOLDING_STATUSES: CarBookingStatus[] = ["APPROVED", "KEY_COLLECTED", "RETURN_REPORTED"]

const MYT_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

function endOfMalaysiaDay(date: Date): Date {
  const day = Math.floor((date.getTime() + MYT_OFFSET_MS) / DAY_MS)
  return new Date((day + 1) * DAY_MS - MYT_OFFSET_MS)
}

type Holding = { status: CarBookingStatus; startAt: Date; endAt: Date }

/** A car that is late coming back is still out, so it stays unavailable for the rest of today. */
export function carBusyUntil(booking: Holding, now: Date): Date {
  if (booking.status !== "KEY_COLLECTED" || booking.endAt >= now) return booking.endAt
  return endOfMalaysiaDay(now)
}

export function holdsCarDuring(booking: Holding, startAt: Date, endAt: Date, now: Date): boolean {
  return (
    CAR_HOLDING_STATUSES.includes(booking.status) && booking.startAt < endAt && carBusyUntil(booking, now) > startAt
  )
}

/** "2026-12-10T09:30" typed on any device always means Malaysia time. */
export function parseMalaysiaLocal(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null
  const date = new Date(`${value}:00+08:00`)
  return Number.isNaN(date.getTime()) ? null : date
}

/** A Date whose *local* fields read as Malaysia time, for calendar widgets that only know local time. */
export function toMalaysiaWallClock(value: Date | string): Date {
  const shifted = new Date(new Date(value).getTime() + MYT_OFFSET_MS)
  return new Date(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth(),
    shifted.getUTCDate(),
    shifted.getUTCHours(),
    shifted.getUTCMinutes(),
  )
}

/** yyyy-mm-dd in Malaysia time. */
export function malaysiaDay(value: Date | string): string {
  return new Date(new Date(value).getTime() + MYT_OFFSET_MS).toISOString().slice(0, 10)
}

const MAX_BOOKING_DAYS = 30
const MAX_DAYS_AHEAD = 180

/** Returns the problem with a requested period, or null. Messages go to staff on the public form. */
export function checkBookingPeriod(startAt: Date | null, endAt: Date | null, now: Date): string | null {
  if (!startAt || !endAt) return "Sila pilih tarikh dan masa."
  if (endAt <= startAt) return "Masa pulang mesti selepas masa ambil."
  if (startAt.getTime() < now.getTime() - 60 * 60 * 1000) return "Masa ambil sudah berlalu."
  if (endAt.getTime() - startAt.getTime() > MAX_BOOKING_DAYS * DAY_MS) return `Tempahan maksimum ${MAX_BOOKING_DAYS} hari.`
  if (startAt.getTime() > now.getTime() + MAX_DAYS_AHEAD * DAY_MS) return "Tarikh terlalu jauh. Maksimum 6 bulan dari sekarang."
  return null
}

/** Malaysian numbers typed with or without +60, spaces or dashes become one form, e.g. 0123456789. */
export function normalizePhone(value: string): string | null {
  const digits = value.replace(/\D/g, "").replace(/^60/, "0")
  return /^0\d{8,10}$/.test(digits) ? digits : null
}

export function whatsappLink(phone: string, text: string): string {
  return `https://wa.me/${phone.replace(/^0/, "60")}?text=${encodeURIComponent(text)}`
}

/** "10/12/2026 09:00" in Malaysia time. */
export function formatCarDateTime(value: Date | string): string {
  const iso = new Date(new Date(value).getTime() + MYT_OFFSET_MS).toISOString()
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} ${iso.slice(11, 16)}`
}

/** "10/12/2026 09:00 - 17:00", or both dates when the trip runs past midnight. */
export function formatCarPeriod(startAt: Date | string, endAt: Date | string): string {
  const start = formatCarDateTime(startAt)
  const end = formatCarDateTime(endAt)
  return start.slice(0, 10) === end.slice(0, 10) ? `${start} - ${end.slice(11)}` : `${start} - ${end}`
}
