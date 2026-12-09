"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Search,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Download,
  Plus,
  RefreshCw,
  Truck,
  FileText,
  Save,
  Loader2,
  X,
  Info,
} from "lucide-react"
import type { BdOrderStatus } from "@prisma/client"
import {
  BD_ORDER_STATUSES,
  BD_STANDARD_SKUS,
} from "@/lib/business-development/constants"
import { BdSmartUploadPanel } from "@/components/business-development/BdSmartUploadPanel"
import {
  addManualDeliveryToOrder,
  createManualBdOrderTracking,
  syncSalesIntakeToBdTracking,
  updateBdOrderTrackingStatus,
} from "@/app/actions/business-development"

type TrackedOrder = {
  id: string
  customerId: string | null
  customerName: string
  customerCode: string | null
  poNumber: string
  poDate: string | null
  paymentTerms: string | null
  status: string
  isHistorical: boolean
  bdRemarks: string
  logisticsRemarks: string
  poDocumentId: string | null
  poDocumentName: string | null
  sodPdfKey: string | null
  sodStatus: string | null
  updatedAt: string
  lines: Array<{
    id: string
    sku: string
    description: string
    uom: string
    qtyOrdered: number
    qtyDelivered: number
    qtyBalance: number
  }>
  salesOrders: Array<{
    id: string
    soNumber: string
    soDate: string | null
    status: string
    totalAmount: number | null
    documentId: string | null
    fileName: string | null
  }>
  deliveryOrders: Array<{
    id: string
    doNumber: string
    doDate: string | null
    totalQty: number
    remarks: string | null
    documentId: string | null
    fileName: string | null
  }>
}

type CustomerOption = { id: string; customerCode: string; legalName: string }
type UnsyncedIntake = { id: string; poNumber: string; customerName: string; status: string; createdAt: string }

