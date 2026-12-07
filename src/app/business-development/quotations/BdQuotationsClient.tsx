"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Plus,
  FileText,
  Download,
  Trash2,
  Loader2,
  X,
  Search,
  FolderOpen,
} from "lucide-react"
import type { BdQuotationStatus } from "@prisma/client"
import { BD_STANDARD_SKUS } from "@/lib/business-development/constants"
import {
  createBdQuotation,
  updateBdQuotationStatus,
} from "@/app/actions/business-development"

type QuotationRow = {
  id: string
  quotationNo: string
  companyEntity: string
  customerId: string
  customerName: string
  customerCode: string
  attentionTo: string
  quotationDate: string
  validUntil: string | null
  paymentTerms: string
  grandTotal: number
  status: string
  preparedByName: string
  itemsCount: number
  documentId: string | null
}

type CustomerOption = {
  id: string
  customerCode: string
  legalName: string
  pic: string | null
  creditTermsRaw: string | null
}

export function BdQuotationsClient({
  quotations,
  customers,
  initialCustomerId,
}: {
  quotations: QuotationRow[]
  customers: CustomerOption[]
  initialCustomerId: string
}) {
  const router = useRouter()
  const [search, setSearch] = useState("")
  const [showModal, setShowModal] = useState(Boolean(initialCustomerId))
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)

  const preselected = customers.find((c) => c.id === initialCustomerId)

  const [form, setForm] = useState(() => {
    const nowMs = Date.now()
    const today = new Date(nowMs).toISOString().slice(0, 10)
    const valid30 = new Date(nowMs + 30 * 86400_000).toISOString().slice(0, 10)
    return {
      companyEntity: "BOMSB",
      customerId: initialCustomerId || "",
      attentionTo: preselected?.pic || "",
      quotationDate: today,
      validUntil: valid30,
      paymentTerms: preselected?.creditTermsRaw || "30 DAYS",
      deliveryTerms: "Direct Delivery (7–14 Working Days)",
      notes: "Prices quoted are in Ringgit Malaysia (MYR). Goods sold are subject to standard BubblesO2 commercial terms.",
      items: [
        {
          sku: BD_STANDARD_SKUS[0].sku as string,
          description: BD_STANDARD_SKUS[0].description as string,
          uom: BD_STANDARD_SKUS[0].uom as string,
          quantity: 100,
          unitPrice: BD_STANDARD_SKUS[0].defaultUnitPrice as number,
          discount: 0,
          tax: 0,
        },
      ],
    }
  })

  const filtered = quotations.filter((q) => {
    const s = search.trim().toLowerCase()
    if (!s) return true
    return (
      q.quotationNo.toLowerCase().includes(s) ||
      q.customerName.toLowerCase().includes(s) ||
      q.customerCode.toLowerCase().includes(s)
    )
  })

  const subtotal = form.items.reduce((s, i) => s + (Number(i.quantity) || 0) * (Number(i.unitPrice) || 0), 0)
  const discountTotal = form.items.reduce((s, i) => s + (Number(i.discount) || 0), 0)
  const taxTotal = form.items.reduce((s, i) => s + (Number(i.tax) || 0), 0)
  const grandTotal = subtotal - discountTotal + taxTotal

  const handleCustomerChange = (cid: string) => {
    const c = customers.find((x) => x.id === cid)
    setForm((f) => ({
      ...f,
      customerId: cid,
      attentionTo: c?.pic || f.attentionTo,
      paymentTerms: c?.creditTermsRaw || f.paymentTerms,
    }))
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const res = await createBdQuotation(form)
      if (res.success) {
        setShowModal(false)
        setToast(`Quotation ${res.quotationNo} generated and automatically filed into Customer Master Folder.`)
        router.refresh()
      } else {
        setToast(res.error || "Failed to generate Quotation.")
      }
    })
  }

  const handleStatusChange = (id: string, status: BdQuotationStatus) => {
    startTransition(async () => {
      await updateBdQuotationStatus(id, status)
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="flex items-center justify-between rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-bold text-teal-900">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="underline">Dismiss</button>
        </div>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Quotation No. or Customer Name..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm font-semibold outline-none focus:border-teal-500"
          />
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-teal-500"
        >
          <Plus className="h-4 w-4" /> New Quotation
        </button>
      </div>

      {/* Quotations Table */}
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-950 text-[11px] font-black uppercase tracking-wider text-slate-200">
              <tr>
                <th className="px-5 py-3.5">Quotation No.</th>
                <th className="px-5 py-3.5">Registered Customer</th>
                <th className="px-5 py-3.5">Terms &amp; Validity</th>
                <th className="px-5 py-3.5 text-right">Grand Total</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5 text-right">PDF &amp; Folder</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((q) => (
                <tr key={q.id} className="hover:bg-slate-50/70">
                  <td className="px-5 py-4">
                    <p className="font-mono font-black text-teal-700">{q.quotationNo}</p>
                    <p className="text-xs text-slate-400">
                      {q.quotationDate} · {q.preparedByName}
                    </p>
                  </td>
                  <td className="px-5 py-4">
                    <p className="font-black text-slate-950">{q.customerName}</p>
                    <p className="text-xs text-slate-500">
                      {q.customerCode} {q.attentionTo ? `· Attn: ${q.attentionTo}` : ""}
                    </p>
                  </td>
                  <td className="px-5 py-4 text-xs text-slate-600">
                    <p className="font-bold text-slate-800">{q.paymentTerms}</p>
                    {q.validUntil && <p className="text-slate-400">Valid until: {q.validUntil}</p>}
                  </td>
                  <td className="px-5 py-4 text-right font-black text-slate-950">
                    RM {q.grandTotal.toLocaleString("en-MY", { minimumFractionDigits: 2 })}
                    <p className="text-[11px] font-semibold text-slate-400">{q.itemsCount} item(s)</p>
                  </td>
                  <td className="px-5 py-4">
                    <select
                      value={q.status}
                      onChange={(e) => handleStatusChange(q.id, e.target.value as BdQuotationStatus)}
                      className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-black text-slate-800"
                    >
                      <option value="ISSUED">ISSUED</option>
                      <option value="ACCEPTED">ACCEPTED</option>
                      <option value="EXPIRED">EXPIRED</option>
                      <option value="CANCELLED">CANCELLED</option>
                    </select>
                  </td>
                  <td className="px-5 py-4 text-right">
                    <div className="flex justify-end gap-1.5">
                      <a
                        href={`/api/business-development/quotations/${q.id}/pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-black text-slate-800 hover:bg-slate-100"
                      >
                        <FileText className="h-3.5 w-3.5 text-teal-600" /> View
                      </a>
                      <a
                        href={`/api/business-development/quotations/${q.id}/pdf?download=1`}
                        className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-1.5 text-xs font-black text-white hover:bg-teal-600"
                      >
                        <Download className="h-3.5 w-3.5" /> PDF
                      </a>
                      <Link
                        href={`/business-development/customers/${q.customerId}`}
                        className="inline-flex items-center gap-1 rounded-xl border border-teal-200 bg-teal-50 px-2.5 py-1.5 text-xs font-black text-teal-800"
                        title="Open Customer Master Folder"
                      >
                        <FolderOpen className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {filtered.length === 0 && (
          <p className="p-10 text-center text-sm font-bold text-slate-500">
            No quotations yet. Click &quot;New Quotation&quot; to generate your first quotation.
          </p>
        )}
      </div>

      {/* Create Quotation Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSubmit}
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-950">Generate New Quotation</h3>
                <p className="text-xs text-slate-500">
                  Auto-assigns QTN reference number &amp; files PDF automatically into Customer Master Folder.
                </p>
              </div>
              <button type="button" onClick={() => setShowModal(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-black text-slate-600">
                  Registered Customer *
                </label>
                <select
                  required
                  value={form.customerId}
                  onChange={(e) => handleCustomerChange(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                >
                  <option value="">-- Select Registered Customer --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.legalName} ({c.customerCode})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Company Entity</label>
                <select
                  value={form.companyEntity}
                  onChange={(e) => setForm((f) => ({ ...f, companyEntity: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                >
                  <option value="BOMSB">BUBBLES O2 MARKETING SDN BHD</option>
                  <option value="BOSB">BUBBLES O2 SDN. BHD.</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Attention To (PIC)</label>
                <input
                  value={form.attentionTo}
                  onChange={(e) => setForm((f) => ({ ...f, attentionTo: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Quotation Date</label>
                <input
                  type="date"
                  required
                  value={form.quotationDate}
                  onChange={(e) => setForm((f) => ({ ...f, quotationDate: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Valid Until</label>
                <input
                  type="date"
                  value={form.validUntil}
                  onChange={(e) => setForm((f) => ({ ...f, validUntil: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Payment Terms</label>
                <input
                  value={form.paymentTerms}
                  onChange={(e) => setForm((f) => ({ ...f, paymentTerms: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-black text-slate-600">Delivery Terms</label>
                <input
                  value={form.deliveryTerms}
                  onChange={(e) => setForm((f) => ({ ...f, deliveryTerms: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            {/* Line Items */}
            <div className="mt-5">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-black text-slate-800">Commercial Line Items</span>
                <div className="flex flex-wrap gap-1.5">
                  {BD_STANDARD_SKUS.map((preset) => (
                    <button
                      key={preset.sku}
                      type="button"
                      onClick={() =>
                        setForm((f) => ({
                          ...f,
                          items: [
                            ...f.items,
                            {
                              sku: preset.sku,
                              description: preset.description,
                              uom: preset.uom,
                              quantity: 50,
                              unitPrice: preset.defaultUnitPrice,
                              discount: 0,
                              tax: 0,
                            },
                          ],
                        }))
                      }
                      className="rounded-lg bg-teal-50 px-2 py-1 text-[10px] font-black text-teal-800 hover:bg-teal-100"
                    >
                      + {preset.shortLabel}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        items: [
                          ...f.items,
                          {
                            sku: "CUSTOM",
                            description: "",
                            uom: "LOT",
                            quantity: 1,
                            unitPrice: 0,
                            discount: 0,
                            tax: 0,
                          },
                        ],
                      }))
                    }
                    className="rounded-lg bg-slate-900 px-2.5 py-1 text-[10px] font-black text-white"
                  >
                    + Custom / LED / Promo
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {form.items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-1.5 rounded-xl border border-slate-100 bg-slate-50 p-2">
                    <input
                      placeholder="SKU"
                      value={item.sku}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((x, i) => (i === idx ? { ...x, sku: e.target.value } : x)),
                        }))
                      }
                      className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold"
                    />
                    <input
                      placeholder="Product / Package Description"
                      required
                      value={item.description}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)),
                        }))
                      }
                      className="col-span-4 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-semibold"
                    />
                    <input
                      type="number"
                      min={1}
                      placeholder="Qty"
                      value={item.quantity}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) } : x)),
                        }))
                      }
                      className="col-span-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-right text-xs font-bold"
                    />
                    <input
                      placeholder="UOM"
                      value={item.uom}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((x, i) => (i === idx ? { ...x, uom: e.target.value } : x)),
                        }))
                      }
                      className="col-span-1 rounded-lg border border-slate-200 bg-white px-1.5 py-1.5 text-center text-[11px] font-bold"
                    />
                    <input
                      type="number"
                      min={0}
                      step="0.01"
                      placeholder="RM Price"
                      value={item.unitPrice}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          items: f.items.map((x, i) => (i === idx ? { ...x, unitPrice: Number(e.target.value) } : x)),
                        }))
                      }
                      className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-bold"
                    />
                    <div className="col-span-1 text-right text-[11px] font-black text-slate-800">
                      {(item.quantity * item.unitPrice - item.discount + item.tax).toFixed(0)}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((f) => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))
                      }
                      className="col-span-1 flex justify-center text-rose-500"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1 block text-[11px] font-black text-slate-600">Commercial Notes / T&amp;C</label>
              <textarea
                rows={2}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
              <div>
                <p className="text-[10px] font-black uppercase text-slate-500">Grand Total</p>
                <p className="text-2xl font-black text-teal-700">
                  RM {grandTotal.toLocaleString("en-MY", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-5 py-2.5 text-xs font-black text-white hover:bg-teal-600"
                >
                  {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Generate &amp; Auto-File PDF
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
