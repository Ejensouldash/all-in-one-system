/**
 * Canonical Finished-Goods SKU & Bottle-Unit Math Helpers.
 *
 * Every finished-goods movement and live balance uses exact integer bottles (`totalBottles`)
 * as its canonical base unit so partial cartons / loose bottles (e.g. "15+18b", "77/2 BOTOL", "3b")
 * never suffer from floating-point rounding drift.
 */

export const WAREHOUSE_SKU_ORDER = ["p425_24", "p800_20", "p800_12", "p425_6"] as const
export type CanonicalWarehouseSku = (typeof WAREHOUSE_SKU_ORDER)[number]

export interface WarehouseSkuSpec {
  id: CanonicalWarehouseSku
  shortLabel: string
  displayLabel: string
  excelHeader: string
  bottlesPerCarton: number
  volumeMl: 425 | 800
}

export const WAREHOUSE_SKU_SPECS: Record<CanonicalWarehouseSku, WarehouseSkuSpec> = {
  p425_24: {
    id: "p425_24",
    shortLabel: "425x24",
    displayLabel: "425ml × 24",
    excelHeader: "425x24",
    bottlesPerCarton: 24,
    volumeMl: 425,
  },
  p800_20: {
    id: "p800_20",
    shortLabel: "800x20",
    displayLabel: "800ml × 20",
    excelHeader: "800x20",
    bottlesPerCarton: 20,
    volumeMl: 800,
  },
  p800_12: {
    id: "p800_12",
    shortLabel: "800x12",
    displayLabel: "800ml × 12",
    excelHeader: "800x12",
    bottlesPerCarton: 12,
    volumeMl: 800,
  },
  p425_6: {
    id: "p425_6",
    shortLabel: "425X6",
    displayLabel: "425ml × 6",
    excelHeader: "425X6",
    bottlesPerCarton: 6,
    volumeMl: 425,
  },
}

/** Normalize any SKU alias (e.g. "425x24", "425ml x 24", "p425_24") into canonical SKU key. */
export function normalizeWarehouseSku(raw: string | null | undefined): CanonicalWarehouseSku | null {
  const cleaned = String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "")
    .replace(/ml/g, "")
    .replace(/[×*]/g, "x")

  if (!cleaned) return null
  if (cleaned === "p425_24" || cleaned === "425x24" || cleaned === "425_24") return "p425_24"
  if (cleaned === "p800_20" || cleaned === "800x20" || cleaned === "800_20") return "p800_20"
  if (cleaned === "p800_12" || cleaned === "800x12" || cleaned === "800_12") return "p800_12"
  if (cleaned === "p425_6" || cleaned === "425x6" || cleaned === "425_6") return "p425_6"
  return null
}

/** Number of bottles inside 1 full carton for a given SKU. Falls back to 1 for unknown SKUs. */
export function getBottlesPerCarton(sku: string): number {
  const canonical = normalizeWarehouseSku(sku)
  if (canonical) return WAREHOUSE_SKU_SPECS[canonical].bottlesPerCarton
  const match = /^p(?:425|800)_(\d+)$/i.exec(sku.trim())
  if (match) {
    const parsed = Number(match[1])
    if (Number.isFinite(parsed) && parsed > 0) return parsed
  }
  return 1
}

export interface NormalizedStockQty {
  qtyCartons: number
  qtyLooseBottles: number
  totalBottles: number
  bottlesPerCarton: number
}

/** Convert (cartons, looseBottles) into canonical non-negative cartons + remainder bottles + totalBottles. */
export function toTotalBottles(sku: string, cartons: number, looseBottles = 0): NormalizedStockQty {
  const pack = getBottlesPerCarton(sku)
  const safeCartons = Number.isFinite(cartons) ? Math.trunc(cartons) : 0
  const safeLoose = Number.isFinite(looseBottles) ? Math.trunc(looseBottles) : 0
  const totalBottles = Math.max(0, safeCartons * pack + safeLoose)
  return fromTotalBottles(sku, totalBottles)
}

