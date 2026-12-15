import { NextRequest, NextResponse } from "next/server"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { readBdFileFromR2 } from "@/lib/business-development/r2-storage"
import { canReadKpiReport } from "@/lib/business-development/kpi-server"

export const runtime = "nodejs"

export async function GET(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const access = await getAccessInfo()
  if (!access) return new NextResponse("Unauthorized", { status: 401 })
  const { id } = await props.params
  const file = await prisma.bdKpiAttachment.findUnique({
    where: { id },
    select: { fileName: true, mimeType: true, r2ObjectKey: true, report: { select: { picUserId: true } } },
  })
  if (!file) return new NextResponse("File not found", { status: 404 })
  if (!canReadKpiReport(access, file.report)) return new NextResponse("Forbidden", { status: 403 })

  try {
    const buffer = await readBdFileFromR2(file.r2ObjectKey)
    const download = request.nextUrl.searchParams.get("download") === "1"
    return new NextResponse(buffer as unknown as BodyInit, {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${file.fileName.replace(/[^\x20-\x7E]|"/g, "_")}"; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
        "Cache-Control": "private, no-store",
      },
    })
  } catch (error) {
    console.error("[BD KPI] Attachment read failed:", error)
    return new NextResponse("Could not read the file from storage.", { status: 500 })
  }
}
