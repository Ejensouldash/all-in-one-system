/**
 * Pure client/server helpers for marketing merchandise design visuals,
 * smart variant matching, cover image resolution, and design auto-suggestions.
 */

export interface MarketingItemDesignDTO {
  id: string
  itemId: string
  name: string
  description?: string | null
  imageUrl: string
  galleryUrls?: unknown
  matchKey?: string | null
  variantIds?: string[]
  sortOrder?: number
  createdAt?: Date | string
  updatedAt?: Date | string
}

export interface VariantLike {
  id: string
  variantName: string
  attributes?: unknown
  quantity: number
  imageUrl?: string | null
}

export interface SuggestedDesignGroup {
  label: string
  matchKey: string
  variantCount: number
  totalStock: number
  alreadyCreated: boolean
}

const SIZE_ATTRIBUTE_NAME_REGEX = /^(size|saiz|dimension|dimensions|weight|berat)$/i
const SIZE_TOKEN_REGEX =
  /^(xxxs|xxs|xs|s|m|l|xl|xxl|xxxl|[2-9]xl|free\s*size|one\s*size|os|kids?|\d{2,3})$/i

/**
 * Safely parses `galleryUrls` JSON (or string array) into a clean, deduplicated string array.
 */
export function normalizeGalleryUrls(raw: unknown): string[] {
  let list: unknown[] = []
  if (Array.isArray(raw)) {
    list = raw
  } else if (typeof raw === "string") {
    const trimmed = raw.trim()
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) list = parsed
      } catch {
        list = []
      }
    } else if (trimmed) {
      list = [trimmed]
    }
  }

  const seen = new Set<string>()
  const result: string[] = []
  for (const entry of list) {
    if (typeof entry !== "string") continue
    const clean = entry.trim()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    result.push(clean)
  }
  return result
}

/**
 * Returns all ordered, deduplicated image URLs for a design (`[cover, ...gallery]`).
 */
export function getDesignImages(
  design: Pick<MarketingItemDesignDTO, "imageUrl" | "galleryUrls">
): string[] {
  const seen = new Set<string>()
  const images: string[] = []

  const cover = typeof design.imageUrl === "string" ? design.imageUrl.trim() : ""
  if (cover) {
    seen.add(cover)
    images.push(cover)
  }

  for (const url of normalizeGalleryUrls(design.galleryUrls)) {
    if (!seen.has(url)) {
      seen.add(url)
      images.push(url)
    }
  }

  return images
}

/**
 * Splits a variant display name (e.g. "2XL / Hijau" or "M - Black") into trimmed tokens.
 */
export function extractVariantTokens(variantName: string): string[] {
  if (!variantName) return []
  return variantName
    .split(/[\/|]|(?:\s+-\s+)/g)
    .map((token) => token.trim())
    .filter(Boolean)
}

/**
 * Checks whether a variant matches a design via explicit `variantIds` or case-insensitive `matchKey`.
 */
export function doesVariantMatchDesign(
  variant: VariantLike,
  design: Pick<MarketingItemDesignDTO, "matchKey" | "variantIds">
): boolean {
  if (Array.isArray(design.variantIds) && design.variantIds.includes(variant.id)) {
    return true
  }

  const key = typeof design.matchKey === "string" ? design.matchKey.trim().toLowerCase() : ""
  if (!key) return false

  if (variant.attributes && typeof variant.attributes === "object" && !Array.isArray(variant.attributes)) {
    for (const val of Object.values(variant.attributes as Record<string, unknown>)) {
      if (typeof val === "string" && val.trim().toLowerCase() === key) {
        return true
      }
    }
  }

  for (const token of extractVariantTokens(variant.variantName)) {
    if (token.toLowerCase() === key) {
      return true
    }
  }

  return false
}

/**
 * Returns the first design that matches a given variant, or null if none match.
 */
export function findDesignForVariant(
  variant: VariantLike,
  designs?: MarketingItemDesignDTO[] | null
): MarketingItemDesignDTO | null {
  if (!Array.isArray(designs) || designs.length === 0) return null
  return designs.find((d) => doesVariantMatchDesign(variant, d)) || null
}

