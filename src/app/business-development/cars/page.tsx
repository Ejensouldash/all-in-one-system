import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canManageBdCars } from "@/lib/business-development/access"
import { BdCarsClient } from "./BdCarsClient"

export const metadata = {
  title: "Car Requests — Business Development | Bubbles O2 AIO",
}

const HISTORY_DAYS = 180
const MAX_BOOKINGS = 1000

async function loadCars() {
  const now = new Date()
  const [total, vehicles, bookings] = await Promise.all([
    prisma.bdCarBooking.count(),
    prisma.bdVehicle.findMany({
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: { id: true, plateNo: true, name: true, isActive: true },
    }),
    prisma.bdCarBooking.findMany({
      // Anything unfinished stays listed however old it is, so a car that never came back cannot drop off.
      where: {
        OR: [
          { endAt: { gte: new Date(now.getTime() - HISTORY_DAYS * 24 * 60 * 60 * 1000) } },
          { status: { in: ["PENDING", "KEY_COLLECTED", "RETURN_REPORTED"] } },
        ],
      },
      orderBy: { startAt: "desc" },
      take: MAX_BOOKINGS,
      select: {
        id: true,
        referenceNo: true,
        publicToken: true,
        staffName: true,
        department: true,
        phone: true,
        purpose: true,
        destination: true,
        startAt: true,
        endAt: true,
        vehicleId: true,
        status: true,
        decisionNote: true,
        createdAt: true,
        decidedAt: true,
        decidedByName: true,
        keyCollectedAt: true,
        returnReportedAt: true,
        returnConfirmedAt: true,
        returnConfirmedByName: true,
      },
    }),
  ])
  return { now, total, vehicles, bookings }
}

export default async function BdCarsPage() {
  const access = await getAccessInfo()
  if (!access) redirect("/login")
  if (!canManageBdCars(access)) redirect("/dashboard")

  const { now, total, vehicles, bookings } = await loadCars()

  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 lg:px-8">
      <BdCarsClient now={now} total={total} vehicles={vehicles} bookings={bookings} />
    </main>
  )
}
