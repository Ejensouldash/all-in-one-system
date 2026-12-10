"use client"

import { useState } from "react"
import { Loader2, MessageCircle, X } from "lucide-react"
import { bdInputClass, bdPrimaryButtonClass, bdSecondaryButtonClass } from "@/components/business-development/request-ui"
import {
  CAR_REQUEST_URL,
  CAR_STATUS_META,
  carDisplayStatus,
  formatCarDateTime,
  formatCarPeriod,
  whatsappLink,
  type CarAction,
} from "@/lib/business-development/car-booking"
import type { Booking, Vehicle } from "./types"

export type ActOnBooking = (booking: Booking, action: CarAction, extra?: { note?: string; vehicleId?: string }) => void

export function BookingDialog({
  booking: b,
  vehicles,
  now,
  busy,
  error,
  onAct,
  onClose,
}: {
  booking: Booking
  vehicles: Vehicle[]
  now: Date
  busy: boolean
  error: string | null
  onAct: ActOnBooking
  onClose: () => void
}) {
  const [vehicleId, setVehicleId] = useState(b.vehicleId)
  const [asking, setAsking] = useState<"REJECT" | "CANCEL" | null>(null)
  const [note, setNote] = useState("")

  const status = carDisplayStatus(b, now)
  const meta = CAR_STATUS_META[status]
  const vehicle = vehicles.find((v) => v.id === b.vehicleId)
  const steps = [
    { label: "Request submitted", at: b.createdAt, by: b.staffName },
    { label: status === "REJECTED" ? "Rejected" : "Approved", at: b.decidedAt, by: b.decidedByName },
    { label: "Key collected", at: b.keyCollectedAt, by: null },
    { label: "Staff marked as returned", at: b.returnReportedAt, by: null },
    { label: "Return confirmed", at: b.returnConfirmedAt, by: b.returnConfirmedByName },
  ].filter((step) => step.at)
  const message = `Salam ${b.staffName}. Tempahan kereta ${vehicle?.name || ""} ${vehicle?.plateNo || ""} (${formatCarPeriod(b.startAt, b.endAt)}): ${meta.publicLabel}. ${CAR_REQUEST_URL}/${b.publicToken}`

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/50 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={b.referenceNo}
        className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm text-slate-500">{b.referenceNo}</p>
            <h2 className="text-lg font-bold text-slate-900">{b.staffName}</h2>
            <span className={`mt-1.5 inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${meta.badgeClass}`}>
              {meta.label}
            </span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="text-slate-400 hover:text-slate-700">
            <X className="h-5 w-5" />
          </button>
        </div>

        <dl className="mt-4 space-y-2 text-sm">
          {[
            ["Car", vehicle ? `${vehicle.name} ${vehicle.plateNo}` : ""],
            ["Time", formatCarPeriod(b.startAt, b.endAt)],
            ["Destination", b.destination],
            ["Purpose", b.purpose],
            ["Department", b.department],
            ["Phone", b.phone],
            ["Admin note", b.decisionNote],
          ]
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <div key={label} className="grid grid-cols-[6.5rem_1fr] gap-2">
                <dt className="text-slate-500">{label}</dt>
                <dd className="whitespace-pre-line break-words font-medium text-slate-900">{value}</dd>
              </div>
            ))}
        </dl>

        <ol className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-sm">
          {steps.map((step) => (
            <li key={step.label} className="flex flex-wrap justify-between gap-x-3 text-slate-600">
              <span>
                {step.label}
                {step.by && ` by ${step.by}`}
              </span>
              <span className="tabular-nums text-slate-500">{step.at && formatCarDateTime(step.at)}</span>
            </li>
          ))}
        </ol>

        {error && (
          <p role="alert" className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800">
            {error}
          </p>
        )}

        {b.status === "PENDING" && !asking && (
          <label className="mt-4 block">
            <span className="mb-1 block text-xs font-semibold text-slate-600">Car to give</span>
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={bdInputClass}>
              {vehicles
                .filter((v) => v.isActive || v.id === b.vehicleId)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} {v.plateNo}
                  </option>
                ))}
            </select>
          </label>
        )}

        {asking ? (
          <form
            className="mt-4 space-y-2"
            onSubmit={(e) => {
              e.preventDefault()
              onAct(b, asking, { note })
            }}
          >
            <input
              autoFocus
              required={asking === "REJECT"}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={asking === "REJECT" ? "Why is this rejected?" : "Reason (optional)"}
              className={bdInputClass}
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {asking === "REJECT" ? "Reject request" : "Cancel booking"}
              </button>
              <button type="button" onClick={() => setAsking(null)} className={bdSecondaryButtonClass}>
                Back
              </button>
            </div>
          </form>
        ) : (
          <div className="mt-5 flex flex-wrap gap-2">
            {b.status === "PENDING" && (
              <>
                <button type="button" disabled={busy} onClick={() => onAct(b, "APPROVE", { vehicleId })} className={bdPrimaryButtonClass}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Approve
                </button>
                <button type="button" disabled={busy} onClick={() => setAsking("REJECT")} className={`${bdSecondaryButtonClass} text-rose-600`}>
                  Reject
                </button>
              </>
            )}
            {b.status === "APPROVED" && (
              <>
                <button type="button" disabled={busy} onClick={() => onAct(b, "COLLECT_KEY")} className={bdPrimaryButtonClass}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" />} Key handed over
                </button>
                <button type="button" disabled={busy} onClick={() => setAsking("CANCEL")} className={`${bdSecondaryButtonClass} text-rose-600`}>
                  Cancel booking
                </button>
              </>
            )}
            {(b.status === "KEY_COLLECTED" || b.status === "RETURN_REPORTED") && (
              <button type="button" disabled={busy} onClick={() => onAct(b, "CONFIRM_RETURN")} className={bdPrimaryButtonClass}>
                {busy && <Loader2 className="h-4 w-4 animate-spin" />} Confirm return
              </button>
            )}
            <a href={whatsappLink(b.phone, message)} target="_blank" rel="noreferrer" className={bdSecondaryButtonClass}>
              <MessageCircle className="h-4 w-4 text-emerald-600" /> WhatsApp
            </a>
          </div>
        )}
      </div>
    </div>
  )
}
