"use client"

import { useState, useTransition } from "react"
import dynamic from "next/dynamic"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { CalendarDays, Car, List, QrCode, Search } from "lucide-react"
import { actOnCarBooking } from "@/app/actions/bd-cars"
import {
  bdInputClass,
  bdPrimaryButtonClass,
  bdSecondaryButtonClass,
  NoticeBar,
  type BdNotice,
} from "@/components/business-development/request-ui"
import {
  CAR_STATUS_META,
  carDisplayStatus,
  formatCarPeriod,
  malaysiaDay,
  type CarAction,
  type CarDisplayStatus,
} from "@/lib/business-development/car-booking"
import { BookingDialog, type ActOnBooking } from "./BookingDialog"
import type { Booking, Vehicle } from "./types"
import { VehiclesDialog } from "./VehiclesDialog"

// The calendar lays itself out from the browser's size and clock, so it is not rendered on the server.
const CarCalendar = dynamic(() => import("./CarCalendar").then((m) => m.CarCalendar), {
  ssr: false,
  loading: () => <div className="h-[740px] animate-pulse rounded-xl border border-slate-200 bg-white" />,
})

const DONE_TEXT: Record<CarAction, string> = {
  APPROVE: "approved",
  REJECT: "rejected",
  CANCEL: "cancelled",
  COLLECT_KEY: "marked as key handed over",
  REPORT_RETURN: "marked as returned",
  CONFIRM_RETURN: "returned and closed",
}

/** Most urgent first. */
const ATTENTION: CarDisplayStatus[] = ["OVERDUE", "RETURN_REPORTED", "PENDING"]

