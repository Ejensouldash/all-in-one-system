"use client"

import React, { useState, useEffect, useMemo } from "react"
import {
  X,
  ClipboardList,
  MapPin,
  CheckSquare,
  Package,
  Layers,
  Palette,
  Users,
  Wallet,
  FileText,
  Award,
  Plus,
  Trash2,
  Upload,
  Loader2,
  CheckCircle2,
  AlertCircle,
  XCircle,
  Clock,
  FileDown,
  Save,
  Send,
  RotateCcw,
  Sparkles,
  Paperclip,
  ExternalLink,
  Search,
  UserPlus,
  ShieldCheck,
  Lock,
  Info,
} from "lucide-react"
import {
  getEventProposal,
  saveEventProposal,
  submitEventProposal,
  approveEventProposal,
  rejectEventProposal,
  uploadProposalFile,
  type EventProposalFormData,
  type ProposalCatalogOptions,
  type ProposalStatus,
  type ProposalChecklistItem,
  type ProposalMerchandiseItem,
  type ProposalAssetItem,
  type ProposalDesignItem,
  type ProposalImageItem,
  type ProposalAttachmentItem,
} from "@/app/actions/marketing-event-proposal"

export interface EventProposalSummary {
  id: string
  status: ProposalStatus
  documentNo: string
  approvedBy?: string | null
  approvedAt?: string | null
  rejectionReason?: string | null
}

interface EventProposalModalProps {
  isOpen: boolean
  onClose: () => void
  requisitionId: string
  eventName: string
  currentUserName?: string
  currentUserSignatureUrl?: string | null
  canEdit?: boolean
  canApproveProposal?: boolean
  onProposalUpdated?: (summary: EventProposalSummary) => void
}

type ProposalTab =
  | "OVERVIEW_BOOTH"
  | "CHECKLIST"
  | "MERCH_ASSETS"
  | "DESIGN"
  | "MANPOWER_OTHERS"
  | "APPROVAL"

const UTILITY_PRESETS = [
  "Power Supply (13A)",
  "Extension Cord / Plug Point",
  "Wi-Fi / Internet",
  "Tables & Chairs",
  "Water / Ice Supply",
  "Storage Room / Area",
  "Lighting / Spotlight",
  "Loading Bay Access",
]

const CHECKLIST_CATEGORIES = [
  "Booth Setup",
  "Product & Sampling",
  "Merchandise",
  "Logistics & Transport",
  "IT & Media",
  "Admin & Safety",
  "General",
]

const STANDARD_CHECKLIST_PRESET: Omit<ProposalChecklistItem, "id">[] = [
  { itemName: "Extension cord & multi-plug adapter", category: "Booth Setup", quantity: 2, unit: "pcs", pic: "Logistics", isPacked: false, remarks: "Heavy duty" },
  { itemName: "Scissors, masking tape, cable ties & cutter", category: "Booth Setup", quantity: 1, unit: "set", pic: "Marketing", isPacked: false, remarks: "Booth toolkit" },
  { itemName: "QR Feedback Standee / Printed QR Card", category: "Admin & Safety", quantity: 2, unit: "pcs", pic: "Marketing", isPacked: false, remarks: "Display on counter" },
  { itemName: "Cooler box & ice pack for product sampling", category: "Product & Sampling", quantity: 2, unit: "units", pic: "Activation", isPacked: false, remarks: "" },
  { itemName: "Sampling cups & wet tissues / trash bags", category: "Product & Sampling", quantity: 1, unit: "set", pic: "Activation", isPacked: false, remarks: "" },
  { itemName: "Trolley / hand truck for loading", category: "Logistics & Transport", quantity: 1, unit: "unit", pic: "Logistics", isPacked: false, remarks: "" },
]

const DESIGN_TYPES = [
  "Backdrop",
  "Bunting / Roll-up Stand",
  "Banner",
  "Booth Counter Wrap",
  "Flyer / Brochure",
  "Poster",
  "Social Media Visual",
  "T-Shirt / Uniform",
  "Sticker / Label",
  "Video / Reel",
  "Other",
]

const BUDGET_CATEGORIES = [
  "BOOTH / RENTAL",
  "PRINTING & COLLATERALS",
  "LOGISTICS & TRANSPORT",
  "MEALS & REFRESHMENTS",
  "ACCOMMODATION",
  "MANPOWER / ALLOWANCE",
  "PETTY CASH",
  "MISCELLANEOUS",
]

const DEPARTMENTS = [
  "Marketing",
  "Business Development & Sales",
  "Online Sales",
  "Sales Ordering",
  "Logistic & Warehouse",
  "Corporate",
  "HR",
  "Finance",
  "Information Technology",
  "Maintenance & Facilities",
  "Project",
  "Kilang Pedas",
  "Kilang Rantau",
  "Other",
]

async function compressImage(file: File, maxDim = 1600, quality = 0.82): Promise<File> {
  if (!file.type.startsWith("image/") || file.size <= 350 * 1024) {
    return file
  }
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new window.Image()
      img.onload = () => {
        let { width, height } = img
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width)
            width = maxDim
          } else {
            width = Math.round((width * maxDim) / height)
            height = maxDim
          }
        }
        const canvas = document.createElement("canvas")
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext("2d")
        if (!ctx) return resolve(file)
        ctx.drawImage(img, 0, 0, width, height)
        canvas.toBlob(
          (blob) => {
            if (!blob || blob.size >= file.size) return resolve(file)
            resolve(
              new File([blob], file.name.replace(/\.[^/.]+$/, ".jpg"), {
                type: "image/jpeg",
                lastModified: Date.now(),
              })
            )
          },
          "image/jpeg",
          quality
        )
      }
      img.onerror = () => resolve(file)
      img.src = e.target?.result as string
    }
    reader.onerror = () => resolve(file)
    reader.readAsDataURL(file)
  })
}

