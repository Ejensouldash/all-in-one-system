"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { Loader2, Pencil, Plus, Receipt, Trash2 } from "lucide-react"
import { bdAdvanceStages } from "@/lib/business-development/constants"
import { actOnBdAdvance, createOrResubmitBdAdvance } from "@/app/actions/business-development"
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
  type RequestLog,
  type RequestTab,
} from "@/components/business-development/request-ui"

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
  customerId: string
  customerName: string | null
  claimReferenceNo: string | null
  submittedAt: string
  participants: Array<{ staffName: string; dailyRate: number; daysCount: number; amount: number }>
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
  isSuperAdmin: boolean
  canClaim: boolean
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

  const needsMe = (a: AdvanceRow) =>
    (a.status === "PENDING_HOD" && currentUser.isHod) ||
    (a.status === "PENDING_COO" && currentUser.isCoo) ||
    (a.status === "PENDING_FINANCE" && currentUser.isFinance)
  const canEdit = (a: AdvanceRow) =>
    a.status === "RETURNED_FOR_AMENDMENT" && (a.requesterId === currentUser.id || currentUser.isSuperAdmin)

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

  const act = (advance: AdvanceRow, action: ApprovalAction, remarks: string) => {
    startTransition(async () => {
      const res = await actOnBdAdvance({ advanceId: advance.id, action, remarks })
      if (!res.success) {
        setNotice({ tone: "error", text: res.error || "The request could not be updated." })
        return
      }
      const done = action === "APPROVE" ? "approved" : action === "REJECT" ? "rejected" : "returned to the requester"
      setNotice({ tone: "ok", text: `${advance.referenceNo} ${done}.` })
      router.refresh()
    })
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
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          {rows.map((a) => (
            <RequestRow
              key={a.id}
              referenceNo={a.referenceNo}
              title={[a.eventName, a.destination].filter(Boolean).join(" — ")}
              meta={`${a.requesterName} · ${a.submittedAt}`}
              amount={a.totalAmount}
              status={a.status}
              stages={bdAdvanceStages(a.requiresCooApproval)}
              reason={
                a.status === "REJECTED"
                  ? a.rejectionReason
                  : a.status === "RETURNED_FOR_AMENDMENT"
                    ? a.amendmentNotes
                    : null
              }
              pdfHref={`/api/business-development/advances/${a.id}/pdf`}
              logs={a.logs}
              busy={isPending}
              onAct={needsMe(a) ? (action, remarks) => act(a, action, remarks) : undefined}
              actions={
                <>
                  {canEdit(a) && (
                    <button type="button" onClick={() => setForm({ editing: a })} className={bdPrimaryButtonClass}>
                      <Pencil className="h-4 w-4" /> Edit &amp; Resubmit
                    </button>
                  )}
                  {currentUser.canClaim &&
                    !a.claimReferenceNo &&
                    (a.status === "APPROVED" || a.status === "PENDING_FINANCE") &&
                    (a.requesterId === currentUser.id || currentUser.isSuperAdmin) && (
                      <Link
                        href={`/business-development/claims?advance=${a.id}`}
                        className={`${bdSecondaryButtonClass} text-teal-700`}
                      >
                        <Receipt className="h-4 w-4" /> Create Claim
                      </Link>
                    )}
                </>
              }
            >
              <AdvanceDetails advance={a} />
            </RequestRow>
          ))}
        </ul>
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
          onSaved={(referenceNo) => {
            setForm(null)
            setNotice({ tone: "ok", text: `${referenceNo} sent to HOD for approval.` })
            router.refresh()
          }}
        />
      )}
    </div>
  )
}

function AdvanceDetails({ advance: a }: { advance: AdvanceRow }) {
  const meals = a.participants.map((p) => `${p.staffName} RM ${p.dailyRate} × ${p.daysCount}`).join(", ")
  const lines = [
    { label: "Accommodation", note: a.accommodationNote, amount: a.accommodationAmount },
    { label: "Meal Allowance", note: meals, amount: a.mealAllowanceTotal },
    { label: "Toll | Parking", note: a.tollParkingNote, amount: a.tollParkingAmount },
    { label: "Petrol | Diesel", note: a.petrolDieselNote, amount: a.petrolDieselAmount },
    { label: "Sample purchase", note: "", amount: a.sampleAllocationAmount },
    { label: "Others", note: "", amount: a.otherAmount },
  ].filter((line) => line.amount > 0 || line.note)

  return (
    <>
      <p className="text-sm text-slate-600">
        {shortDate(a.activityDateFrom)}
        {a.activityDateTo !== a.activityDateFrom && ` to ${shortDate(a.activityDateTo)}`}
        {" · "}
        <span className="uppercase">{a.department}</span> · {a.companyEntity}
        {a.customerName && <span className="uppercase"> · {a.customerName}</span>}
        {a.claimReferenceNo && ` · Claimed in ${a.claimReferenceNo}`}
      </p>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-slate-100">
          {lines.map((line) => (
            <tr key={line.label}>
              <td className="w-36 py-1.5 pr-3 align-top text-slate-500">{line.label}</td>
              <td className="py-1.5 pr-3 uppercase text-slate-800">{line.note}</td>
              <td className="whitespace-nowrap py-1.5 text-right align-top tabular-nums text-slate-900">
                {formatRm(line.amount)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {a.remarks && <p className="whitespace-pre-line text-sm uppercase text-slate-600">{a.remarks}</p>}
    </>
  )
}

type StaffLine = { staffName: string; dailyRate: string; daysCount: string }

/** Days between two yyyy-mm-dd dates, counting both ends. */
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
  onSaved: (referenceNo: string) => void
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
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

  // Changing the trip dates moves the meal days along with them; each day count can still be edited after.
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
      if (res.success) onSaved(res.referenceNo || "")
      else setError(res.error || "The request could not be sent.")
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
