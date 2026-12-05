import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdQuotations } from "@/lib/business-development/access"
import { BdSubNav } from "@/components/business-development/BdSubNav"
import { BdQuotationsClient } from "./BdQuotationsClient"

export const metadata = {
  title: "Commercial Quotations — Business Development | Bubbles O2 AIO",
}

export default async function BdQuotationsPage({
  searchParams,
}: {
  searchParams: Promise<{ customerId?: string }>
}) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdQuotations(access)) redirect("/dashboard")

  const { customerId } = await searchParams

  const [quotations, customers] = await Promise.all([
    prisma.bdQuotation.findMany({
      orderBy: { createdAt: "desc" },
      take: 150,
      include: {
        customer: { select: { id: true, customerCode: true, legalName: true } },
        items: { orderBy: { sortOrder: "asc" } },
      },
    }),
    prisma.customer.findMany({
      orderBy: { legalName: "asc" },
      take: 300,
      select: { id: true, customerCode: true, legalName: true, pic: true, creditTermsRaw: true },
    }),
  ])

  const serialized = quotations.map((q) => ({
    id: q.id,
    quotationNo: q.quotationNo,
    companyEntity: q.companyEntity,
    customerId: q.customerId,
    customerName: q.customer.legalName,
    customerCode: q.customer.customerCode,
    attentionTo: q.attentionTo || "",
    quotationDate: q.quotationDate.toISOString().slice(0, 10),
    validUntil: q.validUntil ? q.validUntil.toISOString().slice(0, 10) : null,
    paymentTerms: q.paymentTerms,
    grandTotal: q.grandTotal,
    status: q.status,
    preparedByName: q.preparedByName,
    itemsCount: q.items.length,
    documentId: q.documentId,
  }))

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
          Business Development • Automated Documents
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
          Commercial Quotation Generator
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Anchored to registered Customer Master records. Every generated Quotation assigns an auto-reference, creates a branded PDF, and auto-files into the Customer Master Folder.
        </p>
      </header>

      <BdSubNav />

      <BdQuotationsClient
        quotations={serialized}
        customers={customers}
        initialCustomerId={customerId || ""}
      />
    </main>
  )
}
