import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdQuotations, canAccessBdCustomers } from "@/lib/business-development/access"
import { renderBdQuotationPdfById } from "@/lib/business-development/pdf-generator"

export const runtime = "nodejs"

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!canAccessBdQuotations(access) && !canAccessBdCustomers(access)) {
      return new NextResponse("Unauthorized", { status: 401 })
    }

    const { id } = await props.params
    const { buffer, quotationNo } = await renderBdQuotationPdfById(id)
    const isDownload = request.nextUrl.searchParams.get("download") === "1"

    const headers = new Headers()
    headers.set("Content-Type", "application/pdf")
    headers.set(
      "Content-Disposition",
      `${isDownload ? "attachment" : "inline"}; filename="${quotationNo}.pdf"`,
    )
    headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate")

    return new NextResponse(buffer as unknown as BodyInit, { status: 200, headers })
  } catch (error: unknown) {
    console.error("[BD Quotation PDF] Error:", error)
    return new NextResponse(
      error instanceof Error ? error.message : "Failed to generate Quotation PDF",
      { status: 500 },
    )
  }
}
