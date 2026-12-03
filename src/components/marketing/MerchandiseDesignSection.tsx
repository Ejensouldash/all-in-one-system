"use client"

import React, { useMemo, useState } from "react"
import {
  Plus,
  ZoomIn,
  Pencil,
  Trash2,
  Star,
  Sparkles,
  Image as ImageIcon,
  Filter,
  Check,
  Loader2,
} from "lucide-react"
import {
  deleteMarketingItemDesign,
  setPrimaryMarketingItemDesign,
} from "@/app/actions/marketing-inventory"
import {
  getDesignImages,
  getVariantsForDesign,
  suggestDesignGroupsFromVariants,
  type MarketingItemDesignDTO,
  type VariantLike,
} from "@/lib/marketing/design-matching"

interface MerchandiseDesignSectionProps {
  item: {
    id: string
    name: string
    unit: string
    imageUrl?: string | null
    hasVariants?: boolean
    variantConfig?: unknown
    variants?: VariantLike[]
    designs?: MarketingItemDesignDTO[]
  }
  activeDesignId: string | null
  onSelectDesign: (designId: string | null) => void
  onOpenAddDesign: (preset?: { name: string; matchKey: string }) => void
  onOpenEditDesign: (design: MarketingItemDesignDTO) => void
  onOpenLightbox: (design: MarketingItemDesignDTO, index?: number) => void
  onItemUpdated: (updatedItem: unknown) => void
  onNotify: (type: "success" | "error", msg: string) => void
}

