// Shared, client-safe definitions for the BD x SOD x LNW modules: Master List tracker, Guided PO
// Submission, Expedite Delivery and KPI & Performance.

// ---------------------------------------------------------------------------------------------
// SharePoint folder structure (NORMAL ORDER site > Documents > PURCHASE ORDER), as inspected Dec 2026
// ---------------------------------------------------------------------------------------------

export const SHAREPOINT_SITE_NAME = "NORMAL ORDER"
export const SHAREPOINT_LIBRARY_NAME = "Documents"
export const SHAREPOINT_ROOT_FOLDER = "PURCHASE ORDER"
export const SHAREPOINT_FORMAT_FOLDER = "FORMAT PO MANUAL"
export const SHAREPOINT_LIBRARY_URL =
  "https://bubbleso2my.sharepoint.com/sites/NORMALORDER/Shared%20Documents/Forms/AllItems.aspx"

export function sharepointFolderUrl(segments: string[]): string {
  const path = ["/sites/NORMALORDER/Shared Documents", ...segments].join("/")
  return `${SHAREPOINT_LIBRARY_URL}?id=${encodeURIComponent(path)}`
}

export const FORMAT_PO_MANUAL_FILES = [
  "PO MANUAL NORMAL ORDER.pdf",
  "PO MANUAL PETROMART.pdf",
  "PO MANUAL PETRONAS.pdf",
] as const

/** Month folders keep SharePoint's own (Malay) spelling: "MAC 2026", "JULAI 2026", "OGS 2026". */
export const SHAREPOINT_MONTH_NAMES = [
  "JAN", "FEB", "MAC", "APR", "MEI", "JUN", "JULAI", "OGS", "SEP", "OKT", "NOV", "DEC",
] as const

export const ENGLISH_MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
] as const

export function sharepointMonthFolder(year: number, month: number): string {
  return `${SHAREPOINT_MONTH_NAMES[month - 1]} ${year}`
}

/** Date folders follow the DEC 2026 pattern: "1 DEC", "15 DEC". */
export function sharepointDateFolder(month: number, day: number): string {
  return `${day} ${SHAREPOINT_MONTH_NAMES[month - 1]}`
}

export const PO_CATEGORIES = [
  {
    id: "NORMAL ORDER",
    label: "NORMAL ORDER",
    description: "DC, Convenience Mart, Hypermarket",
    examples: ["Distribution Center (DC)", "Convenience Mart", "Hypermarket"],
  },
  {
    id: "PETROMART",
    label: "PETROMART",
    description: "Caltex, Petronas, BHP, Petron & others",
    examples: ["Caltex", "Petronas", "BHP", "Petron"],
  },
] as const

export type PoCategory = (typeof PO_CATEGORIES)[number]["id"]

/**
 * Where a file lands inside the category folder. This matches SharePoint today: NORMAL ORDER holds a
 * "PO ILA" sub-folder for Ila/Nurin's accounts, and every other PO and every SO sits in the category
 * folder itself. There is no separate SO folder.
 */
export const PO_DESTINATIONS = [
  { id: "PO ILA", label: "PO ILA", description: "BD Team POs for Ila / Nurin's managed accounts.", docTypes: ["PO"], categories: ["NORMAL ORDER"] },
  { id: "MAIN", label: "Main Folder", description: "General POs, and Sales Orders uploaded by SOD.", docTypes: ["PO", "SO"], categories: ["NORMAL ORDER", "PETROMART"] },
] as const

export type PoDestination = (typeof PO_DESTINATIONS)[number]["id"]
export type PoDocType = "PO" | "SO"

export function buildMirroredPath(parts: {
  year: number
  monthFolder: string
  dateFolder: string
  category: string
  destination: string
}): string[] {
  const segments = [SHAREPOINT_ROOT_FOLDER, String(parts.year), parts.monthFolder, parts.dateFolder, parts.category]
  if (parts.destination !== "MAIN") segments.push(parts.destination)
  return segments
}