export function BdOrderTrackingClient({
  orders,
  customers,
  unsyncedIntakes,
  canManage,
}: {
  orders: TrackedOrder[]
  customers: CustomerOption[]
  unsyncedIntakes: UnsyncedIntake[]
  canManage: boolean
}) {
  const router = useRouter()
  const [search, setSearch] = useState("")
  const [statusFilter, setStatusFilter] = useState("ALL")
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [showNewPoModal, setShowNewPoModal] = useState(false)
  const [doModalOrder, setDoModalOrder] = useState<TrackedOrder | null>(null)
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)

  // Inline status/remarks edit state per expanded order
  const [statusEdits, setStatusEdits] = useState<
    Record<string, { status: BdOrderStatus; bdRemarks: string; logisticsRemarks: string }>
  >({})

  // Manual PO form state
  const [newPo, setNewPo] = useState({
    customerId: "",
    customerName: "",
    poNumber: "",
    poDate: new Date().toISOString().slice(0, 10),
    soNumber: "",
    paymentTerms: "30 DAYS",
    bdRemarks: "",
    lines: [{ sku: "B2O2-425-24", description: "BUBBLES O2 425ML (24 BOTTLE / CARTON)", uom: "CTN", qtyOrdered: 0 }],
  })

  // Manual DO form state
  const [newDo, setNewDo] = useState({
    doNumber: "",
    doDate: new Date().toISOString().slice(0, 10),
    remarks: "",
    qtyBySku: {} as Record<string, number>,
  })

  const filtered = orders.filter((o) => {
    const matchesStatus = statusFilter === "ALL" || o.status === statusFilter
    const q = search.trim().toLowerCase()
    if (!q) return matchesStatus
    return (
      matchesStatus &&
      (o.poNumber.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q) ||
        o.salesOrders.some((s) => s.soNumber.toLowerCase().includes(q)) ||
        o.deliveryOrders.some((d) => d.doNumber.toLowerCase().includes(q)) ||
        o.lines.some((l) => l.sku.toLowerCase().includes(q) || l.description.toLowerCase().includes(q)))
    )
  })

  const toggleExpand = (o: TrackedOrder) => {
    if (expandedId === o.id) {
      setExpandedId(null)
    } else {
      setExpandedId(o.id)
      setStatusEdits((prev) => ({
        ...prev,
        [o.id]: {
          status: o.status as BdOrderStatus,
          bdRemarks: o.bdRemarks,
          logisticsRemarks: o.logisticsRemarks,
        },
      }))
    }
  }

  const handleSaveOrderEdit = (orderId: string) => {
    const draft = statusEdits[orderId]
    if (!draft) return
    startTransition(async () => {
      const res = await updateBdOrderTrackingStatus({
        orderId,
        status: draft.status,
        bdRemarks: draft.bdRemarks,
        logisticsRemarks: draft.logisticsRemarks,
      })
      if (res.success) {
        setToast("Order status and remarks updated successfully.")
        router.refresh()
      } else {
        setToast(res.error || "Failed to update order.")
      }
    })
  }

  const handleSyncIntake = (intakeId: string) => {
    startTransition(async () => {
      const res = await syncSalesIntakeToBdTracking(intakeId)
      if (res.success) {
        setToast("PO from Sales Ordering synced to BD Tracker successfully.")
        router.refresh()
      } else {
        setToast(res.error || "Failed to sync PO.")
      }
    })
  }

  const handleCreateManualPo = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const res = await createManualBdOrderTracking(newPo)
      if (res.success) {
        setShowNewPoModal(false)
        setToast("Historical PO record created successfully.")
        router.refresh()
      } else {
        setToast(res.error || "Failed to create PO record.")
      }
    })
  }

  const openDoModal = (o: TrackedOrder) => {
    const map: Record<string, number> = {}
    o.lines.forEach((l) => {
      map[l.sku] = l.qtyBalance
    })
    setNewDo({
      doNumber: "",
      doDate: new Date().toISOString().slice(0, 10),
      remarks: "",
      qtyBySku: map,
    })
    setDoModalOrder(o)
  }

  const handleCreateManualDo = (e: React.FormEvent) => {
    e.preventDefault()
    if (!doModalOrder) return
    const items = doModalOrder.lines
      .map((l) => ({
        sku: l.sku,
        description: l.description,
        uom: l.uom,
        qtyDelivered: Number(newDo.qtyBySku[l.sku] || 0),
      }))
      .filter((i) => i.qtyDelivered > 0)

    startTransition(async () => {
      const res = await addManualDeliveryToOrder({
        orderId: doModalOrder.id,
        doNumber: newDo.doNumber,
        doDate: newDo.doDate,
        remarks: newDo.remarks,
        items,
      })
      if (res.success) {
        setDoModalOrder(null)
        setToast("Delivery Order logged and remaining balances recalculated.")
        router.refresh()
      } else {
        setToast(res.error || "Failed to record Delivery Order.")
      }
    })
  }

  const badgeClassFor = (status: string) =>
    BD_ORDER_STATUSES.find((s) => s.id === status)?.badgeClass ||
    "bg-slate-100 text-slate-700 border-slate-200"

  return (
    <div className="space-y-6">
      {toast && (
        <div className="flex items-center justify-between rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-bold text-teal-900">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* AI Smart Upload Panel (UBS SO / DO / Historical PO) */}
      {canManage && (
        <BdSmartUploadPanel
          customers={customers}
          onUploaded={() => router.refresh()}
        />
      )}

      {/* SOD Viewing Clarification Note (from Proposal PDF 2 Slide 12 & 14) */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/80 p-4 text-xs text-amber-950">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <p className="font-black">BD ↔ SOD &amp; Logistics Operations Note</p>
          <p className="mt-0.5 text-amber-900">
            The delivery/PO status shown here is for centralised monitoring and viewing purposes. For any enquiries, clarifications, or urgent delivery updates, please contact the SOD or Logistics Team directly via WhatsApp.
          </p>
        </div>
      </div>

      {/* Sync Bridge from Sales Ordering Intakes */}
      {canManage && unsyncedIntakes.length > 0 && (
        <section className="rounded-3xl border border-cyan-200 bg-cyan-50/50 p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-black uppercase tracking-wider text-cyan-900">
              New POs from Sales Ordering ({unsyncedIntakes.length} ready to sync)
            </h3>
            <Link href="/forms/sales-ordering/po-customer" className="text-xs font-black text-cyan-700 underline">
              Open SOD PO Customer →
            </Link>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {unsyncedIntakes.slice(0, 8).map((i) => (
              <button
                key={i.id}
                onClick={() => handleSyncIntake(i.id)}
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-800 shadow-xs hover:bg-cyan-600 hover:text-white transition"
              >
                <RefreshCw className={`h-3 w-3 ${isPending ? "animate-spin" : ""}`} />
                Sync {i.poNumber} ({i.customerName.slice(0, 22)})
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Filter & Actions Bar */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Customer, PO Number, UBS SO Number, DO Number, or SKU (e.g. 425ML / 800ML)..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm font-semibold text-slate-900 outline-none focus:border-teal-500"
          />
        </div>

        {canManage && (
          <button
            onClick={() => setShowNewPoModal(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-slate-950 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-teal-600"
          >
            <Plus className="h-4 w-4" /> Manual Historical PO
          </button>
        )}
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          onClick={() => setStatusFilter("ALL")}
          className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${
            statusFilter === "ALL" ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-600"
          }`}
        >
          All ({orders.length})
        </button>
        {BD_ORDER_STATUSES.map((st) => {
          const cnt = orders.filter((o) => o.status === st.id).length
          return (
            <button
              key={st.id}
              onClick={() => setStatusFilter(st.id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-black transition ${
                statusFilter === st.id
                  ? "border-slate-950 bg-slate-950 text-white"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              }`}
            >
              {st.label} ({cnt})
            </button>
          )
        })}
      </div>

      {/* Main PO / SO / DO Tracking Table */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-950 text-[11px] font-black uppercase tracking-wider text-slate-200">
              <tr>
                <th className="px-4 py-3.5">PO / Customer</th>
                <th className="px-4 py-3.5">Linked UBS SO</th>
                <th className="px-4 py-3.5">SKU(s)</th>
                <th className="px-4 py-3.5 text-right">Order Qty</th>
                <th className="px-4 py-3.5 text-right">Delivered</th>
                <th className="px-4 py-3.5 text-right">Balance</th>
                <th className="px-4 py-3.5">Status</th>
                <th className="px-4 py-3.5 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((o) => {
                const totalOrd = o.lines.reduce((s, l) => s + l.qtyOrdered, 0)
                const totalDel = o.lines.reduce((s, l) => s + l.qtyDelivered, 0)
                const totalBal = o.lines.reduce((s, l) => s + l.qtyBalance, 0)
                const isOpen = expandedId === o.id
                const editDraft = statusEdits[o.id]

                return (
                  <FragmentRow
                    key={o.id}
                    o={o}
                    totalOrd={totalOrd}
                    totalDel={totalDel}
                    totalBal={totalBal}
                    isOpen={isOpen}
                    canManage={canManage}
                    isPending={isPending}
                    badgeClass={badgeClassFor(o.status)}
                    editDraft={editDraft}
                    onToggle={() => toggleExpand(o)}
                    onEditChange={(next) =>
                      setStatusEdits((prev) => ({ ...prev, [o.id]: next }))
                    }
                    onSaveEdit={() => handleSaveOrderEdit(o.id)}
                    onOpenDoModal={() => openDoModal(o)}
                  />
                )
              })}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <div className="p-12 text-center">
            <p className="text-sm font-bold text-slate-600">
              No PO / SO records found. Upload a UBS PDF or click Sync from Sales Ordering above.
            </p>
          </div>
        )}
      </div>

      {/* Manual Historical PO Modal */}
      {showNewPoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateManualPo}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-lg font-black text-slate-950">Add Historical / Manual PO Tracking</h3>
              <button type="button" onClick={() => setShowNewPoModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">Registered Customer</label>
                <select
                  value={newPo.customerId}
                  onChange={(e) => {
                    const c = customers.find((x) => x.id === e.target.value)
                    setNewPo((p) => ({
                      ...p,
                      customerId: e.target.value,
                      customerName: c ? c.legalName : p.customerName,
                    }))
                  }}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                >
                  <option value="">-- Type Custom Name Below --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.legalName} ({c.customerCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">Customer Name *</label>
                <input
                  required
                  value={newPo.customerName}
                  onChange={(e) => setNewPo((p) => ({ ...p, customerName: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">PO Number *</label>
                <input
                  required
                  value={newPo.poNumber}
                  onChange={(e) => setNewPo((p) => ({ ...p, poNumber: e.target.value }))}
                  placeholder="e.g. PO-1042"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">UBS SO Number (Optional)</label>
                <input
                  value={newPo.soNumber}
                  onChange={(e) => setNewPo((p) => ({ ...p, soNumber: e.target.value }))}
                  placeholder="e.g. SO-260012"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">PO Date</label>
                <input
                  type="date"
                  value={newPo.poDate}
                  onChange={(e) => setNewPo((p) => ({ ...p, poDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">Payment Terms</label>
                <input
                  value={newPo.paymentTerms}
                  onChange={(e) => setNewPo((p) => ({ ...p, paymentTerms: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between">
                <label className="text-xs font-black text-slate-700">SKU Line Items</label>
                <button
                  type="button"
                  onClick={() =>
                    setNewPo((p) => ({
                      ...p,
                      lines: [
                        ...p.lines,
                        { sku: "B2O2-800-12", description: "BUBBLES O2 800ML (12 BOTTLE / CARTON)", uom: "CTN", qtyOrdered: 0 },
                      ],
                    }))
                  }
                  className="text-xs font-black text-teal-700 hover:underline"
                >
                  + Add SKU Row
                </button>
              </div>
              <div className="space-y-2">
                {newPo.lines.map((line, idx) => (
                  <div key={idx} className="grid grid-cols-12 gap-2">
                    <select
                      value={line.sku}
                      onChange={(e) => {
                        const preset = BD_STANDARD_SKUS.find((s) => s.sku === e.target.value)
                        setNewPo((p) => ({
                          ...p,
                          lines: p.lines.map((l, i) =>
                            i === idx
                              ? {
                                  ...l,
                                  sku: e.target.value,
                                  description: preset?.description || l.description,
                                  uom: preset?.uom || "CTN",
                                }
                              : l,
                          ),
                        }))
                      }}
                      className="col-span-5 rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold"
                    >
                      {BD_STANDARD_SKUS.map((s) => (
                        <option key={s.sku} value={s.sku}>
                          {s.shortLabel} ({s.sku})
                        </option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={1}
                      required
                      value={line.qtyOrdered || ""}
                      onChange={(e) =>
                        setNewPo((p) => ({
                          ...p,
                          lines: p.lines.map((l, i) =>
                            i === idx ? { ...l, qtyOrdered: Number(e.target.value) } : l,
                          ),
                        }))
                      }
                      placeholder="Order Qty"
                      className="col-span-4 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                    />
                    <input
                      value={line.uom}
                      onChange={(e) =>
                        setNewPo((p) => ({
                          ...p,
                          lines: p.lines.map((l, i) => (i === idx ? { ...l, uom: e.target.value } : l)),
                        }))
                      }
                      className="col-span-2 rounded-xl border border-slate-200 px-2 py-2 text-xs font-bold"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setNewPo((p) => ({ ...p, lines: p.lines.filter((_, i) => i !== idx) }))
                      }
                      className="col-span-1 text-rose-500"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1 block text-xs font-black text-slate-600">Remarks</label>
              <input
                value={newPo.bdRemarks}
                onChange={(e) => setNewPo((p) => ({ ...p, bdRemarks: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowNewPoModal(false)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-5 py-2 text-xs font-black text-white hover:bg-teal-500"
              >
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save PO Record
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Record Manual Delivery Order Modal */}
      {doModalOrder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleCreateManualDo}
            className="w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-black text-slate-950">Log Delivery Order (DO)</h3>
                <p className="text-xs text-slate-500">
                  PO: {doModalOrder.poNumber} · {doModalOrder.customerName}
                </p>
              </div>
              <button type="button" onClick={() => setDoModalOrder(null)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">DO Number *</label>
                <input
                  required
                  value={newDo.doNumber}
                  onChange={(e) => setNewDo((d) => ({ ...d, doNumber: e.target.value }))}
                  placeholder="e.g. DO-260188"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-black text-slate-600">DO Date</label>
                <input
                  type="date"
                  value={newDo.doDate}
                  onChange={(e) => setNewDo((d) => ({ ...d, doDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            <div className="mt-4 space-y-2">
              <p className="text-xs font-black text-slate-700">Delivered Quantities by SKU</p>
              {doModalOrder.lines.map((l) => (
                <div key={l.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                  <div className="text-xs">
                    <p className="font-black text-slate-900">{l.sku}</p>
                    <p className="text-[11px] text-slate-500">Balance: {l.qtyBalance} {l.uom}</p>
                  </div>
                  <input
                    type="number"
                    min={0}
                    value={newDo.qtyBySku[l.sku] ?? 0}
                    onChange={(e) =>
                      setNewDo((d) => ({
                        ...d,
                        qtyBySku: { ...d.qtyBySku, [l.sku]: Number(e.target.value) },
                      }))
                    }
                    className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-right text-xs font-black"
                  />
                </div>
              ))}
            </div>

            <div className="mt-4">
              <label className="mb-1 block text-xs font-black text-slate-600">Delivery Remarks</label>
              <input
                value={newDo.remarks}
                onChange={(e) => setNewDo((d) => ({ ...d, remarks: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDoModalOrder(null)}
                className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending}
                className="rounded-xl bg-teal-600 px-5 py-2 text-xs font-black text-white hover:bg-teal-500"
              >
                Save DO &amp; Recalculate
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function FragmentRow({
  o,
  totalOrd,
  totalDel,
  totalBal,
  isOpen,
  canManage,
  isPending,
  badgeClass,
  editDraft,
  onToggle,
  onEditChange,
  onSaveEdit,
  onOpenDoModal,
}: {
  o: TrackedOrder
  totalOrd: number
  totalDel: number
  totalBal: number
  isOpen: boolean
  canManage: boolean
  isPending: boolean
  badgeClass: string
  editDraft?: { status: BdOrderStatus; bdRemarks: string; logisticsRemarks: string }
  onToggle: () => void
  onEditChange: (next: { status: BdOrderStatus; bdRemarks: string; logisticsRemarks: string }) => void
  onSaveEdit: () => void
  onOpenDoModal: () => void
}) {
  return (
    <>
      <tr className="cursor-pointer hover:bg-slate-50/90" onClick={onToggle}>
        <td className="px-4 py-3.5">
          <p className="font-black text-slate-950">{o.poNumber}</p>
          <p className="text-xs font-semibold text-slate-600">{o.customerName}</p>
          <p className="text-[11px] text-slate-400">
            {o.poDate || o.updatedAt} {o.paymentTerms ? `· ${o.paymentTerms}` : ""}
          </p>
        </td>
        <td className="px-4 py-3.5 text-xs">
          {o.salesOrders.length > 0 ? (
            <div className="flex flex-col gap-1">
              {o.salesOrders.map((s) => (
                <span key={s.id} className="w-fit rounded-md bg-slate-100 px-2 py-0.5 font-mono font-bold text-slate-800">
                  {s.soNumber}
                </span>
              ))}
            </div>
          ) : (
            <span className="text-slate-400">Pending SO</span>
          )}
        </td>
        <td className="px-4 py-3.5 text-xs">
          <div className="flex flex-wrap gap-1">
            {o.lines.map((l) => (
              <span key={l.id} className="rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-black text-teal-800">
                {l.sku}
              </span>
            ))}
            {o.lines.length === 0 && <span className="text-slate-400">–</span>}
          </div>
        </td>
        <td className="px-4 py-3.5 text-right font-bold text-slate-900">{totalOrd.toLocaleString()}</td>
        <td className="px-4 py-3.5 text-right font-bold text-emerald-700">{totalDel.toLocaleString()}</td>
        <td className="px-4 py-3.5 text-right font-black text-amber-700">{totalBal.toLocaleString()}</td>
        <td className="px-4 py-3.5">
          <span className={`inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-black uppercase ${badgeClass}`}>
            {o.status.replace(/_/g, " ")}
          </span>
        </td>
        <td className="px-4 py-3.5 text-right">
          <button type="button" className="inline-flex items-center gap-1 text-xs font-black text-teal-700">
            {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
        </td>
      </tr>

      {isOpen && (
        <tr className="bg-slate-50/80">
          <td colSpan={8} className="px-5 py-5">
            <div className="grid gap-5 lg:grid-cols-3">
              {/* Left: SKU Breakdown */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                  SKU Quantity Breakdown
                </h4>
                <div className="mt-2.5 divide-y divide-slate-100 text-xs">
                  {o.lines.map((l) => (
                    <div key={l.id} className="flex items-center justify-between py-2">
                      <div>
                        <p className="font-black text-slate-900">{l.sku}</p>
                        <p className="text-[11px] text-slate-500">{l.description}</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold">
                          Ord: {l.qtyOrdered} · Del: <span className="text-emerald-700">{l.qtyDelivered}</span>
                        </p>
                        <p className="font-black text-amber-700">Bal: {l.qtyBalance} {l.uom}</p>
                      </div>
                    </div>
                  ))}
                  {o.lines.length === 0 && <p className="py-3 text-slate-400">No SKU rows recorded.</p>}
                </div>
                {o.customerId && (
                  <Link
                    href={`/business-development/customers/${o.customerId}`}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-black text-teal-700 hover:underline"
                  >
                    Open Customer Master Folder →
                  </Link>
                )}
              </div>

              {/* Middle: Attached PDFs (PO + UBS SOs + DOs) */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                    Linked PDFs (View &amp; Download)
                  </h4>
                  {canManage && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenDoModal()
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-teal-50 px-2.5 py-1 text-[11px] font-black text-teal-800 hover:bg-teal-100"
                    >
                      <Truck className="h-3 w-3" /> + Log DO
                    </button>
                  )}
                </div>

                <div className="mt-3 space-y-2 text-xs">
                  {o.poDocumentId && (
                    <DocRow
                      badge="PO"
                      label={o.poNumber}
                      sub={o.poDocumentName || "Original PO PDF"}
                      viewUrl={`/api/business-development/documents/${o.poDocumentId}/file`}
                      downloadUrl={`/api/business-development/documents/${o.poDocumentId}/file?download=1`}
                    />
                  )}
                  {o.sodPdfKey && (
                    <DocRow
                      badge="SOD PO"
                      label={`${o.poNumber} (SOD)`}
                      sub={`Sales Ordering Status: ${o.sodStatus}`}
                      viewUrl={`/api/sales-ordering/pdf?key=${encodeURIComponent(o.sodPdfKey)}`}
                      downloadUrl={`/api/sales-ordering/pdf?key=${encodeURIComponent(o.sodPdfKey)}`}
                    />
                  )}
                  {o.salesOrders.map((s) => (
                    <DocRow
                      key={s.id}
                      badge="UBS SO"
                      label={s.soNumber}
                      sub={s.soDate || "Linked Sales Order"}
                      viewUrl={s.documentId ? `/api/business-development/documents/${s.documentId}/file` : null}
                      downloadUrl={s.documentId ? `/api/business-development/documents/${s.documentId}/file?download=1` : null}
                    />
                  ))}
                  {o.deliveryOrders.map((d) => (
                    <DocRow
                      key={d.id}
                      badge="DO"
                      label={`${d.doNumber} (${d.totalQty} qty)`}
                      sub={d.doDate || d.remarks || "Delivery Order"}
                      viewUrl={d.documentId ? `/api/business-development/documents/${d.documentId}/file` : null}
                      downloadUrl={d.documentId ? `/api/business-development/documents/${d.documentId}/file?download=1` : null}
                    />
                  ))}
                  {!o.poDocumentId && !o.sodPdfKey && o.salesOrders.length === 0 && o.deliveryOrders.length === 0 && (
                    <p className="py-3 text-slate-400">No PDF attached yet. Upload via AI Smart Upload above.</p>
                  )}
                </div>
              </div>

              {/* Right: Status & Follow-up Remarks */}
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <h4 className="text-xs font-black uppercase tracking-wider text-slate-500">
                  Status &amp; Follow-up Notes
                </h4>
                {editDraft && (
                  <div className="mt-3 space-y-2.5 text-xs">
                    {canManage && (
                      <div>
                        <label className="mb-1 block text-[10px] font-black uppercase text-slate-500">
                          Order / Delivery Status
                        </label>
                        <select
                          value={editDraft.status}
                          onChange={(e) =>
                            onEditChange({ ...editDraft, status: e.target.value as BdOrderStatus })
                          }
                          className="w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs font-bold"
                        >
                          {BD_ORDER_STATUSES.map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div>
                      <label className="mb-1 block text-[10px] font-black uppercase text-slate-500">
                        BD Follow-up Remarks
                      </label>
                      <textarea
                        rows={2}
                        value={editDraft.bdRemarks}
                        onChange={(e) => onEditChange({ ...editDraft, bdRemarks: e.target.value })}
                        placeholder="Customer follow-up notes..."
                        className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    {canManage && (
                      <div>
                        <label className="mb-1 block text-[10px] font-black uppercase text-slate-500">
                          SOD / Logistics Remarks
                        </label>
                        <input
                          value={editDraft.logisticsRemarks}
                          onChange={(e) =>
                            onEditChange({ ...editDraft, logisticsRemarks: e.target.value })
                          }
                          placeholder="Production / truck schedule note..."
                          className="w-full rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onSaveEdit()
                      }}
                      disabled={isPending}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-3.5 py-2 text-xs font-black text-white hover:bg-teal-600"
                    >
                      {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                      Save Update
                    </button>
                  </div>
                )}
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  )
}

function DocRow({
  badge,
  label,
  sub,
  viewUrl,
  downloadUrl,
}: {
  badge: string
  label: string
  sub: string
  viewUrl: string | null
  downloadUrl: string | null
}) {
  return (
    <div className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
      <div className="flex items-center gap-2">
        <FileText className="h-4 w-4 text-teal-600" />
        <div>
          <span className="rounded bg-slate-900 px-1.5 py-0.5 text-[9px] font-black text-white">
            {badge}
          </span>{" "}
          <span className="font-black text-slate-900">{label}</span>
          <p className="text-[11px] text-slate-500">{sub}</p>
        </div>
      </div>
      {viewUrl && downloadUrl ? (
        <div className="flex items-center gap-1.5">
          <a
            href={viewUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-100"
          >
            <ExternalLink className="h-3 w-3" />
          </a>
          <a
            href={downloadUrl}
            className="rounded-lg bg-teal-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-teal-500"
          >
            <Download className="h-3 w-3" />
          </a>
        </div>
      ) : (
        <span className="text-[10px] font-bold text-slate-400">Manual entry</span>
      )}
    </div>
  )
}
