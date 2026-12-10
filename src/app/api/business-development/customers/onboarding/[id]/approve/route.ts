import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo } from "@/lib/access"
import { canApproveBdCustomerRegistration } from "@/lib/business-development/access"
import {
  approveCustomerRegistrationIntoMaster,
  type ApprovalMasterOverrides,
} from "@/lib/business-development/customer-onboarding"

export const runtime = "nodejs"

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!access || !canApproveBdCustomerRegistration(access)) {
      return NextResponse.json(
        { error: "You do not have permission to approve new customers into Customer Master." },
        { status: 403 },
      )
    }

    const { id } = await context.params
    const body = (await request.json().catch(() => ({}))) as ApprovalMasterOverrides

    const { customer, registration } = await approveCustomerRegistrationIntoMaster({
      registrationId: id,
      userId: access.userId,
      userName: access.name || "BD User",
      overrides: body,
    })

    return NextResponse.json({
      success: true,
      message: `Approved! Customer ${customer.customerCode} (${customer.legalName}) created in Customer Master.`,
      customer,
      registration,
    })
  } catch (error) {
    console.error("[BD Customer Onboarding Approve] Error:", error)
    const msg = error instanceof Error ? error.message : String(error)
    const status = msg.includes("not found") ? 404 : msg.includes("already been") || msg.includes("rejected") ? 400 : 500
    return NextResponse.json(
      { error: status === 500 ? `Failed to approve registration: ${msg}` : msg },
      { status },
    )
  }
}
