import { Suspense } from "react"
import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import {
  canAccessBdTracking,
  canManageBdOrderTracking,
} from "@/lib/business-development/access"
import { BdOrderTrackingClient } from "./BdOrderTrackingClient"
import { BdMasterListTracker } from "./BdMasterListTracker"
import {
  getActiveMasterListImport,
  getTrackerFilterOptions,
  getTrackerPage,
  type TrackerFilters,
} from "@/lib/business-development/master-list-server"

export const metadata = {
  title: "PO & UBS SO/DO Tracking — Business Development | Bubbles O2 AIO",
}

type TrackingSearchParams = Partial<Record<keyof TrackerFilters, string>>

export default async function BdOrderTrackingPage(props: { searchParams: Promise<TrackingSearchParams> }) {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canAccessBdTracking(access)) redirect("/dashboard")

  const sp = await props.searchParams
  const filters: TrackerFilters = {
    q: sp.q?.slice(0, 100) || undefined,
    customer: sp.customer || undefined,
    month: sp.month || undefined,
    date: sp.date || undefined,
    sku: sp.sku || undefined,
    status: sp.status || undefined,
    method: sp.method || undefined,
    page: Math.max(1, Number(sp.page) || 1),
  }
  const masterImport = await getActiveMasterListImport()
  const [trackerPage, trackerOptions] = masterImport
    ? await Promise.all([getTrackerPage(masterImport.id, filters), getTrackerFilterOptions(masterImport.id)])
    : [null, null]

  return (
    <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-4">
        <p className="text-xs font-black uppercase tracking-[0.24em] text-teal-700">
          Business Development • PO / SO / DO Tracking (BD × SOD × LNW)
        </p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-slate-950">
          Order Fulfillment &amp; Delivery Balance Monitor
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Track every PO row from the SharePoint Master List through SOD Sales Orders to LNW Delivery Orders.
        </p>
      </header>

      <BdMasterListTracker
        importInfo={
          masterImport
            ? {
                fileName: masterImport.fileName,
                rowCount: masterImport.rowCount,
                importedByName: masterImport.importedByName,
                committedAt: masterImport.committedAt?.toISOString() ?? null,
              }
            : null
        }
        rows={trackerPage?.rows ?? []}
        summary={trackerPage?.summary ?? { total: 0, issuedSo: 0, delivered: 0, pending: 0 }}
        filtered={trackerPage?.filtered ?? 0}
        page={trackerPage?.page ?? 1}
        pageCount={trackerPage?.pageCount ?? 1}
        filters={filters}
        options={{ customers: trackerOptions?.customers ?? [], months: trackerOptions?.months ?? [] }}
        canImport={canManageBdOrderTracking(access)}
      />

      {/* The AI linker stays available (it is the only way to file customer PDFs), folded away by default. */}
      <details className="group mt-2 rounded-2xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
          <span>
            <span className="block text-base font-bold text-slate-900">AI Smart Filing (Upload PDF)</span>
            <span className="block text-xs text-slate-500">
              Upload PO, UBS SO, DO, SSM, Bank, TTA or LED PDFs. AI files them into Customer Filing and links PO / SO / DO.
            </span>
          </span>
          <span className="shrink-0 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-700 group-open:bg-slate-900 group-open:text-white">
            <span className="group-open:hidden">Open</span>
            <span className="hidden group-open:inline">Close</span>
          </span>
        </summary>
        <div className="border-t border-slate-100 px-5 pb-5 pt-4">
          <Suspense fallback={<p className="py-6 text-center text-xs text-slate-400">Loading AI Smart Filing…</p>}>
            <LegacyFilingSection canManage={canManageBdOrderTracking(access)} />
          </Suspense>
        </div>
      </details>
    </main>
  )
}

/**
 * The older AI Smart Filing linker. It streams in after the Master List tracker so the tracker never
 * waits on these queries, including on every filter change.
 */
async function LegacyFilingSection({ canManage }: { canManage: boolean }) {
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
    <BdOrderTrackingClient
      orders={serializedOrders}
      customers={customers}
      unsyncedIntakes={unsyncedIntakes}
      canManage={canManage}
    />
  )
}
