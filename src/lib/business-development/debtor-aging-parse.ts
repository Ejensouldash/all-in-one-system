// Reads the weekly "DEBTORS AGING" workbook (Sage export) in the browser; the file is ~14 MB, so only
// the parsed rows of one tab are sent to the server.
//
// Every week gets its own tab named after the statement date ("10.12.2026"). The live week has a GREEN
// tab colour and older weeks are RED; the colour is read from each sheet's <tabColor> in the file itself.
// Columns are found by their header text, not by position. The sheet's own total row uses SUBTOTAL(),
// which only counts the rows left visible by a filter, so totals are always recomputed from the rows.

import type * as XLSXType from "xlsx"
import { parseTermDays, statementDateFromTab, type DebtorRowInput } from "./debtor-aging-shared"

type XLSXLib = typeof XLSXType
type Sheet = XLSXType.WorkSheet
type Cell = XLSXType.CellObject

export type AgingTabColor = "GREEN" | "RED" | "OTHER" | "NONE"

export type AgingTab = {
  name: string
  color: AgingTabColor
  rgb: string | null
  hidden: boolean
  statementDate: string | null
}

export type DebtorParseResult = {
  rows: DebtorRowInput[]
  skipped: number
  duplicates: string[]
  bucketMismatches: string[]
  warnings: string[]
}

function classifyRgb(rgb: string | null): AgingTabColor {
  if (!rgb) return "NONE"
  const hex = rgb.replace(/^#/, "").slice(-6)
  if (!/^[0-9a-f]{6}$/i.test(hex)) return "OTHER"
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  if (g > r + 30 && g > b + 30) return "GREEN"
  if (r > g + 80 && r > b + 80) return "RED"
  return "OTHER"
}

const decoder = typeof TextDecoder !== "undefined" ? new TextDecoder("utf-8") : null
function utf8(content: unknown, maxBytes?: number): string {
  if (!content) return ""
  const bytes = content instanceof Uint8Array ? content : new Uint8Array(content as ArrayBuffer)
  const part = maxBytes ? bytes.subarray(0, maxBytes) : bytes
  if (decoder) return decoder.decode(part)
  let s = ""
  for (let i = 0; i < part.length; i++) s += String.fromCharCode(part[i])
  return s
}

const attr = (tag: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1] ?? null

function applyTint(hex: string, tint: number): string {
  if (!Number.isFinite(tint) || tint === 0) return hex
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)))
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  const adj = (c: number) => (tint < 0 ? c * (1 + tint) : c + (255 - c) * tint)
  return [adj(r), adj(g), adj(b)].map((c) => clamp(c).toString(16).padStart(2, "0")).join("").toUpperCase()
}

/** Standard OOXML clrScheme slot order for theme="0".."11". */
const THEME_SLOTS = [
  "lt1",
  "dk1",
  "lt2",
  "dk2",
  "accent1",
  "accent2",
  "accent3",
  "accent4",
  "accent5",
  "accent6",
  "hlink",
  "folHlink",
] as const

function parseThemeColors(themeXml: string): string[] {
  if (!themeXml) return []
  const scheme = /<a:clrScheme\b[^>]*>([\s\S]*?)<\/a:clrScheme>/.exec(themeXml)?.[1] || ""
  if (!scheme) return []
  return THEME_SLOTS.map((slot) => {
    const block = new RegExp(`<a:${slot}\\b[^>]*>([\\s\\S]*?)<\\/a:${slot}>`).exec(scheme)?.[1] || ""
    const srgb = /<a:srgbClr\b[^>]*\bval="([0-9a-fA-F]{6})"/.exec(block)?.[1]
    if (srgb) return srgb.toUpperCase()
    const sys = /<a:sysClr\b[^>]*\blastClr="([0-9a-fA-F]{6})"/.exec(block)?.[1]
    return sys ? sys.toUpperCase() : ""
  })
}

