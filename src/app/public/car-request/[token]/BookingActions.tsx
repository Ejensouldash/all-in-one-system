"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { KeyRound, Loader2 } from "lucide-react"
import { updateOwnCarBooking } from "@/app/actions/bd-car-public"
import type { CarBookingStatus } from "@/lib/business-development/car-booking"

type OwnAction = "COLLECT_KEY" | "REPORT_RETURN" | "CANCEL"

const CONFIRM_TEXT: Record<OwnAction, string> = {
  COLLECT_KEY: "Sahkan anda sudah pegang kunci kereta ini?",
  REPORT_RETURN: "Sahkan kereta dan kunci sudah dipulangkan?",
  CANCEL: "Batalkan tempahan ini?",
}

export function BookingActions({ token, status, ended }: { token: string; status: CarBookingStatus; ended: boolean }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [asking, setAsking] = useState<OwnAction | null>(null)
  const [error, setError] = useState<string | null>(null)

  const main: { action: OwnAction; label: string } | null =
    status === "APPROVED" && !ended
      ? { action: "COLLECT_KEY", label: "Dah Ambil Kunci" }
      : status === "KEY_COLLECTED"
        ? { action: "REPORT_RETURN", label: "Dah Pulang" }
        : null
  const canCancel = status === "PENDING" || (status === "APPROVED" && !ended)

  const run = (action: OwnAction) => {
    setError(null)
    startTransition(async () => {
      const res = await updateOwnCarBooking(token, action).catch(() => ({
        success: false,
        error: "Tiada sambungan internet. Sila cuba lagi.",
      }))
      setAsking(null)
      if (!res.success) setError(res.error || "Tidak berjaya. Sila cuba lagi.")
      router.refresh()
    })
  }

  if (!main && !canCancel && !error) return null

  return (
    <div className="mt-5 space-y-3">
      {error && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </p>
      )}
      {asking ? (
        <div className="rounded-xl border border-slate-200 p-4">
          <p className="font-semibold text-slate-900">{CONFIRM_TEXT[asking]}</p>
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={isPending}
              onClick={() => setAsking(null)}
              className="rounded-xl border border-slate-300 px-4 py-3 font-semibold text-slate-700"
            >
              Belum
            </button>
            <button
              type="button"
              disabled={isPending}
              onClick={() => run(asking)}
              className={`flex items-center justify-center gap-2 rounded-xl px-4 py-3 font-semibold text-white disabled:opacity-60 ${
                asking === "CANCEL" ? "bg-rose-600" : "bg-teal-600"
              }`}
            >
              {isPending && <Loader2 className="h-5 w-5 animate-spin" />} Ya
            </button>
          </div>
        </div>
      ) : (
        <>
          {main && (
            <button
              type="button"
              onClick={() => setAsking(main.action)}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3.5 text-base font-semibold text-white shadow-sm"
            >
              <KeyRound className="h-5 w-5" /> {main.label}
            </button>
          )}
          {canCancel && (
            <button
              type="button"
              onClick={() => setAsking("CANCEL")}
              className="w-full rounded-xl px-4 py-2 text-sm font-semibold text-rose-600"
            >
              Batalkan tempahan
            </button>
          )}
        </>
      )}
    </div>
  )
}
