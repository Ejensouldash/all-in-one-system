import { NextRequest, NextResponse } from "next/server"
import type { BdDocumentCategory, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { geminiUserMessage } from "@/lib/ai/gemini"
import { canManageBdCustomerOnboarding } from "@/lib/business-development/access"
import { extractNewCustomerPdfWithAi } from "@/lib/business-development/ai-customer-extractor"
import { findPotentialDuplicateCustomers } from "@/lib/business-development/customer-onboarding"
import { readBdFileFromR2 } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"
export const maxDuration = 300

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!access || !canManageBdCustomerOnboarding(access)) {
      return NextResponse.json({ error: "Permission required to reprocess PDF." }, { status: 403 })
    }

    const { id } = await context.params
    const body = (await request.json().catch(() => ({}))) as { applyToRegistration?: boolean }
    const applyToRegistration = Boolean(body.applyToRegistration)

    const registration = await prisma.customerRegistration.findUnique({
      where: { id },
      include: {
        bdDocuments: {
          where: { r2ObjectKey: { not: null } },
          orderBy: { createdAt: "desc" },
          take: 1,
        },
      },
    })

    if (!registration) {
      return NextResponse.json({ error: "Registration record not found." }, { status: 404 })
    }
    if (registration.status === "APPROVED") {
      return NextResponse.json({ error: "Approved records are locked and cannot be reprocessed." }, { status: 409 })
    }

    const doc = registration.bdDocuments[0]
    if (!doc?.r2ObjectKey) {
      return NextResponse.json(
        { error: "No uploaded PDF found in R2 for this registration." },
        { status: 404 },
      )
    }

    const pdfBuffer = await readBdFileFromR2(doc.r2ObjectKey)
    let extracted
    let model
    try {
      const result = await extractNewCustomerPdfWithAi(pdfBuffer, doc.fileName)
      extracted = result.data
      model = result.model
    } catch (aiErr) {
      const msg = geminiUserMessage(
        aiErr,
        "AI extraction timed out or failed; please fill in or retry from the review screen.",
      )
      await prisma.bdCustomerDocument.update({
        where: { id: doc.id },
        data: { aiModel: "fallback-error" },
      })
      if (applyToRegistration) {
        const existingFinancial =
          registration.financial && typeof registration.financial === "object"
            ? (registration.financial as Record<string, unknown>)
            : {}
        await prisma.customerRegistration.update({
          where: { id },
          data: {
            financial: {
              ...existingFinancial,
              aiWarnings: [msg],
            } as Prisma.InputJsonValue,
          },
        })
      }
      return NextResponse.json({ error: msg }, { status: 502 })
    }

    const docCategory: BdDocumentCategory =
      extracted.documentCategory === "PERSONAL_DATA_SSM"
        ? "PERSONAL_DATA_SSM"
        : extracted.documentCategory === "BANK_HEADER"
          ? "BANK_HEADER"
          : "REGISTRATION"

    await prisma.bdCustomerDocument.update({
      where: { id: doc.id },
      data: {
        category: docCategory,
        title: `NEW CUSTOMER PDF — ${extracted.companyName}`,
        paymentTerms: extracted.financial.paymentTermsRequested || null,
        aiExtractedJson: extracted as unknown as Prisma.InputJsonValue,
        aiConfidence: extracted.confidence,
        aiModel: model,
      },
    })

    if (applyToRegistration) {
      const financialPayload = {
        ...extracted.financial,
        tradingName: extracted.tradingName,
        primaryPic: extracted.pic,
        zone: extracted.zone,
        sageCustomerId: extracted.sageCustomerId,
        deliveryAddress: extracted.deliveryAddress,
        aiWarnings: extracted.warnings,
        aiConfidence: extracted.confidence,
      }

      const internalUrl = `/api/business-development/documents/${doc.id}/file`
      await prisma.customerRegistration.update({
        where: { id },
        data: {
          companyName: extracted.companyName,
          companyRegNoNew: extracted.companyRegNoNew || null,
          companyRegNoOld: extracted.companyRegNoOld || null,
          tinNo: extracted.tinNo || null,
          sstNo: extracted.sstNo || null,
          msicCode: extracted.msicCode || null,
          businessType: extracted.businessType || null,
          natureOfBusiness: extracted.natureOfBusiness || null,
          businessAddress: extracted.businessAddress || null,
          registeredAddress: extracted.registeredAddress || null,
          businessCommencementDate: extracted.businessCommencementDate || null,
          annualTurnover: extracted.annualTurnover || null,
          paidUpCapital: extracted.paidUpCapital || null,
          contactOffice: extracted.contactOffice || null,
          contactFax: extracted.contactFax || null,
          emailInvoice: extracted.emailInvoice || null,
          contacts: extracted.contacts as unknown as Prisma.InputJsonValue,
          financial: financialPayload as unknown as Prisma.InputJsonValue,
          tradeReferences: extracted.tradeReferences as unknown as Prisma.InputJsonValue,
          directors: extracted.directors as unknown as Prisma.InputJsonValue,
          guarantors: extracted.guarantors as unknown as Prisma.InputJsonValue,
          documentStatus:
            extracted.companyName && (extracted.companyRegNoNew || extracted.businessAddress)
              ? "COMPLETE"
              : "INCOMPLETE",
          supportingDocuments: [
            {
              docType:
                docCategory === "PERSONAL_DATA_SSM"
                  ? "SSM / Corporate Profile (PDF)"
                  : "Customer Registration PDF",
              fileName: doc.fileName,
              previewUrl: internalUrl,
              driveUrl: internalUrl,
              r2DocumentId: doc.id,
              source: "R2_PDF_UPLOAD",
            },
          ] as unknown as Prisma.InputJsonValue,
          ...(extracted.remarks && !registration.bdRemarks ? { bdRemarks: extracted.remarks } : {}),
        },
      })
    }

    const duplicateMatches = await findPotentialDuplicateCustomers({
      companyName: extracted.companyName,
      companyRegNoNew: extracted.companyRegNoNew,
      companyRegNoOld: extracted.companyRegNoOld,
      excludeRegistrationId: id,
    })

    return NextResponse.json({
      success: true,
      extracted,
      aiModel: model,
      duplicateMatches,
    })
  } catch (error) {
    console.error("[BD Customer Onboarding Reprocess] Error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "AI reprocessing failed." },
      { status: 500 },
    )
  }
}
