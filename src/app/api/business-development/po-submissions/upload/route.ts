import { NextRequest, NextResponse } from "next/server"
import { getAccessInfo } from "@/lib/access"
import { canSubmitBdPo, canUploadBdSo } from "@/lib/business-development/access"
import { PO_UPLOAD_MAX_BYTES, PO_UPLOAD_MIME } from "@/lib/business-development/ops-shared"
import { computeFileSha256 } from "@/lib/business-development/po-duplicate-detector"
import {
  buildPoSubmissionKey,
  resolvePoFolder,
  uploadPoSubmissionBuffer,
} from "@/lib/business-development/po-submission-storage"

export const runtime = "nodejs"
export const maxDuration = 60

/**
 * Server-side R2 upload fallback for Submit PO.
 * Automatically used when direct browser XHR PUT to Cloudflare R2 fails (e.g. R2 CORS restriction).
 */
export async function POST(request: NextRequest) {
  const access = await getAccessInfo()
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  try {
    const formData = await request.formData()
    const file = formData.get("file") as File | null
    if (!file) return NextResponse.json({ error: "File is required." }, { status: 400 })

    const docType = formData.get("docType") === "SO" ? "SO" : "PO"
    if (docType === "PO" && !canSubmitBdPo(access)) {
      return NextResponse.json({ error: "You do not have permission to submit Purchase Orders." }, { status: 403 })
    }
    if (docType === "SO" && !canUploadBdSo(access)) {
      return NextResponse.json({ error: "Only SOD can upload Sales Orders. BD can view and download them." }, { status: 403 })
    }

    const folder = resolvePoFolder({
      docType,
      year: Number(formData.get("year")),
      month: Number(formData.get("month")),
      day: Number(formData.get("day")),
      category: String(formData.get("category") || ""),
      destination: String(formData.get("destination") || ""),
    })
    if ("error" in folder) return NextResponse.json({ error: folder.error }, { status: 400 })

    const mimeType = file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "")
    if (!PO_UPLOAD_MIME.has(mimeType)) {
      return NextResponse.json({ error: "Only PDF, PNG, JPG and Excel (XLSX/XLS) files are accepted." }, { status: 415 })
    }
    if (file.size <= 0 || file.size > PO_UPLOAD_MAX_BYTES) {
      return NextResponse.json({ error: "Files must be smaller than 25 MB." }, { status: 413 })
    }

    const fileName = String(formData.get("fileName") || file.name || "document.pdf").trim()
    const buffer = Buffer.from(await file.arrayBuffer())
    const fileHash = computeFileSha256(buffer)
    const objectKey = buildPoSubmissionKey(access.userId, folder.segments, fileName)

    await uploadPoSubmissionBuffer(objectKey, buffer, mimeType)

    return NextResponse.json({
      success: true,
      objectKey,
      fileHash,
      fileSize: buffer.length,
    })
  } catch (error) {
    console.error("[BD PO Submission] Server fallback upload failed:", error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Server upload to storage failed." },
      { status: 500 },
    )
  }
}
