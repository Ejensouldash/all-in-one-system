"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Plus,
  Users,
  User,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  RotateCcw,
  FileText,
  Download,
  Loader2,
  X,
  Trash2,
  Clock,
} from "lucide-react"
import { BD_ADVANCE_STATUS_META } from "@/lib/business-development/constants"
import {
  actOnBdAdvance,
  createOrResubmitBdAdvance,
} from "@/app/actions/business-development"

type AdvanceRow = {
  id: string
  referenceNo: string
  companyEntity: string
  submissionMode: "INDIVIDUAL" | "TEAM_EVENT"
  requesterId: string
  requesterName: string
  staffNo: string
  icNo: string
  phone: string
  position: string
  department: string
  eventName: string
  destination: string
  activityDateFrom: string
  activityDateTo: string
  personLabel: string
  accommodationAmount: number
  mealAllowanceTotal: number
  tollParkingAmount: number
  petrolDieselAmount: number
  sampleAllocationAmount: number
  otherAmount: number
  totalAmount: number
  requiresCooApproval: boolean
  remarks: string
  status: string
  rejectionReason: string | null
  amendmentNotes: string | null
  hodApproverName: string | null
  hodApprovedAt: string | null
  cooApproverName: string | null
  cooApprovedAt: string | null
  financeProcessorName: string | null
  financeProcessedAt: string | null
  customerId: string | null
  customerName: string | null
  submittedAt: string
  participants: Array<{
    id: string
    staffName: string
    dailyRate: number
    daysCount: number
    amount: number
    remarks: string
  }>
  approvalLogs: Array<{
    id: string
    stage: string
    action: string
    actorName: string
    remarks: string | null
    createdAt: string
  }>
}

type CurrentUserInfo = {
  id: string
  name: string
  department: string
  hasSignature: boolean
  isHod: boolean
  isCoo: boolean
  isFinance: boolean
  isAdmin: boolean
  isSuperAdmin: boolean
}

