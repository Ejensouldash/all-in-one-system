"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Building2,
  Folder,
  FileText,
  ExternalLink,
  Download,
  Trash2,
  Search,
  Sparkles,
  FileSpreadsheet,
  PackageSearch,
} from "lucide-react"
import { BD_DOCUMENT_CATEGORIES } from "@/lib/business-development/constants"
import { BdSmartUploadPanel } from "@/components/business-development/BdSmartUploadPanel"
import { deleteBdCustomerDocument } from "@/app/actions/business-development"

type FolderItem = {
  id: string
  source: "BD_VAULT" | "SOD_INTAKE" | "GOOGLE_FORM_REG"
  category: string
  title: string
  documentNumber: string | null
  documentDate: string
  paymentTerms: string | null
  fileName: string
  uploadedBy: string
  remarks: string | null
  viewUrl: string
  downloadUrl: string
  canDelete: boolean
}

export function BdCustomerFolderClient({
  customer,
  folderItems,
  quotations,
  orders,
}: {
  customer: {
    id: string
    customerCode: string
    sageCustomerId: string | null
    legalName: string
    tradingName: string | null
    companyRegistrationNo: string | null
    pic: string | null
    phonePrimary: string | null
    email: string | null
    zone: string | null
    creditTermsRaw: string | null
    address: string | null
  }
  folderItems: FolderItem[]
  quotations: Array<{
    id: string
    quotationNo: string
    quotationDate: string
    grandTotal: number
    status: string
    paymentTerms: string
  }>
  orders: Array<{
    id: string
    poNumber: string
    poDate: string | null
    status: string
    totalOrdered: number
    totalDelivered: number
    totalBalance: number
    soNumbers: string[]
    doCount: number
  }>
}) {
  const router = useRouter()
  const [selectedCategory, setSelectedCategory] = useState("ALL")
  const [search, setSearch] = useState("")
  const [showUpload, setShowUpload] = useState(false)
  const [isPending, startTransition] = useTransition()

  const countsByCategory: Record<string, number> = { ALL: folderItems.length }
  for (const item of folderItems) {
    countsByCategory[item.category] = (countsByCategory[item.category] || 0) + 1
  }

  const visibleItems = folderItems.filter((item) => {
    const matchesCat = selectedCategory === "ALL" || item.category === selectedCategory
    const q = search.trim().toLowerCase()
    const matchesQ =
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.fileName.toLowerCase().includes(q) ||
      (item.documentNumber && item.documentNumber.toLowerCase().includes(q))
    return matchesCat && matchesQ
  })

  const handleDelete = (id: string) => {
    if (!confirm("Delete this document from the Customer Master Folder?")) return
    startTransition(async () => {
      await deleteBdCustomerDocument(id)
      router.refresh()
    })
  }

  return (
    <div className="space-y-6">
      {/* Customer Identity Banner */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-teal-400">
              <Building2 className="h-7 w-7" />
            </div>
            <div>
              <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider text-teal-800">
                Customer Master Folder • Audit-Ready
              </span>
              <h1 className="mt-1 text-2xl font-black text-slate-950">{customer.legalName}</h1>
              <p className="mt-0.5 text-xs font-semibold text-slate-500">
                Code: <strong className="text-slate-800">{customer.customerCode}</strong>
                {customer.sageCustomerId ? ` · Sage: ${customer.sageCustomerId}` : ""}
                {customer.companyRegistrationNo ? ` · SSM: ${customer.companyRegistrationNo}` : ""}
                {customer.creditTermsRaw ? ` · Terms: ${customer.creditTermsRaw}` : ""}
              </p>
              {customer.address && (
                <p className="mt-1 max-w-2xl text-xs text-slate-500">{customer.address}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setShowUpload((v) => !v)}
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-teal-500"
            >
              <Sparkles className="h-4 w-4" />
              {showUpload ? "Hide Uploader" : "Upload Doc to Folder (AI)"}
            </button>
            <Link
              href={`/business-development/quotations?customerId=${customer.id}`}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-black text-slate-800 hover:bg-slate-50"
            >
              <FileSpreadsheet className="h-4 w-4 text-teal-600" /> New Quotation
            </Link>
          </div>
        </div>
      </section>

      {showUpload && (
        <BdSmartUploadPanel
          customers={[
            { id: customer.id, customerCode: customer.customerCode, legalName: customer.legalName },
          ]}
          defaultCustomerId={customer.id}
          onUploaded={() => router.refresh()}
        />
      )}

      {/* Visual Master Folder Categories Grid */}
      <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
        <button
          onClick={() => setSelectedCategory("ALL")}
          className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
            selectedCategory === "ALL"
              ? "border-slate-950 bg-slate-950 text-white"
              : "border-slate-200 bg-white text-slate-700 hover:border-teal-400"
          }`}
        >
          <Folder className="h-4 w-4 text-teal-400" />
          <span className="mt-2 text-xs font-black">All Files</span>
          <span className="text-[11px] opacity-75">{countsByCategory.ALL || 0} item(s)</span>
        </button>

        {BD_DOCUMENT_CATEGORIES.map((cat) => {
          const count = countsByCategory[cat.id] || 0
          const active = selectedCategory === cat.id
          return (
            <button
              key={cat.id}
              onClick={() => setSelectedCategory(cat.id)}
              className={`flex flex-col items-start rounded-2xl border p-3 text-left transition ${
                active
                  ? "border-teal-600 bg-teal-600 text-white"
                  : "border-slate-200 bg-white text-slate-700 hover:border-teal-400"
              }`}
            >
              <Folder className={`h-4 w-4 ${active ? "text-white" : count > 0 ? "text-teal-600" : "text-slate-300"}`} />
              <span className="mt-2 text-xs font-black">{cat.shortLabel}</span>
              <span className="text-[11px] opacity-75">{count} file(s)</span>
            </button>
          )
        })}
      </section>

      {/* Files Table */}
      <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-black text-slate-950">
            Archived Digital Documents ({visibleItems.length})
          </h2>
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search doc title, ref no..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-xs font-bold outline-none focus:border-teal-500 focus:bg-white"
            />
          </div>
        </div>

        <div className="divide-y divide-slate-100">
          {visibleItems.map((item) => (
            <div
              key={item.id}
              className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-black text-teal-800">
                      {item.category.replace(/_/g, " ")}
                    </span>
                    <span className="text-[10px] font-bold uppercase text-slate-400">
                      {item.source.replace(/_/g, " ")}
                    </span>
                    {item.documentNumber && (
                      <span className="font-mono text-xs font-bold text-slate-700">
                        {item.documentNumber}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-sm font-black text-slate-950">{item.title}</p>
                  <p className="text-xs text-slate-500">
                    {item.fileName} · {item.documentDate} · By {item.uploadedBy}
                    {item.paymentTerms ? ` · Terms: ${item.paymentTerms}` : ""}
                  </p>
                  {item.remarks && <p className="mt-0.5 text-xs text-slate-400">{item.remarks}</p>}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <a
                  href={item.viewUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-slate-800 hover:bg-slate-50"
                >
                  <ExternalLink className="h-3.5 w-3.5" /> View
                </a>
                <a
                  href={item.downloadUrl}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-black text-white hover:bg-teal-600"
                >
                  <Download className="h-3.5 w-3.5" /> Download
                </a>
                {item.canDelete && (
                  <button
                    onClick={() => handleDelete(item.id)}
                    disabled={isPending}
                    className="rounded-xl border border-rose-200 p-1.5 text-rose-600 hover:bg-rose-50"
                    title="Delete document"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
          {visibleItems.length === 0 && (
            <p className="py-10 text-center text-sm text-slate-500">
              No documents in this category yet. Use the AI Smart Upload button above to add files.
            </p>
          )}
        </div>
      </section>

      {/* Linked PO/SO Summary & Quotations */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-black text-slate-950">
              <PackageSearch className="h-4 w-4 text-teal-600" /> Tracked PO / UBS SO ({orders.length})
            </h3>
            <Link href="/business-development/tracking" className="text-xs font-black text-teal-700 hover:underline">
              Open Tracking →
            </Link>
          </div>
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {orders.map((o) => (
              <div key={o.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-black text-slate-900">{o.poNumber}</p>
                  <p className="text-slate-500">
                    SO: {o.soNumbers.join(", ") || "Pending"} · DOs: {o.doCount}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-slate-800">
                    Del: {o.totalDelivered} / {o.totalOrdered} (Bal: {o.totalBalance})
                  </p>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-700">
                    {o.status.replace(/_/g, " ")}
                  </span>
                </div>
              </div>
            ))}
            {orders.length === 0 && <p className="py-6 text-center text-slate-400">No tracked POs yet.</p>}
          </div>
        </section>

        <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-base font-black text-slate-950">
              <FileSpreadsheet className="h-4 w-4 text-teal-600" /> Issued Quotations ({quotations.length})
            </h3>
            <Link href="/business-development/quotations" className="text-xs font-black text-teal-700 hover:underline">
              All Quotations →
            </Link>
          </div>
          <div className="mt-3 divide-y divide-slate-100 text-xs">
            {quotations.map((q) => (
              <div key={q.id} className="flex items-center justify-between py-2.5">
                <div>
                  <p className="font-black text-slate-900">{q.quotationNo}</p>
                  <p className="text-slate-500">
                    {q.quotationDate} · {q.paymentTerms}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-black text-emerald-700">
                    RM {q.grandTotal.toLocaleString("en-MY", { minimumFractionDigits: 2 })}
                  </span>
                  <a
                    href={`/api/business-development/quotations/${q.id}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="rounded-lg bg-slate-100 px-2.5 py-1 font-black text-slate-800 hover:bg-slate-200"
                  >
                    PDF
                  </a>
                </div>
              </div>
            ))}
            {quotations.length === 0 && <p className="py-6 text-center text-slate-400">No quotations yet.</p>}
          </div>
        </section>
      </div>
    </div>
  )
}
