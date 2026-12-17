import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdAdvances, hasBdRole } from "@/lib/business-development/access"
import { deleteBdFileFromR2, readBdFileFromR2, sanitizeBdFileName } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"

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
    const receipt = await prisma.bdAdvanceReceipt.findUnique({ where: { id } })
    if (!receipt) return new NextResponse("Attachment not found", { status: 404 })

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
    console.error("[BD Advance Receipt File] Error:", error)
    return new NextResponse(
      error instanceof Error ? error.message : "Failed to load attachment",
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
    if (!access || !canAccessBdAdvances(access)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
    }

    const { id } = await props.params
    const receipt = await prisma.bdAdvanceReceipt.findUnique({
      where: { id },
      include: { advance: { select: { requesterId: true, status: true } } },
    })
    if (!receipt) return NextResponse.json({ error: "Attachment not found." }, { status: 404 })

    if (receipt.advance.requesterId !== access.userId && !hasBdRole(access, "adminCheck")) {
      return NextResponse.json({ error: "Only the requester, BD Admin, or Superadmin can delete attachments." }, { status: 403 })
    }
    if (receipt.advance.status === "APPROVED" || receipt.advance.status === "REJECTED") {
      return NextResponse.json({ error: "This advance request is closed. Attachments can no longer be removed." }, { status: 409 })
    }

    try {
      await deleteBdFileFromR2(receipt.r2ObjectKey)
    } catch (err) {
      console.warn("[BD Advance Receipt Delete] R2 warning:", err)
    }

    await prisma.bdAdvanceReceipt.delete({ where: { id } })
    revalidatePath("/business-development/advances")
    return NextResponse.json({ success: true })
  } catch (error: unknown) {
    console.error("[BD Advance Receipt Delete] Error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to delete attachment." },
      { status: 500 },
    )
  }
}