export function BdAdvancesClient({
  advances,
  customers,
  currentUser,
}: {
  advances: AdvanceRow[]
  customers: Array<{ id: string; customerCode: string; legalName: string }>
  currentUser: CurrentUserInfo
}) {
  const router = useRouter()
  const [filter, setFilter] = useState<"ALL" | "ACTION_REQUIRED" | "MINE">("ALL")
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState<string | undefined>(undefined)
  const [actionNotes, setActionNotes] = useState<Record<string, string>>({})
  const [isPending, startTransition] = useTransition()
  const [toast, setToast] = useState<string | null>(null)

  const today = new Date().toISOString().slice(0, 10)
  const [form, setForm] = useState({
    companyEntity: "BOMSB",
    submissionMode: "INDIVIDUAL" as "INDIVIDUAL" | "TEAM_EVENT",
    staffNo: "",
    icNo: "",
    phone: "",
    position: "BUSINESS DEVELOPMENT",
    department: currentUser.department || "BUSINESS DEVELOPMENT",
    eventName: "",
    destination: "",
    activityDateFrom: today,
    activityDateTo: today,
    personLabel: "",
    accommodationAmount: 0,
    mealAllowanceTotal: 0,
    tollParkingAmount: 0,
    petrolDieselAmount: 0,
    sampleAllocationAmount: 0,
    otherAmount: 0,
    remarks: "",
    customerId: "",
    participants: [
      { staffName: "", dailyRate: 50, daysCount: 3, remarks: "" },
    ],
  })

  const canActOn = (a: AdvanceRow) =>
    (a.status === "PENDING_HOD" && currentUser.isHod) ||
    (a.status === "PENDING_COO" && currentUser.isCoo) ||
    (a.status === "PENDING_FINANCE" && currentUser.isFinance)

  const filtered = advances.filter((a) => {
    if (filter === "ACTION_REQUIRED") return canActOn(a)
    if (filter === "MINE") return a.requesterId === currentUser.id
    return true
  })

  const actionCount = advances.filter(canActOn).length

  const computedMealTotal =
    form.submissionMode === "TEAM_EVENT"
      ? form.participants.reduce(
          (sum, p) => sum + (Number(p.dailyRate) || 0) * (Number(p.daysCount) || 0),
          0,
        )
      : Number(form.mealAllowanceTotal) || 0

  const computedTotal =
    (Number(form.accommodationAmount) || 0) +
    computedMealTotal +
    (Number(form.tollParkingAmount) || 0) +
    (Number(form.petrolDieselAmount) || 0) +
    (Number(form.sampleAllocationAmount) || 0) +
    (Number(form.otherAmount) || 0)

  const openNewForm = () => {
    setEditingId(undefined)
    setForm({
      companyEntity: "BOMSB",
      submissionMode: "INDIVIDUAL",
      staffNo: "",
      icNo: "",
      phone: "",
      position: "BUSINESS DEVELOPMENT",
      department: currentUser.department || "BUSINESS DEVELOPMENT",
      eventName: "",
      destination: "",
      activityDateFrom: today,
      activityDateTo: today,
      personLabel: "",
      accommodationAmount: 0,
      mealAllowanceTotal: 0,
      tollParkingAmount: 0,
      petrolDieselAmount: 0,
      sampleAllocationAmount: 0,
      otherAmount: 0,
      remarks: "",
      customerId: "",
      participants: [{ staffName: "", dailyRate: 50, daysCount: 3, remarks: "" }],
    })
    setShowForm(true)
  }

  const openAmendForm = (a: AdvanceRow) => {
    setEditingId(a.id)
    setForm({
      companyEntity: a.companyEntity,
      submissionMode: a.submissionMode,
      staffNo: a.staffNo,
      icNo: a.icNo,
      phone: a.phone,
      position: a.position,
      department: a.department,
      eventName: a.eventName,
      destination: a.destination,
      activityDateFrom: a.activityDateFrom,
      activityDateTo: a.activityDateTo,
      personLabel: a.personLabel,
      accommodationAmount: a.accommodationAmount,
      mealAllowanceTotal: a.mealAllowanceTotal,
      tollParkingAmount: a.tollParkingAmount,
      petrolDieselAmount: a.petrolDieselAmount,
      sampleAllocationAmount: a.sampleAllocationAmount,
      otherAmount: a.otherAmount,
      remarks: a.remarks,
      customerId: a.customerId || "",
      participants:
        a.participants.length > 0
          ? a.participants.map((p) => ({
              staffName: p.staffName,
              dailyRate: p.dailyRate,
              daysCount: p.daysCount,
              remarks: p.remarks,
            }))
          : [{ staffName: "", dailyRate: 50, daysCount: 3, remarks: "" }],
    })
    setShowForm(true)
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    startTransition(async () => {
      const res = await createOrResubmitBdAdvance({
        id: editingId,
        ...form,
        mealAllowanceTotal: computedMealTotal,
        customerId: form.customerId || null,
      })
      if (res.success) {
        setShowForm(false)
        setToast(`Advance Request ${res.referenceNo} berjaya dihantar untuk kelulusan HOD.`)
        router.refresh()
      } else {
        setToast(res.error || "Gagal menghantar Advance Request.")
      }
    })
  }

  const handleAction = (advanceId: string, action: "APPROVE" | "REJECT" | "RETURN_FOR_AMENDMENT") => {
    const remarks = actionNotes[advanceId] || ""
    if ((action === "REJECT" || action === "RETURN_FOR_AMENDMENT") && !remarks.trim()) {
      setToast("Sila isi ruangan catatan/sebab sebelum Reject atau Return for Amendment.")
      return
    }
    startTransition(async () => {
      const res = await actOnBdAdvance({ advanceId, action, remarks })
      if (res.success) {
        setToast(`Tindakan ${action} berjaya direkodkan.`)
        router.refresh()
      } else {
        setToast(res.error || "Gagal mengemas kini status.")
      }
    })
  }

  return (
    <div className="space-y-6">
      {toast && (
        <div className="flex items-center justify-between rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs font-bold text-teal-900">
          <span>{toast}</span>
          <button onClick={() => setToast(null)} className="underline">Tutup</button>
        </div>
      )}

      {!currentUser.hasSignature && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">
          Tip: Anda belum menetapkan tandatangan digital (`User Signature`). Tetapkan dalam menu <strong>Users</strong> supaya tandatangan anda dicop automatik pada PDF Advance.
        </div>
      )}

      {/* Filter & New Button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => setFilter("ALL")}
            className={`rounded-xl px-4 py-2 text-xs font-black ${
              filter === "ALL" ? "bg-slate-950 text-white" : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            All Advances ({advances.length})
          </button>
          <button
            onClick={() => setFilter("ACTION_REQUIRED")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black ${
              filter === "ACTION_REQUIRED" ? "bg-amber-600 text-white" : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Pending My Approval ({actionCount})
          </button>
          <button
            onClick={() => setFilter("MINE")}
            className={`rounded-xl px-4 py-2 text-xs font-black ${
              filter === "MINE" ? "bg-teal-600 text-white" : "border border-slate-200 bg-white text-slate-600"
            }`}
          >
            My Submissions
          </button>
        </div>

        <button
          onClick={openNewForm}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-2.5 text-xs font-black text-white shadow-sm hover:bg-teal-500"
        >
          <Plus className="h-4 w-4" /> New Advance Request
        </button>
      </div>

      {/* Advance Cards List */}
      <div className="space-y-4">
        {filtered.map((a) => {
          const meta = BD_ADVANCE_STATUS_META[a.status] || { label: a.status, badgeClass: "bg-slate-100 text-slate-700" }
          const actionable = canActOn(a)
          const canAmend =
            a.status === "RETURNED_FOR_AMENDMENT" &&
            (a.requesterId === currentUser.id || currentUser.isSuperAdmin)

          return (
            <article key={a.id} className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-black text-teal-700">{a.referenceNo}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-700">
                      {a.submissionMode === "TEAM_EVENT" ? "Team / Event Batch" : "Individual"}
                    </span>
                    {a.requiresCooApproval && (
                      <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-black text-purple-800">
                        COO Approval Required (Sample RM {a.sampleAllocationAmount.toFixed(2)})
                      </span>
                    )}
                  </div>

                  <h3 className="mt-1.5 text-lg font-black text-slate-950">
                    {a.eventName ? `${a.eventName} — ` : ""}
                    {a.destination}
                  </h3>
                  <p className="text-xs text-slate-500">
                    By <strong className="text-slate-800">{a.requesterName}</strong> ({a.department}) · Period:{" "}
                    <strong>{a.activityDateFrom}</strong> to <strong>{a.activityDateTo}</strong> · Entity: {a.companyEntity}
                  </p>
                  {a.remarks && <p className="mt-1 text-xs text-slate-600">Remarks: {a.remarks}</p>}
                  {a.amendmentNotes && a.status === "RETURNED_FOR_AMENDMENT" && (
                    <p className="mt-1.5 rounded-xl bg-blue-50 px-3 py-2 text-xs font-bold text-blue-800">
                      Amendment Requested: {a.amendmentNotes}
                    </p>
                  )}
                  {a.rejectionReason && a.status === "REJECTED" && (
                    <p className="mt-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-800">
                      Rejected Reason: {a.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="flex flex-col items-start gap-2 lg:items-end">
                  <p className="text-2xl font-black text-slate-950">
                    RM {a.totalAmount.toLocaleString("en-MY", { minimumFractionDigits: 2 })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a
                      href={`/api/business-development/advances/${a.id}/pdf`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-black text-slate-800 hover:bg-slate-50"
                    >
                      <FileText className="h-3.5 w-3.5 text-teal-600" /> Preview PDF
                    </a>
                    <a
                      href={`/api/business-development/advances/${a.id}/pdf?download=1`}
                      className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-black text-white hover:bg-teal-600"
                    >
                      <Download className="h-3.5 w-3.5" /> Download A4 PDF
                    </a>
                    {canAmend && (
                      <button
                        onClick={() => openAmendForm(a)}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-1.5 text-xs font-black text-white hover:bg-blue-500"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Edit &amp; Resubmit
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Expense Chips + Route Stepper */}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-[11px] font-bold text-slate-600">
                {a.mealAllowanceTotal > 0 && (
                  <span className="rounded-lg bg-slate-50 px-2.5 py-1">
                    Meal: RM {a.mealAllowanceTotal.toFixed(2)} {a.participants.length > 0 ? `(${a.participants.length} staff)` : ""}
                  </span>
                )}
                {a.accommodationAmount > 0 && <span className="rounded-lg bg-slate-50 px-2.5 py-1">Accommodation: RM {a.accommodationAmount.toFixed(2)}</span>}
                {a.tollParkingAmount > 0 && <span className="rounded-lg bg-slate-50 px-2.5 py-1">Toll/Parking: RM {a.tollParkingAmount.toFixed(2)}</span>}
                {a.petrolDieselAmount > 0 && <span className="rounded-lg bg-slate-50 px-2.5 py-1">Petrol/Diesel: RM {a.petrolDieselAmount.toFixed(2)}</span>}
                {a.sampleAllocationAmount > 0 && (
                  <span className="rounded-lg bg-purple-50 px-2.5 py-1 text-purple-800">
                    Sample Purchase: RM {a.sampleAllocationAmount.toFixed(2)}
                  </span>
                )}
                {a.otherAmount > 0 && <span className="rounded-lg bg-slate-50 px-2.5 py-1">Others: RM {a.otherAmount.toFixed(2)}</span>}
              </div>

              {/* Route Progress Badges */}
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-emerald-800">
                  1. Submitted ({a.submittedAt})
                </span>
                <span>→</span>
                <span className={`rounded-lg px-2.5 py-1 ${a.hodApprovedAt ? "bg-emerald-50 text-emerald-800" : a.status === "PENDING_HOD" ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-400"}`}>
                  2. HOD {a.hodApproverName ? `(${a.hodApproverName})` : ""}
                </span>
                {a.requiresCooApproval && (
                  <>
                    <span>→</span>
                    <span className={`rounded-lg px-2.5 py-1 ${a.cooApprovedAt ? "bg-emerald-50 text-emerald-800" : a.status === "PENDING_COO" ? "bg-purple-100 text-purple-900" : "bg-slate-100 text-slate-400"}`}>
                      3. COO {a.cooApproverName ? `(${a.cooApproverName})` : "(Dr. Norhazana)"}
                    </span>
                  </>
                )}
                <span>→</span>
                <span className={`rounded-lg px-2.5 py-1 ${a.financeProcessedAt ? "bg-emerald-50 text-emerald-800" : a.status === "PENDING_FINANCE" ? "bg-cyan-100 text-cyan-900" : "bg-slate-100 text-slate-400"}`}>
                  {a.requiresCooApproval ? "4." : "3."} Finance {a.financeProcessorName ? `(${a.financeProcessorName})` : ""}
                </span>
              </div>

              {/* Approver Action Bar */}
              {actionable && (
                <div className="mt-4 flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/50 p-3.5 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={actionNotes[a.id] || ""}
                    onChange={(e) => setActionNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                    placeholder="Catatan kelulusan / sebab pindaan atau penolakan..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-teal-500"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      onClick={() => handleAction(a.id, "APPROVE")}
                      disabled={isPending}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-500"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {a.status === "PENDING_FINANCE" ? "Process & File PDF" : "Approve & Sign"}
                    </button>
                    <button
                      onClick={() => handleAction(a.id, "RETURN_FOR_AMENDMENT")}
                      disabled={isPending}
                      className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-black text-white hover:bg-blue-500"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Return
                    </button>
                    <button
                      onClick={() => handleAction(a.id, "REJECT")}
                      disabled={isPending}
                      className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-black text-white hover:bg-rose-500"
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
            Tiada rekod Advance Request dalam paparan ini.
          </div>
        )}
      </div>

      {/* Create / Resubmit Modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSubmit}
            className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl bg-white p-6 shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-lg font-black text-slate-950">
                  {editingId ? "Amend & Resubmit Advance Request" : "New Advance Request Form"}
                </h3>
                <p className="text-xs text-slate-500">
                  Auto-fills requestor ({currentUser.name}) &amp; generates official A4 Portrait PDF.
                </p>
              </div>
              <button type="button" onClick={() => setShowForm(false)}>
                <X className="h-5 w-5 text-slate-400" />
              </button>
            </div>

            {/* Mode & Entity Switcher */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, submissionMode: "INDIVIDUAL" }))}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black ${
                    form.submissionMode === "INDIVIDUAL" ? "bg-white text-slate-950 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <User className="h-3.5 w-3.5" /> Individual Self-Submit
                </button>
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, submissionMode: "TEAM_EVENT" }))}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-black ${
                    form.submissionMode === "TEAM_EVENT" ? "bg-white text-teal-800 shadow-xs" : "text-slate-600"
                  }`}
                >
                  <Users className="h-3.5 w-3.5" /> Team / Event Batch (e.g. MATEC)
                </button>
              </div>

              <select
                value={form.companyEntity}
                onChange={(e) => setForm((f) => ({ ...f, companyEntity: e.target.value }))}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-black text-slate-800"
              >
                <option value="BOMSB">BUBBLES O2 MARKETING SDN BHD</option>
                <option value="BOSB">BUBBLES O2 SDN. BHD.</option>
              </select>
            </div>

            {/* Staff Details */}
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Staff No.</label>
                <input
                  value={form.staffNo}
                  onChange={(e) => setForm((f) => ({ ...f, staffNo: e.target.value }))}
                  placeholder="e.g. BOMSB173"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">NRIC / IC No.</label>
                <input
                  value={form.icNo}
                  onChange={(e) => setForm((f) => ({ ...f, icNo: e.target.value }))}
                  placeholder="XXXXXX-XX-XXXX"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Phone Number</label>
                <input
                  value={form.phone}
                  onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                  placeholder="01X-XXXXXXX"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Event / Activity Name</label>
                <input
                  value={form.eventName}
                  onChange={(e) => setForm((f) => ({ ...f, eventName: e.target.value }))}
                  placeholder="e.g. EVENT MATEC 2026"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-[11px] font-black text-slate-600">Destination / Venue *</label>
                <input
                  required
                  value={form.destination}
                  onChange={(e) => setForm((f) => ({ ...f, destination: e.target.value }))}
                  placeholder="e.g. Stadium Bukit Jalil / Client Visit Penang"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Date From *</label>
                <input
                  type="date"
                  required
                  value={form.activityDateFrom}
                  onChange={(e) => setForm((f) => ({ ...f, activityDateFrom: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Date To *</label>
                <input
                  type="date"
                  required
                  value={form.activityDateTo}
                  onChange={(e) => setForm((f) => ({ ...f, activityDateTo: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Link Customer (Optional)</label>
                <select
                  value={form.customerId}
                  onChange={(e) => setForm((f) => ({ ...f, customerId: e.target.value }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                >
                  <option value="">-- None / General BD Event --</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.legalName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Team Meal Allowance Rows */}
            {form.submissionMode === "TEAM_EVENT" && (
              <div className="mt-4 rounded-2xl border border-teal-200 bg-teal-50/40 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <label className="text-xs font-black text-teal-950">
                    Team Meal Allowance Breakdown (RM Rate × Days)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((f) => ({
                        ...f,
                        participants: [
                          ...f.participants,
                          { staffName: "", dailyRate: 50, daysCount: 3, remarks: "" },
                        ],
                      }))
                    }
                    className="rounded-lg bg-teal-600 px-2.5 py-1 text-[11px] font-black text-white"
                  >
                    + Add Staff
                  </button>
                </div>
                <div className="space-y-2">
                  {form.participants.map((p, idx) => (
                    <div key={idx} className="grid grid-cols-12 items-center gap-2">
                      <input
                        placeholder="Staff Name (e.g. EN. AZMAN)"
                        value={p.staffName}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            participants: f.participants.map((x, i) =>
                              i === idx ? { ...x, staffName: e.target.value } : x,
                            ),
                          }))
                        }
                        className="col-span-5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        placeholder="RM/Day"
                        value={p.dailyRate}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            participants: f.participants.map((x, i) =>
                              i === idx ? { ...x, dailyRate: Number(e.target.value) } : x,
                            ),
                          }))
                        }
                        className="col-span-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-bold"
                      />
                      <input
                        type="number"
                        min={0}
                        step="0.5"
                        placeholder="Days"
                        value={p.daysCount}
                        onChange={(e) =>
                          setForm((f) => ({
                            ...f,
                            participants: f.participants.map((x, i) =>
                              i === idx ? { ...x, daysCount: Number(e.target.value) } : x,
                            ),
                          }))
                        }
                        className="col-span-2 rounded-xl border border-slate-200 bg-white px-2 py-1.5 text-right text-xs font-bold"
                      />
                      <div className="col-span-2 text-right text-xs font-black text-slate-800">
                        RM {((Number(p.dailyRate) || 0) * (Number(p.daysCount) || 0)).toFixed(2)}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            participants: f.participants.filter((_, i) => i !== idx),
                          }))
                        }
                        className="col-span-1 text-rose-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Expense Allocations */}
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {form.submissionMode === "INDIVIDUAL" && (
                <div>
                  <label className="mb-1 block text-[11px] font-black text-slate-600">Meal Allowance (RM)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={form.mealAllowanceTotal || ""}
                    onChange={(e) => setForm((f) => ({ ...f, mealAllowanceTotal: Number(e.target.value) }))}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Accommodation (RM)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.accommodationAmount || ""}
                  onChange={(e) => setForm((f) => ({ ...f, accommodationAmount: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Toll / Parking (RM)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.tollParkingAmount || ""}
                  onChange={(e) => setForm((f) => ({ ...f, tollParkingAmount: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Petrol / Diesel (RM)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.petrolDieselAmount || ""}
                  onChange={(e) => setForm((f) => ({ ...f, petrolDieselAmount: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-purple-700">
                  Sample Purchase Allocation (RM)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.sampleAllocationAmount || ""}
                  onChange={(e) => setForm((f) => ({ ...f, sampleAllocationAmount: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-purple-200 bg-purple-50/40 px-3 py-2 text-xs font-bold"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-black text-slate-600">Other Allocation (RM)</label>
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={form.otherAmount || ""}
                  onChange={(e) => setForm((f) => ({ ...f, otherAmount: Number(e.target.value) }))}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold"
                />
              </div>
            </div>

            {form.sampleAllocationAmount > 0 && (
              <div className="mt-3 flex items-center gap-2 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2.5 text-xs font-bold text-purple-900">
                <ShieldAlert className="h-4 w-4 shrink-0 text-purple-600" />
                Sample Purchase Allocation dikesan — laluan akan melibatkan kelulusan COO (Dr. Norhazana) selepas HOD.
              </div>
            )}

            <div className="mt-4">
              <label className="mb-1 block text-[11px] font-black text-slate-600">Remarks / Justification</label>
              <textarea
                rows={2}
                value={form.remarks}
                onChange={(e) => setForm((f) => ({ ...f, remarks: e.target.value }))}
                placeholder="Justifikasi permohonan pendahuluan..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
              />
            </div>

            <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
              <div>
                <p className="text-[11px] font-bold uppercase text-slate-500">Total Requested Advance</p>
                <p className="text-2xl font-black text-teal-700">
                  RM {computedTotal.toLocaleString("en-MY", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="flex gap-2">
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
                  {editingId ? "Resubmit Advance" : "Submit Advance Request"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