export function MerchandiseDesignSection({
  item,
  activeDesignId,
  onSelectDesign,
  onOpenAddDesign,
  onOpenEditDesign,
  onOpenLightbox,
  onItemUpdated,
  onNotify,
}: MerchandiseDesignSectionProps) {
  const designs = useMemo(() => item.designs || [], [item.designs])
  const hasVariants = Boolean(item.hasVariants && item.variants && item.variants.length > 0)
  const [busyDesignId, setBusyDesignId] = useState<string | null>(null)

  const uncreatedSuggestions = useMemo(() => {
    if (!hasVariants) return []
    return suggestDesignGroupsFromVariants(item.variants, item.variantConfig, designs).filter(
      (s) => !s.alreadyCreated
    )
  }, [hasVariants, item.variants, item.variantConfig, designs])

  const handleSetPrimary = async (design: MarketingItemDesignDTO) => {
    setBusyDesignId(design.id)
    const res = await setPrimaryMarketingItemDesign(item.id, design.id)
    setBusyDesignId(null)
    if (res.success && res.data) {
      onItemUpdated(res.data)
      onNotify("success", `"${design.name}" is now the primary design cover.`)
    } else {
      onNotify("error", res.error || "Failed to update primary design.")
    }
  }

  const handleDelete = async (design: MarketingItemDesignDTO) => {
    if (!confirm(`Delete design "${design.name}" from ${item.name}?`)) return
    setBusyDesignId(design.id)
    const res = await deleteMarketingItemDesign(design.id)
    setBusyDesignId(null)
    if (res.success && res.data) {
      if (activeDesignId === design.id) {
        onSelectDesign(null)
      }
      onItemUpdated(res.data)
      onNotify("success", `Deleted design "${design.name}".`)
    } else {
      onNotify("error", res.error || "Failed to delete design.")
    }
  }

  return (
    <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 space-y-3">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
            <ImageIcon className="w-3.5 h-3.5 text-indigo-600" />
            Designs &amp; Visuals ({designs.length})
          </span>
          {activeDesignId && (
            <button
              type="button"
              onClick={() => onSelectDesign(null)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-100 hover:bg-indigo-200 text-indigo-800 text-[10px] font-bold transition cursor-pointer"
            >
              Show All Designs
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenAddDesign()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Design</span>
        </button>
      </div>

      {/* Empty State */}
      {designs.length === 0 ? (
        <div className="bg-white rounded-xl border border-dashed border-slate-300 p-5 text-center space-y-3">
          <div className="mx-auto w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <ImageIcon className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-bold text-slate-800">No design visuals added yet</p>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Upload photos for each color, edition, or product angle so your team and requesters can see exactly how each design looks.
            </p>
          </div>

          {uncreatedSuggestions.length > 0 ? (
            <div className="pt-1 space-y-2">
              <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-indigo-700">
                <Sparkles className="w-3 h-3" />
                <span>Quick Add Detected Variant Designs</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {uncreatedSuggestions.map((s) => (
                  <button
                    key={s.matchKey}
                    type="button"
                    onClick={() => onOpenAddDesign({ name: s.label, matchKey: s.matchKey })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-900 border border-indigo-200 text-xs font-bold transition cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-indigo-600" />
                    <span>{s.label}</span>
                    <span className="text-[10px] font-medium text-slate-500">
                      ({s.variantCount} types &bull; {s.totalStock} {item.unit})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAddDesign()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold transition cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add First Design</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Design Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {designs.map((design, idx) => {
              const images = getDesignImages(design)
              const matchedVariants = hasVariants
                ? getVariantsForDesign(item.variants, design)
                : []
              const matchedStock = matchedVariants.reduce(
                (sum, v) => sum + (Number(v.quantity) || 0),
                0
              )
              const isSelected = activeDesignId === design.id
              const isBusy = busyDesignId === design.id

              return (
                <div
                  key={design.id}
                  className={`bg-white rounded-2xl border overflow-hidden flex flex-col transition-all ${
                    isSelected
                      ? "border-indigo-500 ring-2 ring-indigo-500/25 shadow-md"
                      : "border-slate-200 hover:border-slate-300 shadow-xs"
                  }`}
                >
                  {/* Visual Preview (object-contain preserves wide front+back mockups) */}
                  <div className="relative aspect-[16/10] bg-white border-b border-slate-100 p-2 group">
                    <button
                      type="button"
                      onClick={() => onOpenLightbox(design, 0)}
                      className="w-full h-full flex items-center justify-center cursor-zoom-in"
                      title={`Zoom ${design.name}`}
                    >
                      <img
                        src={design.imageUrl}
                        alt={design.name}
                        className="w-full h-full object-contain transition-transform duration-200 group-hover:scale-[1.02]"
                      />
                    </button>

                    {/* Top-Left Primary Cover Badge */}
                    {idx === 0 && (
                      <span className="absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-100/95 text-amber-800 border border-amber-200 text-[9px] font-black uppercase shadow-xs">
                        <Star className="w-2.5 h-2.5 fill-amber-500 text-amber-500" />
                        {item.imageUrl ? "Primary" : "Cover"}
                      </span>
                    )}

                    {/* Top-Right Zoom Button */}
                    <button
                      type="button"
                      onClick={() => onOpenLightbox(design, 0)}
                      className="absolute top-2 right-2 p-1.5 rounded-lg bg-slate-900/70 hover:bg-slate-900 text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer"
                      title="Open fullscreen zoom"
                      aria-label={`Zoom ${design.name}`}
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                    </button>

                    {/* Bottom-Right Multi-Photo Badge */}
                    {images.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onOpenLightbox(design, 0)}
                        className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-slate-900/75 text-white text-[10px] font-bold cursor-pointer"
                      >
                        {images.length} photos
                      </button>
                    )}
                  </div>

                  {/* Card Details */}
                  <div
                    onClick={() => {
                      if (hasVariants && matchedVariants.length > 0) {
                        onSelectDesign(isSelected ? null : design.id)
                      }
                    }}
                    className={`p-3 flex-1 space-y-1.5 ${
                      hasVariants && matchedVariants.length > 0 ? "cursor-pointer" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h5 className="text-xs font-black text-slate-900 leading-snug">
                        {design.name}
                      </h5>
                      {isSelected && (
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-bold uppercase shrink-0">
                          <Check className="w-2.5 h-2.5" />
                          Filtered
                        </span>
                      )}
                    </div>

                    {design.description && (
                      <p className="text-[11px] text-slate-500 line-clamp-2 leading-relaxed">
                        {design.description}
                      </p>
                    )}

                    {hasVariants && (
                      <div className="pt-0.5">
                        {matchedVariants.length > 0 ? (
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                              matchedStock > 0
                                ? "bg-indigo-50 text-indigo-700 border border-indigo-200/70"
                                : "bg-rose-50 text-rose-700 border border-rose-200/70"
                            }`}
                          >
                            {matchedStock} {item.unit} &bull; {matchedVariants.length}{" "}
                            {matchedVariants.length === 1 ? "variant" : "variants"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-[10px] font-semibold">
                            General visual
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="px-2.5 py-2 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between gap-1">
                    {hasVariants && matchedVariants.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => onSelectDesign(isSelected ? null : design.id)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-bold transition cursor-pointer ${
                          isSelected
                            ? "bg-indigo-600 text-white"
                            : "bg-white border border-slate-200 text-slate-700 hover:border-indigo-300 hover:text-indigo-700"
                        }`}
                      >
                        <Filter className="w-3 h-3" />
                        <span>{isSelected ? "Clear Filter" : "Filter Stock"}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenLightbox(design, 0)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 text-[10px] font-bold text-slate-700 hover:border-indigo-300 hover:text-indigo-700 transition cursor-pointer"
                      >
                        <ZoomIn className="w-3 h-3" />
                        <span>Zoom</span>
                      </button>
                    )}

                    <div className="flex items-center gap-1">
                      {idx > 0 && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleSetPrimary(design)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-amber-600 hover:bg-amber-50 transition cursor-pointer disabled:opacity-50"
                          title="Set as primary cover"
                          aria-label={`Set ${design.name} as primary cover`}
                        >
                          {isBusy ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Star className="w-3.5 h-3.5" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onOpenEditDesign(design)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-700 hover:bg-indigo-50 transition cursor-pointer disabled:opacity-50"
                        title="Edit design"
                        aria-label={`Edit ${design.name}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDelete(design)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer disabled:opacity-50"
                        title="Delete design"
                        aria-label={`Delete ${design.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Remaining Uncreated Suggestions Strip */}
          {uncreatedSuggestions.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1 mr-1">
                <Sparkles className="w-3 h-3 text-indigo-600" />
                Missing designs:
              </span>
              {uncreatedSuggestions.map((s) => (
                <button
                  key={s.matchKey}
                  type="button"
                  onClick={() => onOpenAddDesign({ name: s.label, matchKey: s.matchKey })}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{s.label}</span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  )
}
