import { NextRequest, NextResponse } from "next/server"
import { revalidatePath } from "next/cache"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canManageBdPoSubmissions } from "@/lib/business-development/access"
import { logBdActivity } from "@/lib/business-development/activity-log"
import { fileExtensionOf } from "@/lib/business-development/ops-shared"
import {
  cleanUploadFileName,
  deletePoSubmissionObject,
  deleteSubmissionFromSharePoint,
  renameSubmissionInSharePoint,
} from "@/lib/business-development/po-submission-storage"
import { toBdUpperOrNull } from "@/lib/business-development/text"

export const runtime = "nodejs"
export const maxDuration = 60

/** Rename a submitted PO / SO file (and optionally update its PO No / Customer Name). Gated by BD_PO_MANAGE. */
export async function PATCH(request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const access = await getAccessInfo()
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!canManageBdPoSubmissions(access)) {
    return NextResponse.json(
      { error: "You need the Submit PO — Rename & Delete (BD_PO_MANAGE) module access to rename files." },
      { status: 403 },
    )
  }

  const { id } = await props.params
  const existing = await prisma.bdPoSubmission.findUnique({ where: { id } })
  if (!existing) return NextResponse.json({ error: "Submitted file not found." }, { status: 404 })

  const body = await request.json().catch(() => null)
  if (!body) return NextResponse.json({ error: "Invalid request." }, { status: 400 })

  const rawFileName = String(body.fileName ?? "").trim()
  if (!rawFileName) return NextResponse.json({ error: "File name cannot be empty." }, { status: 400 })

  // Preserve original file extension if user omitted it when renaming
  const origExt = fileExtensionOf(existing.fileName)
  const hasExt = /\.[a-zA-Z0-9]{1,8}$/.test(rawFileName)
  const nextFileName = cleanUploadFileName(hasExt ? rawFileName : `${rawFileName}${origExt}`)

  const nextPoNumber =
    body.poNumber !== undefined ? toBdUpperOrNull(String(body.poNumber || "").slice(0, 80)) : existing.poNumber
  const nextCustomerName =
    body.customerName !== undefined ? toBdUpperOrNull(String(body.customerName || "").slice(0, 200)) : existing.customerName

  let sharepointWarning: string | null = null
  if (existing.sharepointItemId && nextFileName !== existing.fileName) {
    const sp = await renameSubmissionInSharePoint(existing.sharepointItemId, nextFileName)
    if (!sp.ok) sharepointWarning = sp.error || "Renamed in AIO, but SharePoint rename failed."
  }

  const updated = await prisma.bdPoSubmission.update({
    where: { id },
    data: {
      fileName: nextFileName,
      poNumber: nextPoNumber,
      customerName: nextCustomerName,
      ...(sharepointWarning ? { syncError: sharepointWarning } : {}),
    },
  })

  await logBdActivity(access, {
    module: "PO_SUBMISSION",
    action: existing.docType === "SO" ? "SO_RENAMED" : "PO_RENAMED",
    referenceId: existing.id,
    referenceNo: nextPoNumber || nextFileName,
    previousValue: existing.fileName,
    newValue: nextFileName,
    details: [
      nextPoNumber !== existing.poNumber ? `PO No: ${existing.poNumber || "-"} → ${nextPoNumber || "-"}` : null,
      nextCustomerName !== existing.customerName ? `Customer: ${existing.customerName || "-"} → ${nextCustomerName || "-"}` : null,
      sharepointWarning ? `SharePoint warning: ${sharepointWarning}` : null,
    ]
      .filter(Boolean)
      .join(" · ") || undefined,
  })

  revalidatePath("/business-development/submit-po")
  return NextResponse.json({
    success: true,
    file: {
      id: updated.id,
      fileName: updated.fileName,
      poNumber: updated.poNumber,
      customerName: updated.customerName,
    },
    sharepointWarning,
  })
}

/** Delete a submitted PO / SO file from DB, R2, and SharePoint (if synced). Gated by BD_PO_MANAGE. */
export async function DELETE(_request: NextRequest, props: { params: Promise<{ id: string }> }) {
  const access = await getAccessInfo()
  if (!access) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  if (!canManageBdPoSubmissions(access)) {
    return NextResponse.json(
      { error: "You need the Submit PO — Rename & Delete (BD_PO_MANAGE) module access to delete files." },
      { status: 403 },
    )
  }

  const { id } = await props.params
  const existing = await prisma.bdPoSubmission.findUnique({ where: { id } })
  if (!existing) return NextResponse.json({ error: "Submitted file not found." }, { status: 404 })

  let sharepointWarning: string | null = null
  if (existing.sharepointItemId) {
    const sp = await deleteSubmissionFromSharePoint(existing.sharepointItemId)
    if (!sp.ok) sharepointWarning = sp.error || "Removed from AIO, but could not remove copy in SharePoint."
  }

  await deletePoSubmissionObject(existing.r2ObjectKey)
  await prisma.bdPoSubmission.delete({ where: { id } })

  await logBdActivity(access, {
    module: "PO_SUBMISSION",
    action: existing.docType === "SO" ? "SO_DELETED" : "PO_DELETED",
    referenceId: existing.id,
    referenceNo: existing.poNumber || existing.fileName,
    previousValue: `${existing.mirroredPath} > ${existing.fileName}`,
    details: [
      existing.customerName ? `Customer: ${existing.customerName}` : null,
      `Submitted by ${existing.submittedByName}`,
      sharepointWarning ? `SharePoint warning: ${sharepointWarning}` : null,
    ]
      .filter(Boolean)
      .join(" · "),
  })

  revalidatePath("/business-development/submit-po")
  return NextResponse.json({ success: true, sharepointWarning })
}
