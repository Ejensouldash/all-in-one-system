import "server-only"

import { prisma } from "@/lib/prisma"
import type { AccessInfo } from "@/lib/access"
import { canEvaluateBdKpi } from "@/lib/business-development/access"
import { cleanUploadFileName } from "@/lib/business-development/po-submission-storage"

function safeUser(userId: string) {
  return userId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 48)
}

/** bd-kpi/<user>/<time>-<file>: attachments are uploaded before the report exists. */
export function buildKpiAttachmentKey(userId: string, fileName: string) {
  return `bd-kpi/${safeUser(userId)}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${cleanUploadFileName(fileName)}`
}

export function isOwnKpiAttachmentKey(userId: string, key: string) {
  return key.startsWith(`bd-kpi/${safeUser(userId)}/`) && !key.includes("..")
}

/** The PIC sees their own reports; the evaluator (and Superadmin) sees every report. */
export function canReadKpiReport(access: AccessInfo, report: { picUserId: string }) {
  return report.picUserId === access.userId || canEvaluateBdKpi(access)
}

const REPORT_SELECT = {
  id: true,
  referenceNo: true,
  picUserId: true,
  picName: true,
  activityDate: true,
  purpose: true,
  place: true,
  note: true,
  status: true,
  rating: true,
  evaluatorRemarks: true,
  evaluatedByName: true,
  evaluatedAt: true,
  createdAt: true,
  attachments: { select: { id: true, fileName: true, mimeType: true, fileSize: true }, orderBy: { createdAt: "asc" as const } },
} as const

export async function listKpiReports(where: { picUserId?: string }, take = 200) {
  const rows = await prisma.bdKpiReport.findMany({
    where,
    orderBy: [{ createdAt: "desc" }],
    take,
    select: REPORT_SELECT,
  })
  return rows.map((r) => ({
    ...r,
    activityDate: r.activityDate.toISOString().slice(0, 10),
    evaluatedAt: r.evaluatedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  }))
}

export type KpiReportView = Awaited<ReturnType<typeof listKpiReports>>[number]
