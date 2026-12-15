"use server"

import { prisma } from "@/lib/prisma"
import { revalidatePath } from "next/cache"
import { auth } from "@/auth"
import {
  getAccessInfo,
  canAccessMarketingEvents,
  canApproveMarketingEventProposal,
} from "@/lib/access"
import { uploadMarketingPhotoToR2 } from "@/lib/marketing-r2"
import { logUserAction } from "./audit"
import {
  queueMarketingEmailNotification,
  generateEventProposalNotificationEmail,
} from "@/lib/marketing/marketing-outbox"
import fs from "fs"
import path from "path"

export type ProposalStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED"

export interface ProposalImageItem {
  id: string
  title: string
  imageUrl: string
  caption?: string
}

export interface ProposalChecklistItem {
  id: string
  itemName: string
  category: string
  quantity: number
  unit: string
  pic: string
  isPacked: boolean
  remarks?: string
}

export interface ProposalMerchandiseItem {
  id: string
  source: "CATALOG" | "CUSTOM"
  itemId?: string
  variantId?: string
  variantName?: string
  name: string
  unit: string
  availableStock?: number
  quantity: number
  purpose?: string
}

export interface ProposalAssetItem {
  id: string
  source: "CATALOG" | "CUSTOM"
  assetId?: string
  assetCode?: string
  name: string
  unit: string
  availableQuantity?: number
  condition?: string
  quantity: number
  notes?: string
}

export interface ProposalDesignItem {
  id: string
  source: "LINKED" | "CUSTOM"
  videoDesignId?: string
  requestNumber?: string
  designType: string
  title: string
  sizeSpecs: string
  quantity: number
  needPrinting: boolean
  deadline?: string
  status: string
  notes?: string
}

export interface ProposalCoreTeamMember {
  id: string
  name: string
  department: string
  role: string
  contact?: string
}

export interface ProposalAdditionalManpower {
  id: string
  department: string
  role: string
  headcount: number
  shiftOrDates: string
  justification?: string
}

export interface ProposalBudgetItem {
  id: string
  category: string
  description: string
  estimatedAmount: number
  remarks?: string
}

export interface ProposalAttachmentItem {
  id: string
  name: string
  url: string
  size: number
  type: string
}

export interface EventProposalFormData {
  id?: string
  requisitionId: string
  documentNo: string
  issueNo: string
  proposalDate: string
  preparedBy: string

  // 1. Overview
  eventSummary: string
  objectives: string
  targetAudience: string
  expectedCrowd: string
  tentativeSchedule: string

  // 2. Booth Setup & Location
  venueName: string
  venueAddress: string
  hallZone: string
  boothNumber: string
  boothSize: string
  setupDateTime: string
  teardownDateTime: string
  utilitiesRequired: string[]
  boothNotes: string
  boothLayoutImages: ProposalImageItem[]

  // 3. Checklist
  checklistItems: ProposalChecklistItem[]

  // 4. Merchandise & Assets
  merchandiseItems: ProposalMerchandiseItem[]
  assetItems: ProposalAssetItem[]

  // 5. Design & Collaterals
  designItems: ProposalDesignItem[]
  designReferenceImages: ProposalImageItem[]

  // 6. Manpower
  coreTeam: ProposalCoreTeamMember[]
  needsAdditionalManpower: boolean
  additionalManpowerCount: number
  additionalManpowerList: ProposalAdditionalManpower[]
  manpowerNotes: string

  // 7. Estimated Budget (Optional)
  budgetItems: ProposalBudgetItem[]
  totalEstimatedBudget: number

  // 8. Others
  otherNotes: string
  safetyAndRiskNotes: string
  otherAttachments: ProposalAttachmentItem[]

  // 9. Workflow
  status: ProposalStatus
  submittedBy?: string | null
  submittedAt?: string | null
  approvedBy?: string | null
  approvedAt?: string | null
  approvalRemarks?: string | null
  approvalSignatureUrl?: string | null
  rejectedBy?: string | null
  rejectedAt?: string | null
  rejectionReason?: string | null
}

