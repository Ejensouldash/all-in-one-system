import "server-only"

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { BD_MODULES } from "@/lib/business-development/access"
import {
  CAR_HOLDING_STATUSES,
  CAR_REQUEST_URL,
  CAR_TRANSITIONS,
  formatCarPeriod,
  holdsCarDuring,
  type CarAction,
} from "@/lib/business-development/car-booking"
import {
  getBdNotificationSettings,
  getEmailsByBdModule,
  queueBdEmailNotification,
} from "@/lib/business-development/notifications"
import { escapeHtml, toBdUpperOrNull } from "@/lib/business-development/text"

/** Bookings that hold one of these cars at any point in the period. */
export async function findCarConflicts(
  db: Prisma.TransactionClient,
  params: { vehicleId?: string; startAt: Date; endAt: Date; now: Date; excludeId?: string },
) {
  const candidates = await db.bdCarBooking.findMany({
    where: {
      status: { in: CAR_HOLDING_STATUSES },
      startAt: { lt: params.endAt },
      // A car that is still out can hold the period even after its planned return time.
      OR: [{ endAt: { gt: params.startAt } }, { status: "KEY_COLLECTED" }],
      ...(params.vehicleId ? { vehicleId: params.vehicleId } : {}),
      ...(params.excludeId ? { id: { not: params.excludeId } } : {}),
    },
    select: { id: true, vehicleId: true, staffName: true, status: true, startAt: true, endAt: true },
  })
  return candidates.filter((b) => holdsCarDuring(b, params.startAt, params.endAt, params.now))
}

export type CarActionResult = { success: true } | { success: false; error: string }

class CarActionError extends Error {}

/**
 * Makes one move on a booking. The vehicle row is locked first, so two people approving (or handing over)
 * the same car at the same moment are handled one after the other.
 */
export async function moveCarBooking(params: {
  bookingId: string
  action: CarAction
  actor: { id: string | null; name: string }
  note?: string | null
  /** Approve only: give a different car from the one requested. */
  vehicleId?: string
}): Promise<CarActionResult> {
  const { bookingId, action, actor } = params
  const transition = CAR_TRANSITIONS[action]
  const note = toBdUpperOrNull(params.note)

  try {
    await prisma.$transaction(async (tx) => {
      const found = await tx.bdCarBooking.findUnique({ where: { id: bookingId }, select: { vehicleId: true } })
      if (!found) throw new CarActionError("Booking not found.")
      const vehicleId = (action === "APPROVE" && params.vehicleId) || found.vehicleId
      await tx.$queryRaw`SELECT "id" FROM "BdVehicle" WHERE "id" = ${vehicleId} FOR UPDATE`

      const now = new Date()
      const booking = await tx.bdCarBooking.findUniqueOrThrow({
        where: { id: bookingId },
        select: { status: true, startAt: true, endAt: true, staffName: true },
      })
      if (!transition.from.includes(booking.status)) {
        throw new CarActionError("This booking was already updated. Refresh to see its current status.")
      }

      if (action === "APPROVE") {
        if (booking.endAt <= now) throw new CarActionError("The booking time has already passed.")
        const vehicle = await tx.bdVehicle.findUnique({ where: { id: vehicleId }, select: { isActive: true } })
        if (!vehicle?.isActive) throw new CarActionError("This car is not available for booking.")
        const [conflict] = await findCarConflicts(tx, {
          vehicleId,
          startAt: booking.startAt,
          endAt: booking.endAt,
          now,
          excludeId: bookingId,
        })
        if (conflict) {
          throw new CarActionError(
            `This car is already with ${conflict.staffName}, ${formatCarPeriod(conflict.startAt, conflict.endAt)}. Choose another car.`,
          )
        }
      }

      if (action === "COLLECT_KEY") {
        const stillOut = await tx.bdCarBooking.findFirst({
          where: { vehicleId, status: "KEY_COLLECTED", id: { not: bookingId } },
          select: { id: true },
        })
        if (stillOut) throw new CarActionError("The last user has not returned this car yet.")
      }

      const stamps: Prisma.BdCarBookingUncheckedUpdateInput =
        action === "APPROVE" || action === "REJECT"
          ? { vehicleId, decidedById: actor.id, decidedByName: actor.name, decidedAt: now, decisionNote: note }
          : action === "CANCEL"
            ? { decisionNote: note }
            : action === "COLLECT_KEY"
              ? { keyCollectedAt: now }
              : action === "REPORT_RETURN"
                ? { returnReportedAt: now }
                : { returnConfirmedAt: now, returnConfirmedById: actor.id, returnConfirmedByName: actor.name }

      await tx.bdCarBooking.update({
        where: { id: bookingId, status: booking.status },
        data: {
          ...stamps,
          status: transition.to,
          logs: { create: { action, actorId: actor.id, actorName: actor.name, remarks: note } },
        },
      })
    })
    return { success: true }
  } catch (error) {
    if (error instanceof CarActionError) return { success: false, error: error.message }
    console.error("[BD Car Booking] Update failed:", error)
    return { success: false, error: "The booking could not be updated. Please try again." }
  }
}

