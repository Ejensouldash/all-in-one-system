import Link from "next/link"
import { prisma } from "@/lib/prisma"
import {
  CAR_STATUS_META,
  carDisplayStatus,
  formatCarDateTime,
  formatCarPeriod,
  type CarDisplayStatus,
} from "@/lib/business-development/car-booking"
import { BookingActions } from "./BookingActions"

export const metadata = {
  title: "Status Tempahan Kereta | BubblesO2",
  robots: { index: false, follow: false },
}

const NEXT_STEP: Partial<Record<CarDisplayStatus, string>> = {
  PENDING: "Admin akan semak permohonan anda. Simpan halaman ini untuk lihat keputusan.",
  APPROVED: "Ambil kunci daripada admin, kemudian tekan butang di bawah.",
  KEY_COLLECTED: "Bila sudah pulangkan kunci kepada admin, tekan butang di bawah.",
  OVERDUE: "Masa tempahan sudah tamat. Sila pulangkan kereta dan kunci segera.",
  RETURN_REPORTED: "Terima kasih. Admin akan sahkan pulangan.",
  RETURNED: "Selesai. Terima kasih.",
  NOT_COLLECTED: "Masa tempahan sudah tamat dan kunci tidak diambil.",
}

export default async function PublicCarBookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const booking = /^[a-f0-9]{48}$/.test(token)
    ? await prisma.bdCarBooking.findUnique({
        where: { publicToken: token },
        select: {
          referenceNo: true,
          staffName: true,
          destination: true,
          startAt: true,
          endAt: true,
          status: true,
          decisionNote: true,
          createdAt: true,
          decidedAt: true,
          keyCollectedAt: true,
          returnReportedAt: true,
          returnConfirmedAt: true,
          vehicle: { select: { name: true, plateNo: true } },
        },
      })
    : null

  if (!booking) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4">
        <div className="text-center">
          <h1 className="text-lg font-bold text-slate-900">Tempahan tidak dijumpai</h1>
          <Link href="/public/car-request" className="mt-3 inline-block font-semibold text-teal-700 underline">
            Buat permohonan baru
          </Link>
        </div>
      </div>
    )
  }

  const status = carDisplayStatus(booking, new Date())
  const meta = CAR_STATUS_META[status]
  const closedEarly = status === "REJECTED" || status === "CANCELLED"
  const steps = [
    { label: "Permohonan dihantar", at: booking.createdAt },
    { label: "Diluluskan", at: booking.status === "PENDING" || closedEarly ? null : booking.decidedAt },
    { label: "Kunci diambil", at: booking.keyCollectedAt },
    { label: "Kunci dipulangkan", at: booking.returnConfirmedAt || booking.returnReportedAt },
  ]

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:py-10">
      <div className="mx-auto max-w-lg space-y-4">
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-sm text-slate-500">{booking.referenceNo}</p>
          <h1 className="mt-1 text-xl font-bold text-slate-900">
            {booking.vehicle.name} <span className="whitespace-nowrap">{booking.vehicle.plateNo}</span>
          </h1>
          <span className={`mt-2 inline-block rounded-full px-3 py-1 text-sm font-semibold ${meta.badgeClass}`}>
            {meta.publicLabel}
          </span>
          {NEXT_STEP[status] && <p className="mt-3 text-base text-slate-700">{NEXT_STEP[status]}</p>}
          {booking.decisionNote && (
            <p className="mt-3 rounded-xl bg-slate-50 px-4 py-3 text-sm text-slate-700">
              Catatan admin: <span className="font-medium">{booking.decisionNote}</span>
            </p>
          )}
          <BookingActions token={token} status={booking.status} ended={status === "NOT_COLLECTED"} />
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <dl className="space-y-2.5 text-sm">
            {[
              ["Nama", booking.staffName],
              ["Masa", formatCarPeriod(booking.startAt, booking.endAt)],
              ["Destinasi", booking.destination],
            ].map(([label, value]) => (
              <div key={label} className="grid grid-cols-[6rem_1fr] gap-2">
                <dt className="text-slate-500">{label}</dt>
                <dd className="break-words font-medium text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>

          {!closedEarly && (
            <ol className="mt-5 border-t border-slate-100 pt-5">
              {steps.map((step, index) => (
                <li key={step.label} className="relative flex gap-3 pb-4 last:pb-0">
                  {index < steps.length - 1 && (
                    <span className={`absolute left-[11px] top-6 h-full w-0.5 ${steps[index + 1].at ? "bg-teal-600" : "bg-slate-200"}`} />
                  )}
                  <span
                    className={`relative z-10 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      step.at ? "bg-teal-600 text-white" : "bg-slate-200 text-slate-500"
                    }`}
                  >
                    {index + 1}
                  </span>
                  <span className={`text-sm ${step.at ? "font-semibold text-slate-900" : "text-slate-500"}`}>
                    {step.label}
                    {step.at && <span className="block font-normal text-slate-500">{formatCarDateTime(step.at)}</span>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>

        <Link href="/public/car-request" className="block py-2 text-center text-sm font-semibold text-teal-700">
          Buat permohonan baru
        </Link>
      </div>
    </div>
  )
}