export interface ProposalCatalogOptions {
  merchandise: Array<{
    id: string
    name: string
    brand: string | null
    category: string | null
    unit: string
    quantity: number
    location: string
    hasVariants: boolean
    variants: Array<{
      id: string
      variantName: string
      quantity: number
      sku: string | null
    }>
  }>
  assets: Array<{
    id: string
    assetCode: string
    name: string
    category: string
    location: string
    totalQuantity: number
    availableQuantity: number
    unit: string
    condition: string
  }>
  videoDesignRequests: Array<{
    id: string
    requestNumber: string
    type: string
    designType: string | null
    videoType: string | null
    designSize: string | null
    designDetails: string | null
    videoDetails: string | null
    needPrinting: boolean | null
    needBy: string
    status: string
    department: string
  }>
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

function round2(n: number): number {
  return Math.round((Number.isFinite(n) ? n : 0) * 100) / 100
}

function formatDateRange(from: Date | null | undefined, to: Date | null | undefined): string {
  const fmt = (d: Date) =>
    d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
  if (from && to) {
    const a = fmt(from)
    const b = fmt(to)
    return a === b ? a : `${a} – ${b}`
  }
  if (from) return fmt(from)
  if (to) return fmt(to)
  return "TBA"
}

async function getActorName(fallback = "Staff"): Promise<string> {
  try {
    const session = await auth()
    if (session?.user?.name) return session.user.name
    if (session?.user?.email) return session.user.email
  } catch {
    // outside request scope
  }
  return fallback
}

async function resolveApproverSignatureUrl(approverName?: string | null): Promise<string | null> {
  const clean = approverName?.trim()
  if (!clean) return null
  try {
    const user = await prisma.user.findFirst({
      where: {
        name: { equals: clean, mode: "insensitive" },
        signatureUrl: { not: null },
      },
      select: { signatureUrl: true },
    })
    return user?.signatureUrl || null
  } catch {
    return null
  }
}

async function sendProposalNotifications(params: {
  action: "SUBMITTED" | "APPROVED" | "REJECTED"
  proposal: {
    documentNo: string
    preparedBy: string
    venueName: string | null
    boothNumber: string | null
    additionalManpowerCount: number
    totalEstimatedBudget: number
  }
  requisition: {
    requestNumber: string
    eventName: string
    organizer: string
    eventDateFrom: Date | null
    eventDateTo: Date | null
    email: string
  }
  actorName: string
  remarks?: string | null
}) {
  try {
    const activeRecipients = await prisma.marketingNotificationRecipient.findMany({
      where: {
        isEnabled: true,
        category: { in: ["ALL", "EVENT"] },
      },
    })

    const targetEmails = new Set<string>()
    for (const r of activeRecipients) {
      if (r.email?.trim()) targetEmails.add(r.email.trim().toLowerCase())
    }

    // Also notify the event requester on approval / rejection
    if (
      (params.action === "APPROVED" || params.action === "REJECTED") &&
      params.requisition.email?.trim()
    ) {
      targetEmails.add(params.requisition.email.trim().toLowerCase())
    }

    if (targetEmails.size === 0) return

    const html = generateEventProposalNotificationEmail({
      action: params.action,
      documentNo: params.proposal.documentNo,
      requestNumber: params.requisition.requestNumber,
      eventName: params.requisition.eventName,
      organizer: params.requisition.organizer,
      eventDates: formatDateRange(params.requisition.eventDateFrom, params.requisition.eventDateTo),
      venueName: params.proposal.venueName,
      boothNumber: params.proposal.boothNumber,
      preparedBy: params.proposal.preparedBy,
      actorName: params.actorName,
      additionalManpowerCount: params.proposal.additionalManpowerCount,
      totalEstimatedBudget: params.proposal.totalEstimatedBudget,
      remarks: params.remarks,
    })

    const subjectPrefix =
      params.action === "APPROVED"
        ? "[Marketing] Event Proposal Approved"
        : params.action === "REJECTED"
        ? "[Marketing] Event Proposal Revision Requested"
        : "[Marketing] Event Proposal Submitted"

    const subject = `${subjectPrefix}: ${params.proposal.documentNo} (${params.requisition.eventName})`

    for (const email of targetEmails) {
      await queueMarketingEmailNotification({
        referenceId: params.proposal.documentNo,
        category: "EVENT",
        to: email,
        subject,
        html,
      })
    }
  } catch (err) {
    console.warn("[Event Proposal] Could not queue email notifications:", err)
  }
}

/**
 * Fetches an Event Proposal along with the parent Event Requisition and live
 * catalog options (MarketingItem, MarketingAsset, MarketingVideoDesignRequisition).
 */
export async function getEventProposal(requisitionId: string) {
  try {
    const access = await getAccessInfo()
    if (!canAccessMarketingEvents(access)) {
      return { success: false as const, error: "Unauthorized access to marketing events." }
    }

    const [requisition, items, assets, videoDesigns] = await Promise.all([
      prisma.marketingEventRequisition.findUnique({
        where: { id: requisitionId },
        include: {
          eventProposal: true,
        },
      }),
      prisma.marketingItem.findMany({
        orderBy: { name: "asc" },
        include: {
          variants: {
            orderBy: { variantName: "asc" },
            select: {
              id: true,
              variantName: true,
              quantity: true,
              sku: true,
            },
          },
        },
      }),
      prisma.marketingAsset.findMany({
        orderBy: { name: "asc" },
        select: {
          id: true,
          assetCode: true,
          name: true,
          category: true,
          location: true,
          totalQuantity: true,
          availableQuantity: true,
          unit: true,
          condition: true,
        },
      }),
      prisma.marketingVideoDesignRequisition.findMany({
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          requestNumber: true,
          type: true,
          designType: true,
          videoType: true,
          designSize: true,
          designDetails: true,
          videoDetails: true,
          needPrinting: true,
          needBy: true,
          status: true,
          department: true,
        },
      }),
    ])

    if (!requisition) {
      return { success: false as const, error: "Event requisition not found." }
    }

    const catalog: ProposalCatalogOptions = {
      merchandise: items.map((it) => ({
        id: it.id,
        name: it.name,
        brand: it.brand,
        category: it.category,
        unit: it.unit,
        quantity: it.quantity,
        location: it.location,
        hasVariants: it.hasVariants,
        variants: it.variants,
      })),
      assets,
      videoDesignRequests: videoDesigns.map((vd) => ({
        ...vd,
        needBy: vd.needBy.toISOString().split("T")[0],
      })),
    }

    const requisitionInfo = {
      id: requisition.id,
      requestNumber: requisition.requestNumber,
      eventName: requisition.eventName,
      eventType: requisition.eventType,
      organizer: requisition.organizer,
      eventDateFrom: requisition.eventDateFrom?.toISOString() || null,
      eventDateTo: requisition.eventDateTo?.toISOString() || null,
      name: requisition.name,
      staffId: requisition.staffId,
      email: requisition.email,
      phone: requisition.phone,
      department: requisition.department,
      picContactName: requisition.picContactName,
      picContactNumber: requisition.picContactNumber,
      tentative: requisition.tentative,
      requirements: requisition.requirements,
      status: requisition.status,
    }

    if (requisition.eventProposal) {
      const p = requisition.eventProposal
      const approvalSignatureUrl =
        p.status === "APPROVED" ? await resolveApproverSignatureUrl(p.approvedBy) : null
      const proposalData: EventProposalFormData = {
        id: p.id,
        requisitionId: p.requisitionId,
        documentNo: p.documentNo,
        issueNo: p.issueNo,
        proposalDate: p.proposalDate.toISOString().split("T")[0],
        preparedBy: p.preparedBy,

        eventSummary: p.eventSummary || "",
        objectives: p.objectives || "",
        targetAudience: p.targetAudience || "",
        expectedCrowd: p.expectedCrowd || "",
        tentativeSchedule: p.tentativeSchedule || "",

        venueName: p.venueName || "",
        venueAddress: p.venueAddress || "",
        hallZone: p.hallZone || "",
        boothNumber: p.boothNumber || "",
        boothSize: p.boothSize || "",
        setupDateTime: p.setupDateTime || "",
        teardownDateTime: p.teardownDateTime || "",
        utilitiesRequired: safeJsonParse<string[]>(p.utilitiesRequired, []),
        boothNotes: p.boothNotes || "",
        boothLayoutImages: safeJsonParse<ProposalImageItem[]>(p.boothLayoutImages, []),

        checklistItems: safeJsonParse<ProposalChecklistItem[]>(p.checklistItems, []),
        merchandiseItems: safeJsonParse<ProposalMerchandiseItem[]>(p.merchandiseItems, []),
        assetItems: safeJsonParse<ProposalAssetItem[]>(p.assetItems, []),
        designItems: safeJsonParse<ProposalDesignItem[]>(p.designItems, []),
        designReferenceImages: safeJsonParse<ProposalImageItem[]>(p.designReferenceImages, []),

        coreTeam: safeJsonParse<ProposalCoreTeamMember[]>(p.coreTeam, []),
        needsAdditionalManpower: p.needsAdditionalManpower,
        additionalManpowerCount: p.additionalManpowerCount,
        additionalManpowerList: safeJsonParse<ProposalAdditionalManpower[]>(
          p.additionalManpowerList,
          []
        ),
        manpowerNotes: p.manpowerNotes || "",

        budgetItems: safeJsonParse<ProposalBudgetItem[]>(p.budgetItems, []),
        totalEstimatedBudget: p.totalEstimatedBudget,

        otherNotes: p.otherNotes || "",
        safetyAndRiskNotes: p.safetyAndRiskNotes || "",
        otherAttachments: safeJsonParse<ProposalAttachmentItem[]>(p.otherAttachments, []),

        status: (p.status as ProposalStatus) || "DRAFT",
        submittedBy: p.submittedBy,
        submittedAt: p.submittedAt?.toISOString() || null,
        approvedBy: p.approvedBy,
        approvedAt: p.approvedAt?.toISOString() || null,
        approvalRemarks: p.approvalRemarks,
        approvalSignatureUrl,
        rejectedBy: p.rejectedBy,
        rejectedAt: p.rejectedAt?.toISOString() || null,
        rejectionReason: p.rejectionReason,
      }

      return {
        success: true as const,
        isNew: false,
        requisition: requisitionInfo,
        proposal: proposalData,
        catalog,
      }
    }

    // Build initial prefilled proposal template
    const count = await prisma.marketingEventProposal.count()
    const autoDocNumber = `BOMSB/ADMN/MKT/PROP/${270010 + count}`
    const actorName = await getActorName(requisition.name || "Marketing Team")

    const initialCoreTeam: ProposalCoreTeamMember[] = []
    if (requisition.name) {
      initialCoreTeam.push({
        id: "core-1",
        name: requisition.name,
        department: requisition.department || "Marketing",
        role: "Event Requester / Lead",
        contact: requisition.phone || "",
      })
    }
    if (
      requisition.picContactName &&
      requisition.picContactName.toLowerCase() !== requisition.name?.toLowerCase()
    ) {
      initialCoreTeam.push({
        id: "core-2",
        name: requisition.picContactName,
        department: requisition.department || "Marketing",
        role: "On-Site PIC",
        contact: requisition.picContactNumber || "",
      })
    }

    const initialProposal: EventProposalFormData = {
      requisitionId: requisition.id,
      documentNo: autoDocNumber,
      issueNo: "01",
      proposalDate: new Date().toISOString().split("T")[0],
      preparedBy: actorName,

      eventSummary: `Pre-event operational proposal for ${requisition.eventName} (${requisition.eventType}) organized by ${requisition.organizer}.`,
      objectives: `To maximize Bubbles O2 brand visibility, drive direct product sampling & consumer engagement, and ensure seamless booth execution during ${requisition.eventName}.`,
      targetAudience: "General Public, Event Attendees & Strategic Partners",
      expectedCrowd: "",
      tentativeSchedule: requisition.tentative || "",

      venueName: "",
      venueAddress: "",
      hallZone: "",
      boothNumber: "",
      boothSize: "",
      setupDateTime: "",
      teardownDateTime: "",
      utilitiesRequired: ["Power Supply (13A)", "Tables & Chairs"],
      boothNotes: "",
      boothLayoutImages: [],

      checklistItems: [],
      merchandiseItems: [],
      assetItems: [],
      designItems: [],
      designReferenceImages: [],

      coreTeam: initialCoreTeam,
      needsAdditionalManpower: false,
      additionalManpowerCount: 0,
      additionalManpowerList: [],
      manpowerNotes: "",

      budgetItems: [],
      totalEstimatedBudget: 0,

      otherNotes: "",
      safetyAndRiskNotes: "",
      otherAttachments: [],

      status: "DRAFT",
    }

    return {
      success: true as const,
      isNew: true,
      requisition: requisitionInfo,
      proposal: initialProposal,
      catalog,
    }
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Failed to load event proposal."
    console.error("Error in getEventProposal:", errMsg)
    return { success: false as const, error: errMsg }
  }
}

