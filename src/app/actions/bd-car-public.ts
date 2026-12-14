"use server"

/**
 * Car request actions behind the QR code. Anyone can call these without logging in, so every input is
 * checked here and nothing about other people's bookings is ever returned.
 */

import crypto from "node:crypto"
import { after } from "next/server"
import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import {
  checkBookingPeriod,
  normalizePhone,
  parseMalaysiaLocal,
  type CarAction,
} from "@/lib/business-development/car-booking"
import { emailCarAdmins, findCarConflicts, moveCarBooking } from "@/lib/business-development/car-booking-server"
import { toBdUpper } from "@/lib/business-development/text"

export type PublicCar = { id: string; name: string; plateNo: string; state: "FREE" | "REQUESTED" | "TAKEN" }

export async function getCarsForPeriod(start: string, end: string): Promise<{ error?: string; cars: PublicCar[] }> {
  const now = new Date()
  const startAt = parseMalaysiaLocal(String(start))
  const endAt = parseMalaysiaLocal(String(end))
  const problem = checkBookingPeriod(startAt, endAt, now)
  if (problem || !startAt || !endAt) return { error: problem || "Tarikh tidak sah.", cars: [] }

  const [vehicles, conflicts, pending] = await Promise.all([
    prisma.bdVehicle.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, plateNo: true },
    }),
    findCarConflicts(prisma, { startAt, endAt, now }),
    prisma.bdCarBooking.findMany({
      where: { status: "PENDING", startAt: { lt: endAt }, endAt: { gt: startAt } },
      select: { vehicleId: true },
    }),
  ])
  const taken = new Set(conflicts.map((c) => c.vehicleId))
  const requested = new Set(pending.map((p) => p.vehicleId))

  return {
    cars: vehicles.map((v) => ({
      ...v,
      state: taken.has(v.id) ? "TAKEN" : requested.has(v.id) ? "REQUESTED" : "FREE",
    })),
  }
}

async function nextReferenceNo(): Promise<string> {
  const year = new Date(Date.now() + 8 * 60 * 60 * 1000).getUTCFullYear()
  const prefix = `CAR-${year}-`
  const last = await prisma.bdCarBooking.findFirst({
    where: { referenceNo: { startsWith: prefix } },
    orderBy: { createdAt: "desc" },
    select: { referenceNo: true },
  })
  const next = (Number(last?.referenceNo.slice(prefix.length)) || 0) + 1
  return `${prefix}${String(next).padStart(4, "0")}`
}

const MAX_OPEN_PER_PHONE = 5
const MAX_REQUESTS_PER_HOUR = 60

