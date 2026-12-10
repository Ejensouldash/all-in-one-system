import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canManageBdCustomerOnboarding } from "@/lib/business-development/access"
import { extractNewCustomerPdfWithAi } from "@/lib/business-development/ai-customer-extractor"
import { findPotentialDuplicateCustomers } from "@/lib/business-development/customer-onboarding"
import { readBdFileFromR2 } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"
export const maxDuration = 60

export async function POST(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!access || !canManageBdCustomerOnboarding(access)) {
      return NextResponse.json({ error: "Permission required to reprocess PDF." }, { status: 403 })
    }

    const { id } = await context.params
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
    const { data: extracted, model } = await extractNewCustomerPdfWithAi(pdfBuffer, doc.fileName)

    await prisma.bdCustomerDocument.update({
      where: { id: doc.id },
      data: {
        aiExtractedJson: extracted as unknown as Prisma.InputJsonValue,
        aiConfidence: extracted.confidence,
        aiModel: model,
      },
    })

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
