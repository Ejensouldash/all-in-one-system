"use server"

import { prisma } from "@/lib/prisma"
import { getAccessInfo } from "@/lib/access"
import { canAccessBdExpedite, canAccessBdTracking } from "@/lib/business-development/access"
import { getUndeliveredRows } from "@/lib/business-development/master-list-server"

export type LinkedFile = {
  id: string
  kind: "SUBMISSION" | "FILING"
  docType: string
  fileName: string
  href: string
  detail: string
}

/** Files and expedite history linked to one Master List row, for the tracker's side drawer. */
export async function getMasterListRowLinks(rowId: string) {
  const access = await getAccessInfo()
  if (!access || !canAccessBdTracking(access)) return { success: false as const, error: "Unauthorized" }

  const row = await prisma.bdMasterListRow.findUnique({
    where: { id: rowId },
    select: { rowKey: true, poNumber: true, soNumber: true, doNumber: true },
  })
  if (!row) return { success: false as const, error: "Row not found." }

  const numbers = [row.poNumber, row.soNumber, ...(row.doNumber ? row.doNumber.split(/[,\s]+/) : [])].filter(
    (n): n is string => !!n && n.length >= 4 && n !== "PO MANUAL",
  )
  if (numbers.length === 0) return { success: true as const, files: [], expedites: [] }

  const [submissions, documents, expedites] = await Promise.all([
    prisma.bdPoSubmission.findMany({
      where: {
        OR: [
          ...numbers.map((n) => ({ poNumber: { equals: n, mode: "insensitive" as const } })),
          ...numbers.map((n) => ({ fileName: { contains: n, mode: "insensitive" as const } })),
        ],
      },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, docType: true, fileName: true, mirroredPath: true, submittedByName: true },
    }),
    prisma.bdCustomerDocument.findMany({
      where: { documentNumber: { in: numbers }, category: { in: ["PURCHASE_ORDER", "SALES_ORDER", "DELIVERY_ORDER"] } },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, category: true, fileName: true, documentNumber: true },
    }),
    prisma.bdExpediteRequest.findMany({
      where: { rowKey: row.rowKey },
      orderBy: { createdAt: "desc" },
      select: { referenceNo: true, status: true, createdAt: true, decidedByName: true },
    }),
  ])

  const files: LinkedFile[] = [
    ...submissions.map((s) => ({
      id: s.id,
      kind: "SUBMISSION" as const,
      docType: s.docType,
      fileName: s.fileName,
      href: `/api/business-development/po-submissions/${s.id}/file`,
      detail: `${s.mirroredPath} · by ${s.submittedByName}`,
    })),
    ...documents.map((d) => ({
      id: d.id,
      kind: "FILING" as const,
      docType: d.category === "PURCHASE_ORDER" ? "PO" : d.category === "SALES_ORDER" ? "SO" : "DO",
      fileName: d.fileName,
      href: `/api/business-development/documents/${d.id}/file`,
      detail: `Customer Filing · ${d.documentNumber ?? ""}`,
    })),
  ]
  return {
    success: true as const,
    files,
    expedites: expedites.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
  }
}

/** Undelivered PO rows of one customer, for the expedite request form. */
export async function searchUndeliveredPos(input: { customer: string; month?: string; poNumber?: string }) {
  const access = await getAccessInfo()
  if (!access || !canAccessBdExpedite(access)) return { success: false as const, error: "Unauthorized", rows: [] }
  if (!input.customer?.trim()) return { success: true as const, rows: [] }
  const rows = await getUndeliveredRows({ customer: input.customer.trim(), month: input.month, poNumber: input.poNumber })
  return { success: true as const, rows }
}
