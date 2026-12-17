import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdAdvances } from "@/lib/business-development/access"
import { renderBdAdvancePdfById } from "@/lib/business-development/pdf-generator"

export const runtime = "nodejs"
export const maxDuration = 60

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!canAccessBdAdvances(access)) {
      return new NextResponse("Unauthorized", { status: 401 })
    }

    const { id } = await props.params
    const includeReceipts = request.nextUrl.searchParams.get("formOnly") !== "1"
    const { buffer, referenceNo } = await renderBdAdvancePdfById(id, { includeReceipts })
    const isDownload = request.nextUrl.searchParams.get("download") === "1"

    const headers = new Headers()
    headers.set("Content-Type", "application/pdf")
    headers.set(
      "Content-Disposition",
      `${isDownload ? "attachment" : "inline"}; filename="${referenceNo}.pdf"`,
    )
    headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate")

    return new NextResponse(buffer as unknown as BodyInit, { status: 200, headers })
  } catch (error: unknown) {
    console.error("[BD Advance PDF] Error:", error)
    return new NextResponse(
      error instanceof Error ? error.message : "Failed to generate Advance PDF",
      { status: 500 },
    )
  }
}
