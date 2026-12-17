import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdClaims, hasBdRole } from "@/lib/business-development/access"
import { deleteBdFileFromR2, readBdFileFromR2, sanitizeBdFileName } from "@/lib/business-development/r2-storage"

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

export async function DELETE(
  _request: NextRequest,
  props: { params: Promise<{ id: string }> },
) {
  try {
    const access = await getAccessInfo()
    if (!access || !canAccessBdClaims(access)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
    }

    const { id } = await props.params
    const receipt = await prisma.bdClaimReceipt.findUnique({
      where: { id },
      include: { claim: { select: { requesterId: true, status: true } } },
    })
    if (!receipt) return NextResponse.json({ error: "Receipt not found." }, { status: 404 })

    if (receipt.claim.requesterId !== access.userId && !hasBdRole(access, "adminCheck")) {
      return NextResponse.json({ error: "Only the requester, BD Admin, or Superadmin can delete receipts." }, { status: 403 })
    }
    if (receipt.claim.status === "APPROVED" || receipt.claim.status === "REJECTED") {
      return NextResponse.json({ error: "This claim is closed. Receipts can no longer be removed." }, { status: 409 })
    }

    try {
      await deleteBdFileFromR2(receipt.r2ObjectKey)
    } catch (err) {
      console.warn("[BD Claim Receipt Delete] R2 warning:", err)
    }

    await prisma.bdClaimReceipt.delete({ where: { id } })
    revalidatePath("/business-development/claims")
    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    console.error("[BD Claim Receipt Delete] Error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete receipt." },
      { status: 500 },
    )
  }
}
