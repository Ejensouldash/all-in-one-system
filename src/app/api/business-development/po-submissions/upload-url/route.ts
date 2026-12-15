import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo } from "@/lib/access"
import { canSubmitBdPo, canUploadBdSo } from "@/lib/business-development/access"
import { PO_UPLOAD_MAX_BYTES, PO_UPLOAD_MIME } from "@/lib/business-development/ops-shared"
import {
  buildPoSubmissionKey,
  createPoSubmissionUploadUrl,
  resolvePoFolder,
} from "@/lib/business-development/po-submission-storage"

export const runtime = "nodejs"

/** Step 1 of an upload: checks permission and folder, then hands out a 5-minute R2 upload URL. */
export async function POST(request: NextRequest) {
  const access = await getAccessInfo()
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 })

  const docType = body.docType === "SO" ? "SO" : "PO"
  if (docType === "PO" && !canSubmitBdPo(access)) {
    return NextResponse.json({ error: "You do not have permission to submit Purchase Orders." }, { status: 403 })
  }
  if (docType === "SO" && !canUploadBdSo(access)) {
    return NextResponse.json({ error: "Only SOD can upload Sales Orders. BD can view and download them." }, { status: 403 })
  }

  const folder = resolvePoFolder({
    docType,
    year: Number(body.year),
    month: Number(body.month),
    day: Number(body.day),
    category: String(body.category || ""),
    destination: String(body.destination || ""),
  })
  if ("error" in folder) return NextResponse.json({ error: folder.error }, { status: 400 })

  const fileName = String(body.fileName || "").trim()
  const mimeType = String(body.mimeType || "")
  const fileSize = Number(body.fileSize)
  if (!fileName) return NextResponse.json({ error: "File name is required." }, { status: 400 })
  if (!PO_UPLOAD_MIME.has(mimeType)) {
    return NextResponse.json({ error: "Only PDF, PNG, JPG and Excel (XLSX/XLS) files are accepted." }, { status: 415 })
  }
  if (!Number.isFinite(fileSize) || fileSize <= 0 || fileSize > PO_UPLOAD_MAX_BYTES) {
    return NextResponse.json({ error: "Files must be smaller than 25 MB." }, { status: 413 })
  }

  try {
    const objectKey = buildPoSubmissionKey(access.userId, folder.segments, fileName)
    const uploadUrl = await createPoSubmissionUploadUrl(objectKey, mimeType)
    return NextResponse.json({ objectKey, uploadUrl })
  } catch (error) {
    console.error("[BD PO Submission] Upload URL failed:", error)
    return NextResponse.json({ error: "File storage is not available right now." }, { status: 500 })
  }
}