/**
 * Saves or updates an Event Proposal draft.
 */
export async function saveEventProposal(formData: EventProposalFormData) {
  try {
    const access = await getAccessInfo()
    if (!canAccessMarketingEvents(access)) {
      return { success: false as const, error: "Unauthorized access to marketing events." }
    }

    const existing = await prisma.marketingEventProposal.findUnique({
      where: { requisitionId: formData.requisitionId },
      select: { id: true, status: true },
    })

    // Lock SUBMITTED and APPROVED proposals from editing, matching the Post-Event Report workflow
    if (existing?.status === "APPROVED" || existing?.status === "SUBMITTED") {
      return {
        success: false as const,
        error:
          existing.status === "APPROVED"
            ? "This event proposal has already been approved and is locked from further editing."
            : "This event proposal has been submitted for HOD approval and is locked from editing. Ask an HOD approver to return it for revision if changes are needed.",
      }
    }

    const actorName = await getActorName()

    const sanitizedChecklist: ProposalChecklistItem[] = (formData.checklistItems || [])
      .filter((c) => c.itemName?.trim())
      .map((c, idx) => ({
        id: c.id || `chk-${Date.now()}-${idx}`,
        itemName: c.itemName.trim(),
        category: c.category?.trim() || "General",
        quantity: Math.max(0, Number(c.quantity) || 1),
        unit: c.unit?.trim() || "pcs",
        pic: c.pic?.trim() || "",
        isPacked: Boolean(c.isPacked),
        remarks: c.remarks?.trim() || "",
      }))

    const sanitizedMerchandise: ProposalMerchandiseItem[] = (formData.merchandiseItems || [])
      .filter((m) => m.name?.trim())
      .map((m, idx) => ({
        id: m.id || `merch-${Date.now()}-${idx}`,
        source: m.source === "CATALOG" ? "CATALOG" : "CUSTOM",
        itemId: m.itemId || undefined,
        variantId: m.variantId || undefined,
        variantName: m.variantName?.trim() || undefined,
        name: m.name.trim(),
        unit: m.unit?.trim() || "pcs",
        availableStock: typeof m.availableStock === "number" ? m.availableStock : undefined,
        quantity: Math.max(1, Number(m.quantity) || 1),
        purpose: m.purpose?.trim() || "",
      }))

    const sanitizedAssets: ProposalAssetItem[] = (formData.assetItems || [])
      .filter((a) => a.name?.trim())
      .map((a, idx) => ({
        id: a.id || `asset-${Date.now()}-${idx}`,
        source: a.source === "CATALOG" ? "CATALOG" : "CUSTOM",
        assetId: a.assetId || undefined,
        assetCode: a.assetCode?.trim() || undefined,
        name: a.name.trim(),
        unit: a.unit?.trim() || "units",
        availableQuantity:
          typeof a.availableQuantity === "number" ? a.availableQuantity : undefined,
        condition: a.condition?.trim() || undefined,
        quantity: Math.max(1, Number(a.quantity) || 1),
        notes: a.notes?.trim() || "",
      }))

    const sanitizedDesigns: ProposalDesignItem[] = (formData.designItems || [])
      .filter((d) => d.title?.trim() || d.designType?.trim())
      .map((d, idx) => ({
        id: d.id || `des-${Date.now()}-${idx}`,
        source: d.source === "LINKED" ? "LINKED" : "CUSTOM",
        videoDesignId: d.videoDesignId || undefined,
        requestNumber: d.requestNumber?.trim() || undefined,
        designType: d.designType?.trim() || "Poster",
        title: d.title?.trim() || d.designType?.trim() || "Design Deliverable",
        sizeSpecs: d.sizeSpecs?.trim() || "",
        quantity: Math.max(1, Number(d.quantity) || 1),
        needPrinting: Boolean(d.needPrinting),
        deadline: d.deadline?.trim() || "",
        status: d.status?.trim() || "PENDING",
        notes: d.notes?.trim() || "",
      }))

    const sanitizedCoreTeam: ProposalCoreTeamMember[] = (formData.coreTeam || [])
      .filter((t) => t.name?.trim())
      .map((t, idx) => ({
        id: t.id || `team-${Date.now()}-${idx}`,
        name: t.name.trim(),
        department: t.department?.trim() || "Marketing",
        role: t.role?.trim() || "Crew",
        contact: t.contact?.trim() || "",
      }))

    const sanitizedAdditionalManpower: ProposalAdditionalManpower[] = formData.needsAdditionalManpower
      ? (formData.additionalManpowerList || [])
          .filter((m) => m.role?.trim() || m.department?.trim())
          .map((m, idx) => ({
            id: m.id || `mp-${Date.now()}-${idx}`,
            department: m.department?.trim() || "Any Department",
            role: m.role?.trim() || "Event Support Crew",
            headcount: Math.max(1, Math.round(Number(m.headcount) || 1)),
            shiftOrDates: m.shiftOrDates?.trim() || "",
            justification: m.justification?.trim() || "",
          }))
      : []

    const computedAdditionalCount = sanitizedAdditionalManpower.reduce(
      (sum, row) => sum + row.headcount,
      0
    )

    const sanitizedBudget: ProposalBudgetItem[] = (formData.budgetItems || [])
      .filter((b) => b.description?.trim() || Number(b.estimatedAmount) > 0)
      .map((b, idx) => ({
        id: b.id || `bud-${Date.now()}-${idx}`,
        category: b.category?.trim() || "MISCELLANEOUS",
        description: b.description?.trim() || "Estimated expense",
        estimatedAmount: Math.max(0, round2(Number(b.estimatedAmount) || 0)),
        remarks: b.remarks?.trim() || "",
      }))

    const computedBudgetTotal = round2(
      sanitizedBudget.reduce((sum, row) => sum + row.estimatedAmount, 0)
    )

    // Editable proposals always save in DRAFT status (SUBMITTED/APPROVED are already locked above)
    const nextStatus: ProposalStatus = "DRAFT"

    const payload = {
      documentNo: formData.documentNo?.trim() || `BOMSB/ADMN/MKT/PROP/${Date.now()}`,
      issueNo: formData.issueNo?.trim() || "01",
      proposalDate: formData.proposalDate ? new Date(formData.proposalDate) : new Date(),
      preparedBy: formData.preparedBy?.trim() || actorName,

      eventSummary: formData.eventSummary?.trim() || "",
      objectives: formData.objectives?.trim() || "",
      targetAudience: formData.targetAudience?.trim() || "",
      expectedCrowd: formData.expectedCrowd?.trim() || "",
      tentativeSchedule: formData.tentativeSchedule?.trim() || "",

      venueName: formData.venueName?.trim() || "",
      venueAddress: formData.venueAddress?.trim() || "",
      hallZone: formData.hallZone?.trim() || "",
      boothNumber: formData.boothNumber?.trim() || "",
      boothSize: formData.boothSize?.trim() || "",
      setupDateTime: formData.setupDateTime?.trim() || "",
      teardownDateTime: formData.teardownDateTime?.trim() || "",
      utilitiesRequired: JSON.stringify(
        (formData.utilitiesRequired || []).map((u) => u.trim()).filter(Boolean)
      ),
      boothNotes: formData.boothNotes?.trim() || "",
      boothLayoutImages: JSON.stringify(formData.boothLayoutImages || []),

      checklistItems: JSON.stringify(sanitizedChecklist),
      merchandiseItems: JSON.stringify(sanitizedMerchandise),
      assetItems: JSON.stringify(sanitizedAssets),
      designItems: JSON.stringify(sanitizedDesigns),
      designReferenceImages: JSON.stringify(formData.designReferenceImages || []),

      coreTeam: JSON.stringify(sanitizedCoreTeam),
      needsAdditionalManpower: Boolean(formData.needsAdditionalManpower),
      additionalManpowerCount: computedAdditionalCount,
      additionalManpowerList: JSON.stringify(sanitizedAdditionalManpower),
      manpowerNotes: formData.manpowerNotes?.trim() || "",

      budgetItems: JSON.stringify(sanitizedBudget),
      totalEstimatedBudget: computedBudgetTotal,

      otherNotes: formData.otherNotes?.trim() || "",
      safetyAndRiskNotes: formData.safetyAndRiskNotes?.trim() || "",
      otherAttachments: JSON.stringify(formData.otherAttachments || []),

      status: nextStatus,
    }

    const saved = await prisma.marketingEventProposal.upsert({
      where: { requisitionId: formData.requisitionId },
      update: payload,
      create: {
        requisitionId: formData.requisitionId,
        ...payload,
      },
    })

    try {
      await logUserAction(
        existing ? "Updated Event Proposal" : "Created Event Proposal",
        `Saved proposal ${saved.documentNo} (Status: ${saved.status}) by ${actorName}`
      )
    } catch {
      // non-blocking audit
    }

    try {
      revalidatePath("/marketing/events")
    } catch {
      // safe fallback
    }

    return {
      success: true as const,
      proposal: {
        id: saved.id,
        status: saved.status as ProposalStatus,
        documentNo: saved.documentNo,
        totalEstimatedBudget: saved.totalEstimatedBudget,
        additionalManpowerCount: saved.additionalManpowerCount,
        approvedBy: saved.approvedBy,
        approvedAt: saved.approvedAt?.toISOString() || null,
        rejectionReason: saved.rejectionReason,
      },
    }
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Failed to save event proposal."
    console.error("Error in saveEventProposal:", errMsg)
    return { success: false as const, error: errMsg }
  }
}

