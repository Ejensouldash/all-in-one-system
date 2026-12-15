import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo } from "@/lib/access"
import { canSubmitBdKpi } from "@/lib/business-development/access"
import { KPI_ATTACHMENT_MAX_BYTES, KPI_ATTACHMENT_MIME } from "@/lib/business-development/ops-shared"
import { createPoSubmissionUploadUrl } from "@/lib/business-development/po-submission-storage"
import { buildKpiAttachmentKey } from "@/lib/business-development/kpi-server"

export const runtime = "nodejs"

/** Hands out a 5-minute R2 upload URL for one KPI attachment. */
export async function POST(request: NextRequest) {
  const access = await getAccessInfo()
  if (!access || !canSubmitBdKpi(access)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  const fileName = String(body?.fileName || "").trim()
  const mimeType = String(body?.mimeType || "")
  const fileSize = Number(body?.fileSize)
  if (!fileName) return NextResponse.json({ error: "File name is required." }, { status: 400 })
  if (!KPI_ATTACHMENT_MIME.has(mimeType)) {
    return NextResponse.json({ error: "Only PDF, JPG, PNG, XLSX and PPTX files are accepted." }, { status: 415 })
  }
  if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > KPI_ATTACHMENT_MAX_BYTES) {
    return NextResponse.json({ error: "Each attachment must be smaller than 25 MB." }, { status: 413 })
  }
  try {
    const objectKey = buildKpiAttachmentKey(access.userId, fileName)
    const uploadUrl = await createPoSubmissionUploadUrl(objectKey, mimeType)
    return NextResponse.json({ objectKey, uploadUrl })
  } catch (error) {
    console.error("[BD KPI] Upload URL failed:", error)
    return NextResponse.json({ error: "File storage is not available right now." }, { status: 500 })
  }
}
