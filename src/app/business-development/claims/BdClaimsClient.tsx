"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Paperclip, Pencil, Plus, Upload } from "lucide-react"
import { BD_CLAIM_CATEGORIES, BD_CLAIM_STAGES } from "@/lib/business-development/constants"
import { actOnBdClaim } from "@/app/actions/business-development"
import {
  bdPrimaryButtonClass,
  formatRm,
  NoticeBar,
  RequestRow,
  RequestToolbar,
  type ApprovalAction,
  type BdNotice,
  type RequestTab,
} from "@/components/business-development/request-ui"
import { ClaimForm } from "./ClaimForm"
import { RECEIPT_ACCEPT, uploadReceipts } from "./receipts"
import type { AdvanceOption, ClaimRow, CurrentUser } from "./types"

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(BD_CLAIM_CATEGORIES.map((c) => [c.id, c.label]))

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
  const canAddReceipts = (c: ClaimRow) =>
    c.status !== "APPROVED" &&
    c.status !== "REJECTED" &&
    (c.requesterId === currentUser.id || currentUser.isAdmin)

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
    // Drop ?advance= so a page reload does not open the form again.
    if (startWithAdvanceId) router.replace("/business-development/claims")
  }

  const act = (claim: ClaimRow, action: ApprovalAction, remarks: string) => {
    startTransition(async () => {
      const res = await actOnBdClaim({ claimId: claim.id, action, remarks })
      if (!res.success) {
        setNotice({ tone: "error", text: res.error || "The claim could not be updated." })
        return
      }
      const done = action === "APPROVE" ? "approved" : action === "REJECT" ? "rejected" : "returned to the requester"
      setNotice({ tone: "ok", text: `${claim.referenceNo} ${done}.` })
      router.refresh()
    })
  }

  const addReceipts = async (claim: ClaimRow, files: File[]) => {
    if (files.length === 0) return
    setUploadingId(claim.id)
    const failures = await uploadReceipts(
      claim.id,
      files.map((file) => ({ file, isTng: false })),
    )
    setUploadingId(null)
    setNotice(
      failures.length === 0
        ? { tone: "ok", text: `${files.length} receipt(s) added to ${claim.referenceNo}.` }
        : { tone: "error", text: `Not uploaded:\n${failures.join("\n")}` },
    )
    router.refresh()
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
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {rows.map((c) => (
            <RequestRow
              key={c.id}
              referenceNo={c.referenceNo}
              title={[c.eventName || "Expense claim", c.venue].filter(Boolean).join(" — ")}
              meta={`${c.requesterName} · ${c.submittedAt} · ${c.receipts.length || "no"} receipts`}
              amount={c.balanceToClaim}
              amountHint={c.advanceClaimTotal > 0 ? "after advance" : undefined}
              status={c.status}
              stages={BD_CLAIM_STAGES}
              reason={
                c.status === "REJECTED"
                  ? c.rejectionReason
                  : c.status === "RETURNED_FOR_AMENDMENT"
                    ? c.amendmentNotes
                    : null
              }
              pdfHref={`/api/business-development/claims/${c.id}/pdf`}
              logs={c.logs}
              busy={isPending}
              onAct={needsMe(c) ? (action, remarks) => act(c, action, remarks) : undefined}
              actions={
                canEdit(c) && (
                  <button
                    type="button"
                    onClick={() => setForm({ editing: c, advance: null })}
                    className={bdPrimaryButtonClass}
                  >
                    <Pencil className="h-4 w-4" /> Edit &amp; Resubmit
                  </button>
                )
              }
            >
              <ClaimDetails
                claim={c}
                uploading={uploadingId === c.id}
                onAddReceipts={canAddReceipts(c) ? (files) => addReceipts(c, files) : undefined}
              />
            </RequestRow>
          ))}
        </ul>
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
                    text: `${referenceNo} was sent to HOD, but these receipts were not uploaded. Open the claim to add them again:\n${failures.join("\n")}`,
                  },
            )
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function ClaimDetails({
  claim: c,
  uploading,
  onAddReceipts,
}: {
  claim: ClaimRow
  uploading: boolean
  onAddReceipts?: (files: File[]) => void
}) {
  return (
    <>
      <p className="text-sm text-slate-600">
        {c.eventDateFrom && shortDate(c.eventDateFrom)}
        {c.eventDateTo && c.eventDateTo !== c.eventDateFrom && ` to ${shortDate(c.eventDateTo)}`}
        {c.eventDateFrom && " · "}
        <span className="uppercase">
          {c.personTeamLabel} · {c.department}
        </span>{" "}
        · {c.companyEntity}
        {c.advanceReferenceNo && ` · From ${c.advanceReferenceNo}`}
      </p>

      <table className="w-full text-sm">
        <tbody className="divide-y divide-slate-100">
          {c.items.map((item) => (
            <tr key={item.id}>
              <td className="py-1.5 pr-3 align-top">
                <span className="block uppercase text-slate-800">
                  {[item.staffName, item.description].filter(Boolean).join(" — ")}
                </span>
                <span className="block text-xs text-slate-500">
                  {CATEGORY_LABELS[item.category] || item.category}
                  {item.expenseDate && ` · ${shortDate(item.expenseDate)}`}
                </span>
              </td>
              <td className="whitespace-nowrap py-1.5 text-right align-top tabular-nums text-slate-900">
                {formatRm(item.amount)}
              </td>
            </tr>
          ))}
          <tr className="text-slate-500">
            <td className="py-1.5">Total spent</td>
            <td className="whitespace-nowrap py-1.5 text-right tabular-nums">{formatRm(c.totalExpenses)}</td>
          </tr>
          {c.advanceClaimTotal > 0 && (
            <tr className="text-slate-500">
              <td className="py-1.5">Advance received</td>
              <td className="whitespace-nowrap py-1.5 text-right tabular-nums">{formatRm(-c.advanceClaimTotal)}</td>
            </tr>
          )}
          <tr className="font-semibold text-slate-900">
            <td className="py-1.5">{c.balanceToClaim < 0 ? "Staff to return" : "To be paid"}</td>
            <td className="whitespace-nowrap py-1.5 text-right tabular-nums">
              {formatRm(Math.abs(c.balanceToClaim))}
            </td>
          </tr>
        </tbody>
      </table>

      {c.remarks && <p className="whitespace-pre-line text-sm uppercase text-slate-600">{c.remarks}</p>}

      <div className="flex flex-wrap items-center gap-2">
        {c.receipts.map((r) => (
          <a
            key={r.id}
            href={`/api/business-development/claims/receipts/${r.id}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex max-w-60 items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
          >
            <Paperclip className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{r.fileName}</span>
            {r.isTngStatement && <span className="shrink-0 text-teal-700">TNG</span>}
          </a>
        ))}
        {c.receipts.length === 0 && <span className="text-sm text-slate-500">No receipts attached.</span>}
        {onAddReceipts && (
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-semibold text-teal-700 hover:bg-slate-50">
            {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
            {uploading ? "Uploading…" : "Add receipts"}
            <input
              type="file"
              multiple
              accept={RECEIPT_ACCEPT}
              disabled={uploading}
              className="sr-only"
              onChange={(e) => {
                // Copied first: clearing the input empties the live FileList.
                const files = Array.from(e.target.files || [])
                e.target.value = ""
                onAddReceipts(files)
              }}
            />
          </label>
        )}
      </div>
    </>
  )
}