/**
 * Submits the Event Proposal for review & approval.
 */
export async function submitEventProposal(requisitionId: string) {
  try {
    const access = await getAccessInfo()
    if (!canAccessMarketingEvents(access)) {
      return { success: false as const, error: "Unauthorized access to marketing events." }
    }

    const requisition = await prisma.marketingEventRequisition.findUnique({
      where: { id: requisitionId },
      include: { eventProposal: true },
    })

    if (!requisition?.eventProposal) {
      return {
        success: false as const,
        error: "Please save the event proposal draft before submitting.",
      }
    }

    const proposal = requisition.eventProposal
    if (proposal.status === "APPROVED") {
      return { success: false as const, error: "This event proposal is already approved." }
    }
    if (proposal.status === "SUBMITTED") {
      return {
        success: false as const,
        error: "This event proposal has already been submitted for approval.",
      }
    }

    if (!proposal.venueName?.trim() && !proposal.boothNotes?.trim()) {
      return {
        success: false as const,
        error: "Please provide at least the Venue / Booth Location details before submitting.",
      }
    }

    const actorName = await getActorName()

    const updated = await prisma.marketingEventProposal.update({
      where: { requisitionId },
      data: {
        status: "SUBMITTED",
        submittedBy: actorName,
        submittedAt: new Date(),
        rejectionReason: null,
        rejectedBy: null,
        rejectedAt: null,
      },
    })

    await sendProposalNotifications({
      action: "SUBMITTED",
      proposal: updated,
      requisition,
      actorName,
    })

    try {
      await logUserAction(
        "Submitted Event Proposal",
        `Submitted ${updated.documentNo} for ${requisition.eventName} (${requisition.requestNumber})`
      )
    } catch {
      // non-blocking
    }

    try {
      revalidatePath("/marketing/events")
    } catch {
      // safe fallback
    }

    return {
      success: true as const,
      proposal: {
        id: updated.id,
        status: updated.status as ProposalStatus,
        documentNo: updated.documentNo,
        submittedBy: updated.submittedBy,
        submittedAt: updated.submittedAt?.toISOString() || null,
      },
    }
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Failed to submit event proposal."
    console.error("Error in submitEventProposal:", errMsg)
    return { success: false as const, error: errMsg }
  }
}

