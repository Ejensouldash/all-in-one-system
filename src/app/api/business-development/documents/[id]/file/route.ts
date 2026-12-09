import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canViewBdDashboard } from "@/lib/business-development/access"
import { readBdFileFromR2, sanitizeBdFileName } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!canViewBdDashboard(access) && !access?.modules.some((m) => m.startsWith("SALES_ORDERING"))) {
      return new NextResponse("Unauthorized", { status: 401 })
    }

    const { id } = await props.params
    const doc = await prisma.bdCustomerDocument.findUnique({ where: { id } })
    if (!doc) return new NextResponse("Document not found", { status: 404 })

    if (!doc.r2ObjectKey && doc.externalUrl) {
      return NextResponse.redirect(doc.externalUrl)
    }
    if (!doc.r2ObjectKey) {
      return new NextResponse("No file stored for this document", { status: 404 })
    }

    const buffer = await readBdFileFromR2(doc.r2ObjectKey)
    const isDownload = request.nextUrl.searchParams.get("download") === "1"
    const safeName = sanitizeBdFileName(doc.fileName || "document.pdf")

    const headers = new Headers()
    headers.set("Content-Type", doc.mimeType || "application/pdf")
    headers.set(
      "Content-Disposition",
      `${isDownload ? "attachment" : "inline"}; filename="${safeName}"`,
    )
    headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate")

    return new NextResponse(buffer as unknown as BodyInit, { status: 200, headers })
  } catch (error: unknown) {
    console.error("[BD Document File] Error:", error)
    return new NextResponse(
      error instanceof Error ? error.message : "Failed to load file",
      { status: 500 },
    )
  }
}
