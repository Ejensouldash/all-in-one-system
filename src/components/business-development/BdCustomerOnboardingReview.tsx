"use client"

import { useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ExternalLink,
  FileText,
  FolderKanban,
  Landmark,
  Loader2,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  User,
  Users,
  XCircle,
} from "lucide-react"
import type {
  DuplicateCustomerMatch,
  DuplicateRegistrationMatch,
} from "@/lib/business-development/customer-onboarding"
import type {
  ExtractedContactItem,
  ExtractedDirectorItem,
  ExtractedTradeReferenceItem,
} from "@/lib/business-development/ai-customer-extractor"

export type OnboardingReviewRegistration = {
  id: string
  registrationNo: string
  companyName: string
  companyRegNoNew: string
  companyRegNoOld: string
  tinNo: string
  sstNo: string
  msicCode: string
  businessType: string
  natureOfBusiness: string
  businessAddress: string
  registeredAddress: string
  businessCommencementDate: string
  annualTurnover: string
  paidUpCapital: string
  contactOffice: string
  contactFax: string
  emailInvoice: string
  tradingName: string
  pic: string
  zone: string
  sageCustomerId: string
  deliveryAddress: string
  contacts: ExtractedContactItem[]
  financial: {
    paymentTermsRequested: string
    creditTermDays: number | null
    officeOperatingHours: string
    preferredDeliveryTime: string
    bankName: string
    accountNo: string
    bankAddress: string
    bankType: string
    swiftCode: string
  }
  directors: ExtractedDirectorItem[]
  tradeReferences: ExtractedTradeReferenceItem[]
  status: string
  rejectionReason: string
  assignedPicId: string
  onboardingStatus: string
  documentStatus: string
  bdRemarks: string
  createdCustomer: { id: string; customerCode: string; legalName: string } | null
  aiConfidence: number | null
  aiWarnings: string[]
  createdAt: string
}

export type PreviewDocItem = {
  id: string
  label: string
  fileName: string
  previewUrl: string
  directUrl: string
  isInternalR2: boolean
}

type StaffOption = {
  id: string
  name: string
  unitName: string
}

