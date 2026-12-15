import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canSubmitBdPo, canUploadBdSo } from "@/lib/business-development/access"
import { logBdActivity } from "@/lib/business-development/activity-log"
import { toBdUpperOrNull } from "@/lib/business-development/text"
import { PO_UPLOAD_MAX_BYTES, PO_UPLOAD_MIME, formatMirroredPath } from "@/lib/business-development/ops-shared"
import {
  cleanUploadFileName,
  confirmUploadedObject,
  isOwnPoSubmissionKey,
  resolvePoFolder,
  syncSubmissionToSharePoint,
} from "@/lib/business-development/po-submission-storage"

export const runtime = "nodejs"
export const maxDuration = 60

/** Step 2 of an upload: once the file is in R2, records it and (if configured) copies it to SharePoint. */
export async function POST(request: NextRequest) {
  const access = await getAccessInfo()
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 })

  const docType = body.docType === "SO" ? "SO" : "PO"
  if (docType === "PO" ? !canSubmitBdPo(access) : !canUploadBdSo(access)) {
    return NextResponse.json({ error: "You do not have permission to upload this document type." }, { status: 403 })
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

  const objectKey = String(body.objectKey || "")
  const expectedPrefix = `/${folder.segments.join("/")}/`
  if (!isOwnPoSubmissionKey(access.userId, objectKey) || !objectKey.includes(expectedPrefix)) {
    return NextResponse.json({ error: "This upload does not match the selected folder." }, { status: 400 })
  }
  const mimeType = String(body.mimeType || "")
  if (!PO_UPLOAD_MIME.has(mimeType)) return NextResponse.json({ error: "Unsupported file type." }, { status: 415 })

  const size = await confirmUploadedObject(objectKey)
  if (size === null) return NextResponse.json({ error: "The file did not reach storage. Please try again." }, { status: 409 })
  if (size > PO_UPLOAD_MAX_BYTES) return NextResponse.json({ error: "Files must be smaller than 25 MB." }, { status: 413 })

  const fileName = cleanUploadFileName(String(body.fileName || "document"))
  const mirroredPath = formatMirroredPath(folder.segments)

  const created = await prisma.bdPoSubmission.create({
    data: {
      docType,
      year: folder.year,
      monthFolder: folder.monthFolder,
      dateFolder: folder.dateFolder,
      category: folder.category,
      destination: folder.destination,
      mirroredPath,
      fileName,
      r2ObjectKey: objectKey,
      mimeType,
      fileSize: size,
      poNumber: toBdUpperOrNull(String(body.poNumber || "").slice(0, 80)),
      customerName: toBdUpperOrNull(String(body.customerName || "").slice(0, 200)),
      submittedById: access.userId,
      submittedByName: access.name || "Unknown User",
    },
  })

  await logBdActivity(access, {
    module: "PO_SUBMISSION",
    action: docType === "SO" ? "SO_UPLOADED" : "PO_UPLOADED",
    referenceId: created.id,
    referenceNo: created.poNumber || fileName,
    newValue: mirroredPath,
    details: `${fileName} (${Math.round(size / 1024)} KB)`,
  })

  const sync = await syncSubmissionToSharePoint({ objectKey, segments: folder.segments, fileName, mimeType })
  if (sync.status !== "LOCAL_ONLY") {
    await prisma.bdPoSubmission.update({
      where: { id: created.id },
      data: { syncStatus: sync.status, sharepointItemId: sync.itemId ?? null, syncError: sync.error ?? null },
    })
  }

  revalidatePath("/business-development/submit-po")
  return NextResponse.json({ success: true, id: created.id, mirroredPath, syncStatus: sync.status })
}
