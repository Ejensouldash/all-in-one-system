import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canApproveBdCustomerRegistration } from "@/lib/business-development/access"
import { toBdUpper } from "@/lib/business-development/text"

export const runtime = "nodejs"

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!access || !canApproveBdCustomerRegistration(access)) {
      return NextResponse.json(
        { error: "You do not have permission to reject customer onboarding applications." },
        { status: 403 },
      )
    }

    const { id } = await context.params
    const existing = await prisma.customerRegistration.findUnique({ where: { id } })
    if (!existing) {
      return NextResponse.json({ error: "Registration application not found." }, { status: 404 })
    }
    if (existing.status === "APPROVED") {
      return NextResponse.json(
        { error: "This application has already been approved and cannot be rejected." },
        { status: 400 },
      )
    }

    const body = (await request.json().catch(() => ({}))) as { reason?: string }
    const reason = toBdUpper(body.reason)
    if (!reason) {
      return NextResponse.json({ error: "Rejection reason is required." }, { status: 400 })
    }

    const updated = await prisma.customerRegistration.update({
      where: { id },
      data: {
        status: "REJECTED",
        onboardingStatus: "REJECTED",
        rejectionReason: reason,
        reviewedAt: new Date(),
        reviewedById: access.userId,
      },
    })

    await prisma.auditLog.create({
      data: {
        userId: access.userId,
        userName: access.name || "BD User",
        action: "REJECT_CUSTOMER_REGISTRATION",
        details: `Rejected Customer Registration ${existing.registrationNo}. Reason: ${reason}`,
      },
    })

    return NextResponse.json({
      success: true,
      message: "Registration application has been rejected.",
      registration: updated,
    })
  } catch (error) {
    console.error("[BD Customer Onboarding Reject] Error:", error)
    return NextResponse.json({ error: "Failed to reject application." }, { status: 500 })
  }
}