/**
 * Approves a submitted Event Proposal (HOD action).
 * Requires the dedicated MARKETING_EVENTS_PROPOSAL_APPROVE permission (or superadmin).
 * Approver name and registered digital signature are always read from the signed-in user's
 * live database record to prevent spoofing and stamp the official ISO PDF automatically.
 */
export async function approveEventProposal(requisitionId: string, approvalRemarks?: string) {
  try {
    const access = await getAccessInfo()
    if (!canApproveMarketingEventProposal(access)) {
      return {
        success: false as const,
        error:
          "You do not have permission to approve Event Proposals. Ask a superadmin to grant the Approve Event Proposal (HOD) module.",
      }
    }

    const requisition = await prisma.marketingEventRequisition.findUnique({
      where: { id: requisitionId },
      include: { eventProposal: true },
    })

    if (!requisition?.eventProposal) {
      return { success: false as const, error: "Event proposal not found." }
    }

    if (requisition.eventProposal.status === "APPROVED") {
      return { success: false as const, error: "This event proposal has already been approved." }
    }

    if (requisition.eventProposal.status !== "SUBMITTED") {
      return {
        success: false as const,
        error:
          "Only submitted proposals can be approved. Please submit the draft for HOD approval first.",
      }
    }

    const resolvedApproverName = access?.name?.trim() || ""
    if (!resolvedApproverName) {
      return {
        success: false as const,
        error: "Unable to resolve your account name for approval. Please contact an administrator.",
      }
    }

    const resolvedSignatureUrl = access?.signatureUrl || null
    const approvedAt = new Date()

    const updated = await prisma.marketingEventProposal.update({
      where: { requisitionId },
      data: {
        status: "APPROVED",
        approvedBy: resolvedApproverName,
        approvedAt,
        approvalRemarks: approvalRemarks?.trim() || null,
        rejectionReason: null,
        rejectedBy: null,
        rejectedAt: null,
      },
    })

    await sendProposalNotifications({
      action: "APPROVED",
      proposal: updated,
      requisition,
      actorName: resolvedApproverName,
      remarks: updated.approvalRemarks,
    })

    try {
      await logUserAction(
        "Approved Event Proposal",
        `${requisition.requestNumber} (${requisition.eventName}) proposal ${updated.documentNo} approved by ${resolvedApproverName}${
          resolvedSignatureUrl ? " (with registered digital signature)" : " (no digital signature on file)"
        }. Remarks: ${updated.approvalRemarks || "None"}`
      )
    } catch {
      // non-blocking
    }

    try {
      revalidatePath("/marketing/events")
    } catch {
      // safe fallback
    }

    return {
      success: true as const,
      proposal: {
        id: updated.id,
        status: updated.status as ProposalStatus,
        documentNo: updated.documentNo,
        approvedBy: updated.approvedBy,
        approvedAt: approvedAt.toISOString(),
        approvalRemarks: updated.approvalRemarks,
        approvalSignatureUrl: resolvedSignatureUrl,
      },
    }
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Failed to approve event proposal."
    console.error("Error in approveEventProposal:", errMsg)
    return { success: false as const, error: errMsg }
  }
}