/** Convert an integer bottle count (positive, zero, or negative) into cartons + loose bottles. */
export function fromTotalBottles(sku: string, totalBottles: number): NormalizedStockQty {
  const pack = getBottlesPerCarton(sku)
  const safeTotal = Number.isFinite(totalBottles) ? Math.trunc(totalBottles) : 0
  const sign = safeTotal < 0 ? -1 : 1
  const absTotal = Math.abs(safeTotal)
  const qtyCartons = sign * Math.floor(absTotal / pack)
  const qtyLooseBottles = sign * (absTotal % pack)
  return {
    qtyCartons,
    qtyLooseBottles,
    totalBottles: safeTotal,
    bottlesPerCarton: pack,
  }
}

/** Human-readable stock quantity formatter (e.g. "15 ctn", "15 ctn + 18 btl", "3 btl", "0 ctn"). */
export function formatStockQty(
  sku: string,
  totalBottles: number,
  options?: { compact?: boolean; signed?: boolean }
): string {
  const safeTotal = Number.isFinite(totalBottles) ? Math.trunc(totalBottles) : 0
  if (safeTotal === 0) return options?.compact ? "0" : "0 ctn"

  const signPrefix = safeTotal < 0 ? "-" : options?.signed ? "+" : ""
  const { qtyCartons, qtyLooseBottles } = fromTotalBottles(sku, Math.abs(safeTotal))

  if (options?.compact) {
    if (qtyCartons > 0 && qtyLooseBottles > 0) return `${signPrefix}${qtyCartons}+${qtyLooseBottles}b`
    if (qtyCartons > 0) return `${signPrefix}${qtyCartons}`
    return `${signPrefix}${qtyLooseBottles}b`
  }

  if (qtyCartons > 0 && qtyLooseBottles > 0) {
    return `${signPrefix}${qtyCartons.toLocaleString("en-MY")} ctn + ${qtyLooseBottles} btl`
  }
  if (qtyCartons > 0) {
    return `${signPrefix}${qtyCartons.toLocaleString("en-MY")} ctn`
  }
  return `${signPrefix}${qtyLooseBottles} btl`
}

export interface ParsedExcelStockQty {
  qtyCartons: number
  qtyLooseBottles: number
  totalBottles: number
  rawText: string
  hasLooseBottles: boolean
  note?: string
}

/**
 * Parse warehouse Excel quantity cells including cartons + loose-bottle notations seen in real logs:
 *  - Plain integers: `45`, `120`
 *  - Loose bottles only: `3b`, `3 btl`, `3 BOTOL`, `18 BOTTLE`
 *  - Mixed cartons + bottles:
 *      `15+18b`, `45+3btl`, `23+7btl`, `15 ctn + 18 btl`
 *      `77/2 BOTOL`, `44/16 BOTOL`, `58/11 BOTOL`, `92 / 13 bottle`, `5 / 18 bottle`, `2/18 BOTTLE`
 *  - Also supports optional `statusCellHint` (e.g. OCT 26 rows where `3 BOTOL` / `18 BOTOL` was typed in STATUS col).
 */
