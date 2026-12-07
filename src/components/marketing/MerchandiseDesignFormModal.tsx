"use client"

import React, { useMemo, useState } from "react"
import {
  X,
  Camera,
  Image as ImageIcon,
  Sparkles,
  Loader2,
  Check,
  Star,
  Trash2,
  Tag,
  Link2,
} from "lucide-react"
import {
  createMarketingItemDesign,
  updateMarketingItemDesign,
  uploadMarketingItemPhotoAction,
} from "@/app/actions/marketing-inventory"
import { compressImageFile } from "@/lib/marketing/compress-image"
import {
  getDesignImages,
  getVariantsForDesign,
  inferDesignPresetForVariant,
  suggestDesignGroupsFromVariants,
  type DesignPreset,
  type MarketingItemDesignDTO,
  type VariantLike,
} from "@/lib/marketing/design-matching"

type LinkMode = "matchKey" | "manual" | "unlinked"

interface MerchandiseDesignFormModalProps {
  isOpen: boolean
  onClose: () => void
  item: {
    id: string
    name: string
    unit: string
    hasVariants?: boolean
    variantConfig?: unknown
    variants?: VariantLike[]
    designs?: MarketingItemDesignDTO[]
  }
  editingDesign?: MarketingItemDesignDTO | null
  initialPreset?: DesignPreset | null
  contextVariant?: VariantLike | null
  onSwitchToSingleVariantOverride?: (variant: VariantLike) => void
  onSaved: (updatedItem: unknown, message: string) => void
}

const MAX_DESIGN_PHOTOS = 8

function getInitialFormState(
  hasVariants: boolean,
  editingDesign: MarketingItemDesignDTO | null,
  initialPreset: DesignPreset | null
) {
  if (editingDesign) {
    let linkMode: LinkMode = "unlinked"
    let matchKey = ""
    let selectedVariantIds: string[] = []
    if (editingDesign.matchKey && editingDesign.matchKey.trim()) {
      linkMode = "matchKey"
      matchKey = editingDesign.matchKey
      selectedVariantIds = editingDesign.variantIds || []
    } else if (editingDesign.variantIds && editingDesign.variantIds.length > 0) {
      linkMode = "manual"
      selectedVariantIds = editingDesign.variantIds
    }
    return {
      name: editingDesign.name || "",
      description: editingDesign.description || "",
      photos: getDesignImages(editingDesign),
      linkMode,
      matchKey,
      selectedVariantIds,
    }
  }
  if (initialPreset) {
    const resolvedMode: LinkMode = !hasVariants
      ? "unlinked"
      : initialPreset.linkMode || (initialPreset.matchKey?.trim() ? "matchKey" : "manual")
    return {
      name: initialPreset.name,
      description: "",
      photos: [] as string[],
      linkMode: resolvedMode,
      matchKey: resolvedMode === "matchKey" ? initialPreset.matchKey : "",
      selectedVariantIds:
        resolvedMode === "manual" ? initialPreset.variantIds || [] : ([] as string[]),
    }
  }
  return {
    name: "",
    description: "",
    photos: [] as string[],
    linkMode: (hasVariants ? "matchKey" : "unlinked") as LinkMode,
    matchKey: "",
    selectedVariantIds: [] as string[],
  }
}

export function MerchandiseDesignFormModal({
  isOpen,
  onClose,
  item,
  editingDesign = null,
  initialPreset = null,
  contextVariant = null,
  onSwitchToSingleVariantOverride,
  onSaved,
}: MerchandiseDesignFormModalProps) {
  if (!isOpen) return null
  const formKey = `${item.id}-${editingDesign?.id || "new"}-${initialPreset?.linkMode || ""}-${initialPreset?.matchKey || ""}-${contextVariant?.id || ""}`
  return (
    <MerchandiseDesignFormBody
      key={formKey}
      onClose={onClose}
      item={item}
      editingDesign={editingDesign}
      initialPreset={initialPreset}
      contextVariant={contextVariant}
      onSwitchToSingleVariantOverride={onSwitchToSingleVariantOverride}
      onSaved={onSaved}
    />
  )
}

