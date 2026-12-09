"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Plus,
  User,
  Users,
  Upload,
  AlertTriangle,
  FileText,
  Download,
  ExternalLink,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Loader2,
  X,
  Trash2,
  Clock,
  Paperclip,
} from "lucide-react"
import {
  BD_CLAIM_CATEGORIES,
  BD_CLAIM_STATUS_META,
} from "@/lib/business-development/constants"
import {
  actOnBdClaim,
  createOrResubmitBdClaim,
} from "@/app/actions/business-development"

type ClaimRow = {
  id: string
  referenceNo: string
  companyEntity: string
  submissionMode: "INDIVIDUAL" | "TEAM_EVENT_TEV"
  advanceRequestId: string | null
  advanceReferenceNo: string | null
  requesterId: string
  requesterName: string
  department: string
  personTeamLabel: string
  eventName: string
  venue: string
  eventDateFrom: string
  eventDateTo: string
  totalExpenses: number
  advanceClaimTotal: number
  balanceToClaim: number
  remarks: string
  status: string
  rejectionReason: string | null
  amendmentNotes: string | null
  submittedAt: string
  adminCheckerName: string | null
  adminCheckedAt: string | null
  hodApproverName: string | null
  hodApprovedAt: string | null
  hrReviewerName: string | null
  hrReviewedAt: string | null
  accountantName: string | null
  accountantApprovedAt: string | null
  mdApproverName: string | null
  mdApprovedAt: string | null
  items: Array<{
    id: string
    expenseDate: string
    category: string
    description: string
    staffName: string
    timeWindowNote: string
    amount: number
    advanceDeductedAmount: number
  }>
  receipts: Array<{
    id: string
    category: string
    fileName: string
    isTngStatement: boolean
  }>
}

type AdvanceOption = {
  id: string
  referenceNo: string
  eventName: string
  destination: string
  dateFrom: string
  dateTo: string
  totalAmount: number
  submissionMode: string
  participants: Array<{
    staffName: string
    dailyRate: number
    daysCount: number
    amount: number
  }>
}

