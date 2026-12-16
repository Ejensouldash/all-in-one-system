import { NextResponse } from "next/server"
import {
  PMMutationError,
  executeCompletePMOccurrence,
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

    const res = await executeCompletePMOccurrence(access, {
      id,
      result: typeof body.result === "string" ? body.result : "",
      notes: typeof body.notes === "string" ? body.notes : "",
      inspectedDate: typeof body.inspectedDate === "string" ? body.inspectedDate : "",
      performedSignature:
        typeof body.performedSignature === "string" ? body.performedSignature : "",
      completedChecklist: Array.isArray(body.completedChecklist)
        ? body.completedChecklist.filter((item): item is string => typeof item === "string")
        : [],
      pmrLine: typeof body.pmrLine === "string" ? body.pmrLine : null,
    })

    return NextResponse.json(res, { status: 200, headers: NO_STORE_HEADERS })
  } catch (err: unknown) {
    if (err instanceof PMMutationError) {
      return NextResponse.json(
        { success: false, code: err.code, error: err.message },
        { status: err.status, headers: NO_STORE_HEADERS }
      )
    }

    console.error("[PMC API] Error completing PM occurrence:", err)
    return NextResponse.json(
      {
        success: false,
        code: "INTERNAL_ERROR",
        error: "Unable to save inspection right now. Your checklist draft is safe — please retry.",
      },
      { status: 500, headers: NO_STORE_HEADERS }
    )
  }
}
