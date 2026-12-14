"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { ArrowRight, FileText, History, Loader2, Paperclip, Pencil, Plus, Receipt, Scale, Wallet } from "lucide-react"
import { actOnPettyCash, correctPettyCash, topUpPettyCash } from "@/app/actions/bd-petty-cash"
import {
  PETTY_CASH_METHODS,
  PETTY_CASH_STAGES,
  pettyCashCategoryLabel,
} from "@/lib/business-development/petty-cash"
import {
  bdInputClass,
  bdPrimaryButtonClass,
  bdSecondaryButtonClass,
  Field,
  FormDialog,
  formatRm,
  NoticeBar,
  RequestRow,
  RequestToolbar,
  type ApprovalAction,
  type BdNotice,
  type RequestTab,
} from "@/components/business-development/request-ui"
import { PettyCashForm } from "./PettyCashForm"
import type { LedgerRow, MoneyFlow, PettyCashRow, PettyCashUser } from "./types"

const LEDGER_STATUS = {
  TOP_UP: { label: "Received", className: "bg-emerald-50 text-emerald-700" },
  PAYMENT: { label: "Paid", className: "bg-sky-50 text-sky-700" },
  ADJUSTMENT: { label: "Corrected", className: "bg-amber-50 text-amber-800" },
} as const

const SHORT_LEDGER = 6

/** "+ RM 1,000.00" / "- RM 250.00" */
function signedRm(value: number): string {
  return `${value < 0 ? "-" : "+"} ${formatRm(Math.abs(value))}`
}

const displayDate = (day: string) => day.split("-").reverse().join("/")

