"use server"

import { revalidatePath } from "next/cache"
import { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canEvaluateBdKpi, canSubmitBdKpi, canSubmitBdKpiAdministrative } from "@/lib/business-development/access"
import { logBdActivity, nextBdReference } from "@/lib/business-development/activity-log"
import { KPI_ATTACHMENT_MAX_BYTES, KPI_ATTACHMENT_MIME, KPI_NOTE_MAX, KPI_PURPOSES, kpiPurposeLabel } from "@/lib/business-development/ops-shared"
import { confirmUploadedObject, cleanUploadFileName } from "@/lib/business-development/po-submission-storage"
import { isOwnKpiAttachmentKey } from "@/lib/business-development/kpi-server"
import { toBdUpper } from "@/lib/business-development/text"
import { malaysiaDayKey } from "@/lib/dateTime"

const MAX_ATTACHMENTS = 10

function refresh() {
  revalidatePath("/business-development/kpi")
}

type AttachmentInput = { objectKey: string; fileName: string; mimeType: string }

/** The PIC is always the signed-in user; it is never taken from the form. */
export async function createKpiReport(input: {
  activityDate: string
  purpose: string
  place: string
  note: string
  attachments: AttachmentInput[]
}) {
  const access = await getAccessInfo()
  if (!access || !canSubmitBdKpi(access)) return { success: false as const, error: "You do not have permission to submit KPI reports." }

  const purpose = KPI_PURPOSES.find((p) => p.id === input.purpose)
  if (!purpose) return { success: false as const, error: "Choose a purpose." }
  if (purpose.id === "ADMINISTRATIVE" && !canSubmitBdKpiAdministrative(access)) {
    return { success: false as const, error: "Administrative is only available to the BD admin team." }
  }

  const today = malaysiaDayKey(new Date())
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.activityDate) || Number.isNaN(Date.parse(input.activityDate))) {
    return { success: false as const, error: "Choose a valid date." }
  }
  if (input.activityDate > today) return { success: false as const, error: "The date cannot be in the future." }

  const place = input.place.trim()
  const note = input.note.trim()
  if (!place) return { success: false as const, error: "Place is required." }
  if (place.length > 200) return { success: false as const, error: "Place must be 200 characters or fewer." }
  if (!note) return { success: false as const, error: "Note is required." }
  if (note.length > KPI_NOTE_MAX) return { success: false as const, error: `Note must be ${KPI_NOTE_MAX} characters or fewer.` }

  const attachments = (input.attachments || []).slice(0, MAX_ATTACHMENTS + 1)
  if (attachments.length > MAX_ATTACHMENTS) return { success: false as const, error: `Attach up to ${MAX_ATTACHMENTS} files.` }
  const verified: { r2ObjectKey: string; fileName: string; mimeType: string; fileSize: number }[] = []
  for (const a of attachments) {
    if (!isOwnKpiAttachmentKey(access.userId, a.objectKey)) return { success: false as const, error: "An attachment does not belong to you." }
    if (!KPI_ATTACHMENT_MIME.has(a.mimeType)) return { success: false as const, error: `${a.fileName}: unsupported file type.` }
    const size = await confirmUploadedObject(a.objectKey)
    if (size === null) return { success: false as const, error: `${a.fileName} did not finish uploading. Please attach it again.` }
    if (size > KPI_ATTACHMENT_MAX_BYTES) return { success: false as const, error: `${a.fileName} is larger than 25 MB.` }
    verified.push({ r2ObjectKey: a.objectKey, fileName: cleanUploadFileName(a.fileName), mimeType: a.mimeType, fileSize: size })
  }

  const year = Number(today.slice(0, 4))
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const referenceNo = await nextBdReference(tx, "KPI", year)
        const report = await tx.bdKpiReport.create({
          data: {
            referenceNo,
            picUserId: access.userId,
            picName: access.name || "Unknown User",
            activityDate: new Date(`${input.activityDate}T00:00:00.000Z`),
            purpose: purpose.id,
            place: toBdUpper(place),
            note,
            attachments: { create: verified },
          },
        })
        await logBdActivity(
          access,
          {
            module: "KPI",
            action: "REPORT_SUBMITTED",
            referenceId: report.id,
            referenceNo,
            newValue: "PENDING",
            details: `${kpiPurposeLabel(purpose.id)} at ${report.place} on ${input.activityDate} (${verified.length} attachment${verified.length === 1 ? "" : "s"})`,
          },
          tx,
        )
        return report
      })
      refresh()
      return { success: true as const, referenceNo: created.referenceNo, id: created.id }
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && attempt < 2) continue
      console.error("[BD KPI] Create failed:", e)
      return { success: false as const, error: "Could not submit the report. Please try again." }
    }
  }
  return { success: false as const, error: "Could not submit the report. Please try again." }
}

