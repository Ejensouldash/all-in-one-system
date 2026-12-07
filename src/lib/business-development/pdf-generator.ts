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

export async function renderBdAdvancePdfById(id: string) {
  const adv = await prisma.bdAdvanceRequest.findUnique({
    where: { id },
    include: { participants: { orderBy: { sortOrder: "asc" } } },
  })
  if (!adv) throw new Error("Advance Request not found")

  const [logoUrl, requesterSignature, hodSignature, cooSignature] = await Promise.all([
    loadLogoDataUrl(),
    resolveSig(adv.requesterSignature, adv.requesterId),
    resolveSig(adv.hodSignature, adv.hodApproverId),
    resolveSig(adv.cooSignature, adv.cooApproverId),
  ])

  const buffer = await renderToBuffer(
    React.createElement(BdAdvancePdfDocument, {
      data: {
        referenceNo: adv.referenceNo,
        companyEntity: adv.companyEntity,
        submissionMode: adv.submissionMode,
        requesterName: adv.requesterName,
        staffNo: adv.staffNo,
        icNo: adv.icNo,
        phone: adv.phone,
        position: adv.position,
        division: adv.division,
        department: adv.department,
        deptCode: adv.deptCode,
        eventName: adv.eventName,
        destination: adv.destination,
        activityDateFrom: fmtDate(adv.activityDateFrom),
        activityDateTo: fmtDate(adv.activityDateTo),
        personLabel: adv.personLabel,
        accommodationAmount: adv.accommodationAmount,
        mealAllowanceTotal: adv.mealAllowanceTotal,
        tollParkingAmount: adv.tollParkingAmount,
        petrolDieselAmount: adv.petrolDieselAmount,
        sampleAllocationAmount: adv.sampleAllocationAmount,
        otherAmount: adv.otherAmount,
        totalAmount: adv.totalAmount,
        requiresCooApproval: adv.requiresCooApproval,
        remarks: adv.remarks,
        status: adv.status,
        submittedAt: fmtDate(adv.submittedAt),
        requesterSignature,
        hodApproverName: adv.hodApproverName,
        hodSignature,
        hodApprovedAt: fmtDate(adv.hodApprovedAt),
        cooApproverName: adv.cooApproverName,
        cooSignature,
        cooApprovedAt: fmtDate(adv.cooApprovedAt),
        financeProcessorName: adv.financeProcessorName,
        financeProcessedAt: fmtDate(adv.financeProcessedAt),
        cashReceivedBy: adv.cashReceivedBy,
        cashReceivedAt: fmtDate(adv.cashReceivedAt),
        participants: adv.participants,
        logoUrl,
      },
    }) as unknown as React.ReactElement<DocumentProps>,
  )

  return { buffer, referenceNo: adv.referenceNo }
}

export async function renderBdClaimPdfById(id: string) {
  const claim = await prisma.bdClaimRequest.findUnique({
    where: { id },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      receipts: true,
      advanceRequest: { select: { referenceNo: true } },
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

  const buffer = await renderToBuffer(
    React.createElement(BdClaimPdfDocument, {
      data: {
        referenceNo: claim.referenceNo,
        companyEntity: claim.companyEntity,
        submissionMode: claim.submissionMode,
        requesterName: claim.requesterName,
        department: claim.department,
        personTeamLabel: claim.personTeamLabel,
        eventName: claim.eventName,
        venue: claim.venue,
        eventDateFrom: fmtDate(claim.eventDateFrom),
        eventDateTo: fmtDate(claim.eventDateTo),
        advanceReferenceNo: claim.advanceRequest?.referenceNo || null,
        totalExpenses: claim.totalExpenses,
        advanceClaimTotal: claim.advanceClaimTotal,
        balanceToClaim: claim.balanceToClaim,
        remarks: claim.remarks,
        status: claim.status,
        submittedAt: fmtDate(claim.submittedAt),
        requesterSignature,
        adminCheckerName: claim.adminCheckerName,
        adminCheckedAt: fmtDate(claim.adminCheckedAt),
        hodApproverName: claim.hodApproverName,
        hodSignature,
        hodApprovedAt: fmtDate(claim.hodApprovedAt),
        hrReviewerName: claim.hrReviewerName,
        hrSignature,
        hrReviewedAt: fmtDate(claim.hrReviewedAt),
        accountantName: claim.accountantName,
        accountantSignature,
        accountantApprovedAt: fmtDate(claim.accountantApprovedAt),
        mdApproverName: claim.mdApproverName,
        mdSignature,
        mdApprovedAt: fmtDate(claim.mdApprovedAt),
        items: claim.items.map((item) => ({
          expenseDate: fmtDate(item.expenseDate),
          category: item.category,
          description: item.description,
          staffName: item.staffName,
          timeWindowNote: item.timeWindowNote,
          amount: item.amount,
          advanceDeductedAmount: item.advanceDeductedAmount,
        })),
        receiptsCount: claim.receipts.length,
        logoUrl,
      },
    }) as unknown as React.ReactElement<DocumentProps>,
  )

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