export async function submitCarRequest(input: {
  staffName: string
  department: string
  phone: string
  email?: string
  purpose: string
  destination: string
  start: string
  end: string
  vehicleId: string
  /** Hidden from people; only bots fill it in. */
  website?: string
}): Promise<{ success: true; token: string } | { success: false; error: string }> {
  if (input.website) return { success: false, error: "Permohonan tidak dapat dihantar." }

  const staffName = toBdUpper(String(input.staffName ?? ""))
  const department = toBdUpper(String(input.department ?? ""))
  const purpose = toBdUpper(String(input.purpose ?? ""))
  const destination = toBdUpper(String(input.destination ?? ""))
  const email = String(input.email ?? "").trim().toLowerCase()
  const phone = normalizePhone(String(input.phone ?? ""))

  if (!staffName || !department || !purpose || !destination) {
    return { success: false, error: "Sila isi semua ruangan bertanda *." }
  }
  if (staffName.length > 100 || department.length > 100 || destination.length > 200 || purpose.length > 1000) {
    return { success: false, error: "Teks terlalu panjang." }
  }
  if (!phone) return { success: false, error: "Nombor telefon tidak sah. Contoh: 0123456789" }
  if (email && (email.length > 200 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email))) {
    return { success: false, error: "Email tidak sah." }
  }

  const now = new Date()
  const startAt = parseMalaysiaLocal(String(input.start))
  const endAt = parseMalaysiaLocal(String(input.end))
  const problem = checkBookingPeriod(startAt, endAt, now)
  if (problem || !startAt || !endAt) return { success: false, error: problem || "Tarikh tidak sah." }

  const vehicleId = String(input.vehicleId ?? "")
  const [vehicle, conflicts, openForPhone, lastHour] = await Promise.all([
    prisma.bdVehicle.findFirst({ where: { id: vehicleId, isActive: true }, select: { id: true } }),
    findCarConflicts(prisma, { vehicleId, startAt, endAt, now }),
    prisma.bdCarBooking.count({ where: { phone, status: "PENDING" } }),
    prisma.bdCarBooking.count({ where: { createdAt: { gt: new Date(now.getTime() - 60 * 60 * 1000) } } }),
  ])
  if (!vehicle) return { success: false, error: "Sila pilih kereta." }
  if (conflicts.length > 0) {
    return { success: false, error: "Kereta ini baru sahaja ditempah untuk masa tersebut. Sila pilih kereta lain." }
  }
  if (openForPhone >= MAX_OPEN_PER_PHONE) {
    return { success: false, error: "Anda ada terlalu banyak permohonan yang belum diluluskan." }
  }
  if (lastHour >= MAX_REQUESTS_PER_HOUR) {
    return { success: false, error: "Terlalu banyak permohonan sekarang. Sila cuba sebentar lagi." }
  }

  const token = crypto.randomBytes(24).toString("hex")
  for (let attempt = 1; ; attempt++) {
    try {
      const booking = await prisma.bdCarBooking.create({
        data: {
          referenceNo: await nextReferenceNo(),
          publicToken: token,
          staffName,
          department,
          phone,
          email: email || null,
          purpose,
          destination,
          startAt,
          endAt,
          vehicleId,
          logs: { create: { action: "SUBMIT", actorName: staffName } },
        },
        select: { id: true },
      })
      after(() => emailCarAdmins(booking.id, "NEW"))
      revalidatePath("/business-development/cars")
      return { success: true, token }
    } catch (error) {
      // Two people sending at once can pick the same running number; the loser takes the next one.
      const isTaken = error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002"
      if (isTaken && attempt < 5) continue
      console.error("[BD Car Request] Submit failed:", error)
      return { success: false, error: "Permohonan tidak dapat dihantar. Sila cuba lagi." }
    }
  }
}

const COLLECT_EARLY_MS = 3 * 60 * 60 * 1000

/** The requester moving their own booking along. The unguessable link is what identifies them. */
export async function updateOwnCarBooking(
  token: string,
  action: Extract<CarAction, "CANCEL" | "COLLECT_KEY" | "REPORT_RETURN">,
): Promise<{ success: boolean; error?: string }> {
  if (!/^[a-f0-9]{48}$/.test(String(token)) || !["CANCEL", "COLLECT_KEY", "REPORT_RETURN"].includes(action)) {
    return { success: false, error: "Pautan tidak sah." }
  }
  const booking = await prisma.bdCarBooking.findUnique({
    where: { publicToken: token },
    select: { id: true, staffName: true, startAt: true, endAt: true },
  })
  if (!booking) return { success: false, error: "Tempahan tidak dijumpai." }

  const now = new Date()
  if (action === "COLLECT_KEY") {
    if (now.getTime() < booking.startAt.getTime() - COLLECT_EARLY_MS) {
      return { success: false, error: "Belum sampai masa tempahan anda." }
    }
    if (now > booking.endAt) return { success: false, error: "Masa tempahan sudah tamat. Sila hubungi admin." }
  }

  const result = await moveCarBooking({
    bookingId: booking.id,
    action,
    actor: { id: null, name: booking.staffName },
  })
  if (!result.success) {
    return {
      success: false,
      error:
        action === "COLLECT_KEY"
          ? "Kunci belum boleh diambil: kereta masih belum dipulangkan atau status sudah berubah. Sila hubungi admin."
          : "Status sudah berubah. Sila muat semula halaman ini.",
    }
  }
  if (action === "REPORT_RETURN") after(() => emailCarAdmins(booking.id, "RETURN_REPORTED"))
  if (action === "CANCEL") after(() => emailCarAdmins(booking.id, "CANCELLED"))
  revalidatePath("/business-development/cars")
  revalidatePath(`/public/car-request/${token}`)
  return { success: true }
}
