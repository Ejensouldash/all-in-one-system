import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo, canAccessMarketingEvents } from "@/lib/access"
import { generateEventProposalIsoPdfBuffer } from "@/lib/marketing-event-proposal-pdf"

export async function GET(
  _request: NextRequest,
  props: { params: Promise<{ id: string }> }
) {
  try {
    const access = await getAccessInfo()
    if (!canAccessMarketingEvents(access)) {
      return new NextResponse("Unauthorized", { status: 401 })
    }

    const { id } = await props.params
    if (!id) {
      return new NextResponse("Event ID is required", { status: 400 })
    }

    const { buffer, fileName } = await generateEventProposalIsoPdfBuffer(id)

    const headers = new Headers()
    headers.set("Content-Type", "application/pdf")
    headers.set("Content-Disposition", `inline; filename="${fileName}"`)
    headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate")

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers,
    })
  } catch (error: unknown) {
    const message =
      error instanceof Error ? error.message : "Failed to generate Event Proposal PDF"
    console.error("Error generating Event Proposal ISO PDF:", error)
    return new NextResponse(message, { status: 500 })
  }
}
