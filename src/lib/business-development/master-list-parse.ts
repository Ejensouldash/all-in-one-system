// Reads tab "2026" of "SALES ORDERING & DELIVERED LIST" in the browser. The workbook is ~14 MB, far over
// the upload limit, so only the parsed rows of this one tab are sent to the server.
//
// Columns are found by their header text, not by position, so an inserted column does not shift data.
// The sheet's colour legend (row 1: CANCEL, HOLD; row 2: SELF PICKUP) is read from the legend cells
// themselves and compared with the fill on each row's customer / station cells, so a changed legend
// colour is picked up automatically.

import type * as XLSXType from "xlsx"

type XLSXLib = typeof XLSXType
type Sheet = XLSXType.WorkSheet
type Cell = XLSXType.CellObject & { s?: { fgColor?: { rgb?: string } } }

export type MasterListRowInput = {
  rowKey: string
  sheetRow: number
  monthKey: string
  poDate: string | null
  poNumber: string | null
  customerCode: string | null
  customerName: string
  stationName: string | null
  area: string | null
  agent: string | null
  state: string | null
  deliveryTo: string | null
  reqDelivery: string | null
  qty425x24: number
  price425x24: number | null
  qty425x6: number
  price425x6: number | null
  qty800x12: number
  price800x12: number | null
  qty800x20: number
  price800x20: number | null
  totalQty: number
  totalPrice: number | null
  soNumber: string | null
  soDate: string | null
  doNumber: string | null
  doDate: string | null
  deliveryDate: string | null
  deliveredQty: number
  invoiceNo: string | null
  method: "DELIVERY" | "PICKUP"
  rowFlag: "CANCEL" | "HOLD" | null
  remarks: string | null
}

export type MasterListParseResult = {
  rows: MasterListRowInput[]
  skipped: number
  warnings: string[]
}

const MONTHS: Record<string, number> = {
  JAN: 1, FEB: 2, MAR: 3, MAC: 3, APR: 4, MAY: 5, MEI: 5, JUN: 6, JUL: 7, JULAI: 7,
  AUG: 8, OGS: 8, SEP: 9, OCT: 10, OKT: 10, NOV: 11, DEC: 12, DIS: 12,
}

const pad = (n: number) => String(n).padStart(2, "0")

function text(cell?: Cell): string {
  if (!cell || cell.t === "e" || cell.v == null) return ""
  if (cell.t === "d" && cell.v instanceof Date) return dayKey(cell.v) || ""
  return String(cell.w ?? cell.v).replace(/\s+/g, " ").trim()
}

function orNull(value: string): string | null {
  const v = value.trim()
  return v && v !== "-" && v !== "0" && !/^#N\/?A$/i.test(v) ? v : null
}