/**
 * Filters a list of variants down to those belonging to the given design.
 */
export function getVariantsForDesign<T extends VariantLike>(
  variants: T[] | undefined | null,
  design: Pick<MarketingItemDesignDTO, "matchKey" | "variantIds">
): T[] {
  if (!Array.isArray(variants) || variants.length === 0) return []
  return variants.filter((v) => doesVariantMatchDesign(v, design))
}

/**
 * Auto-suggests design groups from an item's variants and `variantConfig`,
 * prioritizing non-size attributes (e.g. Color, Design, Edition) so staff can
 * create design visuals in one click without selecting every size individually.
 */
export function suggestDesignGroupsFromVariants(
  variants: VariantLike[] | undefined | null,
  variantConfig: unknown,
  existingDesigns?: MarketingItemDesignDTO[] | null
): SuggestedDesignGroup[] {
  if (!Array.isArray(variants) || variants.length === 0) return []

  const candidatesByLower = new Map<string, string>()
  const addCandidate = (raw: unknown) => {
    if (typeof raw !== "string") return
    const clean = raw.trim()
    if (!clean) return
    const lower = clean.toLowerCase()
    if (!candidatesByLower.has(lower)) {
      candidatesByLower.set(lower, clean)
    }
  }

  if (Array.isArray(variantConfig) && variantConfig.length > 0) {
    const validAttrs = variantConfig.filter((a): a is { name: string; options: string[] } => {
      if (!a || typeof a !== "object") return false
      const record = a as Record<string, unknown>
      return (
        typeof record.name === "string" &&
        Array.isArray(record.options) &&
        record.options.length > 0
      )
    })

    const preferredAttr =
      validAttrs.find((a) => !SIZE_ATTRIBUTE_NAME_REGEX.test(a.name.trim())) || validAttrs[0]

    if (preferredAttr) {
      for (const opt of preferredAttr.options) {
        addCandidate(opt)
      }
    }
  }

  // Also scan variantName tokens so restocked free-text variants are covered
  for (const v of variants) {
    const tokens = extractVariantTokens(v.variantName)
    for (const token of tokens) {
      if (SIZE_TOKEN_REGEX.test(token)) continue
      addCandidate(token)
    }
  }

  const existingKeys = new Set<string>()
  for (const d of existingDesigns || []) {
    if (d.matchKey?.trim()) existingKeys.add(d.matchKey.trim().toLowerCase())
    if (d.name?.trim()) existingKeys.add(d.name.trim().toLowerCase())
  }

  const suggestions: SuggestedDesignGroup[] = []
  for (const [lowerKey, label] of candidatesByLower.entries()) {
    const matched = getVariantsForDesign(variants, { matchKey: label, variantIds: [] })
    if (matched.length === 0) continue

    const totalStock = matched.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0)
    suggestions.push({
      label,
      matchKey: label,
      variantCount: matched.length,
      totalStock,
      alreadyCreated: existingKeys.has(lowerKey),
    })
  }

  return suggestions
}

/**
 * Resolves the effective cover image URL for an item, falling back to its primary design image.
 */
export function getEffectiveItemCoverUrl(item: {
  imageUrl?: string | null
  designs?: MarketingItemDesignDTO[] | null
}): string | null {
  if (item.imageUrl && item.imageUrl.trim()) return item.imageUrl
  const primaryDesignUrl = item.designs?.[0]?.imageUrl
  if (primaryDesignUrl && primaryDesignUrl.trim()) return primaryDesignUrl
  return null
}

/**
 * Resolves the effective image URL for a specific variant, checking variant override,
 * matched design image, and item cover fallback in priority order.
 */
export function getEffectiveVariantImageUrl(
  variant: VariantLike,
  item: {
    imageUrl?: string | null
    designs?: MarketingItemDesignDTO[] | null
  }
): string | null {
  if (variant.imageUrl && variant.imageUrl.trim()) return variant.imageUrl
  const matched = findDesignForVariant(variant, item.designs)
  if (matched?.imageUrl && matched.imageUrl.trim()) return matched.imageUrl
  return getEffectiveItemCoverUrl(item)
}
