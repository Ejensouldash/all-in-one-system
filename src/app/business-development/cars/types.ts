import type { CarBookingStatus } from "@/lib/business-development/car-booking"

export type Vehicle = { id: string; plateNo: string; name: string; isActive: boolean }

export type Booking = {
  id: string
  referenceNo: string
  publicToken: string
  staffName: string
  department: string
  phone: string
  purpose: string
  destination: string
  startAt: Date
  endAt: Date
  vehicleId: string
  status: CarBookingStatus
  decisionNote: string | null
  createdAt: Date
  decidedAt: Date | null
  decidedByName: string | null
  keyCollectedAt: Date | null
  returnReportedAt: Date | null
  returnConfirmedAt: Date | null
  returnConfirmedByName: string | null
}
