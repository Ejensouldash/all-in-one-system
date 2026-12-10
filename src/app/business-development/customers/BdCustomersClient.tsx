"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  FolderOpen,
  Search,
  UserPlus,
  Sparkles,
  FileCheck2,
  ExternalLink,
  Download,
  CheckCircle2,
  AlertCircle,
  Save,
  Loader2,
  ArrowRight,
  FolderKanban,
  Eye,
} from "lucide-react"
import { BdSmartUploadPanel } from "@/components/business-development/BdSmartUploadPanel"
import { BdNewCustomerUploadPanel } from "@/components/business-development/BdNewCustomerUploadPanel"
import {
  assignBdDocumentMetadata,
  updateCustomerRegistrationTracking,
} from "@/app/actions/business-development"

type CustomerSummary = {
  id: string
  customerCode: string
  sageCustomerId: string | null
  legalName: string
  tradingName: string | null
  pic: string | null
  phonePrimary: string | null
  email: string | null
  zone: string | null
  creditTermsRaw: string | null
  categoryCounts: Record<string, number>
  totalBdDocs: number
  totalTrackedOrders: number
  totalQuotations: number
  totalSodOrders: number
  totalSodIntakes: number
}

type RegistrationRow = {
  id: string
  registrationNo: string
  companyName: string
  companyRegNoNew: string | null
  contactOffice: string | null
  emailInvoice: string | null
  status: string
  onboardingStatus: string
  documentStatus: string
  assignedPicId: string | null
  assignedPicName: string
  bdRemarks: string
  createdCustomerId: string | null
  createdCustomerCode: string | null
  docsCount: number
  createdAt: string
}

type UnmatchedDoc = {
  id: string
  category: string
  title: string
  documentNumber: string | null
  fileName: string
  uploadedByName: string
  createdAt: string
}

type StaffOption = {
  id: string
  name: string
  unitName: string
}

