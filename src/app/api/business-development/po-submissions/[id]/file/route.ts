import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdPoSubmission, canAccessBdTracking } from "@/lib/business-development/access"
import { readBdFileFromR2 } from "@/lib/business-development/r2-storage"

export const runtime = "nodejs"

/** View or download a submitted PO / SO. Read-only for everyone; nothing here can change the file. */
export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const access = await getAccessInfo()
  if (!access || !(canAccessBdPoSubmission(access) || canAccessBdTracking(access))) {
    return new NextResponse("Unauthorized", { status: 401 })
  }
  const { id } = await props.params
  const file = await prisma.bdPoSubmission.findUnique({
    where: { id },
    select: { r2ObjectKey: true, fileName: true, mimeType: true },
  })
  if (!file) return new NextResponse("File not found", { status: 404 })

  try {
    const buffer = await readBdFileFromR2(file.r2ObjectKey)
    const download = request.nextUrl.searchParams.get("download") === "1"
    const encoded = encodeURIComponent(file.fileName)
    return new NextResponse(buffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${file.fileName.replace(/[^\x20-\x7E]|"/g, "_")}"; filename*=UTF-8''${encoded}`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    console.error("[BD PO Submission] Read failed:", error)
    return new NextResponse("Could not read the file from storage.", { status: 500 })
  }
}
