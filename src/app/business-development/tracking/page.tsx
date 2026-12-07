import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import {
  canAccessBdTracking,
  canManageBdOrderTracking,
} from "@/lib/business-development/access"
import { BdSubNav } from "@/components/business-development/BdSubNav"
import { BdOrderTrackingClient } from "./BdOrderTrackingClient"

export const metadata = {
  title: "PO & UBS SO/DO Tracking — Business Development | Bubbles O2 AIO",
}

export default async function BdOrderTrackingPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdTracking(access)) redirect("/dashboard")

  const [orders, customers, recentSodIntakes] = await Promise.all([
    prisma.bdOrderTracking.findMany({
      orderBy: [{ updatedAt: "desc" }],
      take: 200,
      include: {
        customer: { select: { id: true, customerCode: true, legalName: true } },
        poDocument: { select: { id: true, fileName: true } },
        salesIntake: { select: { id: true, r2ObjectKey: true, fileName: true, status: true } },
        lines: { orderBy: { sku: "asc" } },
        salesOrders: {
          orderBy: { createdAt: "desc" },
          include: { document: { select: { id: true, fileName: true } } },
        },
        deliveryOrders: {
          orderBy: { createdAt: "desc" },
          include: { document: { select: { id: true, fileName: true } } },
        },
      },
    }),
    prisma.customer.findMany({
      orderBy: { legalName: "asc" },
      take: 300,
      select: { id: true, customerCode: true, legalName: true },
    }),
    prisma.salesDocumentIntake.findMany({
      where: {
        status: { not: "DUPLICATE" },
        bdOrderTrackings: { none: {} },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: {
        matchedCustomer: { select: { legalName: true } },
        salesOrder: { select: { internalSoNo: true, poNumber: true } },
      },
    }),
  ])

  const serializedOrders = orders.map((o) => ({
    id: o.id,
    customerId: o.customerId,
    customerName: o.customer?.legalName || o.customerName,
    customerCode: o.customer?.customerCode || null,
    poNumber: o.poNumber,
    poDate: o.poDate ? o.poDate.toISOString().slice(0, 10) : null,
    paymentTerms: o.paymentTerms,
    status: o.status,
    isHistorical: o.isHistorical,
    bdRemarks: o.bdRemarks || "",
    logisticsRemarks: o.logisticsRemarks || "",
    poDocumentId: o.poDocument?.id || null,
    poDocumentName: o.poDocument?.fileName || null,
    sodPdfKey: o.salesIntake?.r2ObjectKey || null,
    sodStatus: o.salesIntake?.status || null,
    updatedAt: o.updatedAt.toISOString().slice(0, 10),
    lines: o.lines.map((l) => ({
      id: l.id,
      sku: l.sku,
      description: l.description,
      uom: l.uom,
      qtyOrdered: l.qtyOrdered,
      qtyDelivered: l.qtyDelivered,
      qtyBalance: l.qtyBalance,
    })),
    salesOrders: o.salesOrders.map((s) => ({
      id: s.id,
      soNumber: s.soNumber,
      soDate: s.soDate ? s.soDate.toISOString().slice(0, 10) : null,
      status: s.status,
      totalAmount: s.totalAmount,
      documentId: s.document?.id || null,
      fileName: s.document?.fileName || null,
    })),
    deliveryOrders: o.deliveryOrders.map((d) => ({
      id: d.id,
      doNumber: d.doNumber,
      doDate: d.doDate ? d.doDate.toISOString().slice(0, 10) : null,
      totalQty: d.totalQty,
      remarks: d.remarks,
      documentId: d.document?.id || null,
      fileName: d.document?.fileName || null,
    })),
  }))

  const unsyncedIntakes = recentSodIntakes.map((i) => {
    const raw = (i.extractedData && typeof i.extractedData === "object"
      ? i.extractedData
      : {}) as Record<string, unknown>
    return {
      id: i.id,
      poNumber: i.salesOrder?.poNumber || String(raw.poNumber || i.fileName.replace(/\.pdf$/i, "")),
      customerName: i.matchedCustomer?.legalName || String(raw.customerName || "Pending Match"),
      status: i.status,
      createdAt: i.createdAt.toISOString().slice(0, 10),
    }
  })

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
          Business Development • Historical PO &amp; UBS SO / DO Tracking
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
          Order Fulfillment &amp; Delivery Balance Monitor
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Upload PDFs from UBS / SharePoint (PO, UBS SO, DO) for automatic AI extraction and linking — monitor Ordered, Delivered, and Balance quantities and view or download source PDFs in one place.
        </p>
      </header>

      <BdSubNav />

      <BdOrderTrackingClient
        orders={serializedOrders}
        customers={customers}
        unsyncedIntakes={unsyncedIntakes}
        canManage={canManageBdOrderTracking(access)}
      />
    </main>
  )
}
