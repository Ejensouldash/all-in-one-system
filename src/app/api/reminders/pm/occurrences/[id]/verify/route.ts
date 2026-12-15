import { NextResponse } from "next/server"
import {
  PMMutationError,
  executeVerifyPMOccurrence,
  requirePMMutationAccess,
} from "@/lib/reminders/pm-mutations"

export const dynamic = "force-dynamic"
export const maxDuration = 30

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" }

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const access = await requirePMMutationAccess()
    const { id } = await context.params

    let body: Record<string, unknown>
    try {
      body = (await request.json()) as Record<string, unknown>
    } catch {
      return NextResponse.json(
        { success: false, code: "VALIDATION_ERROR", error: "Invalid JSON payload." },
        { status: 400, headers: NO_STORE_HEADERS }
      )
    }

    const res = await executeVerifyPMOccurrence(
      access,
      id,
      typeof body.signature === "string" ? body.signature : ""
    )

    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS })
  } catch (err: unknown) {
    if (err instanceof PMMutationError) {
      return NextResponse.json(
        { success: false, code: err.code, error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS }
      )
    }

    console.error("[PMC API] Error verifying PM occurrence:", err)
    return NextResponse.json(
      {
        success: false,
        code: "INTERNAL_ERROR",
        error: "Unable to verify inspection right now. Please try again.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
