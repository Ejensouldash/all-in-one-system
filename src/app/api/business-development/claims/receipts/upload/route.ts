import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdClaims, hasBdRole } from "@/lib/business-development/access"
import { buildBdObjectKey, uploadBdFileToR2 } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"

const MAX_RECEIPT_BYTES = 15 * 1024 * 1024

export async function POST(request: NextRequest) {
  try {
    const access = await getAccessInfo()
    if (!access || !canAccessBdClaims(access)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 403 })
    }

    const formData = await request.formData()
    const claimId = (formData.get("claimId") as string | null)?.trim()
    const category = (formData.get("category") as string | null)?.trim() || "GENERAL"
    const isTngStatement = formData.get("isTngStatement") === "true"
    const file = formData.get("file") as File | null

    if (!claimId || !file) {
      return NextResponse.json({ error: "claimId and receipt file are required." }, { status: 400 })
    }

    const claim = await prisma.bdClaimRequest.findUnique({
      where: { id: claimId },
      select: { requesterId: true, status: true },
    })
    if (!claim) return NextResponse.json({ error: "Claim record not found." }, { status: 404 })
    if (claim.requesterId !== access.userId && !hasBdRole(access, "adminCheck")) {
      return NextResponse.json({ error: "Only the requestor can add receipts to this claim." }, { status: 403 })
    }
    if (claim.status === "APPROVED" || claim.status === "REJECTED") {
      return NextResponse.json({ error: "This claim is closed. Receipts can no longer be added." }, { status: 409 })
    }
    if (file.type !== "application/pdf" && !/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) {
      return NextResponse.json({ error: "Receipts must be a PDF or a photo." }, { status: 415 })
    }
    if (file.size > MAX_RECEIPT_BYTES) {
      return NextResponse.json({ error: "Receipt is larger than 15 MB." }, { status: 413 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const mimeType = file.type
    const fileName = file.name || "receipt.pdf"
    const r2Key = buildBdObjectKey("claims", `${claimId}-receipts`, fileName)

    await uploadBdFileToR2(r2Key, buffer, mimeType)

    const receipt = await prisma.bdClaimReceipt.create({
      data: {
        claimId,
        category,
        fileName,
        r2ObjectKey: r2Key,
        mimeType,
        fileSize: buffer.length,
        isTngStatement,
      },
    })

    return NextResponse.json({ success: true, receipt })
  } catch (error: unknown) {
    console.error("[BD Claim Receipt Upload] Error:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to upload receipt." },
      { status: 500 },
    )
  }
}