export function BdCarsClient({
  now,
  total,
  vehicles,
  bookings,
}: {
  now: Date
  total: number
  vehicles: Vehicle[]
  bookings: Booking[]
}) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [notice, setNotice] = useState<BdNotice | null>(null)
  const [openId, setOpenId] = useState<string | null>(null)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [showVehicles, setShowVehicles] = useState(false)
  const [view, setView] = useState<"CALENDAR" | "LIST">("CALENDAR")
  const [search, setSearch] = useState("")
  const [day, setDay] = useState("")
  const [vehicleId, setVehicleId] = useState("")
  const [status, setStatus] = useState<CarDisplayStatus | "OUT" | "">("")

  const cars = new Map(vehicles.map((v) => [v.id, v]))
  const rows = bookings.map((booking) => ({ booking, display: carDisplayStatus(booking, now) }))
  const count = (...statuses: CarDisplayStatus[]) => rows.filter((r) => statuses.includes(r.display)).length
  const attention = ATTENTION.flatMap((s) => rows.filter((r) => r.display === s))
  const open = bookings.find((b) => b.id === openId)

  const query = search.trim().toLowerCase()
  const filtered = rows.filter(({ booking: b, display }) => {
    if (status === "OUT" ? display !== "KEY_COLLECTED" && display !== "OVERDUE" : status && display !== status) return false
    if (vehicleId && b.vehicleId !== vehicleId) return false
    if (day && (malaysiaDay(b.startAt) > day || malaysiaDay(b.endAt) < day)) return false
    return [b.referenceNo, b.staffName, b.department, b.destination, b.phone].join(" ").toLowerCase().includes(query)
  })

  const openBooking = (id: string | null) => {
    setDialogError(null)
    setOpenId(id)
  }

  const act: ActOnBooking = (booking, action, extra) => {
    setDialogError(null)
    startTransition(async () => {
      const res = await actOnCarBooking({ bookingId: booking.id, action, ...extra })
      if (!res.success) {
        // Shown where the admin can act on it, e.g. pick another car.
        setDialogError(res.error || "The booking could not be updated.")
        setOpenId(booking.id)
        router.refresh()
        return
      }
      setOpenId(null)
      setNotice({ tone: "ok", text: `${booking.referenceNo} ${DONE_TEXT[action]}.` })
      router.refresh()
    })
  }

  const showList = (next: CarDisplayStatus | "OUT" | "") => {
    setStatus(next)
    setView("LIST")
  }

  const tiles = [
    { label: "Total bookings", value: total, filter: "" as const, tone: "text-slate-900" },
    { label: "Pending requests", value: count("PENDING"), filter: "PENDING" as const, tone: "text-amber-700" },
    { label: "Keys handed over", value: count("KEY_COLLECTED", "OVERDUE"), filter: "OUT" as const, tone: "text-emerald-700" },
    { label: "Keys not returned (late)", value: count("OVERDUE"), filter: "OVERDUE" as const, tone: "text-rose-700" },
  ]

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Car Requests</h1>
        <div className="flex gap-2">
          <button type="button" onClick={() => setShowVehicles(true)} className={bdSecondaryButtonClass}>
            <Car className="h-4 w-4" /> Cars
          </button>
          <Link href="/business-development/cars/qr" className={bdSecondaryButtonClass}>
            <QrCode className="h-4 w-4" /> QR poster
          </Link>
        </div>
      </header>

      <NoticeBar notice={notice} onClose={() => setNotice(null)} />

      {vehicles.length === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          Add the company cars first. Staff cannot send a request until there is a car to choose.
          <button type="button" onClick={() => setShowVehicles(true)} className={bdPrimaryButtonClass}>
            Add cars
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((tile) => (
          <button
            key={tile.label}
            type="button"
            onClick={() => showList(tile.filter)}
            className="rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-slate-300 hover:shadow"
          >
            <span className={`block text-2xl font-bold tabular-nums ${tile.value > 0 ? tile.tone : "text-slate-400"}`}>
              {tile.value}
            </span>
            <span className="text-sm text-slate-500">{tile.label}</span>
          </button>
        ))}
      </div>

      {attention.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold text-slate-900">Needs your action</h2>
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            {attention.map(({ booking: b, display }) => (
              <li key={b.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <button type="button" onClick={() => openBooking(b.id)} className="min-w-0 flex-1 basis-64 text-left">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{b.staffName}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${CAR_STATUS_META[display].badgeClass}`}>
                      {CAR_STATUS_META[display].label}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {cars.get(b.vehicleId)?.name} {cars.get(b.vehicleId)?.plateNo} · {formatCarPeriod(b.startAt, b.endAt)} ·{" "}
                    {b.destination}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => act(b, display === "PENDING" ? "APPROVE" : "CONFIRM_RETURN")}
                  className={bdPrimaryButtonClass}
                >
                  {display === "PENDING" ? "Approve" : "Confirm return"}
                </button>
                <button type="button" onClick={() => openBooking(b.id)} className={bdSecondaryButtonClass}>
                  Details
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="inline-flex rounded-xl bg-slate-100 p-1">
        {(
          [
            ["CALENDAR", "Calendar", CalendarDays],
            ["LIST", "All bookings", List],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setView(id)}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
              view === id ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-800"
            }`}
          >
            <Icon className="h-4 w-4" /> {label}
          </button>
        ))}
      </div>

      {view === "CALENDAR" ? (
        <CarCalendar bookings={bookings} vehicles={vehicles} now={now} onOpen={(b) => openBooking(b.id)} />
      ) : (
        <section className="space-y-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[1fr_10rem_14rem_13rem]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search staff, reference or place"
                aria-label="Search bookings"
                className={`${bdInputClass} pl-9`}
              />
            </div>
            <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" className={bdInputClass} />
            <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} aria-label="Car" className={bdInputClass}>
              <option value="">All cars</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} {v.plateNo}
                </option>
              ))}
            </select>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as typeof status)}
              aria-label="Status"
              className={bdInputClass}
            >
              <option value="">All statuses</option>
              <option value="OUT">Keys handed over</option>
              {Object.entries(CAR_STATUS_META).map(([id, meta]) => (
                <option key={id} value={id}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="border-b border-slate-100 bg-slate-50 text-xs font-semibold text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Staff</th>
                  <th className="px-4 py-2.5">Time</th>
                  <th className="px-4 py-2.5">Car</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map(({ booking: b, display }) => (
                  <tr key={b.id}>
                    <td className="px-4 py-3">
                      <span className="block font-semibold text-slate-900">{b.staffName}</span>
                      <span className="block text-xs text-slate-500">{b.department}</span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">{formatCarPeriod(b.startAt, b.endAt)}</td>
                    <td className="px-4 py-3 text-slate-700">
                      {cars.get(b.vehicleId)?.name}
                      <span className="block text-xs text-slate-500">{cars.get(b.vehicleId)?.plateNo}</span>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${CAR_STATUS_META[display].badgeClass}`}>
                        {CAR_STATUS_META[display].label}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => openBooking(b.id)} className="font-semibold text-teal-700 hover:underline">
                        Details
                      </button>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-4 py-12 text-center text-slate-500">
                      {bookings.length === 0 ? "No bookings yet. Print the QR poster so staff can send requests." : "No booking matches these filters."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {open && (
        <BookingDialog
          key={`${open.id}-${open.status}`}
          booking={open}
          vehicles={vehicles}
          now={now}
          busy={isPending}
          error={dialogError}
          onAct={act}
          onClose={() => openBooking(null)}
        />
      )}
      {showVehicles && <VehiclesDialog vehicles={vehicles} onClose={() => setShowVehicles(false)} />}
    </div>
  )
}
