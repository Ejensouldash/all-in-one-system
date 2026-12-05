import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdClaims } from "@/lib/business-development/access"
import { readBdFileFromR2, sanitizeBdFileName } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"

export async function GET(
  request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!canAccessBdClaims(access)) {
      return new NextResponse("Unauthorized", { status: 401 })
    }

    const { id } = await props.params
    const receipt = await prisma.bdClaimReceipt.findUnique({ where: { id } })
    if (!receipt) return new NextResponse("Receipt not found", { status: 404 })

    const buffer = await readBdFileFromR2(receipt.r2ObjectKey)
    const isDownload = request.nextUrl.searchParams.get("download") === "1"
    const safeName = sanitizeBdFileName(receipt.fileName)

    const headers = new Headers()
    headers.set("Content-Type", receipt.mimeType || "application/pdf")
    headers.set(
      "Content-Disposition",
      `${isDownload ? "attachment" : "inline"}; filename="${safeName}"`,
    )
    headers.set("Cache-Control", "private, no-cache, no-store, must-revalidate")

    return new NextResponse(buffer as unknown as BodyInit, { status: 200, headers })
  } catch (error: unknown) {
    console.error("[BD Claim Receipt File] Error:", error)
    return new NextResponse(
      error instanceof Error ? error.message : "Failed to load receipt",
      { status: 500 },
    )
  }
}
