import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdClaims, hasBdRole } from "@/lib/business-development/access"
import { BdSubNav } from "@/components/business-development/BdSubNav"
import { BdClaimsClient } from "./BdClaimsClient"

export const metadata = {
  title: "Staff Claims & TEV — Business Development | Bubbles O2 AIO",
}

export default async function BdClaimsPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdClaims(access)) redirect("/dashboard")

  const [claims, approvedAdvances] = await Promise.all([
    prisma.bdClaimRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        items: { orderBy: { sortOrder: "asc" } },
        receipts: { orderBy: { createdAt: "asc" } },
        advanceRequest: { select: { id: true, referenceNo: true, totalAmount: true, eventName: true, destination: true } },
        approvalLogs: { orderBy: { createdAt: "asc" } },
      },
    }),
    prisma.bdAdvanceRequest.findMany({
      where: { status: { in: ["APPROVED", "PENDING_FINANCE"] } },
      orderBy: { createdAt: "desc" },
      take: 60,
      include: { participants: { orderBy: { sortOrder: "asc" } } },
    }),
  ])

  const serializedClaims = claims.map((c) => ({
    id: c.id,
    referenceNo: c.referenceNo,
    companyEntity: c.companyEntity,
    submissionMode: c.submissionMode as "INDIVIDUAL" | "TEAM_EVENT_TEV",
    advanceRequestId: c.advanceRequestId,
    advanceReferenceNo: c.advanceRequest?.referenceNo || null,
    requesterId: c.requesterId,
    requesterName: c.requesterName,
    department: c.department,
    personTeamLabel: c.personTeamLabel || "",
    eventName: c.eventName || "",
    venue: c.venue || "",
    eventDateFrom: c.eventDateFrom ? c.eventDateFrom.toISOString().slice(0, 10) : "",
    eventDateTo: c.eventDateTo ? c.eventDateTo.toISOString().slice(0, 10) : "",
    totalExpenses: c.totalExpenses,
    advanceClaimTotal: c.advanceClaimTotal,
    balanceToClaim: c.balanceToClaim,
    remarks: c.remarks || "",
    status: c.status,
    rejectionReason: c.rejectionReason,
    amendmentNotes: c.amendmentNotes,
    submittedAt: c.submittedAt.toISOString().slice(0, 10),
    adminCheckerName: c.adminCheckerName,
    adminCheckedAt: c.adminCheckedAt ? c.adminCheckedAt.toISOString().slice(0, 10) : null,
    hodApproverName: c.hodApproverName,
    hodApprovedAt: c.hodApprovedAt ? c.hodApprovedAt.toISOString().slice(0, 10) : null,
    hrReviewerName: c.hrReviewerName,
    hrReviewedAt: c.hrReviewedAt ? c.hrReviewedAt.toISOString().slice(0, 10) : null,
    accountantName: c.accountantName,
    accountantApprovedAt: c.accountantApprovedAt ? c.accountantApprovedAt.toISOString().slice(0, 10) : null,
    mdApproverName: c.mdApproverName,
    mdApprovedAt: c.mdApprovedAt ? c.mdApprovedAt.toISOString().slice(0, 10) : null,
    items: c.items.map((i) => ({
      id: i.id,
      expenseDate: i.expenseDate ? i.expenseDate.toISOString().slice(0, 10) : "",
      category: i.category,
      description: i.description,
      staffName: i.staffName || "",
      timeWindowNote: i.timeWindowNote || "",
      amount: i.amount,
      advanceDeductedAmount: i.advanceDeductedAmount,
    })),
    receipts: c.receipts.map((r) => ({
      id: r.id,
      category: r.category,
      fileName: r.fileName,
      isTngStatement: r.isTngStatement,
    })),
  }))

  const advanceOptions = approvedAdvances.map((a) => ({
    id: a.id,
    referenceNo: a.referenceNo,
    eventName: a.eventName || a.destination,
    destination: a.destination,
    dateFrom: a.activityDateFrom.toISOString().slice(0, 10),
    dateTo: a.activityDateTo.toISOString().slice(0, 10),
    totalAmount: a.totalAmount,
    submissionMode: a.submissionMode,
    participants: a.participants.map((p) => ({
      staffName: p.staffName,
      dailyRate: p.dailyRate,
      daysCount: p.daysCount,
      amount: p.amount,
    })),
  }))

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
          Business Development • Admin Management
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
          Staff Claim &amp; Travel Expenses Voucher (TEV)
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Digital receipt submission (no hard copy required), automatic Advance reconciliation, and governed 6-stage route: Admin Check → HOD → HR → Accountant → DM / MD → Landscape PDF.
        </p>
      </header>

      <BdSubNav />

      <BdClaimsClient
        claims={serializedClaims}
        advanceOptions={advanceOptions}
        currentUser={{
          id: access.userId,
          name: access.name || "BD Staff",
          department: access.unitName || "BUSINESS DEVELOPMENT & SALES",
          isAdmin: hasBdRole(access, "adminCheck"),
          isHod: hasBdRole(access, "approverHod"),
          isHr: hasBdRole(access, "approverHr"),
          isFinance: hasBdRole(access, "approverFinance"),
          isMd: hasBdRole(access, "approverMd"),
          isSuperAdmin: access.isSuperAdmin,
        }}
      />
    </main>
  )
}
