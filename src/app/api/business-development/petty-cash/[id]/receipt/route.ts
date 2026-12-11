import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdPettyCash, canReviewBdPettyCash } from "@/lib/business-development/access"
import { readBdFileFromR2, sanitizeBdFileName } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"

export async function GET(_request: NextRequest, props: { params: Promise<{ id: string }> }) {
  try {
    const access = await getAccessInfo()
    if (!access || !canAccessBdPettyCash(access)) return new NextResponse("Unauthorized", { status: 401 })

    const { id } = await props.params
    const record = await prisma.bdPettyCashRequest.findUnique({
      where: { id },
      select: { requesterId: true, receiptFileName: true, receiptR2Key: true, receiptMimeType: true },
    })
    if (!record || (record.requesterId !== access.userId && !canReviewBdPettyCash(access))) {
      return new NextResponse("Receipt not found", { status: 404 })
    }

    const buffer = await readBdFileFromR2(record.receiptR2Key)
    return new NextResponse(buffer as unknown as BodyInit, {
      headers: {
        "Content-Type": record.receiptMimeType,
        "Content-Disposition": `inline; filename="${sanitizeBdFileName(record.receiptFileName)}"`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    console.error("[BD Petty Cash Receipt] Error:", error)
    return new NextResponse("The receipt could not be opened.", { status: 500 })
  }
}