/** Lists every tab with its colour, read straight from the .xlsx package (supports RGB and Theme colours). */
export function listAgingTabs(XLSX: XLSXLib, data: ArrayBuffer | Uint8Array): AgingTab[] {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  const zip = XLSX.CFB.read(bytes, { type: "buffer" })
  const file = (path: string) => XLSX.CFB.find(zip, path.startsWith("/") ? path : `/${path}`)

  const workbookXml = utf8(file("xl/workbook.xml")?.content)
  const relsXml = utf8(file("xl/_rels/workbook.xml.rels")?.content)
  const themeColors = parseThemeColors(utf8(file("xl/theme/theme1.xml")?.content))
  if (!workbookXml) return []

  const targets = new Map<string, string>()
  for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id")
    const target = attr(m[0], "Target")
    if (id && target) targets.set(id, target.replace(/^\/?xl\//, "").replace(/^\//, ""))
  }

  const tabs: AgingTab[] = []
  for (const m of workbookXml.matchAll(/<sheet\b[^>]*\/?>/g)) {
    const tag = m[0]
    const name = (attr(tag, "name") || "").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    const rid = attr(tag, "r:id")
    const state = attr(tag, "state")
    const target = rid ? targets.get(rid) : undefined
    let rgb: string | null = null
    let color: AgingTabColor = "NONE"
    if (target) {
      // <sheetPr> is at the very start of the sheet XML; no need to decode megabytes of cells.
      const head = utf8(file(`xl/${target}`)?.content, 4096)
      const sheetPr = /<sheetPr\b[^>]*?(?:\/>|>[\s\S]*?<\/sheetPr>)/.exec(head)?.[0] || ""
      const tabColor = /<tabColor\b[^>]*\/?>/.exec(sheetPr)?.[0]
      if (tabColor) {
        const rawRgb = attr(tabColor, "rgb")
        if (rawRgb) {
          rgb = rawRgb
          color = classifyRgb(rawRgb)
        } else {
          const themeIdx = attr(tabColor, "theme")
          const tint = Number(attr(tabColor, "tint") ?? "0")
          const baseHex = themeIdx != null ? themeColors[Number(themeIdx)] : ""
          if (baseHex) {
            const resolved = applyTint(baseHex, tint)
            rgb = `FF${resolved}`
            color = classifyRgb(resolved)
          } else {
            color = "OTHER"
          }
        }
      }
    }
    tabs.push({
      name,
      color,
      rgb,
      hidden: state === "hidden" || state === "veryHidden",
      statementDate: statementDateFromTab(name),
    })
  }
  return tabs
}

/** Red tabs are expired previous weeks and must be skipped on upload. */
export function isExpiredRedTab(tab: AgingTab): boolean {
  return tab.color === "RED"
}

/** The week to import: the one visible green tab. Null when there is none or more than one. */
export function pickGreenTab(tabs: AgingTab[]): AgingTab | null {
  const green = tabs.filter((t) => t.color === "GREEN" && !t.hidden)
  return green.length === 1 ? green[0] : null
}

// ---------------------------------------------------------------------------------------------

const pad = (n: number) => String(n).padStart(2, "0")

function text(cell?: Cell): string {
  if (!cell || cell.t === "e" || cell.v == null) return ""
  if (cell.v instanceof Date) return dayKey(cell.v) || ""
  return String(cell.v).replace(/\s+/g, " ").trim()
}

function orNull(value: string): string | null {
  const v = value.trim()
  return v && v !== "-" && v.toLowerCase() !== "null" && !/^#N\/?A$/i.test(v) ? v : null
}

function dayKey(d: Date): string | null {
  if (Number.isNaN(d.getTime())) return null
  // SheetJS builds dates in the reader's local zone; read them back the same way.
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Real date cells, Excel serials, or typed dd/mm/yyyy. "/  /" (Sage's empty date) → null. */
function dateOf(cell?: Cell): string | null {
  if (!cell || cell.t === "e" || cell.v == null || cell.v === "") return null
  if (cell.v instanceof Date) return dayKey(cell.v)
  if (typeof cell.v === "number") {
    if (cell.v < 30000 || cell.v > 80000) return null
    const ms = Math.round((cell.v - 25569) * 86400 * 1000)
    const d = new Date(ms)
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  }
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(String(cell.v).trim())
  if (!m) return null
  const day = Number(m[1])
  const month = Number(m[2])
  let year = Number(m[3])
  if (year < 100) year += 2000
  if (month < 1 || month > 12 || day < 1 || day > 31) return null
  return `${year}-${pad(month)}-${pad(day)}`
}

/** Sage prints zero as "          -". */
function numberOf(cell?: Cell): number {
  if (!cell || cell.t === "e" || cell.v == null) return 0
  if (typeof cell.v === "number") return Number.isFinite(cell.v) ? cell.v : 0
  const raw = String(cell.v).replace(/RM|,|\s/gi, "")
  if (!raw || raw === "-") return 0
  const negative = /^\(.*\)$/.test(raw)
  const n = Number(raw.replace(/[()]/g, ""))
  return Number.isFinite(n) ? (negative ? -n : n) : 0
}

const round2 = (n: number) => Math.round(n * 100) / 100
const label = (s: string) => s.toUpperCase().replace(/[\s.]+/g, " ").trim()
const tidy = (s: string | null) => (s ? s.replace(/\s+/g, " ").trim().toUpperCase() : null)

export function parseAgingSheet(XLSX: XLSXLib, ws: Sheet): DebtorParseResult {
  const warnings: string[] = []
  const empty = (w: string): DebtorParseResult => ({ rows: [], skipped: 0, duplicates: [], bucketMismatches: [], warnings: [w] })
  const ref = ws["!ref"]
  if (!ref) return empty("The tab is empty.")
  const range = XLSX.utils.decode_range(ref)
  const at = (r: number, c: number) => ws[XLSX.utils.encode_cell({ r, c })] as Cell | undefined

  // Header row: the first row in the top 10 with both a customer number and a Balance column.
  let headerRow = -1
  let headers: string[] = []
  for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 10) && headerRow < 0; r++) {
    const labels: string[] = []
    for (let c = range.s.c; c <= range.e.c; c++) labels[c] = label(text(at(r, c)))
    if (labels.some((l) => l === "CUST NO" || l === "CUSTOMER CODE") && labels.includes("BALANCE")) {
      headerRow = r
      headers = labels
    }
  }
  if (headerRow < 0) return empty("Could not find the header row (Cust.No. / Balance).")

  const find = (...names: string[]) => {
    for (const n of names) {
      const i = headers.indexOf(n)
      if (i >= 0) return i
    }
    return -1
  }
  const col = {
    code: find("CUST NO", "CUSTOMER CODE"),
    name: find("NAME"),
    outlet: find("NAME(2)", "NAME (2)", "NAME2"),
    // The raw Sage export names the buckets by month ("1 Mth" … "5 Mths+").
    d150: find("150 DAYS", "5 MTHS+", "5 MTHS"),
    d120: find("120 DAYS", "4 MTHS"),
    d90: find("90 DAYS", "3 MTHS"),
    d60: find("60 DAYS", "2 MTHS"),
    d30: find("30 DAYS", "1 MTH", "1 MTHS"),
    current: find("CURRENT"),
    balance: find("BALANCE"),
    pdc: find("P D C", "PDC"),
    mtdPay: find("MTD-PAY", "MTD PAY"),
    mtdSales: find("MTD-SALES", "MTD SALES"),
    ytdSales: find("YTD-SALES", "YTD SALES"),
    phone: find("TELEPHONE", "PHONE"),
    lastPay: find("LAST PAY"),
    crLimit: find("CR-LIMIT", "CREDIT LIMIT"),
    term: find("TERM"),
    area: find("AREA"),
    agent: find("AGENT"),
    region: find("REGION"),
    region2: find("REGION2"),
  }
  const required = ["code", "name", "balance", "current", "d30", "d60", "d90"] as const
  const missing = required.filter((k) => col[k] < 0)
  if (missing.length) return empty(`Columns not found: ${missing.join(", ")}`)
  for (const k of ["d120", "d150", "term", "area", "mtdPay"] as const) {
    if (col[k] < 0) warnings.push(`Column not found: ${k} (left empty).`)
  }

  const rows: DebtorRowInput[] = []
  const seen = new Set<string>()
  const duplicates: string[] = []
  const bucketMismatches: string[] = []
  let skipped = 0

  for (let r = headerRow + 1; r <= range.e.r; r++) {
    const get = (c: number) => (c >= 0 ? at(r, c) : undefined)
    const code = text(get(col.code)).toUpperCase()
    const name = text(get(col.name))
    if (!code) {
      // The SUBTOTAL row at the bottom has numbers and no code.
      if (name) skipped++
      continue
    }
    if (seen.has(code)) {
      duplicates.push(code)
      continue
    }
    seen.add(code)

    const row: DebtorRowInput = {
      customerCode: code,
      name: name || code,
      outletName: orNull(text(get(col.outlet))),
      current: round2(numberOf(get(col.current))),
      d30: round2(numberOf(get(col.d30))),
      d60: round2(numberOf(get(col.d60))),
      d90: round2(numberOf(get(col.d90))),
      d120: round2(numberOf(get(col.d120))),
      d150: round2(numberOf(get(col.d150))),
      balance: round2(numberOf(get(col.balance))),
      pdc: round2(numberOf(get(col.pdc))),
      mtdPay: round2(numberOf(get(col.mtdPay))),
      mtdSales: round2(numberOf(get(col.mtdSales))),
      ytdSales: round2(numberOf(get(col.ytdSales))),
      phone: orNull(text(get(col.phone))),
      lastPayDate: dateOf(get(col.lastPay)),
      creditLimitRaw: numberOf(get(col.crLimit)) > 0 ? round2(numberOf(get(col.crLimit))) : null,
      termRaw: orNull(text(get(col.term))),
      termDays: parseTermDays(text(get(col.term))),
      area: tidy(orNull(text(get(col.area)))),
      agent: tidy(orNull(text(get(col.agent)))),
      region: tidy(orNull(text(get(col.region)))),
      region2: tidy(orNull(text(get(col.region2)))),
    }
    const bucketSum = row.current + row.d30 + row.d60 + row.d90 + row.d120 + row.d150
    if (Math.abs(bucketSum - row.balance) > 0.05) bucketMismatches.push(code)
    rows.push(row)
  }

  if (duplicates.length) warnings.push(`${duplicates.length} duplicate customer code(s) skipped: ${duplicates.slice(0, 5).join(", ")}`)
  if (bucketMismatches.length) {
    warnings.push(`${bucketMismatches.length} row(s) where the aging buckets do not add up to Balance: ${bucketMismatches.slice(0, 5).join(", ")}`)
  }
  return { rows, skipped, duplicates, bucketMismatches, warnings }
}
