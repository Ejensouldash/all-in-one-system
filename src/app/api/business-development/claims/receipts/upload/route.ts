import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdClaims } from "@/lib/business-development/access"
import { buildBdObjectKey, uploadBdFileToR2 } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"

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

    const claim = await prisma.bdClaimRequest.findUnique({ where: { id: claimId } })
    if (!claim) return NextResponse.json({ error: "Claim record not found." }, { status: 404 })

    const buffer = Buffer.from(await file.arrayBuffer())
    const mimeType = file.type || "application/pdf"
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