function MerchandiseDesignFormBody({
  onClose,
  item,
  editingDesign = null,
  initialPreset = null,
  contextVariant = null,
  onSwitchToSingleVariantOverride,
  onSaved,
}: Omit<MerchandiseDesignFormModalProps, "isOpen">) {
  const hasVariants = Boolean(item.hasVariants && item.variants && item.variants.length > 0)
  const initialState = getInitialFormState(hasVariants, editingDesign, initialPreset)

  const [name, setName] = useState(initialState.name)
  const [description, setDescription] = useState(initialState.description)
  const [photos, setPhotos] = useState<string[]>(initialState.photos)
  const [linkMode, setLinkMode] = useState<LinkMode>(initialState.linkMode)
  const [matchKey, setMatchKey] = useState(initialState.matchKey)
  const [selectedVariantIds, setSelectedVariantIds] = useState<string[]>(
    initialState.selectedVariantIds
  )
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState("")

  const suggestions = useMemo(
    () =>
      hasVariants
        ? suggestDesignGroupsFromVariants(item.variants, item.variantConfig, item.designs)
        : [],
    [hasVariants, item.variants, item.variantConfig, item.designs]
  )

  const liveMatchedVariants = useMemo(() => {
    if (!hasVariants) return []
    if (linkMode === "matchKey") {
      if (!matchKey.trim()) return []
      return getVariantsForDesign(item.variants, { matchKey, variantIds: [] })
    }
    if (linkMode === "manual") {
      return getVariantsForDesign(item.variants, { matchKey: null, variantIds: selectedVariantIds })
    }
    return []
  }, [hasVariants, item.variants, linkMode, matchKey, selectedVariantIds])

  const liveMatchedStock = useMemo(
    () => liveMatchedVariants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0),
    [liveMatchedVariants]
  )

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = Array.from(e.target.files || [])
    e.target.value = ""
    if (fileList.length === 0) return

    const remainingSlots = MAX_DESIGN_PHOTOS - photos.length
    if (remainingSlots <= 0) {
      setErrorMsg(`Maximum of ${MAX_DESIGN_PHOTOS} photos allowed per design.`)
      return
    }

    const filesToUpload = fileList.slice(0, remainingSlots)
    setErrorMsg("")
    setUploadingPhotos(true)

    try {
      const uploadedUrls: string[] = []
      for (const rawFile of filesToUpload) {
        if (
          !rawFile.type.startsWith("image/") &&
          !rawFile.name.match(/\.(jpg|jpeg|png|webp|heic|heif)$/i)
        ) {
          throw new Error(`Unsupported file type: ${rawFile.name}. Please select an image file.`)
        }
        const compressed = await compressImageFile(rawFile)
        const formData = new FormData()
        formData.append("photo", compressed)
        const res = await uploadMarketingItemPhotoAction(formData)
        if (!res.success || !res.url) {
          throw new Error(res.error || `Failed to upload ${rawFile.name}.`)
        }
        uploadedUrls.push(res.url)
      }

      setPhotos((prev) => {
        const merged = [...prev]
        for (const url of uploadedUrls) {
          if (!merged.includes(url)) merged.push(url)
        }
        return merged.slice(0, MAX_DESIGN_PHOTOS)
      })
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upload selected photo(s).")
    } finally {
      setUploadingPhotos(false)
    }
  }

  const handleSetAsCover = (index: number) => {
    if (index <= 0 || index >= photos.length) return
    setPhotos((prev) => {
      const next = [...prev]
      const [chosen] = next.splice(index, 1)
      return [chosen, ...next]
    })
  }

  const handleRemovePhoto = (index: number) => {
    setPhotos((prev) => prev.filter((_, i) => i !== index))
  }

  const toggleManualVariant = (variantId: string) => {
    setSelectedVariantIds((prev) =>
      prev.includes(variantId) ? prev.filter((id) => id !== variantId) : [...prev, variantId]
    )
  }

  const handleApplySuggestion = (label: string, key: string) => {
    setName(label)
    setLinkMode("matchKey")
    setMatchKey(key)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErrorMsg("")

    const trimmedName = name.trim()
    if (!trimmedName) {
      setErrorMsg("Please enter a design name.")
      return
    }
    if (photos.length === 0) {
      setErrorMsg("Please upload at least one photo for this design.")
      return
    }

    const payload = {
      name: trimmedName,
      description: description.trim() || null,
      imageUrl: photos[0],
      galleryUrls: photos.slice(1),
      matchKey: hasVariants && linkMode === "matchKey" ? matchKey.trim() || null : null,
      variantIds: hasVariants && linkMode === "manual" ? selectedVariantIds : [],
    }

    setSubmitting(true)
    const res = editingDesign
      ? await updateMarketingItemDesign(editingDesign.id, payload)
      : await createMarketingItemDesign(item.id, payload)
    setSubmitting(false)

    if (!res.success || !res.data) {
      setErrorMsg(res.error || "Failed to save design.")
      return
    }

    onSaved(
      res.data,
      editingDesign
        ? `Updated design "${trimmedName}" for ${item.name}.`
        : `Added design "${trimmedName}" to ${item.name}.`
    )
    onClose()
  }

  const uncreatedSuggestions = suggestions.filter((s) => !s.alreadyCreated)

  const inferredVariantGroup = useMemo(() => {
    if (!contextVariant || !hasVariants) return null
    const inferred = inferDesignPresetForVariant(contextVariant, item.variantConfig)
    if (inferred.linkMode === "matchKey" && inferred.matchKey.trim()) {
      const groupVariants = getVariantsForDesign(item.variants, {
        matchKey: inferred.matchKey,
        variantIds: [],
      })
      return {
        key: inferred.matchKey,
        variantCount: groupVariants.length,
      }
    }
    return null
  }, [contextVariant, hasVariants, item.variantConfig, item.variants])

  const isSingleVariantScope = Boolean(
    contextVariant &&
      linkMode === "manual" &&
      selectedVariantIds.length === 1 &&
      selectedVariantIds[0] === contextVariant.id
  )

  const isSharedGroupScope = Boolean(
    inferredVariantGroup &&
      linkMode === "matchKey" &&
      matchKey.trim().toLowerCase() === inferredVariantGroup.key.toLowerCase()
  )

  const isEditingSharedDesign = Boolean(
    editingDesign &&
      contextVariant &&
      hasVariants &&
      (Boolean(editingDesign.matchKey?.trim()) ||
        (editingDesign.variantIds && editingDesign.variantIds.length > 1) ||
        liveMatchedVariants.length > 1)
  )

  const handleSelectGroupScope = () => {
    if (!inferredVariantGroup) return
    setLinkMode("matchKey")
    setMatchKey(inferredVariantGroup.key)
    setSelectedVariantIds([])
    if (!name.trim() || (contextVariant && name.trim() === contextVariant.variantName.trim())) {
      setName(inferredVariantGroup.key)
    }
  }

  const handleSelectSingleVariantScope = () => {
    if (!contextVariant) return
    setLinkMode("manual")
    setMatchKey("")
    setSelectedVariantIds([contextVariant.id])
    if (
      !name.trim() ||
      (inferredVariantGroup && name.trim().toLowerCase() === inferredVariantGroup.key.toLowerCase())
    ) {
      setName(contextVariant.variantName)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-900/65 backdrop-blur-sm animate-in fade-in print:hidden"
      role="dialog"
      aria-modal="true"
      aria-label={editingDesign ? "Edit Design Visual" : "Add Design Visual"}
    >
      <div className="bg-white rounded-3xl max-w-xl w-full p-6 sm:p-7 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-indigo-700">
              {item.name}
            </span>
            <h3 className="text-lg font-black text-slate-900 mt-1">
              {editingDesign ? `Edit Design: ${editingDesign.name}` : "Add Merchandise Design"}
            </h3>
            <p className="text-xs text-slate-500">
              Upload one or more reference photos and link them to matching variants.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Context Banner when opened directly from a Variant Row */}
          {contextVariant && hasVariants && !editingDesign && (
            <div className="p-3.5 rounded-2xl bg-indigo-50/80 border border-indigo-200 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  Target Scope for &ldquo;{contextVariant.variantName}&rdquo;
                </span>
              </div>
              {inferredVariantGroup && inferredVariantGroup.variantCount > 1 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSelectGroupScope}
                    className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                      isSharedGroupScope
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-white text-slate-800 border-indigo-200 hover:border-indigo-400"
                    }`}
                  >
                    <span className="block text-xs font-black">
                      All &ldquo;{inferredVariantGroup.key}&rdquo; sizes ({inferredVariantGroup.variantCount} variants)
                    </span>
                    <span
                      className={`block text-[10px] mt-0.5 ${
                        isSharedGroupScope ? "text-indigo-100" : "text-slate-500"
                      }`}
                    >
                      Recommended &bull; Upload once for all matching sizes
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSelectSingleVariantScope}
                    className={`px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                      isSingleVariantScope
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                        : "bg-white text-slate-800 border-indigo-200 hover:border-indigo-400"
                    }`}
                  >
                    <span className="block text-xs font-black">
                      This variant only ({contextVariant.variantName})
                    </span>
                    <span
                      className={`block text-[10px] mt-0.5 ${
                        isSingleVariantScope ? "text-indigo-100" : "text-slate-500"
                      }`}
                    >
                      Dedicated photo for this single variant
                    </span>
                  </button>
                </div>
              ) : (
                <p className="text-[11px] text-indigo-900/80 font-medium">
                  Linking directly to <strong className="text-indigo-950">{contextVariant.variantName}</strong>. You can adjust linking options below if needed.
                </p>
              )}
            </div>
          )}

          {/* Shared-design Override Shortcut when editing from a specific Variant Row */}
          {isEditingSharedDesign && contextVariant && onSwitchToSingleVariantOverride && (
            <div className="p-3 rounded-2xl bg-amber-50/80 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="min-w-0">
                <p className="text-xs font-bold text-amber-950">
                  Shared design ({liveMatchedVariants.length} variants linked)
                </p>
                <p className="text-[11px] text-amber-800">
                  Saving here updates all matching variants. Need a unique photo just for{" "}
                  <strong>{contextVariant.variantName}</strong>?
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSwitchToSingleVariantOverride(contextVariant)}
                className="shrink-0 px-3 py-1.5 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-bold transition cursor-pointer"
              >
                Override {contextVariant.variantName} Only &rarr;
              </button>
            </div>
          )}

          {/* Quick Suggestions from Variants */}
          {!editingDesign && !contextVariant && uncreatedSuggestions.length > 0 && (
            <div className="p-3 rounded-2xl bg-indigo-50/70 border border-indigo-200/80 space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-indigo-800">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                <span>Detected Design Options from Variants</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {uncreatedSuggestions.map((s) => {
                  const isActive =
                    linkMode === "matchKey" &&
                    matchKey.trim().toLowerCase() === s.matchKey.toLowerCase()
                  return (
                    <button
                      key={s.matchKey}
                      type="button"
                      onClick={() => handleApplySuggestion(s.label, s.matchKey)}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold border transition cursor-pointer ${
                        isActive
                          ? "bg-indigo-600 text-white border-indigo-600 shadow-xs"
                          : "bg-white text-indigo-900 border-indigo-200 hover:border-indigo-400"
                      }`}
                    >
                      <span>+ {s.label}</span>
                      <span
                        className={`text-[10px] font-semibold ${
                          isActive ? "text-indigo-100" : "text-slate-500"
                        }`}
                      >
                        ({s.variantCount} {s.variantCount === 1 ? "variant" : "variants"} &bull; {s.totalStock} {item.unit})
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* Design Name & Optional Note */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Design Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Green, Black, White, Classic Edition"
                className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-slate-700 mb-1">
                Short Note (Optional)
              </label>
              <input
                type="text"
                maxLength={240}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. King of the Mountain Edition"
                className="w-full text-xs px-3.5 py-2.5 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 focus:outline-none"
              />
            </div>
          </div>

          {/* Multi-Photo Uploader */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-bold uppercase text-slate-700">
                Design Photos <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] font-semibold text-slate-400">
                {photos.length} / {MAX_DESIGN_PHOTOS} photos
              </span>
            </div>

            <div className="rounded-2xl border border-dashed border-slate-300 p-3.5 bg-slate-50/60 space-y-3">
              {photos.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {photos.map((url, idx) => (
                    <div
                      key={`${url}-${idx}`}
                      className={`group relative rounded-xl bg-white border overflow-hidden ${
                        idx === 0 ? "border-indigo-400 ring-2 ring-indigo-500/15" : "border-slate-200"
                      }`}
                    >
                      <div className="aspect-[16/10] bg-white p-1.5 flex items-center justify-center">
                        <img
                          src={url}
                          alt={`Design photo ${idx + 1}`}
                          className="w-full h-full object-contain"
                        />
                      </div>

                      <div className="px-2 py-1.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-1">
                        {idx === 0 ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase text-indigo-700">
                            <Star className="w-3 h-3 fill-indigo-600 text-indigo-600" />
                            Cover
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetAsCover(idx)}
                            className="text-[10px] font-bold text-slate-600 hover:text-indigo-700 cursor-pointer"
                          >
                            Set Cover
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemovePhoto(idx)}
                          className="p-1 text-slate-400 hover:text-rose-600 rounded transition cursor-pointer"
                          title="Remove photo"
                          aria-label={`Remove photo ${idx + 1}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {photos.length < MAX_DESIGN_PHOTOS && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="border-2 border-dashed border-slate-200 hover:border-indigo-400 rounded-xl p-3 flex items-center justify-center gap-2 cursor-pointer bg-white hover:bg-indigo-50/40 transition-all">
                    {uploadingPhotos ? (
                      <Loader2 className="h-4 w-4 text-indigo-600 animate-spin shrink-0" />
                    ) : (
                      <Camera className="h-4 w-4 text-indigo-600 shrink-0" />
                    )}
                    <span className="text-xs font-bold text-slate-700">
                      {uploadingPhotos ? "Uploading..." : "Take Photo (Camera)"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      disabled={uploadingPhotos}
                      className="hidden"
                      onChange={handlePhotoSelect}
                    />
                  </label>
                  <label className="border-2 border-dashed border-slate-200 hover:border-indigo-400 rounded-xl p-3 flex items-center justify-center gap-2 cursor-pointer bg-white hover:bg-indigo-50/40 transition-all">
                    {uploadingPhotos ? (
                      <Loader2 className="h-4 w-4 text-indigo-600 animate-spin shrink-0" />
                    ) : (
                      <ImageIcon className="h-4 w-4 text-slate-600 shrink-0" />
                    )}
                    <span className="text-xs font-bold text-slate-700">
                      {uploadingPhotos ? "Uploading..." : "Choose from Gallery"}
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploadingPhotos}
                      className="hidden"
                      onChange={handlePhotoSelect}
                    />
                  </label>
                </div>
              )}

              <p className="text-[10px] text-slate-400 text-center">
                First photo is the primary cover &bull; Upload front, back, or close-up photos (max {MAX_DESIGN_PHOTOS})
              </p>
            </div>
          </div>

          {/* Variant Linking (only shown when item has variants) */}
          {hasVariants && (
            <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase text-slate-700 flex items-center gap-1.5">
                  <Link2 className="w-3.5 h-3.5 text-indigo-600" />
                  Link to Variants
                </span>
                <span className="text-[10px] text-slate-500 font-medium">
                  Auto-links across all matching sizes
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 bg-slate-200/70 p-1 rounded-xl">
                {(
                  [
                    { id: "matchKey", label: "Auto-Match Keyword" },
                    { id: "manual", label: "Select Manually" },
                    { id: "unlinked", label: "General Visual Only" },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setLinkMode(tab.id)}
                    className={`py-1.5 px-2 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      linkMode === tab.id
                        ? "bg-white text-indigo-700 shadow-xs"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {linkMode === "matchKey" && (
                <div className="space-y-2">
                  <div className="relative">
                    <Tag className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={matchKey}
                      onChange={(e) => setMatchKey(e.target.value)}
                      placeholder="e.g. Green (matches 2XL / Green, 3XL / Green, etc.)"
                      className="w-full text-xs pl-8 pr-3 py-2 rounded-xl border border-slate-200 bg-white focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400 focus:outline-none"
                    />
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {matchKey.trim() ? (
                      liveMatchedVariants.length > 0 ? (
                        <div className="space-y-1.5">
                          <span className="font-bold text-emerald-700">
                            Matches {liveMatchedVariants.length} variant(s) &bull; {liveMatchedStock} {item.unit} in stock:
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {liveMatchedVariants.slice(0, 6).map((v) => (
                              <span
                                key={v.id}
                                className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[10px] font-semibold text-slate-700"
                              >
                                {v.variantName}
                              </span>
                            ))}
                            {liveMatchedVariants.length > 6 && (
                              <span className="px-2 py-0.5 rounded-md bg-indigo-50 text-[10px] font-bold text-indigo-700">
                                +{liveMatchedVariants.length - 6} more
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-amber-700 font-semibold">
                          No current variants match &ldquo;{matchKey.trim()}&rdquo; (future variants with this option will still auto-link).
                        </span>
                      )
                    ) : (
                      <span className="text-slate-400">
                        Enter a variant option keyword such as &ldquo;Green&rdquo;, &ldquo;Black&rdquo;, or &ldquo;White&rdquo;.
                      </span>
                    )}
                  </div>
                </div>
              )}

              {linkMode === "manual" && (
                <div className="space-y-2">
                  <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1">
                    {item.variants?.map((v) => {
                      const checked = selectedVariantIds.includes(v.id)
                      return (
                        <label
                          key={v.id}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl border text-xs cursor-pointer transition ${
                            checked
                              ? "bg-indigo-50 border-indigo-300 text-indigo-950 font-bold"
                              : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                          }`}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleManualVariant(v.id)}
                              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span className="truncate">{v.variantName}</span>
                          </span>
                          <span className="text-[10px] font-mono text-slate-500 shrink-0">
                            {v.quantity} {item.unit}
                          </span>
                        </label>
                      )
                    })}
                  </div>
                  <p className="text-[11px] font-semibold text-slate-600">
                    Selected: {selectedVariantIds.length} variant(s) &bull; {liveMatchedStock} {item.unit}
                  </p>
                </div>
              )}

              {linkMode === "unlinked" && (
                <p className="text-[11px] text-slate-500">
                  This design will be shown as a general visual reference without filtering specific variants.
                </p>
              )}
            </div>
          )}

          {/* Actions */}
          <div className="pt-2 flex gap-3">
            <button
              type="button"
              onClick={onClose}
              className="w-1/2 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs hover:bg-slate-50 transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploadingPhotos}
              className="w-1/2 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-md transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  <span>{editingDesign ? "Save Design Changes" : "Save Design"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
