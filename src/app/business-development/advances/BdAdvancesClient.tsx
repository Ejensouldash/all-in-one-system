"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  Check,
  CheckCircle2,
  Download,
  FileText,
  History,
  Loader2,
  Paperclip,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react"
import { bdAdvanceStages, describeBdStatus } from "@/lib/business-development/constants"
import { actOnBdAdvance, createOrResubmitBdAdvance } from "@/app/actions/business-development"
import {
  bdInputClass,
  bdPrimaryButtonClass,
  bdSecondaryButtonClass,
  Field,
  FormDialog,
  formatRm,
  NoticeBar,
  RequestToolbar,
  type ApprovalAction,
  type BdNotice,
  type RequestLog,
  type RequestTab,
} from "@/components/business-development/request-ui"
import { BdReceiptStrip, type ReceiptStripItem } from "@/components/business-development/BdReceiptStrip"
import { ADVANCE_RECEIPT_ACCEPT, uploadAdvanceReceipts } from "./receipts"

type AdvanceRow = {
  id: string
  referenceNo: string
  companyEntity: string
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
  accommodationAmount: number
  accommodationNote: string
  mealAllowanceTotal: number
  tollParkingAmount: number
  tollParkingNote: string
  petrolDieselAmount: number
  petrolDieselNote: string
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
  customerId: string
  customerName: string | null
  claimReferenceNo: string | null
  submittedAt: string
  participants: Array<{ staffName: string; dailyRate: number; daysCount: number; amount: number }>
  receipts: ReceiptStripItem[]
  logs: RequestLog[]
}

type Profile = {
  companyEntity: string
  staffNo: string
  icNo: string
  phone: string
  position: string
  department: string
}

type Customer = { id: string; legalName: string }

type CurrentUser = {
  id: string
  name: string
  hasSignature: boolean
  isHod: boolean
  isCoo: boolean
  isFinance: boolean
  isAdmin: boolean
  isSuperAdmin: boolean
  canClaim: boolean
}

const ACTION_LABELS: Record<string, string> = {
  SUBMIT: "Submitted",
  RESUBMIT: "Edited & resubmitted",
  APPROVE: "Approved",
  REJECT: "Rejected",
  RETURN_FOR_AMENDMENT: "Returned to edit",
}

function shortDate(value: string): string {
  const [year, month, day] = value.split("-")
  return `${day}/${month}/${year}`
}

