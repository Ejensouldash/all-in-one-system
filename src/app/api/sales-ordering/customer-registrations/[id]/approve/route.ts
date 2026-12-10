import { NextRequest, NextResponse } from "next/server"
import { canManageSalesOrderingCustomers, getSalesOrderingAccess } from "@/lib/sales-ordering/access"
import { approveCustomerRegistrationIntoMaster } from "@/lib/business-development/customer-onboarding"

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const access = await getSalesOrderingAccess()
    if (!access || !canManageSalesOrderingCustomers(access)) {
      return NextResponse.json({ error: "Unauthorized. Customer management permission required." }, { status: 403 })
    }

    const { id } = await params
    const { customer, registration } = await approveCustomerRegistrationIntoMaster({
      registrationId: id,
      userId: access.userId,
      userName: access.name || "SOD User",
    })

    return NextResponse.json({
      success: true,
      message: `Application approved. New customer ${customer.customerCode} (${customer.legalName}) created in Customer Master.`,
      customer,
      registration,
    })
  } catch (error) {
    console.error("Approve Customer Registration Error:", error)
    const msg = error instanceof Error ? error.message : String(error)
    const status = msg.includes("not found") ? 404 : msg.includes("already been") || msg.includes("rejected") ? 400 : 500
    return NextResponse.json(
      { error: status === 500 ? `Failed to approve application: ${msg}` : msg },
      { status },
    )
  }
}
