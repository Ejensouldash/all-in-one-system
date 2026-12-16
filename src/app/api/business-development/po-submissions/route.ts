import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canSubmitBdPo, canUploadBdSo } from "@/lib/business-development/access"
import { logBdActivity } from "@/lib/business-development/activity-log"
import { toBdUpperOrNull } from "@/lib/business-development/text"
import {
  PO_UPLOAD_MAX_BYTES,
  PO_UPLOAD_MIME,
  applyRunningNumberToFileName,
  buildStandardPoFileName,
  formatMirroredPath,
} from "@/lib/business-development/ops-shared"
import { computeFileSha256, detectPoDuplicates } from "@/lib/business-development/po-duplicate-detector"
import {
  allocateDailyPoRunningNumber,
  cleanUploadFileName,
  confirmUploadedObject,
  isOwnPoSubmissionKey,
  resolvePoFolder,
  syncSubmissionToSharePoint,
} from "@/lib/business-development/po-submission-storage"
import { readR2Object } from "@/lib/sales-ordering/r2"

export const runtime = "nodejs"
export const maxDuration = 60

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/

/** Step 2 of an upload: once the file is in R2, assigns daily running number, checks duplicates, records it, and syncs to SharePoint. */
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

  const folderDateIso = `${folder.year}-${String(Number(body.month)).padStart(2, "0")}-${String(Number(body.day)).padStart(2, "0")}`
  const poDate = typeof body.poDate === "string" && ISO_DAY.test(body.poDate.trim()) ? body.poDate.trim() : folderDateIso
  const poNumber = toBdUpperOrNull(String(body.poNumber || "").slice(0, 80))
  const customerName = toBdUpperOrNull(String(body.customerName || "").slice(0, 200))
  const totalAmount =
    typeof body.totalAmount === "number" && Number.isFinite(body.totalAmount) && body.totalAmount > 0
      ? Math.round(body.totalAmount * 100) / 100
      : null
  const aiModel = typeof body.aiModel === "string" && body.aiModel.trim() ? body.aiModel.trim().slice(0, 60) : null
  const aiSummaryJson =
    body.aiSummaryJson && typeof body.aiSummaryJson === "object"
      ? (body.aiSummaryJson as Prisma.InputJsonValue)
      : undefined
  const duplicateOverride = Boolean(body.duplicateOverride)

  // Compute SHA-256 hash if not provided by server upload/analyze step
  let fileHash = typeof body.fileHash === "string" && /^[a-f0-9]{64}$/i.test(body.fileHash) ? body.fileHash.toLowerCase() : null
  if (!fileHash) {
    try {
      const buf = await readR2Object(objectKey)
      fileHash = computeFileSha256(buf)
    } catch {
      // Non-fatal if hash read fails
    }
  }

  // Final server-side duplicate guard unless explicitly overridden by user
  const duplicates = await detectPoDuplicates({
    docType,
    fileHash,
    poNumber,
    customerName,
    poDate,
    totalAmount,
  })
  if (duplicates.length > 0 && !duplicateOverride) {
    return NextResponse.json(
      {
        error: `Duplicate ${docType} detected: ${duplicates[0].message}`,
        code: "DUPLICATE_DETECTED",
        duplicates,
      },
      { status: 409 },
    )
  }

  const duplicateOfId =
    duplicateOverride
      ? (typeof body.duplicateOfId === "string" && body.duplicateOfId.trim() ? body.duplicateOfId.trim() : duplicates[0]?.id ?? null)
      : null

  const rawFileName = cleanUploadFileName(String(body.fileName || "document.pdf"))
  const useCustomFileName = Boolean(body.customFileNameEdited)
  const mirroredPath = formatMirroredPath(folder.segments)

  const created = await prisma.$transaction(async (tx) => {
    const runningNumber = await allocateDailyPoRunningNumber(tx, {
      docType,
      poDate,
      year: folder.year,
      monthFolder: folder.monthFolder,
      dateFolder: folder.dateFolder,
    })

    const finalFileName = useCustomFileName
      ? cleanUploadFileName(applyRunningNumberToFileName(rawFileName, runningNumber))
      : cleanUploadFileName(
          buildStandardPoFileName({
            docType,
            companyName: customerName,
            poDateIso: poDate,
            runningNumber,
            originalFileName: rawFileName,
          }),
        )

    return tx.bdPoSubmission.create({
      data: {
        docType,
        year: folder.year,
        monthFolder: folder.monthFolder,
        dateFolder: folder.dateFolder,
        category: folder.category,
        destination: folder.destination,
        mirroredPath,
        fileName: finalFileName,
        r2ObjectKey: objectKey,
        mimeType,
        fileSize: size,
        poNumber,
        customerName,
        poDate,
        totalAmount,
        runningNumber,
        fileHash,
        aiModel,
        aiSummaryJson,
        duplicateOverride,
        duplicateOfId,
        submittedById: access.userId,
        submittedByName: access.name || "Unknown User",
      },
    })
  })

  await logBdActivity(access, {
    module: "PO_SUBMISSION",
    action: docType === "SO" ? "SO_UPLOADED" : "PO_UPLOADED",
    referenceId: created.id,
    referenceNo: created.poNumber || created.fileName,
    newValue: mirroredPath,
    details: [
      `${created.fileName} (${Math.round(size / 1024)} KB)`,
      aiModel ? `AI: ${aiModel}` : null,
      duplicateOverride ? "Duplicate override confirmed" : null,
    ]
      .filter(Boolean)
      .join(" · "),
  })

  const sync = await syncSubmissionToSharePoint({
    objectKey,
    segments: folder.segments,
    fileName: created.fileName,
    mimeType,
  })
  if (sync.status !== "LOCAL_ONLY") {
    await prisma.bdPoSubmission.update({
      where: { id: created.id },
      data: { syncStatus: sync.status, sharepointItemId: sync.itemId ?? null, syncError: sync.error ?? null },
    })
  }

  revalidatePath("/business-development/submit-po")
  return NextResponse.json({
    success: true,
    id: created.id,
    fileName: created.fileName,
    runningNumber: created.runningNumber,
    mirroredPath,
    syncStatus: sync.status,
  })
}
