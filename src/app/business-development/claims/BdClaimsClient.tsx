"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  Check,
  CheckCircle2,
  Download,
  FileText,
  History,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  XCircle,
} from "lucide-react"
import { BD_CLAIM_CATEGORIES, BD_CLAIM_STAGES, describeBdStatus } from "@/lib/business-development/constants"
import { actOnBdClaim } from "@/app/actions/business-development"
import {
  bdPrimaryButtonClass,
  formatRm,
  NoticeBar,
  RequestToolbar,
  type ApprovalAction,
  type BdNotice,
  type RequestTab,
} from "@/components/business-development/request-ui"
import { BdReceiptStrip } from "@/components/business-development/BdReceiptStrip"
import { ClaimForm } from "./ClaimForm"
import { RECEIPT_ACCEPT, uploadReceipts } from "./receipts"
import type { AdvanceOption, ClaimRow, CurrentUser } from "./types"

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(BD_CLAIM_CATEGORIES.map((c) => [c.id, c.label]))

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

export function BdClaimsClient({
  claims,
  advances,
  startWithAdvanceId,
  currentUser,
}: {
  claims: ClaimRow[]
  advances: AdvanceOption[]
  startWithAdvanceId: string | null
  currentUser: CurrentUser
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [notice, setNotice] = useState<BdNotice | null>(null)
  const [search, setSearch] = useState("")
  const [uploadingId, setUploadingId] = useState<string | null>(null)
  const [deletingReceiptId, setDeletingReceiptId] = useState<string | null>(null)
  const [actionNotes, setActionNotes] = useState<Record<string, string>>({})

  const startAdvance = advances.find((a) => a.id === startWithAdvanceId && !a.usedInClaimId) || null
  const [form, setForm] = useState<{ editing: ClaimRow | null; advance: AdvanceOption | null } | null>(
    startAdvance ? { editing: null, advance: startAdvance } : null,
  )

  const needsMe = (c: ClaimRow) =>
    ((c.status === "PENDING_HOD" || c.status === "PENDING_ADMIN_CHECK") && currentUser.isHod) ||
    (c.status === "PENDING_HR" && currentUser.isHr) ||
    (c.status === "PENDING_ACCOUNTANT" && currentUser.isFinance) ||
    (c.status === "PENDING_MD" && currentUser.isMd)
  const canEdit = (c: ClaimRow) =>
    c.status === "RETURNED_FOR_AMENDMENT" && (c.requesterId === currentUser.id || currentUser.isSuperAdmin)
  const canManageReceipts = (c: ClaimRow) =>
    c.status !== "APPROVED" &&
    c.status !== "REJECTED" &&
    (c.requesterId === currentUser.id || currentUser.isAdmin || currentUser.isSuperAdmin)

  const groups: Record<RequestTab, ClaimRow[]> = {
    ACTION: claims.filter(
      (c) => needsMe(c) || (c.status === "RETURNED_FOR_AMENDMENT" && c.requesterId === currentUser.id),
    ),
    MINE: claims.filter((c) => c.requesterId === currentUser.id),
    ALL: claims,
  }
  const [tab, setTab] = useState<RequestTab>(groups.ACTION.length > 0 ? "ACTION" : "ALL")

  const query = search.trim().toLowerCase()
  const rows = groups[tab].filter((c) =>
    [c.referenceNo, c.advanceReferenceNo, c.requesterName, c.personTeamLabel, c.eventName, c.venue]
      .join(" ")
      .toLowerCase()
      .includes(query),
  )

  const closeForm = () => {
    setForm(null)
    if (startWithAdvanceId) router.replace("/business-development/claims")
  }

  const act = (claim: ClaimRow, action: ApprovalAction) => {
    const remarks = (actionNotes[claim.id] || "").trim()
    if ((action === "REJECT" || action === "RETURN_FOR_AMENDMENT") && !remarks) {
      setNotice({ tone: "error", text: "Please enter remarks or a reason before returning or rejecting." })
      return
    }
    startTransition(async () => {
      const res = await actOnBdClaim({ claimId: claim.id, action, remarks })
      if (!res.success) {
        setNotice({ tone: "error", text: res.error || "The claim could not be updated." })
        return
      }
      const done = action === "APPROVE" ? "approved" : action === "REJECT" ? "rejected" : "returned to the requester"
      setNotice({ tone: "ok", text: `${claim.referenceNo} ${done}.` })
      setActionNotes((prev) => ({ ...prev, [claim.id]: "" }))
      router.refresh()
    })
  }

  const addReceipts = async (claim: ClaimRow, files: File[], isTng: boolean) => {
    if (files.length === 0) return
    setUploadingId(claim.id)
    const failures = await uploadReceipts(
      claim.id,
      files.map((file) => ({ file, isTng })),
    )
    setUploadingId(null)
    setNotice(
      failures.length === 0
        ? { tone: "ok", text: `${files.length} ${isTng ? "TNG statement" : "receipt"}(s) added to ${claim.referenceNo}.` }
        : { tone: "error", text: `Not uploaded:\n${failures.join("\n")}` },
    )
    router.refresh()
  }

  const deleteReceipt = async (claim: ClaimRow, receiptId: string, fileName: string) => {
    setDeletingReceiptId(receiptId)
    try {
      const res = await fetch(`/api/business-development/claims/receipts/${receiptId}`, { method: "DELETE" })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error || "Could not delete receipt.")
      setNotice({ tone: "ok", text: `Removed "${fileName}" from ${claim.referenceNo}.` })
      router.refresh()
    } catch (e) {
      setNotice({ tone: "error", text: e instanceof Error ? e.message : "Could not delete receipt." })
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
        <button type="button" onClick={() => setForm({ editing: null, advance: null })} className={bdPrimaryButtonClass}>
          <Plus className="h-4 w-4" /> New Claim
        </button>
      </RequestToolbar>

      {rows.length > 0 ? (
        <div className="space-y-4">
          {rows.map((c) => {
            const badge = describeBdStatus(c.status, BD_CLAIM_STAGES)
            const actionable = needsMe(c)
            const editable = canEdit(c)
            const manageReceipts = canManageReceipts(c)

            return (
              <article key={c.id} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                {/* Card Header + Reconciliation Box */}
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-black text-teal-700">{c.referenceNo}</span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${badge.badgeClass}`}>
                        {badge.label}
                      </span>
                      {c.advanceReferenceNo && (
                        <span className="rounded-md bg-cyan-50 px-2 py-0.5 font-mono text-[10px] font-bold text-cyan-800">
                          Linked: {c.advanceReferenceNo}
                        </span>
                      )}
                    </div>

                    <h3 className="mt-1.5 text-lg font-black uppercase text-slate-950">
                      {[c.eventName || "Expense claim", c.venue].filter(Boolean).join(" — ")}
                    </h3>
                    <p className="text-xs text-slate-500">
                      Requestor: <strong className="uppercase text-slate-800">{c.requesterName}</strong> ({c.department}) ·
                      Team/Person: <span className="uppercase">{c.personTeamLabel}</span>
                      {c.eventDateFrom && (
                        <>
                          {" "}· Period:{" "}
                          <strong className="text-slate-700">
                            {shortDate(c.eventDateFrom)}
                            {c.eventDateTo && c.eventDateTo !== c.eventDateFrom && ` to ${shortDate(c.eventDateTo)}`}
                          </strong>
                        </>
                      )}
                      {" "}· Entity: {c.companyEntity} · Submitted {c.submittedAt}
                    </p>
                  </div>

                  {/* Reconciliation & PDF Buttons */}
                  <div className="flex shrink-0 flex-col items-start gap-2 lg:items-end">
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                        Total Spent{c.advanceClaimTotal > 0 ? " − Advance" : ""} ·{" "}
                        {c.balanceToClaim < 0 ? "Staff to Return" : "To Be Paid"}
                      </p>
                      <p className="text-xs font-semibold tabular-nums text-slate-600">
                        {formatRm(c.totalExpenses)}
                        {c.advanceClaimTotal > 0 && ` − ${formatRm(c.advanceClaimTotal)}`} ={" "}
                        <span className={`text-base font-black ${c.balanceToClaim < 0 ? "text-amber-700" : "text-emerald-700"}`}>
                          {formatRm(Math.abs(c.balanceToClaim))}
                        </span>
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`/api/business-development/claims/${c.id}/pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                      >
                        <FileText className="h-3.5 w-3.5 text-teal-600" /> Preview PDF
                        {c.receipts.length > 0 && <span className="text-teal-700">(+{c.receipts.length})</span>}
                      </a>
                      <a
                        href={`/api/business-development/claims/${c.id}/pdf?download=1`}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-teal-700"
                      >
                        <Download className="h-3.5 w-3.5" /> Download Full PDF
                      </a>
                      {editable && (
                        <button
                          type="button"
                          onClick={() => setForm({ editing: c, advance: null })}
                          className={bdPrimaryButtonClass}
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit &amp; Resubmit
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Amendment / Rejection Notes */}
                {c.amendmentNotes && c.status === "RETURNED_FOR_AMENDMENT" && (
                  <p className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs font-bold uppercase text-blue-900">
                    Amendment Notes: {c.amendmentNotes}
                  </p>
                )}
                {c.rejectionReason && c.status === "REJECTED" && (
                  <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-bold uppercase text-rose-900">
                    Rejected Reason: {c.rejectionReason}
                  </p>
                )}

                {/* Always-Visible Expense Line Items Table */}
                <div className="overflow-hidden rounded-xl border border-slate-100">
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-slate-100">
                      {c.items.map((item) => (
                        <tr key={item.id} className="bg-white">
                          <td className="px-3 py-2 align-top">
                            <span className="block font-semibold uppercase text-slate-800">
                              {[item.staffName, item.description].filter(Boolean).join(" — ") || "—"}
                            </span>
                            <span className="block text-[11px] text-slate-500">
                              {CATEGORY_LABELS[item.category] || item.category}
                              {item.expenseDate && ` · ${shortDate(item.expenseDate)}`}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-right align-top font-bold tabular-nums text-slate-900">
                            {formatRm(item.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {c.remarks && (
                    <p className="border-t border-slate-100 bg-slate-50/70 px-3 py-2 text-xs uppercase text-slate-600">
                      <span className="font-bold text-slate-500">Remarks: </span>
                      {c.remarks}
                    </p>
                  )}
                </div>

                {/* Always-Visible Digital Receipts Strip with Thumbnails, Lightbox, Upload & Delete */}
                <BdReceiptStrip
                  label="Digital Receipts"
                  emptyText="No receipts attached yet. Attach receipt photos or highlighted TNG statements (included automatically in the PDF)."
                  receipts={c.receipts}
                  urlBase="/api/business-development/claims/receipts"
                  accept={RECEIPT_ACCEPT}
                  allowTng
                  uploading={uploadingId === c.id}
                  deletingId={deletingReceiptId}
                  onUpload={manageReceipts ? (files, isTng) => void addReceipts(c, files, isTng) : undefined}
                  onDelete={manageReceipts ? (id, fileName) => void deleteReceipt(c, id, fileName) : undefined}
                />

                {/* Visual 4-Stage Approval Pipeline */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
                  <StagePill
                    label="1. HOD"
                    done={Boolean(c.hodApprovedAt)}
                    active={c.status === "PENDING_HOD" || c.status === "PENDING_ADMIN_CHECK"}
                    by={c.hodApproverName}
                    at={c.hodApprovedAt}
                  />
                  <span className="text-slate-300">→</span>
                  <StagePill
                    label="2. HR Review"
                    done={Boolean(c.hrReviewedAt)}
                    active={c.status === "PENDING_HR"}
                    by={c.hrReviewerName}
                    at={c.hrReviewedAt}
                  />
                  <span className="text-slate-300">→</span>
                  <StagePill
                    label="3. Accountant"
                    done={Boolean(c.accountantApprovedAt)}
                    active={c.status === "PENDING_ACCOUNTANT"}
                    by={c.accountantName}
                    at={c.accountantApprovedAt}
                  />
                  <span className="text-slate-300">→</span>
                  <StagePill
                    label="4. GM / MD Final"
                    done={Boolean(c.mdApprovedAt)}
                    active={c.status === "PENDING_MD"}
                    by={c.mdApproverName}
                    at={c.mdApprovedAt}
                  />
                </div>

                {/* Inline Approver Action Bar */}
                {actionable && (
                  <div className="flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/50 p-3.5 sm:flex-row sm:items-center">
                    <input
                      type="text"
                      value={actionNotes[c.id] || ""}
                      onChange={(e) => setActionNotes((n) => ({ ...n, [c.id]: e.target.value }))}
                      placeholder="Review / approval remarks or amendment reason..."
                      className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold outline-none focus:border-teal-500"
                    />
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => act(c, "APPROVE")}
                        disabled={isPending}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                      >
                        {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
                        {c.status === "PENDING_MD" ? "Final Approve & Sign" : "Approve & Sign"}
                      </button>
                      <button
                        type="button"
                        onClick={() => act(c, "RETURN_FOR_AMENDMENT")}
                        disabled={isPending}
                        className="inline-flex items-center gap-1 rounded-xl bg-blue-600 px-3 py-2 text-xs font-bold text-white hover:bg-blue-700 disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Return
                      </button>
                      <button
                        type="button"
                        onClick={() => act(c, "REJECT")}
                        disabled={isPending}
                        className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3 py-2 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  </div>
                )}

                {/* Collapsible Activity History */}
                {c.logs.length > 0 && (
                  <details className="border-t border-slate-100 pt-2.5 text-xs text-slate-500">
                    <summary className="inline-flex cursor-pointer items-center gap-1.5 font-semibold text-slate-500 hover:text-slate-800">
                      <History className="h-3.5 w-3.5" /> Activity History ({c.logs.length})
                    </summary>
                    <ol className="mt-2 space-y-1.5 border-l border-slate-200 pl-3">
                      {c.logs.map((log) => (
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
          {query ? "No claim matches your search." : tab === "ACTION" ? "Nothing is waiting for you." : "No claims yet."}
        </p>
      )}

      {form && (
        <ClaimForm
          editing={form.editing}
          startAdvance={form.advance}
          advances={advances.filter((a) => !a.usedInClaimId || a.usedInClaimId === form.editing?.id)}
          currentUser={currentUser}
          onClose={closeForm}
          onSaved={(referenceNo, failures) => {
            closeForm()
            setNotice(
              failures.length === 0
                ? { tone: "ok", text: `${referenceNo} sent to HOD for approval.` }
                : {
                    tone: "error",
                    text: `${referenceNo} was sent to HOD, but these receipts were not uploaded. Add them on the claim card:\n${failures.join("\n")}`,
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
