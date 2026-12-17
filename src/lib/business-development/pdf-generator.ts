import "server-only"

import React from "react"
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer"
import { readFile } from "node:fs/promises"
import path from "node:path"
import { prisma } from "@/lib/prisma"
import { getSignatureBufferFromR2 } from "@/lib/signature-storage"
import { BdAdvancePdfDocument } from "@/lib/pdf/BdAdvancePdfDocument"
import { BdClaimPdfDocument } from "@/lib/pdf/BdClaimPdfDocument"
import { BdQuotationPdfDocument } from "@/lib/pdf/BdQuotationPdfDocument"
import { isoDotDate, isoDotDateRange, isoLongDateRange } from "@/lib/pdf/bdIsoFormat"
import { appendReceiptsToPdf } from "@/lib/business-development/pdf-receipt-merger"

async function loadLogoDataUrl(): Promise<string | undefined> {
  try {
    const logoPath = path.join(process.cwd(), "public", "assets", "BubblesO2_Logo.png")
    const buf = await readFile(logoPath)
    return `data:image/png;base64,${buf.toString("base64")}`
  } catch {
    return undefined
  }
}

async function resolveSig(sig?: string | null, userId?: string | null): Promise<string | null> {
  if (sig && sig.trim().startsWith("data:image/")) return sig.trim()
  const match = sig?.match(/\/api\/users\/([a-zA-Z0-9-]+)\/signature/)
  const targetUserId = match?.[1] || userId
  if (targetUserId) {
    try {
      const buf = await getSignatureBufferFromR2(targetUserId)
      if (buf) return `data:image/png;base64,${buf.toString("base64")}`
    } catch {
      // Fallback to null if R2 not configured locally
    }
  }
  return null
}

function fmtDate(d?: Date | null): string {
  if (!d) return ""
  return d.toISOString().slice(0, 10)
}

export async function renderBdAdvancePdfById(id: string, options: { includeReceipts?: boolean } = {}) {
  const adv = await prisma.bdAdvanceRequest.findUnique({
    where: { id },
    include: {
      participants: { orderBy: { sortOrder: "asc" } },
      receipts: { orderBy: { createdAt: "asc" } },
    },
  })
  if (!adv) throw new Error("Advance Request not found")

  const [logoUrl, requesterSignature, hodSignature] = await Promise.all([
    loadLogoDataUrl(),
    resolveSig(adv.requesterSignature, adv.requesterId),
    resolveSig(adv.hodSignature, adv.hodApproverId),
  ])

  const baseBuffer = await renderToBuffer(
    React.createElement(BdAdvancePdfDocument, {
      data: {
        ...adv,
        activityDate: isoLongDateRange(adv.activityDateFrom, adv.activityDateTo),
        requestedAt: isoDotDate(adv.submittedAt),
        requesterSignature,
        hodSignature,
        hodApprovedAt: isoDotDate(adv.hodApprovedAt),
        logoUrl,
      },
    }) as unknown as React.ReactElement<DocumentProps>,
  )

  const buffer =
    options.includeReceipts !== false && adv.receipts.length > 0
      ? await appendReceiptsToPdf(baseBuffer, {
          referenceNo: adv.referenceNo,
          documentLabel: "Advance Request Form",
          receipts: adv.receipts.map((r) => ({
            id: r.id,
            fileName: r.fileName,
            r2ObjectKey: r.r2ObjectKey,
            mimeType: r.mimeType,
          })),
        })
      : baseBuffer

  return { buffer, referenceNo: adv.referenceNo }
}

export async function renderBdClaimPdfById(id: string, options: { includeReceipts?: boolean } = {}) {
  const claim = await prisma.bdClaimRequest.findUnique({
    where: { id },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      receipts: { orderBy: { createdAt: "asc" } },
    },
  })
  if (!claim) throw new Error("Claim Request not found")

  const [logoUrl, requesterSignature, hodSignature, hrSignature, accountantSignature, mdSignature] =
    await Promise.all([
      loadLogoDataUrl(),
      resolveSig(claim.requesterSignature, claim.requesterId),
      resolveSig(claim.hodSignature, claim.hodApproverId),
      resolveSig(claim.hrSignature, claim.hrReviewerId),
      resolveSig(claim.accountantSignature, claim.accountantId),
      resolveSig(claim.mdSignature, claim.mdApproverId),
    ])

  const baseBuffer = await renderToBuffer(
    React.createElement(BdClaimPdfDocument, {
      data: {
        ...claim,
        eventPeriod: isoDotDateRange(claim.eventDateFrom, claim.eventDateTo),
        submittedAt: isoDotDate(claim.submittedAt),
        requesterSignature,
        hodSignature,
        hodApprovedAt: isoDotDate(claim.hodApprovedAt),
        hrSignature,
        hrReviewedAt: isoDotDate(claim.hrReviewedAt),
        accountantSignature,
        accountantApprovedAt: isoDotDate(claim.accountantApprovedAt),
        mdSignature,
        mdApprovedAt: isoDotDate(claim.mdApprovedAt),
        items: claim.items.map((item) => ({ ...item, expenseDate: isoDotDate(item.expenseDate) })),
        logoUrl,
      },
    }) as unknown as React.ReactElement<DocumentProps>,
  )

  const buffer =
    options.includeReceipts !== false && claim.receipts.length > 0
      ? await appendReceiptsToPdf(baseBuffer, {
          referenceNo: claim.referenceNo,
          documentLabel: "Travel & Expenses Voucher (TEV)",
          receipts: claim.receipts.map((r) => ({
            id: r.id,
            fileName: r.fileName,
            r2ObjectKey: r.r2ObjectKey,
            mimeType: r.mimeType,
            isTngStatement: r.isTngStatement,
          })),
        })
      : baseBuffer

  return { buffer, referenceNo: claim.referenceNo }
}

export async function renderBdQuotationPdfById(id: string) {
  const qtn = await prisma.bdQuotation.findUnique({
    where: { id },
    include: {
      customer: { include: { addresses: { take: 1, orderBy: { isDefaultBilling: "desc" } } } },
      items: { orderBy: { sortOrder: "asc" } },
    },
  })
  if (!qtn) throw new Error("Quotation not found")

  const [logoUrl, preparedSig] = await Promise.all([
    loadLogoDataUrl(),
    resolveSig(qtn.preparedSig, qtn.preparedById),
  ])

  const buffer = await renderToBuffer(
    React.createElement(BdQuotationPdfDocument, {
      data: {
        quotationNo: qtn.quotationNo,
        companyEntity: qtn.companyEntity,
        quotationDate: fmtDate(qtn.quotationDate),
        validUntil: fmtDate(qtn.validUntil),
        customerName: qtn.customer.legalName,
        customerCode: qtn.customer.customerCode,
        customerAddress: qtn.customer.addresses[0]?.fullAddress || null,
        attentionTo: qtn.attentionTo || qtn.customer.pic || null,
        paymentTerms: qtn.paymentTerms,
        deliveryTerms: qtn.deliveryTerms,
        currency: qtn.currency,
        subtotal: qtn.subtotal,
        discountTotal: qtn.discountTotal,
        taxTotal: qtn.taxTotal,
        grandTotal: qtn.grandTotal,
        notes: qtn.notes,
        preparedByName: qtn.preparedByName,
        preparedSig,
        items: qtn.items,
        logoUrl,
      },
    }) as unknown as React.ReactElement<DocumentProps>,
  )

  return { buffer, quotationNo: qtn.quotationNo }
}
