/**
 * SKU catalogue for the Daily Raw Material (Warehouse) form — SGMP/15/DRM (W).
 *
 * Includes the 10 core SGMP/15 SKUs plus the 6 additional packaging/consumable categories
 * recorded in the Transfer In form so every manual raw-material Transfer In can sync cleanly
 * into Daily Raw Material (Warehouse).
 */

export type RawMaterialUnit = "BAG" | "BOX" | "PCS" | "ROLL"

export type RawMaterialSku = {
  /** Catalogue key, unique per (category, mult) pair. */
  key: string
  /** Section heading on the paper form. */
  section: string
  /** Label shown in the SKU dropdown. */
  label: string
  /** Transfer In category — matches TransferInItem.category. */
  category: string
  mult: number
  unit: RawMaterialUnit
}

/** In SGMP-15 order: bottles, boxes, labels, cap — followed by packaging & consumables. */
export const RAW_MATERIAL_SKUS: RawMaterialSku[] = [
  { key: "BOTTLE 425ml X181", section: "BOTTLES 425 ML", label: "BOTTLE 425ml X181", category: "BOTTLE 425ml", mult: 181, unit: "BAG" },
  { key: "BOTTLE 425ml X162", section: "BOTTLES 425 ML", label: "BOTTLE 425ml X162", category: "BOTTLE 425ml", mult: 162, unit: "BAG" },
  { key: "BOTTLE 800ml X225", section: "BOTTLES 800 ML", label: "BOTTLE 800ml X225", category: "BOTTLE 800ml", mult: 225, unit: "BOX" },
  { key: "BOX 425x6", section: "BOX 425 ML", label: "BOX 425ml x 6", category: "BOX 425x6", mult: 1, unit: "PCS" },
  { key: "BOX 425x24", section: "BOX 425 ML", label: "BOX 425ml x 24", category: "BOX 425x24", mult: 1, unit: "PCS" },
  { key: "BOX 800x12", section: "BOX 800 ML", label: "BOX 800ml x 12", category: "BOX 800x12", mult: 1, unit: "PCS" },
  { key: "BOX 800x20", section: "BOX 800 ML", label: "BOX 800ml x 20", category: "BOX 800x20", mult: 1, unit: "PCS" },
  // 425 and 800 labels share one Transfer In category. The size lives in the batch number
  // (4STDF-130526 vs 8-STDF-130526), which is how the daily report already tells them apart.
  { key: "LABEL 425ml", section: "LABEL 425 ML", label: "LABEL 425ml", category: "LABEL", mult: 1, unit: "ROLL" },
  { key: "LABEL 800ml", section: "LABEL 800 ML", label: "LABEL 800ml", category: "LABEL", mult: 1, unit: "ROLL" },
  { key: "CAP", section: "CAP", label: "CAP", category: "CAP", mult: 4000, unit: "BOX" },
  // Additional Transfer In raw-material / packaging categories
  { key: "CARTON/BOX - CAP", section: "PACKAGING & CONSUMABLES", label: "CARTON/BOX - CAP", category: "CARTON/BOX - CAP", mult: 15, unit: "PCS" },
  { key: "WRAPPING - HAND", section: "PACKAGING & CONSUMABLES", label: "WRAPPING - HAND", category: "WRAPPING - HAND", mult: 6, unit: "ROLL" },
  { key: "WRAPPING - MACHINE", section: "PACKAGING & CONSUMABLES", label: "WRAPPING - MACHINE", category: "WRAPPING - MACHINE", mult: 1, unit: "ROLL" },
  { key: "TAPE - OPP", section: "PACKAGING & CONSUMABLES", label: "TAPE - OPP", category: "TAPE - OPP", mult: 96, unit: "ROLL" },
  { key: "TAPE - MACHINE", section: "PACKAGING & CONSUMABLES", label: "TAPE - MACHINE", category: "TAPE - MACHINE", mult: 6, unit: "ROLL" },
  { key: "MACHINE STRETCH FILM", section: "PACKAGING & CONSUMABLES", label: "MACHINE STRETCH FILM", category: "MACHINE STRETCH FILM", mult: 1, unit: "ROLL" },
]

/** Section order for grouped display, matching the paper form. */
export const RAW_MATERIAL_SECTIONS = [
  "BOTTLES 425 ML",
  "BOX 425 ML",
  "LABEL 425 ML",
  "BOTTLES 800 ML",
  "BOX 800 ML",
  "LABEL 800 ML",
  "CAP",
  "PACKAGING & CONSUMABLES",
] as const

const BY_KEY = new Map(RAW_MATERIAL_SKUS.map(s => [s.key, s]))

export function findSku(key: string): RawMaterialSku | undefined {
  return BY_KEY.get(key)
}

export function sectionRank(section: string): number {
  const i = (RAW_MATERIAL_SECTIONS as readonly string[]).indexOf(section)
  return i === -1 ? RAW_MATERIAL_SECTIONS.length : i
}

export function skuRank(key: string): number {
  const i = RAW_MATERIAL_SKUS.findIndex(s => s.key === key)
  return i === -1 ? RAW_MATERIAL_SKUS.length : i
}

/** Pieces implied by a quantity in the SKU's own counting unit. */
export function toPieces(sku: RawMaterialSku, qty: number): number {
  return Math.round(qty * sku.mult)
}

/**
 * Resolves a TransferInItem (category, mult, batchNo) into the matching RawMaterialSku.
 * Returns null for finished-goods Production Handover items (e.g. `p800_20`, `p425_24`).
 */
export function resolveRawMaterialSkuFromTransferItem(
  category: string,
  mult: number,
  batchNo: string
): RawMaterialSku | null {
  const catRaw = (category || "").trim()
  if (!catRaw) return null
  const catUpper = catRaw.toUpperCase()

  // Exclude finished-goods handover categories (p800_20, p425_24, etc.)
  if (/^P\d+_/.test(catUpper)) return null

  // LABEL disambiguation: batch prefix starting with "8" -> LABEL 800ml, otherwise LABEL 425ml
  if (catUpper === "LABEL") {
    const cleanBatch = (batchNo || "").trim().toUpperCase()
    const key = cleanBatch.startsWith("8") ? "LABEL 800ml" : "LABEL 425ml"
    return BY_KEY.get(key) ?? null
  }

  // CAP can carry a custom weighed multiplier in Transfer In
  if (catUpper === "CAP") {
    return BY_KEY.get("CAP") ?? null
  }

  // Exact (category, mult) match first (distinguishes BOTTLE 425ml X181 vs X162)
  const exact = RAW_MATERIAL_SKUS.find(
    s => s.category.toUpperCase() === catUpper && s.mult === Number(mult)
  )
  if (exact) return exact

  // Category-only fallback (e.g. BOTTLE 425ml with unusual mult, or other single-mult categories)
  if (catUpper === "BOTTLE 425ML") {
    return BY_KEY.get(Number(mult) === 162 ? "BOTTLE 425ml X162" : "BOTTLE 425ml X181") ?? null
  }
  if (catUpper === "BOTTLE 800ML") {
    return BY_KEY.get("BOTTLE 800ml X225") ?? null
  }

  return RAW_MATERIAL_SKUS.find(s => s.category.toUpperCase() === catUpper) ?? null
}
