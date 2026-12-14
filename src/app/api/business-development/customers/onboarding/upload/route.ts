import { NextRequest, NextResponse } from "next/server"
import type { BdDocumentCategory, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { geminiUserMessage } from "@/lib/ai/gemini"
import { canManageBdCustomerOnboarding } from "@/lib/business-development/access"
import {
  extractNewCustomerPdfWithAi,
  normalizeExtractedCustomerRegistration,
} from "@/lib/business-development/ai-customer-extractor"
import {
  findPotentialDuplicateCustomers,
  generateNextRegistrationNo,
} from "@/lib/business-development/customer-onboarding"
import { buildBdObjectKey, uploadBdFileToR2 } from "@/lib/business-development/r2-storage"
import { toBdUpper } from "@/lib/business-development/text"

export const runtime = "nodejs"
export const maxDuration = 300

const MAX_PDF_SIZE = 20 * 1024 * 1024

export async function POST(request: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access || !canManageBdCustomerOnboarding(access)) {
      return NextResponse.json(
        { error: "You do not have permission to upload new customer onboarding PDFs." },
        { status: 403 },
      )
    }

    const formData = await request.formData()
    const file = formData.get("file") as File | null
    if (!file) {
      return NextResponse.json({ error: "A PDF file is required." }, { status: 400 })
    }

    const fileName = file.name?.trim() || "new-customer.pdf"
    const mimeType = (file.type || "").toLowerCase()
    if (!fileName.toLowerCase().endsWith(".pdf") && mimeType !== "application/pdf") {
      return NextResponse.json({ error: "Only PDF files are allowed." }, { status: 400 })
    }
    if (file.size <= 0 || file.size > MAX_PDF_SIZE) {
      return NextResponse.json({ error: "PDF size must be between 1 byte and 20 MB." }, { status: 400 })
    }

    const requestedPicId = (formData.get("assignedPicId") as string | null)?.trim() || ""
    const remarksInput = toBdUpper(formData.get("remarks") as string | null)
    const skipExtract = formData.get("skipExtract") === "true"

    const buffer = Buffer.from(await file.arrayBuffer())
    const r2Key = buildBdObjectKey("filing", "onboarding", fileName)
    await uploadBdFileToR2(r2Key, buffer, "application/pdf")

    let extracted = normalizeExtractedCustomerRegistration({}, fileName)
    let aiModel = skipExtract ? "pending-ai" : "manual-fallback"
    if (!skipExtract) {
      try {
        const aiResult = await extractNewCustomerPdfWithAi(buffer, fileName)
        extracted = aiResult.data
        aiModel = aiResult.model
      } catch (aiErr) {
        console.warn("[BD Customer Onboarding PDF] AI fallback:", aiErr)
        extracted = normalizeExtractedCustomerRegistration(
          {
            documentCategory: "REGISTRATION",
            confidence: 0,
            warnings: [
              geminiUserMessage(
                aiErr,
                "AI could not read this PDF automatically; please complete the customer details manually.",
              ),
            ],
          },
          fileName,
        )
        aiModel = "fallback-error"
      }
    }

    const registrationNo = await generateNextRegistrationNo()

    let assignedPicId: string | null = access.userId
    let assignedPicName: string | null = access.name || null
    if (requestedPicId) {
      const picUser = await prisma.user.findUnique({
        where: { id: requestedPicId },
        select: { id: true, name: true },
      })
      if (picUser) {
        assignedPicId = picUser.id
        assignedPicName = picUser.name
      }
    }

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

    const docCategory: BdDocumentCategory =
      extracted.documentCategory === "PERSONAL_DATA_SSM"
        ? "PERSONAL_DATA_SSM"
        : extracted.documentCategory === "BANK_HEADER"
          ? "BANK_HEADER"
          : "REGISTRATION"

    const registration = await prisma.customerRegistration.create({
      data: {
        registrationNo,
        companyName: extracted.companyName,
        companyRegNoNew: extracted.companyRegNoNew || null,
        companyRegNoOld: extracted.companyRegNoOld || null,
        tinNo: extracted.tinNo || null,
        sstNo: extracted.sstNo || null,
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
        msicCode: extracted.msicCode || null,
        contacts: extracted.contacts as unknown as Prisma.InputJsonValue,
        financial: financialPayload as unknown as Prisma.InputJsonValue,
        tradeReferences: extracted.tradeReferences as unknown as Prisma.InputJsonValue,
        directors: extracted.directors as unknown as Prisma.InputJsonValue,
        guarantors: extracted.guarantors as unknown as Prisma.InputJsonValue,
        supportingDocuments: [] as Prisma.InputJsonValue,
        status: "PENDING",
        onboardingStatus: "IN_PROGRESS",
        documentStatus: extracted.companyName && (extracted.companyRegNoNew || extracted.businessAddress)
          ? "COMPLETE"
          : "INCOMPLETE",
        assignedPicId,
        assignedPicName,
        bdRemarks: [remarksInput, extracted.remarks].filter(Boolean).join(" · ") || null,
      },
    })

    const doc = await prisma.bdCustomerDocument.create({
      data: {
        registrationId: registration.id,
        category: docCategory,
        title: `NEW CUSTOMER PDF — ${extracted.companyName}`,
        documentNumber: registrationNo,
        paymentTerms: extracted.financial.paymentTermsRequested || null,
        fileName,
        r2ObjectKey: r2Key,
        mimeType: "application/pdf",
        fileSize: buffer.length,
        aiExtractedJson: extracted as unknown as Prisma.InputJsonValue,
        aiConfidence: extracted.confidence,
        aiModel,
        remarks: remarksInput || extracted.remarks || null,
        uploadedById: access.userId,
      },
    })

    const internalUrl = `/api/business-development/documents/${doc.id}/file`
    await prisma.customerRegistration.update({
      where: { id: registration.id },
      data: {
        supportingDocuments: [
          {
            docType: docCategory === "PERSONAL_DATA_SSM" ? "SSM / Corporate Profile (PDF)" : "Customer Registration PDF",
            fileName,
            previewUrl: internalUrl,
            driveUrl: internalUrl,
            r2DocumentId: doc.id,
            source: "R2_PDF_UPLOAD",
          },
        ] as unknown as Prisma.InputJsonValue,
      },
    })

    const duplicateMatches = await findPotentialDuplicateCustomers({
      companyName: extracted.companyName,
      companyRegNoNew: extracted.companyRegNoNew,
      companyRegNoOld: extracted.companyRegNoOld,
      excludeRegistrationId: registration.id,
    })

    await prisma.auditLog.create({
      data: {
        userId: access.userId,
        userName: access.name || "BD User",
        action: "BD_NEW_CUSTOMER_PDF_UPLOADED",
        details: `Uploaded new customer PDF "${fileName}" -> ${registrationNo} (${extracted.companyName})`,
      },
    })

    return NextResponse.json({
      success: true,
      registrationId: registration.id,
      registrationNo,
      documentId: doc.id,
      duplicateMatches,
      aiModel,
    })
  } catch (error) {
    console.error("[BD Customer Onboarding Upload] Error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to process new customer PDF." },
      { status: 500 },
    )
  }
}
