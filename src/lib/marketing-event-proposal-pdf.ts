import React from "react"
import { renderToBuffer } from "@react-pdf/renderer"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { prisma } from "@/lib/prisma"
import { getMarketingPhotoFromR2, type MarketingCategory } from "@/lib/marketing-r2"
import {
  EventProposalIsoDocument,
  type EventProposalPdfData,
} from "./pdf/EventProposalIsoDocument"
import type {
  ProposalImageItem,
  ProposalChecklistItem,
  ProposalMerchandiseItem,
  ProposalAssetItem,
  ProposalDesignItem,
  ProposalCoreTeamMember,
  ProposalAdditionalManpower,
  ProposalBudgetItem,
  ProposalAttachmentItem,
  ProposalStatus,
} from "@/app/actions/marketing-event-proposal"

async function resolveImageToDataUri(urlOrPath: string): Promise<string | null> {
  if (!urlOrPath) return null
  const trimmed = urlOrPath.trim()

  if (trimmed.startsWith("data:image/")) {
    return trimmed
  }

  // 1. Marketing public image API endpoint backed by Cloudflare R2
  if (trimmed.includes("/api/public/marketing/image/")) {
    try {
      const sub = trimmed.split("/api/public/marketing/image/")[1]
      const parts = sub.split("/")
      const category = (parts.length > 1 ? parts[0] : "events") as MarketingCategory
      const filename = parts.length > 1 ? parts.slice(1).join("/") : parts[0]

      const photo = await getMarketingPhotoFromR2(category, filename)
      if (photo) {
        return `data:${photo.contentType};base64,${photo.buffer.toString("base64")}`
      }
    } catch (err) {
      console.warn(`[ProposalPDF] Failed fetching R2 photo for ${trimmed}:`, err)
    }
  }

  // 2. Direct R2 key: marketing/events/...
  if (trimmed.startsWith("marketing/")) {
    try {
      const parts = trimmed.split("/")
      const category = (parts[1] || "events") as MarketingCategory
      const filename = parts.slice(2).join("/")
      const photo = await getMarketingPhotoFromR2(category, filename)
      if (photo) {
        return `data:${photo.contentType};base64,${photo.buffer.toString("base64")}`
      }
    } catch (err) {
      console.warn(`[ProposalPDF] Failed fetching R2 key ${trimmed}:`, err)
    }
  }

  // 3. Local uploads path: /uploads/...
  if (trimmed.startsWith("/uploads/")) {
    try {
      const localDiskPath = path.join(process.cwd(), "public", trimmed.replace(/^\//, ""))
      const fileBuf = await readFile(localDiskPath)
      const ext = path.extname(localDiskPath).toLowerCase().replace(".", "") || "jpeg"
      const mime = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg"
      return `data:${mime};base64,${fileBuf.toString("base64")}`
    } catch (err) {
      console.warn(`[ProposalPDF] Failed reading local file ${trimmed}:`, err)
    }
  }

  // 4. Remote HTTP/HTTPS URL
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 6000)
      const res = await fetch(trimmed, { signal: controller.signal })
      clearTimeout(timeoutId)
      if (res.ok) {
        const arrayBuf = await res.arrayBuffer()
        const mime = res.headers.get("content-type") || "image/jpeg"
        if (mime.startsWith("image/")) {
          return `data:${mime};base64,${Buffer.from(arrayBuf).toString("base64")}`
        }
      }
    } catch (err) {
      console.warn(`[ProposalPDF] Failed fetching remote image ${trimmed}:`, err)
    }
  }

  return null
}

function safeParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback
  try {
    const parsed = JSON.parse(raw)
    return parsed ?? fallback
  } catch {
    return fallback
  }
}

