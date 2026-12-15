import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdCustomers } from "@/lib/business-development/access"
import { BdCustomersClient } from "./BdCustomersClient"

export const metadata = {
  title: "Customer Filing & Onboarding — Business Development | Bubbles O2 AIO",
}

export default async function BdCustomersPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>
}) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdCustomers(access)) redirect("/dashboard")

  const resolvedParams = searchParams ? await searchParams : {}
  const initialTab =
    resolvedParams.tab === "ONBOARDING" || resolvedParams.tab === "UNMATCHED"
      ? resolvedParams.tab
      : "FOLDERS"

  const [customers, registrations, unmatchedDocs, staffUsers] = await Promise.all([
    // Only the columns the folder list shows. A full row carries the imported sourceData JSON,
    // which made this query ~470 KB and ~10 s for 300 customers.
    prisma.customer.findMany({
      orderBy: { legalName: "asc" },
      take: 300,
      select: {
        id: true,
        customerCode: true,
        sageCustomerId: true,
        legalName: true,
        tradingName: true,
        pic: true,
        phonePrimary: true,
        email: true,
        zone: true,
        creditTermsRaw: true,
        bdDocuments: { select: { category: true } },
        _count: {
          select: {
            bdDocuments: true,
            bdOrderTrackings: true,
            bdQuotations: true,
            salesOrders: true,
            documentIntakes: true,
          },
        },
      },
    }),
    prisma.customerRegistration.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        createdCustomer: { select: { id: true, customerCode: true, legalName: true } },
        assignedPic: { select: { id: true, name: true } },
        bdDocuments: { select: { id: true } },
      },
    }),
    prisma.bdCustomerDocument.findMany({
      where: { customerId: null },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { uploadedBy: { select: { name: true } } },
    }),
    prisma.user.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true, unit: { select: { name: true } } },
    }),
  ])

  const serializedCustomers = customers.map((c) => {
    const categoryCounts: Record<string, number> = {}
    for (const d of c.bdDocuments) {
      categoryCounts[d.category] = (categoryCounts[d.category] || 0) + 1
    }
    return {
      id: c.id,
      customerCode: c.customerCode,
      sageCustomerId: c.sageCustomerId,
      legalName: c.legalName,
      tradingName: c.tradingName,
      pic: c.pic,
      phonePrimary: c.phonePrimary,
      email: c.email,
      zone: c.zone,
      creditTermsRaw: c.creditTermsRaw,
      categoryCounts,
      totalBdDocs: c._count.bdDocuments,
      totalTrackedOrders: c._count.bdOrderTrackings,
      totalQuotations: c._count.bdQuotations,
      totalSodOrders: c._count.salesOrders,
      totalSodIntakes: c._count.documentIntakes,
    }
  })

  const serializedRegistrations = registrations.map((r) => ({
    id: r.id,
    registrationNo: r.registrationNo,
    companyName: r.companyName,
    companyRegNoNew: r.companyRegNoNew,
    contactOffice: r.contactOffice,
    emailInvoice: r.emailInvoice,
    status: r.status,
    onboardingStatus: r.onboardingStatus,
    documentStatus: r.documentStatus,
    assignedPicId: r.assignedPicId,
    assignedPicName: r.assignedPic?.name || r.assignedPicName || "",
    bdRemarks: r.bdRemarks || "",
    createdCustomerId: r.createdCustomerId,
    createdCustomerCode: r.createdCustomer?.customerCode || null,
    docsCount: Math.max(
      Array.isArray(r.supportingDocuments) ? r.supportingDocuments.length : 0,
      r.bdDocuments.length,
    ),
    createdAt: r.createdAt.toISOString().slice(0, 10),
  }))

  const serializedUnmatched = unmatchedDocs.map((d) => ({
    id: d.id,
    category: d.category,
    title: d.title,
    documentNumber: d.documentNumber,
    fileName: d.fileName,
    uploadedByName: d.uploadedBy.name,
    createdAt: d.createdAt.toISOString().slice(0, 10),
  }))

  const staffOptions = staffUsers.map((u) => ({
    id: u.id,
    name: u.name,
    unitName: u.unit?.name || "",
  }))

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
          Business Development • Document Filing &amp; Registration
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
          Customer Master Folders &amp; Onboarding Tracker
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Shared Customer Master with Sales Ordering (zero duplicate database). Centralise SSM, Bank Header, Payment Terms, TTA, LED, quotations, and PO/SO/DO files.
        </p>
      </header>

      <BdCustomersClient
        customers={serializedCustomers}
        registrations={serializedRegistrations}
        unmatchedDocs={serializedUnmatched}
        staffOptions={staffOptions}
        initialTab={initialTab}
      />
    </main>
  )
}
