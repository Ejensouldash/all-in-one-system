import { NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { canAccessPMDaily, PMMutationError, requirePMReadAccess } from "@/lib/reminders/pm-mutations"
import { isPMDailyRoutine } from "@/lib/reminders/pm-pmr-map"

export const dynamic = "force-dynamic"

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" }

/**
 * Lazy-loads inspector and supervisor signatures for a single completed PM
 * occurrence so `getPMData` does not transfer megabytes of base64 PNGs on every
 * calendar/list load.
 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const access = await requirePMReadAccess()
    const { id } = await context.params

    if (!id || typeof id !== "string") {
      return NextResponse.json(
        { success: false, code: "VALIDATION_ERROR", error: "Invalid occurrence ID." },
        { status: 400, headers: NO_STORE_HEADERS }
      )
    }

    const occurrence = await prisma.reminderPMOccurrence.findUnique({
      where: { id },
      select: {
        id: true,
        equipment: true,
        srs: true,
        performedSignature: true,
        verifiedSignature: true,
        schedule: { select: { intervalUnit: true } },
      },
    })

    if (!occurrence) {
      return NextResponse.json(
        { success: false, code: "NOT_FOUND", error: "Inspection record not found." },
        { status: 404, headers: NO_STORE_HEADERS }
      )
    }

    if (
      isPMDailyRoutine({
        intervalUnit: occurrence.schedule.intervalUnit,
        srs: occurrence.srs,
        equipment: occurrence.equipment,
      }) &&
      !canAccessPMDaily(access)
    ) {
      return NextResponse.json(
        { success: false, code: "FORBIDDEN", error: "Access denied: 'PMC Daily Routines' module required." },
        { status: 403, headers: NO_STORE_HEADERS }
      )
    }

    return NextResponse.json(
      {
        success: true,
        data: {
          id: occurrence.id,
          performedSignature: occurrence.performedSignature,
          verifiedSignature: occurrence.verifiedSignature,
        },
      },
      { status: 200, headers: NO_STORE_HEADERS }
    )
  } catch (err: unknown) {
    if (err instanceof PMMutationError) {
      return NextResponse.json(
        { success: false, code: err.code, error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS }
      )
    }

    console.error("[PMC API] Error loading occurrence signatures:", err)
    return NextResponse.json(
      { success: false, code: "INTERNAL_ERROR", error: "Failed to load signatures." },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
