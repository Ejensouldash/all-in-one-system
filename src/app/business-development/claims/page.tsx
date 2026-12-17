import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { formatMalaysiaDate, formatMalaysiaDateTime } from "@/lib/dateTime"
import { canAccessBdClaims, hasBdRole } from "@/lib/business-development/access"
import { BdClaimsClient } from "./BdClaimsClient"

export const metadata = {
  title: "Staff Claims & TEV — Business Development | Bubbles O2 AIO",
}

export default async function BdClaimsPage({
  searchParams,
}: {
  searchParams: Promise<{ advance?: string | string[] }>
}) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdClaims(access)) redirect("/dashboard")

  const { advance } = await searchParams

  const [claims, advances] = await Promise.all([
    prisma.bdClaimRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      select: {
        id: true,
        referenceNo: true,
        companyEntity: true,
        advanceRequestId: true,
        requesterId: true,
        requesterName: true,
        department: true,
        personTeamLabel: true,
        eventName: true,
        venue: true,
        eventDateFrom: true,
        eventDateTo: true,
        totalExpenses: true,
        advanceClaimTotal: true,
        balanceToClaim: true,
        remarks: true,
        status: true,
        rejectionReason: true,
        amendmentNotes: true,
        submittedAt: true,
        hodApproverName: true,
        hodApprovedAt: true,
        hrReviewerName: true,
        hrReviewedAt: true,
        accountantName: true,
        accountantApprovedAt: true,
        mdApproverName: true,
        mdApprovedAt: true,
        advanceRequest: { select: { referenceNo: true } },
        items: {
          orderBy: { sortOrder: "asc" },
          select: { id: true, expenseDate: true, category: true, description: true, staffName: true, amount: true },
        },
        receipts: {
          orderBy: { createdAt: "asc" },
          select: { id: true, fileName: true, mimeType: true, fileSize: true, isTngStatement: true },
        },
        approvalLogs: {
          orderBy: { createdAt: "asc" },
          select: { id: true, action: true, actorName: true, remarks: true, createdAt: true },
        },
      },
    }),
    prisma.bdAdvanceRequest.findMany({
      where: {
        status: { in: ["APPROVED", "PENDING_FINANCE"] },
        OR: [
          { claims: { none: { status: { not: "REJECTED" } } } },
          { claims: { some: { status: "RETURNED_FOR_AMENDMENT" } } },
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: {
        id: true,
        referenceNo: true,
        companyEntity: true,
        requesterName: true,
        department: true,
        personLabel: true,
        eventName: true,
        destination: true,
        activityDateFrom: true,
        activityDateTo: true,
        accommodationAmount: true,
        accommodationNote: true,
        tollParkingAmount: true,
        tollParkingNote: true,
        petrolDieselAmount: true,
        petrolDieselNote: true,
        mealAllowanceTotal: true,
        sampleAllocationAmount: true,
        otherAmount: true,
        totalAmount: true,
        participants: {
          orderBy: { sortOrder: "asc" },
          select: { staffName: true, dailyRate: true, daysCount: true, amount: true },
        },
        claims: { where: { status: { not: "REJECTED" } }, select: { id: true }, take: 1 },
      },
    }),
  ])

  const toDay = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : "")

  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Claims &amp; TEV</h1>
        <p className="mt-1 text-sm text-slate-500">
          Goes to HOD, HR, Accountant, then GM / MD. Attach photos or PDFs of receipts; no hard copy needed — all uploaded receipts are automatically bundled into the Claim PDF.
        </p>
        <p className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <strong className="font-semibold">Digital Receipts &amp; TNG Reminder:</strong> Each staff member submits their own claim with receipts attached. Highlight relevant transactions on Touch &apos;n Go statements before uploading.
        </p>
      </header>

      <BdClaimsClient
        claims={claims.map((c) => ({
          id: c.id,
          referenceNo: c.referenceNo,
          companyEntity: c.companyEntity,
          advanceRequestId: c.advanceRequestId || "",
          advanceReferenceNo: c.advanceRequest?.referenceNo || null,
          requesterId: c.requesterId,
          requesterName: c.requesterName,
          department: c.department,
          personTeamLabel: c.personTeamLabel || "",
          eventName: c.eventName || "",
          venue: c.venue || "",
          eventDateFrom: toDay(c.eventDateFrom),
          eventDateTo: toDay(c.eventDateTo),
          totalExpenses: c.totalExpenses,
          advanceClaimTotal: c.advanceClaimTotal,
          balanceToClaim: c.balanceToClaim,
          remarks: c.remarks || "",
          status: c.status,
          rejectionReason: c.rejectionReason,
          amendmentNotes: c.amendmentNotes,
          submittedAt: formatMalaysiaDate(c.submittedAt),
          hodApproverName: c.hodApproverName,
          hodApprovedAt: c.hodApprovedAt ? formatMalaysiaDate(c.hodApprovedAt) : null,
          hrReviewerName: c.hrReviewerName,
          hrReviewedAt: c.hrReviewedAt ? formatMalaysiaDate(c.hrReviewedAt) : null,
          accountantName: c.accountantName,
          accountantApprovedAt: c.accountantApprovedAt ? formatMalaysiaDate(c.accountantApprovedAt) : null,
          mdApproverName: c.mdApproverName,
          mdApprovedAt: c.mdApprovedAt ? formatMalaysiaDate(c.mdApprovedAt) : null,
          items: c.items.map((i) => ({
            ...i,
            expenseDate: toDay(i.expenseDate),
            staffName: i.staffName || "",
          })),
          receipts: c.receipts,
          logs: c.approvalLogs.map((l) => ({
            id: l.id,
            action: l.action,
            actorName: l.actorName,
            remarks: l.remarks,
            at: formatMalaysiaDateTime(l.createdAt),
          })),
        }))}
        advances={advances.map((a) => ({
          id: a.id,
          referenceNo: a.referenceNo,
          companyEntity: a.companyEntity,
          requesterName: a.requesterName,
          department: a.department,
          personLabel: a.personLabel || a.requesterName,
          eventName: a.eventName || "",
          destination: a.destination,
          activityDateFrom: toDay(a.activityDateFrom),
          activityDateTo: toDay(a.activityDateTo),
          accommodationAmount: a.accommodationAmount,
          accommodationNote: a.accommodationNote || "",
          tollParkingAmount: a.tollParkingAmount,
          tollParkingNote: a.tollParkingNote || "",
          petrolDieselAmount: a.petrolDieselAmount,
          petrolDieselNote: a.petrolDieselNote || "",
          mealAllowanceTotal: a.mealAllowanceTotal,
          sampleAllocationAmount: a.sampleAllocationAmount,
          otherAmount: a.otherAmount,
          totalAmount: a.totalAmount,
          participants: a.participants,
          usedInClaimId: a.claims[0]?.id || null,
        }))}
        startWithAdvanceId={typeof advance === "string" ? advance : null}
        currentUser={{
          id: access.userId,
          name: access.name || "BD Staff",
          department: "BUSINESS DEVELOPMENT",
          hasSignature: Boolean(access.signatureUrl),
          isHod: hasBdRole(access, "approverHod"),
          isHr: hasBdRole(access, "approverHr"),
          isFinance: hasBdRole(access, "approverFinance"),
          isMd: hasBdRole(access, "approverMd"),
          isAdmin: hasBdRole(access, "adminCheck"),
          isSuperAdmin: access.isSuperAdmin,
        }}
      />
    </main>
  )
}
