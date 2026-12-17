"use client"

import { useState, useTransition } from "react"
import { Loader2, Paperclip, Plus, Trash2, Upload, X } from "lucide-react"
import { BD_CLAIM_CATEGORIES, computeClaimReconciliation } from "@/lib/business-development/constants"
import { createOrResubmitBdClaim } from "@/app/actions/business-development"
import {
  bdInputClass,
  bdPrimaryButtonClass,
  bdSecondaryButtonClass,
  Field,
  FormDialog,
  formatRm,
} from "@/components/business-development/request-ui"
import { RECEIPT_ACCEPT, uploadReceipts, type ReceiptFile } from "./receipts"
import type { AdvanceOption, ClaimRow, CurrentUser } from "./types"

type ItemLine = { expenseDate: string; category: string; description: string; staffName: string; amount: string }

const EMPTY_ITEM: ItemLine = { expenseDate: "", category: "", description: "", staffName: "", amount: "" }

/** Turns an approved advance into claim lines, so staff only correct the amounts they actually spent. */
function itemsFromAdvance(a: AdvanceOption): ItemLine[] {
  const line = (category: string, description: string, amount: number, staffName = ""): ItemLine => ({
    ...EMPTY_ITEM,
    category,
    description,
    staffName,
    amount: String(amount),
  })
  const meals = a.participants
    .filter((p) => p.amount > 0)
    .map((p) => line("MEAL_ALLOWANCE", `RM ${p.dailyRate} X ${p.daysCount} DAYS`, p.amount, p.staffName))
  // Advances filed before every advance had a staff list only carry the meal total.
  if (meals.length === 0 && a.mealAllowanceTotal > 0) meals.push(line("MEAL_ALLOWANCE", "", a.mealAllowanceTotal))

  return [
    ...(a.accommodationAmount > 0 ? [line("HOTEL", a.accommodationNote, a.accommodationAmount)] : []),
    ...meals,
    ...(a.tollParkingAmount > 0
      ? [line("OTHERS_TOLL_PARKING_TAXI", a.tollParkingNote || "TOLL / PARKING", a.tollParkingAmount)]
      : []),
    ...(a.petrolDieselAmount > 0
      ? [line("MILEAGE", a.petrolDieselNote || "PETROL / DIESEL", a.petrolDieselAmount)]
      : []),
    ...(a.sampleAllocationAmount > 0 ? [line("PURCHASE_OF_ITEMS", "SAMPLES", a.sampleAllocationAmount)] : []),
    ...(a.otherAmount > 0 ? [line("OTHERS_TOLL_PARKING_TAXI", "OTHERS", a.otherAmount)] : []),
  ]
}

function fieldsFromAdvance(a: AdvanceOption) {
  return {
    advanceRequestId: a.id,
    companyEntity: a.companyEntity,
    department: a.department,
    personTeamLabel: a.personLabel,
    eventName: a.eventName,
    venue: a.destination,
    eventDateFrom: a.activityDateFrom,
    eventDateTo: a.activityDateTo,
  }
}