export function BdCustomersClient({
  customers,
  registrations,
  unmatchedDocs,
  staffOptions,
  initialTab = "FOLDERS",
}: {
  customers: CustomerSummary[]
  registrations: RegistrationRow[]
  unmatchedDocs: UnmatchedDoc[]
  staffOptions: StaffOption[]
  initialTab?: "FOLDERS" | "ONBOARDING" | "UNMATCHED"
}) {
  const router = useRouter()
  const [tab, setTab] = useState<"FOLDERS" | "ONBOARDING" | "UNMATCHED">(initialTab)
  const [uploaderMode, setUploaderMode] = useState<"NONE" | "SMART_DOC" | "NEW_CUSTOMER">("NONE")
  const [query, setQuery] = useState("")
  const [regStatusFilter, setRegStatusFilter] = useState("ALL")
  const [editingRegId, setEditingRegId] = useState<string | null>(null)
  const [regDraft, setRegDraft] = useState<{
    assignedPicId: string
    onboardingStatus: string
    documentStatus: string
    bdRemarks: string
  }>({ assignedPicId: "", onboardingStatus: "PENDING", documentStatus: "INCOMPLETE", bdRemarks: "" })
  const [assignMap, setAssignMap] = useState<Record<string, string>>({})
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)

  const filteredCustomers = customers.filter((c) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (
      c.legalName.toLowerCase().includes(q) ||
      c.customerCode.toLowerCase().includes(q) ||
      (c.tradingName && c.tradingName.toLowerCase().includes(q)) ||
      (c.sageCustomerId && c.sageCustomerId.toLowerCase().includes(q))
    )
  })

  const filteredRegistrations = registrations.filter((r) => {
    const q = query.trim().toLowerCase()
    const matchesQ =
      !q ||
      r.companyName.toLowerCase().includes(q) ||
      r.registrationNo.toLowerCase().includes(q) ||
      r.assignedPicName.toLowerCase().includes(q)
    const matchesStatus = regStatusFilter === "ALL" || r.onboardingStatus === regStatusFilter
    return matchesQ && matchesStatus
  })

  const pendingRegCount = registrations.filter((r) => r.onboardingStatus !== "COMPLETED" && r.status === "PENDING").length

  const startEditReg = (r: RegistrationRow) => {
    setEditingRegId(r.id)
    setRegDraft({
      assignedPicId: r.assignedPicId || "",
      onboardingStatus: r.onboardingStatus || "PENDING",
      documentStatus: r.documentStatus || "INCOMPLETE",
      bdRemarks: r.bdRemarks || "",
    })
  }

  const saveReg = (registrationId: string) => {
    startTransition(async () => {
      const res = await updateCustomerRegistrationTracking({
        registrationId,
        assignedPicId: regDraft.assignedPicId || null,
        onboardingStatus: regDraft.onboardingStatus,
        documentStatus: regDraft.documentStatus,
        bdRemarks: regDraft.bdRemarks,
      })
      if (res.success) {
        setEditingRegId(null)
        setToast("Registration status and PIC updated successfully.")
        router.refresh()
      } else {
        setToast(res.error || "Failed to update registration.")
      }
    })
  }

  const assignDoc = (docId: string) => {
    const targetCustomerId = assignMap[docId]
    if (!targetCustomerId) return
    startTransition(async () => {
      const res = await assignBdDocumentMetadata({
        documentId: docId,
        customerId: targetCustomerId,
      })
      if (res.success) {
        setToast("Document assigned to Customer Master Folder successfully.")
        router.refresh()
      }
    })
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="flex items-center justify-between rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-bold text-teal-900">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="text-teal-700 underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Top Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setTab("FOLDERS")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black transition ${
              tab === "FOLDERS"
                ? "bg-slate-950 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <FolderOpen className="h-4 w-4" />
            Customer Master Folders ({customers.length})
          </button>

          <button
            onClick={() => setTab("ONBOARDING")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black transition ${
              tab === "ONBOARDING"
                ? "bg-teal-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <UserPlus className="h-4 w-4" />
            New Customer Onboarding ({registrations.length})
            {pendingRegCount > 0 && (
              <span className="rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                {pendingRegCount}
              </span>
            )}
          </button>

          <button
            onClick={() => setTab("UNMATCHED")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black transition ${
              tab === "UNMATCHED"
                ? "bg-amber-600 text-white shadow-sm"
                : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
            }`}
          >
            <AlertCircle className="h-4 w-4" />
            Unmatched AI Files ({unmatchedDocs.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() =>
              setUploaderMode((m) => (m === "NEW_CUSTOMER" ? "NONE" : "NEW_CUSTOMER"))
            }
            className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black shadow-sm transition ${
              uploaderMode === "NEW_CUSTOMER"
                ? "bg-slate-900 text-white"
                : "bg-slate-950 text-white hover:bg-cyan-700"
            }`}
          >
            <UserPlus className="h-4 w-4" />
            {uploaderMode === "NEW_CUSTOMER" ? "Hide New Customer PDF" : "+ New Customer (PDF)"}
          </button>

          <button
            onClick={() =>
              setUploaderMode((m) => (m === "SMART_DOC" ? "NONE" : "SMART_DOC"))
            }
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-teal-600 to-cyan-600 px-4 py-2.5 text-xs font-black text-white shadow-sm transition hover:from-teal-500 hover:to-cyan-500"
          >
            <Sparkles className="h-4 w-4" />
            {uploaderMode === "SMART_DOC" ? "Hide AI Upload" : "AI Smart Upload (SSM / Bank / TTA / LED / PO / SO)"}
          </button>
        </div>
      </div>

      {uploaderMode === "NEW_CUSTOMER" && (
        <BdNewCustomerUploadPanel
          staffOptions={staffOptions}
          onCompleted={() => router.refresh()}
        />
      )}

      {uploaderMode === "SMART_DOC" && (
        <BdSmartUploadPanel
          customers={customers.map((c) => ({
            id: c.id,
            customerCode: c.customerCode,
            legalName: c.legalName,
          }))}
          onUploaded={() => router.refresh()}
        />
      )}

      {/* Search Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Customer Name, Customer Code, Sage ID, or PIC..."
            className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-sm font-semibold text-slate-900 outline-none focus:border-teal-500"
          />
        </div>
        {tab === "ONBOARDING" && (
          <div className="flex flex-wrap gap-1.5">
            {["ALL", "PENDING", "IN_PROGRESS", "COMPLETED", "REJECTED"].map((st) => (
              <button
                key={st}
                onClick={() => setRegStatusFilter(st)}
                className={`rounded-xl px-3 py-2 text-xs font-black transition ${
                  regStatusFilter === st
                    ? "bg-slate-900 text-white"
                    : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                {st.replace("_", " ")}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* TAB 1: CUSTOMER MASTER FOLDERS */}
      {tab === "FOLDERS" && (
        <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Customer Master</th>
                  <th className="px-5 py-3.5">Payment Terms &amp; Zone</th>
                  <th className="px-5 py-3.5">Digital Master Folder Contents</th>
                  <th className="px-5 py-3.5">Orders &amp; Quotes</th>
                  <th className="px-5 py-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredCustomers.map((c) => {
                  const hasSsm = (c.categoryCounts["PERSONAL_DATA_SSM"] || 0) > 0
                  const hasBank = (c.categoryCounts["BANK_HEADER"] || 0) > 0
                  const hasTta = (c.categoryCounts["TTA"] || 0) > 0
                  const hasLed = (c.categoryCounts["LED"] || 0) > 0
                  return (
                    <tr key={c.id} className="hover:bg-slate-50/70">
                      <td className="px-5 py-4">
                        <p className="font-black text-slate-950">{c.legalName}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {c.customerCode} {c.sageCustomerId ? `· Sage: ${c.sageCustomerId}` : ""}
                          {c.pic ? ` · PIC: ${c.pic}` : ""}
                        </p>
                      </td>
                      <td className="px-5 py-4">
                        <span className="inline-block rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700">
                          {c.creditTermsRaw || "Standard / TBD"}
                        </span>
                        {c.zone && <p className="mt-1 text-xs text-slate-400">{c.zone}</p>}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex flex-wrap gap-1.5">
                          <span className={`rounded-md px-2 py-0.5 text-[10px] font-black ${hasSsm ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400"}`}>
                            SSM {hasSsm ? "✓" : "–"}
                          </span>
                          <span className={`rounded-md px-2 py-0.5 text-[10px] font-black ${hasBank ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-400"}`}>
                            Bank {hasBank ? "✓" : "–"}
                          </span>
                          <span className={`rounded-md px-2 py-0.5 text-[10px] font-black ${hasTta ? "bg-indigo-50 text-indigo-700" : "bg-slate-100 text-slate-400"}`}>
                            TTA {hasTta ? "✓" : "–"}
                          </span>
                          <span className={`rounded-md px-2 py-0.5 text-[10px] font-black ${hasLed ? "bg-purple-50 text-purple-700" : "bg-slate-100 text-slate-400"}`}>
                            LED {hasLed ? "✓" : "–"}
                          </span>
                          <span className="rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-black text-teal-800">
                            {c.totalBdDocs + c.totalSodIntakes} Files
                          </span>
                        </div>
                      </td>
                      <td className="px-5 py-4 text-xs font-semibold text-slate-600">
                        <p>{c.totalTrackedOrders + c.totalSodOrders} PO/SO · {c.totalQuotations} Quotation</p>
                      </td>
                      <td className="px-5 py-4 text-right">
                        <Link
                          href={`/business-development/customers/${c.id}`}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-black text-white transition hover:bg-teal-600"
                        >
                          <FolderKanban className="h-3.5 w-3.5" />
                          Open Folder
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          {filteredCustomers.length === 0 && (
            <p className="p-10 text-center text-sm font-semibold text-slate-500">
              No customers found.
            </p>
          )}
        </div>
      )}

      {/* TAB 2: NEW CUSTOMER ONBOARDING TRACKER */}
      {tab === "ONBOARDING" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 rounded-2xl border border-cyan-200 bg-cyan-50 px-4 py-3 text-xs text-cyan-900 sm:flex-row sm:items-center sm:justify-between">
            <span>
              New customers uploaded via <strong>PDF AI Extraction</strong> or submitted via the <strong>Google Form Webhook</strong> appear here and are shared with Sales Ordering.
            </span>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => setUploaderMode("NEW_CUSTOMER")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-950 px-3 py-1.5 font-black text-white hover:bg-cyan-700"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Upload New Customer PDF
              </button>
              <Link
                href="/forms/sales-ordering/customers"
                className="font-black text-cyan-800 underline hover:text-cyan-950"
              >
                Master List (SOD) →
              </Link>
            </div>
          </div>

          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="min-w-full text-left text-sm">
                <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-5 py-3.5">New Customer &amp; Date</th>
                    <th className="px-5 py-3.5">Contact</th>
                    <th className="px-5 py-3.5">Assigned BD PIC</th>
                    <th className="px-5 py-3.5">Onboarding &amp; Docs</th>
                    <th className="px-5 py-3.5">Remarks</th>
                    <th className="px-5 py-3.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRegistrations.map((r) => {
                    const isEditing = editingRegId === r.id
                    return (
                      <tr key={r.id} className="align-top hover:bg-slate-50/70">
                        <td className="px-5 py-4">
                          <p className="font-black text-slate-950">{r.companyName}</p>
                          <p className="mt-0.5 font-mono text-xs text-teal-700">
                            {r.registrationNo} · {r.createdAt}
                          </p>
                          {r.createdCustomerId && (
                            <Link
                              href={`/business-development/customers/${r.createdCustomerId}`}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-black text-emerald-700 underline"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Master Folder ({r.createdCustomerCode})
                            </Link>
                          )}
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-600">
                          <p>{r.contactOffice || "-"}</p>
                          <p className="text-slate-400">{r.emailInvoice || "-"}</p>
                        </td>
                        <td className="px-5 py-4">
                          {isEditing ? (
                            <select
                              value={regDraft.assignedPicId}
                              onChange={(e) => setRegDraft((d) => ({ ...d, assignedPicId: e.target.value }))}
                              className="w-44 rounded-lg border border-slate-300 px-2 py-1.5 text-xs font-bold"
                            >
                              <option value="">-- Unassigned --</option>
                              {staffOptions.map((u) => (
                                <option key={u.id} value={u.id}>
                                  {u.name} {u.unitName ? `(${u.unitName})` : ""}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className={`inline-block rounded-lg px-2.5 py-1 text-xs font-bold ${r.assignedPicName ? "bg-indigo-50 text-indigo-800" : "bg-amber-50 text-amber-800"}`}>
                              {r.assignedPicName || "Unassigned"}
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-4">
                          {isEditing ? (
                            <div className="space-y-1.5">
                              <select
                                value={regDraft.onboardingStatus}
                                onChange={(e) => setRegDraft((d) => ({ ...d, onboardingStatus: e.target.value }))}
                                className="w-36 rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold"
                              >
                                <option value="PENDING">Pending</option>
                                <option value="IN_PROGRESS">In Progress</option>
                                <option value="COMPLETED">Completed</option>
                                <option value="REJECTED">Rejected</option>
                              </select>
                              <select
                                value={regDraft.documentStatus}
                                onChange={(e) => setRegDraft((d) => ({ ...d, documentStatus: e.target.value }))}
                                className="w-36 rounded-lg border border-slate-300 px-2 py-1 text-xs font-bold"
                              >
                                <option value="INCOMPLETE">Docs: Incomplete</option>
                                <option value="COMPLETE">Docs: Complete</option>
                              </select>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-1">
                              <span className={`w-fit rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                                r.onboardingStatus === "COMPLETED" || r.status === "APPROVED"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : r.onboardingStatus === "IN_PROGRESS"
                                    ? "bg-sky-100 text-sky-800"
                                    : "bg-amber-100 text-amber-800"
                              }`}>
                                {r.onboardingStatus.replace("_", " ")}
                              </span>
                              <span className={`w-fit rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                                r.documentStatus === "COMPLETE"
                                  ? "bg-teal-50 text-teal-700"
                                  : "bg-rose-50 text-rose-700"
                              }`}>
                                Docs: {r.documentStatus} ({r.docsCount})
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="px-5 py-4 text-xs text-slate-600">
                          {isEditing ? (
                            <input
                              type="text"
                              value={regDraft.bdRemarks}
                              onChange={(e) => setRegDraft((d) => ({ ...d, bdRemarks: e.target.value }))}
                              placeholder="Follow-up notes..."
                              className="w-48 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                            />
                          ) : (
                            <span>{r.bdRemarks || "–"}</span>
                          )}
                        </td>
                        <td className="px-5 py-4 text-right">
                          {isEditing ? (
                            <div className="flex justify-end gap-1.5">
                              <button
                                onClick={() => saveReg(r.id)}
                                disabled={isPending}
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-black text-white hover:bg-teal-500"
                              >
                                {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                                Save
                              </button>
                              <button
                                onClick={() => setEditingRegId(null)}
                                className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="flex flex-wrap justify-end gap-1.5">
                              <Link
                                href={`/business-development/customers/onboarding/${r.id}`}
                                className="inline-flex items-center gap-1 rounded-xl border border-cyan-200 bg-cyan-50 px-3 py-1.5 text-xs font-black text-cyan-900 hover:bg-cyan-100"
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Review
                              </Link>
                              <button
                                onClick={() => startEditReg(r)}
                                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-black text-slate-800 hover:bg-slate-100"
                              >
                                Assign PIC / Update
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {filteredRegistrations.length === 0 && (
              <p className="p-10 text-center text-sm text-slate-500">
                No new customer registration records found.
              </p>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: UNMATCHED AI DOCUMENTS */}
      {tab === "UNMATCHED" && (
        <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
          <h3 className="text-base font-black text-slate-950">
            Unmatched AI Uploaded Documents
          </h3>
          <p className="mt-1 text-xs text-slate-500">
            Select the corresponding customer to move each file directly into their Customer Master Folder.
          </p>

          <div className="mt-4 divide-y divide-slate-100">
            {unmatchedDocs.map((d) => (
              <div key={d.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <span className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">
                    {d.category}
                  </span>
                  <p className="mt-1 text-sm font-black text-slate-950">{d.title}</p>
                  <p className="text-xs text-slate-500">
                    {d.fileName} {d.documentNumber ? `· Ref: ${d.documentNumber}` : ""} · Uploaded by {d.uploadedByName} ({d.createdAt})
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={assignMap[d.id] || ""}
                    onChange={(e) => setAssignMap((m) => ({ ...m, [d.id]: e.target.value }))}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-800"
                  >
                    <option value="">-- Select Customer --</option>
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.legalName} ({c.customerCode})
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => assignDoc(d.id)}
                    disabled={!assignMap[d.id] || isPending}
                    className="rounded-xl bg-teal-600 px-3 py-2 text-xs font-black text-white disabled:opacity-40"
                  >
                    Assign Folder
                  </button>
                  <a
                    href={`/api/business-development/documents/${d.id}/file`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> View
                  </a>
                  <a
                    href={`/api/business-development/documents/${d.id}/file?download=1`}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            ))}
            {unmatchedDocs.length === 0 && (
              <div className="py-10 text-center">
                <FileCheck2 className="mx-auto h-8 w-8 text-emerald-500" />
                <p className="mt-2 text-sm font-bold text-slate-600">
                  All documents are neatly matched to Customer Master Folders!
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