export function EventProposalModal({
  isOpen,
  onClose,
  requisitionId,
  eventName,
  currentUserName = "Staff",
  currentUserSignatureUrl = null,
  canApproveProposal = false,
  onProposalUpdated,
}: EventProposalModalProps) {
  const [activeTab, setActiveTab] = useState<ProposalTab>("OVERVIEW_BOOTH")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [uploadingField, setUploadingField] = useState<string | null>(null)
  const [hasSavedRecord, setHasSavedRecord] = useState(false)

  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [successMsg, setSuccessMsg] = useState<string | null>(null)

  const [formData, setFormData] = useState<EventProposalFormData | null>(null)
  const [catalog, setCatalog] = useState<ProposalCatalogOptions>({
    merchandise: [],
    assets: [],
    videoDesignRequests: [],
  })
  const [reqInfo, setReqInfo] = useState<{
    requestNumber: string
    eventName: string
    eventType: string
    organizer: string
    eventDateFrom: string | null
    eventDateTo: string | null
    department: string
    name: string
    picContactName: string
    picContactNumber: string
    requirements: string
  } | null>(null)

  // Search/picker local states
  const [customUtility, setCustomUtility] = useState("")
  const [merchSearch, setMerchSearch] = useState("")
  const [selectedMerchId, setSelectedMerchId] = useState("")
  const [selectedVariantId, setSelectedVariantId] = useState("")
  const [merchQty, setMerchQty] = useState(1)
  const [merchPurpose, setMerchPurpose] = useState("")

  const [assetSearch, setAssetSearch] = useState("")
  const [selectedAssetId, setSelectedAssetId] = useState("")
  const [assetQty, setAssetQty] = useState(1)
  const [assetNotes, setAssetNotes] = useState("")

  const [selectedVideoDesignId, setSelectedVideoDesignId] = useState("")

  // Approval / Rejection inputs (HOD workflow)
  const [approvalRemarksInput, setApprovalRemarksInput] = useState("")
  const [rejectionReasonInput, setRejectionReasonInput] = useState("")
  const [showApproveConfirm, setShowApproveConfirm] = useState(false)
  const [showRevisionForm, setShowRevisionForm] = useState(false)

  // Lightbox
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen || !requisitionId) return
    let mounted = true

    const load = async () => {
      const res = await getEventProposal(requisitionId)
      if (!mounted) return
      if (res.success) {
        setFormData(res.proposal)
        setCatalog(res.catalog)
        setReqInfo(res.requisition)
        setHasSavedRecord(!res.isNew)
        setErrorMsg(null)
      } else {
        setErrorMsg(res.error || "Failed to load event proposal.")
      }
      setLoading(false)
    }

    void load()

    return () => {
      mounted = false
    }
  }, [isOpen, requisitionId])

  const filteredMerchCatalog = useMemo(() => {
    const q = merchSearch.trim().toLowerCase()
    if (!q) return catalog.merchandise
    return catalog.merchandise.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        (m.brand || "").toLowerCase().includes(q) ||
        (m.category || "").toLowerCase().includes(q)
    )
  }, [catalog.merchandise, merchSearch])

  const selectedMerchObj = useMemo(
    () => catalog.merchandise.find((m) => m.id === selectedMerchId) || null,
    [catalog.merchandise, selectedMerchId]
  )

  const filteredAssetCatalog = useMemo(() => {
    const q = assetSearch.trim().toLowerCase()
    if (!q) return catalog.assets
    return catalog.assets.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.assetCode.toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    )
  }, [catalog.assets, assetSearch])

  const computedBudgetTotal = useMemo(() => {
    if (!formData) return 0
    return formData.budgetItems.reduce((sum, b) => sum + (Number(b.estimatedAmount) || 0), 0)
  }, [formData])

  const computedExtraManpower = useMemo(() => {
    if (!formData || !formData.needsAdditionalManpower) return 0
    return formData.additionalManpowerList.reduce(
      (sum, row) => sum + Math.max(0, Number(row.headcount) || 0),
      0
    )
  }, [formData])

  if (!isOpen) return null

  const isLocked = formData?.status === "SUBMITTED" || formData?.status === "APPROVED"
  const isReadOnly = isLocked

  const handleSaveDraft = async (silent = false): Promise<boolean> => {
    if (!formData || isReadOnly) return false
    setSaving(true)
    if (!silent) {
      setErrorMsg(null)
      setSuccessMsg(null)
    }
    try {
      const res = await saveEventProposal(formData)
      if (res.success) {
        setHasSavedRecord(true)
        setFormData((prev) =>
          prev
            ? {
                ...prev,
                id: res.proposal.id,
                status: res.proposal.status,
                totalEstimatedBudget: res.proposal.totalEstimatedBudget,
                additionalManpowerCount: res.proposal.additionalManpowerCount,
              }
            : prev
        )
        onProposalUpdated?.({
          id: res.proposal.id,
          status: res.proposal.status,
          documentNo: res.proposal.documentNo,
          approvedBy: res.proposal.approvedBy,
          approvedAt: res.proposal.approvedAt,
          rejectionReason: res.proposal.rejectionReason,
        })
        if (!silent) setSuccessMsg("Event proposal draft saved successfully.")
        return true
      } else {
        setErrorMsg(res.error || "Failed to save proposal.")
        return false
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to save proposal.")
      return false
    } finally {
      setSaving(false)
    }
  }

  const handleSubmitForApproval = async () => {
    if (!formData || isReadOnly) return
    setErrorMsg(null)
    setSuccessMsg(null)

    if (!formData.venueName.trim() && !formData.boothNotes.trim()) {
      setErrorMsg("Please enter Venue Name or Booth Setup notes in Tab 1 before submitting.")
      setActiveTab("OVERVIEW_BOOTH")
      return
    }

    if (
      !confirm(
        "Submit this event proposal draft for HOD review and sign-off? Editing will be locked until HOD approves or returns it for revision."
      )
    ) {
      return
    }

    setSubmitting(true)
    try {
      const savedOk = await handleSaveDraft(true)
      if (!savedOk) {
        setSubmitting(false)
        return
      }
      const res = await submitEventProposal(requisitionId)
      if (res.success) {
        setFormData((prev) =>
          prev
            ? {
                ...prev,
                status: "SUBMITTED",
                submittedBy: res.proposal.submittedBy,
                submittedAt: res.proposal.submittedAt,
                rejectionReason: null,
                rejectedBy: null,
                rejectedAt: null,
              }
            : prev
        )
        onProposalUpdated?.({
          id: res.proposal.id,
          status: "SUBMITTED",
          documentNo: res.proposal.documentNo,
          rejectionReason: null,
        })
        setSuccessMsg("Proposal submitted for HOD approval! Editing is now locked pending HOD review.")
        setActiveTab("APPROVAL")
      } else {
        setErrorMsg(res.error || "Failed to submit proposal.")
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit proposal.")
    } finally {
      setSubmitting(false)
    }
  }

  const handleApprove = async () => {
    if (!formData || !canApproveProposal) return
    setReviewing(true)
    setErrorMsg(null)
    setSuccessMsg(null)
    try {
      const res = await approveEventProposal(requisitionId, approvalRemarksInput)
      if (res.success) {
        setFormData((prev) =>
          prev
            ? {
                ...prev,
                status: "APPROVED",
                approvedBy: res.proposal.approvedBy || currentUserName,
                approvedAt: res.proposal.approvedAt || new Date().toISOString(),
                approvalRemarks: res.proposal.approvalRemarks,
                approvalSignatureUrl:
                  res.proposal.approvalSignatureUrl ?? currentUserSignatureUrl ?? null,
                rejectionReason: null,
                rejectedBy: null,
                rejectedAt: null,
              }
            : prev
        )
        onProposalUpdated?.({
          id: res.proposal.id,
          status: "APPROVED",
          documentNo: res.proposal.documentNo,
          approvedBy: res.proposal.approvedBy,
          approvedAt: res.proposal.approvedAt,
          rejectionReason: null,
        })
        setShowApproveConfirm(false)
        setShowRevisionForm(false)
        setRejectionReasonInput("")
        setApprovalRemarksInput("")
        setSuccessMsg("Event Proposal successfully approved and locked!")
      } else {
        setErrorMsg(res.error || "Failed to approve proposal.")
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to approve proposal.")
    } finally {
      setReviewing(false)
    }
  }

  const handleReject = async () => {
    if (!formData || !canApproveProposal) return
    const remarks = rejectionReasonInput.trim()
    if (!remarks) {
      setErrorMsg("Please enter revision remarks before returning the proposal to draft.")
      return
    }
    setReviewing(true)
    setErrorMsg(null)
    setSuccessMsg(null)
    try {
      const res = await rejectEventProposal(requisitionId, remarks)
      if (res.success) {
        setFormData((prev) =>
          prev
            ? {
                ...prev,
                status: "DRAFT",
                rejectedBy: res.proposal.rejectedBy || currentUserName || "HOD",
                rejectedAt: res.proposal.rejectedAt || new Date().toISOString(),
                rejectionReason: res.proposal.rejectionReason || remarks,
              }
            : prev
        )
        onProposalUpdated?.({
          id: res.proposal.id,
          status: "DRAFT",
          documentNo: res.proposal.documentNo,
          rejectionReason: res.proposal.rejectionReason || remarks,
        })
        setShowRevisionForm(false)
        setShowApproveConfirm(false)
        setRejectionReasonInput("")
        setSuccessMsg("Proposal returned to draft for revision. Staff can now edit and re-submit.")
      } else {
        setErrorMsg(res.error || "Failed to return proposal for revision.")
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to return proposal for revision."
      )
    } finally {
      setReviewing(false)
    }
  }

  const handleOpenPdf = async () => {
    if (!formData) return
    if (!hasSavedRecord) {
      const ok = await handleSaveDraft(true)
      if (!ok) return
    }
    window.open(`/api/marketing/events/${requisitionId}/proposal/pdf`, "_blank", "noopener,noreferrer")
  }

  const handleUploadImages = async (
    files: FileList | null,
    targetField: "boothLayoutImages" | "designReferenceImages"
  ) => {
    if (!files || files.length === 0 || !formData) return
    setUploadingField(targetField)
    setErrorMsg(null)
    try {
      const uploaded: ProposalImageItem[] = []
      for (const raw of Array.from(files)) {
        const compressed = await compressImage(raw)
        const fd = new FormData()
        fd.append("file", compressed)
        fd.append("subfolder", targetField === "boothLayoutImages" ? "booth-layouts" : "design-refs")
        const res = await uploadProposalFile(fd)
        if (res.success) {
          uploaded.push({
            id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            title: raw.name.replace(/\.[^/.]+$/, ""),
            imageUrl: res.url,
            caption: "",
          })
        } else {
          setErrorMsg(res.error || `Failed to upload ${raw.name}`)
        }
      }
      if (uploaded.length > 0) {
        setFormData((prev) =>
          prev ? { ...prev, [targetField]: [...prev[targetField], ...uploaded] } : prev
        )
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Image upload failed.")
    } finally {
      setUploadingField(null)
    }
  }

  const handleUploadAttachment = async (files: FileList | null) => {
    if (!files || files.length === 0 || !formData) return
    setUploadingField("otherAttachments")
    setErrorMsg(null)
    try {
      const uploaded: ProposalAttachmentItem[] = []
      for (const raw of Array.from(files)) {
        const fileToSend = raw.type.startsWith("image/") ? await compressImage(raw) : raw
        const fd = new FormData()
        fd.append("file", fileToSend)
        fd.append("subfolder", "proposal-attachments")
        const res = await uploadProposalFile(fd)
        if (res.success) {
          uploaded.push({
            id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            name: res.name,
            url: res.url,
            size: res.size,
            type: res.type,
          })
        } else {
          setErrorMsg(res.error || `Failed to upload ${raw.name}`)
        }
      }
      if (uploaded.length > 0) {
        setFormData((prev) =>
          prev
            ? { ...prev, otherAttachments: [...prev.otherAttachments, ...uploaded] }
            : prev
        )
      }
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Attachment upload failed.")
    } finally {
      setUploadingField(null)
    }
  }

  // Catalog add handlers
  const handleAddCatalogMerch = () => {
    if (!formData || !selectedMerchObj) return
    const variant = selectedMerchObj.variants.find((v) => v.id === selectedVariantId)
    const entry: ProposalMerchandiseItem = {
      id: `merch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: "CATALOG",
      itemId: selectedMerchObj.id,
      variantId: variant?.id,
      variantName: variant?.variantName,
      name: selectedMerchObj.name,
      unit: selectedMerchObj.unit || "pcs",
      availableStock: variant ? variant.quantity : selectedMerchObj.quantity,
      quantity: Math.max(1, Number(merchQty) || 1),
      purpose: merchPurpose.trim(),
    }
    setFormData({ ...formData, merchandiseItems: [...formData.merchandiseItems, entry] })
    setSelectedMerchId("")
    setSelectedVariantId("")
    setMerchQty(1)
    setMerchPurpose("")
  }

  const handleAddCatalogAsset = () => {
    if (!formData || !selectedAssetId) return
    const assetObj = catalog.assets.find((a) => a.id === selectedAssetId)
    if (!assetObj) return
    const entry: ProposalAssetItem = {
      id: `asset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: "CATALOG",
      assetId: assetObj.id,
      assetCode: assetObj.assetCode,
      name: assetObj.name,
      unit: assetObj.unit || "units",
      availableQuantity: assetObj.availableQuantity,
      condition: assetObj.condition,
      quantity: Math.max(1, Number(assetQty) || 1),
      notes: assetNotes.trim(),
    }
    setFormData({ ...formData, assetItems: [...formData.assetItems, entry] })
    setSelectedAssetId("")
    setAssetQty(1)
    setAssetNotes("")
  }

  const handleLinkVideoDesign = () => {
    if (!formData || !selectedVideoDesignId) return
    const vd = catalog.videoDesignRequests.find((v) => v.id === selectedVideoDesignId)
    if (!vd) return
    const entry: ProposalDesignItem = {
      id: `des-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      source: "LINKED",
      videoDesignId: vd.id,
      requestNumber: vd.requestNumber,
      designType: vd.designType || vd.videoType || vd.type,
      title: vd.designDetails || vd.videoDetails || `${vd.type} Request (${vd.requestNumber})`,
      sizeSpecs: vd.designSize || "-",
      quantity: 1,
      needPrinting: Boolean(vd.needPrinting),
      deadline: vd.needBy,
      status: vd.status,
      notes: `Linked from ${vd.department}`,
    }
    setFormData({ ...formData, designItems: [...formData.designItems, entry] })
    setSelectedVideoDesignId("")
  }

  const toggleUtility = (utility: string) => {
    if (!formData || isReadOnly) return
    const exists = formData.utilitiesRequired.includes(utility)
    setFormData({
      ...formData,
      utilitiesRequired: exists
        ? formData.utilitiesRequired.filter((u) => u !== utility)
        : [...formData.utilitiesRequired, utility],
    })
  }

  const statusBadge = (() => {
    switch (formData?.status) {
      case "APPROVED":
        return {
          label: "Proposal Approved",
          cls: "bg-emerald-100 text-emerald-800 border-emerald-200",
          icon: <CheckCircle2 className="w-3.5 h-3.5" />,
        }
      case "SUBMITTED":
        return {
          label: "Pending HOD Approval",
          cls: "bg-amber-100 text-amber-800 border-amber-200",
          icon: <Clock className="w-3.5 h-3.5" />,
        }
      case "REJECTED":
        return {
          label: "Revision Required",
          cls: "bg-rose-100 text-rose-800 border-rose-200",
          icon: <XCircle className="w-3.5 h-3.5" />,
        }
      default:
        if (formData?.rejectionReason) {
          return {
            label: "Revision Required (Draft)",
            cls: "bg-rose-100 text-rose-800 border-rose-200",
            icon: <RotateCcw className="w-3.5 h-3.5" />,
          }
        }
        return {
          label: "Draft",
          cls: "bg-slate-100 text-slate-700 border-slate-200",
          icon: <FileText className="w-3.5 h-3.5" />,
        }
    }
  })()

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-5xl max-h-[94vh] flex flex-col overflow-hidden">
        {/* TOP HEADER */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-teal-500/20 border border-teal-400/30 flex items-center justify-center shrink-0">
              <ClipboardList className="w-5 h-5 text-teal-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-bold uppercase tracking-widest text-teal-300">
                  Event Proposal Hub • ISO BOMSB-MKT-A-850-001-PR01
                </span>
                {formData && (
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusBadge.cls}`}
                  >
                    {statusBadge.icon}
                    {statusBadge.label}
                  </span>
                )}
              </div>
              <h2 className="text-base sm:text-lg font-black truncate mt-0.5">
                {reqInfo?.eventName || eventName}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {formData && (
              <button
                type="button"
                onClick={handleOpenPdf}
                disabled={saving}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
                title="Generate Official BubblesO2 ISO Proposal PDF"
              >
                <FileDown className="w-3.5 h-3.5 text-teal-300" />
                <span className="hidden sm:inline">Proposal PDF</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-slate-200 transition cursor-pointer"
              title="Close Modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* TAB BAR */}
        <div className="px-4 bg-slate-50 border-b border-slate-200 flex items-center gap-1 overflow-x-auto shrink-0">
          {[
            { id: "OVERVIEW_BOOTH" as ProposalTab, label: "1. Overview & Booth", icon: MapPin },
            {
              id: "CHECKLIST" as ProposalTab,
              label: `2. Checklist (${formData?.checklistItems.length || 0})`,
              icon: CheckSquare,
            },
            {
              id: "MERCH_ASSETS" as ProposalTab,
              label: `3. Merch & Assets (${(formData?.merchandiseItems.length || 0) + (formData?.assetItems.length || 0)})`,
              icon: Package,
            },
            {
              id: "DESIGN" as ProposalTab,
              label: `4. Design (${formData?.designItems.length || 0})`,
              icon: Palette,
            },
            {
              id: "MANPOWER_OTHERS" as ProposalTab,
              label: "5. Manpower, Budget & Others",
              icon: Users,
            },
            { id: "APPROVAL" as ProposalTab, label: "6. Approval & PDF", icon: Award },
          ].map((tab) => {
            const Icon = tab.icon
            const active = activeTab === tab.id
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-2.5 text-xs font-semibold border-b-2 flex items-center gap-1.5 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? "border-teal-600 text-teal-700 font-bold bg-white/70"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>

        {/* STATUS ALERTS & LOCK / REVISION BANNERS */}
        {(errorMsg ||
          successMsg ||
          (!loading && isLocked) ||
          (!loading && !isLocked && Boolean(formData?.rejectionReason))) && (
          <div className="px-5 pt-3 space-y-2 shrink-0">
            {errorMsg && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center gap-2 text-xs font-semibold text-rose-800">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
                <span>{errorMsg}</span>
              </div>
            )}
            {successMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs font-semibold text-emerald-800">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{successMsg}</span>
              </div>
            )}
            {!loading && isLocked && formData && (
              <div
                className={`p-3 rounded-xl flex items-start gap-2.5 text-xs border ${
                  formData.status === "APPROVED"
                    ? "bg-emerald-50/90 border-emerald-200 text-emerald-900"
                    : "bg-amber-50/90 border-amber-200 text-amber-900"
                }`}
              >
                <Lock
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    formData.status === "APPROVED" ? "text-emerald-600" : "text-amber-600"
                  }`}
                />
                <div>
                  <span className="font-bold">
                    {formData.status === "APPROVED"
                      ? "Proposal Approved & Locked (Read-Only)"
                      : "Proposal Submitted & Locked (Read-Only)"}
                  </span>
                  <span className="ml-1.5 opacity-90">
                    {formData.status === "APPROVED"
                      ? `Approved by ${formData.approvedBy || "HOD"}${
                          formData.approvedAt
                            ? ` on ${new Date(formData.approvedAt).toLocaleDateString("en-GB", {
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}`
                            : ""
                        }. Proposal details cannot be modified.`
                      : "Awaiting HOD approval. Editing is locked unless an HOD approver returns it for revision."}
                  </span>
                </div>
              </div>
            )}
            {!loading && !isLocked && formData?.rejectionReason && (
              <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl flex items-start gap-2.5 text-xs text-rose-900">
                <RotateCcw className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <div className="space-y-0.5 min-w-0">
                  <p className="font-bold text-rose-950">
                    Revision Requested by {formData.rejectedBy || "HOD"}
                    {formData.rejectedAt
                      ? ` on ${new Date(formData.rejectedAt).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}`
                      : ""}
                  </p>
                  <p className="text-rose-800 whitespace-pre-wrap leading-relaxed">
                    {formData.rejectionReason}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* MAIN SCROLLABLE BODY */}
        <div className="flex-1 overflow-y-auto p-5 space-y-6">
          {loading || !formData ? (
            <div className="py-20 flex flex-col items-center justify-center gap-3 text-slate-500">
              <Loader2 className="w-8 h-8 animate-spin text-teal-600" />
              <p className="text-sm font-medium">Loading Event Proposal &amp; Marketing Catalogs...</p>
            </div>
          ) : (
            <>
              {/* ========================================================= */}
              {/* TAB 1: OVERVIEW & BOOTH SETUP LOCATION                    */}
              {/* ========================================================= */}
              {activeTab === "OVERVIEW_BOOTH" && (
                <div className="space-y-6">
                  {/* Requisition Snapshot */}
                  {reqInfo && (
                    <div className="p-4 rounded-2xl bg-teal-50/60 border border-teal-200 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-[10px] font-bold uppercase text-teal-700">Requisition Ref</span>
                        <p className="font-black text-slate-900 mt-0.5">{reqInfo.requestNumber}</p>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-teal-700">Organizer</span>
                        <p className="font-bold text-slate-900 mt-0.5">{reqInfo.organizer}</p>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-teal-700">Event Type</span>
                        <p className="font-bold text-slate-900 mt-0.5">{reqInfo.eventType}</p>
                      </div>
                      <div>
                        <span className="text-[10px] font-bold uppercase text-teal-700">On-Site PIC</span>
                        <p className="font-bold text-slate-900 mt-0.5">
                          {reqInfo.picContactName} ({reqInfo.picContactNumber})
                        </p>
                      </div>
                    </div>
                  )}

                  {/* ISO Metadata */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Proposal Document No.
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={formData.documentNo}
                        onChange={(e) => setFormData({ ...formData, documentNo: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Proposal Date
                      </label>
                      <input
                        type="date"
                        disabled={isReadOnly}
                        value={formData.proposalDate}
                        onChange={(e) => setFormData({ ...formData, proposalDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Prepared By
                      </label>
                      <input
                        type="text"
                        disabled={isReadOnly}
                        value={formData.preparedBy}
                        onChange={(e) => setFormData({ ...formData, preparedBy: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-900 disabled:bg-slate-50"
                      />
                    </div>
                  </div>

                  {/* Event Objectives & Details */}
                  <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-4">
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <FileText className="w-4 h-4 text-teal-600" />
                      Event Overview &amp; Objectives
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Target Audience
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={formData.targetAudience}
                          onChange={(e) =>
                            setFormData({ ...formData, targetAudience: e.target.value })
                          }
                          placeholder="e.g. Families, Runners, Corporate Visitors"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Expected Crowd / Footfall
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={formData.expectedCrowd}
                          onChange={(e) =>
                            setFormData({ ...formData, expectedCrowd: e.target.value })
                          }
                          placeholder="e.g. 5,000 – 10,000 attendees"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs disabled:bg-slate-50"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Event Summary
                      </label>
                      <textarea
                        rows={2}
                        disabled={isReadOnly}
                        value={formData.eventSummary}
                        onChange={(e) => setFormData({ ...formData, eventSummary: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Objectives &amp; Expected Outcomes
                      </label>
                      <textarea
                        rows={2}
                        disabled={isReadOnly}
                        value={formData.objectives}
                        onChange={(e) => setFormData({ ...formData, objectives: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Tentative Schedule / Program Flow
                      </label>
                      <textarea
                        rows={3}
                        disabled={isReadOnly}
                        value={formData.tentativeSchedule}
                        onChange={(e) =>
                          setFormData({ ...formData, tentativeSchedule: e.target.value })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs font-mono disabled:bg-slate-50"
                      />
                    </div>
                  </div>

                  {/* Booth Setup & Location Details */}
                  <div className="p-4 rounded-2xl border border-teal-200 bg-teal-50/25 space-y-4">
                    <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                      <MapPin className="w-4 h-4 text-teal-600" />
                      Booth Setup &amp; Location Details
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Venue Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={formData.venueName}
                          onChange={(e) => setFormData({ ...formData, venueName: e.target.value })}
                          placeholder="e.g. MITEC Kuala Lumpur / Dataran Merdeka"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Hall / Zone / Floor
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={formData.hallZone}
                          onChange={(e) => setFormData({ ...formData, hallZone: e.target.value })}
                          placeholder="e.g. Hall 3, Main Concourse / Outdoor Zone A"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-50"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Full Venue Address / Map Directions
                      </label>
                      <textarea
                        rows={2}
                        disabled={isReadOnly}
                        value={formData.venueAddress}
                        onChange={(e) => setFormData({ ...formData, venueAddress: e.target.value })}
                        placeholder="Full address, loading bay entrance, parking notes..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-50"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Booth Number
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={formData.boothNumber}
                          onChange={(e) =>
                            setFormData({ ...formData, boothNumber: e.target.value })
                          }
                          placeholder="e.g. B-14 & B-15"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Booth Size / Dimensions
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={formData.boothSize}
                          onChange={(e) => setFormData({ ...formData, boothSize: e.target.value })}
                          placeholder="e.g. 3m x 3m (10ft x 10ft)"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Setup Date &amp; Time
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={formData.setupDateTime}
                          onChange={(e) =>
                            setFormData({ ...formData, setupDateTime: e.target.value })
                          }
                          placeholder="e.g. 27 Nov, 2:00 PM - 6:00 PM"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-50"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1">
                          Teardown Date &amp; Time
                        </label>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          value={formData.teardownDateTime}
                          onChange={(e) =>
                            setFormData({ ...formData, teardownDateTime: e.target.value })
                          }
                          placeholder="e.g. 29 Nov, 6:00 PM onwards"
                          className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-50"
                        />
                      </div>
                    </div>

                    {/* Utilities Required */}
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-2">
                        Utilities &amp; Site Facilities Required
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {UTILITY_PRESETS.map((util) => {
                          const selected = formData.utilitiesRequired.includes(util)
                          return (
                            <button
                              key={util}
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => toggleUtility(util)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                                selected
                                  ? "bg-teal-600 text-white border-teal-600 shadow-2xs"
                                  : "bg-white text-slate-600 border-slate-200 hover:border-teal-300"
                              }`}
                            >
                              {util}
                            </button>
                          )
                        })}
                        {formData.utilitiesRequired
                          .filter((u) => !UTILITY_PRESETS.includes(u))
                          .map((custom) => (
                            <button
                              key={custom}
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => toggleUtility(custom)}
                              className="px-3 py-1.5 rounded-xl text-xs font-bold border bg-teal-600 text-white border-teal-600 flex items-center gap-1 cursor-pointer"
                            >
                              {custom}
                              <X className="w-3 h-3" />
                            </button>
                          ))}
                      </div>
                      {!isReadOnly && (
                        <div className="flex gap-2 mt-2 max-w-md">
                          <input
                            type="text"
                            value={customUtility}
                            onChange={(e) => setCustomUtility(e.target.value)}
                            placeholder="Add custom utility (e.g. Canopy 10x10, Chiller)"
                            className="flex-1 px-3 py-1.5 rounded-xl border border-slate-200 bg-white text-xs"
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && customUtility.trim()) {
                                e.preventDefault()
                                toggleUtility(customUtility.trim())
                                setCustomUtility("")
                              }
                            }}
                          />
                          <button
                            type="button"
                            onClick={() => {
                              if (!customUtility.trim()) return
                              toggleUtility(customUtility.trim())
                              setCustomUtility("")
                            }}
                            className="px-3 py-1.5 rounded-xl bg-slate-800 text-white text-xs font-bold hover:bg-slate-700 cursor-pointer"
                          >
                            Add
                          </button>
                        </div>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Booth Setup Notes &amp; Contractor Instructions
                      </label>
                      <textarea
                        rows={2}
                        disabled={isReadOnly}
                        value={formData.boothNotes}
                        onChange={(e) => setFormData({ ...formData, boothNotes: e.target.value })}
                        placeholder="Vehicle pass requirements, contractor access, carpet/backdrop placement..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-50"
                      />
                    </div>

                    {/* Booth Floorplan / Location Images */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-700">
                          Booth Floorplan / Site Location Photos
                        </label>
                        {!isReadOnly && (
                          <label className="px-3 py-1.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition">
                            {uploadingField === "boothLayoutImages" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>Upload Floorplan / Photo</span>
                            <input
                              type="file"
                              accept="image/*"
                              multiple
                              className="hidden"
                              disabled={uploadingField !== null}
                              onChange={(e) => {
                                handleUploadImages(e.target.files, "boothLayoutImages")
                                e.target.value = ""
                              }}
                            />
                          </label>
                        )}
                      </div>

                      {formData.boothLayoutImages.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          {formData.boothLayoutImages.map((img, idx) => (
                            <div
                              key={img.id || idx}
                              className="p-2.5 rounded-xl border border-slate-200 bg-white space-y-2"
                            >
                              <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-100 border border-slate-100">
                                <img
                                  src={img.imageUrl}
                                  alt={img.title}
                                  className="w-full h-full object-contain cursor-pointer"
                                  onClick={() => setLightboxUrl(img.imageUrl)}
                                />
                                {!isReadOnly && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setFormData({
                                        ...formData,
                                        boothLayoutImages: formData.boothLayoutImages.filter(
                                          (_, i) => i !== idx
                                        ),
                                      })
                                    }
                                    className="absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={img.title}
                                onChange={(e) => {
                                  const next = [...formData.boothLayoutImages]
                                  next[idx] = { ...next[idx], title: e.target.value }
                                  setFormData({ ...formData, boothLayoutImages: next })
                                }}
                                placeholder="Image title (e.g. Hall 3 Floorplan)"
                                className="w-full px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold"
                              />
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={img.caption || ""}
                                onChange={(e) => {
                                  const next = [...formData.boothLayoutImages]
                                  next[idx] = { ...next[idx], caption: e.target.value }
                                  setFormData({ ...formData, boothLayoutImages: next })
                                }}
                                placeholder="Caption / booth pointer notes..."
                                className="w-full px-2.5 py-1 rounded-lg border border-slate-200 text-xs text-slate-600"
                              />
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* TAB 2: CHECKLIST ITEM NAK BAWAK                           */}
              {/* ========================================================= */}
              {activeTab === "CHECKLIST" && (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">
                        Pre-Event &amp; Packing Checklist (Item Nak Bawak)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Track all operational items, tools, documents, and supplies to bring to the event site.
                      </p>
                    </div>
                    {!isReadOnly && (
                      <div className="flex items-center gap-2">
                        {formData.checklistItems.length === 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setFormData({
                                ...formData,
                                checklistItems: STANDARD_CHECKLIST_PRESET.map((item, idx) => ({
                                  ...item,
                                  id: `chk-preset-${Date.now()}-${idx}`,
                                })),
                              })
                            }
                            className="px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Load Standard Checklist</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setFormData({
                              ...formData,
                              checklistItems: [
                                ...formData.checklistItems,
                                {
                                  id: `chk-${Date.now()}`,
                                  itemName: "",
                                  category: "Booth Setup",
                                  quantity: 1,
                                  unit: "pcs",
                                  pic: "",
                                  isPacked: false,
                                  remarks: "",
                                },
                              ],
                            })
                          }
                          className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Checklist Item</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {formData.checklistItems.length === 0 ? (
                    <div className="p-10 rounded-2xl border-2 border-dashed border-slate-200 text-center space-y-2">
                      <CheckSquare className="w-8 h-8 text-slate-300 mx-auto" />
                      <p className="text-sm font-bold text-slate-600">No checklist items yet</p>
                      <p className="text-xs text-slate-400">
                        Click &quot;Load Standard Checklist&quot; or add items manually to track everything needed on-site.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {formData.checklistItems.map((item, idx) => (
                        <div
                          key={item.id || idx}
                          className={`p-3 rounded-2xl border transition grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center ${
                            item.isPacked
                              ? "bg-emerald-50/40 border-emerald-200"
                              : "bg-white border-slate-200"
                          }`}
                        >
                          <div className="md:col-span-1 flex items-center gap-2">
                            <input
                              type="checkbox"
                              disabled={isReadOnly}
                              checked={item.isPacked}
                              onChange={(e) => {
                                const next = [...formData.checklistItems]
                                next[idx] = { ...next[idx], isPacked: e.target.checked }
                                setFormData({ ...formData, checklistItems: next })
                              }}
                              className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                              title="Mark as packed / ready"
                            />
                            <span className="text-[10px] font-bold text-slate-400">#{idx + 1}</span>
                          </div>

                          <div className="md:col-span-3">
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={item.itemName}
                              onChange={(e) => {
                                const next = [...formData.checklistItems]
                                next[idx] = { ...next[idx], itemName: e.target.value }
                                setFormData({ ...formData, checklistItems: next })
                              }}
                              placeholder="Item name..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                            />
                          </div>

                          <div className="md:col-span-2">
                            <select
                              disabled={isReadOnly}
                              value={item.category}
                              onChange={(e) => {
                                const next = [...formData.checklistItems]
                                next[idx] = { ...next[idx], category: e.target.value }
                                setFormData({ ...formData, checklistItems: next })
                              }}
                              className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                            >
                              {CHECKLIST_CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="md:col-span-2 flex gap-1">
                            <input
                              type="number"
                              min={0}
                              disabled={isReadOnly}
                              value={item.quantity}
                              onChange={(e) => {
                                const next = [...formData.checklistItems]
                                next[idx] = { ...next[idx], quantity: Number(e.target.value) || 0 }
                                setFormData({ ...formData, checklistItems: next })
                              }}
                              className="w-16 px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-center font-bold"
                            />
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={item.unit}
                              onChange={(e) => {
                                const next = [...formData.checklistItems]
                                next[idx] = { ...next[idx], unit: e.target.value }
                                setFormData({ ...formData, checklistItems: next })
                              }}
                              placeholder="pcs"
                              className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>

                          <div className="md:col-span-2">
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={item.pic}
                              onChange={(e) => {
                                const next = [...formData.checklistItems]
                                next[idx] = { ...next[idx], pic: e.target.value }
                                setFormData({ ...formData, checklistItems: next })
                              }}
                              placeholder="PIC / Owner"
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>

                          <div className="md:col-span-2 flex items-center gap-1.5">
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={item.remarks || ""}
                              onChange={(e) => {
                                const next = [...formData.checklistItems]
                                next[idx] = { ...next[idx], remarks: e.target.value }
                                setFormData({ ...formData, checklistItems: next })
                              }}
                              placeholder="Remarks"
                              className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData({
                                    ...formData,
                                    checklistItems: formData.checklistItems.filter(
                                      (_, i) => i !== idx
                                    ),
                                  })
                                }
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* ========================================================= */}
              {/* TAB 3: MERCHANDISE & ASSETS (CATALOG PICKER + CUSTOM)     */}
              {/* ========================================================= */}
              {activeTab === "MERCH_ASSETS" && (
                <div className="space-y-6">
                  {/* MERCHANDISE SECTION */}
                  <div className="p-4 rounded-2xl border border-indigo-200 bg-indigo-50/25 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                          <Package className="w-4 h-4 text-indigo-600" />
                          Merchandise Required ({formData.merchandiseItems.length})
                        </h3>
                        <p className="text-xs text-slate-500">
                          Select from live Marketing Merchandise inventory (read-only stock reference) or add custom items.
                        </p>
                      </div>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormData({
                              ...formData,
                              merchandiseItems: [
                                ...formData.merchandiseItems,
                                {
                                  id: `merch-custom-${Date.now()}`,
                                  source: "CUSTOM",
                                  name: "",
                                  unit: "pcs",
                                  quantity: 1,
                                  purpose: "",
                                },
                              ],
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Custom Item</span>
                        </button>
                      )}
                    </div>

                    {/* Catalog Picker Bar */}
                    {!isReadOnly && catalog.merchandise.length > 0 && (
                      <div className="p-3 rounded-xl bg-white border border-indigo-100 space-y-2.5">
                        <div className="grid grid-cols-1 md:grid-cols-12 gap-2">
                          <div className="md:col-span-3 relative">
                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                            <input
                              type="text"
                              value={merchSearch}
                              onChange={(e) => setMerchSearch(e.target.value)}
                              placeholder="Filter merchandise..."
                              className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                            />
                          </div>
                          <div className="md:col-span-4">
                            <select
                              value={selectedMerchId}
                              onChange={(e) => {
                                setSelectedMerchId(e.target.value)
                                setSelectedVariantId("")
                              }}
                              className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
                            >
                              <option value="">-- Select from Marketing Inventory --</option>
                              {filteredMerchCatalog.map((m) => (
                                <option key={m.id} value={m.id}>
                                  {m.name} (Stock: {m.quantity} {m.unit})
                                </option>
                              ))}
                            </select>
                          </div>
                          {selectedMerchObj && selectedMerchObj.variants.length > 0 ? (
                            <div className="md:col-span-2">
                              <select
                                value={selectedVariantId}
                                onChange={(e) => setSelectedVariantId(e.target.value)}
                                className="w-full px-2 py-2 rounded-lg border border-slate-200 text-xs bg-white"
                              >
                                <option value="">Variant...</option>
                                {selectedMerchObj.variants.map((v) => (
                                  <option key={v.id} value={v.id}>
                                    {v.variantName} ({v.quantity})
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <div className="md:col-span-2">
                              <input
                                type="text"
                                value={merchPurpose}
                                onChange={(e) => setMerchPurpose(e.target.value)}
                                placeholder="Purpose (e.g. Giveaway)"
                                className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>
                          )}
                          <div className="md:col-span-1">
                            <input
                              type="number"
                              min={1}
                              value={merchQty}
                              onChange={(e) => setMerchQty(Math.max(1, Number(e.target.value) || 1))}
                              className="w-full px-2 py-2 rounded-lg border border-slate-200 text-xs text-center font-bold"
                            />
                          </div>
                          <div className="md:col-span-2">
                            <button
                              type="button"
                              disabled={!selectedMerchObj}
                              onClick={handleAddCatalogMerch}
                              className="w-full py-2 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                            >
                              + Add to Proposal
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Merchandise List */}
                    {formData.merchandiseItems.length === 0 ? (
                      <p className="text-xs text-slate-400 italic text-center py-4">
                        No merchandise items added yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {formData.merchandiseItems.map((m, idx) => (
                          <div
                            key={m.id || idx}
                            className="p-3 rounded-xl bg-white border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                          >
                            <div className="md:col-span-4 space-y-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    m.source === "CATALOG"
                                      ? "bg-indigo-100 text-indigo-700"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {m.source}
                                </span>
                                {typeof m.availableStock === "number" && (
                                  <span className="text-[10px] text-slate-500">
                                    Live stock: <strong>{m.availableStock}</strong>
                                  </span>
                                )}
                              </div>
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={m.name}
                                onChange={(e) => {
                                  const next = [...formData.merchandiseItems]
                                  next[idx] = { ...next[idx], name: e.target.value }
                                  setFormData({ ...formData, merchandiseItems: next })
                                }}
                                placeholder="Merchandise name..."
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                              />
                              {m.variantName && (
                                <p className="text-[10px] text-indigo-600 font-medium">
                                  Variant: {m.variantName}
                                </p>
                              )}
                            </div>

                            <div className="md:col-span-3 flex gap-1.5">
                              <input
                                type="number"
                                min={1}
                                disabled={isReadOnly}
                                value={m.quantity}
                                onChange={(e) => {
                                  const next = [...formData.merchandiseItems]
                                  next[idx] = {
                                    ...next[idx],
                                    quantity: Math.max(1, Number(e.target.value) || 1),
                                  }
                                  setFormData({ ...formData, merchandiseItems: next })
                                }}
                                className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-center font-bold"
                              />
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={m.unit}
                                onChange={(e) => {
                                  const next = [...formData.merchandiseItems]
                                  next[idx] = { ...next[idx], unit: e.target.value }
                                  setFormData({ ...formData, merchandiseItems: next })
                                }}
                                placeholder="pcs / ctn"
                                className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>

                            <div className="md:col-span-4">
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={m.purpose || ""}
                                onChange={(e) => {
                                  const next = [...formData.merchandiseItems]
                                  next[idx] = { ...next[idx], purpose: e.target.value }
                                  setFormData({ ...formData, merchandiseItems: next })
                                }}
                                placeholder="Purpose / giveaway notes..."
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>

                            <div className="md:col-span-1 flex justify-end">
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormData({
                                      ...formData,
                                      merchandiseItems: formData.merchandiseItems.filter(
                                        (_, i) => i !== idx
                                      ),
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* ASSETS SECTION */}
                  <div className="p-4 rounded-2xl border border-sky-200 bg-sky-50/25 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                          <Layers className="w-4 h-4 text-sky-600" />
                          Event Assets Required ({formData.assetItems.length})
                        </h3>
                        <p className="text-xs text-slate-500">
                          Select booth fixtures, audio/visual gear, or tents from Marketing Assets or add custom assets.
                        </p>
                      </div>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormData({
                              ...formData,
                              assetItems: [
                                ...formData.assetItems,
                                {
                                  id: `asset-custom-${Date.now()}`,
                                  source: "CUSTOM",
                                  name: "",
                                  unit: "units",
                                  quantity: 1,
                                  notes: "",
                                },
                              ],
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-white hover:bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Custom Asset</span>
                        </button>
                      )}
                    </div>

                    {/* Asset Catalog Picker Bar */}
                    {!isReadOnly && catalog.assets.length > 0 && (
                      <div className="p-3 rounded-xl bg-white border border-sky-100 grid grid-cols-1 md:grid-cols-12 gap-2">
                        <div className="md:col-span-3 relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                          <input
                            type="text"
                            value={assetSearch}
                            onChange={(e) => setAssetSearch(e.target.value)}
                            placeholder="Filter assets / code..."
                            className="w-full pl-8 pr-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                        <div className="md:col-span-4">
                          <select
                            value={selectedAssetId}
                            onChange={(e) => setSelectedAssetId(e.target.value)}
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
                          >
                            <option value="">-- Select from Marketing Assets --</option>
                            {filteredAssetCatalog.map((a) => (
                              <option key={a.id} value={a.id}>
                                [{a.assetCode}] {a.name} (Avail: {a.availableQuantity}/{a.totalQuantity})
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="md:col-span-2">
                          <input
                            type="text"
                            value={assetNotes}
                            onChange={(e) => setAssetNotes(e.target.value)}
                            placeholder="Usage notes..."
                            className="w-full px-2.5 py-2 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                        <div className="md:col-span-1">
                          <input
                            type="number"
                            min={1}
                            value={assetQty}
                            onChange={(e) => setAssetQty(Math.max(1, Number(e.target.value) || 1))}
                            className="w-full px-2 py-2 rounded-lg border border-slate-200 text-xs text-center font-bold"
                          />
                        </div>
                        <div className="md:col-span-2">
                          <button
                            type="button"
                            disabled={!selectedAssetId}
                            onClick={handleAddCatalogAsset}
                            className="w-full py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer"
                          >
                            + Add Asset
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Asset List */}
                    {formData.assetItems.length === 0 ? (
                      <p className="text-xs text-slate-400 italic text-center py-4">
                        No event assets added yet.
                      </p>
                    ) : (
                      <div className="space-y-2">
                        {formData.assetItems.map((a, idx) => (
                          <div
                            key={a.id || idx}
                            className="p-3 rounded-xl bg-white border border-slate-200 grid grid-cols-1 md:grid-cols-12 gap-2 items-center"
                          >
                            <div className="md:col-span-4 space-y-1">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    a.source === "CATALOG"
                                      ? "bg-sky-100 text-sky-700"
                                      : "bg-slate-100 text-slate-600"
                                  }`}
                                >
                                  {a.assetCode || a.source}
                                </span>
                                {typeof a.availableQuantity === "number" && (
                                  <span className="text-[10px] text-slate-500">
                                    Avail: <strong>{a.availableQuantity}</strong>
                                  </span>
                                )}
                                {a.condition && (
                                  <span className="text-[10px] text-emerald-700 font-semibold">
                                    • {a.condition}
                                  </span>
                                )}
                              </div>
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={a.name}
                                onChange={(e) => {
                                  const next = [...formData.assetItems]
                                  next[idx] = { ...next[idx], name: e.target.value }
                                  setFormData({ ...formData, assetItems: next })
                                }}
                                placeholder="Asset name..."
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                              />
                            </div>

                            <div className="md:col-span-3 flex gap-1.5">
                              <input
                                type="number"
                                min={1}
                                disabled={isReadOnly}
                                value={a.quantity}
                                onChange={(e) => {
                                  const next = [...formData.assetItems]
                                  next[idx] = {
                                    ...next[idx],
                                    quantity: Math.max(1, Number(e.target.value) || 1),
                                  }
                                  setFormData({ ...formData, assetItems: next })
                                }}
                                className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-center font-bold"
                              />
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={a.unit}
                                onChange={(e) => {
                                  const next = [...formData.assetItems]
                                  next[idx] = { ...next[idx], unit: e.target.value }
                                  setFormData({ ...formData, assetItems: next })
                                }}
                                placeholder="units"
                                className="flex-1 px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>

                            <div className="md:col-span-4">
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={a.notes || ""}
                                onChange={(e) => {
                                  const next = [...formData.assetItems]
                                  next[idx] = { ...next[idx], notes: e.target.value }
                                  setFormData({ ...formData, assetItems: next })
                                }}
                                placeholder="Placement / loan remarks..."
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>

                            <div className="md:col-span-1 flex justify-end">
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormData({
                                      ...formData,
                                      assetItems: formData.assetItems.filter((_, i) => i !== idx),
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* TAB 4: DESIGN & COLLATERALS                               */}
              {/* ========================================================= */}
              {activeTab === "DESIGN" && (
                <div className="space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-slate-900">
                        Design &amp; Collaterals Requirements
                      </h3>
                      <p className="text-xs text-slate-500">
                        Specify required event designs (backdrop, bunting, flyers, social visuals) or link existing Video &amp; Design tickets.
                      </p>
                    </div>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() =>
                          setFormData({
                            ...formData,
                            designItems: [
                              ...formData.designItems,
                              {
                                id: `des-${Date.now()}`,
                                source: "CUSTOM",
                                designType: "Backdrop",
                                title: "",
                                sizeSpecs: "",
                                quantity: 1,
                                needPrinting: true,
                                deadline: "",
                                status: "PENDING",
                                notes: "",
                              },
                            ],
                          })
                        }
                        className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Design Deliverable</span>
                      </button>
                    )}
                  </div>

                  {/* Link existing Video & Design Requisition */}
                  {!isReadOnly && catalog.videoDesignRequests.length > 0 && (
                    <div className="p-3 rounded-2xl bg-fuchsia-50/50 border border-fuchsia-200 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                      <select
                        value={selectedVideoDesignId}
                        onChange={(e) => setSelectedVideoDesignId(e.target.value)}
                        className="flex-1 px-3 py-2 rounded-xl border border-fuchsia-200 bg-white text-xs font-semibold"
                      >
                        <option value="">-- Link an Existing Video &amp; Design Requisition --</option>
                        {catalog.videoDesignRequests.map((vd) => (
                          <option key={vd.id} value={vd.id}>
                            [{vd.requestNumber}] {vd.type} — {vd.designType || vd.videoType || "General"} (Status: {vd.status}, Due: {vd.needBy})
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={!selectedVideoDesignId}
                        onClick={handleLinkVideoDesign}
                        className="px-4 py-2 rounded-xl bg-fuchsia-600 hover:bg-fuchsia-700 disabled:opacity-40 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                      >
                        + Link Ticket
                      </button>
                    </div>
                  )}

                  {/* Design Deliverables List */}
                  {formData.designItems.length === 0 ? (
                    <div className="p-8 rounded-2xl border-2 border-dashed border-slate-200 text-center space-y-1">
                      <Palette className="w-7 h-7 text-slate-300 mx-auto" />
                      <p className="text-xs font-bold text-slate-600">No design items listed yet</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {formData.designItems.map((d, idx) => (
                        <div
                          key={d.id || idx}
                          className="p-3.5 rounded-2xl bg-white border border-slate-200 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-fuchsia-50 text-fuchsia-700 border border-fuchsia-200">
                                {d.requestNumber || `Design #${idx + 1}`}
                              </span>
                            </div>
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData({
                                    ...formData,
                                    designItems: formData.designItems.filter((_, i) => i !== idx),
                                  })
                                }
                                className="p-1 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                Design Type
                              </label>
                              <select
                                disabled={isReadOnly}
                                value={d.designType}
                                onChange={(e) => {
                                  const next = [...formData.designItems]
                                  next[idx] = { ...next[idx], designType: e.target.value }
                                  setFormData({ ...formData, designItems: next })
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
                              >
                                {DESIGN_TYPES.map((t) => (
                                  <option key={t} value={t}>
                                    {t}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div className="lg:col-span-2">
                              <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                Deliverable Title / Content
                              </label>
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={d.title}
                                onChange={(e) => {
                                  const next = [...formData.designItems]
                                  next[idx] = { ...next[idx], title: e.target.value }
                                  setFormData({ ...formData, designItems: next })
                                }}
                                placeholder="e.g. Main Booth 10x8ft Backdrop (Bubbles O2 Hydration)"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                Size / Specs
                              </label>
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={d.sizeSpecs}
                                onChange={(e) => {
                                  const next = [...formData.designItems]
                                  next[idx] = { ...next[idx], sizeSpecs: e.target.value }
                                  setFormData({ ...formData, designItems: next })
                                }}
                                placeholder="e.g. 2ft x 6ft / A5"
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end">
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                Qty
                              </label>
                              <input
                                type="number"
                                min={1}
                                disabled={isReadOnly}
                                value={d.quantity}
                                onChange={(e) => {
                                  const next = [...formData.designItems]
                                  next[idx] = {
                                    ...next[idx],
                                    quantity: Math.max(1, Number(e.target.value) || 1),
                                  }
                                  setFormData({ ...formData, designItems: next })
                                }}
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold"
                              />
                            </div>
                            <div className="flex items-center gap-2 pb-1.5">
                              <input
                                type="checkbox"
                                disabled={isReadOnly}
                                checked={d.needPrinting}
                                onChange={(e) => {
                                  const next = [...formData.designItems]
                                  next[idx] = { ...next[idx], needPrinting: e.target.checked }
                                  setFormData({ ...formData, designItems: next })
                                }}
                                className="w-4 h-4 accent-teal-600 cursor-pointer"
                              />
                              <span className="text-xs font-semibold text-slate-700">Need Printing</span>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                Deadline
                              </label>
                              <input
                                type="date"
                                disabled={isReadOnly}
                                value={d.deadline || ""}
                                onChange={(e) => {
                                  const next = [...formData.designItems]
                                  next[idx] = { ...next[idx], deadline: e.target.value }
                                  setFormData({ ...formData, designItems: next })
                                }}
                                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                Status
                              </label>
                              <select
                                disabled={isReadOnly}
                                value={d.status}
                                onChange={(e) => {
                                  const next = [...formData.designItems]
                                  next[idx] = { ...next[idx], status: e.target.value }
                                  setFormData({ ...formData, designItems: next })
                                }}
                                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                              >
                                <option value="PENDING">PENDING</option>
                                <option value="IN_PROGRESS">IN PROGRESS</option>
                                <option value="READY">READY</option>
                                <option value="PRINTED">PRINTED</option>
                              </select>
                            </div>
                            <div>
                              <label className="block text-[10px] font-bold text-slate-500 mb-0.5">
                                Notes
                              </label>
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={d.notes || ""}
                                onChange={(e) => {
                                  const next = [...formData.designItems]
                                  next[idx] = { ...next[idx], notes: e.target.value }
                                  setFormData({ ...formData, designItems: next })
                                }}
                                placeholder="Remarks..."
                                className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Design Reference Images */}
                  <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/50 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-slate-700">
                        Design Reference / Mockup Images
                      </label>
                      {!isReadOnly && (
                        <label className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                          {uploadingField === "designReferenceImages" ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>Upload Mockup / Ref</span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            className="hidden"
                            disabled={uploadingField !== null}
                            onChange={(e) => {
                              handleUploadImages(e.target.files, "designReferenceImages")
                              e.target.value = ""
                            }}
                          />
                        </label>
                      )}
                    </div>

                    {formData.designReferenceImages.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {formData.designReferenceImages.map((img, idx) => (
                          <div
                            key={img.id || idx}
                            className="p-2.5 rounded-xl border border-slate-200 bg-white space-y-2"
                          >
                            <div className="relative aspect-video rounded-lg overflow-hidden bg-slate-100">
                              <img
                                src={img.imageUrl}
                                alt={img.title}
                                className="w-full h-full object-contain cursor-pointer"
                                onClick={() => setLightboxUrl(img.imageUrl)}
                              />
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormData({
                                      ...formData,
                                      designReferenceImages:
                                        formData.designReferenceImages.filter((_, i) => i !== idx),
                                    })
                                  }
                                  className="absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={img.title}
                              onChange={(e) => {
                                const next = [...formData.designReferenceImages]
                                next[idx] = { ...next[idx], title: e.target.value }
                                setFormData({ ...formData, designReferenceImages: next })
                              }}
                              placeholder="Mockup title..."
                              className="w-full px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* TAB 5: MANPOWER, ESTIMATED BUDGET & OTHERS                */}
              {/* ========================================================= */}
              {activeTab === "MANPOWER_OTHERS" && (
                <div className="space-y-6">
                  {/* Core Team */}
                  <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                        <Users className="w-4 h-4 text-teal-600" />
                        Core Team Assigned ({formData.coreTeam.length})
                      </h3>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormData({
                              ...formData,
                              coreTeam: [
                                ...formData.coreTeam,
                                {
                                  id: `core-${Date.now()}`,
                                  name: "",
                                  department: "Marketing",
                                  role: "Booth Crew",
                                  contact: "",
                                },
                              ],
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 border border-teal-200 text-teal-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Staff</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {formData.coreTeam.map((member, idx) => (
                        <div
                          key={member.id || idx}
                          className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                        >
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={member.name}
                            onChange={(e) => {
                              const next = [...formData.coreTeam]
                              next[idx] = { ...next[idx], name: e.target.value }
                              setFormData({ ...formData, coreTeam: next })
                            }}
                            placeholder="Staff Name"
                            className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                          />
                          <select
                            disabled={isReadOnly}
                            value={member.department}
                            onChange={(e) => {
                              const next = [...formData.coreTeam]
                              next[idx] = { ...next[idx], department: e.target.value }
                              setFormData({ ...formData, coreTeam: next })
                            }}
                            className="sm:col-span-3 px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                          >
                            {DEPARTMENTS.map((dept) => (
                              <option key={dept} value={dept}>
                                {dept}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            value={member.role}
                            onChange={(e) => {
                              const next = [...formData.coreTeam]
                              next[idx] = { ...next[idx], role: e.target.value }
                              setFormData({ ...formData, coreTeam: next })
                            }}
                            placeholder="Role (e.g. PIC, Media, Sales)"
                            className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                          <div className="sm:col-span-2 flex items-center gap-1">
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={member.contact || ""}
                              onChange={(e) => {
                                const next = [...formData.coreTeam]
                                next[idx] = { ...next[idx], contact: e.target.value }
                                setFormData({ ...formData, coreTeam: next })
                              }}
                              placeholder="Phone"
                              className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  setFormData({
                                    ...formData,
                                    coreTeam: formData.coreTeam.filter((_, i) => i !== idx),
                                  })
                                }
                                className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Additional Manpower Required */}
                  <div className="p-4 rounded-2xl border border-amber-200 bg-amber-50/30 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <UserPlus className="w-5 h-5 text-amber-600" />
                        <div>
                          <h3 className="text-sm font-black text-slate-900">
                            Additional Manpower Required?
                          </h3>
                          <p className="text-xs text-slate-500">
                            Toggle on if extra staff or promoters from other departments / part-timers are needed.
                          </p>
                        </div>
                      </div>

                      <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          disabled={isReadOnly}
                          checked={formData.needsAdditionalManpower}
                          onChange={(e) => {
                            const checked = e.target.checked
                            setFormData({
                              ...formData,
                              needsAdditionalManpower: checked,
                              additionalManpowerList:
                                checked && formData.additionalManpowerList.length === 0
                                  ? [
                                      {
                                        id: `mp-${Date.now()}`,
                                        department: "Any Department",
                                        role: "Booth Activation Crew",
                                        headcount: 2,
                                        shiftOrDates: "",
                                        justification: "",
                                      },
                                    ]
                                  : formData.additionalManpowerList,
                            })
                          }}
                          className="w-5 h-5 accent-amber-600 rounded cursor-pointer"
                        />
                        <span className="text-xs font-black text-amber-900">
                          {formData.needsAdditionalManpower
                            ? `YES (+${computedExtraManpower} Pax)`
                            : "No Extra Manpower Needed"}
                        </span>
                      </label>
                    </div>

                    {formData.needsAdditionalManpower && (
                      <div className="space-y-2.5">
                        {formData.additionalManpowerList.map((mp, idx) => (
                          <div
                            key={mp.id || idx}
                            className="p-3 rounded-xl bg-white border border-amber-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                          >
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={mp.department}
                              onChange={(e) => {
                                const next = [...formData.additionalManpowerList]
                                next[idx] = { ...next[idx], department: e.target.value }
                                setFormData({ ...formData, additionalManpowerList: next })
                              }}
                              placeholder="Dept / Source"
                              className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold"
                            />
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={mp.role}
                              onChange={(e) => {
                                const next = [...formData.additionalManpowerList]
                                next[idx] = { ...next[idx], role: e.target.value }
                                setFormData({ ...formData, additionalManpowerList: next })
                              }}
                              placeholder="Role needed (e.g. Promoter, Runner)"
                              className="sm:col-span-3 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                            <div className="sm:col-span-1">
                              <input
                                type="number"
                                min={1}
                                disabled={isReadOnly}
                                value={mp.headcount}
                                onChange={(e) => {
                                  const next = [...formData.additionalManpowerList]
                                  next[idx] = {
                                    ...next[idx],
                                    headcount: Math.max(1, Number(e.target.value) || 1),
                                  }
                                  setFormData({ ...formData, additionalManpowerList: next })
                                }}
                                className="w-full px-2 py-1.5 rounded-lg border border-slate-200 text-xs text-center font-black"
                                title="Headcount (Pax)"
                              />
                            </div>
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={mp.shiftOrDates}
                              onChange={(e) => {
                                const next = [...formData.additionalManpowerList]
                                next[idx] = { ...next[idx], shiftOrDates: e.target.value }
                                setFormData({ ...formData, additionalManpowerList: next })
                              }}
                              placeholder="Dates / Shift (e.g. 9am-6pm)"
                              className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                            <div className="sm:col-span-4 flex items-center gap-1.5">
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={mp.justification || ""}
                                onChange={(e) => {
                                  const next = [...formData.additionalManpowerList]
                                  next[idx] = { ...next[idx], justification: e.target.value }
                                  setFormData({ ...formData, additionalManpowerList: next })
                                }}
                                placeholder="Justification / notes"
                                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormData({
                                      ...formData,
                                      additionalManpowerList:
                                        formData.additionalManpowerList.filter((_, i) => i !== idx),
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}

                        {!isReadOnly && (
                          <button
                            type="button"
                            onClick={() =>
                              setFormData({
                                ...formData,
                                additionalManpowerList: [
                                  ...formData.additionalManpowerList,
                                  {
                                    id: `mp-${Date.now()}`,
                                    department: "Any Department",
                                    role: "",
                                    headcount: 1,
                                    shiftOrDates: "",
                                    justification: "",
                                  },
                                ],
                              })
                            }
                            className="px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Add Manpower Request Row</span>
                          </button>
                        )}
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Manpower Briefing / Attire Notes
                      </label>
                      <textarea
                        rows={2}
                        disabled={isReadOnly}
                        value={formData.manpowerNotes}
                        onChange={(e) => setFormData({ ...formData, manpowerNotes: e.target.value })}
                        placeholder="Dress code (Bubbles O2 corporate tee), reporting time, meal arrangements..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-xs disabled:bg-slate-50"
                      />
                    </div>
                  </div>

                  {/* Estimated Budget (Optional) */}
                  <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/25 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-slate-900 flex items-center gap-2">
                          <Wallet className="w-4 h-4 text-emerald-600" />
                          Estimated Budget Breakdown (Optional)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Total Estimated:{" "}
                          <strong className="text-emerald-800">
                            RM{" "}
                            {computedBudgetTotal.toLocaleString("en-MY", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </strong>
                        </p>
                      </div>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() =>
                            setFormData({
                              ...formData,
                              budgetItems: [
                                ...formData.budgetItems,
                                {
                                  id: `bud-${Date.now()}`,
                                  category: "BOOTH / RENTAL",
                                  description: "",
                                  estimatedAmount: 0,
                                  remarks: "",
                                },
                              ],
                            })
                          }
                          className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Add Budget Item</span>
                        </button>
                      )}
                    </div>

                    {formData.budgetItems.length > 0 && (
                      <div className="space-y-2">
                        {formData.budgetItems.map((b, idx) => (
                          <div
                            key={b.id || idx}
                            className="p-2.5 rounded-xl bg-white border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-2 items-center"
                          >
                            <select
                              disabled={isReadOnly}
                              value={b.category}
                              onChange={(e) => {
                                const next = [...formData.budgetItems]
                                next[idx] = { ...next[idx], category: e.target.value }
                                setFormData({ ...formData, budgetItems: next })
                              }}
                              className="sm:col-span-3 px-2 py-1.5 rounded-lg border border-slate-200 text-xs bg-white font-semibold"
                            >
                              {BUDGET_CATEGORIES.map((c) => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              disabled={isReadOnly}
                              value={b.description}
                              onChange={(e) => {
                                const next = [...formData.budgetItems]
                                next[idx] = { ...next[idx], description: e.target.value }
                                setFormData({ ...formData, budgetItems: next })
                              }}
                              placeholder="Item description..."
                              className="sm:col-span-4 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs"
                            />
                            <input
                              type="number"
                              min={0}
                              step="0.01"
                              disabled={isReadOnly}
                              value={b.estimatedAmount}
                              onChange={(e) => {
                                const next = [...formData.budgetItems]
                                next[idx] = {
                                  ...next[idx],
                                  estimatedAmount: Math.max(0, Number(e.target.value) || 0),
                                }
                                setFormData({ ...formData, budgetItems: next })
                              }}
                              placeholder="0.00"
                              className="sm:col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs text-right font-bold"
                            />
                            <div className="sm:col-span-3 flex items-center gap-1">
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={b.remarks || ""}
                                onChange={(e) => {
                                  const next = [...formData.budgetItems]
                                  next[idx] = { ...next[idx], remarks: e.target.value }
                                  setFormData({ ...formData, budgetItems: next })
                                }}
                                placeholder="Remarks"
                                className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-slate-200 text-xs"
                              />
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormData({
                                      ...formData,
                                      budgetItems: formData.budgetItems.filter((_, i) => i !== idx),
                                    })
                                  }
                                  className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Others & Safety */}
                  <div className="p-4 rounded-2xl border border-slate-200 bg-white space-y-4">
                    <h3 className="text-sm font-black text-slate-900">
                      Others, Safety &amp; Supporting Attachments
                    </h3>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Other Notes / Special Arrangements
                      </label>
                      <textarea
                        rows={3}
                        disabled={isReadOnly}
                        value={formData.otherNotes}
                        onChange={(e) => setFormData({ ...formData, otherNotes: e.target.value })}
                        placeholder="VIP visits, media collaborations, special permits, parking passes, etc."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs disabled:bg-slate-50"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Safety, Weather &amp; Contingency Notes
                      </label>
                      <textarea
                        rows={2}
                        disabled={isReadOnly}
                        value={formData.safetyAndRiskNotes}
                        onChange={(e) =>
                          setFormData({ ...formData, safetyAndRiskNotes: e.target.value })
                        }
                        placeholder="Rain contingency, crowd control, electrical safety, emergency contacts..."
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-xs disabled:bg-slate-50"
                      />
                    </div>

                    {/* General Supporting Attachments */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                          <Paperclip className="w-3.5 h-3.5 text-slate-500" />
                          Supporting Documents (PDF / Images)
                        </label>
                        {!isReadOnly && (
                          <label className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer">
                            {uploadingField === "otherAttachments" ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>Attach File</span>
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              multiple
                              className="hidden"
                              disabled={uploadingField !== null}
                              onChange={(e) => {
                                handleUploadAttachment(e.target.files)
                                e.target.value = ""
                              }}
                            />
                          </label>
                        )}
                      </div>
                      {formData.otherAttachments.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {formData.otherAttachments.map((att, idx) => (
                            <div
                              key={att.id || idx}
                              className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                            >
                              <a
                                href={att.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-teal-700 hover:underline flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                <span className="max-w-[200px] truncate">{att.name}</span>
                              </a>
                              {!isReadOnly && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setFormData({
                                      ...formData,
                                      otherAttachments: formData.otherAttachments.filter(
                                        (_, i) => i !== idx
                                      ),
                                    })
                                  }
                                  className="text-rose-500 hover:text-rose-700 cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* ========================================================= */}
              {/* TAB 6: APPROVAL WORKFLOW & OFFICIAL PDF EXPORT            */}
              {/* ========================================================= */}
              {activeTab === "APPROVAL" && (
                <div className="max-w-2xl mx-auto space-y-5">
                  {/* Proposal Readiness Summary */}
                  <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-black text-slate-900">
                        Proposal Readiness Summary
                      </h3>
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${statusBadge.cls}`}
                      >
                        {statusBadge.icon}
                        {statusBadge.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                      <div className="p-3 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          Venue &amp; Booth
                        </span>
                        <p className="font-bold text-slate-900 mt-0.5 truncate">
                          {formData.venueName || "Not set"}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {formData.boothNumber ? `Booth ${formData.boothNumber}` : "No booth no."}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          Packing Checklist
                        </span>
                        <p className="font-black text-slate-900 mt-0.5">
                          {formData.checklistItems.length} item(s)
                        </p>
                        <p className="text-[10px] text-emerald-600 font-semibold">
                          {formData.checklistItems.filter((c) => c.isPacked).length} ready
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          Merch &amp; Assets
                        </span>
                        <p className="font-black text-slate-900 mt-0.5">
                          {formData.merchandiseItems.length} Merch • {formData.assetItems.length} Asset
                        </p>
                        <p className="text-[10px] text-slate-500">Catalog &amp; custom</p>
                      </div>
                      <div className="p-3 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          Design Deliverables
                        </span>
                        <p className="font-black text-slate-900 mt-0.5">
                          {formData.designItems.length} item(s)
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {formData.designReferenceImages.length} ref image(s)
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          Manpower Plan
                        </span>
                        <p className="font-black text-slate-900 mt-0.5">
                          {formData.coreTeam.length} Core Staff
                        </p>
                        <p className="text-[10px] text-amber-700 font-semibold">
                          {formData.needsAdditionalManpower
                            ? `+${computedExtraManpower} Additional Requested`
                            : "No extra required"}
                        </p>
                      </div>
                      <div className="p-3 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-slate-400">
                          Estimated Budget
                        </span>
                        <p className="font-black text-emerald-700 mt-0.5">
                          RM{" "}
                          {computedBudgetTotal.toLocaleString("en-MY", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </p>
                        <p className="text-[10px] text-slate-500">
                          {formData.budgetItems.length} line item(s)
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Workflow Actions Card (Mirrors Post-Event Report HOD Workflow) */}
                  <div className="border border-slate-200 rounded-2xl p-6 bg-slate-50 text-center max-w-2xl mx-auto space-y-4">
                    <div className="w-14 h-14 rounded-2xl bg-teal-100 text-teal-800 flex items-center justify-center mx-auto shadow-sm">
                      <ShieldCheck className="w-7 h-7" />
                    </div>

                    <div>
                      <h3 className="text-base font-bold text-slate-900">
                        Proposal Status: <span className="text-teal-700">{statusBadge.label}</span>
                      </h3>
                      <p className="text-xs text-slate-500 mt-1">
                        {formData.status === "APPROVED"
                          ? `This proposal has been formally reviewed and approved by ${formData.approvedBy || "HOD"}${
                              formData.approvedAt
                                ? ` on ${new Date(formData.approvedAt).toLocaleDateString("en-GB", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })}`
                                : ""
                            }.`
                          : formData.status === "SUBMITTED"
                          ? `Submitted by ${formData.submittedBy || formData.preparedBy}${
                              formData.submittedAt
                                ? ` on ${new Date(formData.submittedAt).toLocaleDateString("en-GB", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })}`
                                : ""
                            }. Awaiting HOD review and sign-off.`
                          : "This proposal is currently in draft status. Complete all booth details, checklists, merchandise, assets, designs, and manpower plans before submitting to HOD."}
                      </p>

                      {formData.status === "APPROVED" && formData.approvalSignatureUrl && (
                        <div className="mt-3 inline-flex flex-col items-center rounded-xl border border-emerald-200 bg-white px-5 py-2.5 shadow-xs">
                          <img
                            src={formData.approvalSignatureUrl}
                            alt={`Signature of ${formData.approvedBy || "HOD"}`}
                            className="h-12 max-w-[180px] object-contain"
                          />
                          <span className="mt-1 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                            Verified Digital Signature
                          </span>
                        </div>
                      )}

                      {formData.status === "APPROVED" && formData.approvalRemarks && (
                        <p className="mt-3 text-xs text-emerald-900 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200 text-left">
                          <strong>HOD Remarks:</strong> {formData.approvalRemarks}
                        </p>
                      )}
                    </div>

                    {/* Primary Action Row */}
                    <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                      {(formData.status === "DRAFT" || formData.status === "REJECTED") && (
                        <>
                          <button
                            type="button"
                            disabled={saving || submitting}
                            onClick={() => handleSaveDraft(false)}
                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                          >
                            {saving ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Save className="w-4 h-4" />
                            )}
                            <span>Save Draft</span>
                          </button>

                          <button
                            type="button"
                            disabled={saving || submitting}
                            onClick={handleSubmitForApproval}
                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer"
                          >
                            {submitting ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <Send className="w-4 h-4 text-emerald-400" />
                            )}
                            <span>
                              {formData.rejectionReason || formData.status === "REJECTED"
                                ? "Resubmit For HOD Approval"
                                : "Submit For Approval"}
                            </span>
                          </button>
                        </>
                      )}

                      {formData.status === "SUBMITTED" && canApproveProposal && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setShowApproveConfirm((prev) => !prev)
                              setShowRevisionForm(false)
                              setErrorMsg(null)
                            }}
                            disabled={reviewing}
                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                          >
                            <ShieldCheck className="w-4 h-4" />
                            <span>Approve Proposal (HOD Action)</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShowRevisionForm((prev) => !prev)
                              setShowApproveConfirm(false)
                              setErrorMsg(null)
                            }}
                            disabled={reviewing}
                            className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-4 h-4" />
                            <span>Return for Revision</span>
                          </button>
                        </>
                      )}
                    </div>

                    {/* HOD Confirmation & Sign-Off Panel */}
                    {formData.status === "SUBMITTED" && canApproveProposal && showApproveConfirm && (
                      <div className="mt-4 text-left bg-white border border-emerald-200 rounded-xl p-4 space-y-3 shadow-xs">
                        <div>
                          <h4 className="text-xs font-bold text-emerald-950">
                            Confirm HOD Approval &amp; Sign-Off
                          </h4>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Your account name and registered digital signature will be stamped onto the official ISO Proposal PDF and the proposal will be permanently locked.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400">
                              Approving Officer
                            </span>
                            <span className="block text-xs font-bold text-slate-900 mt-1">
                              {currentUserName}
                            </span>
                          </div>

                          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                            <span className="block text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-1">
                              Registered Digital Signature
                            </span>
                            {currentUserSignatureUrl ? (
                              <div className="flex items-center gap-2">
                                <div className="bg-white border border-slate-200 rounded-md px-2.5 py-1">
                                  <img
                                    src={currentUserSignatureUrl}
                                    alt="Your registered signature"
                                    className="h-10 max-w-[140px] object-contain"
                                  />
                                </div>
                                <span className="text-[10px] font-semibold text-emerald-700">
                                  Ready to stamp
                                </span>
                              </div>
                            ) : (
                              <p className="text-[11px] text-amber-700 font-medium leading-snug">
                                No signature on file. Your name and approval date will still be stamped; a superadmin can register your signature in User Management.
                              </p>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-bold text-emerald-950 mb-1">
                            Approval Remarks (Optional)
                          </label>
                          <textarea
                            rows={2}
                            value={approvalRemarksInput}
                            onChange={(e) => setApprovalRemarksInput(e.target.value)}
                            placeholder="e.g. Approved to proceed with booth setup & crew..."
                            className="w-full text-xs px-3 py-2 border border-emerald-200 rounded-lg outline-none focus:ring-2 focus:ring-emerald-400 bg-emerald-50/20"
                          />
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setShowApproveConfirm(false)}
                            disabled={reviewing}
                            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleApprove}
                            disabled={reviewing}
                            className="px-4 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
                          >
                            {reviewing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <ShieldCheck className="w-3.5 h-3.5" />
                            )}
                            <span>Confirm &amp; Approve Proposal</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* HOD Return for Revision Panel */}
                    {formData.status === "SUBMITTED" && canApproveProposal && showRevisionForm && (
                      <div className="mt-4 text-left bg-white border border-rose-200 rounded-xl p-4 space-y-3 shadow-xs">
                        <div>
                          <label className="block text-xs font-bold text-rose-950 mb-1">
                            Revision Remarks (Required)
                          </label>
                          <textarea
                            rows={3}
                            value={rejectionReasonInput}
                            onChange={(e) => setRejectionReasonInput(e.target.value)}
                            placeholder="Explain what needs to be updated or corrected before re-submission (e.g. revise manpower headcount, attach booth floorplan)..."
                            className="w-full text-xs px-3 py-2 border border-rose-200 rounded-lg outline-none focus:ring-2 focus:ring-rose-400 bg-rose-50/30"
                          />
                        </div>
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowRevisionForm(false)
                              setRejectionReasonInput("")
                            }}
                            disabled={reviewing}
                            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 transition cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleReject}
                            disabled={reviewing || !rejectionReasonInput.trim()}
                            className="px-4 py-1.5 rounded-lg text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            {reviewing ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            <span>Confirm Return to Draft</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {formData.status === "SUBMITTED" && !canApproveProposal && (
                      <p className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2 inline-flex items-center gap-1.5">
                        <Info className="w-3.5 h-3.5 shrink-0" />
                        <span>Awaiting approval from a user with Approve Event Proposal (HOD) access.</span>
                      </p>
                    )}
                  </div>

                  {/* Official BubblesO2 PDF Export Card */}
                  <div className="p-5 rounded-2xl bg-gradient-to-r from-slate-900 to-teal-950 text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-teal-300">
                        Official BubblesO2 ISO Document
                      </p>
                      <h4 className="text-sm font-black mt-0.5">
                        Generate Event Proposal Report (PDF)
                      </h4>
                      <p className="text-xs text-slate-300 mt-1">
                        Includes official BubblesO2 logo header, booth setup &amp; floorplans, checklist, merchandise, assets, designs, manpower, budget &amp; sign-off block.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={handleOpenPdf}
                      className="px-5 py-3 rounded-xl bg-teal-500 hover:bg-teal-400 text-slate-950 font-black text-xs uppercase tracking-wider flex items-center gap-2 shrink-0 transition cursor-pointer shadow-lg"
                    >
                      <FileDown className="w-4 h-4" />
                      <span>Download PDF</span>
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* STICKY FOOTER */}
        {!loading && formData && (
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
            <div className="text-xs text-slate-500">
              Doc No: <strong className="text-slate-800">{formData.documentNo}</strong>
            </div>
            <div className="flex items-center gap-2">
              {isLocked ? (
                <span className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-slate-200/80 text-slate-600 flex items-center gap-1.5 select-none">
                  <Lock className="w-3.5 h-3.5" />
                  <span>
                    {formData.status === "APPROVED" ? "Approved & Locked" : "Locked (Submitted)"}
                  </span>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={saving || submitting}
                  onClick={() => handleSaveDraft(false)}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  {saving ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Save className="w-3.5 h-3.5 text-teal-300" />
                  )}
                  <span>Save Draft</span>
                </button>
              )}
              {activeTab !== "APPROVAL" && (
                <button
                  type="button"
                  onClick={() => setActiveTab("APPROVAL")}
                  className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Award className="w-3.5 h-3.5" />
                  <span>Go to Approval &amp; PDF</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* IMAGE LIGHTBOX */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[60] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt="Preview"
            className="max-w-full max-h-[90vh] rounded-xl object-contain"
          />
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white hover:bg-white/25 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  )
}