export function BdAdvancesClient({
  advances,
  customers,
  profile,
  currentUser,
}: {
  advances: AdvanceRow[]
  customers: Customer[]
  profile: Profile
  currentUser: CurrentUser
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [notice, setNotice] = useState<BdNotice | null>(null)
  const [search, setSearch] = useState("")
  const [form, setForm] = useState<{ editing: AdvanceRow | null } | null>(null)
  const [actionNotes, setActionNotes] = useState<Record<string, string>>({})
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [deletingReceiptId, setDeletingReceiptId] = useState<string | null>(null)

  const needsMe = (a: AdvanceRow) =>
    (a.status === "PENDING_HOD" && currentUser.isHod) ||
    (a.status === "PENDING_COO" && currentUser.isCoo) ||
    (a.status === "PENDING_FINANCE" && currentUser.isFinance)
  const canEdit = (a: AdvanceRow) =>
    a.status === "RETURNED_FOR_AMENDMENT" && (a.requesterId === currentUser.id || currentUser.isSuperAdmin)
  const canManageReceipts = (a: AdvanceRow) =>
    a.status !== "APPROVED" &&
    a.status !== "REJECTED" &&
    (a.requesterId === currentUser.id || currentUser.isAdmin || currentUser.isSuperAdmin)

  const groups: Record<RequestTab, AdvanceRow[]> = {
    ACTION: advances.filter(
      (a) => needsMe(a) || (a.status === "RETURNED_FOR_AMENDMENT" && a.requesterId === currentUser.id),
    ),
    MINE: advances.filter((a) => a.requesterId === currentUser.id),
    ALL: advances,
  }
  const [tab, setTab] = useState<RequestTab>(groups.ACTION.length > 0 ? "ACTION" : "ALL")

  const query = search.trim().toLowerCase()
  const rows = groups[tab].filter((a) =>
    [a.referenceNo, a.requesterName, a.eventName, a.destination, ...a.participants.map((p) => p.staffName)]
      .join(" ")
      .toLowerCase()
      .includes(query),
  )

  const act = (advance: AdvanceRow, action: ApprovalAction) => {
    const remarks = (actionNotes[advance.id] || "").trim()
    if ((action === "REJECT" || action === "RETURN_FOR_AMENDMENT") && !remarks) {
      setNotice({ tone: "error", text: "Please enter remarks or a reason before returning or rejecting." })
      return
    }
    startTransition(async () => {
      const res = await actOnBdAdvance({ advanceId: advance.id, action, remarks })
      if (!res.success) {
        setNotice({ tone: "error", text: res.error || "The request could not be updated." })
        return
      }
      const done = action === "APPROVE" ? "approved" : action === "REJECT" ? "rejected" : "returned to the requester"
      setNotice({ tone: "ok", text: `${advance.referenceNo} ${done}.` })
      setActionNotes((prev) => ({ ...prev, [advance.id]: "" }))
      router.refresh()
    })
  }

  const addReceipts = async (advance: AdvanceRow, files: File[]) => {
    if (files.length === 0) return
    setUploadingId(advance.id)
    const failures = await uploadAdvanceReceipts(advance.id, files)
    setUploadingId(null)
    setNotice(
      failures.length === 0
        ? { tone: "ok", text: `${files.length} document(s) attached to ${advance.referenceNo}.` }
        : { tone: "error", text: `Not uploaded:\n${failures.join("\n")}` },
    )
    router.refresh()
  }

  const deleteReceipt = async (advance: AdvanceRow, receiptId: string, fileName: string) => {
    setDeletingReceiptId(receiptId)
    try {
      const res = await fetch(`/api/business-development/advances/receipts/${receiptId}`, { method: "DELETE" })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || "Could not delete attachment.")
      setNotice({ tone: "ok", text: `Removed "${fileName}" from ${advance.referenceNo}.` })
      router.refresh()
    } catch (e) {
      setNotice({ tone: "error", text: e instanceof Error ? e.message : "Could not delete attachment." })
    } finally {
      setDeletingReceiptId(null)
    }
  }

  return (
    <div className="space-y-4">
      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      {!currentUser.hasSignature && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          You have no digital signature yet, so your signature box on the PDF will be blank.
        </p>
      )}

      <RequestToolbar
        tab={tab}
        onTab={setTab}
        counts={{ ACTION: groups.ACTION.length, MINE: groups.MINE.length, ALL: groups.ALL.length }}
        search={search}
        onSearch={setSearch}
      >
        <button type="button" onClick={() => setForm({ editing: null })} className={bdPrimaryButtonClass}>
          <Plus className="h-4 w-4" /> New Advance
        </button>
      </RequestToolbar>

      {rows.length > 0 ? (
        <div className="space-y-4">
          {rows.map((a) => {
            const stages = bdAdvanceStages(a.requiresCooApproval)
            const badge = describeBdStatus(a.status, stages)
            const actionable = needsMe(a)
            const editable = canEdit(a)
            const manageDocs = canManageReceipts(a)
            const meals = a.participants.map((p) => `${p.staffName} (RM ${p.dailyRate} × ${p.daysCount})`).join(", ")
            const lines = [
              { label: "Accommodation", note: a.accommodationNote, amount: a.accommodationAmount },
              { label: "Meal Allowance", note: meals, amount: a.mealAllowanceTotal },
              { label: "Toll | Parking", note: a.tollParkingNote, amount: a.tollParkingAmount },
              { label: "Petrol | Diesel", note: a.petrolDieselNote, amount: a.petrolDieselAmount },
              { label: "Sample Purchase", note: "", amount: a.sampleAllocationAmount },
              { label: "Others", note: "", amount: a.otherAmount },
            ].filter((line) => line.amount > 0 || line.note)

            return (
              <article key={a.id} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                {/* Card Header */}
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-black text-teal-700">{a.referenceNo}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.badgeClass}`}>
                        {badge.label}
                      </span>
                      {a.requiresCooApproval && (
                        <span className="rounded-md bg-purple-100 px-2 py-0.5 text-[10px] font-black text-purple-800">
                          COO Required (Sample {formatRm(a.sampleAllocationAmount)})
                        </span>
                      )}
                      {a.claimReferenceNo && (
                        <span className="rounded-md bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-700">
                          Claimed: {a.claimReferenceNo}
                        </span>
                      )}
                    </div>

                    <h3 className="mt-1.5 text-lg font-black uppercase text-slate-950">
                      {[a.eventName, a.destination].filter(Boolean).join(" — ")}
                    </h3>
                    <p className="text-xs text-slate-500">
                      By <strong className="uppercase text-slate-800">{a.requesterName}</strong> ({a.department}) · Period:{" "}
                      <strong className="text-slate-700">
                        {shortDate(a.activityDateFrom)}
                        {a.activityDateTo !== a.activityDateFrom && ` to ${shortDate(a.activityDateTo)}`}
                      </strong>{" "}
                      · Entity: {a.companyEntity}
                      {a.customerName && <span className="uppercase"> · {a.customerName}</span>} · Submitted {a.submittedAt}
                    </p>
                  </div>

                  {/* Amount & Primary Actions */}
                  <div className="flex shrink-0 flex-col items-start gap-2 lg:items-end">
                    <p className="text-2xl font-black tabular-nums text-slate-950">{formatRm(a.totalAmount)}</p>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`/api/business-development/advances/${a.id}/pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <FileText className="h-3.5 w-3.5 text-teal-600" /> Preview PDF
                        {a.receipts.length > 0 && <span className="text-teal-700">(+{a.receipts.length})</span>}
                      </a>
                      <a
                        href={`/api/business-development/advances/${a.id}/pdf?download=1`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700"
                      >
                        <Download className="h-3.5 w-3.5" /> Download PDF
                      </a>
                      {editable && (
                        <button type="button" onClick={() => setForm({ editing: a })} className={bdPrimaryButtonClass}>
                          <Pencil className="h-3.5 w-3.5" /> Edit &amp; Resubmit
                        </button>
                      )}
                      {currentUser.canClaim &&
                        !a.claimReferenceNo &&
                        (a.status === "APPROVED" || a.status === "PENDING_FINANCE") &&
                        (a.requesterId === currentUser.id || currentUser.isSuperAdmin) && (
                          <Link
                            href={`/business-development/claims?advance=${a.id}`}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100"
                          >
                            <Receipt className="h-3.5 w-3.5" /> Create Claim
                          </Link>
                        )}
                    </div>
                  </div>
                </div>

                {/* Amendment / Rejection Notes */}
                {a.amendmentNotes && a.status === "RETURNED_FOR_AMENDMENT" && (
                  <p className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold uppercase text-blue-900">
                    Amendment Requested: {a.amendmentNotes}
                  </p>
                )}
                {a.rejectionReason && a.status === "REJECTED" && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold uppercase text-rose-900">
                    Rejected Reason: {a.rejectionReason}
                  </p>
                )}

                {/* Always-Visible Expense Breakdown */}
                <div className="overflow-hidden rounded-xl border border-slate-100">
                  <table className="w-full text-sm">
                    <tbody className="divide-y divide-slate-100">
                      {lines.map((line) => (
                        <tr key={line.label} className="bg-white">
                          <td className="w-40 px-3 py-2 align-top text-xs font-semibold text-slate-500">{line.label}</td>
                          <td className="px-3 py-2 text-xs uppercase text-slate-800">{line.note || "—"}</td>
                          <td className="whitespace-nowrap px-3 py-2 text-right align-top text-xs font-bold tabular-nums text-slate-900">
                            {formatRm(line.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {a.remarks && (
                    <p className="border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-xs uppercase text-slate-600">
                      <span className="font-bold text-slate-500">Remarks: </span>
                      {a.remarks}
                    </p>
                  )}
                </div>

                {/* Always-Visible Supporting Documents / Receipts Strip */}
                <BdReceiptStrip
                  label="Supporting Documents / Receipts"
                  emptyText="No supporting documents attached (optional — hotel quotation, memo, itinerary, or receipts)."
                  receipts={a.receipts}
                  urlBase="/api/business-development/advances/receipts"
                  accept={ADVANCE_RECEIPT_ACCEPT}
                  uploading={uploadingId === a.id}
                  deletingId={deletingReceiptId}
                  onUpload={manageDocs ? (files) => void addReceipts(a, files) : undefined}
                  onDelete={manageDocs ? (id, fileName) => void deleteReceipt(a, id, fileName) : undefined}
                />

                {/* Visual Approval Route Stepper */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <StagePill label="1. Submitted" done by={a.requesterName} at={a.submittedAt} />
                  <span className="text-slate-300">→</span>
                  <StagePill
                    label="2. HOD"
                    done={Boolean(a.hodApprovedAt)}
                    active={a.status === "PENDING_HOD"}
                    by={a.hodApproverName}
                    at={a.hodApprovedAt}
                  />
                  {a.requiresCooApproval && (
                    <>
                      <span className="text-slate-300">→</span>
                      <StagePill
                        label="3. COO"
                        done={Boolean(a.cooApprovedAt)}
                        active={a.status === "PENDING_COO"}
                        by={a.cooApproverName}
                        at={a.cooApprovedAt}
                      />
                    </>
                  )}
                  <span className="text-slate-300">→</span>
                  <StagePill
                    label={a.requiresCooApproval ? "4. Finance" : "3. Finance"}
                    done={Boolean(a.financeProcessedAt)}
                    active={a.status === "PENDING_FINANCE"}
                    by={a.financeProcessorName}
                    at={a.financeProcessedAt}
                  />
                </div>

                {/* Inline Approver Action Bar */}
                {actionable && (
                  <div className="flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/50 p-3.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={actionNotes[a.id] || ""}
                      onChange={(e) => setActionNotes((n) => ({ ...n, [a.id]: e.target.value }))}
                      placeholder="Approval remarks / amendment or rejection reason..."
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-teal-500"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => act(a, "APPROVE")}
                        disabled={isPending}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        {a.status === "PENDING_FINANCE" ? "Process & Approve" : "Approve & Sign"}
                      </button>
                      <button
                        type="button"
                        onClick={() => act(a, "RETURN_FOR_AMENDMENT")}
                        disabled={isPending}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Return
                      </button>
                      <button
                        type="button"
                        onClick={() => act(a, "REJECT")}
                        disabled={isPending}
                        className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  </div>
                )}

                {/* Collapsible Activity History */}
                {a.logs.length > 0 && (
                  <details className="border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                    <summary className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-500 hover:text-slate-800">
                      <History className="h-3.5 w-3.5" /> Activity History ({a.logs.length})
                    </summary>
                    <ol className="mt-2 space-y-1.5 border-l border-slate-200 pl-3">
                      {a.logs.map((log) => (
                        <li key={log.id}>
                          <span className="font-semibold text-slate-800">{ACTION_LABELS[log.action] || log.action}</span> by{" "}
                          <span className="uppercase">{log.actorName}</span> · {log.at}
                          {log.remarks && log.action !== "SUBMIT" && log.action !== "RESUBMIT" && (
                            <span className="block uppercase text-slate-600">{log.remarks}</span>
                          )}
                        </li>
                      ))}
                    </ol>
                  </details>
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-12 text-center text-sm text-slate-500">
          {query
            ? "No advance matches your search."
            : tab === "ACTION"
              ? "Nothing is waiting for you."
              : "No advance requests yet."}
        </p>
      )}

      {form && (
        <AdvanceForm
          editing={form.editing}
          customers={customers}
          profile={profile}
          userName={currentUser.name}
          onClose={() => setForm(null)}
          onSaved={(referenceNo, failures) => {
            setForm(null)
            setNotice(
              failures.length === 0
                ? { tone: "ok", text: `${referenceNo} sent to HOD for approval.` }
                : {
                    tone: "error",
                    text: `${referenceNo} was sent to HOD, but these attachments failed to upload:\n${failures.join("\n")}`,
                  },
            )
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function StagePill({
  label,
  done,
  active,
  by,
  at,
}: {
  label: string
  done?: boolean
  active?: boolean
  by?: string | null
  at?: string | null
}) {
  const tone = done
    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
    : active
      ? "border-amber-300 bg-amber-50 text-amber-900"
      : "border-slate-200 bg-slate-50 text-slate-400"
  return (
    <span className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 ${tone}`}>
      {done && <Check className="h-3 w-3 shrink-0" />}
      <span>{label}</span>
      {by && <span className="font-normal uppercase">({by}{at ? ` · ${at}` : ""})</span>}
    </span>
  )
}

type StaffLine = { staffName: string; dailyRate: string; daysCount: string }

function countDays(from: string, to: string): number {
  const days = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
  return Number.isFinite(days) && days > 0 ? days : 1
}

const amountText = (value: number) => (value ? String(value) : "")

function AdvanceForm({
  editing,
  customers,
  profile,
  userName,
  onClose,
  onSaved,
}: {
  editing: AdvanceRow | null
  customers: Customer[]
  profile: Profile
  userName: string
  onClose: () => void
  onSaved: (referenceNo: string, failedUploads: string[]) => void
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [pendingFiles, setPendingFiles] = useState<File[]>([])
  const [existingReceipts, setExistingReceipts] = useState<ReceiptStripItem[]>(editing?.receipts ?? [])
  const [deletingExistingId, setDeletingExistingId] = useState<string | null>(null)

  const [form, setForm] = useState(() => {
    const source = editing || profile
    return {
      companyEntity: source.companyEntity,
      staffNo: source.staffNo,
      icNo: source.icNo,
      phone: source.phone,
      position: source.position,
      department: source.department,
      eventName: editing?.eventName || "",
      destination: editing?.destination || "",
      activityDateFrom: editing?.activityDateFrom || "",
      activityDateTo: editing?.activityDateTo || "",
      accommodationNote: editing?.accommodationNote || "",
      accommodationAmount: amountText(editing?.accommodationAmount || 0),
      tollParkingNote: editing?.tollParkingNote || "",
      tollParkingAmount: amountText(editing?.tollParkingAmount || 0),
      petrolDieselNote: editing?.petrolDieselNote || "",
      petrolDieselAmount: amountText(editing?.petrolDieselAmount || 0),
      sampleAllocationAmount: amountText(editing?.sampleAllocationAmount || 0),
      otherAmount: amountText(editing?.otherAmount || 0),
      remarks: editing?.remarks || "",
      customerId: editing?.customerId || "",
    }
  })
  const [staff, setStaff] = useState<StaffLine[]>(
    editing && editing.participants.length > 0
      ? editing.participants.map((p) => ({
          staffName: p.staffName,
          dailyRate: String(p.dailyRate),
          daysCount: String(p.daysCount),
        }))
      : [{ staffName: userName, dailyRate: "50", daysCount: "1" }],
  )

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))
  const setStaffLine = (index: number, patch: Partial<StaffLine>) =>
    setStaff((list) => list.map((line, i) => (i === index ? { ...line, ...patch } : line)))

  const setDates = (from: string, to: string) => {
    setForm((f) => ({ ...f, activityDateFrom: from, activityDateTo: to }))
    if (from && to) {
      const days = String(countDays(from, to))
      setStaff((list) => list.map((line) => ({ ...line, daysCount: days })))
    }
  }

  const mealTotal = staff.reduce((sum, s) => sum + (Number(s.dailyRate) || 0) * (Number(s.daysCount) || 0), 0)
  const total =
    mealTotal +
    [
      form.accommodationAmount,
      form.tollParkingAmount,
      form.petrolDieselAmount,
      form.sampleAllocationAmount,
      form.otherAmount,
    ].reduce((sum, value) => sum + (Number(value) || 0), 0)

  const removeExisting = async (receiptId: string) => {
    setDeletingExistingId(receiptId)
    try {
      const res = await fetch(`/api/business-development/advances/receipts/${receiptId}`, { method: "DELETE" })
      if (res.ok) setExistingReceipts((prev) => prev.filter((r) => r.id !== receiptId))
    } finally {
      setDeletingExistingId(null)
    }
  }

  const submit = () => {
    setError(null)
    startTransition(async () => {
      const res = await createOrResubmitBdAdvance({
        ...form,
        id: editing?.id,
        accommodationAmount: Number(form.accommodationAmount),
        tollParkingAmount: Number(form.tollParkingAmount),
        petrolDieselAmount: Number(form.petrolDieselAmount),
        sampleAllocationAmount: Number(form.sampleAllocationAmount),
        otherAmount: Number(form.otherAmount),
        customerId: form.customerId || null,
        participants: staff.map((s) => ({
          staffName: s.staffName,
          dailyRate: Number(s.dailyRate),
          daysCount: Number(s.daysCount),
        })),
      })
      if (!res.success || !res.id) {
        setError(res.error || "The request could not be sent.")
        return
      }
      const failures = pendingFiles.length > 0 ? await uploadAdvanceReceipts(res.id, pendingFiles) : []
      onSaved(res.referenceNo || "", failures)
    })
  }

  const money = (key: keyof typeof form, label: string) => (
    <input
      type="number"
      min={0}
      step="0.01"
      inputMode="decimal"
      value={form[key]}
      onChange={set(key)}
      placeholder="0.00"
      aria-label={`${label} amount in RM`}
      className={`${bdInputClass} text-right`}
    />
  )

  return (
    <FormDialog
      title={editing ? `Edit ${editing.referenceNo}` : "New Advance"}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <p className="text-sm text-slate-500">
            Total <span className="ml-1 text-lg font-bold tabular-nums text-slate-900">{formatRm(total)}</span>
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={bdSecondaryButtonClass}>
              Cancel
            </button>
            <button type="submit" disabled={isPending} className={bdPrimaryButtonClass}>
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />} {editing ? "Resubmit" : "Submit"}
            </button>
          </div>
          {error && (
            <p role="alert" className="w-full rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
              {error}
            </p>
          )}
        </>
      }
    >
      <section className="grid gap-3 sm:grid-cols-2">
        <Field label="Event / purpose">
          <input value={form.eventName} onChange={set("eventName")} className={bdInputClass} />
        </Field>
        <Field label="Place" required>
          <input required value={form.destination} onChange={set("destination")} className={bdInputClass} />
        </Field>
        <Field label="Date from" required>
          <input
            type="date"
            required
            value={form.activityDateFrom}
            onChange={(e) =>
              setDates(
                e.target.value,
                form.activityDateTo && form.activityDateTo >= e.target.value ? form.activityDateTo : e.target.value,
              )
            }
            className={bdInputClass}
          />
        </Field>
        <Field label="Date to" required>
          <input
            type="date"
            required
            min={form.activityDateFrom}
            value={form.activityDateTo}
            onChange={(e) => setDates(form.activityDateFrom, e.target.value)}
            className={bdInputClass}
          />
        </Field>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Staff &amp; meal allowance</h3>
          <span className="text-sm tabular-nums text-slate-500">{formatRm(mealTotal)}</span>
        </div>
        <div className="mb-1 grid grid-cols-[1fr_5.5rem_4.5rem_2rem] gap-2 text-xs font-semibold text-slate-500">
          <span>Staff name</span>
          <span className="text-right">RM / day</span>
          <span className="text-right">Days</span>
          <span />
        </div>
        <div className="space-y-2">
          {staff.map((line, index) => (
            <div key={index} className="grid grid-cols-[1fr_5.5rem_4.5rem_2rem] items-center gap-2">
              <input
                required
                aria-label={`Staff ${index + 1} name`}
                value={line.staffName}
                onChange={(e) => setStaffLine(index, { staffName: e.target.value })}
                className={bdInputClass}
              />
              <input
                type="number"
                min={0}
                step="0.01"
                aria-label={`Staff ${index + 1} RM per day`}
                value={line.dailyRate}
                onChange={(e) => setStaffLine(index, { dailyRate: e.target.value })}
                className={`${bdInputClass} text-right`}
              />
              <input
                type="number"
                min={0}
                step="0.5"
                aria-label={`Staff ${index + 1} days`}
                value={line.daysCount}
                onChange={(e) => setStaffLine(index, { daysCount: e.target.value })}
                className={`${bdInputClass} text-right`}
              />
              {staff.length > 1 && (
                <button
                  type="button"
                  aria-label={`Remove staff ${index + 1}`}
                  onClick={() => setStaff((list) => list.filter((_, i) => i !== index))}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            setStaff((list) => [
              ...list,
              { staffName: "", dailyRate: list.at(-1)?.dailyRate || "50", daysCount: list.at(-1)?.daysCount || "1" },
            ])
          }
          className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline"
        >
          <Plus className="h-4 w-4" /> Add staff
        </button>
      </section>

      <section>
        <h3 className="mb-2 text-sm font-semibold text-slate-900">Other costs</h3>
        <div className="space-y-2">
          {(
            [
              ["Accommodation", "accommodationNote", "accommodationAmount"],
              ["Toll | Parking", "tollParkingNote", "tollParkingAmount"],
              ["Petrol | Diesel", "petrolDieselNote", "petrolDieselAmount"],
            ] as const
          ).map(([label, note, amount]) => (
            <div key={label} className="grid grid-cols-[6.5rem_1fr_6.5rem] items-center gap-2">
              <span className="text-sm text-slate-600">{label}</span>
              <input
                value={form[note]}
                onChange={set(note)}
                placeholder="Details"
                aria-label={`${label} details`}
                className={bdInputClass}
              />
              {money(amount, label)}
            </div>
          ))}
          <div className="grid grid-cols-[1fr_6.5rem] items-center gap-2">
            <span className="text-sm text-slate-600">
              Buy samples
              {Number(form.sampleAllocationAmount) > 0 && (
                <span className="text-amber-700"> (also needs COO approval)</span>
              )}
            </span>
            {money("sampleAllocationAmount", "Buy samples")}
          </div>
          <div className="grid grid-cols-[1fr_6.5rem] items-center gap-2">
            <span className="text-sm text-slate-600">Others</span>
            {money("otherAmount", "Others")}
          </div>
          <Field label="Remarks">
            <textarea rows={2} value={form.remarks} onChange={set("remarks")} className={bdInputClass} />
          </Field>
        </div>
      </section>

      {/* Optional Supporting Documents / Receipts */}
      <section>
        <h3 className="text-sm font-semibold text-slate-900">Supporting documents / receipts (optional)</h3>
        <p className="text-xs text-slate-500">
          Attach hotel quotations, event memos, itineraries, or receipts (PDF or photo). They will also appear in the generated Advance PDF.
        </p>

        {existingReceipts.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {existingReceipts.map((r) => (
              <li key={r.id} className="flex items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                <a
                  href={`/api/business-development/advances/receipts/${r.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate font-semibold text-slate-700 hover:underline"
                >
                  {r.fileName}
                </a>
                <button
                  type="button"
                  disabled={deletingExistingId === r.id}
                  onClick={() => void removeExisting(r.id)}
                  className="text-slate-400 hover:text-rose-600"
                  aria-label={`Delete ${r.fileName}`}
                >
                  {deletingExistingId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                </button>
              </li>
            ))}
          </ul>
        )}

        {pendingFiles.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {pendingFiles.map((file, index) => (
              <li key={`${file.name}-${index}`} className="flex items-center gap-2.5 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="min-w-0 flex-1 truncate text-slate-700">{file.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() => setPendingFiles((list) => list.filter((_, i) => i !== index))}
                  className="text-slate-400 hover:text-rose-600"
                >
                  <X className="h-4 w-4" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <label className={`${bdSecondaryButtonClass} mt-2 cursor-pointer`}>
          <Upload className="h-4 w-4" /> Attach documents / receipts
          <input
            type="file"
            multiple
            accept={ADVANCE_RECEIPT_ACCEPT}
            className="sr-only"
            onChange={(e) => {
              const files = Array.from(e.target.files || [])
              e.target.value = ""
              if (files.length > 0) setPendingFiles((list) => [...list, ...files])
            }}
          />
        </label>
      </section>

      <details open={!form.staffNo || !form.icNo} className="rounded-xl border border-slate-200 px-4 py-3">
        <summary className="cursor-pointer text-sm font-semibold text-slate-900">
          My details <span className="font-normal text-slate-500">(remembered from your last advance)</span>
        </summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Staff no.">
            <input value={form.staffNo} onChange={set("staffNo")} className={bdInputClass} />
          </Field>
          <Field label="NRIC no.">
            <input value={form.icNo} onChange={set("icNo")} className={bdInputClass} />
          </Field>
          <Field label="Phone">
            <input value={form.phone} onChange={set("phone")} className={bdInputClass} />
          </Field>
          <Field label="Position">
            <input value={form.position} onChange={set("position")} className={bdInputClass} />
          </Field>
          <Field label="Department">
            <input value={form.department} onChange={set("department")} className={bdInputClass} />
          </Field>
          <Field label="Company">
            <select value={form.companyEntity} onChange={set("companyEntity")} className={bdInputClass}>
              <option value="BOMSB">BUBBLES O2 MARKETING SDN BHD</option>
              <option value="BOSB">BUBBLES O2 SDN. BHD.</option>
            </select>
          </Field>
          <Field label="Customer (optional)" className="sm:col-span-2">
            <select value={form.customerId} onChange={set("customerId")} className={bdInputClass}>
              <option value="">None</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.legalName}
                </option>
              ))}
            </select>
          </Field>
        </div>
      </details>
    </FormDialog>
  )
}