export function PettyCashClient({
  today,
  requestsThisMonth,
  flow,
  requests,
  transactions,
  currentUser,
}: {
  today: string
  requestsThisMonth: number
  flow: MoneyFlow
  requests: PettyCashRow[]
  transactions: LedgerRow[]
  currentUser: PettyCashUser
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [notice, setNotice] = useState<BdNotice | null>(null)
  const [search, setSearch] = useState("")
  const [editing, setEditing] = useState<PettyCashRow | null>(null)
  const [formRound, setFormRound] = useState(0)
  const [dialog, setDialog] = useState<"TOP_UP" | "CORRECT" | null>(null)
  const [showAllLedger, setShowAllLedger] = useState(false)
  const formRef = useRef<HTMLDivElement>(null)
  const requestsRef = useRef<HTMLElement>(null)

  const isMine = (r: PettyCashRow) => r.requesterId === currentUser.id
  const needsMe = (r: PettyCashRow) =>
    (r.status === "PENDING_HOD" && currentUser.isHod) || (r.status === "PENDING_FINANCE" && currentUser.isFinance)
  const canEdit = (r: PettyCashRow) => r.status === "RETURNED_FOR_AMENDMENT" && isMine(r)

  const groups: Record<RequestTab, PettyCashRow[]> = {
    ACTION: requests.filter((r) => needsMe(r) || canEdit(r)),
    MINE: requests.filter(isMine),
    ALL: requests,
  }
  // People with work waiting see it before the form; everyone else comes here to submit.
  const [openedWithWork] = useState(groups.ACTION.length > 0)
  const [tab, setTab] = useState<RequestTab>(openedWithWork ? "ACTION" : currentUser.isReviewer ? "ALL" : "MINE")

  const query = search.trim().toLowerCase()
  const rows = groups[tab].filter((r) =>
    [r.referenceNo, r.requesterName, r.description, pettyCashCategoryLabel(r.category)]
      .join(" ")
      .toLowerCase()
      .includes(query),
  )

  const startForm = (row: PettyCashRow | null) => {
    setEditing(row)
    setFormRound((n) => n + 1)
    if (row) formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
  }

  const act = (row: PettyCashRow, action: ApprovalAction, remarks: string) => {
    const isPayment = action === "APPROVE" && row.status === "PENDING_FINANCE"
    if (isPayment) {
      const source =
        row.paymentMethod === "PETTY_CASH" ? "This comes out of the petty cash balance." : "Paid by bank transfer."
      const question = `Mark ${row.referenceNo} as paid?\n${formatRm(row.amount)} to ${row.requesterName}. ${source}`
      if (!window.confirm(question)) return
    }
    startTransition(async () => {
      const res = await actOnPettyCash({ requestId: row.id, action, remarks })
      if (!res.success) {
        setNotice({ tone: "error", text: res.error })
      } else {
        const done = isPayment
          ? "marked as paid"
          : action === "APPROVE"
            ? "approved and sent to Finance"
            : action === "REJECT"
              ? "rejected"
              : "returned to the requester"
        setNotice({ tone: "ok", text: `${row.referenceNo} ${done}.` })
      }
      router.refresh()
    })
  }

  const requestList = (
    <section ref={requestsRef} className="scroll-mt-20 space-y-3">
      <h2 className="text-base font-bold text-slate-900">{currentUser.isReviewer ? "Requests" : "My Requests"}</h2>
      <RequestToolbar
        tab={tab}
        onTab={setTab}
        counts={{
          ACTION: groups.ACTION.length,
          MINE: groups.MINE.length,
          ALL: currentUser.isReviewer ? groups.ALL.length : undefined,
        }}
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Search reference, name or purpose"
      />
      {rows.length > 0 ? (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {rows.map((r) => (
            <RequestRow
              key={r.id}
              referenceNo={r.referenceNo}
              title={r.description}
              meta={`${r.requesterName} · ${r.submittedAt}`}
              amount={r.amount}
              amountHint={r.paymentMethod === "BANK_TRANSFER" ? "bank transfer" : undefined}
              status={r.status}
              stages={PETTY_CASH_STAGES}
              reason={r.decisionNote}
              logs={r.logs}
              busy={isPending}
              onAct={needsMe(r) ? (action, remarks) => act(r, action, remarks) : undefined}
              approveLabel={r.status === "PENDING_FINANCE" ? "Mark as Paid" : "Approve"}
              actions={
                canEdit(r) && (
                  <button type="button" onClick={() => startForm(r)} className={bdPrimaryButtonClass}>
                    <Pencil className="h-4 w-4" /> Edit &amp; Resubmit
                  </button>
                )
              }
            >
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <Detail label="Category" value={pettyCashCategoryLabel(r.category)} />
                <Detail label="Date of expense" value={displayDate(r.expenseDate)} />
                <Detail label="Payment method" value={PETTY_CASH_METHODS.find((m) => m.id === r.paymentMethod)!.label} />
                <Detail label="Department" value={r.department} />
              </dl>
              <a
                href={`/api/business-development/petty-cash/${r.id}/receipt`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex max-w-full items-center gap-1.5 rounded-lg bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-200"
              >
                <Paperclip className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{r.receiptFileName}</span>
              </a>
            </RequestRow>
          ))}
        </ul>
      ) : (
        <p className="rounded-xl border border-dashed border-slate-200 bg-white px-4 py-10 text-center text-sm text-slate-500">
          {query ? "No request matches your search." : tab === "ACTION" ? "Nothing is waiting for you." : "No requests yet."}
        </p>
      )}
    </section>
  )

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Petty Cash Reimbursement</h1>
          <p className="mt-1 text-sm text-slate-500">
            Pay first, attach the receipt, get it back. Goes to HOD for approval, then Finance pays.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setTab(currentUser.isReviewer ? "ALL" : "MINE")
            requestsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
          }}
          className={bdSecondaryButtonClass}
        >
          <History className="h-4 w-4" /> View History
        </button>
      </header>

      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      <section className="grid gap-4 md:grid-cols-[1.4fr_1fr_1fr]">
        <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-teal-800 to-teal-600 p-5 text-white shadow-sm">
          <Wallet className="absolute -bottom-5 -right-3 h-28 w-28 -rotate-12 text-white/10" aria-hidden />
          <p className="text-sm font-medium text-teal-50">Available Balance</p>
          <p className="mt-1 text-3xl font-bold tabular-nums">{formatRm(flow.balance)}</p>
          {currentUser.isFinance ? (
            <div className="relative mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setDialog("TOP_UP")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-sm font-semibold text-teal-800 transition hover:bg-teal-50"
              >
                <Plus className="h-4 w-4" /> Top up
              </button>
              <button
                type="button"
                onClick={() => setDialog("CORRECT")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-white/25"
              >
                <Scale className="h-4 w-4" /> Correct balance
              </button>
            </div>
          ) : (
            <p className="mt-4 text-sm text-teal-50">Cash held by Finance for BD</p>
          )}
        </div>
        <SummaryCard icon={Receipt} label="Total Reimbursed" value={formatRm(flow.totalReimbursed)} />
        <SummaryCard
          icon={FileText}
          label={currentUser.isReviewer ? "Total Requests" : "My Requests"}
          value={String(requestsThisMonth)}
        />
      </section>

      {openedWithWork && requestList}

      <div ref={formRef} className="scroll-mt-20">
        <PettyCashForm
          key={formRound}
          editing={editing}
          today={today}
          onReset={() => startForm(null)}
          onSaved={(referenceNo) => {
            startForm(null)
            setNotice({ tone: "ok", text: `${referenceNo} sent to HOD for approval.` })
            window.scrollTo({ top: 0, behavior: "smooth" })
            router.refresh()
          }}
        />
      </div>

      <section className="grid items-start gap-4 lg:grid-cols-[320px_1fr]">
        <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Money Flow Summary</h2>
          <p className="text-xs text-slate-500">This month</p>
          <dl className="mt-3 space-y-2.5 text-sm">
            <FlowLine dot="bg-slate-300" label="Opening balance" value={formatRm(flow.openingBalance)} />
            <FlowLine dot="bg-emerald-500" label="Petty cash top-up" value={signedRm(flow.topUps)} />
            <FlowLine dot="bg-sky-500" label="Reimbursement paid" value={`- ${formatRm(flow.paidCash)}`} />
            {flow.corrections !== 0 && (
              <FlowLine dot="bg-amber-500" label="Balance correction" value={signedRm(flow.corrections)} />
            )}
          </dl>
          <div className="mt-4 flex items-baseline justify-between border-t border-slate-100 pt-3">
            <span className="text-sm font-semibold text-slate-900">Current Balance</span>
            <span className="text-xl font-bold tabular-nums text-teal-700">{formatRm(flow.balance)}</span>
          </div>
          {flow.paidByBank > 0 && (
            <p className="mt-2 text-xs text-slate-500">
              Another {formatRm(flow.paidByBank)} was paid by bank transfer, outside this balance.
            </p>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between px-5 pt-5">
            <h2 className="text-base font-bold text-slate-900">Recent Transactions</h2>
            {transactions.length > SHORT_LEDGER && (
              <button
                type="button"
                onClick={() => setShowAllLedger((v) => !v)}
                className="inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline"
              >
                {showAllLedger ? "Show less" : "View All"} <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
          {transactions.length > 0 ? (
            <div className={`mt-3 overflow-auto ${showAllLedger ? "max-h-[480px]" : ""}`}>
              <table className="w-full min-w-[560px] text-sm">
                <thead className="text-left text-xs text-slate-500">
                  <tr className="border-b border-slate-100">
                    <th className="px-5 py-2 font-semibold">Date</th>
                    <th className="px-2 py-2 font-semibold">Reference No.</th>
                    <th className="px-2 py-2 font-semibold">Description</th>
                    <th className="px-2 py-2 text-right font-semibold">Amount</th>
                    <th className="px-5 py-2 text-right font-semibold">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {(showAllLedger ? transactions : transactions.slice(0, SHORT_LEDGER)).map((t) => (
                    <tr key={t.id}>
                      <td className="whitespace-nowrap px-5 py-2.5 tabular-nums text-slate-500">{t.date}</td>
                      <td className="whitespace-nowrap px-2 py-2.5 font-medium text-slate-800">{t.referenceNo}</td>
                      <td className="px-2 py-2.5 text-slate-600">
                        <span className="uppercase">{t.description}</span>
                        {t.method === "BANK_TRANSFER" && (
                          <span className="block text-xs text-slate-400">Bank transfer</span>
                        )}
                      </td>
                      <td
                        className={`whitespace-nowrap px-2 py-2.5 text-right font-semibold tabular-nums ${
                          t.amount > 0 ? "text-emerald-700" : "text-slate-800"
                        }`}
                      >
                        {signedRm(t.amount)}
                      </td>
                      <td className="px-5 py-2.5 text-right">
                        <span
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${LEDGER_STATUS[t.type].className}`}
                        >
                          {LEDGER_STATUS[t.type].label}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="px-5 py-10 text-center text-sm text-slate-500">
              No money in or out yet. Finance starts with a top-up.
            </p>
          )}
        </div>
      </section>

      {!openedWithWork && requestList}

      {dialog && (
        <FundDialog
          kind={dialog}
          balance={flow.balance}
          onClose={() => setDialog(null)}
          onDone={(text) => {
            setDialog(null)
            setNotice({ tone: "ok", text })
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function SummaryCard({ icon: Icon, label, value }: { icon: typeof Wallet; label: string; value: string }) {
  return (
    <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-slate-500">
          {label}
          <span className="block text-xs text-slate-400">This month</span>
        </p>
        <span className="rounded-lg bg-teal-50 p-2 text-teal-700">
          <Icon className="h-5 w-5" />
        </span>
      </div>
      <p className="mt-3 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
    </div>
  )
}

function FlowLine({ dot, label, value }: { dot: string; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <dt className="flex flex-1 items-center gap-2 text-slate-600">
        <span className={`h-2.5 w-2.5 rounded-full ${dot}`} aria-hidden />
        {label}
      </dt>
      <dd className="font-semibold tabular-nums text-slate-900">{value}</dd>
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-slate-500">{label}</dt>
      <dd className="text-slate-800">{value}</dd>
    </div>
  )
}

function FundDialog({
  kind,
  balance,
  onClose,
  onDone,
}: {
  kind: "TOP_UP" | "CORRECT"
  balance: number
  onClose: () => void
  onDone: (message: string) => void
}) {
  const isTopUp = kind === "TOP_UP"
  const [isSaving, startSaving] = useTransition()
  const [amount, setAmount] = useState("")
  const [note, setNote] = useState("")
  const [error, setError] = useState("")

  const save = () =>
    startSaving(async () => {
      const res = isTopUp
        ? await topUpPettyCash({ amount, note })
        : await correctPettyCash({ countedCash: amount, reason: note })
      if (!res.success) setError(res.error)
      else onDone(isTopUp ? "Petty cash topped up." : "Balance corrected to the cash counted.")
    })

  return (
    <FormDialog
      title={isTopUp ? "Top up petty cash" : "Correct balance"}
      onClose={onClose}
      onSubmit={save}
      footer={
        <>
          <button type="button" onClick={onClose} className={bdSecondaryButtonClass}>
            Cancel
          </button>
          <button type="submit" disabled={isSaving} className={bdPrimaryButtonClass}>
            {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
            {isTopUp ? "Add top-up" : "Save correction"}
          </button>
        </>
      }
    >
      <p className="text-sm text-slate-600">
        Balance in the system: <strong className="tabular-nums text-slate-900">{formatRm(balance)}</strong>.{" "}
        {isTopUp
          ? "Enter only the cash being added."
          : "Count the cash and enter what is really there; the difference is recorded with your reason."}
      </p>
      <Field label={isTopUp ? "Amount added (RM)" : "Cash counted (RM)"} required>
        <input
          autoFocus
          required
          inputMode="decimal"
          pattern="[0-9,]+(\.[0-9]{1,2})?"
          title="Numbers only, for example 1000.00"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          placeholder={isTopUp ? "1000.00" : "480.00"}
          className={`${bdInputClass} tabular-nums`}
        />
      </Field>
      <Field label={isTopUp ? "Note" : "Reason"} required={!isTopUp}>
        <input
          required={!isTopUp}
          maxLength={200}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={isTopUp ? "Petty cash top-up" : "Why is the balance different?"}
          className={bdInputClass}
        />
      </Field>
      {error && (
        <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800">
          {error}
        </p>
      )}
    </FormDialog>
  )
}