function emailHtml(title: string, rows: Array<[string, string]>, button: { label: string; url: string }): string {
  return `
    <div style="font-family: Arial, sans-serif; max-width: 560px; margin: 0 auto; color: #1e293b; font-size: 14px;">
      <h2 style="font-size: 18px; margin: 0 0 14px;">${escapeHtml(title)}</h2>
      <table style="width: 100%; border-collapse: collapse;">
        ${rows
          .filter(([, value]) => value)
          .map(
            ([label, value]) =>
              `<tr><td style="padding: 5px 0; color: #64748b; width: 34%; vertical-align: top;">${label}</td><td style="padding: 5px 0;">${escapeHtml(value)}</td></tr>`,
          )
          .join("")}
      </table>
      <p style="margin: 20px 0;">
        <a href="${button.url}" style="display: inline-block; background: #0d9488; color: #ffffff; text-decoration: none; padding: 10px 18px; border-radius: 8px; font-weight: 700;">${button.label}</a>
      </p>
    </div>`
}

const DASHBOARD_URL = new URL("/business-development/cars", CAR_REQUEST_URL).toString()

async function loadForEmail(bookingId: string) {
  return prisma.bdCarBooking.findUnique({
    where: { id: bookingId },
    select: {
      referenceNo: true,
      publicToken: true,
      staffName: true,
      department: true,
      phone: true,
      email: true,
      purpose: true,
      destination: true,
      startAt: true,
      endAt: true,
      decisionNote: true,
      vehicle: { select: { name: true, plateNo: true } },
    },
  })
}

/** Tells the car admins about a new request, or that a car was handed back and needs checking. */
export async function emailCarAdmins(bookingId: string, reason: "NEW" | "RETURN_REPORTED" | "CANCELLED") {
  try {
    const [booking, emails] = await Promise.all([
      loadForEmail(bookingId),
      getEmailsByBdModule(BD_MODULES.carManage, "CAR_REQUEST"),
    ])
    if (!booking || emails.length === 0) return
    const title = {
      NEW: "New car request",
      RETURN_REPORTED: "Car returned, please check",
      CANCELLED: "Car request cancelled",
    }[reason]
    const html = emailHtml(
      title,
      [
        ["Name", `${booking.staffName} (${booking.department})`],
        ["Phone", booking.phone],
        ["Car", `${booking.vehicle.name} ${booking.vehicle.plateNo}`],
        ["Time", formatCarPeriod(booking.startAt, booking.endAt)],
        ["Destination", booking.destination],
        ["Purpose", booking.purpose],
      ],
      { label: "Open Car Requests", url: DASHBOARD_URL },
    )
    await Promise.allSettled(
      emails.map((to) =>
        queueBdEmailNotification({
          referenceNo: booking.referenceNo,
          recordType: "CAR_REQUEST",
          stage: "CAR_ADMIN",
          to,
          subject: `[Car] ${booking.referenceNo}: ${title}`,
          html,
        }),
      ),
    )
  } catch (error) {
    console.warn("[BD Car Booking] Admin email failed:", error)
  }
}

/** Tells the requester the outcome, if they left an email and requester notifications are enabled. */
export async function emailCarRequester(bookingId: string, outcome: "APPROVED" | "REJECTED" | "CANCELLED") {
  try {
    const settings = await getBdNotificationSettings()
    if (!settings.masterEnabled || !settings.notifyRequester) return

    const booking = await loadForEmail(bookingId)
    if (!booking?.email) return
    const title = {
      APPROVED: "Your car request has been approved",
      REJECTED: "Your car request has been rejected",
      CANCELLED: "Your car booking has been cancelled",
    }[outcome]
    await queueBdEmailNotification({
      referenceNo: booking.referenceNo,
      recordType: "CAR_REQUEST",
      stage: "REQUESTER",
      to: booking.email,
      subject: `[Car] ${booking.referenceNo}: ${title}`,
      html: emailHtml(
        title,
        [
          ["Vehicle", `${booking.vehicle.name} ${booking.vehicle.plateNo}`],
          ["Time", formatCarPeriod(booking.startAt, booking.endAt)],
          ["Remarks", booking.decisionNote || ""],
        ],
        { label: "View status", url: `${CAR_REQUEST_URL}/${booking.publicToken}` },
      ),
    })
  } catch (error) {
    console.warn("[BD Car Booking] Requester email failed:", error)
  }
}