export function BdCustomerOnboardingReview({
  initialData,
  previewDocs,
  initialDuplicateCustomers,
  initialDuplicateRegistrations,
  staffOptions,
  canApprove,
  hasR2Pdf,
}: {
  initialData: OnboardingReviewRegistration
  previewDocs: PreviewDocItem[]
  initialDuplicateCustomers: DuplicateCustomerMatch[]
  initialDuplicateRegistrations: DuplicateRegistrationMatch[]
  staffOptions: StaffOption[]
  canApprove: boolean
  hasR2Pdf: boolean
}) {
  const router = useRouter()
  const [form, setForm] = useState<OnboardingReviewRegistration>(initialData)
  const [activeDocIndex, setActiveDocIndex] = useState(0)
  const [dupCustomers, setDupCustomers] = useState(initialDuplicateCustomers)
  const [dupRegistrations, setDupRegistrations] = useState(initialDuplicateRegistrations)
  const [busy, setBusy] = useState(false)
  const [reprocessing, setReprocessing] = useState(false)
  const [rejectOpen, setRejectOpen] = useState(false)
  const [rejectReason, setRejectReason] = useState("")
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null)

  const isLocked = form.status === "APPROVED" || form.status === "REJECTED"
  const activeDoc = previewDocs[activeDocIndex] || null

  const updateField = <K extends keyof OnboardingReviewRegistration>(
    key: K,
    value: OnboardingReviewRegistration[K],
  ) => {
    setForm((prev) => ({ ...prev, [key]: value }))
  }

  const updateFinancial = <K extends keyof OnboardingReviewRegistration["financial"]>(
    key: K,
    value: OnboardingReviewRegistration["financial"][K],
  ) => {
    setForm((prev) => ({
      ...prev,
      financial: { ...prev.financial, [key]: value },
    }))
  }

  const buildSavePayload = () => ({
    companyName: form.companyName,
    tradingName: form.tradingName,
    companyRegNoNew: form.companyRegNoNew,
    companyRegNoOld: form.companyRegNoOld,
    tinNo: form.tinNo,
    sstNo: form.sstNo,
    msicCode: form.msicCode,
    businessType: form.businessType,
    natureOfBusiness: form.natureOfBusiness,
    businessAddress: form.businessAddress,
    registeredAddress: form.registeredAddress,
    deliveryAddress: form.deliveryAddress,
    businessCommencementDate: form.businessCommencementDate,
    annualTurnover: form.annualTurnover,
    paidUpCapital: form.paidUpCapital,
    contactOffice: form.contactOffice,
    contactFax: form.contactFax,
    emailInvoice: form.emailInvoice,
    pic: form.pic,
    zone: form.zone,
    sageCustomerId: form.sageCustomerId,
    contacts: form.contacts,
    financial: form.financial,
    directors: form.directors,
    tradeReferences: form.tradeReferences,
    assignedPicId: form.assignedPicId,
    onboardingStatus: form.onboardingStatus,
    documentStatus: form.documentStatus,
    bdRemarks: form.bdRemarks,
  })

  const saveDraft = async (silent = false) => {
    if (!form.companyName.trim()) {
      setNotice({ type: "error", text: "Company Name is required." })
      return false
    }
    setBusy(true)
    if (!silent) setNotice(null)
    try {
      const res = await fetch(`/api/business-development/customers/onboarding/${form.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildSavePayload()),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to save onboarding draft.")
      }
      if (json.duplicateMatches) {
        setDupCustomers(json.duplicateMatches.customers || [])
        setDupRegistrations(json.duplicateMatches.registrations || [])
      }
      if (!silent) {
        setNotice({ type: "success", text: "Saved to New Customer Onboarding (Pending)." })
        router.refresh()
      }
      return true
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to save changes.",
      })
      return false
    } finally {
      setBusy(false)
    }
  }

  const handleReprocessAi = async () => {
    if (isLocked || reprocessing) return
    setReprocessing(true)
    setNotice(null)
    try {
      const res = await fetch(`/api/business-development/customers/onboarding/${form.id}/reprocess`, {
        method: "POST",
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to re-run AI extraction.")
      }
      const ext = json.extracted
      setForm((prev) => ({
        ...prev,
        companyName: ext.companyName || prev.companyName,
        tradingName: ext.tradingName || prev.tradingName,
        companyRegNoNew: ext.companyRegNoNew || prev.companyRegNoNew,
        companyRegNoOld: ext.companyRegNoOld || prev.companyRegNoOld,
        tinNo: ext.tinNo || prev.tinNo,
        sstNo: ext.sstNo || prev.sstNo,
        msicCode: ext.msicCode || prev.msicCode,
        businessType: ext.businessType || prev.businessType,
        natureOfBusiness: ext.natureOfBusiness || prev.natureOfBusiness,
        businessAddress: ext.businessAddress || prev.businessAddress,
        registeredAddress: ext.registeredAddress || prev.registeredAddress,
        deliveryAddress: ext.deliveryAddress || prev.deliveryAddress,
        businessCommencementDate: ext.businessCommencementDate || prev.businessCommencementDate,
        annualTurnover: ext.annualTurnover || prev.annualTurnover,
        paidUpCapital: ext.paidUpCapital || prev.paidUpCapital,
        contactOffice: ext.contactOffice || prev.contactOffice,
        contactFax: ext.contactFax || prev.contactFax,
        emailInvoice: ext.emailInvoice || prev.emailInvoice,
        pic: ext.pic || prev.pic,
        zone: ext.zone || prev.zone,
        sageCustomerId: ext.sageCustomerId || prev.sageCustomerId,
        contacts: Array.isArray(ext.contacts) && ext.contacts.length ? ext.contacts : prev.contacts,
        financial: {
          ...prev.financial,
          ...ext.financial,
        },
        directors: Array.isArray(ext.directors) && ext.directors.length ? ext.directors : prev.directors,
        tradeReferences:
          Array.isArray(ext.tradeReferences) && ext.tradeReferences.length
            ? ext.tradeReferences
            : prev.tradeReferences,
        aiConfidence: typeof ext.confidence === "number" ? ext.confidence : prev.aiConfidence,
        aiWarnings: Array.isArray(ext.warnings) ? ext.warnings : prev.aiWarnings,
      }))
      if (json.duplicateMatches) {
        setDupCustomers(json.duplicateMatches.customers || [])
        setDupRegistrations(json.duplicateMatches.registrations || [])
      }
      setNotice({ type: "success", text: "AI re-extracted fields from PDF. Review and save or approve." })
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "AI re-extraction failed.",
      })
    } finally {
      setReprocessing(false)
    }
  }

  const handleApprove = async () => {
    if (!canApprove || isLocked) return
    const warningMsg = dupCustomers.length
      ? `Warning: ${dupCustomers.length} similar customer(s) exist in Customer Master. Still approve & create "${form.companyName}" as a new Customer Master record?`
      : `Approve "${form.companyName}" and create record in shared Customer Master?`
    if (!window.confirm(warningMsg)) return

    const saved = await saveDraft(true)
    if (!saved) return

    setBusy(true)
    setNotice(null)
    try {
      const res = await fetch(`/api/business-development/customers/onboarding/${form.id}/approve`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tradingName: form.tradingName,
          pic: form.pic,
          creditTermsRaw: form.financial.paymentTermsRequested,
          creditTermDays: form.financial.creditTermDays,
          zone: form.zone,
          sageCustomerId: form.sageCustomerId,
          deliveryAddress: form.deliveryAddress,
        }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to approve customer.")
      }
      setForm((prev) => ({
        ...prev,
        status: "APPROVED",
        onboardingStatus: "COMPLETED",
        createdCustomer: {
          id: json.customer.id,
          customerCode: json.customer.customerCode,
          legalName: json.customer.legalName,
        },
      }))
      setNotice({ type: "success", text: json.message || "Customer created in Master!" })
      router.refresh()
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to approve customer.",
      })
    } finally {
      setBusy(false)
    }
  }

  const handleReject = async () => {
    if (!rejectReason.trim()) {
      setNotice({ type: "error", text: "Please enter a rejection reason." })
      return
    }
    setBusy(true)
    setNotice(null)
    try {
      const res = await fetch(`/api/business-development/customers/onboarding/${form.id}/reject`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: rejectReason.trim() }),
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || "Failed to reject application.")
      }
      setForm((prev) => ({
        ...prev,
        status: "REJECTED",
        onboardingStatus: "REJECTED",
        rejectionReason: rejectReason.trim(),
      }))
      setRejectOpen(false)
      setNotice({ type: "success", text: "Application marked as rejected." })
      router.refresh()
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Failed to reject application.",
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-6">
      {/* Status & Feedback Banners */}
      {notice && (
        <div
          className={`flex items-center justify-between rounded-2xl border px-4 py-3 text-xs font-bold ${
            notice.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          <span>{notice.text}</span>
          <button onClick={() => setNotice(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {form.status === "APPROVED" && form.createdCustomer && (
        <div className="flex flex-col gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-black text-emerald-900">
              Approved &amp; Linked to Customer Master ({form.createdCustomer.customerCode})
            </p>
            <p className="text-xs text-emerald-700">
              The customer record and uploaded PDF are now centralized in the Customer Master Folder and shared with Sales Ordering.
            </p>
          </div>
          <Link
            href={`/business-development/customers/${form.createdCustomer.id}`}
            className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-black text-white hover:bg-emerald-600"
          >
            <FolderKanban className="h-4 w-4" />
            Open Master Folder
          </Link>
        </div>
      )}

      {form.status === "REJECTED" && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900">
          <p className="font-black uppercase text-rose-700">Application Rejected</p>
          <p className="mt-1 font-semibold">{form.rejectionReason || "No reason specified."}</p>
        </div>
      )}

      {/* Duplicate Customer Warning Banner */}
      {(dupCustomers.length > 0 || dupRegistrations.length > 0) && (
        <div className="rounded-2xl border border-amber-300 bg-amber-50 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
            <div className="space-y-2 text-xs">
              <p className="font-black text-amber-950">
                Potential Duplicate Detected in Shared Customer Master / Onboarding
              </p>
              {dupCustomers.length > 0 && (
                <div className="space-y-1">
                  <p className="font-bold text-amber-800">Existing Customer Master matches:</p>
                  <ul className="space-y-1">
                    {dupCustomers.map((c) => (
                      <li key={c.id} className="flex flex-wrap items-center gap-2">
                        <span className="font-black text-slate-900">{c.legalName}</span>
                        <span className="font-mono text-amber-900">({c.customerCode})</span>
                        {c.companyRegistrationNo && (
                          <span className="text-slate-600">· SSM: {c.companyRegistrationNo}</span>
                        )}
                        <span className="rounded bg-amber-200/70 px-1.5 py-0.5 text-[10px] font-black text-amber-900">
                          {c.matchReason}
                        </span>
                        <Link
                          href={`/business-development/customers/${c.id}`}
                          className="font-black text-teal-800 underline"
                        >
                          Open Folder →
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {dupRegistrations.length > 0 && (
                <div className="space-y-1">
                  <p className="font-bold text-amber-800">Other Onboarding applications:</p>
                  <ul className="space-y-1">
                    {dupRegistrations.map((r) => (
                      <li key={r.id} className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-slate-900">{r.companyName}</span>
                        <span className="font-mono text-amber-900">({r.registrationNo})</span>
                        <span className="text-slate-600">[{r.status}]</span>
                        <Link
                          href={`/business-development/customers/onboarding/${r.id}`}
                          className="font-black text-cyan-800 underline"
                        >
                          View →
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Split Layout: PDF Preview (Left) + Editable Extracted Form (Right) */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* LEFT PANE: PDF Viewer & AI Diagnostics */}
        <div className="space-y-4 lg:col-span-5">
          <div className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm lg:sticky lg:top-4">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-cyan-600" />
                <h2 className="text-sm font-black text-slate-950">Source PDF Document</h2>
              </div>
              {form.aiConfidence !== null && (
                <span className="rounded-full bg-cyan-50 px-2.5 py-0.5 text-[11px] font-black text-cyan-800">
                  AI Confidence: {Math.round(form.aiConfidence * 100)}%
                </span>
              )}
            </div>

            {previewDocs.length > 1 && (
              <div className="mb-3 flex flex-wrap gap-1.5">
                {previewDocs.map((doc, idx) => (
                  <button
                    key={doc.id}
                    type="button"
                    onClick={() => setActiveDocIndex(idx)}
                    className={`rounded-lg px-2.5 py-1 text-xs font-bold transition ${
                      idx === activeDocIndex
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {doc.label}
                  </button>
                ))}
              </div>
            )}

            {activeDoc ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
                  <span className="truncate font-bold text-slate-700">{activeDoc.fileName}</span>
                  <a
                    href={activeDoc.directUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 font-black text-cyan-700 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Open
                  </a>
                </div>
                <iframe
                  src={activeDoc.previewUrl}
                  title={activeDoc.fileName}
                  className="h-[560px] w-full rounded-2xl border border-slate-200 bg-slate-100"
                />
              </div>
            ) : (
              <div className="flex h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50 p-6 text-center">
                <FileText className="h-8 w-8 text-slate-400" />
                <p className="mt-2 text-xs font-bold text-slate-500">
                  No PDF preview attached to this registration.
                </p>
              </div>
            )}

            {form.aiWarnings.length > 0 && (
              <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/70 p-3 text-xs">
                <p className="font-black text-amber-900">AI Notes &amp; Warnings</p>
                <ul className="mt-1 list-disc space-y-1 pl-4 text-amber-800">
                  {form.aiWarnings.map((w, idx) => (
                    <li key={idx}>{w}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT PANE: Editable Form */}
        <div className="space-y-5 lg:col-span-7">
          {/* Section A: Company Details */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-black text-slate-950">
              <Building2 className="h-4 w-4 text-cyan-600" /> A. Company &amp; Registration Details
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldInput
                label="Legal / Company Name *"
                value={form.companyName}
                onChange={(v) => updateField("companyName", v)}
                disabled={isLocked}
                className="sm:col-span-2"
              />
              <FieldInput
                label="Trading Name (Optional)"
                value={form.tradingName}
                onChange={(v) => updateField("tradingName", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Business Type (Sdn Bhd / Enterprise / etc.)"
                value={form.businessType}
                onChange={(v) => updateField("businessType", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Company Reg No. (New / 12-digit)"
                value={form.companyRegNoNew}
                onChange={(v) => updateField("companyRegNoNew", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Company Reg No. (Old)"
                value={form.companyRegNoOld}
                onChange={(v) => updateField("companyRegNoOld", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="TIN No."
                value={form.tinNo}
                onChange={(v) => updateField("tinNo", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="SST No."
                value={form.sstNo}
                onChange={(v) => updateField("sstNo", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="MSIC Code"
                value={form.msicCode}
                onChange={(v) => updateField("msicCode", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Nature of Business"
                value={form.natureOfBusiness}
                onChange={(v) => updateField("natureOfBusiness", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Office Phone"
                value={form.contactOffice}
                onChange={(v) => updateField("contactOffice", v)}
                disabled={isLocked}
              />
              <FieldInput
                keepCase
                label="Invoice / Company Email"
                value={form.emailInvoice}
                onChange={(v) => updateField("emailInvoice", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Fax No."
                value={form.contactFax}
                onChange={(v) => updateField("contactFax", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Commencement Date"
                value={form.businessCommencementDate}
                onChange={(v) => updateField("businessCommencementDate", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Annual Turnover"
                value={form.annualTurnover}
                onChange={(v) => updateField("annualTurnover", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Paid-Up Capital"
                value={form.paidUpCapital}
                onChange={(v) => updateField("paidUpCapital", v)}
                disabled={isLocked}
              />
              <FieldTextarea
                label="Business / Billing Address"
                value={form.businessAddress}
                onChange={(v) => updateField("businessAddress", v)}
                disabled={isLocked}
                className="sm:col-span-2"
              />
              <FieldTextarea
                label="Registered Address (if different)"
                value={form.registeredAddress}
                onChange={(v) => updateField("registeredAddress", v)}
                disabled={isLocked}
                className="sm:col-span-2"
              />
              <FieldTextarea
                label="Delivery Address (if different)"
                value={form.deliveryAddress}
                onChange={(v) => updateField("deliveryAddress", v)}
                disabled={isLocked}
                className="sm:col-span-2"
              />
            </div>
          </section>

          {/* Section B: Contact Persons */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="flex items-center gap-2 text-sm font-black text-slate-950">
                <User className="h-4 w-4 text-cyan-600" /> B. Contact Persons &amp; Primary PIC
              </h3>
              {!isLocked && (
                <button
                  type="button"
                  onClick={() =>
                    updateField("contacts", [
                      ...form.contacts,
                      { department: "Purchasing Department", name: "", email: "", phone: "" },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-50 px-2.5 py-1 text-xs font-black text-cyan-800 hover:bg-cyan-100"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Contact
                </button>
              )}
            </div>

            <FieldInput
              label="Primary Customer PIC (shown in Customer Master)"
              value={form.pic}
              onChange={(v) => updateField("pic", v)}
              disabled={isLocked}
            />

            <div className="space-y-3">
              {form.contacts.map((c, idx) => (
                <div key={idx} className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[11px] font-black uppercase text-slate-500">
                      Contact #{idx + 1}
                    </span>
                    {!isLocked && (
                      <button
                        type="button"
                        onClick={() =>
                          updateField(
                            "contacts",
                            form.contacts.filter((_, i) => i !== idx),
                          )
                        }
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <FieldInput
                      label="Department"
                      value={c.department}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "contacts",
                          form.contacts.map((item, i) => (i === idx ? { ...item, department: v } : item)),
                        )
                      }
                    />
                    <FieldInput
                      label="Name"
                      value={c.name}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "contacts",
                          form.contacts.map((item, i) => (i === idx ? { ...item, name: v } : item)),
                        )
                      }
                    />
                    <FieldInput
                      label="Phone"
                      value={c.phone}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "contacts",
                          form.contacts.map((item, i) => (i === idx ? { ...item, phone: v } : item)),
                        )
                      }
                    />
                    <FieldInput
                      keepCase
                      label="Email"
                      value={c.email}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "contacts",
                          form.contacts.map((item, i) => (i === idx ? { ...item, email: v } : item)),
                        )
                      }
                    />
                  </div>
                </div>
              ))}
              {form.contacts.length === 0 && (
                <p className="text-xs text-slate-400 italic">No contacts extracted. Click Add Contact if needed.</p>
              )}
            </div>
          </section>

          {/* Section C: Financial, Banking & Customer Master Defaults */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-black text-slate-950">
              <Landmark className="h-4 w-4 text-cyan-600" /> C. Banking, Payment Terms &amp; Master Settings
            </h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldInput
                label="Credit / Payment Terms (e.g. CASH, 30 DAYS)"
                value={form.financial.paymentTermsRequested}
                onChange={(v) => updateFinancial("paymentTermsRequested", v)}
                disabled={isLocked}
              />
              <div>
                <label className="mb-1 block text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Credit Term Days (Numeric)
                </label>
                <input
                  type="number"
                  value={form.financial.creditTermDays ?? ""}
                  disabled={isLocked}
                  onChange={(e) => {
                    const val = e.target.value.trim()
                    updateFinancial("creditTermDays", val === "" ? null : Number(val))
                  }}
                  placeholder="e.g. 0 or 30"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 focus:bg-white disabled:opacity-60"
                />
              </div>
              <FieldInput
                label="Zone / Territory (Optional)"
                value={form.zone}
                onChange={(v) => updateField("zone", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Sage Customer ID (Optional)"
                value={form.sageCustomerId}
                onChange={(v) => updateField("sageCustomerId", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Bank Name"
                value={form.financial.bankName}
                onChange={(v) => updateFinancial("bankName", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Bank Account No."
                value={form.financial.accountNo}
                onChange={(v) => updateFinancial("accountNo", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Bank Account Type"
                value={form.financial.bankType}
                onChange={(v) => updateFinancial("bankType", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="SWIFT Code"
                value={form.financial.swiftCode}
                onChange={(v) => updateFinancial("swiftCode", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Office Operating Hours"
                value={form.financial.officeOperatingHours}
                onChange={(v) => updateFinancial("officeOperatingHours", v)}
                disabled={isLocked}
              />
              <FieldInput
                label="Preferred Delivery Time"
                value={form.financial.preferredDeliveryTime}
                onChange={(v) => updateFinancial("preferredDeliveryTime", v)}
                disabled={isLocked}
              />
            </div>
          </section>

          {/* Section D: Directors & Trade References */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="flex items-center gap-2 text-sm font-black text-slate-950">
                <Users className="h-4 w-4 text-cyan-600" /> D. Directors &amp; Trade References
              </h3>
              {!isLocked && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateField("directors", [
                        ...form.directors,
                        { name: "", icOrPassport: "", designation: "Director", shareholding: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-black text-slate-700 hover:bg-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" /> Director
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateField("tradeReferences", [
                        ...form.tradeReferences,
                        { companyName: "", contactPerson: "", phone: "", creditLimit: "" },
                      ])
                    }
                    className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1 text-xs font-black text-slate-700 hover:bg-slate-200"
                  >
                    <Plus className="h-3.5 w-3.5" /> Trade Ref
                  </button>
                </div>
              )}
            </div>

            {form.directors.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-black uppercase text-slate-500">Directors / Owners</p>
                {form.directors.map((d, idx) => (
                  <div key={idx} className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
                    <FieldInput
                      label="Name"
                      value={d.name}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "directors",
                          form.directors.map((item, i) => (i === idx ? { ...item, name: v } : item)),
                        )
                      }
                    />
                    <FieldInput
                      label="IC / Passport"
                      value={d.icOrPassport}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "directors",
                          form.directors.map((item, i) => (i === idx ? { ...item, icOrPassport: v } : item)),
                        )
                      }
                    />
                    <FieldInput
                      label="Designation"
                      value={d.designation}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "directors",
                          form.directors.map((item, i) => (i === idx ? { ...item, designation: v } : item)),
                        )
                      }
                    />
                    <div className="flex items-end gap-2">
                      <FieldInput
                        label="Shareholding"
                        value={d.shareholding}
                        disabled={isLocked}
                        onChange={(v) =>
                          updateField(
                            "directors",
                            form.directors.map((item, i) => (i === idx ? { ...item, shareholding: v } : item)),
                          )
                        }
                        className="flex-1"
                      />
                      {!isLocked && (
                        <button
                          type="button"
                          onClick={() =>
                            updateField(
                              "directors",
                              form.directors.filter((_, i) => i !== idx),
                            )
                          }
                          className="mb-2 text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {form.tradeReferences.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-black uppercase text-slate-500">Trade References</p>
                {form.tradeReferences.map((t, idx) => (
                  <div key={idx} className="grid gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-4">
                    <FieldInput
                      label="Company"
                      value={t.companyName}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "tradeReferences",
                          form.tradeReferences.map((item, i) => (i === idx ? { ...item, companyName: v } : item)),
                        )
                      }
                    />
                    <FieldInput
                      label="Contact Person"
                      value={t.contactPerson}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "tradeReferences",
                          form.tradeReferences.map((item, i) => (i === idx ? { ...item, contactPerson: v } : item)),
                        )
                      }
                    />
                    <FieldInput
                      label="Phone"
                      value={t.phone}
                      disabled={isLocked}
                      onChange={(v) =>
                        updateField(
                          "tradeReferences",
                          form.tradeReferences.map((item, i) => (i === idx ? { ...item, phone: v } : item)),
                        )
                      }
                    />
                    <div className="flex items-end gap-2">
                      <FieldInput
                        label="Credit Limit"
                        value={t.creditLimit}
                        disabled={isLocked}
                        onChange={(v) =>
                          updateField(
                            "tradeReferences",
                            form.tradeReferences.map((item, i) => (i === idx ? { ...item, creditLimit: v } : item)),
                          )
                        }
                        className="flex-1"
                      />
                      {!isLocked && (
                        <button
                          type="button"
                          onClick={() =>
                            updateField(
                              "tradeReferences",
                              form.tradeReferences.filter((_, i) => i !== idx),
                            )
                          }
                          className="mb-2 text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {form.directors.length === 0 && form.tradeReferences.length === 0 && (
              <p className="text-xs text-slate-400 italic">No directors or trade references extracted.</p>
            )}
          </section>

          {/* Section E: BD Onboarding Tracking */}
          <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
            <h3 className="flex items-center gap-2 border-b border-slate-100 pb-3 text-sm font-black text-slate-950">
              <Sparkles className="h-4 w-4 text-teal-600" /> E. BD Onboarding Tracker
            </h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Assigned BD PIC
                </label>
                <select
                  value={form.assignedPicId}
                  disabled={isLocked}
                  onChange={(e) => updateField("assignedPicId", e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 disabled:opacity-60"
                >
                  <option value="">-- Unassigned --</option>
                  {staffOptions.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} {u.unitName ? `(${u.unitName})` : ""}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Onboarding Status
                </label>
                <select
                  value={form.onboardingStatus}
                  disabled={isLocked}
                  onChange={(e) => updateField("onboardingStatus", e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 disabled:opacity-60"
                >
                  <option value="PENDING">Pending</option>
                  <option value="IN_PROGRESS">In Progress</option>
                  <option value="COMPLETED">Completed</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black uppercase tracking-wider text-slate-500">
                  Document Status
                </label>
                <select
                  value={form.documentStatus}
                  disabled={isLocked}
                  onChange={(e) => updateField("documentStatus", e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 disabled:opacity-60"
                >
                  <option value="INCOMPLETE">Incomplete</option>
                  <option value="COMPLETE">Complete</option>
                </select>
              </div>
            </div>
            <FieldTextarea
              label="BD Remarks / Follow-up Notes"
              value={form.bdRemarks}
              onChange={(v) => updateField("bdRemarks", v)}
              disabled={isLocked}
            />
          </section>

          {/* Action Bar */}
          {!isLocked && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-center gap-2">
                {hasR2Pdf && (
                  <button
                    type="button"
                    onClick={handleReprocessAi}
                    disabled={busy || reprocessing}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-black text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                  >
                    {reprocessing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3.5 w-3.5" />
                    )}
                    Re-run AI Extraction
                  </button>
                )}

                {canApprove && (
                  <button
                    type="button"
                    onClick={() => setRejectOpen((v) => !v)}
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-black text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                  >
                    <XCircle className="h-4 w-4" />
                    Reject
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => saveDraft(false)}
                  disabled={busy}
                  className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-black text-teal-900 hover:bg-teal-100 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                  Save as Pending Onboarding
                </button>

                {canApprove && (
                  <button
                    type="button"
                    onClick={handleApprove}
                    disabled={busy}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-950 px-5 py-2.5 text-xs font-black text-white shadow-sm hover:bg-teal-700 disabled:opacity-50"
                  >
                    {busy ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Approve &amp; Create Customer Master
                  </button>
                )}
              </div>
            </div>
          )}

          {rejectOpen && !isLocked && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 space-y-3">
              <p className="text-xs font-black uppercase text-rose-800">Confirm Rejection Reason</p>
              <textarea
                rows={2}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="Enter reason for rejecting this customer onboarding application..."
                className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-slate-900 outline-none focus:border-rose-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setRejectOpen(false)}
                  className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleReject}
                  disabled={busy}
                  className="rounded-xl bg-rose-600 px-4 py-1.5 text-xs font-black text-white hover:bg-rose-700 disabled:opacity-50"
                >
                  Confirm Reject
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

function FieldInput({
  label,
  value,
  onChange,
  disabled,
  className = "",
  keepCase,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
  /** Emails are the one thing BD does not store in capitals. */
  keepCase?: boolean
}) {
  return (
    <div className={className}>
      <label className="mb-1 block text-[11px] font-black uppercase tracking-wider text-slate-500">
        {label}
      </label>
      <input
        type="text"
        data-keep-case={keepCase || undefined}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 focus:bg-white disabled:opacity-60"
      />
    </div>
  )
}

function FieldTextarea({
  label,
  value,
  onChange,
  disabled,
  className = "",
}: {
  label: string
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <div className={className}>
      <label className="mb-1 block text-[11px] font-black uppercase tracking-wider text-slate-500">
        {label}
      </label>
      <textarea
        rows={2}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-bold text-slate-900 outline-none focus:border-cyan-500 focus:bg-white disabled:opacity-60"
      />
    </div>
  )
}
