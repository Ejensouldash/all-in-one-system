import { notFound, redirect } from "next/navigation"
import Link from "next/link"
import { ArrowLeft } from "lucide-react"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdCustomers } from "@/lib/business-development/access"
import { BdSubNav } from "@/components/business-development/BdSubNav"
import { BdCustomerFolderClient } from "./BdCustomerFolderClient"

export const metadata = {
  title: "Customer Master Folder — Business Development | Bubbles O2 AIO",
}

export default async function BdCustomerFolderPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdCustomers(access)) redirect("/dashboard")

  const { id } = await params
  const customer = await prisma.customer.findUnique({
    where: { id },
    include: {
      addresses: { orderBy: { isDefaultBilling: "desc" } },
      bdDocuments: {
        orderBy: { createdAt: "desc" },
        include: { uploadedBy: { select: { name: true } } },
      },
      documentIntakes: {
        orderBy: { createdAt: "desc" },
        take: 40,
        include: { uploadedBy: { select: { name: true } } },
      },
      registrations: {
        orderBy: { createdAt: "desc" },
        take: 5,
      },
      bdQuotations: {
        orderBy: { createdAt: "desc" },
        take: 30,
      },
      bdOrderTrackings: {
        orderBy: { updatedAt: "desc" },
        take: 30,
        include: { lines: true, salesOrders: true, deliveryOrders: true },
      },
    },
  })

  if (!customer) notFound()

  const folderItems = [
    ...customer.bdDocuments.map((d) => ({
      id: d.id,
      source: "BD_VAULT" as const,
      category: d.category,
      title: d.title,
      documentNumber: d.documentNumber,
      documentDate: d.documentDate ? d.documentDate.toISOString().slice(0, 10) : d.createdAt.toISOString().slice(0, 10),
      paymentTerms: d.paymentTerms,
      fileName: d.fileName,
      uploadedBy: d.uploadedBy.name,
      remarks: d.remarks,
      viewUrl: `/api/business-development/documents/${d.id}/file`,
      downloadUrl: `/api/business-development/documents/${d.id}/file?download=1`,
      canDelete: true,
    })),
    ...customer.documentIntakes.map((i) => ({
      id: `sod-${i.id}`,
      source: "SOD_INTAKE" as const,
      category: "PURCHASE_ORDER",
      title: `SOD PO Intake — ${i.fileName}`,
      documentNumber: i.fileName.replace(/\.pdf$/i, ""),
      documentDate: i.createdAt.toISOString().slice(0, 10),
      paymentTerms: null,
      fileName: i.fileName,
      uploadedBy: `${i.uploadedBy.name} (Sales Ordering)`,
      remarks: `SOD Status: ${i.status}`,
      viewUrl: `/api/sales-ordering/pdf?key=${encodeURIComponent(i.r2ObjectKey)}`,
      downloadUrl: `/api/sales-ordering/pdf?key=${encodeURIComponent(i.r2ObjectKey)}`,
      canDelete: false,
    })),
    ...customer.registrations.flatMap((reg) => {
      const docs = Array.isArray(reg.supportingDocuments)
        ? (reg.supportingDocuments as Array<Record<string, unknown>>)
        : []
      return docs.map((d, idx) => ({
        id: `reg-${reg.id}-${idx}`,
        source: "GOOGLE_FORM_REG" as const,
        category: "REGISTRATION",
        title: String(d.label || d.name || `Registration Doc #${idx + 1}`),
        documentNumber: reg.registrationNo,
        documentDate: reg.createdAt.toISOString().slice(0, 10),
        paymentTerms: null,
        fileName: String(d.name || "Google Drive File"),
        uploadedBy: "Google Form Registration",
        remarks: `Reg Status: ${reg.status}`,
        viewUrl: String(d.url || d.previewUrl || "#"),
        downloadUrl: String(d.url || d.previewUrl || "#"),
        canDelete: false,
      }))
    }),
  ]

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <div className="mb-3">
        <Link
          href="/business-development/customers"
          className="inline-flex items-center gap-1.5 text-xs font-black text-teal-700 hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Back to Customer Filing
        </Link>
      </div>

      <BdSubNav />

      <BdCustomerFolderClient
        customer={{
          id: customer.id,
          customerCode: customer.customerCode,
          sageCustomerId: customer.sageCustomerId,
          legalName: customer.legalName,
          tradingName: customer.tradingName,
          companyRegistrationNo: customer.companyRegistrationNo,
          pic: customer.pic,
          phonePrimary: customer.phonePrimary,
          email: customer.email,
          zone: customer.zone,
          creditTermsRaw: customer.creditTermsRaw,
          address: customer.addresses[0]?.fullAddress || null,
        }}
        folderItems={folderItems}
        quotations={customer.bdQuotations.map((q) => ({
          id: q.id,
          quotationNo: q.quotationNo,
          quotationDate: q.quotationDate.toISOString().slice(0, 10),
          grandTotal: q.grandTotal,
          status: q.status,
          paymentTerms: q.paymentTerms,
        }))}
        orders={customer.bdOrderTrackings.map((o) => ({
          id: o.id,
          poNumber: o.poNumber,
          poDate: o.poDate ? o.poDate.toISOString().slice(0, 10) : null,
          status: o.status,
          totalOrdered: o.lines.reduce((s, l) => s + l.qtyOrdered, 0),
          totalDelivered: o.lines.reduce((s, l) => s + l.qtyDelivered, 0),
          totalBalance: o.lines.reduce((s, l) => s + l.qtyBalance, 0),
          soNumbers: o.salesOrders.map((s) => s.soNumber),
          doCount: o.deliveryOrders.length,
        }))}
      />
    </main>
  )
}