/**
 * Returns a submitted Event Proposal back to DRAFT for staff revision (HOD action).
 * Requires the dedicated MARKETING_EVENTS_PROPOSAL_APPROVE permission (or superadmin)
 * and a mandatory revision remark.
 */
export async function rejectEventProposal(requisitionId: string, rejectionReason: string) {
  try {
    const access = await getAccessInfo()
    if (!canApproveMarketingEventProposal(access)) {
      return {
        success: false as const,
        error:
          "You do not have permission to return Event Proposals for revision. Ask a superadmin to grant the Approve Event Proposal (HOD) module.",
      }
    }

    const cleanReason = rejectionReason?.trim()
    if (!cleanReason) {
      return {
        success: false as const,
        error: "Please enter a revision remark explaining what needs to be updated.",
      }
    }

    const requisition = await prisma.marketingEventRequisition.findUnique({
      where: { id: requisitionId },
      include: { eventProposal: true },
    })

    if (!requisition?.eventProposal) {
      return { success: false as const, error: "Event proposal not found." }
    }

    if (requisition.eventProposal.status === "APPROVED") {
      return {
        success: false as const,
        error: "Approved proposals cannot be returned for revision.",
      }
    }

    if (requisition.eventProposal.status !== "SUBMITTED") {
      return {
        success: false as const,
        error: "Only submitted proposals can be returned for revision.",
      }
    }

    const actorName = access?.name?.trim() || "HOD"
    const requestedAt = new Date()

    const updated = await prisma.marketingEventProposal.update({
      where: { requisitionId },
      data: {
        status: "DRAFT",
        rejectedBy: actorName,
        rejectedAt: requestedAt,
        rejectionReason: cleanReason,
      },
    })

    await sendProposalNotifications({
      action: "REJECTED",
      proposal: updated,
      requisition,
      actorName,
      remarks: cleanReason,
    })

    try {
      await logUserAction(
        "Returned Event Proposal for Revision",
        `${requisition.requestNumber} (${requisition.eventName}) proposal ${updated.documentNo} returned to DRAFT by ${actorName}. Remarks: ${cleanReason}`
      )
    } catch {
      // non-blocking
    }

    try {
      revalidatePath("/marketing/events")
    } catch {
      // safe fallback
    }

    return {
      success: true as const,
      proposal: {
        id: updated.id,
        status: updated.status as ProposalStatus,
        documentNo: updated.documentNo,
        rejectedBy: updated.rejectedBy,
        rejectedAt: requestedAt.toISOString(),
        rejectionReason: updated.rejectionReason,
      },
    }
  } catch (error: unknown) {
    const errMsg =
      error instanceof Error ? error.message : "Failed to return event proposal for revision."
    console.error("Error in rejectEventProposal:", errMsg)
    return { success: false as const, error: errMsg }
  }
}

