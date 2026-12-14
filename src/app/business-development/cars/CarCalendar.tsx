"use client"

import { useState } from "react"
import { Calendar, dateFnsLocalizer, type View } from "react-big-calendar"
import { format, getDay, parse, startOfWeek } from "date-fns"
import { enGB } from "date-fns/locale"
import "react-big-calendar/lib/css/react-big-calendar.css"
import {
  CAR_STATUS_META,
  carDisplayStatus,
  toMalaysiaWallClock,
  type CarDisplayStatus,
} from "@/lib/business-development/car-booking"
import type { Booking, Vehicle } from "./types"

const localizer = dateFnsLocalizer({ format, parse, startOfWeek, getDay, locales: { "en-GB": enGB } })

const LEGEND: CarDisplayStatus[] = ["PENDING", "APPROVED", "KEY_COLLECTED", "OVERDUE", "RETURN_REPORTED", "RETURNED"]

type CarEvent = { title: string; start: Date; end: Date; status: CarDisplayStatus; booking: Booking }

export function CarCalendar({
  bookings,
  vehicles,
  now,
  onOpen,
}: {
  bookings: Booking[]
  vehicles: Vehicle[]
  now: Date
  onOpen: (booking: Booking) => void
}) {
  const [date, setDate] = useState(() => toMalaysiaWallClock(now))
  const [view, setView] = useState<View>("month")
  const plates = new Map(vehicles.map((v) => [v.id, v.plateNo]))

  const events: CarEvent[] = bookings
    .filter((b) => b.status !== "REJECTED" && b.status !== "CANCELLED")
    .map((booking) => {
      const status = carDisplayStatus(booking, now)
      return {
        title: `${plates.get(booking.vehicleId) || ""} ${booking.staffName}`,
        start: toMalaysiaWallClock(booking.startAt),
        // A car that is still out keeps its bar growing up to now.
        end: toMalaysiaWallClock(status === "OVERDUE" ? now : booking.endAt),
        status,
        booking,
      }
    })

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {LEGEND.map((status) => (
          <span key={status} className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: CAR_STATUS_META[status].color }} />
            {CAR_STATUS_META[status].label}
          </span>
        ))}
      </div>
      <div className="h-[680px] overflow-x-auto">
        <div className="h-full min-w-[640px]">
          <Calendar<CarEvent>
            localizer={localizer}
            culture="en-GB"
            events={events}
            date={date}
            view={view}
            onNavigate={setDate}
            onView={setView}
            views={["month", "week", "day"]}
            getNow={() => toMalaysiaWallClock(new Date())}
            onSelectEvent={(event) => onOpen(event.booking)}
            onDrillDown={(day) => {
              setDate(day)
              setView("day")
            }}
            popup
            showMultiDayTimes
            tooltipAccessor={(event) => `${event.title}: ${CAR_STATUS_META[event.status].label}`}
            eventPropGetter={(event) => ({
              style: {
                backgroundColor: CAR_STATUS_META[event.status].color,
                border: "none",
                borderRadius: 6,
                fontSize: 12,
              },
            })}
          />
        </div>
      </div>
    </div>
  )
}
