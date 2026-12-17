import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdAdvances, hasBdRole } from "@/lib/business-development/access"
import { buildBdObjectKey, uploadBdFileToR2 } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"

const MAX_RECEIPT_BYTES = 15 * 1024 * 1024

export async function POST(request: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access || !canAccessBdAdvances(access)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
    }

    const formData = await request.formData()
    const advanceId = (formData.get("advanceId") as string | null)?.trim()
    const category = (formData.get("category") as string | null)?.trim() || "SUPPORTING_DOC"
    const file = formData.get("file") as File | null

    if (!advanceId || !file) {
      return NextResponse.json({ error: "advanceId and supporting file are required." }, { status: 400 })
    }

    const advance = await prisma.bdAdvanceRequest.findUnique({
      where: { id: advanceId },
      select: { requesterId: true, status: true },
    })
    if (!advance) return NextResponse.json({ error: "Advance Request not found." }, { status: 404 })
    if (advance.requesterId !== access.userId && !hasBdRole(access, "adminCheck")) {
      return NextResponse.json({ error: "Only the requester, BD Admin, or Superadmin can add attachments." }, { status: 403 })
    }
    if (advance.status === "APPROVED" || advance.status === "REJECTED") {
      return NextResponse.json({ error: "This advance request is closed. Attachments can no longer be added." }, { status: 409 })
    }
    if (file.type !== "application/pdf" && !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) {
      return NextResponse.json({ error: "Attachments must be a PDF or a photo." }, { status: 415 })
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json({ error: "Attachment is larger than 15 MB." }, { status: 413 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const mimeType = file.type
    const fileName = file.name || "attachment.pdf"
    const r2Key = buildBdObjectKey("advances", `${advanceId}-receipts`, fileName)

    await uploadBdFileToR2(r2Key, buffer, mimeType)

    const receipt = await prisma.bdAdvanceReceipt.create({
      data: {
        advanceId,
        category,
        fileName,
        r2ObjectKey: r2Key,
        mimeType,
        fileSize: buffer.length,
      },
    })

    revalidatePath("/business-development/advances")
    return NextResponse.json({ success: true, receipt })
  } catch (error: unknown) {
    console.error("[BD Advance Receipt Upload] Error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to upload attachment." },
      { status: 500 },
    )
  }
}