async function loadForEvaluation(id: string) {
  const access = await getAccessInfo()
  if (!access || !canEvaluateBdKpi(access)) return null
  const report = await prisma.bdKpiReport.findUnique({ where: { id } })
  if (!report) return null
  return { access, report }
}

/** One click on a star saves the rating straight away. */
export async function rateKpiReport(input: { id: string; rating: number }) {
  const loaded = await loadForEvaluation(input.id)
  if (!loaded) return { success: false as const, error: "Only the evaluator can rate reports." }
  const { access, report } = loaded
  const rating = Math.round(input.rating)
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return { success: false as const, error: "Rating must be 1 to 5 stars." }
  if (report.rating === rating) return { success: true as const }

  await prisma.$transaction(async (tx) => {
    await tx.bdKpiReport.update({
      where: { id: report.id },
      data: { rating, evaluatedById: access.userId, evaluatedByName: access.name || "Unknown User", evaluatedAt: new Date() },
    })
    await logBdActivity(
      access,
      {
        module: "KPI",
        action: "RATING_SET",
        referenceId: report.id,
        referenceNo: report.referenceNo,
        previousValue: report.rating ? String(report.rating) : null,
        newValue: String(rating),
        details: `Rated ${report.picName}'s report ${rating}/5`,
      },
      tx,
    )
  })
  refresh()
  return { success: true as const }
}

export async function saveKpiRemarks(input: { id: string; remarks: string }) {
  const loaded = await loadForEvaluation(input.id)
  if (!loaded) return { success: false as const, error: "Only the evaluator can add remarks." }
  const { access, report } = loaded
  const remarks = input.remarks.trim().slice(0, 2000) || null
  if (remarks === (report.evaluatorRemarks || null)) return { success: true as const }

  await prisma.$transaction(async (tx) => {
    await tx.bdKpiReport.update({
      where: { id: report.id },
      data: { evaluatorRemarks: remarks, evaluatedById: access.userId, evaluatedByName: access.name || "Unknown User", evaluatedAt: new Date() },
    })
    await logBdActivity(
      access,
      {
        module: "KPI",
        action: "REMARKS_SAVED",
        referenceId: report.id,
        referenceNo: report.referenceNo,
        previousValue: report.evaluatorRemarks,
        newValue: remarks,
        details: `Updated evaluator remarks for ${report.picName}`,
      },
      tx,
    )
  })
  refresh()
  return { success: true as const }
}

export async function setKpiStatus(input: { id: string; status: string }) {
  const loaded = await loadForEvaluation(input.id)
  if (!loaded) return { success: false as const, error: "Only the evaluator can change the status." }
  const { access, report } = loaded
  if (input.status !== "PENDING" && input.status !== "DONE") return { success: false as const, error: "Invalid status." }
  if (report.status === input.status) return { success: true as const }

  await prisma.$transaction(async (tx) => {
    await tx.bdKpiReport.update({
      where: { id: report.id },
      data: { status: input.status, evaluatedById: access.userId, evaluatedByName: access.name || "Unknown User", evaluatedAt: new Date() },
    })
    await logBdActivity(
      access,
      {
        module: "KPI",
        action: "STATUS_CHANGED",
        referenceId: report.id,
        referenceNo: report.referenceNo,
        previousValue: report.status,
        newValue: input.status,
        details: `Marked ${report.picName}'s report as ${input.status}`,
      },
      tx,
    )
  })
  refresh()
  return { success: true as const }
}