export function BdClaimsClient({
  claims,
  advanceOptions,
  currentUser,
}: {
  claims: ClaimRow[]
  advanceOptions: AdvanceOption[]
  currentUser: {
    id: string
    name: string
    department: string
    isAdmin: boolean
    isHod: boolean
    isHr: boolean
    isFinance: boolean
    isMd: boolean
    isSuperAdmin: boolean
  }
}) {
  const router = useRouter()
  const [filter, setFilter] = useState<"ALL" | "ACTION_REQUIRED" | "MINE">("ALL")
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | undefined>(undefined)
  const [pendingReceiptFiles, setPendingReceiptFiles] = useState<Array<{ file: File; isTng: boolean }>>([])
  const [actionNotes, setActionNotes] = useState<Record<string, string>>({})
  const [uploadingClaimId, setUploadingClaimId] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)

  const today = new Date().toISOString().slice(0, 10)
  const [form, setForm] = useState({
    companyEntity: "BOMSB",
    submissionMode: "INDIVIDUAL" as "INDIVIDUAL" | "TEAM_EVENT_TEV",
    advanceRequestId: "",
    department: currentUser.department || "BUSINESS DEVELOPMENT & SALES",
    personTeamLabel: currentUser.name,
    eventName: "",
    venue: "",
    eventDateFrom: today,
    eventDateTo: today,
    advanceClaimTotal: 0,
    remarks: "",
    items: [
      {
        expenseDate: today,
        category: "MEAL_ALLOWANCE",
        description: "",
        staffName: "",
        timeWindowNote: "",
        amount: 0,
        advanceDeductedAmount: 0,
      },
    ],
  })

  const canActOn = (c: ClaimRow) =>
    (c.status === "PENDING_ADMIN_CHECK" && currentUser.isAdmin) ||
    (c.status === "PENDING_HOD" && currentUser.isHod) ||
    (c.status === "PENDING_HR" && currentUser.isHr) ||
    (c.status === "PENDING_ACCOUNTANT" && currentUser.isFinance) ||
    (c.status === "PENDING_MD" && currentUser.isMd)

  const filtered = claims.filter((c) => {
    if (filter === "ACTION_REQUIRED") return canActOn(c)
    if (filter === "MINE") return c.requesterId === currentUser.id
    return true
  })

  const actionCount = claims.filter(canActOn).length

  const totalExpenses = form.items.reduce((s, i) => s + (Number(i.amount) || 0), 0)
  const rowAdvanceSum = form.items.reduce((s, i) => s + (Number(i.advanceDeductedAmount) || 0), 0)
  const effectiveAdvance =
    form.submissionMode === "TEAM_EVENT_TEV" && rowAdvanceSum > 0
      ? rowAdvanceSum
      : Number(form.advanceClaimTotal) || 0
  const balanceToClaim = Number((totalExpenses - effectiveAdvance).toFixed(2))

  const handleSelectAdvance = (advId: string) => {
    const adv = advanceOptions.find((a) => a.id === advId)
    if (!adv) {
      setForm((f) => ({ ...f, advanceRequestId: "" }))
      return
    }
    if (adv.submissionMode === "TEAM_EVENT" && adv.participants.length > 0) {
      setForm((f) => ({
        ...f,
        advanceRequestId: adv.id,
        submissionMode: "TEAM_EVENT_TEV",
        eventName: adv.eventName,
        venue: adv.destination,
        eventDateFrom: adv.dateFrom,
        eventDateTo: adv.dateTo,
        personTeamLabel: `ALL BD TEAM (${adv.participants.length} Staff)`,
        advanceClaimTotal: adv.totalAmount,
        items: adv.participants.map((p) => ({
          expenseDate: adv.dateFrom,
          category: "MEAL_ALLOWANCE",
          description: `RM ${p.dailyRate} x ${p.daysCount} DAYS`,
          staffName: p.staffName,
          timeWindowNote: "",
          amount: p.amount,
          advanceDeductedAmount: p.amount,
        })),
      }))
    } else {
      setForm((f) => ({
        ...f,
        advanceRequestId: adv.id,
        eventName: adv.eventName,
        venue: adv.destination,
        eventDateFrom: adv.dateFrom,
        eventDateTo: adv.dateTo,
        advanceClaimTotal: adv.totalAmount,
      }))
    }
  }

  const openAmendForm = (c: ClaimRow) => {
    setEditingId(c.id)
    setPendingReceiptFiles([])
    setForm({
      companyEntity: c.companyEntity,
      submissionMode: c.submissionMode,
      advanceRequestId: c.advanceRequestId || "",
      department: c.department,
      personTeamLabel: c.personTeamLabel,
      eventName: c.eventName,
      venue: c.venue,
      eventDateFrom: c.eventDateFrom || today,
      eventDateTo: c.eventDateTo || today,
      advanceClaimTotal: c.advanceClaimTotal,
      remarks: c.remarks,
      items: c.items.map((i) => ({
        expenseDate: i.expenseDate || today,
        category: i.category,
        description: i.description,
        staffName: i.staffName,
        timeWindowNote: i.timeWindowNote,
        amount: i.amount,
        advanceDeductedAmount: i.advanceDeductedAmount,
      })),
    })
    setShowForm(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const res = await createOrResubmitBdClaim({
        id: editingId,
        ...form,
        advanceRequestId: form.advanceRequestId || null,
        advanceClaimTotal: effectiveAdvance,
      })
      if (!res.success || !res.id) {
        setToast(res.error || "Failed to submit claim.")
        return
      }

      // Upload any attached digital receipts right away
      for (const rf of pendingReceiptFiles) {
        const fd = new FormData()
        fd.append("claimId", res.id)
        fd.append("category", rf.isTng ? "TNG_STATEMENT" : "RECEIPT")
        fd.append("isTngStatement", rf.isTng ? "true" : "false")
        fd.append("file", rf.file)
        await fetch("/api/business-development/claims/receipts/upload", {
          method: "POST",
          body: fd,
        })
      }

      setShowForm(false)
      setPendingReceiptFiles([])
      setToast(`Claim ${res.referenceNo} submitted for BD Admin completeness check.`)
      router.refresh()
    })
  }

  const handleUploadExtraReceipt = async (claimId: string, files: FileList | null, isTng = false) => {
    if (!files || files.length === 0) return
    setUploadingClaimId(claimId)
    for (const file of Array.from(files)) {
      const fd = new FormData()
      fd.append("claimId", claimId)
      fd.append("category", isTng ? "TNG_STATEMENT" : "RECEIPT")
      fd.append("isTngStatement", isTng ? "true" : "false")
      fd.append("file", file)
      await fetch("/api/business-development/claims/receipts/upload", {
        method: "POST",
        body: fd,
      })
    }
    setUploadingClaimId(null)
    setToast("Digital receipt uploaded successfully.")
    router.refresh()
  }

  const handleAction = (claimId: string, action: "APPROVE" | "REJECT" | "RETURN_FOR_AMENDMENT") => {
    const remarks = actionNotes[claimId] || ""
    if ((action === "REJECT" || action === "RETURN_FOR_AMENDMENT") && !remarks.trim()) {
      setToast("Please enter remarks or a reason before returning or rejecting.")
      return
    }
    startTransition(async () => {
      const res = await actOnBdClaim({ claimId, action, remarks })
      if (res.success) {
        setToast(`Action (${action}) recorded successfully.`)
        router.refresh()
      } else {
        setToast(res.error || "Failed to update claim.")
      }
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

      {/* TNG & Digital Evidence Reminder */}
      <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <div>
          <p className="font-black">NO HARD COPY REQUIRED — Digital Receipts Only</p>
          <p className="mt-0.5">
            <strong>TNG STATEMENT REMINDER:</strong> Please highlight the relevant transactions clearly on your Touch &apos;n Go statement before uploading. BD Admin completeness checking is separate from approval authorities (HOD → HR → Accountant → DM/MD).
          </p>
        </div>
      </div>

      {/* Filters & Action */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setFilter("ALL")}
            className={`rounded-xl px-4 py-2 text-xs font-black ${
              filter === "ALL" ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            All Claims ({claims.length})
          </button>
          <button
            onClick={() => setFilter("ACTION_REQUIRED")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black ${
              filter === "ACTION_REQUIRED" ? "bg-amber-600 text-white" : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Pending My Review ({actionCount})
          </button>
          <button
            onClick={() => setFilter("MINE")}
            className={`rounded-xl px-4 py-2 text-xs font-black ${
              filter === "MINE" ? "bg-teal-600 text-white" : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            My Claims
          </button>
        </div>

        <button
          onClick={() => {
            setEditingId(undefined)
            setPendingReceiptFiles([])
            setShowForm(true)
          }}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-teal-500"
        >
          <Plus className="h-4 w-4" /> Submit Claim / TEV
        </button>
      </div>

      {/* Claims Cards */}
      <div className="space-y-4">
        {filtered.map((c) => {
          const meta = BD_CLAIM_STATUS_META[c.status] || { label: c.status, badgeClass: "bg-slate-100 text-slate-700" }
          const actionable = canActOn(c)
          const canAmend =
            c.status === "RETURNED_FOR_AMENDMENT" &&
            (c.requesterId === currentUser.id || currentUser.isSuperAdmin)

          return (
            <article key={c.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-black text-teal-700">{c.referenceNo}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-700">
                      {c.submissionMode === "TEAM_EVENT_TEV" ? "Team TEV Meal Claim" : "Staff Expense Claim"}
                    </span>
                    {c.advanceReferenceNo && (
                      <span className="rounded-md bg-cyan-50 px-2 py-0.5 font-mono text-[10px] font-black text-cyan-800">
                        Linked: {c.advanceReferenceNo}
                      </span>
                    )}
                  </div>

                  <h3 className="mt-1.5 text-lg font-black text-slate-950">
                    {c.eventName || "Expense Claim"} {c.venue ? `— ${c.venue}` : ""}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Requestor: <strong className="text-slate-800">{c.requesterName}</strong> ({c.department}) · Team/Person: {c.personTeamLabel} · Submitted: {c.submittedAt}
                  </p>
                  {c.amendmentNotes && c.status === "RETURNED_FOR_AMENDMENT" && (
                    <p className="mt-1.5 rounded-xl bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800">
                      Amendment Notes: {c.amendmentNotes}
                    </p>
                  )}
                </div>

                {/* Reconciliation Summary */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-right">
                    <p className="text-[10px] font-black uppercase text-slate-400">Total / Advance / Balance</p>
                    <p className="text-xs font-bold text-slate-700">
                      RM {c.totalExpenses.toFixed(2)} − RM {c.advanceClaimTotal.toFixed(2)} ={" "}
                      <span className="text-base font-black text-emerald-700">RM {c.balanceToClaim.toFixed(2)}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/business-development/claims/${c.id}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-black text-slate-800 hover:bg-slate-50"
                    >
                      <FileText className="h-3.5 w-3.5 text-teal-600" /> Preview PDF
                    </a>
                    <a
                      href={`/api/business-development/claims/${c.id}/pdf?download=1`}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white hover:bg-teal-600"
                    >
                      <Download className="h-3.5 w-3.5" /> Landscape PDF
                    </a>
                    {canAmend && (
                      <button
                        onClick={() => openAmendForm(c)}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-black text-white"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Edit &amp; Resubmit
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Digital Receipts Strip */}
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                <span className="inline-flex items-center gap-1 text-[11px] font-black uppercase text-slate-500">
                  <Paperclip className="h-3.5 w-3.5" /> Digital Receipts ({c.receipts.length}):
                </span>
                {c.receipts.map((r) => (
                  <a
                    key={r.id}
                    href={`/api/business-development/claims/receipts/${r.id}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold hover:underline ${
                      r.isTngStatement
                        ? "border-amber-300 bg-amber-50 text-amber-900"
                        : "border-slate-200 bg-slate-50 text-slate-700"
                    }`}
                  >
                    <ExternalLink className="h-3 w-3" /> {r.fileName}
                  </a>
                ))}
                <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-dashed border-teal-400 bg-teal-50/50 px-2.5 py-1 text-[11px] font-black text-teal-800 hover:bg-teal-50">
                  {uploadingClaimId === c.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Upload className="h-3 w-3" />
                  )}
                  + Upload Receipt
                  <input
                    type="file"
                    multiple
                    accept=".pdf,image/*"
                    className="hidden"
                    onChange={(e) => handleUploadExtraReceipt(c.id, e.target.files, false)}
                  />
                </label>
              </div>

              {/* 6-Stage Governed Pipeline */}
              <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[10px] font-black">
                <StagePill label="1. Admin Check" done={Boolean(c.adminCheckedAt)} active={c.status === "PENDING_ADMIN_CHECK"} by={c.adminCheckerName} />
                <span>→</span>
                <StagePill label="2. HOD" done={Boolean(c.hodApprovedAt)} active={c.status === "PENDING_HOD"} by={c.hodApproverName} />
                <span>→</span>
                <StagePill label="3. HR Review" done={Boolean(c.hrReviewedAt)} active={c.status === "PENDING_HR"} by={c.hrReviewerName} />
                <span>→</span>
                <StagePill label="4. Accountant" done={Boolean(c.accountantApprovedAt)} active={c.status === "PENDING_ACCOUNTANT"} by={c.accountantName} />
                <span>→</span>
                <StagePill label="5. DM / MD Final" done={Boolean(c.mdApprovedAt)} active={c.status === "PENDING_MD"} by={c.mdApproverName} />
              </div>

              {/* Action Bar */}
              {actionable && (
                <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/50 p-3.5 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={actionNotes[c.id] || ""}
                    onChange={(e) => setActionNotes((n) => ({ ...n, [c.id]: e.target.value }))}
                    placeholder="Review / approval remarks or amendment reason..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-teal-500"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => handleAction(c.id, "APPROVE")}
                      disabled={isPending}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {c.status === "PENDING_ADMIN_CHECK"
                        ? "Mark Complete & Route to HOD"
                        : c.status === "PENDING_MD"
                          ? "Final Approve & File PDF"
                          : "Approve & Sign"}
                    </button>
                    <button
                      onClick={() => handleAction(c.id, "RETURN_FOR_AMENDMENT")}
                      disabled={isPending}
                      className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-black text-white"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Return
                    </button>
                    <button
                      onClick={() => handleAction(c.id, "REJECT")}
                      disabled={isPending}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-black text-white"
                    >
                      <XCircle className="h-3.5 w-3.5" /> Reject
                    </button>
                  </div>
                </div>
              )}
            </article>
          )
        })}

        {filtered.length === 0 && (
          <div className="rounded-3xl border border-dashed border-slate-200 bg-white p-12 text-center text-sm font-bold text-slate-500">
            No Claim / TEV records found in this view.
          </div>
        )}
      </div>

      {/* Claim / TEV Submission Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSubmit}
            className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-950">
                  {editingId ? "Amend & Resubmit Claim / TEV" : "Submit Staff Claim / TEV"}
                </h3>
                <p className="text-xs text-slate-500">
                  Auto-calculates totals, reconciles against prior Advance, and routes digitally.
                </p>
              </div>
              <button type="button" onClick={() => setShowForm(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, submissionMode: "INDIVIDUAL" }))}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black ${
                    form.submissionMode === "INDIVIDUAL" ? "bg-white text-slate-950 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <User className="h-3.5 w-3.5" /> Individual Expense Claim
                </button>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, submissionMode: "TEAM_EVENT_TEV" }))}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black ${
                    form.submissionMode === "TEAM_EVENT_TEV" ? "bg-white text-teal-800 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <Users className="h-3.5 w-3.5" /> Team Event TEV (e.g. MATEC)
                </button>
              </div>

              <select
                value={form.companyEntity}
                onChange={(e) => setForm((f) => ({ ...f, companyEntity: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-black"
              >
                <option value="BOMSB">BUBBLES O2 MARKETING SDN BHD</option>
                <option value="BOSB">BUBBLES O2 SDN. BHD.</option>
              </select>
            </div>

            {/* Link Approved Advance for Auto-Reconciliation */}
            <div className="mt-4 rounded-2xl border border-cyan-200 bg-cyan-50/50 p-3.5">
              <label className="mb-1 block text-xs font-black text-cyan-950">
                Link Approved Advance Request (Auto-Reconcile Advance Claim Total)
              </label>
              <select
                value={form.advanceRequestId}
                onChange={(e) => handleSelectAdvance(e.target.value)}
                className="w-full rounded-xl border border-cyan-200 bg-white px-3 py-2 text-xs font-bold text-slate-800"
              >
                <option value="">-- No Prior Advance / Enter Advance Amount Manually --</option>
                {advanceOptions.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.referenceNo} — {a.eventName} (RM {a.totalAmount.toFixed(2)})
                  </option>
                ))}
              </select>
            </div>

            {/* Header Metadata */}
            <div className="mt-4 grid gap-3 sm:grid-cols-4">
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Event / Claim Title</label>
                <input
                  value={form.eventName}
                  onChange={(e) => setForm((f) => ({ ...f, eventName: e.target.value }))}
                  placeholder="e.g. MATEC 2026 / Outstation"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Venue / Location</label>
                <input
                  value={form.venue}
                  onChange={(e) => setForm((f) => ({ ...f, venue: e.target.value }))}
                  placeholder="e.g. Stadium Bukit Jalil"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Date From</label>
                <input
                  type="date"
                  value={form.eventDateFrom}
                  onChange={(e) => setForm((f) => ({ ...f, eventDateFrom: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Date To</label>
                <input
                  type="date"
                  value={form.eventDateTo}
                  onChange={(e) => setForm((f) => ({ ...f, eventDateTo: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            {/* Expense Rows */}
            <div className="mt-4">
              <div className="mb-2 flex items-center justify-between">
                <label className="text-xs font-black text-slate-800">
                  {form.submissionMode === "TEAM_EVENT_TEV"
                    ? "Team Meal Allowance Breakdown (TEV)"
                    : "Itemised Expenses (Date | Category | Description | Amount)"}
                </label>
                <button
                  type="button"
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      items: [
                        ...f.items,
                        {
                          expenseDate: f.eventDateFrom || today,
                          category: "MEAL_ALLOWANCE",
                          description: "",
                          staffName: "",
                          timeWindowNote: "",
                          amount: 0,
                          advanceDeductedAmount: 0,
                        },
                      ],
                    }))
                  }
                  className="rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-black text-white"
                >
                  + Add Row
                </button>
              </div>

              <div className="space-y-2">
                {form.items.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-1.5 rounded-xl border border-slate-100 bg-slate-50 p-2">
                    {form.submissionMode === "TEAM_EVENT_TEV" ? (
                      <>
                        <input
                          placeholder="Staff Name"
                          value={row.staffName}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((x, i) => (i === idx ? { ...x, staffName: e.target.value } : x)),
                            }))
                          }
                          className="col-span-3 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
                        />
                        <input
                          placeholder="Details / Time Window"
                          value={row.description}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)),
                            }))
                          }
                          className="col-span-4 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder="Meal RM"
                          value={row.amount || ""}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((x, i) => (i === idx ? { ...x, amount: Number(e.target.value) } : x)),
                            }))
                          }
                          className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-bold"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder="Advance RM"
                          value={row.advanceDeductedAmount || ""}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((x, i) =>
                                i === idx ? { ...x, advanceDeductedAmount: Number(e.target.value) } : x,
                              ),
                            }))
                          }
                          className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-bold"
                        />
                      </>
                    ) : (
                      <>
                        <input
                          type="date"
                          value={row.expenseDate}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((x, i) => (i === idx ? { ...x, expenseDate: e.target.value } : x)),
                            }))
                          }
                          className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-bold"
                        />
                        <select
                          value={row.category}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((x, i) => (i === idx ? { ...x, category: e.target.value } : x)),
                            }))
                          }
                          className="col-span-3 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs font-bold"
                        >
                          {BD_CLAIM_CATEGORIES.map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.label}
                            </option>
                          ))}
                        </select>
                        <input
                          placeholder="Description (e.g. Toll Plus KL-Pedas)"
                          value={row.description}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)),
                            }))
                          }
                          className="col-span-4 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min={0}
                          placeholder="Amount RM"
                          value={row.amount || ""}
                          onChange={(e) =>
                            setForm((f) => ({
                              ...f,
                              items: f.items.map((x, i) => (i === idx ? { ...x, amount: Number(e.target.value) } : x)),
                            }))
                          }
                          className="col-span-2 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-bold"
                        />
                      </>
                    )}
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

            {/* Digital Receipts Dropzone */}
            <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-xs font-black text-slate-900">Upload Digital Receipts &amp; Highlighted TNG Statements</p>
                  <p className="text-[11px] text-amber-800">
                    TNG Statement: Please highlight the relevant transactions clearly before uploading.
                  </p>
                </div>
                <div className="flex gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2 text-xs font-black text-white">
                    <Upload className="h-3.5 w-3.5" /> Add Receipt(s)
                    <input
                      type="file"
                      multiple
                      accept=".pdf,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || [])
                        setPendingReceiptFiles((prev) => [
                          ...prev,
                          ...files.map((file) => ({ file, isTng: false })),
                        ])
                      }}
                    />
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-slate-950">
                    <Upload className="h-3.5 w-3.5" /> Add TNG Statement
                    <input
                      type="file"
                      multiple
                      accept=".pdf,image/*"
                      className="hidden"
                      onChange={(e) => {
                        const files = Array.from(e.target.files || [])
                        setPendingReceiptFiles((prev) => [
                          ...prev,
                          ...files.map((file) => ({ file, isTng: true })),
                        ])
                      }}
                    />
                  </label>
                </div>
              </div>
              {pendingReceiptFiles.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {pendingReceiptFiles.map((rf, i) => (
                    <span key={i} className="inline-flex items-center gap-1 rounded-lg bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 border border-slate-200">
                      {rf.isTng ? "[TNG]" : "[Receipt]"} {rf.file.name}
                      <button
                        type="button"
                        onClick={() => setPendingReceiptFiles((p) => p.filter((_, idx) => idx !== i))}
                        className="text-rose-500"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Advance Reconciliation Summary */}
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-[10px] font-black uppercase text-slate-500">Total Expenses</p>
                <p className="mt-1 text-xl font-black text-slate-950">RM {totalExpenses.toFixed(2)}</p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3">
                <label className="block text-[10px] font-black uppercase text-slate-500">
                  Advance Claim Total (RM)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={effectiveAdvance || ""}
                  onChange={(e) => setForm((f) => ({ ...f, advanceClaimTotal: Number(e.target.value) }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-base font-black text-slate-900"
                />
              </div>
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-[10px] font-black uppercase text-emerald-700">Balance to be Claimed</p>
                <p className="mt-1 text-xl font-black text-emerald-800">RM {balanceToClaim.toFixed(2)}</p>
              </div>
            </div>

            <div className="mt-4">
              <label className="mb-1 block text-[11px] font-black text-slate-600">Special Remarks / Time Notes</label>
              <textarea
                rows={2}
                value={form.remarks}
                onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
                placeholder="e.g. 27/11 - EN HAFIZ (9:00 AM - 12:30 PM)..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowForm(false)}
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
                {editingId ? "Resubmit Claim" : "Submit Claim / TEV"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}

function StagePill({
  label,
  done,
  active,
  by,
}: {
  label: string
  done: boolean
  active: boolean
  by: string | null
}) {
  return (
    <span
      className={`rounded-lg px-2 py-1 ${
        done
          ? "bg-emerald-50 text-emerald-800"
          : active
            ? "bg-amber-100 text-amber-900 ring-1 ring-amber-300"
            : "bg-slate-100 text-slate-400"
      }`}
    >
      {label} {by ? `(${by})` : ""}
    </span>
  )
}