export function parseExcelStockQuantity(
  rawCell: unknown,
  sku: CanonicalWarehouseSku,
  statusCellHint?: string
): ParsedExcelStockQty | null {
  const pack = WAREHOUSE_SKU_SPECS[sku].bottlesPerCarton
  const hint = String(statusCellHint || "").trim()

  if (typeof rawCell === "number") {
    if (!Number.isFinite(rawCell) || rawCell <= 0) return null
    const whole = Math.round(rawCell)
    // Check if statusCellHint says "3 BOTOL" / "18 BOTOL" alongside a carton cell or standalone
    const hintBottleMatch = /^(\d+)\s*(?:b|btl|botol|bottle|bottles)$/i.exec(hint)
    if (hintBottleMatch) {
      const hintBottles = Number(hintBottleMatch[1])
      // If numeric cell equals hintBottles, user typed the bottle qty in SKU col AND annotated "3 BOTOL" in STATUS col!
      if (whole === hintBottles) {
        const norm = toTotalBottles(sku, 0, hintBottles)
        return {
          ...norm,
          rawText: `${whole} (${hint})`,
          hasLooseBottles: norm.qtyLooseBottles > 0 || norm.qtyCartons === 0,
          note: `Parsed as ${hintBottles} loose bottles from STATUS annotation "${hint}"`,
        }
      }
    }
    const norm = toTotalBottles(sku, whole, 0)
    return {
      ...norm,
      rawText: String(whole),
      hasLooseBottles: false,
    }
  }

  const text = String(rawCell ?? "")
    .replace(/[\u200e\u200f\u202a-\u202e\ufeff]/g, "")
    .trim()
  if (!text) return null

  // 1. Plain integer string (possibly with commas)
  const plainInt = text.replace(/,/g, "")
  if (/^\d+(?:\.0+)?$/.test(plainInt)) {
    const whole = Math.round(Number(plainInt))
    if (whole <= 0) return null
    const hintBottleMatch = /^(\d+)\s*(?:b|btl|botol|bottle|bottles)$/i.exec(hint)
    if (hintBottleMatch && Number(hintBottleMatch[1]) === whole) {
      const norm = toTotalBottles(sku, 0, whole)
      return {
        ...norm,
        rawText: `${text} (${hint})`,
        hasLooseBottles: true,
        note: `Parsed as ${whole} loose bottles from STATUS annotation "${hint}"`,
      }
    }
    const norm = toTotalBottles(sku, whole, 0)
    return { ...norm, rawText: text, hasLooseBottles: false }
  }

  // 2. Mixed cartons + loose bottles: "15+18b", "45+3btl", "77/2 BOTOL", "92 / 13 bottle", "15 ctn 18 btl"
  const mixedMatch =
    /^(\d+)\s*(?:ctn|box|boxes|carton|cartons)?\s*(?:\+|\/|,|&|\band\b)\s*(\d+)\s*(?:b|btl|botol|bottle|bottles|pcs)?$/i.exec(
      text
    )
  if (mixedMatch) {
    const cartons = Number(mixedMatch[1])
    const loose = Number(mixedMatch[2])
    if (cartons >= 0 && loose >= 0 && cartons * pack + loose > 0) {
      const norm = toTotalBottles(sku, cartons, loose)
      return {
        ...norm,
        rawText: text,
        hasLooseBottles: true,
        note: `Parsed mixed quantity "${text}" -> ${formatStockQty(sku, norm.totalBottles)} (${norm.totalBottles} btl)`,
      }
    }
  }

  // 3. Loose bottles only: "3b", "18 BOTOL", "6 btl", "12 bottle"
  const looseOnlyMatch = /^(\d+)\s*(?:b|btl|botol|bottle|bottles)$/i.exec(text)
  if (looseOnlyMatch) {
    const loose = Number(looseOnlyMatch[1])
    if (loose > 0) {
      const norm = toTotalBottles(sku, 0, loose)
      return {
        ...norm,
        rawText: text,
        hasLooseBottles: true,
        note: `Parsed loose bottles "${text}" -> ${formatStockQty(sku, norm.totalBottles)} (${norm.totalBottles} btl)`,
      }
    }
  }

  // 4. Cartons with explicit unit suffix: "45 ctn", "12 box"
  const cartonsOnlyMatch = /^(\d+)\s*(?:ctn|box|boxes|carton|cartons)$/i.exec(text)
  if (cartonsOnlyMatch) {
    const cartons = Number(cartonsOnlyMatch[1])
    if (cartons > 0) {
      const norm = toTotalBottles(sku, cartons, 0)
      return {
        ...norm,
        rawText: text,
        hasLooseBottles: false,
      }
    }
  }

  return null
}