/**
 * Reopens a submitted Event Proposal back to DRAFT (HOD action only).
 * Approved proposals remain permanently locked.
 */
export async function reopenEventProposalDraft(requisitionId: string) {
  try {
    const access = await getAccessInfo()
    if (!canApproveMarketingEventProposal(access)) {
      return {
        success: false as const,
        error:
          "Only an HOD approver with Approve Event Proposal (HOD) access can return a submitted proposal to draft.",
      }
    }

    const existing = await prisma.marketingEventProposal.findUnique({
      where: { requisitionId },
      select: { status: true, documentNo: true },
    })

    if (!existing) {
      return { success: false as const, error: "Event proposal not found." }
    }

    if (existing.status === "APPROVED") {
      return {
        success: false as const,
        error: "Approved proposals are permanently locked and cannot be reopened.",
      }
    }

    const updated = await prisma.marketingEventProposal.update({
      where: { requisitionId },
      data: {
        status: "DRAFT",
      },
    })

    try {
      revalidatePath("/marketing/events")
    } catch {
      // safe fallback
    }

    return {
      success: true as const,
      proposal: {
        id: updated.id,
        status: updated.status as ProposalStatus,
        documentNo: updated.documentNo,
      },
    }
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Failed to reopen proposal."
    console.error("Error in reopenEventProposalDraft:", errMsg)
    return { success: false as const, error: errMsg }
  }
}

