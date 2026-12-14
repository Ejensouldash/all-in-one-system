"use client"

import { useState } from "react"
import { CloudUpload, FileText, Info, Loader2, Send, X } from "lucide-react"
import { compressImage } from "@/lib/compressImage"
import {
  PETTY_CASH_CATEGORIES,
  PETTY_CASH_METHODS,
  type PettyCashMethod,
} from "@/lib/business-development/petty-cash"
import {
  bdInputClass,
  bdPrimaryButtonClass,
  bdSecondaryButtonClass,
  Field,
} from "@/components/business-development/request-ui"
import { RECEIPT_ACCEPT } from "../claims/receipts"
import type { PettyCashRow } from "./types"

const MAX_RECEIPT_BYTES = 4 * 1024 * 1024

/** New request, or a returned one being corrected. Give it a new `key` to start from scratch. */
export function PettyCashForm({
  editing,
  today,
  onSaved,
  onReset,
}: {
  editing: PettyCashRow | null
  today: string
  onSaved: (referenceNo: string) => void
  onReset: () => void
}) {
  const [category, setCategory] = useState(editing?.category ?? "")
  const [description, setDescription] = useState(editing?.description ?? "")
  const [expenseDate, setExpenseDate] = useState(editing?.expenseDate ?? today)
  const [amount, setAmount] = useState(editing ? editing.amount.toFixed(2) : "")
  const [method, setMethod] = useState<PettyCashMethod>(editing?.paymentMethod ?? "PETTY_CASH")
  const [receipt, setReceipt] = useState<File | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState("")

  const chooseReceipt = async (file: File | undefined) => {
    if (!file) return
    if (!RECEIPT_ACCEPT.split(",").includes(file.type)) {
      setError("The receipt must be a JPG, PNG or PDF file.")
      return
    }
    const ready = await compressImage(file)
    if (ready.size > MAX_RECEIPT_BYTES) {
      setError("The receipt is larger than 4 MB. Use a smaller file or a photo.")
      return
    }
    setError("")
    setReceipt(ready)
  }

  const submit = async () => {
    if (!receipt && !editing) {
      setError("Attach the receipt.")
      return
    }
    setIsSaving(true)
    setError("")
    try {
      const body = new FormData()
      if (editing) body.append("id", editing.id)
      body.append("category", category)
      body.append("description", description)
      body.append("expenseDate", expenseDate)
      body.append("amount", amount)
      body.append("paymentMethod", method)
      if (receipt) body.append("receipt", receipt)
      const res = await fetch("/api/business-development/petty-cash", { method: "POST", body })
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        setError(data?.error || `The request could not be submitted (${res.status}).`)
        return
      }
      onSaved(data.referenceNo)
    } catch {
      setError("No connection. Your request was not submitted.")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        void submit()
      }}
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
    >
      <h2 className="text-base font-bold text-slate-900">
        {editing ? `Edit ${editing.referenceNo}` : "Reimbursement Form"}
      </h2>

      <div className="mt-4 grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-4 sm:grid-cols-2">
          <Field label="Expense Category" required>
            <select required value={category} onChange={(e) => setCategory(e.target.value)} className={bdInputClass}>
              <option value="">Select category</option>
              {PETTY_CASH_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Date of Expense" required>
            <input
              type="date"
              required
              max={today}
              value={expenseDate}
              onChange={(e) => setExpenseDate(e.target.value)}
              className={bdInputClass}
            />
          </Field>
          <Field label="Purpose / Description" required className="sm:col-span-2">
            <textarea
              required
              rows={3}
              maxLength={500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Meeting lunch, parking, office supplies"
              className={bdInputClass}
            />
          </Field>
          <Field label="Amount (RM)" required>
            <input
              required
              inputMode="decimal"
              pattern="[0-9,]+(\.[0-9]{1,2})?"
              title="Numbers only, for example 50.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 50.00"
              className={`${bdInputClass} tabular-nums`}
            />
          </Field>
          <fieldset>
            <legend className="mb-1 text-xs font-semibold text-slate-600">
              Payment Method<span className="text-rose-500"> *</span>
            </legend>
            <div className="flex flex-col gap-2 pt-1">
              {PETTY_CASH_METHODS.map((m) => (
                <label key={m.id} className="flex cursor-pointer items-center gap-2 text-sm text-slate-700">
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={method === m.id}
                    onChange={() => setMethod(m.id)}
                    className="h-4 w-4 accent-teal-600"
                  />
                  {m.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <div>
          <p className="mb-1 text-xs font-semibold text-slate-600">
            Attach Receipt{!editing && <span className="text-rose-500"> *</span>}
          </p>
          <label
            onDragOver={(e) => {
              e.preventDefault()
              setIsDragging(true)
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault()
              setIsDragging(false)
              void chooseReceipt(e.dataTransfer.files[0])
            }}
            className={`flex min-h-40 cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-6 text-center transition focus-within:border-teal-500 focus-within:ring-2 focus-within:ring-teal-100 ${
              isDragging ? "border-teal-500 bg-teal-50" : "border-slate-200 bg-slate-50 hover:border-teal-300"
            }`}
          >
            <CloudUpload className="h-8 w-8 text-teal-600" />
            <span className="mt-2 text-sm font-semibold text-slate-800">
              Drag &amp; drop receipt here or <span className="text-teal-700 underline">browse files</span>
            </span>
            <span className="mt-1 text-xs text-slate-500">JPG, PNG or PDF, up to 4 MB</span>
            <input
              type="file"
              accept={RECEIPT_ACCEPT}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0]
                e.target.value = ""
                void chooseReceipt(file)
              }}
            />
          </label>

          {receipt ? (
            <p className="mt-2 flex items-center gap-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">
              <FileText className="h-4 w-4 shrink-0" />
              <span className="min-w-0 flex-1 truncate">{receipt.name}</span>
              <button type="button" onClick={() => setReceipt(null)} aria-label="Remove receipt">
                <X className="h-4 w-4" />
              </button>
            </p>
          ) : (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-slate-500">
              <Info className="mt-px h-3.5 w-3.5 shrink-0" />
              {editing
                ? `${editing.receiptFileName} is kept unless you attach another file.`
                : "Please attach the receipt for verification."}
            </p>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm font-medium text-rose-800">
          {error}
        </p>
      )}

      <div className="mt-5 flex justify-end gap-2">
        <button type="button" onClick={onReset} disabled={isSaving} className={bdSecondaryButtonClass}>
          {editing ? "Cancel edit" : "Reset"}
        </button>
        <button type="submit" disabled={isSaving} className={bdPrimaryButtonClass}>
          {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          {editing ? "Resubmit" : "Submit Reimbursement"}
        </button>
      </div>
    </form>
  )
}