export function ClaimForm({
  editing,
  startAdvance,
  advances,
  currentUser,
  onClose,
  onSaved,
}: {
  editing: ClaimRow | null
  startAdvance: AdvanceOption | null
  advances: AdvanceOption[]
  currentUser: CurrentUser
  onClose: () => void
  onSaved: (referenceNo: string, failedReceipts: string[]) => void
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [receipts, setReceipts] = useState<ReceiptFile[]>([])
  const [existingReceipts, setExistingReceipts] = useState(editing?.receipts ?? [])
  const [deletingExistingId, setDeletingExistingId] = useState<string | null>(null)
  const [form, setForm] = useState(() => ({
    advanceRequestId: editing?.advanceRequestId || "",
    companyEntity: editing?.companyEntity || "BOMSB",
    department: editing?.department || currentUser.department,
    personTeamLabel: editing?.personTeamLabel || currentUser.name,
    eventName: editing?.eventName || "",
    venue: editing?.venue || "",
    eventDateFrom: editing?.eventDateFrom || "",
    eventDateTo: editing?.eventDateTo || "",
    // Only for an advance kept on paper; a linked advance supplies its own amount.
    advanceClaimTotal:
      editing && !editing.advanceRequestId && editing.advanceClaimTotal ? String(editing.advanceClaimTotal) : "",
    remarks: editing?.remarks || "",
    ...(startAdvance ? fieldsFromAdvance(startAdvance) : {}),
  }))
  const [items, setItems] = useState<ItemLine[]>(() => {
    if (startAdvance) return itemsFromAdvance(startAdvance)
    if (editing) {
      return editing.items.map((i) => ({
        expenseDate: i.expenseDate,
        category: i.category,
        description: i.description,
        staffName: i.staffName,
        amount: String(i.amount),
      }))
    }
    return [EMPTY_ITEM]
  })

  const linked = advances.find((a) => a.id === form.advanceRequestId)
  const advanceTotal = linked ? linked.totalAmount : Number(form.advanceClaimTotal) || 0
  const { totalExpenses, balanceToClaim } = computeClaimReconciliation(
    items.map((i) => Number(i.amount) || 0),
    advanceTotal,
  )

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((f) => ({ ...f, [key]: e.target.value }))
  const setItem = (index: number, patch: Partial<ItemLine>) =>
    setItems((list) => list.map((item, i) => (i === index ? { ...item, ...patch } : item)))

  const chooseAdvance = (id: string) => {
    const advance = advances.find((a) => a.id === id)
    if (!advance) {
      setForm((f) => ({ ...f, advanceRequestId: "" }))
      return
    }
    setForm((f) => ({ ...f, ...fieldsFromAdvance(advance) }))
    // Lines already typed are kept; the advance only fills an empty form.
    if (items.every((i) => !i.amount && !i.description)) setItems(itemsFromAdvance(advance))
  }

  const submit = () => {
    setError(null)
    startTransition(async () => {
      const res = await createOrResubmitBdClaim({
        ...form,
        id: editing?.id,
        advanceRequestId: form.advanceRequestId || null,
        advanceClaimTotal: advanceTotal,
        items: items.map((i) => ({ ...i, amount: Number(i.amount) })),
      })
      if (!res.success || !res.id) {
        setError(res.error || "The claim could not be sent.")
        return
      }
      onSaved(res.referenceNo || "", await uploadReceipts(res.id, receipts))
    })
  }

  return (
    <FormDialog
      title={editing ? `Edit ${editing.referenceNo}` : "New Claim"}
      onClose={onClose}
      onSubmit={submit}
      footer={
        <>
          <p className="text-sm text-slate-500">
            {formatRm(totalExpenses)} spent
            {advanceTotal > 0 && ` − ${formatRm(advanceTotal)} advance`}
            <span className="block text-base font-bold tabular-nums text-slate-900">
              {balanceToClaim < 0 ? "Return to company" : "To claim"} {formatRm(Math.abs(balanceToClaim))}
            </span>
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
        <Field label="Advance taken for this">
          <select
            value={form.advanceRequestId}
            onChange={(e) => chooseAdvance(e.target.value)}
            className={bdInputClass}
          >
            <option value="">None</option>
            {advances.map((a) => (
              <option key={a.id} value={a.id}>
                {a.referenceNo} · {a.eventName || a.destination} · {formatRm(a.totalAmount)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Advance amount (RM)">
          {linked ? (
            <input disabled value={linked.totalAmount.toFixed(2)} className={`${bdInputClass} text-right`} />
          ) : (
            <input
              type="number"
              min={0}
              step="0.01"
              value={form.advanceClaimTotal}
              onChange={set("advanceClaimTotal")}
              placeholder="0.00"
              className={`${bdInputClass} text-right`}
            />
          )}
        </Field>
        <Field label="Event / purpose">
          <input value={form.eventName} onChange={set("eventName")} className={bdInputClass} />
        </Field>
        <Field label="Place">
          <input value={form.venue} onChange={set("venue")} className={bdInputClass} />
        </Field>
        <Field label="Date from">
          <input type="date" value={form.eventDateFrom} onChange={set("eventDateFrom")} className={bdInputClass} />
        </Field>
        <Field label="Date to">
          <input
            type="date"
            min={form.eventDateFrom}
            value={form.eventDateTo}
            onChange={set("eventDateTo")}
            className={bdInputClass}
          />
        </Field>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-slate-900">Expenses</h3>
        {linked && (
          <p className="text-xs text-slate-500">
            Filled from the advance. Change each amount to what was really spent.
          </p>
        )}
        <div className="mt-2 space-y-2">
          {items.map((item, index) => (
            <div key={index} className="rounded-xl border border-slate-200 p-3">
              <div className="grid grid-cols-[1fr_7rem_2rem] items-center gap-2">
                <select
                  required
                  aria-label={`Expense ${index + 1} type`}
                  value={item.category}
                  onChange={(e) => setItem(index, { category: e.target.value })}
                  className={bdInputClass}
                >
                  <option value="" disabled>
                    Choose type
                  </option>
                  {BD_CLAIM_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  inputMode="decimal"
                  placeholder="RM 0.00"
                  aria-label={`Expense ${index + 1} amount in RM`}
                  value={item.amount}
                  onChange={(e) => setItem(index, { amount: e.target.value })}
                  className={`${bdInputClass} text-right`}
                />
                {items.length > 1 && (
                  <button
                    type="button"
                    aria-label={`Remove expense ${index + 1}`}
                    onClick={() => setItems((list) => list.filter((_, i) => i !== index))}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_11rem_9.5rem]">
                <input
                  placeholder="Details"
                  aria-label={`Expense ${index + 1} details`}
                  value={item.description}
                  onChange={(e) => setItem(index, { description: e.target.value })}
                  className={bdInputClass}
                />
                <input
                  placeholder="Staff (optional)"
                  aria-label={`Expense ${index + 1} staff`}
                  value={item.staffName}
                  onChange={(e) => setItem(index, { staffName: e.target.value })}
                  className={bdInputClass}
                />
                <input
                  type="date"
                  aria-label={`Expense ${index + 1} date (optional)`}
                  value={item.expenseDate}
                  onChange={(e) => setItem(index, { expenseDate: e.target.value })}
                  className={bdInputClass}
                />
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() => setItems((list) => [...list, EMPTY_ITEM])}
          className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-teal-700 hover:underline"
        >
          <Plus className="h-4 w-4" /> Add expense
        </button>
      </section>

      <section>
        <h3 className="text-sm font-semibold text-slate-900">Receipts</h3>
        <p className="text-xs text-slate-500">
          Highlight the relevant lines on a Touch &apos;n Go statement before attaching it. Uploaded receipts are automatically bundled into the Claim PDF.
        </p>
        {existingReceipts.length > 0 && (
          <ul className="mt-2 space-y-1.5">
            {existingReceipts.map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                <Paperclip className="h-3.5 w-3.5 shrink-0 text-teal-600" />
                <a
                  href={`/api/business-development/claims/receipts/${r.id}`}
                  target="_blank"
                  rel="noreferrer"
                  className="min-w-0 flex-1 truncate font-semibold text-slate-700 hover:underline"
                >
                  {r.fileName}
                </a>
                {r.isTngStatement && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-black text-amber-900">TNG</span>}
                <button
                  type="button"
                  disabled={deletingExistingId === r.id}
                  aria-label={`Delete ${r.fileName}`}
                  onClick={async () => {
                    setDeletingExistingId(r.id)
                    try {
                      const res = await fetch(`/api/business-development/claims/receipts/${r.id}`, { method: "DELETE" })
                      if (res.ok) setExistingReceipts((list) => list.filter((x) => x.id !== r.id))
                    } finally {
                      setDeletingExistingId(null)
                    }
                  }}
                  className="text-slate-400 hover:text-rose-600"
                >
                  {deletingExistingId === r.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                </button>
              </li>
            ))}
          </ul>
        )}
        <ul className="mt-2 space-y-1.5">
          {receipts.map((r, index) => (
            <li key={index} className="flex items-center gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm">
              <Paperclip className="h-4 w-4 shrink-0 text-slate-400" />
              <span className="min-w-0 flex-1 truncate text-slate-700">{r.file.name}</span>
              <label className="flex shrink-0 items-center gap-1.5 text-xs text-slate-600">
                <input
                  type="checkbox"
                  checked={r.isTng}
                  onChange={(e) =>
                    setReceipts((list) => list.map((x, i) => (i === index ? { ...x, isTng: e.target.checked } : x)))
                  }
                />
                TNG statement
              </label>
              <button
                type="button"
                aria-label={`Remove ${r.file.name}`}
                onClick={() => setReceipts((list) => list.filter((_, i) => i !== index))}
                className="text-slate-400 hover:text-rose-600"
              >
                <X className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        <label className={`${bdSecondaryButtonClass} mt-2 cursor-pointer`}>
          <Upload className="h-4 w-4" /> Attach receipts
          <input
            type="file"
            multiple
            accept={RECEIPT_ACCEPT}
            className="sr-only"
            onChange={(e) => {
              const picked = Array.from(e.target.files || [], (file) => ({ file, isTng: false }))
              setReceipts((list) => [...list, ...picked])
              e.target.value = ""
            }}
          />
        </label>
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <Field label="Name on form">
          <input value={form.personTeamLabel} onChange={set("personTeamLabel")} className={bdInputClass} />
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
        <Field label="Remarks" className="sm:col-span-2">
          <textarea rows={2} value={form.remarks} onChange={set("remarks")} className={bdInputClass} />
        </Field>
      </section>
    </FormDialog>
  )
}