const MAX_PROPOSAL_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const ALLOWED_PROPOSAL_MIMES: Record<string, string> = {
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
  "image/gif": ".gif",
  "application/pdf": ".pdf",
}

/**
 * Uploads Booth Layout Images, Design References, or Supporting Proposal Attachments
 * to Cloudflare R2 (marketing/events/) with resilient local disk fallback.
 */
export async function uploadProposalFile(formData: FormData) {
  try {
    const access = await getAccessInfo()
    if (!canAccessMarketingEvents(access)) {
      return { success: false as const, error: "Unauthorized upload request." }
    }

    const file = formData.get("file") as File | null
    const subfolder = ((formData.get("subfolder") as string) || "proposals").replace(
      /[^a-zA-Z0-9_-]/g,
      ""
    )

    if (!file || file.size === 0) {
      return { success: false as const, error: "No file provided." }
    }

    if (file.size > MAX_PROPOSAL_FILE_SIZE) {
      return { success: false as const, error: "File exceeds the 10MB upload limit." }
    }

    const mime = (file.type || "").toLowerCase().trim()
    const safeExt = ALLOWED_PROPOSAL_MIMES[mime]
    if (!safeExt) {
      return {
        success: false as const,
        error: "Unsupported file format. Please upload JPEG, PNG, WebP, GIF, or PDF.",
      }
    }

    const arrayBuffer = await file.arrayBuffer()
    const buffer = Buffer.from(arrayBuffer)

    try {
      const { url } = await uploadMarketingPhotoToR2(buffer, file.name, mime, "events")
      return {
        success: true as const,
        url,
        name: file.name,
        size: file.size,
        type: mime,
      }
    } catch (r2Err) {
      console.warn("[uploadProposalFile] R2 upload failed, using local disk fallback:", r2Err)
      try {
        const uploadDir = path.join(
          process.cwd(),
          "public",
          "uploads",
          "marketing",
          "events",
          subfolder
        )
        await fs.promises.mkdir(uploadDir, { recursive: true })
        const cleanBase = path
          .basename(file.name, path.extname(file.name))
          .replace(/[^a-zA-Z0-9_-]/g, "_")
          .slice(0, 30)
        const uniqueName = `${subfolder}-${Date.now()}-${Math.floor(Math.random() * 1000)}-${cleanBase}${safeExt}`
        const filePath = path.join(uploadDir, uniqueName)
        await fs.promises.writeFile(filePath, buffer)

        return {
          success: true as const,
          url: `/uploads/marketing/events/${subfolder}/${uniqueName}`,
          name: file.name,
          size: file.size,
          type: mime,
        }
      } catch (localErr) {
        console.warn("[uploadProposalFile] Local fallback failed, using data URI:", localErr)
        const dataUri = `data:${mime};base64,${buffer.toString("base64")}`
        return {
          success: true as const,
          url: dataUri,
          name: file.name,
          size: file.size,
          type: mime,
        }
      }
    }
  } catch (error: unknown) {
    const errMsg = error instanceof Error ? error.message : "Failed to upload file."
    console.error("Error in uploadProposalFile:", errMsg)
    return { success: false as const, error: errMsg }
  }
}