export function formatMirroredPath(segments: string[]): string {
  return [SHAREPOINT_SITE_NAME, SHAREPOINT_LIBRARY_NAME, ...segments].join(" > ")
}

export const PO_UPLOAD_ACCEPT = ".pdf,.png,.jpg,.jpeg,.xlsx,.xls"
export const PO_UPLOAD_MIME = new Set([
  "application/pdf",
  "image/png",
  "image/jpeg",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
])
export const PO_UPLOAD_MAX_BYTES = 25 * 1024 * 1024

/** Extract lowercase file extension (defaults to .pdf). */
export function fileExtensionOf(fileName: string): string {
  const m = /(\.[a-zA-Z0-9]{1,8})$/.exec(fileName.trim())
  return m ? m[1].toLowerCase() : ".pdf"
}

/**
 * Standard SharePoint-safe filename format requested by BD:
 *   PO-<COMPANY NAME>-<DD.MM.YYYY>-0001.pdf
 * Uses dots for DD.MM.YYYY because "/" is forbidden in Windows/SharePoint filenames.
 */
export function buildStandardPoFileName(params: {
  docType: PoDocType
  companyName?: string | null
  poDateIso: string // YYYY-MM-DD
  runningNumber: number
  originalFileName: string
}): string {
  const prefix = params.docType === "SO" ? "SO" : "PO"
  const ext = fileExtensionOf(params.originalFileName)
  const fallbackStem = params.originalFileName.replace(/\.[^.]+$/, "")
  const rawCompany = (params.companyName || "").trim() || fallbackStem || "UNKNOWN"
  const cleanCompany = rawCompany
    .toUpperCase()
    .replace(/[\\/:*?"<>|#%]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s-]+|[\s-]+$/g, "")
    .slice(0, 60)
    .trim() || "UNKNOWN"

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(params.poDateIso.trim())
  const datePart = dateMatch ? `${dateMatch[3]}.${dateMatch[2]}.${dateMatch[1]}` : params.poDateIso.replace(/[\\/]/g, ".")
  const seq = String(Math.max(1, Math.floor(params.runningNumber || 1))).padStart(4, "0")
  return `${prefix}-${cleanCompany}-${datePart}-${seq}${ext}`
}

/** Replace the trailing -0001 sequence on a standard PO/SO filename with an authoritative server sequence. */
export function applyRunningNumberToFileName(fileName: string, runningNumber: number): string {
  const seq = String(Math.max(1, Math.floor(runningNumber || 1))).padStart(4, "0")
  const ext = fileExtensionOf(fileName)
  const stem = fileName.slice(0, fileName.length - ext.length)
  if (/-\d{4}$/.test(stem)) {
    return `${stem.replace(/-\d{4}$/, `-${seq}`)}${ext}`
  }
  return `${stem}-${seq}${ext}`
}

// ---------------------------------------------------------------------------------------------
// Expedite Delivery
// ---------------------------------------------------------------------------------------------

/** The three official SOD answers. SOD can pick nothing else. */
export const EXPEDITE_DECISIONS = [
  {
    id: "APPROVED",
    label: "Approved to expedite delivery",
    short: "Approved",
    tone: "green",
  },
  {
    id: "QC_HOLD",
    label: "Stock is on hold due to QC",
    short: "QC Hold",
    tone: "yellow",
  },
  {
    id: "PAYMENT_HOLD",
    label: "On hold due to payment - Please settle the payment first",
    short: "Payment Hold",
    tone: "red",
  },
] as const

export type ExpediteDecision = (typeof EXPEDITE_DECISIONS)[number]["id"]
export type ExpediteStatus = "PENDING" | ExpediteDecision | "CANCELLED"

export const EXPEDITE_LATE_HOURS = 72

export function expediteStatusLabel(status: string): string {
  if (status === "PENDING") return "Pending SOD Review"
  if (status === "CANCELLED") return "Cancelled by BD"
  return EXPEDITE_DECISIONS.find((d) => d.id === status)?.label ?? status
}

export function expediteStatusClass(status: string): string {
  switch (status) {
    case "APPROVED":
      return "border-emerald-200 bg-emerald-50 text-emerald-800"
    case "QC_HOLD":
      return "border-amber-200 bg-amber-50 text-amber-800"
    case "PAYMENT_HOLD":
      return "border-rose-200 bg-rose-50 text-rose-800"
    case "CANCELLED":
      return "border-slate-200 bg-slate-100 text-slate-500"
    default:
      return "border-sky-200 bg-sky-50 text-sky-800"
  }
}

/** A request is late when SOD has not answered 72 hours after it was submitted. */
export function isExpediteLate(status: string, createdAt: Date | string, now: Date = new Date()): boolean {
  if (status !== "PENDING") return false
  return now.getTime() - new Date(createdAt).getTime() > EXPEDITE_LATE_HOURS * 3600 * 1000
}

// ---------------------------------------------------------------------------------------------
// KPI & Performance
// ---------------------------------------------------------------------------------------------

export const KPI_PURPOSES = [
  { id: "SALES_ENGAGEMENT", label: "1. Sales Engagement", short: "Sales Engagement" },
  { id: "EVENT_ENGAGEMENT", label: "2. Event Engagement", short: "Event Engagement" },
  { id: "CAMPAIGN_APPROACH", label: "3. Campaign Approach", short: "Campaign Approach" },
  { id: "ADMINISTRATIVE", label: "4. Administrative", short: "Administrative" },
] as const

export type KpiPurpose = (typeof KPI_PURPOSES)[number]["id"]

export function kpiPurposeLabel(purpose: string): string {
  return KPI_PURPOSES.find((p) => p.id === purpose)?.short ?? purpose
}

export const KPI_NOTE_MAX = 500
export const KPI_ATTACHMENT_ACCEPT = ".pdf,.jpg,.jpeg,.png,.xlsx,.pptx"
export const KPI_ATTACHMENT_MIME = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
])
export const KPI_ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024
export const KPI_EVALUATOR_NAME = "En. Azman"
export const KPI_EVALUATOR_TITLE = "Evaluator / Head of Business Development Evaluation"

