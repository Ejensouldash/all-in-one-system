import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { formatMalaysiaDate, formatMalaysiaDateTime } from "@/lib/dateTime"
import {
  canAccessBdAdvances,
  canAccessBdClaims,
  hasBdRole,
} from "@/lib/business-development/access"
import { BdAdvancesClient } from "./BdAdvancesClient"

export const metadata = {
  title: "Advance Requests — Business Development | Bubbles O2 AIO",
}

export default async function BdAdvancesPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdAdvances(access)) redirect("/dashboard")

  const [advances, customers, lastAdvance] = await Promise.all([
    prisma.bdAdvanceRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      select: {
        id: true,
        referenceNo: true,
        companyEntity: true,
        requesterId: true,
        requesterName: true,
        staffNo: true,
        icNo: true,
        phone: true,
        position: true,
        department: true,
        eventName: true,
        destination: true,
        activityDateFrom: true,
        activityDateTo: true,
        accommodationAmount: true,
        accommodationNote: true,
        mealAllowanceTotal: true,
        tollParkingAmount: true,
        tollParkingNote: true,
        petrolDieselAmount: true,
        petrolDieselNote: true,
        sampleAllocationAmount: true,
        otherAmount: true,
        totalAmount: true,
        requiresCooApproval: true,
        remarks: true,
        status: true,
        rejectionReason: true,
        amendmentNotes: true,
        hodApproverName: true,
        hodApprovedAt: true,
        cooApproverName: true,
        cooApprovedAt: true,
        financeProcessorName: true,
        financeProcessedAt: true,
        customerId: true,
        submittedAt: true,
        customer: { select: { legalName: true } },
        participants: {
          orderBy: { sortOrder: "asc" },
          select: { staffName: true, dailyRate: true, daysCount: true, amount: true },
        },
        receipts: {
          orderBy: { createdAt: "asc" },
          select: { id: true, category: true, fileName: true, mimeType: true, fileSize: true },
        },
        approvalLogs: {
          orderBy: { createdAt: "asc" },
          select: { id: true, action: true, actorName: true, remarks: true, createdAt: true },
        },
        claims: {
          where: { status: { not: "REJECTED" } },
          select: { referenceNo: true },
          take: 1,
        },
      },
    }),
    prisma.customer.findMany({
      orderBy: { legalName: "asc" },
      take: 200,
      select: { id: true, legalName: true },
    }),
    prisma.bdAdvanceRequest.findFirst({
      where: { requesterId: access.userId },
      orderBy: { createdAt: "desc" },
      select: { companyEntity: true, staffNo: true, icNo: true, phone: true, position: true, department: true },
    }),
  ])

  const serialized = advances.map((a) => {
    const canEdit = a.requesterId === access.userId || access.isSuperAdmin
    return {
      id: a.id,
      referenceNo: a.referenceNo,
      companyEntity: a.companyEntity,
      requesterId: a.requesterId,
      requesterName: a.requesterName,
      staffNo: a.staffNo || "",
      icNo: (canEdit && a.icNo) || "",
      phone: (canEdit && a.phone) || "",
      position: a.position || "",
      department: a.department,
      eventName: a.eventName || "",
      destination: a.destination,
      activityDateFrom: a.activityDateFrom.toISOString().slice(0, 10),
      activityDateTo: a.activityDateTo.toISOString().slice(0, 10),
      accommodationAmount: a.accommodationAmount,
      accommodationNote: a.accommodationNote || "",
      mealAllowanceTotal: a.mealAllowanceTotal,
      tollParkingAmount: a.tollParkingAmount,
      tollParkingNote: a.tollParkingNote || "",
      petrolDieselAmount: a.petrolDieselAmount,
      petrolDieselNote: a.petrolDieselNote || "",
      sampleAllocationAmount: a.sampleAllocationAmount,
      otherAmount: a.otherAmount,
      totalAmount: a.totalAmount,
      requiresCooApproval: a.requiresCooApproval,
      remarks: a.remarks || "",
      status: a.status,
      rejectionReason: a.rejectionReason,
      amendmentNotes: a.amendmentNotes,
      hodApproverName: a.hodApproverName,
      hodApprovedAt: a.hodApprovedAt ? formatMalaysiaDate(a.hodApprovedAt) : null,
      cooApproverName: a.cooApproverName,
      cooApprovedAt: a.cooApprovedAt ? formatMalaysiaDate(a.cooApprovedAt) : null,
      financeProcessorName: a.financeProcessorName,
      financeProcessedAt: a.financeProcessedAt ? formatMalaysiaDate(a.financeProcessedAt) : null,
      customerId: a.customerId || "",
      customerName: a.customer?.legalName || null,
      claimReferenceNo: a.claims[0]?.referenceNo || null,
      submittedAt: formatMalaysiaDate(a.submittedAt),
      participants: a.participants,
      receipts: a.receipts,
      logs: a.approvalLogs.map((l) => ({
        id: l.id,
        action: l.action,
        actorName: l.actorName,
        remarks: l.remarks,
        at: formatMalaysiaDateTime(l.createdAt),
      })),
    }
  })

  const profile = {
    companyEntity: lastAdvance?.companyEntity || "BOMSB",
    staffNo: lastAdvance?.staffNo || "",
    icNo: lastAdvance?.icNo || "",
    phone: lastAdvance?.phone || "",
    position: lastAdvance?.position || "BUSINESS DEVELOPMENT",
    department: lastAdvance?.department || "BUSINESS DEVELOPMENT",
  }

  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-5">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Advance Requests</h1>
        <p className="mt-1 text-sm text-slate-500">
          Goes to HOD, then Finance. Sample purchases also go to COO. Attach optional quotations or receipts; the generated PDF includes all attachments.
        </p>
      </header>

      <BdAdvancesClient
        advances={serialized}
        customers={customers}
        profile={profile}
        currentUser={{
          id: access.userId,
          name: access.name || "BD Staff",
          hasSignature: Boolean(access.signatureUrl),
          isHod: hasBdRole(access, "approverHod"),
          isCoo: hasBdRole(access, "approverCoo"),
          isFinance: hasBdRole(access, "approverFinance"),
          isAdmin: hasBdRole(access, "adminCheck"),
          isSuperAdmin: access.isSuperAdmin,
          canClaim: canAccessBdClaims(access),
        }}
      />
    </main>
  )
}
