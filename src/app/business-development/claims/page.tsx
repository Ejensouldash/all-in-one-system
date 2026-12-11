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
      // Signature images are large and never shown here, so the columns are picked one by one.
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
        advanceRequest: { select: { referenceNo: true } },
        items: {
          orderBy: { sortOrder: "asc" },
          select: { id: true, expenseDate: true, category: true, description: true, staffName: true, amount: true },
        },
        receipts: {
          orderBy: { createdAt: "asc" },
          select: { id: true, fileName: true, isTngStatement: true },
        },
        approvalLogs: {
          orderBy: { createdAt: "asc" },
          select: { id: true, action: true, actorName: true, remarks: true, createdAt: true },
        },
      },
    }),
    // An advance can be settled once. Those already in a claim are left out, except where that claim
    // came back for editing and still needs its own advance in the list.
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
          Goes to HOD, HR, Accountant, then GM / MD. Attach photos or PDFs of receipts; no hard copy needed.
        </p>
        <p className="mt-3 rounded-xl border border-sky-100 bg-sky-50 px-4 py-3 text-sm text-sky-900">
          <strong className="font-semibold">Self Submission:</strong> each staff member submits their own claim here,
          with receipts attached.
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
            at: formatMalaysiaDateTime(l.createdAt, false),
          })),
        }))}
        advances={advances.map(({ claims: usedIn, ...a }) => ({
          ...a,
          eventName: a.eventName || "",
          personLabel: a.personLabel || a.requesterName,
          accommodationNote: a.accommodationNote || "",
          tollParkingNote: a.tollParkingNote || "",
          petrolDieselNote: a.petrolDieselNote || "",
          activityDateFrom: toDay(a.activityDateFrom),
          activityDateTo: toDay(a.activityDateTo),
          usedInClaimId: usedIn[0]?.id || null,
        }))}
        startWithAdvanceId={typeof advance === "string" ? advance : null}
        currentUser={{
          id: access.userId,
          name: access.name || "",
          department: access.unitName || "BUSINESS DEVELOPMENT & SALES",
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
