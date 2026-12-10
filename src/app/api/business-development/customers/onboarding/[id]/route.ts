import { NextRequest, NextResponse } from "next/server"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canManageBdCustomerOnboarding } from "@/lib/business-development/access"
import {
  findPotentialDuplicateCustomers,
  parseCreditTermDays,
} from "@/lib/business-development/customer-onboarding"
import { upperBdFields } from "@/lib/business-development/text"

export const runtime = "nodejs"

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!access || !canManageBdCustomerOnboarding(access)) {
      return NextResponse.json(
        { error: "You do not have permission to update customer onboarding records." },
        { status: 403 },
      )
    }

    const { id } = await context.params
    const existing = await prisma.customerRegistration.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "Registration record not found." }, { status: 404 })
    }

    const body = upperBdFields((await request.json()) as Record<string, unknown>)
    const str = (val: unknown) => (typeof val === "string" ? val.trim() : val == null ? "" : String(val).trim())

    const companyName = str(body.companyName) || existing.companyName
    const companyRegNoNew = body.companyRegNoNew !== undefined ? str(body.companyRegNoNew) || null : existing.companyRegNoNew
    const companyRegNoOld = body.companyRegNoOld !== undefined ? str(body.companyRegNoOld) || null : existing.companyRegNoOld

    let assignedPicId = existing.assignedPicId
    let assignedPicName = existing.assignedPicName
    if (body.assignedPicId !== undefined) {
      const picId = str(body.assignedPicId)
      if (!picId) {
        assignedPicId = null
        assignedPicName = null
      } else {
        const picUser = await prisma.user.findUnique({ where: { id: picId }, select: { id: true, name: true } })
        if (picUser) {
          assignedPicId = picUser.id
          assignedPicName = picUser.name
        }
      }
    }

    const existingFinancial =
      existing.financial && typeof existing.financial === "object"
        ? (existing.financial as Record<string, unknown>)
        : {}
    const incomingFinancial =
      body.financial && typeof body.financial === "object"
        ? (body.financial as Record<string, unknown>)
        : {}

    const mergedFinancial: Record<string, unknown> = {
      ...existingFinancial,
      ...incomingFinancial,
    }
    if (body.tradingName !== undefined) mergedFinancial.tradingName = str(body.tradingName)
    if (body.pic !== undefined) mergedFinancial.primaryPic = str(body.pic)
    if (body.zone !== undefined) mergedFinancial.zone = str(body.zone)
    if (body.sageCustomerId !== undefined) mergedFinancial.sageCustomerId = str(body.sageCustomerId)
    if (body.deliveryAddress !== undefined) mergedFinancial.deliveryAddress = str(body.deliveryAddress)

    const rawTerms = typeof mergedFinancial.paymentTermsRequested === "string" ? mergedFinancial.paymentTermsRequested : ""
    if (mergedFinancial.creditTermDays === undefined || mergedFinancial.creditTermDays === "" || mergedFinancial.creditTermDays === null) {
      mergedFinancial.creditTermDays = parseCreditTermDays(rawTerms)
    } else {
      const n = Number(mergedFinancial.creditTermDays)
      mergedFinancial.creditTermDays = Number.isFinite(n) ? Math.round(n) : parseCreditTermDays(rawTerms)
    }

    const updated = await prisma.customerRegistration.update({
      where: { id },
      data: {
        companyName,
        companyRegNoNew,
        companyRegNoOld,
        tinNo: body.tinNo !== undefined ? str(body.tinNo) || null : existing.tinNo,
        sstNo: body.sstNo !== undefined ? str(body.sstNo) || null : existing.sstNo,
        msicCode: body.msicCode !== undefined ? str(body.msicCode) || null : existing.msicCode,
        businessType: body.businessType !== undefined ? str(body.businessType) || null : existing.businessType,
        natureOfBusiness: body.natureOfBusiness !== undefined ? str(body.natureOfBusiness) || null : existing.natureOfBusiness,
        businessAddress: body.businessAddress !== undefined ? str(body.businessAddress) || null : existing.businessAddress,
        registeredAddress: body.registeredAddress !== undefined ? str(body.registeredAddress) || null : existing.registeredAddress,
        businessCommencementDate:
          body.businessCommencementDate !== undefined
            ? str(body.businessCommencementDate) || null
            : existing.businessCommencementDate,
        annualTurnover: body.annualTurnover !== undefined ? str(body.annualTurnover) || null : existing.annualTurnover,
        paidUpCapital: body.paidUpCapital !== undefined ? str(body.paidUpCapital) || null : existing.paidUpCapital,
        contactOffice: body.contactOffice !== undefined ? str(body.contactOffice) || null : existing.contactOffice,
        contactFax: body.contactFax !== undefined ? str(body.contactFax) || null : existing.contactFax,
        emailInvoice: body.emailInvoice !== undefined ? str(body.emailInvoice) || null : existing.emailInvoice,
        contacts: (body.contacts !== undefined ? body.contacts : existing.contacts) as Prisma.InputJsonValue,
        financial: mergedFinancial as Prisma.InputJsonValue,
        directors: (body.directors !== undefined ? body.directors : existing.directors) as Prisma.InputJsonValue,
        tradeReferences: (body.tradeReferences !== undefined ? body.tradeReferences : existing.tradeReferences) as Prisma.InputJsonValue,
        guarantors: (body.guarantors !== undefined ? body.guarantors : existing.guarantors) as Prisma.InputJsonValue,
        assignedPicId,
        assignedPicName,
        onboardingStatus: body.onboardingStatus !== undefined ? str(body.onboardingStatus) || existing.onboardingStatus : existing.onboardingStatus,
        documentStatus: body.documentStatus !== undefined ? str(body.documentStatus) || existing.documentStatus : existing.documentStatus,
        bdRemarks: body.bdRemarks !== undefined ? str(body.bdRemarks) || null : existing.bdRemarks,
      },
    })

    const duplicateMatches = await findPotentialDuplicateCustomers({
      companyName: updated.companyName,
      companyRegNoNew: updated.companyRegNoNew,
      companyRegNoOld: updated.companyRegNoOld,
      excludeRegistrationId: updated.id,
    })

    return NextResponse.json({
      success: true,
      registration: updated,
      duplicateMatches,
    })
  } catch (error) {
    console.error("[BD Customer Onboarding PATCH] Error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to save onboarding details." },
      { status: 500 },
    )
  }
}