function formatDateDisplay(d: Date | string | null | undefined): string {
  if (!d) return "N/A"
  const dateObj = typeof d === "string" ? new Date(d) : d
  if (isNaN(dateObj.getTime())) return "N/A"
  return dateObj.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

async function resolveImages(rawImages: ProposalImageItem[]): Promise<ProposalImageItem[]> {
  const resolved: ProposalImageItem[] = []
  for (const img of rawImages) {
    if (!img?.imageUrl) continue
    const dataUri = await resolveImageToDataUri(img.imageUrl)
    if (dataUri) {
      resolved.push({
        ...img,
        imageUrl: dataUri,
      })
    }
  }
  return resolved
}

export async function generateEventProposalIsoPdfBuffer(
  requisitionId: string
): Promise<{ buffer: Buffer; fileName: string }> {
  const requisition = await prisma.marketingEventRequisition.findUnique({
    where: { id: requisitionId },
    include: {
      eventProposal: true,
    },
  })

  if (!requisition) {
    throw new Error(`Event requisition not found for ID: ${requisitionId}`)
  }

  const proposal = requisition.eventProposal
  if (!proposal) {
    throw new Error("Event proposal has not been created for this event yet. Please save the proposal first.")
  }

  // Load official Bubbles O2 logo
  let logoDataUri: string | null = null
  try {
    const logoPath = path.join(process.cwd(), "public", "assets", "BubblesO2_Logo.png")
    const logoBuffer = await readFile(logoPath)
    logoDataUri = `data:image/png;base64,${logoBuffer.toString("base64")}`
  } catch (err) {
    console.warn("[ProposalPDF] Bubbles O2 logo not found, continuing without logo:", err)
  }

  const rawBoothImages = safeParse<ProposalImageItem[]>(proposal.boothLayoutImages, [])
  const rawDesignImages = safeParse<ProposalImageItem[]>(proposal.designReferenceImages, [])

  const [resolvedBoothImages, resolvedDesignImages] = await Promise.all([
    resolveImages(rawBoothImages),
    resolveImages(rawDesignImages),
  ])

  let resolvedApprovalSignature: string | null = null
  if (proposal.status === "APPROVED" && proposal.approvedBy?.trim()) {
    try {
      const approverUser = await prisma.user.findFirst({
        where: {
          name: { equals: proposal.approvedBy.trim(), mode: "insensitive" },
          signatureUrl: { not: null },
        },
        select: { signatureUrl: true },
      })
      if (approverUser?.signatureUrl) {
        resolvedApprovalSignature = await resolveImageToDataUri(approverUser.signatureUrl)
      }
    } catch {
      // non-blocking
    }
  }

  const dateFromStr = formatDateDisplay(requisition.eventDateFrom)
  const dateToStr = formatDateDisplay(requisition.eventDateTo)
  const eventDates =
    dateFromStr === dateToStr ? dateFromStr : `${dateFromStr} – ${dateToStr}`

  const pdfData: EventProposalPdfData = {
    documentNo: proposal.documentNo,
    issueNo: proposal.issueNo || "01",
    proposalDate: formatDateDisplay(proposal.proposalDate),
    preparedBy: proposal.preparedBy,

    requestNumber: requisition.requestNumber,
    eventName: requisition.eventName,
    eventType: requisition.eventType,
    organizer: requisition.organizer,
    eventDates,
    department: requisition.department,
    requesterName: requisition.name,
    picContactName: requisition.picContactName,
    picContactNumber: requisition.picContactNumber,
    requirements: (requisition.requirements || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),

    eventSummary: proposal.eventSummary || "",
    objectives: proposal.objectives || "",
    targetAudience: proposal.targetAudience || "",
    expectedCrowd: proposal.expectedCrowd || "",
    tentativeSchedule: proposal.tentativeSchedule || "",

    venueName: proposal.venueName || "",
    venueAddress: proposal.venueAddress || "",
    hallZone: proposal.hallZone || "",
    boothNumber: proposal.boothNumber || "",
    boothSize: proposal.boothSize || "",
    setupDateTime: proposal.setupDateTime || "",
    teardownDateTime: proposal.teardownDateTime || "",
    utilitiesRequired: safeParse<string[]>(proposal.utilitiesRequired, []),
    boothNotes: proposal.boothNotes || "",
    boothLayoutImages: resolvedBoothImages,

    checklistItems: safeParse<ProposalChecklistItem[]>(proposal.checklistItems, []),
    merchandiseItems: safeParse<ProposalMerchandiseItem[]>(proposal.merchandiseItems, []),
    assetItems: safeParse<ProposalAssetItem[]>(proposal.assetItems, []),
    designItems: safeParse<ProposalDesignItem[]>(proposal.designItems, []),
    designReferenceImages: resolvedDesignImages,

    coreTeam: safeParse<ProposalCoreTeamMember[]>(proposal.coreTeam, []),
    needsAdditionalManpower: proposal.needsAdditionalManpower,
    additionalManpowerCount: proposal.additionalManpowerCount,
    additionalManpowerList: safeParse<ProposalAdditionalManpower[]>(
      proposal.additionalManpowerList,
      []
    ),
    manpowerNotes: proposal.manpowerNotes || "",

    budgetItems: safeParse<ProposalBudgetItem[]>(proposal.budgetItems, []),
    totalEstimatedBudget: proposal.totalEstimatedBudget || 0,

    otherNotes: proposal.otherNotes || "",
    safetyAndRiskNotes: proposal.safetyAndRiskNotes || "",
    otherAttachments: safeParse<ProposalAttachmentItem[]>(proposal.otherAttachments, []),

    status: (proposal.status as ProposalStatus) || "DRAFT",
    submittedBy: proposal.submittedBy,
    submittedAt: proposal.submittedAt ? formatDateDisplay(proposal.submittedAt) : null,
    approvedBy: proposal.approvedBy,
    approvedAt: proposal.approvedAt ? formatDateDisplay(proposal.approvedAt) : null,
    approvalRemarks: proposal.approvalRemarks,
    approvalSignatureUrl: resolvedApprovalSignature,
    rejectedBy: proposal.rejectedBy,
    rejectedAt: proposal.rejectedAt ? formatDateDisplay(proposal.rejectedAt) : null,
    rejectionReason: proposal.rejectionReason,

    logoDataUri,
  }

  const doc = React.createElement(EventProposalIsoDocument, { data: pdfData })
  const buffer = await renderToBuffer(doc as unknown as Parameters<typeof renderToBuffer>[0])

  const sanitizedDocNo = proposal.documentNo.replace(/[^a-zA-Z0-9_-]/g, "_")
  const fileName = `BubblesO2_EventProposal_${sanitizedDocNo}.pdf`

  return {
    buffer,
    fileName,
  }
}