// ---------------------------------------------------------------------------------------------
// Master List
// ---------------------------------------------------------------------------------------------

export const MASTER_LIST_SHEET = "2026"
export const MASTER_LIST_YEAR = 2026

export const MASTER_LIST_SKUS = [
  { key: "425x24", label: "425ml x 24", qty: "qty425x24", price: "price425x24" },
  { key: "425x6", label: "425ml x 6", qty: "qty425x6", price: "price425x6" },
  { key: "800x12", label: "800ml x 12", qty: "qty800x12", price: "price800x12" },
  { key: "800x20", label: "800ml x 20", qty: "qty800x20", price: "price800x20" },
] as const

export type MasterListSkuKey = (typeof MASTER_LIST_SKUS)[number]["key"]

export function monthKeyLabel(monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number)
  if (!y || !m) return monthKey
  return `${ENGLISH_MONTH_NAMES[m - 1]}-${String(y).slice(2)}`
}

export function displayDate(isoDay?: string | null): string {
  if (!isoDay) return "—"
  const [y, m, d] = isoDay.slice(0, 10).split("-")
  return `${d}/${m}/${y}`
}

export type TrackerRowStatus = { label: string; className: string }

export function trackerRowStatus(r: { rowFlag: string | null; doNumber: string | null; soNumber: string | null }): TrackerRowStatus {
  if (r.rowFlag === "CANCEL") return { label: "Cancelled", className: "border-slate-200 bg-slate-100 text-slate-500" }
  if (r.doNumber) return { label: "Delivered with DO", className: "border-emerald-200 bg-emerald-50 text-emerald-700" }
  if (r.rowFlag === "HOLD") return { label: "On Hold", className: "border-amber-300 bg-amber-100 text-amber-900" }
  if (r.soNumber) return { label: "Pending Delivery", className: "border-amber-200 bg-amber-50 text-amber-800" }
  return { label: "Pending SO", className: "border-sky-200 bg-sky-50 text-sky-700" }
}
