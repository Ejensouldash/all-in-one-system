import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import {
  canAccessBdAdvances,
  hasBdRole,
} from "@/lib/business-development/access"
import { BdSubNav } from "@/components/business-development/BdSubNav"
import { BdAdvancesClient } from "./BdAdvancesClient"

export const metadata = {
  title: "Advance Requests — Business Development | Bubbles O2 AIO",
}

export default async function BdAdvancesPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdAdvances(access)) redirect("/dashboard")

  const [advances, customers] = await Promise.all([
    prisma.bdAdvanceRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        participants: { orderBy: { sortOrder: "asc" } },
        approvalLogs: { orderBy: { createdAt: "asc" } },
        customer: { select: { id: true, legalName: true } },
      },
    }),
    prisma.customer.findMany({
      orderBy: { legalName: "asc" },
      take: 200,
      select: { id: true, customerCode: true, legalName: true },
    }),
  ])

  const serialized = advances.map((a) => ({
    id: a.id,
    referenceNo: a.referenceNo,
    companyEntity: a.companyEntity,
    submissionMode: a.submissionMode as "INDIVIDUAL" | "TEAM_EVENT",
    requesterId: a.requesterId,
    requesterName: a.requesterName,
    staffNo: a.staffNo || "",
    icNo: a.icNo || "",
    phone: a.phone || "",
    position: a.position || "",
    department: a.department,
    eventName: a.eventName || "",
    destination: a.destination,
    activityDateFrom: a.activityDateFrom.toISOString().slice(0, 10),
    activityDateTo: a.activityDateTo.toISOString().slice(0, 10),
    personLabel: a.personLabel || "",
    accommodationAmount: a.accommodationAmount,
    mealAllowanceTotal: a.mealAllowanceTotal,
    tollParkingAmount: a.tollParkingAmount,
    petrolDieselAmount: a.petrolDieselAmount,
    sampleAllocationAmount: a.sampleAllocationAmount,
    otherAmount: a.otherAmount,
    totalAmount: a.totalAmount,
    requiresCooApproval: a.requiresCooApproval,
    remarks: a.remarks || "",
    status: a.status,
    rejectionReason: a.rejectionReason,
    amendmentNotes: a.amendmentNotes,
    hodApproverName: a.hodApproverName,
    hodApprovedAt: a.hodApprovedAt ? a.hodApprovedAt.toISOString().slice(0, 10) : null,
    cooApproverName: a.cooApproverName,
    cooApprovedAt: a.cooApprovedAt ? a.cooApprovedAt.toISOString().slice(0, 10) : null,
    financeProcessorName: a.financeProcessorName,
    financeProcessedAt: a.financeProcessedAt ? a.financeProcessedAt.toISOString().slice(0, 10) : null,
    customerId: a.customerId,
    customerName: a.customer?.legalName || null,
    submittedAt: a.submittedAt.toISOString().slice(0, 10),
    participants: a.participants.map((p) => ({
      id: p.id,
      staffName: p.staffName,
      dailyRate: p.dailyRate,
      daysCount: p.daysCount,
      amount: p.amount,
      remarks: p.remarks || "",
    })),
    approvalLogs: a.approvalLogs.map((l) => ({
      id: l.id,
      stage: l.stage,
      action: l.action,
      actorName: l.actorName,
      remarks: l.remarks,
      createdAt: l.createdAt.toISOString().slice(0, 16).replace("T", " "),
    })),
  }))

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
          Business Development • Admin Management
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
          Advance Request Form &amp; Approval Workflow
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Self-submission &amp; Team Event advances (e.g. MATEC). Conditional routing: HOD → COO (only when Sample Purchase Allocation &gt; RM 0) → Finance → Auto A4 PDF.
        </p>
      </header>

      <BdSubNav />

      <BdAdvancesClient
        advances={serialized}
        customers={customers}
        currentUser={{
          id: access.userId,
          name: access.name || "BD Staff",
          department: access.unitName || "BUSINESS DEVELOPMENT",
          hasSignature: Boolean(access.signatureUrl),
          isHod: hasBdRole(access, "approverHod"),
          isCoo: hasBdRole(access, "approverCoo"),
          isFinance: hasBdRole(access, "approverFinance"),
          isAdmin: hasBdRole(access, "adminCheck"),
          isSuperAdmin: access.isSuperAdmin,
        }}
      />
    </main>
  )
}