function dayKey(d: Date): string | null {
  if (Number.isNaN(d.getTime())) return null
  // SheetJS builds dates in the browser's local zone; read them back the same way.
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

/** Date cells as real dates; typed text as d/m/yyyy (the sheet's own convention). */
function dateOf(cell?: Cell): string | null {
  if (!cell || cell.t === "e" || cell.v == null || cell.v === "") return null
  if (cell.v instanceof Date) return dayKey(cell.v)
  if (typeof cell.v === "number" && cell.v > 30000 && cell.v < 80000) {
    return dayKey(new Date(Math.round((cell.v - 25569) * 86400 * 1000) + new Date().getTimezoneOffset() * 60000))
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

function numberOf(cell?: Cell): number {
  if (!cell || cell.t === "e" || cell.v == null) return 0
  if (typeof cell.v === "number") return cell.v
  const n = Number(String(cell.v).replace(/RM|,|\s/gi, ""))
  return Number.isFinite(n) ? n : 0
}

function fillOf(cell?: Cell): string {
  return cell?.s?.fgColor?.rgb?.toUpperCase() || ""
}

/** "Jan-26", "JAN 2026", or a real date cell → "2026-01". */
function monthKeyOf(cell: Cell | undefined, poDate: string | null, year: number): string | null {
  if (cell?.v instanceof Date) return dayKey(cell.v)?.slice(0, 7) || null
  const raw = text(cell).toUpperCase()
  const m = /^([A-Z]+)[\s-]*(\d{2,4})?$/.exec(raw)
  if (m && MONTHS[m[1]]) {
    const y = m[2] ? (m[2].length === 2 ? 2000 + Number(m[2]) : Number(m[2])) : year
    return `${y}-${pad(MONTHS[m[1]])}`
  }
  return poDate ? poDate.slice(0, 7) : null
}

const PICKUP_TEXT = /SELF[\s-]*PICK[\s-]*UP|\bPICK[\s-]*UP\b/i

export function parseMasterListSheet(XLSX: XLSXLib, ws: Sheet, year: number): MasterListParseResult {
  const warnings: string[] = []
  const ref = ws["!ref"]
  if (!ref) return { rows: [], skipped: 0, warnings: ["The 2026 tab is empty."] }
  const range = XLSX.utils.decode_range(ref)
  const at = (r: number, c: number) => ws[XLSX.utils.encode_cell({ r, c })] as Cell | undefined

  // Header row: the first row in the top 15 that has both PO NO and CUSTOMER NAME.
  let headerRow = -1
  const headers: string[] = []
  for (let r = range.s.r; r <= Math.min(range.e.r, range.s.r + 15) && headerRow < 0; r++) {
    const labels: string[] = []
    for (let c = range.s.c; c <= range.e.c; c++) labels[c] = text(at(r, c)).toUpperCase()
    if (labels.includes("PO NO") && labels.includes("CUSTOMER NAME")) {
      headerRow = r
      headers.push(...labels)
    }
  }
  if (headerRow < 0) {
    return { rows: [], skipped: 0, warnings: ["Could not find the header row (PO NO / CUSTOMER NAME)."] }
  }

  const find = (label: string, after = -1) => {
    for (let c = after + 1; c < headers.length; c++) if ((headers[c] || "").replace(/\.$/, "") === label) return c
    return -1
  }
  const col = {
    month: find("MONTH"),
    poDate: find("PO DATE"),
    poNo: find("PO NO"),
    custCode: find("CUSTOMER CODE"),
    custName: find("CUSTOMER NAME"),
    station: find("STATION NAME"),
    area: find("AREA"),
    agent: find("AGENT"),
    region: find("REGION"),
    deliveryTo: find("DELIVERY TO"),
    altDeliveryTo: find("ALTERNATE DELIVERY TO"),
    reqDelivery: find("REQ DELIVERY DATE"),
    q425x24: find("425X24"),
    q425x6: find("425X6"),
    q800x12: find("800X12"),
    q800x20: find("800X20"),
    total: find("TOTAL"),
    totalPrice: find("TOTAL PRICE"),
    soNo: find("SO NO"),
    soDate: find("SO DATE"),
    remarks: find("REMARKS"),
    doNo: find("DO NUMBER"),
    doDate: find("DO DATE"),
    deliveryDate: find("DELIVERY DATE"),
    invoiceNo: find("INVOICE NO"),
  }
  const deliveredTotal = col.deliveryDate >= 0 ? find("TOTAL", col.deliveryDate) : -1
  const missing = Object.entries(col)
    .filter(([key, idx]) => idx < 0 && ["poDate", "poNo", "custName", "soNo", "doNo"].includes(key))
    .map(([key]) => key)
  if (missing.length) warnings.push(`Columns not found: ${missing.join(", ")}`)

  // Colour legend above the header.
  const cancelFill = col.station >= 0 ? fillOf(at(range.s.r, col.station)) : ""
  const pickupFill = col.station >= 0 ? fillOf(at(range.s.r + 1, col.station)) : ""
  const holdFill = col.reqDelivery >= 0 ? fillOf(at(range.s.r, col.reqDelivery)) : ""
  // Typed dates are often read with day and month swapped and the wrong year ("6/1/25" stored as
  // 1 Jun 2025 for 6 Jan 2026). A date far from the PO date is repaired by trying the swapped day/month
  // and the PO's year, keeping the candidate closest to the PO; if none is close, the date is dropped and
  // the row counts in its PO month.
  const plausible = (day: string | null, poDate: string | null) => {
    if (!day || !poDate) return day
    const po = Date.parse(poDate)
    const within = (iso: string) => {
      const diff = (Date.parse(iso) - po) / 86_400_000
      return diff >= -90 && diff <= 180 ? Math.abs(diff) : null
    }
    if (within(day) !== null) return day
    const [y, m, d] = day.split("-").map(Number)
    const poYear = Number(poDate.slice(0, 4))
    let best: { iso: string; distance: number } | null = null
    for (const year of [y, poYear, poYear + 1, poYear - 1]) {
      for (const [month, date] of [[m, d], [d, m]]) {
        if (month < 1 || month > 12) continue
        const iso = `${year}-${pad(month)}-${pad(date)}`
        if (Number.isNaN(Date.parse(iso))) continue
        const distance = within(iso)
        if (distance !== null && (!best || distance < best.distance)) best = { iso, distance }
      }
    }
    return best?.iso ?? null
  }

  const rows: MasterListRowInput[] = []
  const seen = new Map<string, number>()
  let skipped = 0

  for (let r = headerRow + 1; r <= range.e.r; r++) {
    const get = (c: number) => (c >= 0 ? at(r, c) : undefined)
    const customerName = text(get(col.custName))
    if (!customerName || customerName === "0" || /^#N\/?A$/i.test(customerName)) {
      if (text(get(col.poNo))) skipped++
      continue
    }

    const poDate = dateOf(get(col.poDate))
    const monthKey = monthKeyOf(get(col.month), poDate, year)
    if (!monthKey) {
      skipped++
      continue
    }

    const price = (qtyCol: number) => {
      const n = numberOf(get(qtyCol >= 0 ? qtyCol + 1 : -1))
      return n > 0 ? n : null
    }
    const deliveryTo = orNull(text(get(col.deliveryTo)))
    const altDeliveryTo = orNull(text(get(col.altDeliveryTo)))
    const remarks = orNull(text(get(col.remarks)))
    const reqDelivery = orNull(text(get(col.reqDelivery)))

    const stationFill = fillOf(get(col.station)) || fillOf(get(col.custName))
    const isPickup =
      (pickupFill !== "" && stationFill === pickupFill) ||
      [deliveryTo, altDeliveryTo, remarks, reqDelivery].some((v) => v && PICKUP_TEXT.test(v))
    let rowFlag: MasterListRowInput["rowFlag"] = null
    if (cancelFill !== "" && stationFill === cancelFill) rowFlag = "CANCEL"
    else if (holdFill !== "" && stationFill === holdFill) rowFlag = "HOLD"

    const poNumber = orNull(text(get(col.poNo)))
    const customerCode = orNull(text(get(col.custCode)))
    const stationName = orNull(text(get(col.station)))

    // Same row, same key on the next import: the identity columns, plus how many identical rows came
    // before it. SO, DO and quantities are left out because they are filled in over time.
    const identity = [monthKey, poDate || "", poNumber || "", customerCode || customerName, stationName || ""]
      .join("|")
      .toUpperCase()
    const occurrence = (seen.get(identity) || 0) + 1
    seen.set(identity, occurrence)

    rows.push({
      rowKey: `${identity}#${occurrence}`,
      sheetRow: r + 1,
      monthKey,
      poDate,
      poNumber,
      customerCode,
      customerName,
      stationName,
      area: orNull(text(get(col.area))),
      agent: orNull(text(get(col.agent))),
      state: orNull(text(get(col.region))),
      deliveryTo: [deliveryTo, altDeliveryTo].filter(Boolean).join(" / ") || null,
      reqDelivery,
      qty425x24: numberOf(get(col.q425x24)),
      price425x24: price(col.q425x24),
      qty425x6: numberOf(get(col.q425x6)),
      price425x6: price(col.q425x6),
      qty800x12: numberOf(get(col.q800x12)),
      price800x12: price(col.q800x12),
      qty800x20: numberOf(get(col.q800x20)),
      price800x20: price(col.q800x20),
      totalQty: numberOf(get(col.total)),
      totalPrice: numberOf(get(col.totalPrice)) || null,
      soNumber: orNull(text(get(col.soNo))),
      soDate: plausible(dateOf(get(col.soDate)), poDate),
      doNumber: orNull(text(get(col.doNo))),
      doDate: plausible(dateOf(get(col.doDate)), poDate),
      deliveryDate: plausible(dateOf(get(col.deliveryDate)), poDate),
      deliveredQty: numberOf(get(deliveredTotal)),
      invoiceNo: orNull(text(get(col.invoiceNo))),
      method: isPickup ? "PICKUP" : "DELIVERY",
      rowFlag,
      remarks,
    })
  }

  return { rows, skipped, warnings }
}
